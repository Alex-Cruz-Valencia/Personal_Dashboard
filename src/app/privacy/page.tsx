import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy · Personal Dashboard" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="December 16, 2026">
      <p>Personal Dashboard is software you run yourself. Nobody else operates a server for it, so no company or maintainer receives your data. This page describes what your copy reads, keeps and sends.</p>
      <h2>What the dashboard reads</h2>
      <p>Only the services you connect, using keys added to your own deployment:</p>
      <ul>
        <li>Google Calendar events from every calendar your account can see, and Gmail inbox messages, sent threads waiting on a reply, and your labels.</li>
        <li>Todoist tasks, projects and labels.</li>
        <li>Calendar links you add (<code>ICAL_URLS</code>): the events in each feed from today through the next six days, read-only. Each address is kept server-side and never logged or shown.</li>
        <li>Optional: Slack and work or school Gmail and calendars through Composio, a Notion in-tray, Hevy workouts and FatSecret meals.</li>
        <li>Your approximate location, if you allow the browser to share it, rounded to about 1 km and used for the forecast and time zone.</li>
      </ul>
      <p>With nothing connected, the dashboard shows frozen sample data.</p>
      <h2>What it changes</h2>
      <p>Only when you click: completing, editing or adding a task; creating, moving, deleting or answering a calendar event (one occurrence at a time); labeling, archiving or marking a message read; saving a reply as a Gmail draft. It never sends, trashes or deletes email. Through Composio it can only mark messages read, archive them, and take a thread off your to-do label. In Notion it only changes an in-tray note&rsquo;s Status, Type or Project, or moves it to Notion&rsquo;s trash and back; it never creates, moves, edits or permanently deletes a page. Most one-click changes can be undone for a few seconds.</p>
      <p>If you turn on the Claude connection (an MCP endpoint, off unless its token is set), Claude can read the same day, messages and week. With writes enabled as well, it can add, edit, complete and reopen Todoist tasks, but never delete them, send anything or book calendar time. A separate read-only token never writes. Each call is logged without its content (time, tool, which token, whether it worked, and a task id for a task change), kept 14 days and shown in Settings.</p>
      <h2>Where data goes</h2>
      <ul>
        <li>Open-Meteo receives your coordinates to return the forecast.</li>
        <li>The services you connect receive the requests needed to read and update your own data.</li>
        <li>An AI provider, only if you configure one: it receives the minimum a feature needs, such as an email&rsquo;s sender, subject and preview for triage, or a task&rsquo;s title for Task Assist. Without a key, nothing goes to any AI service.</li>
        <li>Nothing else: no analytics, tracking or telemetry. Your host keeps its own request logs; the dashboard doesn&rsquo;t log message bodies or tokens.</li>
      </ul>
      <h2>What is stored</h2>
      <ul>
        <li>Browser cookies for your display settings and last shared location; if you turn on the built-in login, a signed session cookie (<code>dash_session</code>, 30 days, no password in it).</li>
        <li>Local storage for snoozed replies, hidden banners, alerts, the Focus timer, a closed day, Clarify&rsquo;s later list and Health check-ins. &ldquo;Since you last looked&rdquo; keeps only scrambled fingerprints of message, event and task ids, never their content.</li>
        <li>Your Google sign-in tokens, in your own Redis database on a hosted deployment or the gitignored <code>.data/</code> folder on your computer. Keys entered in Settings, if you turn that on, are saved there encrypted. Claude chat&rsquo;s connection keeps only hashes of its codes and tokens.</li>
        <li>Small notes the page needs across devices, in the same place: conflicts you marked fine (two days), messages put off with Later (id and return time only), today&rsquo;s one thing (a task id and name, three days), how often each task was moved to a later day (ids and counts, 60 days), AI suggestions (up to three days), the Claude call log (14 days, no content), and, if you use the AI features, short profiles of how you handle email and word tasks plus the corrections you make (no message text).</li>
        <li>Health check-ins, water, workout plans and targets in this browser&rsquo;s local storage under <code>dashboard_health_v1</code> (up to 90 days). They don&rsquo;t sync and aren&rsquo;t sent to the server, Hevy or an AI service.</li>
      </ul>
      <p>Mail, events, tasks, notes, workouts and meals are read fresh and cached in server memory for a few minutes at most (today&rsquo;s tasks and calendar up to three hours, to show the last good read when one fails). They are not copied into a database.</p>
      <h2>Optional Hevy API access</h2>
      <p>If you configure a Hevy API key, the server reads your workout history, routines, exercise details and preferred weight units to display your training data on Health. The key stays in the server environment and is never sent to the browser. Workouts are cached in server memory for five minutes and exercise details for up to an hour, without writing a separate workout database or files. If a refresh fails, a clearly labeled previous sync may be shown for up to 24 hours. Hevy data is not sent to an AI service and the dashboard makes no changes to Hevy. The connection check returns only connection status and total workout count.</p>
      <h2>Optional FatSecret application access</h2>
      <p>If configured, the connection check sends application credentials only to FatSecret’s official token service. Credentials stay in the server environment, and temporary access tokens are kept only in server memory until shortly before expiry. Neither credentials nor tokens are returned to the browser or sent to an AI service. Application-level food database authentication is separate from the optional personal food-diary connection. If you provide OAuth 1.0 consumer credentials and approve your existing FatSecret account, the server reads your food entries and daily macro/calorie totals. Account tokens are encrypted using a key derived from the consumer credentials and stored in private Redis or owner-only files under .data/fatsecret. Short-lived request tokens expire after ten minutes and are consumed once. Nutrition records are cached only in server memory for five minutes; they are not written to files, Redis or browser storage and are not sent to an AI service. The dashboard does not modify your FatSecret diary. Disconnect on the FatSecret connection page to remove saved account tokens.</p>
      <h2>Your choices</h2>
      <p>On Health, edit or delete today’s check-in from the check-in form. Clear this site’s browser storage to remove all saved check-ins and health targets.</p>
      <p>Revoke access any time from your Google account permissions and each service&rsquo;s integrations page, delete the keys from your deployment, and clear this site&rsquo;s cookies. To remove everything, delete your deployment and its Redis database, or the <code>.data/</code> folder locally.</p>
    </LegalPage>
  );
}
