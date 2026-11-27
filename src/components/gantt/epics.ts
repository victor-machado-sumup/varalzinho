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
