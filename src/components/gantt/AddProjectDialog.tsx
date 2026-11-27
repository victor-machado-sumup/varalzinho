"use client";

import { useState } from "react";
import { useEpics, type Epic } from "./epics";

const label = (e: Epic) => `${e.key} - ${e.summary}`;

export default function AddProjectDialog({
  usedKeys,
  onSubmit,
  onCancel,
}: {
  usedKeys: string[];
  onSubmit: (p: { name: string; epicKey?: string; color?: string }) => void;
  onCancel: () => void;
}) {
  const { epics, error } = useEpics();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Epic | null>(null);
  const [open, setOpen] = useState(true);
  const [hi, setHi] = useState(0);

  const q = text.trim().toLowerCase();
  const matches = (epics ?? [])
    .filter((e) => !usedKeys.includes(e.key))
    .filter((e) => !q || label(e).toLowerCase().includes(q))
    .slice(0, 50);

  const pick = (e: Epic) => {
    setPicked(e);
    setText(label(e));
    setOpen(false);
  };
  const submit = () => {
    if (picked) onSubmit({ name: picked.summary, epicKey: picked.key, color: picked.color });
    else if (text.trim()) onSubmit({ name: text.trim() });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-32">
      <div
        role="dialog"
        aria-modal="true"
        className="w-[32rem] rounded border bg-background p-4 text-sm shadow-lg"
      >
        <div className="mb-2 font-semibold">Add project</div>
        <div className="relative">
          <input
            autoFocus
            role="combobox"
            aria-expanded={open}
            aria-controls="epic-list"
            value={text}
            placeholder={epics ? "Search an Epic or type a custom name" : "Loading epics…"}
            className="w-full rounded border bg-transparent px-2 py-1 outline-none"
            onChange={(e) => {
              setText(e.target.value);
              setPicked(null);
              setOpen(true);
              setHi(0);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (open && matches.length) setOpen(false);
                else onCancel();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(true);
                setHi((h) => Math.min(h + 1, matches.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHi((h) => Math.max(h - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (open && !picked && matches[hi]) pick(matches[hi]);
                else submit();
              }
            }}
          />
          {open && matches.length > 0 && (
            <ul
              role="listbox"
              id="epic-list"
              className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded border bg-background shadow"
            >
              {matches.map((e, i) => (
                <li
                  key={e.key}
                  role="option"
                  aria-selected={i === hi}
                  className={`cursor-pointer px-2 py-1 ${i === hi ? "bg-black/10 dark:bg-white/15" : ""}`}
                  onMouseEnter={() => setHi(i)}
                  onMouseDown={(ev) => {
                    ev.preventDefault();
                    pick(e);
                  }}
                >
                  {label(e)}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-1 text-xs opacity-60">
          {error
            ? `Could not load Jira epics: ${error}. You can still type a custom name.`
            : picked
              ? `Linked to ${picked.key}; the Epic title is used as the initial, editable name.`
              : "Not selecting an Epic creates a project with the typed name."}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="rounded border px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10" onClick={onCancel}>
            Cancel
          </button>
          <button
            disabled={!picked && !text.trim()}
            className="rounded border px-2 py-1 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
            onClick={submit}
          >
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
