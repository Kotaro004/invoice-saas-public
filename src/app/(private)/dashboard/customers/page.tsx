import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { listCustomers } from "@/lib/customers/customer-service";
import { CustomersManager, type CustomerView } from "@/components/customers-manager";
import { getActiveOrganizationMembership } from "@/lib/tenancy/active-organization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function CustomersPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");
  const { membership } = await getActiveOrganizationMembership(session.user.id);
  if (!membership) redirect("/");

  const customers = await listCustomers({ ...membership, userId: session.user.id });
  const initialCustomers: CustomerView[] = customers.map((customer) => ({
    id: customer.id,
    name: customer.name,
    email: customer.email,
    createdAt: customer.createdAt.toISOString(),
  }));

  return <CustomersManager organizationId={membership.organizationId} initialCustomers={initialCustomers} />;
}
