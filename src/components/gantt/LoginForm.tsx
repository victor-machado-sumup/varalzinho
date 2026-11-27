"use client";

import { useState } from "react";

export default function LoginForm({
  initialError,
  onSubmit,
}: {
  initialError: string | null;
  onSubmit: (email: string, token: string) => Promise<string | null>;
}) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex h-screen items-center justify-center p-6">
      <form
        className="flex w-full max-w-md flex-col gap-3 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(await onSubmit(email, token));
          setBusy(false);
        }}
      >
        <h1 className="text-lg font-semibold">Connect to Jira</h1>
        <p className="opacity-70">
          Data is stored as an attachment on RCVBLS-2170. Generate an API token at{" "}
          <a
            className="underline"
            href="https://id.atlassian.com/manage-profile/security/api-tokens"
            target="_blank"
            rel="noreferrer"
          >
            id.atlassian.com/manage-profile/security/api-tokens
          </a>
          .
        </p>
        <input
          className="rounded border bg-transparent px-2 py-1"
          type="email"
          placeholder="Atlassian account email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          className="rounded border bg-transparent px-2 py-1"
          type="password"
          placeholder="API token"
          autoComplete="off"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        {error && <p className="text-red-500">{error}</p>}
        <button
          className="rounded border px-2 py-1 hover:bg-black/5 disabled:opacity-50 dark:hover:bg-white/10"
          disabled={busy}
        >
          {busy ? "Checking…" : "Connect"}
        </button>
      </form>
    </div>
  );
}
