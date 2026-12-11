import type { Metadata } from "next";
import { SettingsScreen } from "@/components/settings/SettingsScreen";

export const metadata: Metadata = { title: "Settings · Personal Dashboard" };
export const dynamic = "force-dynamic";

/** The section list (and, on wide screens, General beside it). */
export default async function SettingsIndex({ searchParams }: PageProps<"/settings">) {
  return <SettingsScreen section={null} query={await searchParams} />;
}
