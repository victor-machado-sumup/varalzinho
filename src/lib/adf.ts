// Best-effort Atlassian Document Format (ADF) -> Markdown converter.

type Mark = { type: string; attrs?: Record<string, unknown> };
type Node = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Mark[];
  content?: Node[];
};

const escapeText = (t: string) => t.replace(/([\\`*_[\]<>])/g, "\\$1");

function wrapMark(text: string, mark: Mark): string {
  if (!text.trim()) return text;
  const [, lead = "", core = "", trail = ""] = text.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? [];
  switch (mark.type) {
    case "strong":
      return `${lead}**${core}**${trail}`;
    case "em":
      return `${lead}*${core}*${trail}`;
    case "strike":
      return `${lead}~~${core}~~${trail}`;
    case "link": {
      const href = String(mark.attrs?.href ?? "");
      return href ? `${lead}[${core}](${href})${trail}` : text;
    }
    default:
      return text; // underline, textColor, subsup, ... have no Markdown form
  }
}

function inlineNode(n: Node): string {
  switch (n.type) {
    case "text": {
      const marks = n.marks ?? [];
      const isCode = marks.some((m) => m.type === "code");
      let out = isCode ? `\`${(n.text ?? "").replace(/`/g, "'")}\`` : escapeText(n.text ?? "");
      for (const m of marks) if (m.type !== "code") out = wrapMark(out, m);
      return out;
    }
    case "hardBreak":
      return "  \n";
    case "mention":
      return escapeText(String(n.attrs?.text ?? "@someone"));
    case "emoji":
      return String(n.attrs?.text ?? n.attrs?.shortName ?? "");
    case "status":
      return `\`${String(n.attrs?.text ?? "")}\``;
    case "date": {
      const ts = Number(n.attrs?.timestamp);
      return Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : "";
    }
    case "inlineCard":
    case "blockCard": {
      const url = String(n.attrs?.url ?? "");
      return url ? `[${url}](${url})` : "";
    }
    case "mediaInline":
      return "";
    default:
      return inline(n.content);
  }
}

const inline = (nodes?: Node[]) => (nodes ?? []).map(inlineNode).join("");

const indent = (s: string, pad: string) =>
  s
    .split("\n")
    .map((l) => (l ? pad + l : l))
    .join("\n");

function listItems(items: Node[], ordered: boolean, start = 1): string {
  return items
    .map((item, idx) => {
      const marker = ordered ? `${start + idx}. ` : "- ";
      const parts = (item.content ?? []).map((c) => block(c)).filter(Boolean);
      const body = parts.join("\n");
      const lines = body.split("\n");
      return marker + lines[0] + (lines.length > 1 ? "\n" + indent(lines.slice(1).join("\n"), " ".repeat(marker.length)) : "");
    })
    .join("\n");
}

function table(n: Node): string {
  const rows = (n.content ?? []).map((row) =>
    (row.content ?? []).map((cell) =>
      (cell.content ?? [])
        .map((c) => block(c))
        .join(" ")
        .replace(/\s*\n\s*/g, " ")
        .replace(/\|/g, "\\|")
        .trim(),
    ),
  );
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(width - r.length).fill("")];
  const line = (r: string[]) => `| ${pad(r).join(" | ")} |`;
  return [line(rows[0]), line(Array(width).fill("---")), ...rows.slice(1).map(line)].join("\n");
}

function block(n: Node): string {
  switch (n.type) {
    case "paragraph":
      return inline(n.content);
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(n.attrs?.level) || 1));
      return `${"#".repeat(level)} ${inline(n.content)}`;
    }
    case "bulletList":
      return listItems(n.content ?? [], false);
    case "orderedList":
      return listItems(n.content ?? [], true, Number(n.attrs?.order) || 1);
    case "taskList":
    case "decisionList":
      return (n.content ?? [])
        .map((item) => {
          const done = item.attrs?.state === "DONE";
          return `- ${done ? "(done) " : ""}${inline(item.content)}`;
        })
        .join("\n");
    case "codeBlock": {
      const lang = String(n.attrs?.language ?? "");
      const code = (n.content ?? []).map((c) => c.text ?? "").join("");
      return "```" + lang + "\n" + code + "\n```";
    }
    case "blockquote":
    case "panel":
      return indent(blocks(n.content), "> ").replace(/^(?! *>)/gm, "> ");
    case "rule":
      return "---";
    case "table":
      return table(n);
    case "expand":
    case "nestedExpand": {
      const title = String(n.attrs?.title ?? "");
      return [title && `**${escapeText(title)}**`, blocks(n.content)].filter(Boolean).join("\n\n");
    }
    case "mediaSingle":
    case "mediaGroup":
    case "media":
      return "_[attachment]_";
    case "blockCard":
    case "embedCard":
      return inlineNode({ ...n, type: "blockCard" });
    default:
      return n.content ? blocks(n.content) : inlineNode(n);
  }
}

function blocks(nodes?: Node[]): string {
  return (nodes ?? [])
    .map((n) => block(n))
    .filter((s) => s !== "")
    .join("\n\n");
}

export function adfToMarkdown(doc: unknown): string {
  if (!doc) return "";
  if (typeof doc === "string") return doc;
  try {
    return blocks((doc as Node).content).trim();
  } catch {
    return "";
  }
}
