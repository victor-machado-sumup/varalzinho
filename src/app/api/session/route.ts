import { authHeader, checkAuth, clearCredentials, errorResponse, saveCredentials } from "@/lib/jira";

export async function POST(request: Request) {
  const { email, token } = (await request.json()) as { email?: string; token?: string };
  if (!email?.trim() || !token?.trim()) {
    return Response.json({ error: "Email and token are required" }, { status: 400 });
  }
  try {
    await checkAuth(authHeader(email.trim(), token.trim()));
    await saveCredentials(email.trim(), token.trim());
    return Response.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE() {
  await clearCredentials();
  return Response.json({ ok: true });
}
