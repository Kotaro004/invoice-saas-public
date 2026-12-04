import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { getSession, requestHeaders, redirect } = vi.hoisted(() => ({
  getSession: vi.fn(),
  requestHeaders: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import PrivateLayout from "../src/app/(private)/layout";

describe("private route layout", () => {
  afterEach(() => vi.resetAllMocks());

  it("redirects to / when there is no session", async () => {
    requestHeaders.mockResolvedValue(new Headers());
    getSession.mockResolvedValue(null);
    redirect.mockImplementation((path: string) => {
      throw new Error(`NEXT_REDIRECT:${path}`);
    });

    await expect(
      PrivateLayout({ children: createElement("p", null, "private content") }),
    ).rejects.toThrow("NEXT_REDIRECT:/");
    expect(getSession).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith("/");
  });

  it("renders children when a session exists", async () => {
    requestHeaders.mockResolvedValue(new Headers({ cookie: "session=valid" }));
    getSession.mockResolvedValue({ user: { id: "user-1" } });

    const element = await PrivateLayout({
      children: createElement("p", null, "private content"),
    });

    expect(renderToStaticMarkup(element)).toContain("private content");
    expect(redirect).not.toHaveBeenCalled();
  });
});
