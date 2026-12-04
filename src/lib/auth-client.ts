"use client";
import { createAuthClient } from "better-auth/react";

// Without a baseURL the client talks to the current origin (/api/auth). This avoids baking a
// build-time NEXT_PUBLIC_APP_URL placeholder into the bundle, which would break every sign-in.
export const authClient = createAuthClient();
