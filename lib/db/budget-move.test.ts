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
import { transactions, users, type User } from "./schema";
import {
  closeBudgetCycleAction,
  createBudgetAction,
  moveBudgetCycleAction,
} from "@/lib/actions/budgets";
import {
  getBudgetCycleDetail,
  listBudgetCycleDetails,
  listExcludedBudgetCycles,
  loadBudgetSeries,
} from "./queries/budgets";
import { listAllCategories } from "./queries/categories";
import { resolverCiclo } from "@/lib/finance/budgets";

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

function categoryId(nome: string): string {
  const category = listAllCategories(user.workspaceId).find(
    (item) => item.nome === nome && item.tipo === "despesa",
  );
  if (!category) throw new Error(`categoria ${nome}`);
  return category.id;
}

function budgetForm(overrides: Record<string, unknown> = {}) {
  return {
    nome: "Orçamento",
    valorPadrao: 50_000,
    diaFechamento: 1,
    antecedenciaCiclos: 0 as const,
    origens: "todas" as const,
    categoriaIds: [] as string[],
    contaId: null,
    cartaoId: null,
    cor: "#34d399",
    icone: "Target" as const,
    dataInicio: "2026-01",
    dataFim: null as string | null,
    ...overrides,
  };
}

async function createBudget(overrides: Record<string, unknown> = {}) {
  setCurrent(user);
  const result = await createBudgetAction(budgetForm(overrides));
  if (!result.ok) throw new Error(result.error);
  return result.id as string;
}

function resolved(id: string, ciclo: string) {
  const series = loadBudgetSeries(user.workspaceId, {
    incluirArquivados: true,
  }).find((row) => row.id === id);
  if (!series) return null;
  return resolverCiclo(series, ciclo);
}

function addExpense(categoriaId: string, data: string, valor: number) {
  testDb.db
    .insert(transactions)
    .values({
      id: crypto.randomUUID(),
      workspaceId: user.workspaceId,
      tipo: "despesa",
      descricao: "Gasto",
      valor,
      data,
      pago: true,
      categoriaId,
    })
    .run();
}

function move(id: string, ciclo: string, delta: -1 | 1) {
  setCurrent(user);
  return moveBudgetCycleAction({ budgetId: id, ciclo, delta });
}

beforeEach(() => {
  // Datas fixas: o movimento só aceita ciclos a partir do mês atual.
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-08T12:00:00-03:00"));
  testDb = createTestDatabase();
  installTestDatabase(testDb);
  user = createWorkspaceUser(testDb, {
    nome: "Ana",
    email: "ana@verde.local",
    role: "admin",
  });
  setCurrent(user);
});

afterEach(() => {
  vi.useRealTimers();
  state.user = null;
  resetTestDatabase();
});

