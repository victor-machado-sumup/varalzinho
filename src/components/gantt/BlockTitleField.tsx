"use client";

import { useState } from "react";
import { useChildren, type EpicChild } from "./epics";

const label = (c: EpicChild) => `${c.key} - ${c.summary}`;

/** Title input; when `epicKey` is set it autocompletes the Epic's open children. */
export default function BlockTitleField({
  epicKey,
  usedKeys = [],
  value,
  placeholder,
  onType,
  onPick,
}: {
  epicKey?: string;
  usedKeys?: string[];
  value: string;
  placeholder?: string;
  onType: (text: string) => void;
  onPick: (child: EpicChild) => void;
}) {
  const { data, error, refresh } = useChildren(epicKey ?? null);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);

  const q = value.trim().toLowerCase();
  const matches = (data ?? [])
    .filter((c) => !usedKeys.includes(c.key))
    .filter((c) => !q || label(c).toLowerCase().includes(q)).slice(0, 50);
  const pick = (c: EpicChild) => {
    onPick(c);
    setOpen(false);
  };

  return (
    <div className="relative">
      <input
        value={value}
        placeholder={placeholder}
        role={epicKey ? "combobox" : undefined}
        aria-expanded={epicKey ? open : undefined}
        aria-controls={epicKey ? "child-list" : undefined}
        className={`w-full rounded border bg-transparent py-1 pl-2 ${epicKey ? "pr-8" : "pr-2"}`}
        onChange={(e) => {
          onType(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!epicKey) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setHi((h) => Math.min(h + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter" && open && matches[hi]) {
            e.preventDefault();
            pick(matches[hi]);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {epicKey && (
        <button
          type="button"
          title="Refresh Epic issues"
          aria-label="Refresh Epic issues"
          className="absolute right-1 top-1 rounded px-1 opacity-70 hover:opacity-100"
          onClick={refresh}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={!data && !error ? "animate-spin" : ""}>
            <path d="M21 12a9 9 0 1 1-3-6.7" />
            <path d="M21 3v6h-6" />
          </svg>
        </button>
      )}
      {epicKey && open && matches.length > 0 && (
        <ul
          id="child-list"
          role="listbox"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded border bg-background shadow"
        >
          {matches.map((c, i) => (
            <li
              key={c.key}
              role="option"
              aria-selected={i === hi}
              className={`cursor-pointer px-2 py-1 ${i === hi ? "bg-black/10 dark:bg-white/15" : ""}`}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(ev) => {
                ev.preventDefault();
                pick(c);
              }}
            >
              {label(c)}
              {c.parentKey && <span className="ml-1 text-xs opacity-60">(subtask of {c.parentKey})</span>}
            </li>
          ))}
        </ul>
      )}
      {epicKey && !data && !error && <div className="mt-1 text-xs opacity-60">Loading Epic issues…</div>}
      {epicKey && error && <div className="mt-1 text-xs text-red-500">Could not load Epic issues: {error}</div>}
    </div>
  );
}
