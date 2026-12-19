import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { homeRouteForRole } from "@/lib/format";
import { CrewOverrideClient } from "@/components/crew-override-client";

export const dynamic = "force-dynamic";

export default async function CrewOverridePage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role !== "crew") {
    redirect(homeRouteForRole(session.role));
  }
  return (
    <Suspense fallback={<div className="p-6 text-[16px]">Loading override form...</div>}>
      <CrewOverrideClient session={session} />
    </Suspense>
  );
}
