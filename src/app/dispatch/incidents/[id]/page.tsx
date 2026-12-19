import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { IncidentDetailClient } from "@/components/incident-detail-client";

export const dynamic = "force-dynamic";

export default async function IncidentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (
    session.role !== "dispatcher" &&
    session.role !== "clinical_lead" &&
    session.role !== "admin"
  ) {
    redirect(homeRouteForRole(session.role));
  }
  const { id } = await params;
  return <IncidentDetailClient session={session} incidentId={id} />;
}
