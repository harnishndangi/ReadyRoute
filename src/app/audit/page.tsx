import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { AuditLogClient } from "@/components/audit-log-client";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role === "crew") {
    redirect(homeRouteForRole(session.role));
  }
  return <AuditLogClient session={session} />;
}
