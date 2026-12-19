import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { PreAlertsClient } from "@/components/pre-alerts-client";

export const dynamic = "force-dynamic";

export default async function PreAlertsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role !== "hospital") {
    redirect(homeRouteForRole(session.role));
  }
  return <PreAlertsClient session={session} />;
}
