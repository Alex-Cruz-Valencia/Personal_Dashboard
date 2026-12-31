/** After any calendar write: the next render reads every calendar again, not only the one written to. */

import "server-only";
import { revalidateTag } from "next/cache";
import { forgetCalendars } from "./composio/data";
import { CALENDAR_TAG } from "./google/calendar";

export function calendarChanged(): void {
  revalidateTag(CALENDAR_TAG, { expire: 0 });
  forgetCalendars();
}
