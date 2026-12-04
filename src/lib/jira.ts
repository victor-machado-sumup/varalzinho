import { cookies } from "next/headers";
import { adfToMarkdown } from "./adf";

export const JIRA_BASE = "https://sumupteam.atlassian.net";
export const ISSUE_KEY = "RCVBLS-2170";
export const FILE_NAME = "varalzinho.json";
const EMAIL_COOKIE = "varalzinho_jira_email";
const TOKEN_COOKIE = "varalzinho_jira_token";

export class JiraError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

type Attachment = { id: string; filename: string; created: string };

const cookieOpts = {
  httpOnly: true,
  sameSite: "strict" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};

export async function saveCredentials(email: string, token: string) {
  const store = await cookies();
  store.set(EMAIL_COOKIE, email, cookieOpts);
  store.set(TOKEN_COOKIE, token, cookieOpts);
}

export async function clearCredentials() {
  const store = await cookies();
  store.delete(EMAIL_COOKIE);
  store.delete(TOKEN_COOKIE);
}

export async function getAuth(): Promise<string> {
  const store = await cookies();
  const email = store.get(EMAIL_COOKIE)?.value;
  const token = store.get(TOKEN_COOKIE)?.value;
  if (!email || !token) throw new JiraError(401, "Missing credentials");
  return authHeader(email, token);
}

export function authHeader(email: string, token: string) {
  return `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
}

export async function jira(
  auth: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const res = await fetch(`${JIRA_BASE}${path}`, {
    ...init,
    headers: { Authorization: auth, Accept: "application/json", ...init.headers },
    cache: "no-store",
  });
  if (res.ok) return res;
  if (res.status === 429) {
    const retry = Number(res.headers.get("retry-after"));
    throw new JiraError(429, "Rate limited", Number.isFinite(retry) ? retry : 10);
  }
  throw new JiraError(res.status, `Jira ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export async function checkAuth(auth: string) {
  await jira(auth, "/rest/api/3/myself");
}

async function listAttachments(auth: string): Promise<Attachment[]> {
  const res = await jira(auth, `/rest/api/3/issue/${ISSUE_KEY}?fields=attachment`);
  const data = (await res.json()) as { fields: { attachment?: Attachment[] } };
  return (data.fields.attachment ?? [])
    .filter((a) => a.filename === FILE_NAME)
    .sort(
      (a, b) =>
        Date.parse(b.created) - Date.parse(a.created) ||
        Number(b.id) - Number(a.id),
    );
}

/** Returns the latest attachment content, or null when there is none. */
export async function loadState(auth: string): Promise<unknown | null> {
  const [latest] = await listAttachments(auth);
  if (!latest) return null;
  const res = await jira(auth, `/rest/api/3/attachment/content/${latest.id}`, {
    headers: { Accept: "*/*" },
  });
  return res.json();
}

/** Uploads a new attachment first, then deletes the previous ones. */
export async function storeState(auth: string, state: unknown) {
  const before = await listAttachments(auth);
  const form = new FormData();
  form.append(
    "file",
    new Blob([JSON.stringify(state)], { type: "application/json" }),
    FILE_NAME,
  );
  await jira(auth, `/rest/api/3/issue/${ISSUE_KEY}/attachments`, {
    method: "POST",
    headers: { "X-Atlassian-Token": "no-check" },
    body: form,
  });
  // Old copies are only garbage; failing to delete them must not fail the save.
  await Promise.allSettled(
    before.map((a) => jira(auth, `/rest/api/3/attachment/${a.id}`, { method: "DELETE" })),
  );
}

export type Epic = { key: string; summary: string; color?: string };

// "Issue color" (jsw-issue-color) custom field on sumupteam.atlassian.net.
const EPIC_COLOR_FIELD = "customfield_12516";

// Hex values taken from Jira's color picker (light theme fallbacks).
const JIRA_COLORS: Record<string, string> = {
  purple: "#C97CF4",
  blue: "#669DF1",
  green: "#4BCE97",
  teal: "#6CC3E0",
  yellow: "#EED12B",
  orange: "#F87168",
  grey: "#8C8F97",
  dark_purple: "#964AC0",
  dark_blue: "#1868DB",
  dark_green: "#1F845A",
  dark_teal: "#227D9B",
  dark_yellow: "#fca700",
  dark_orange: "#C9372C",
  dark_grey: "#6B6E76",
};

type RawIssue = { key: string; fields: Record<string, unknown> & { summary: string } };

async function searchIssues(auth: string, jql: string, fields: string[]): Promise<RawIssue[]> {
  const out: RawIssue[] = [];
  let nextPageToken: string | undefined;
  do {
    const res = await jira(auth, "/rest/api/3/search/jql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jql, fields, maxResults: 100, nextPageToken }),
    });
    const data = (await res.json()) as { issues: RawIssue[]; nextPageToken?: string };
    out.push(...data.issues);
    nextPageToken = data.nextPageToken;
  } while (nextPageToken);
  return out;
}

