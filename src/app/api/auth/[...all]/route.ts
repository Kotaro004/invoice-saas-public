import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

const handlers = toNextJsHandler(auth);

export const GET = handlers.GET;
export const POST = async (request: Request) => {
  const pathname = new URL(request.url).pathname;
  if (process.env.DEMO_MODE === "true" && pathname.endsWith("/request-password-reset")) {
    return Response.json(
      { error: "PASSWORD_RESET_DISABLED", message: "La recuperación por correo está desactivada en la demo." },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  }
  return handlers.POST(request);
};
