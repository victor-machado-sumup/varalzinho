import { useEffect, useState } from "react";

export type Epic = { key: string; summary: string; color?: string };

// In-memory cache shared for the lifetime of the page.
let cache: Promise<Epic[]> | null = null;

export function loadEpics(): Promise<Epic[]> {
  if (!cache) {
    cache = fetch("/api/epics")
      .then(async (r) => {
        if (!r.ok) throw new Error(`Failed to load epics (${r.status})`);
        return ((await r.json()) as { epics: Epic[] }).epics;
      })
      .catch((e) => {
        cache = null; // allow retry on next use
        throw e;
      });
  }
  return cache;
}

export function useEpics() {
  const [epics, setEpics] = useState<Epic[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadEpics().then(
      (e) => alive && setEpics(e),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, []);
  return { epics, error };
}

export type EpicChild = { key: string; summary: string; parentKey?: string };
export type IssueDetails = { key: string; summary: string; description: string };

// In-memory caches (cleared on page refresh).
const childrenCache = new Map<string, Promise<EpicChild[]>>();
const issueCache = new Map<string, Promise<IssueDetails>>();

function cached<T>(map: Map<string, Promise<T>>, key: string, url: string, field: string) {
  let p = map.get(key);
  if (!p) {
    p = fetch(url)
      .then(async (r) => {
        if (!r.ok) throw new Error(`Jira request failed (${r.status})`);
        return ((await r.json()) as Record<string, T>)[field];
      })
      .catch((e) => {
        map.delete(key);
        throw e;
      });
    map.set(key, p);
  }
  return p;
}

export const loadChildren = (epicKey: string) =>
  cached(childrenCache, epicKey, `/api/epics/${epicKey}/children`, "children");
export const loadIssue = (key: string) =>
  cached(issueCache, key, `/api/issues/${key}`, "issue");

function useLoaded<T>(load: (() => Promise<T>) | null, dep: string | null) {
  const [state, setState] = useState<{ dep: string | null; data?: T; error?: string }>({ dep });
  useEffect(() => {
    if (!load) return;
    let alive = true;
    load().then(
      (data) => alive && setState({ dep, data }),
      (e: Error) => alive && setState({ dep, error: e.message }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dep]);
  const current = state.dep === dep ? state : { dep };
  return { data: current.data, error: current.error };
}

export function useChildren(epicKey: string | null) {
  const [nonce, setNonce] = useState(0);
  const result = useLoaded(epicKey ? () => loadChildren(epicKey) : null, epicKey && `${epicKey}#${nonce}`);
  const refresh = () => {
    if (!epicKey) return;
    childrenCache.delete(epicKey);
    setNonce((n) => n + 1);
  };
  return { ...result, refresh };
}
export const useIssue = (key: string | null) =>
  useLoaded(key ? () => loadIssue(key) : null, key);
