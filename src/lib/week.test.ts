import { describe, expect, it, vi } from "vitest";

// The week strip reads later days through the Google client; only the pure math is tested here.
vi.mock("./google/calendar", () => ({ getWeekAgendas: vi.fn() }));
import { bookedHours, isHeavy } from "./week";
import type { AgendaEvent } from "./types";

const ev = (start: number, end: number, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({ name: "E", where: "", start, end, kind: "meeting", ...extra });

describe("bookedHours", () => {
  it("counts overlaps once and skips all-day banners", () => {
    expect(bookedHours([ev(9, 10), ev(9.5, 11), ev(0, 24, { allDay: true })])).toBe(2);
  });

  it("leaves out free events and invitations not answered yet", () => {
    expect(bookedHours([ev(9, 10), ev(10, 12, { free: true }), ev(13, 15, { response: "needsAction" })])).toBe(1);
  });

  it("counts a maybe and an accepted invitation as booked", () => {
    expect(bookedHours([ev(9, 10, { response: "tentative" }), ev(11, 12, { response: "accepted" })])).toBe(2);
  });
});

describe("isHeavy", () => {
  it("is heavy at six hours of booked time plus tasks", () => {
    expect(isHeavy(6, 0)).toBe(true);
    expect(isHeavy(5, 1)).toBe(false);
  });
});
