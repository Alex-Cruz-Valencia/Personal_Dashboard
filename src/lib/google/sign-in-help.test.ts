import { describe, expect, it } from "vitest";
import {
  endingLine,
  googleApiReason,
  googleErrorCode,
  googleErrorHelp,
  helpFromParam,
  isServiceDisabled,
  signInAge,
  signInNote,
  withConnectedAt,
} from "./sign-in-help";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 10, 15, 0); // 10 Dec 2026, 15:00 UTC

describe("googleErrorCode", () => {
  it("reads callback errors and token-endpoint messages", () => {
    expect(googleErrorCode("redirect_uri_mismatch")).toBe("redirect_uri_mismatch");
    expect(googleErrorCode("access_denied")).toBe("access_denied");
    expect(googleErrorCode("Google token endpoint: invalid_client Unauthorized")).toBe("invalid_client");
    expect(googleErrorCode("Google refresh token rejected: invalid_grant")).toBe("invalid_grant");
    expect(googleErrorCode("SERVICE_DISABLED")).toBe("service_disabled");
    expect(googleErrorCode("accessNotConfigured")).toBe("service_disabled");
    expect(googleErrorCode("state_mismatch")).toBe("state_mismatch");
    expect(googleErrorCode("deleted_client")).toBe("invalid_client");
  });

  it("never passes unknown text through", () => {
    expect(googleErrorCode("<script>alert(1)</script>")).toBe("other");
    expect(googleErrorCode(null)).toBe("other");
  });
});

describe("googleErrorHelp", () => {
  it("gives each cause its exact fix and setup section", () => {
    expect(googleErrorHelp("redirect_uri_mismatch").fix).toMatch(/\/api\/auth\/google\/callback/);
    expect(googleErrorHelp("access_denied").fix).toMatch(/Test users/);
    expect(googleErrorHelp("invalid_client").fix).toMatch(/GOOGLE_CLIENT_SECRET/);
    expect(googleErrorHelp("service_disabled").fix).toMatch(/Gmail API/);
    expect(googleErrorHelp("invalid_grant").guide).toMatch(/SETUP\.md#76-stop-the-weekly-sign-in$/);
    expect(googleErrorHelp("redirect_uri_mismatch").guide).toMatch(/#7-google-calendar-and-gmail$/);
  });

  it("turns ?google=error:<code> back into help, and nothing else", () => {
    expect(helpFromParam("error:access_denied")?.code).toBe("access_denied");
    expect(helpFromParam("error:whatever raw text")?.code).toBe("other");
    expect(helpFromParam("connected")).toBeNull();
    expect(helpFromParam(null)).toBeNull();
  });
});

describe("googleApiReason", () => {
  it("reads AIP-193 ErrorInfo and the older errors list", () => {
    const aip = { error: { code: 403, status: "PERMISSION_DENIED", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "SERVICE_DISABLED" }] } };
    expect(googleApiReason(aip)).toBe("SERVICE_DISABLED");
    expect(isServiceDisabled(aip)).toBe(true);
    expect(googleApiReason({ error: { errors: [{ reason: "accessNotConfigured" }] } })).toBe("accessNotConfigured");
    expect(isServiceDisabled({ error: { errors: [{ reason: "rateLimitExceeded" }] } })).toBe(false);
    expect(googleApiReason(null)).toBeNull();
    expect(googleApiReason({ error: "nope" })).toBeNull();
  });
});

describe("signInAge", () => {
  it("is unknown for old records without a date, or a published app", () => {
    expect(signInAge(undefined, T0).state).toBe("unknown");
    expect(signInAge(null, T0).state).toBe("unknown");
    expect(signInAge(T0 - 6.5 * DAY, T0, true).state).toBe("unknown");
  });

  it("warns from day 6 until day 7", () => {
    expect(signInAge(T0 - 5.9 * DAY, T0).state).toBe("fine");
    expect(signInAge(T0 - 6 * DAY, T0)).toEqual({ state: "ending", endsAt: T0 + DAY });
    expect(signInAge(T0 - 6.99 * DAY, T0).state).toBe("ending");
  });

  it("says nothing past 7 days: still working means the app isn't in Testing", () => {
    expect(signInAge(T0 - 9 * DAY, T0)).toEqual({ state: "fine", endsAt: null });
  });
});

describe("endingLine", () => {
  it("names today or tomorrow in the viewer's zone", () => {
    expect(endingLine(T0 + 20 * 3_600_000, T0, "UTC")).toBe("Google sign-in ends tomorrow at 11:00am");
    expect(endingLine(T0 + 2 * 3_600_000, T0, "UTC")).toBe("Google sign-in ends today at 5:00pm");
    // 15:00 UTC is 07:00 in Los Angeles: ending at 22:00 PT is still today there.
    expect(endingLine(T0 + 15 * 3_600_000, T0, "America/Los_Angeles")).toBe("Google sign-in ends today at 10:00pm");
  });
});

describe("signInNote", () => {
  it("explains the sign-in's age against Testing's 7 days", () => {
    expect(signInNote(T0 - 2 * DAY, T0, false, "UTC")).toEqual({ text: "Signed in 2 days ago. If your Google app is in Testing, Google ends it after 7 days (in 5 days).", ending: false });
    expect(signInNote(T0 - 6.5 * DAY, T0, false, "UTC").ending).toBe(true);
    expect(signInNote(T0 - 10 * DAY, T0, false, "UTC").text).toMatch(/isn't in Testing/);
    expect(signInNote(null, T0, false, "UTC").text).toMatch(/Reconnect once/);
    expect(signInNote(T0, T0, true, "UTC").text).toMatch(/GOOGLE_OAUTH_PUBLISHED/);
  });
});

describe("withConnectedAt", () => {
  it("carries the consent date through a refresh, and leaves old records alone", () => {
    const fresh = { accessToken: "a", expiresAt: 1 };
    expect(withConnectedAt(fresh, T0)).toEqual({ ...fresh, connectedAt: T0 });
    expect(withConnectedAt(fresh, undefined)).toEqual(fresh);
  });
});
