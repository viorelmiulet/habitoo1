import { beforeEach, describe, expect, it, vi } from "vitest";

const IDS = {
  template: "00000000-0000-4000-8000-000000000001",
  contract: "00000000-0000-4000-8000-000000000002",
  property: "00000000-0000-4000-8000-000000000003",
};

type ContractRow = {
  title: string;
  body: string;
  data: {
    rental: { propertyAddress: string } | null;
    inventory: { propertyAddress: string };
  };
};

const mock = vi.hoisted(() => ({
  contract: null as ContractRow | null,
  property: null as Record<string, unknown> | null,
  from: vi.fn(),
  rpc: vi.fn(),
  runCreate: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input;
    const builder = {
      middleware: () => builder,
      inputValidator: (fn: typeof validate) => {
        validate = fn;
        return builder;
      },
      handler: (fn: (args: { data: unknown; context: unknown }) => unknown) =>
        (input: { data: unknown }) => fn({
          data: validate(input.data),
          context: { supabase: { rpc: mock.rpc }, userId: "user-1" },
        }),
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => mock.from(table) },
}));
vi.mock("@/lib/contracts/crypto.server", () => ({ encryptPii: () => null }));
vi.mock("@/lib/contracts/contact-identity.server", () => ({
  assertContactIdentityAccess: vi.fn(),
  identityPartyValues: vi.fn(),
  encryptedIdentityValues: vi.fn(() => ({})),
}));
vi.mock("@/lib/contracts/c6", () => ({ saveIdentitiesAfterCreate: vi.fn(async () => null) }));

import { createContract } from "@/lib/contracts.functions";

function tableQuery(table: string) {
  const query = {
    select: () => query,
    eq: () => query,
    or: () => query,
    insert: (row: unknown) => {
      if (table === "contracts") mock.contract = row as ContractRow;
      return query;
    },
    maybeSingle: async () => {
      if (table === "contract_templates") {
        return {
          data: {
            id: IDS.template,
            organization_id: null,
            kind: "rent_agreement",
            is_active: true,
            body: "Șablon",
          },
          error: null,
        };
      }
      if (table === "organizations") return { data: { id: "org-1", name: "Agenție test" }, error: null };
      if (table === "profiles") return { data: { full_name: "Agent Test" }, error: null };
      if (table === "properties") return { data: mock.property, error: null };
      return { data: null, error: null };
    },
    single: async () => ({ data: { id: IDS.contract, number: 1 }, error: null }),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve({ data: table === "contract_templates" ? [] : null, error: null }).then(resolve, reject),
  };
  return query;
}

const parties = [
  { role: "landlord", fullName: "Proprietar Test", email: "" },
  { role: "tenant", fullName: "Chiriaș Test", email: "" },
];

function input(extra: Record<string, unknown> = {}) {
  return {
    templateId: IDS.template,
    kind: "rent_agreement",
    parties,
    manualPropertyAddress: "Str. Testului, nr. 10, București",
    manualRooms: "3",
    ...extra,
  };
}

beforeEach(() => {
  mock.contract = null;
  mock.property = null;
  mock.from.mockReset();
  mock.from.mockImplementation(tableQuery);
  mock.rpc.mockReset();
  mock.rpc.mockImplementation(async (name: string) => ({
    data: name === "current_org" ? "org-1" : true,
    error: null,
  }));
});

describe("CI1 — contract de închiriere fără proprietate", () => {
  it("folosește adresa și camerele manuale în corp, anexe și titlu", async () => {
    await createContract({ data: input() });

    expect(mock.contract).not.toBeNull();
    expect(mock.contract!.body).toContain("3 camera/camere situat in Str. Testului, nr. 10, București");
    expect(mock.contract!.data.rental?.propertyAddress).toBe("Str. Testului, nr. 10, București");
    expect(mock.contract!.data.inventory.propertyAddress).toBe("Str. Testului, nr. 10, București");
    expect(mock.contract!.title).toBe("Contract de închiriere — Str. Testului, nr. 10, București");
  });

  it("refuză crearea fără adresă manuală", async () => {
    await expect(createContract({ data: input({ manualPropertyAddress: "   " }) }))
      .rejects.toThrow("Completează adresa imobilului.");
    expect(mock.from).not.toHaveBeenCalled();
  });

  it("cu proprietate, ignoră adresa și camerele manuale", async () => {
    mock.property = {
      id: IDS.property,
      title: "Apartament Test",
      address: "Bd. Proprietății, nr. 20",
      city: "Cluj-Napoca",
      county: "Cluj",
      rooms: 4,
      price: 500,
      currency: "EUR",
    };
    await createContract({ data: input({
      propertyId: IDS.property,
      manualPropertyAddress: "Adresă manuală care nu trebuie folosită",
      manualRooms: "99",
    }) });

    expect(mock.contract!.body).toContain("4 camera/camere situat in Bd. Proprietății, nr. 20, Cluj-Napoca, Cluj");
    expect(mock.contract!.body).not.toContain("Adresă manuală care nu trebuie folosită");
    expect(mock.contract!.data.rental?.propertyAddress).toBe("Bd. Proprietății, nr. 20, Cluj-Napoca, Cluj");
    expect(mock.contract!.data.inventory.propertyAddress).toBe("Bd. Proprietății, nr. 20, Cluj-Napoca, Cluj");
    expect(mock.contract!.title).toBe("Contract de închiriere — Apartament Test");
  });

  it("scurtează titlul generat din adresa manuală la 200 de caractere", async () => {
    await createContract({ data: input({ manualPropertyAddress: "A".repeat(300) }) });
    expect(mock.contract!.title).toHaveLength(200);
    expect(mock.contract!.title.startsWith("Contract de închiriere — ")).toBe(true);
  });
});
