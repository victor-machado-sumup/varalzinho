"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { Block, GanttState } from "./types";
import LoginForm from "./LoginForm";
import AddProjectDialog from "./AddProjectDialog";
import BlockTitleField from "./BlockTitleField";
import { useIssue } from "./epics";
import { useRemoteSync } from "./useRemoteSync";
import {
  addDays,
  dayNum,
  diffDays,
  isWeekend,
  monthLabel,
  monthStart,
  todayIso,
  weekdayLetter,
} from "./date";

const MarkdownField = dynamic(() => import("./MarkdownField"), {
  ssr: false,
  loading: () => <div className="h-40 rounded border opacity-50" />,
});

const JIRA_BASE = "https://sumupteam.atlassian.net";
const BASE_COL = 32;
const ROW_H = 56;
const LABEL_W = 180;
const HEADER_H = 56;
const PALETTE = [
  "#3b82f6", "#ef4444", "#22c55e", "#f59e0b",
  "#a855f7", "#14b8a6", "#ec4899", "#64748b",
];

const uid = () => Math.random().toString(36).slice(2, 10);

const initial: GanttState = {
  projects: [
    { id: "p1", name: "Project A", color: PALETTE[0] },
    { id: "p2", name: "Project B", color: PALETTE[2] },
  ],
  rows: [
    { id: "r1", label: "Row 1" },
    { id: "r2", label: "Row 2" },
    { id: "r3", label: "Row 3" },
  ],
  blocks: [],
};

type Drag =
  | { mode: "draw"; rowId: string; anchor: number; cur: number }
  | { mode: "move"; id: string; grab: number }
  | { mode: "left" | "right"; id: string };

function IssueDescription({ issueKey }: { issueKey: string }) {
  const { data, error } = useIssue(issueKey);
  if (error) return <div className="text-xs text-red-500">Could not load description: {error}</div>;
  if (!data) return <div className="h-40 rounded border opacity-50" />;
  if (!data.description) return <div className="text-xs opacity-60">No description in Jira.</div>;
  return <MarkdownField key={data.key} readOnly value={data.description} />;
}

