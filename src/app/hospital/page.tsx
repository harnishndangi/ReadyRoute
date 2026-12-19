import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { HospitalDashboardClient } from "@/components/hospital-dashboard-client";

export const dynamic = "force-dynamic";

export default async function HospitalPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role !== "hospital") {
    redirect(homeRouteForRole(session.role));
  }
  return <HospitalDashboardClient session={session} />;
}
