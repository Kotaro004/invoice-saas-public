import { ResetPasswordScreen } from "@/components/reset-password-screen";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  return <ResetPasswordScreen token={params.token ?? null} invalidLink={Boolean(params.error)} />;
}