export default function GanttApp() {
  const [state, setState] = useState<GanttState>(initial);
  const [today, setToday] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState("p1");
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Drag | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [drawingMode, setDrawingMode] = useState(false);
  const COL = expanded ? BASE_COL * 2 : BASE_COL;
  const [addingProject, setAddingProject] = useState(false);
  const [panelW, setPanelW] = useState(432);
  const dragRef = useRef<Drag | null>(null);
  const tracksRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sync = useRemoteSync(state, (s) => {
    setState(s);
    if (s.projects[0]) setActiveProject(s.projects[0].id);
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(todayIso());
  }, []);

  const rangeStart = today ? monthStart(today, -1) : null;
  const totalDays =
    today && rangeStart ? diffDays(rangeStart, monthStart(today, 5)) : 0;

  // Scroll to today on first render of the chart.
  useEffect(() => {
    if (!today || !rangeStart || !scrollRef.current) return;
    scrollRef.current.scrollLeft = Math.max(
      0,
      diffDays(rangeStart, today) * COL - 40,
    );
    // Only on first render of the chart; toggling the view mode keeps its own scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, rangeStart]);

  // Close the side panel when clicking outside the chart and the panel.
  useEffect(() => {
    if (!selected) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!(t instanceof Element)) return;
      if (contentRef.current?.contains(t) || asideRef.current?.contains(t)) return;
      // Clicks on the chart's scrollbars shouldn't close the panel.
      const sc = scrollRef.current;
      if (sc && t === sc) {
        const r = sc.getBoundingClientRect();
        if (e.clientX > r.left + sc.clientWidth || e.clientY > r.top + sc.clientHeight) return;
      }
      // Editor popups (link dialog etc.) are rendered in portals outside the panel.
      if (t.closest(".mdxeditor-popup-container, [role='dialog'], [data-radix-popper-content-wrapper]")) return;
      setSelected(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [selected]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        setState((s) => ({ ...s, blocks: s.blocks.filter((b) => b.id !== selected) }));
        setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  if (sync.phase === "login")
    return <LoginForm initialError={sync.message} onSubmit={sync.login} />;
  if (!today || !rangeStart || sync.phase === "loading")
    return <div className="p-6 text-sm">Loading…</div>;

  const days = Array.from({ length: totalDays }, (_, i) => addDays(rangeStart, i));
  const months: { label: string; count: number }[] = [];
  for (const d of days) {
    const label = monthLabel(d);
    const last = months[months.length - 1];
    if (last && last.label === label) last.count++;
    else months.push({ label, count: 1 });
  }
  const projectById = new Map(state.projects.map((p) => [p.id, p]));
  const maxDay = totalDays - 1;
  const clamp = (n: number) => Math.min(maxDay, Math.max(0, n));

  const update = (id: string, patch: Partial<Block>) =>
    setState((s) => ({
      ...s,
      blocks: s.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));

  const pointerPos = (e: React.PointerEvent) => {
    const r = tracksRef.current!.getBoundingClientRect();
    return {
      day: clamp(Math.floor((e.clientX - r.left) / COL)),
      rowIdx: Math.floor((e.clientY - r.top) / ROW_H),
    };
  };

  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDraft(d);
  };

  const onTracksDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const { day, rowIdx } = pointerPos(e);
    const row = state.rows[rowIdx];
    if (!row) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-block]");
    e.currentTarget.setPointerCapture(e.pointerId);
    if (target) {
      const b = state.blocks.find((x) => x.id === target.dataset.block)!;
      setSelected(b.id);
      const edge = (e.target as HTMLElement).dataset.edge;
      if (edge === "left") setDrag({ mode: "left", id: b.id });
      else if (edge === "right") setDrag({ mode: "right", id: b.id });
      else setDrag({ mode: "move", id: b.id, grab: day - diffDays(rangeStart, b.start) });
    } else {
      setSelected(null);
      if (!projectById.has(activeProject)) return;
      setDrag({ mode: "draw", rowId: row.id, anchor: day, cur: day });
    }
  };

  const onTracksMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const { day, rowIdx } = pointerPos(e);
    if (d.mode === "draw") {
      setDrag({ ...d, cur: day });
      return;
    }
    const b = state.blocks.find((x) => x.id === d.id);
    if (!b) return;
    const s = diffDays(rangeStart, b.start);
    const en = diffDays(rangeStart, b.end);
    if (d.mode === "move") {
      const len = en - s;
      const ns = Math.min(maxDay - len, Math.max(0, day - d.grab));
      const row = state.rows[Math.min(state.rows.length - 1, Math.max(0, rowIdx))];
      update(b.id, {
        start: addDays(rangeStart, ns),
        end: addDays(rangeStart, ns + len),
        rowId: row.id,
      });
    } else if (d.mode === "left") {
      update(b.id, { start: addDays(rangeStart, Math.min(day, en)) });
    } else {
      update(b.id, { end: addDays(rangeStart, Math.max(day, s)) });
    }
  };

  const onTracksUp = () => {
    const d = dragRef.current;
    if (d?.mode === "draw") {
      const lo = Math.min(d.anchor, d.cur);
      const hi = Math.max(d.anchor, d.cur);
      const id = uid();
      setState((s) => ({
        ...s,
        blocks: [
          ...s.blocks,
          {
            id,
            rowId: d.rowId,
            projectId: activeProject,
            start: addDays(rangeStart, lo),
            end: addDays(rangeStart, hi),
          },
        ],
      }));
      setSelected(id);
    }
    setDrag(null);
  };

  const sel = state.blocks.find((b) => b.id === selected);
  const rowIndex = (id: string) => state.rows.findIndex((r) => r.id === id);
  const tracksW = totalDays * COL;

  const renderBlock = (
    key: string,
    rowId: string,
    s: number,
    e: number,
    color: string,
    label: string,
    id?: string,
    sub?: string,
  ) => (
    <div
      key={key}
      data-block={id}
      className={`absolute flex flex-col justify-start gap-1 overflow-hidden pt-1.5 rounded font-medium text-white shadow-sm ${
        id ? "cursor-grab" : "pointer-events-none opacity-60"
      } ${id && id === selected ? "ring-2 ring-black dark:ring-white" : ""}`}
      style={{
        left: s * COL + 1,
        width: (e - s + 1) * COL - 2,
        top: rowIndex(rowId) * ROW_H + 6,
        height: ROW_H - 12,
        background: color,
      }}
    >
      {id && !state.blocks.find((b) => b.id === id)?.issueKey && (
        <span
          title="Not linked to a Jira issue"
          className="pointer-events-none absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500"
        />
      )}
      {id && (
        <div data-edge="left" className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" />
      )}
      <span className="pointer-events-none truncate px-2 text-[11px] leading-none">{label}</span>
      {sub && (
        <span className="pointer-events-none truncate px-2 text-[13px] leading-none">{sub}</span>
      )}
      {id && (
        <div data-edge="right" className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />
      )}
    </div>
  );

  return (
    <div className="flex h-screen flex-col">
      {addingProject && (
        <AddProjectDialog
          usedKeys={state.projects.flatMap((p) => (p.epicKey ? [p.epicKey] : []))}
          onCancel={() => setAddingProject(false)}
          onSubmit={({ name, epicKey, color }) => {
            const p = { id: uid(), name, epicKey, color: color ?? PALETTE[state.projects.length % PALETTE.length] };
            setState((s) => ({ ...s, projects: [...s.projects, p] }));
            setActiveProject(p.id);
            setAddingProject(false);
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-3 border-b border-black/10 p-3 text-sm dark:border-white/15">
        <strong>Gantt</strong>
        <button
          className="rounded border px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10"
          onClick={() =>
            setState((s) => ({
              ...s,
              rows: [...s.rows, { id: uid(), label: `Row ${s.rows.length + 1}` }],
            }))
          }
        >
          + Row
        </button>
        <button
          className="rounded border px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10"
          onClick={() => setAddingProject(true)}
        >
          + Project
        </button>
        <button
          className="rounded border px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10"
          onClick={() => {
            if (!scrollRef.current) return;
            scrollRef.current.scrollTo({
              left: Math.max(0, diffDays(rangeStart, today) * COL - 40),
              behavior: "smooth",
            });
          }}
        >
          Today
        </button>
        <button
          className="rounded border px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10"
          onClick={() => {
            const sc = scrollRef.current;
            const ratio = expanded ? 0.5 : 2;
            setExpanded(!expanded);
            // Keep the same part of the timeline in view after the width change.
            if (sc) requestAnimationFrame(() => (sc.scrollLeft *= ratio));
          }}
        >
          {expanded ? "Collapse" : "Expand"}
        </button>
        <button
          aria-pressed={drawingMode}
          title="Hide the side panel while dragging and resizing blocks"
          className={`rounded border px-2 py-1 ${
            drawingMode ? "bg-black text-white dark:bg-white dark:text-black" : "hover:bg-black/5 dark:hover:bg-white/10"
          }`}
          onClick={() => setDrawingMode(!drawingMode)}
        >
          Drawing mode
        </button>
        <span className="opacity-60">Draw: drag on a row with the active project (radio) selected.</span>
        <span className="ml-auto flex items-center gap-3">
          <span
            className={sync.status === "error" ? "text-red-500" : "opacity-60"}
            title={sync.message ?? undefined}
          >
            {
              {
                saved: "Saved",
                dirty: "Unsaved changes",
                saving: "Saving…",
                error: `Save failed${sync.message ? `: ${sync.message}` : ""}`,
              }[sync.status]
            }
          </span>
          <button
            className="rounded border px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10"
            onClick={sync.logout}
          >
            Sign out
          </button>
        </span>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-black/10 p-3 text-sm dark:border-white/15">
        {state.projects.map((p) => (
          <div
            key={p.id}
            className={`flex items-center gap-2 rounded border px-2 py-1 ${
              activeProject === p.id ? "border-black dark:border-white" : "border-transparent bg-black/5 dark:bg-white/10"
            }`}
          >
            <input
              type="radio"
              name="active"
              checked={activeProject === p.id}
              onChange={() => setActiveProject(p.id)}
            />
            <input
              type="color"
              value={p.color}
              className="h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
              onChange={(e) =>
                setState((s) => ({
                  ...s,
                  projects: s.projects.map((x) => (x.id === p.id ? { ...x, color: e.target.value } : x)),
                }))
              }
            />
            <div className="flex flex-col leading-tight">
              {p.epicKey && (
                <a
                  href={`${JIRA_BASE}/browse/${p.epicKey}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] underline opacity-70 hover:opacity-100"
                >
                  {p.epicKey}
                </a>
              )}
              <input
                value={p.name}
                className="w-80 bg-transparent outline-none"
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    projects: s.projects.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)),
                  }))
                }
              />
            </div>
            <button
              title="Double click to delete project (and its blocks)"
              className="opacity-60 hover:opacity-100"
              onDoubleClick={() => {
                setState((s) => ({
                  ...s,
                  projects: s.projects.filter((x) => x.id !== p.id),
                  blocks: s.blocks.filter((b) => b.projectId !== p.id),
                }));
                if (activeProject === p.id) {
                  const next = state.projects.find((x) => x.id !== p.id);
                  setActiveProject(next?.id ?? "");
                }
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
      <div ref={scrollRef} className="relative flex-1 overflow-auto">
        <div ref={contentRef} style={{ width: LABEL_W + tracksW }}>
          {/* Header */}
          <div className="sticky top-0 z-20 flex bg-background" style={{ height: HEADER_H }}>
            <div
              className="sticky left-0 z-30 border-b border-r border-black/15 bg-background dark:border-white/20"
              style={{ width: LABEL_W }}
            />
            <div style={{ width: tracksW }}>
              <div className="flex h-7 border-b border-black/15 dark:border-white/20">
                {months.map((m) => (
                  <div
                    key={m.label}
                    className="truncate border-r border-black/15 px-2 text-xs font-semibold leading-7 dark:border-white/20"
                    style={{ width: m.count * COL }}
                  >
                    {m.label}
                  </div>
                ))}
              </div>
              <div className="flex h-7 border-b border-black/15 dark:border-white/20">
                {days.map((d) => (
                  <div
                    key={d}
                    className={`flex flex-col items-center justify-center text-[10px] leading-tight ${
                      isWeekend(d) ? "bg-black/10 opacity-60 dark:bg-white/15" : ""
                    } ${d === today ? "bg-red-500 font-bold text-white opacity-100" : ""}`}
                    style={{ width: COL }}
                  >
                    <span>{weekdayLetter(d)}</span>
                    <span>{dayNum(d)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="flex">
            <div className="sticky left-0 z-10 bg-background" style={{ width: LABEL_W }}>
              {state.rows.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-1 border-b border-r border-black/15 px-2 dark:border-white/20"
                  style={{ height: ROW_H }}
                >
                  <input
                    value={r.label}
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        rows: s.rows.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)),
                      }))
                    }
                  />
                  <button
                    title="Double click to delete row"
                    className="opacity-50 hover:opacity-100"
                    onDoubleClick={() =>
                      setState((s) => ({
                        ...s,
                        rows: s.rows.filter((x) => x.id !== r.id),
                        blocks: s.blocks.filter((b) => b.rowId !== r.id),
                      }))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div
              ref={tracksRef}
              className="relative touch-none select-none"
              style={{ width: tracksW, height: state.rows.length * ROW_H }}
              onPointerDown={onTracksDown}
              onPointerMove={onTracksMove}
              onPointerUp={onTracksUp}
              onPointerCancel={onTracksUp}
            >
              <div className="absolute inset-0 flex">
                {days.map((d) => (
                  <div
                    key={d}
                    className={`border-r border-black/5 dark:border-white/5 ${
                      isWeekend(d) ? "bg-black/10 dark:bg-white/10" : ""
                    } ${d === today ? "bg-red-500/10" : ""}`}
                    style={{ width: COL }}
                  />
                ))}
              </div>
              {state.rows.map((r, i) => (
                <div
                  key={r.id}
                  className="pointer-events-none absolute inset-x-0 border-b border-black/15 dark:border-white/20"
                  style={{ top: (i + 1) * ROW_H - 1 }}
                />
              ))}
              {state.blocks.map((b) => {
                const p = projectById.get(b.projectId);
                if (!p || rowIndex(b.rowId) < 0) return null;
                return renderBlock(
                  b.id,
                  b.rowId,
                  diffDays(rangeStart, b.start),
                  diffDays(rangeStart, b.end),
                  p.color,
                  p.name,
                  b.id,
                  b.title?.trim() || undefined,
                );
              })}
              {draft?.mode === "draw" &&
                renderBlock(
                  "draft",
                  draft.rowId,
                  Math.min(draft.anchor, draft.cur),
                  Math.max(draft.anchor, draft.cur),
                  projectById.get(activeProject)?.color ?? "#888",
                  projectById.get(activeProject)?.name ?? "",
                )}
            </div>
          </div>
        </div>
      </div>
      {sel && !drawingMode && (
        <aside
          ref={asideRef}
          className="relative flex shrink-0 flex-col gap-3 overflow-auto border-l border-black/10 p-4 text-sm dark:border-white/15"
          style={{ width: panelW }}
        >
          <div
            className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize hover:bg-blue-500/40"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              setPanelW(
                Math.min(
                  window.innerWidth * 0.8,
                  Math.max(220, window.innerWidth - e.clientX),
                ),
              );
            }}
          />
          <div className="flex items-center justify-between">
            <strong>Block</strong>
            <button className="opacity-60 hover:opacity-100" onClick={() => setSelected(null)}>
              ×
            </button>
          </div>
          <div className="flex flex-col gap-1">
            {sel.issueKey && (
              <a
                href={`${JIRA_BASE}/browse/${sel.issueKey}`}
                target="_blank"
                rel="noreferrer"
                className="text-xs underline opacity-70 hover:opacity-100"
              >
                {sel.issueKey}
              </a>
            )}
            Title
            <BlockTitleField
              epicKey={projectById.get(sel.projectId)?.epicKey}
              usedKeys={state.blocks.flatMap((b) => (b.issueKey ? [b.issueKey] : []))}
              value={sel.title ?? ""}
              placeholder={projectById.get(sel.projectId)?.name}
              onType={(title) => update(sel.id, { title, issueKey: undefined })}
              onPick={(c) => update(sel.id, { title: c.summary, issueKey: c.key })}
            />
          </div>
          <div className="flex flex-col gap-1">
            Description
            {sel.issueKey ? (
              <IssueDescription issueKey={sel.issueKey} />
            ) : (
              <MarkdownField
                key={sel.id}
                value={sel.description ?? ""}
                onChange={(md) => update(sel.id, { description: md })}
              />
            )}
          </div>
          <label className="flex flex-col gap-1">
            Project
            <select
              value={sel.projectId}
              className="rounded border bg-transparent px-2 py-1"
              onChange={(e) => update(sel.id, { projectId: e.target.value })}
            >
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <div className="opacity-60">{sel.start} → {sel.end}</div>
          <button
            className="rounded border px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10"
            onClick={() => {
              setState((s) => ({ ...s, blocks: s.blocks.filter((b) => b.id !== sel.id) }));
              setSelected(null);
            }}
          >
            Delete block
          </button>
        </aside>
      )}
      </div>
    </div>
  );
}
