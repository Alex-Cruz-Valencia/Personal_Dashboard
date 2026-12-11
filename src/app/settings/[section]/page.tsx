import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingsScreen } from "@/components/settings/SettingsScreen";
import { findSection } from "@/lib/settings-registry";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/settings/[section]">): Promise<Metadata> {
  const section = findSection((await params).section);
  return { title: `${section?.title ?? "Settings"} · Settings · Personal Dashboard` };
}

/** One section of Settings, e.g. /settings/connections. */
export default async function SettingsSectionPage({ params, searchParams }: PageProps<"/settings/[section]">) {
  const section = findSection((await params).section);
  if (!section) notFound();
  return <SettingsScreen section={section} query={await searchParams} />;
}
