export type Project = { id: string; name: string; color: string; epicKey?: string };
export type Row = { id: string; label: string };
export type Block = {
  id: string;
  rowId: string;
  projectId: string;
  start: string; // ISO yyyy-mm-dd
  end: string; // inclusive
  issueKey?: string; // linked Jira issue; title follows it, description comes from Jira
  title?: string;
  description?: string;
};
export type GanttState = {
  projects: Project[];
  rows: Row[];
  blocks: Block[];
};
