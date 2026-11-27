"use client";

import { useEffect, useRef, useState } from "react";
import type { GanttState } from "./types";

export type Phase = "loading" | "login" | "ready";
export type SyncStatus = "saved" | "dirty" | "saving" | "error";

// Jira Cloud rate limits are dynamic (429 + Retry-After); a few seconds of
// debounce keeps us far below them for a single small JSON file.
const DEBOUNCE_MS = 3000;
const ERROR_RETRY_MS = 10_000;

const isState = (s: unknown): s is GanttState => {
  const x = s as GanttState | null;
  return (
    !!x &&
    Array.isArray(x.projects) &&
    Array.isArray(x.rows) &&
    Array.isArray(x.blocks)
  );
};

export function useRemoteSync(
  state: GanttState,
  replace: (s: GanttState) => void,
) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [status, setStatus] = useState<SyncStatus>("saved");
  const [message, setMessage] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const json = JSON.stringify(state);
  const jsonRef = useRef(json);
  const savedRef = useRef(json);
  const loadedRef = useRef(false);
  const savingRef = useRef(false);
  const delayRef = useRef<number | null>(null);

  useEffect(() => {
    jsonRef.current = json;
  });

  const load = async () => {
    setPhase("loading");
    setMessage(null);
    try {
      const res = await fetch("/api/state");
      if (res.status === 401) return setPhase("login");
      if (!res.ok) throw new Error((await res.json()).error ?? "Load failed");
      const { state: remote } = (await res.json()) as { state: unknown };
      if (remote == null) {
        savedRef.current = jsonRef.current;
      } else if (isState(remote)) {
        savedRef.current = JSON.stringify(remote);
        replace(remote);
      } else {
        throw new Error("The stored attachment has an unexpected format");
      }
      loadedRef.current = true;
      setPhase("ready");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Load failed");
      setPhase("login");
    }
  };

  // Initial load.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced save.
  useEffect(() => {
    if (phase !== "ready") return;
    if (json === savedRef.current) {
      setStatus((s) => (s === "saving" ? s : "saved"));
      return;
    }
    setStatus((s) => (s === "saving" ? s : "dirty"));
    const delay = delayRef.current ?? DEBOUNCE_MS;
    delayRef.current = null;
    const t = setTimeout(async () => {
      if (savingRef.current) {
        setTimeout(() => setTick((n) => n + 1), 500);
        return;
      }
      savingRef.current = true;
      setStatus("saving");
      try {
        const res = await fetch("/api/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: json,
        });
        if (res.status === 401) {
          setStatus("dirty");
          setMessage(null);
          setPhase("login");
          return;
        }
        if (res.status === 429) {
          const { retryAfter } = await res.json();
          delayRef.current = Math.max(1, Number(retryAfter) || 10) * 1000;
          throw new Error("Rate limited by Jira, retrying");
        }
        if (!res.ok) throw new Error((await res.json()).error ?? "Save failed");
        savedRef.current = json;
        setMessage(null);
        setStatus(jsonRef.current === json ? "saved" : "dirty");
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Save failed");
        setStatus("error");
        delayRef.current ??= ERROR_RETRY_MS;
      } finally {
        savingRef.current = false;
        setTick((n) => n + 1);
      }
    }, delay);
    return () => clearTimeout(t);
  }, [json, phase, tick]);

  // Warn when leaving with unsaved changes.
  const unsaved = status !== "saved";
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unsaved]);

  const login = async (email: string, token: string) => {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, token }),
    });
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: "" }));
      return error === "unauthorized"
        ? "Jira rejected these credentials."
        : error || "Login failed";
    }
    if (loadedRef.current) setPhase("ready");
    else await load();
    return null;
  };

  const logout = async () => {
    await fetch("/api/session", { method: "DELETE" });
    setPhase("login");
  };

  return { phase, status, message, login, logout };
}
