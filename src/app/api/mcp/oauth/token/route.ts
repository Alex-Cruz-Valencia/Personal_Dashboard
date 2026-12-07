import { NextResponse } from "next/server";
import { clientCredentials, clientOk, pkceMatches, tokenAnswer } from "@/lib/mcp/oauth";
import { issueTokens, oauthConfig, takeCode, takeRefresh } from "@/lib/mcp/oauth-store";

/**
 * The token endpoint (RFC 6749): Claude's server trades a one-time code, with its PKCE verifier and
 * the client secret, for an hour's access token and a refresh token. Refresh tokens rotate. Codes
 * and refresh tokens are read and deleted in one step, so each works once.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function POST(request: Request) {
  const s = oauthConfig();
  if (!s) return fail("invalid_request", 404);
  const raw = await request.text();
  if (raw.length > 8 * 1024) return fail("invalid_request");
  const form = new URLSearchParams(raw);

  if (!clientOk(clientCredentials(request.headers.get("authorization"), form), s)) return fail("invalid_client", 401);

  try {
    const grantType = form.get("grant_type");
    if (grantType === "authorization_code") {
      const code = form.get("code") ?? "";
      const record = code.length >= 20 && code.length <= 200 ? await takeCode(code) : null;
      if (!record) return fail("invalid_grant");
      if (form.get("redirect_uri") !== record.redirectUri) return fail("invalid_grant");
      if (!pkceMatches(form.get("code_verifier") ?? "", record.codeChallenge)) return fail("invalid_grant");
      const t = await issueTokens(record.grant);
      return NextResponse.json(tokenAnswer(t.access, t.refresh), { headers: NO_STORE });
    }
    if (grantType === "refresh_token") {
      const refresh = form.get("refresh_token") ?? "";
      const grant = refresh.length >= 20 && refresh.length <= 200 ? await takeRefresh(refresh) : null;
      if (!grant) return fail("invalid_grant");
      const t = await issueTokens(grant);
      return NextResponse.json(tokenAnswer(t.access, t.refresh), { headers: NO_STORE });
    }
    return fail("unsupported_grant_type");
  } catch {
    console.error("[dashboard] store · MCP sign-in: token store failed");
    return fail("temporarily_unavailable", 503);
  }
}
