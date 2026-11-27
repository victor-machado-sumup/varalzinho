import { errorResponse, getAuth, loadState, storeState } from "@/lib/jira";

export async function GET() {
  try {
    return Response.json({ state: await loadState(await getAuth()) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await getAuth();
    await storeState(auth, await request.json());
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
