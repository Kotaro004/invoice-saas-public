import { AuthScreen } from "@/components/auth-screen";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <AuthScreen demoMode={process.env.DEMO_MODE === "true"} />;
}