/** All Epics of the RCVBLS project whose status category is not Done. */
export async function listOpenEpics(auth: string): Promise<Epic[]> {
  const issues = await searchIssues(
    auth,
    "project = RCVBLS AND issuetype = Epic AND statusCategory != Done ORDER BY key DESC",
    ["summary", EPIC_COLOR_FIELD],
  );
  return issues.map((i) => {
    const token = i.fields[EPIC_COLOR_FIELD];
    return {
      key: i.key,
      summary: i.fields.summary,
      color: typeof token === "string" ? JIRA_COLORS[token] : undefined,
    };
  });
}

export type EpicChild = { key: string; summary: string; parentKey?: string };

/** Not done, or in the "In production" status (Done category, but still relevant). */
const OPEN = '(statusCategory != Done OR status = "In production")';

const keyNum = (k: string) => Number(k.split("-")[1]) || 0;

/**
 * Not-done direct children of an Epic, plus their not-done subtasks.
 * Children that have subtasks are replaced by those subtasks.
 */
export async function listEpicChildren(auth: string, epicKey: string): Promise<EpicChild[]> {
  const children = await searchIssues(
    auth,
    `parent = ${epicKey} AND ${OPEN}`,
    ["summary", "subtasks"],
  );
  if (!children.length) return [];
  // A lone "Triage" subtask doesn't count: keep the parent, hide the subtask.
  const hasSubtasks = (i: RawIssue) => {
    const subs = i.fields.subtasks;
    if (!Array.isArray(subs) || subs.length === 0) return false;
    if (subs.length === 1) {
      const title = (subs[0] as { fields?: { summary?: string } })?.fields?.summary;
      if (title?.trim() === "Triage") return false;
    }
    return true;
  };
  const parents = children.filter(hasSubtasks).map((i) => i.key);
  const subtasks = parents.length
    ? await searchIssues(auth, `parent in (${parents.join(",")}) AND ${OPEN}`, [
        "summary",
        "parent",
      ])
    : [];
  const result: EpicChild[] = [
    ...children.filter((i) => !hasSubtasks(i)).map((i) => ({ key: i.key, summary: i.fields.summary })),
    ...subtasks.map((i) => ({
      key: i.key,
      summary: i.fields.summary,
      parentKey: (i.fields.parent as { key?: string } | undefined)?.key,
    })),
  ];
  return result.sort((a, b) => keyNum(a.key) - keyNum(b.key));
}

export async function getIssueDetails(auth: string, key: string) {
  const res = await jira(auth, `/rest/api/3/issue/${key}?fields=summary,description`);
  const data = (await res.json()) as {
    key: string;
    fields: { summary: string; description: unknown };
  };
  return {
    key: data.key,
    summary: data.fields.summary,
    description: adfToMarkdown(data.fields.description),
  };
}

export async function errorResponse(e: unknown) {
  if (e instanceof JiraError) {
    if (e.status === 401) {
      await clearCredentials();
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (e.status === 429) {
      return Response.json(
        { error: "rate_limited", retryAfter: e.retryAfter },
        { status: 429 },
      );
    }
    return Response.json({ error: e.message }, { status: 502 });
  }
  console.error("[jira] unexpected error:", e);
  return Response.json({ error: "Unexpected error" }, { status: 500 });
}
