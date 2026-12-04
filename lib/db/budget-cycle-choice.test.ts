import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  createTestDatabase,
  createWorkspaceUser,
  installTestDatabase,
  resetTestDatabase,
  type TestDatabase,
  type TestUser,
} from "./testing";
import { users, type User } from "./schema";
import { createBudgetAction } from "@/lib/actions/budgets";
import { listBudgetChoicesAction } from "@/lib/actions/budgets";
import { listAllCategories } from "./queries/categories";

const state = vi.hoisted(() => ({ user: null as User | null }));

vi.mock("@/lib/auth/current-user", () => ({
  getCurrentUser: async () => state.user,
  requireUser: async () => {
    if (!state.user) throw new Error("sem usuário");
    return state.user;
  },
  requireSessionUser: async () => state.user,
  requireAdmin: async () => state.user,
}));

vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  revalidateTag: () => {},
}));

let testDb: TestDatabase;
let user: TestUser;

function setCurrent(target: TestUser | null) {
  state.user = target
    ? (testDb.db.select().from(users).where(eq(users.id, target.id)).get() ??
      null)
    : null;
}

async function createBudget(inicio: string, nome: string, indice = 0) {
  setCurrent(user);
  const categoria = listAllCategories(user.workspaceId).filter(
    (item) => item.tipo === "despesa" && !item.isSystem,
  )[indice];
  if (!categoria) throw new Error("sem categoria");
  const result = await createBudgetAction({
    nome,
    valorPadrao: 50_000,
    diaFechamento: 1,
    antecedenciaCiclos: 0,
    origens: "todas",
    categoriaIds: [categoria.id],
    contaId: null,
    cartaoId: null,
    cor: "#34d399",
    icone: "Target",
    dataInicio: inicio,
    dataFim: null,
  });
  if (!result.ok) throw new Error(result.error);
  return result.id as string;
}

beforeEach(() => {
  testDb = createTestDatabase();
  installTestDatabase(testDb);
  user = createWorkspaceUser(testDb, {
    nome: "Ana",
    email: "ana@verde.local",
  });
  setCurrent(user);
});

afterEach(() => {
  state.user = null;
  resetTestDatabase();
});

describe("disponibilidade de orçamento por ciclo", () => {
  it("informa zero no ciclo atual quando os orçamentos só começam depois", async () => {
    // O caso do dono: orçamentos de jan/2027, lançamento em dezembro/2026.
    await createBudget("2027-01", "Mercado", 0);
    await createBudget("2027-01", "Pocket Money", 1);

    setCurrent(user);
    const dezembro = await listBudgetChoicesAction({
      data: "2026-12-04",
    });

    // No ciclo da data não há nada: a UI começa sem orçamento.
    expect(dezembro.disponiveisPorCiclo).toEqual({ "-1": 0, "0": 0, "1": 2 });
    expect(dezembro.options).toEqual([]);
  });

  it("lista os orçamentos no próximo ciclo e os informa como disponíveis", async () => {
    await createBudget("2027-01", "Mercado");

    setCurrent(user);
    const janeiro = await listBudgetChoicesAction({
      data: "2026-12-04",
      orcamentoDeslocamento: 1,
    });

    expect(janeiro.options.map((option) => option.nome)).toEqual(["Mercado"]);
    expect(janeiro.options[0]?.ciclo).toBe("2027-01");
    expect(janeiro.disponiveisPorCiclo[1]).toBe(1);
  });

  it("permanece no próprio ciclo quando ele tem orçamento", async () => {
    await createBudget("2026-12", "Mercado");

    setCurrent(user);
    const dezembro = await listBudgetChoicesAction({ data: "2026-12-04" });

    expect(dezembro.disponiveisPorCiclo[0]).toBe(1);
    expect(dezembro.options.map((option) => option.nome)).toEqual(["Mercado"]);
  });
});
