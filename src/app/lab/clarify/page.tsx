import type { Metadata } from "next";
import { ClarifyLab } from "@/components/lab/ClarifyLab";

export const metadata: Metadata = { title: "Clarify lab · Personal Dashboard", robots: { index: false, follow: false } };

/**
 * Prototype shapes for Clarify, side by side on the same sample queue (DESIGN_LOG "Clarify lab").
 * Sample data only: nothing here reads an account or writes anywhere, so it is safe on any deployment.
 * `?shape=editor|list|inplace`, `?theme=dark`, `?palette=clay`.
 */
export default async function ClarifyLabPage({ searchParams }: PageProps<"/lab/clarify">) {
  const sp = await searchParams;
  const theme = sp.theme === "dark" ? "dark" : "light";
  const palette = sp.palette === "clay" ? "clay" : "daylight";
  const shape = typeof sp.shape === "string" ? sp.shape : undefined;
  return (
    <div className="morning morning--clean lab" data-theme={theme} data-palette={palette}>
      <ClarifyLab initialShape={shape} />
    </div>
  );
}
