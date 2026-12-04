import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AccountSettings } from "@/components/account-settings";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AccountPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");
  return <AccountSettings initialName={session.user.name ?? ""} email={session.user.email} allowEmailChange={process.env.DEMO_MODE !== "true"} />;
}
