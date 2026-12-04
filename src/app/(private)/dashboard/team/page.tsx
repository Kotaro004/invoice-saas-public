import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { TeamManager } from "@/components/team-manager";
import { getActiveOrganizationMembership } from "@/lib/tenancy/active-organization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function TeamPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");
  const { membership } = await getActiveOrganizationMembership(session.user.id);
  if (!membership || membership.role !== "ADMIN") redirect("/dashboard");
  return <TeamManager organizationId={membership.organizationId} currentUserId={session.user.id} />;
}
