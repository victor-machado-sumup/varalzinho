import { errorResponse, getAuth, getIssueDetails } from "@/lib/jira";

export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  try {
    const { key } = await ctx.params;
    if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) return Response.json({ error: "Invalid key" }, { status: 400 });
    return Response.json({ issue: await getIssueDetails(await getAuth(), key) });
  } catch (e) {
    return errorResponse(e);
  }
}