describe("mover ciclo do orçamento", () => {
  it("adiar tira o ciclo do mês e desloca os seguintes", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-11",
      dataFim: "2027-02",
    });

    const result = await move(id, "2026-12", 1);
    expect(result.ok).toBe(true);

    // Dezembro fica vazio; o que estava em diante desliza um mês.
    expect(resolved(id, "2026-11")).not.toBeNull();
    expect(resolved(id, "2026-12")).toBeNull();
    expect(resolved(id, "2027-01")).not.toBeNull();
    expect(resolved(id, "2027-02")).not.toBeNull();
    // O fim foi estendido para o último ciclo não desaparecer.
    expect(resolved(id, "2027-03")).not.toBeNull();

    expect(
      listBudgetCycleDetails(user.workspaceId, "2026-12").some(
        (detail) => detail.resumo.id === id,
      ),
    ).toBe(false);
    expect(
      listExcludedBudgetCycles(user.workspaceId, "2026-12").some(
        (item) => item.budgetId === id,
      ),
    ).toBe(true);
  });

  it("desloca exceções de ciclos seguintes junto com o restante", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-11",
      dataFim: "2027-06",
    });

    // Ajuste só de janeiro: precisa acompanhar janeiro para fevereiro.
    setCurrent(user);
    const { updateBudgetAction } = await import("@/lib/actions/budgets");
    const ajuste = await updateBudgetAction({
      ...budgetForm({ categoriaIds: [mercado], dataInicio: "2026-11" }),
      id,
      ciclo: "2027-01",
      scope: "single",
      valorPadrao: 99_000,
    });
    expect(ajuste.ok).toBe(true);

    expect((await move(id, "2026-12", 1)).ok).toBe(true);

    // Janeiro volta ao valor padrão; o ajuste acompanhou para fevereiro.
    expect(resolved(id, "2027-01")).toMatchObject({ valorPadrao: 50_000 });
    expect(resolved(id, "2027-02")).toMatchObject({ valorPadrao: 99_000 });
  });

  it("recusa mover um ciclo que já teve gasto", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-01",
    });
    addExpense(mercado, "2026-12-15", 10_000);

    const result = await move(id, "2026-12", 1);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("gastos");
    expect(resolved(id, "2026-12")).not.toBeNull();
  });

  it("recusa ciclos passados", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-01",
    });

    const result = await move(id, "2026-11", 1);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("passados");
  });

  it("bimestral desloca a série inteira em um mês", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2027-01",
      dataFim: "2027-09",
      periodicidadeMeses: 2,
    });

    // Antes: janeiro, março, maio, julho, setembro.
    expect(resolved(id, "2027-01")).not.toBeNull();
    expect(resolved(id, "2027-02")).toBeNull();
    expect(resolved(id, "2027-03")).not.toBeNull();

    const result = await move(id, "2027-01", 1);
    expect(result.ok).toBe(true);

    // Depois: fevereiro, abril, junho, agosto, outubro.
    expect(resolved(id, "2027-01")).toBeNull();
    expect(resolved(id, "2027-02")).not.toBeNull();
    expect(resolved(id, "2027-03")).toBeNull();
    expect(resolved(id, "2027-04")).not.toBeNull();
    expect(resolved(id, "2027-10")).not.toBeNull();
  });

  it("bimestral recusa mover quando algum ciclo já teve gasto", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2027-01",
      dataFim: "2027-09",
      periodicidadeMeses: 2,
    });
    addExpense(mercado, "2027-03-15", 10_000);

    const result = await move(id, "2027-01", 1);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("sem uso");
    // Nada se moveu.
    expect(resolved(id, "2027-01")).not.toBeNull();
    expect(resolved(id, "2027-02")).toBeNull();
  });

  it("recusa ciclo com ajuste próprio", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-01",
    });
    await closeBudgetCycleAction({ budgetId: id, ciclo: "2026-12" });

    const result = await move(id, "2026-12", 1);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("ajuste");
  });

  it("adiantar desloca o primeiro ciclo um mês antes", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2027-01",
      dataFim: "2027-06",
    });

    const result = await move(id, "2027-01", -1);
    expect(result.ok).toBe(true);

    expect(resolved(id, "2026-12")).not.toBeNull();
    expect(resolved(id, "2027-01")).not.toBeNull();
    expect(
      getBudgetCycleDetail(user.workspaceId, id, "2026-12")?.resumo.limite,
    ).toBe(50_000);
  });

  it("não adianta um ciclo que não é o primeiro da série", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-01",
    });

    const result = await move(id, "2026-12", -1);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.error).toContain("primeiro ciclo");
  });

  it("adiar uma série sem fim não inventa um prazo", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-01",
      dataFim: null,
    });

    expect((await move(id, "2026-12", 1)).ok).toBe(true);

    const series = loadBudgetSeries(user.workspaceId, {
      incluirArquivados: true,
    }).find((row) => row.id === id);
    expect(series?.dataFim).toBeNull();
    // Continua valendo depois do último mês que existia antes do movimento.
    expect(resolved(id, "2028-06")).not.toBeNull();
  });

  it("adiantar preserva o tamanho da série", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2027-01",
      dataFim: "2027-06",
    });

    expect((await move(id, "2027-01", -1)).ok).toBe(true);

    const series = loadBudgetSeries(user.workspaceId, {
      incluirArquivados: true,
    }).find((row) => row.id === id);
    expect(series?.dataInicio).toBe("2026-12");
    expect(series?.dataFim).toBe("2027-05");
    expect(resolved(id, "2027-06")).toBeNull();
  });

  it("ciclo excluído pode ser restaurado depois de adiado", async () => {
    const mercado = categoryId("Mercado");
    const id = await createBudget({
      categoriaIds: [mercado],
      dataInicio: "2026-01",
    });

    await move(id, "2026-12", 1);
    const { restoreBudgetCycleAction } = await import("@/lib/actions/budgets");
    setCurrent(user);
    const restored = await restoreBudgetCycleAction({
      id,
      ciclo: "2026-12",
    });
    expect(restored.ok).toBe(true);
    expect(resolved(id, "2026-12")).not.toBeNull();
  });
});
