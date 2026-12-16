import { NextResponse } from "next/server";
import { checkPassword, clientKey, LoginLimiter, loginConfig, makeSession, MAX_PASSWORD_INPUT, safeNext, SESSION_COOKIE } from "@/lib/login";
import { rejectCrossSite } from "@/lib/request-guard";

const limiter = new LoginLimiter();

/** Back to the login page with a reason; 303 so the browser follows with a GET. */
function back(request: Request, next: string, error: string) {
  const to = new URL("/login", request.url);
  to.searchParams.set("error", error);
  if (next !== "/") to.searchParams.set("next", next);
  return NextResponse.redirect(to, 303);
}

/** The login form posts here: checks the password, then sets the signed session cookie. */
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const cfg = loginConfig(process.env);
  if (cfg.mode !== "on" || !cfg.password) return NextResponse.json({ error: "Not found." }, { status: 404 });

  let password = "";
  let next = "/";
  try {
    const form = await request.formData();
    const p = form.get("password");
    password = typeof p === "string" ? p.slice(0, MAX_PASSWORD_INPUT + 1) : "";
    next = safeNext(form.get("next"));
  } catch {
    return back(request, next, "wrong");
  }

  const key = clientKey(request.headers);
  const now = Date.now();
  if (limiter.blocked(key, now) !== null) return back(request, next, "wait");
  if (!(await checkPassword(cfg, password))) {
    limiter.fail(key, now);
    return back(request, next, "wrong");
  }
  limiter.clear(key);

  const session = makeSession(cfg, now);
  const res = NextResponse.redirect(new URL(next, request.url), 303);
  res.cookies.set(SESSION_COOKIE, session.value, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: session.maxAge });
  return res;
}
