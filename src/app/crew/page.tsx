import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { CrewViewClient } from "@/components/crew-view-client";

export const dynamic = "force-dynamic";

export default async function CrewPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role !== "crew") {
    redirect(homeRouteForRole(session.role));
  }
  return <CrewViewClient session={session} />;
}
