import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loginConfig, safeNext, SESSION_COOKIE, validSession } from "@/lib/login";

export const metadata: Metadata = { title: "Sign in · Personal Dashboard", robots: { index: false } };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  wrong: "That password didn't match. Try again.",
  wait: "Too many tries. Wait 15 minutes, then try again.",
};

/** Already holding a valid session: skip the form. */
async function signedIn(cfg: ReturnType<typeof loginConfig>): Promise<boolean> {
  return cfg.mode === "on" && Boolean(cfg.password) && validSession(cfg, (await cookies()).get(SESSION_COOKIE)?.value, Date.now());
}

/** The built-in login (`DASHBOARD_PASSWORD`). Without one set there's nothing to sign in to. */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const cfg = loginConfig(process.env);
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  if (cfg.mode === "off") redirect("/");
  if (await signedIn(cfg)) redirect(next);

  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  return (
    <main className="legal oauth login">
      <h1>Sign in</h1>
      {cfg.mode === "broken" ? (
        <p role="alert">Sign-in is misconfigured: {cfg.problem}. Fix it in the environment and redeploy.</p>
      ) : !cfg.password ? (
        <p>This dashboard signs in through the proxy in front of it. Open it through that address.</p>
      ) : (
        <>
          <p>{sp.out ? "You're signed out. " : ""}This dashboard is private. Enter its password to open it on this browser.</p>
          {error ? (
            <p role="alert" className="login__error">
              {error}
            </p>
          ) : null}
          <form method="post" action="/api/login" className="login__form">
            <label htmlFor="login-password">Password</label>
            <input id="login-password" name="password" type="password" autoComplete="current-password" required autoFocus maxLength={1024} />
            <input type="hidden" name="next" value={next} />
            <div className="oauth__actions">
              <button type="submit" className="oauth__allow">
                Sign in
              </button>
            </div>
          </form>
        </>
      )}
    </main>
  );
}
