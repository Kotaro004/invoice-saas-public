import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, requestHeaders } = vi.hoisted(() => ({
  getSession: vi.fn(),
  requestHeaders: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession } },
}));

import { prisma } from "../src/lib/prisma";
import { POST as createCustomer, GET as listCustomers } from "../src/app/api/customers/route";
import {
  DELETE,
  GET,
  PATCH,
} from "../src/app/api/customers/[id]/route";

describe("customer HTTP tenant isolation", () => {
  const userAId = "http-isolation-user-a";
  const userBId = "http-isolation-user-b";
  let organizationAId: string;
  let organizationBId: string;
  let customerBId: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.customer.deleteMany({
      where: { organization: { name: { in: ["HTTP isolation organization A", "HTTP isolation organization B"] } } },
    });
    await prisma.membership.deleteMany({
      where: { userId: { in: [userAId, userBId] } },
    });
    await prisma.organization.deleteMany({
      where: { name: { in: ["HTTP isolation organization A", "HTTP isolation organization B"] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [userAId, userBId] } },
    });

    await prisma.user.createMany({
      data: [
        { id: userAId, name: "HTTP User A", email: "http-a@example.test" },
        { id: userBId, name: "HTTP User B", email: "http-b@example.test" },
      ],
    });

    const organizationA = await prisma.organization.create({
      data: { name: "HTTP isolation organization A" },
    });
    const organizationB = await prisma.organization.create({
      data: { name: "HTTP isolation organization B" },
    });
    organizationAId = organizationA.id;
    organizationBId = organizationB.id;

    await prisma.membership.createMany({
      data: [
        { userId: userAId, organizationId: organizationAId, role: "ADMIN" },
        { userId: userBId, organizationId: organizationBId, role: "ADMIN" },
      ],
    });

    const customerB = await prisma.customer.create({
      data: { organizationId: organizationBId, name: "B private customer", email: "private-b@example.test" },
    });
    customerBId = customerB.id;

    getSession.mockReset();
    requestHeaders.mockReset();
    getSession.mockResolvedValue({ user: { id: userAId } });
    requestHeaders.mockResolvedValue(
      new Headers({ "x-organization-id": organizationAId }),
    );
  });

  afterAll(async () => {
    await prisma.customer.deleteMany({
      where: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } },
    });
    await prisma.membership.deleteMany({
      where: { userId: { in: [userAId, userBId] } },
    });
    await prisma.organization.deleteMany({
      where: { id: { in: [organizationAId, organizationBId].filter(Boolean) } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [userAId, userBId] } },
    });
    await prisma.$disconnect();
  });

  it("lists only customers belonging to the authenticated organization", async () => {
    await prisma.customer.create({
      data: { organizationId: organizationAId, name: "A visible customer" },
    });

    const response = await listCustomers();
    const body = await response.json() as { customers: Array<{ name: string; organizationId: string }> };

    expect(response.status).toBe(200);
    expect(body.customers.map((customer) => customer.name)).toEqual(["A visible customer"]);
    expect(body.customers.every((customer) => customer.organizationId === organizationAId)).toBe(true);
    expect(body.customers.some((customer) => customer.name === "B private customer")).toBe(false);
  });

  it("creates a customer inside the authorized organization", async () => {
    const response = await createCustomer(new Request("http://localhost/api/customers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "A new customer", email: "new-a@example.test" }),
    }));
    const body = await response.json() as { customer: { organizationId: string; name: string } };

    expect(response.status).toBe(201);
    expect(body.customer).toMatchObject({ organizationId: organizationAId, name: "A new customer" });
  });

  it("rejects client-supplied organization IDs", async () => {
    const response = await createCustomer(new Request("http://localhost/api/customers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Forged customer", organizationId: organizationBId }),
    }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "Datos de cliente no válidos." });
    await expect(prisma.customer.findMany({ where: { name: "Forged customer" } })).resolves.toHaveLength(0);
  });

  it("updates a customer belonging to the authenticated organization", async () => {
    const customer = await prisma.customer.create({
      data: { organizationId: organizationAId, name: "A original customer" },
    });
    const response = await PATCH(
      new Request("http://localhost/api/customers", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "A updated customer", email: "updated-a@example.test" }),
      }),
      { params: Promise.resolve({ id: customer.id }) },
    );

    expect(response.status).toBe(200);
    await expect(prisma.customer.findUnique({ where: { id: customer.id } }))
      .resolves.toMatchObject({ name: "A updated customer", email: "updated-a@example.test" });
  });

  it("deletes a customer belonging to the authenticated organization", async () => {
    const customer = await prisma.customer.create({
      data: { organizationId: organizationAId, name: "A disposable customer" },
    });
    const response = await DELETE(
      new Request("http://localhost/api/customers", { method: "DELETE" }),
      { params: Promise.resolve({ id: customer.id }) },
    );

    expect(response.status).toBe(200);
    await expect(prisma.customer.findUnique({ where: { id: customer.id } })).resolves.toBeNull();
  });

  it("returns 404 when organization A tries to GET organization B's customer", async () => {
    const response = await GET(
      new Request("http://localhost/api/customers"),
      { params: Promise.resolve({ id: customerBId }) },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Cliente no encontrado." });
  });

  it("returns 404 and leaves the customer unchanged when organization A tries to PATCH organization B's customer", async () => {
    const response = await PATCH(
      new Request("http://localhost/api/customers", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Unauthorized change" }),
      }),
      { params: Promise.resolve({ id: customerBId }) },
    );

    expect(response.status).toBe(404);
    await expect(prisma.customer.findUnique({ where: { id: customerBId } }))
      .resolves.toMatchObject({ name: "B private customer" });
  });

  it("returns 404 and preserves the customer when organization A tries to DELETE organization B's customer", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/customers", { method: "DELETE" }),
      { params: Promise.resolve({ id: customerBId }) },
    );

    expect(response.status).toBe(404);
    await expect(prisma.customer.findUnique({ where: { id: customerBId } }))
      .resolves.toMatchObject({ name: "B private customer" });
  });
});
