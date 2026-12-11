import { NextResponse } from "next/server";
import { SAMPLE_LABELS, SAMPLE_PROJECTS, SAMPLE_SECTIONS } from "@/lib/clarify-sample";
import { features, forceMock, isDemoMode } from "@/lib/config";
import { listLabels, listProjects, listSections } from "@/lib/tasks/todoist";

/** Projects, sections and labels for the task editor and menu. Fetched lazily when a task opens. */
export async function GET() {
  // Demo mode: sample projects so Clarify's sample items have somewhere to go. Writes still refuse.
  if (forceMock || isDemoMode()) return NextResponse.json({ projects: SAMPLE_PROJECTS, sections: SAMPLE_SECTIONS, labels: SAMPLE_LABELS });
  if (!features.todoist) {
    return NextResponse.json({ projects: [], sections: [], labels: [] });
  }
  try {
    const [projects, sections, labels] = await Promise.all([
      listProjects(),
      listSections().catch(() => []),
      listLabels().catch(() => [] as string[]),
    ]);
    return NextResponse.json({ projects, sections, labels });
  } catch (err) {
    return NextResponse.json(
      { projects: [], sections: [], labels: [], error: (err as Error).message },
      { status: 502 },
    );
  }
}
