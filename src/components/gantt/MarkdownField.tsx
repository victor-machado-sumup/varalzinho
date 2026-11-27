"use client";

import "@mdxeditor/editor/style.css";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { $createParagraphNode } from "lexical";
import {
  applyListType$,
  BoldItalicUnderlineToggles,
  codeBlockPlugin,
  CodeToggle,
  convertSelectionToNode$,
  CreateLink,
  currentBlockType$,
  currentListType$,
  headingsPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  ListsToggle,
  markdownShortcutPlugin,
  MDXEditor,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  UndoRedo,
  useCellValues,
  usePublisher,
} from "@mdxeditor/editor";
import { useSyncExternalStore } from "react";

const subscribeDark = (cb: () => void) => {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const BLOCK_OPTIONS = [
  { value: "paragraph", label: "Paragraph" },
  { value: "quote", label: "Quote" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "h4", label: "Heading 4" },
  { value: "h5", label: "Heading 5" },
  { value: "h6", label: "Heading 6" },
  { value: "bullet", label: "Bulleted list" },
  { value: "number", label: "Numbered list" },
];

function BlockTypeDropdown() {
  const [blockType, listType] = useCellValues(currentBlockType$, currentListType$);
  const convert = usePublisher(convertSelectionToNode$);
  const applyList = usePublisher(applyListType$);
  const value = listType || blockType || "paragraph";

  const onChange = (next: string) => {
    if (next === "bullet" || next === "number") {
      if (listType !== next) applyList(next);
      return;
    }
    if (listType) applyList(listType); // toggles the list off
    if (next === "quote") convert(() => $createQuoteNode());
    else if (next === "paragraph") convert(() => $createParagraphNode());
    else if (/^h[1-6]$/.test(next))
      convert(() => $createHeadingNode(next as "h1" | "h2" | "h3" | "h4" | "h5" | "h6"));
  };

  return (
    <select
      title="Block type"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="gantt-md-select"
    >
      {!BLOCK_OPTIONS.some((o) => o.value === value) && <option value={value}>{value}</option>}
      {BLOCK_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

type Props = {
  value: string;
  onChange?: (markdown: string) => void;
  readOnly?: boolean;
};

/** Markdown-backed WYSIWYG. `value` is the raw markdown string that gets stored. */
export default function MarkdownField({ value, onChange, readOnly }: Props) {
  const dark = useSyncExternalStore(
    subscribeDark,
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false,
  );
  return (
    <MDXEditor
      className={`gantt-md ${dark ? "dark-theme dark-editor" : ""}`}
      contentEditableClassName="mdx-content"
      markdown={value}
      readOnly={readOnly}
      onChange={(md, initialNormalize) => {
        // Ignore the normalization pass on load so stored text is never rewritten
        // unless the user actually edits.
        if (!initialNormalize) onChange?.(md);
      }}
      plugins={[
        headingsPlugin(),
        listsPlugin(),
        quotePlugin(),
        thematicBreakPlugin(),
        codeBlockPlugin({ defaultCodeBlockLanguage: "" }),
        tablePlugin(),
        linkPlugin(),
        linkDialogPlugin(),
        markdownShortcutPlugin(),
        ...(readOnly ? [] : [toolbarPlugin({
          toolbarContents: () => (
            <>
              <UndoRedo />
              <BlockTypeDropdown />
              <BoldItalicUnderlineToggles options={["Bold", "Italic"]} />
              <CodeToggle />
              <ListsToggle options={["bullet", "number"]} />
              <CreateLink />
            </>
          ),
        })]),
      ]}
    />
  );
}
