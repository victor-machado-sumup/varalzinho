import { cookies } from "next/headers";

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
  return Response.json({ error: "Unexpected error" }, { status: 500 });
}
