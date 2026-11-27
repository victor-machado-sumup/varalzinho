import { errorResponse, getAuth, listOpenEpics } from "@/lib/jira";

export async function GET() {
  try {
    return Response.json({ epics: await listOpenEpics(await getAuth()) });
  } catch (e) {
    return errorResponse(e);
  }
}
