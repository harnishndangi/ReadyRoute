import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { DispatchBoardClient } from "@/components/dispatch-board-client";

export const dynamic = "force-dynamic";

export default async function DispatchPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (
    session.role !== "dispatcher" &&
    session.role !== "clinical_lead" &&
    session.role !== "admin"
  ) {
    redirect(homeRouteForRole(session.role));
  }

  return <DispatchBoardClient session={session} />;
}
