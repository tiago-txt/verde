import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  createTestDatabase,
  createWorkspaceUser,
  installTestDatabase,
  resetTestDatabase,
  type TestDatabase,
  type TestUser,
} from "@/lib/db/testing";
import {
  accounts,
  budgetCycleClosures,
  budgetCycleExceptions,
  budgetVersions,
  budgets,
  categories,
  creditCards,
  recurrences,
  transactions,
  users,
  type User,
} from "@/lib/db/schema";
import { importJsonAction } from "@/lib/actions/data";
import { exportAllData } from "@/lib/db/queries/data-export";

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
let destino: TestUser;

function setCurrent(target: TestUser | null) {
  state.user = target
    ? (testDb.db.select().from(users).where(eq(users.id, target.id)).get() ??
      null)
    : null;
}

function categoryIdFor(workspaceId: string, nome: string): string {
  const row = testDb.db
    .select({ id: categories.id })
    .from(categories)
    .where(
      and(
        eq(categories.workspaceId, workspaceId),
        eq(categories.nome, nome),
        eq(categories.tipo, "despesa"),
      ),
    )
    .get();
  if (!row) throw new Error(`categoria ${nome}`);
  return row.id;
}

function insertBudget(
  workspaceId: string,
  overrides: Partial<typeof budgets.$inferInsert> = {},
): string {
  const now = new Date();
  const id = crypto.randomUUID();
  testDb.db
    .insert(budgets)
    .values({
      id,
      workspaceId,
      nome: "Orçamento",
      valorPadrao: 100_000,
      diaFechamento: 1,
      dataInicio: "2024-01",
      cor: "#34d399",
      icone: "Target",
      categoriaId: categoryIdFor(workspaceId, "Mercado"),
      mes: "2024-01",
      valorLimite: 100_000,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    })
    .run();
  return id;
}

function insertVersion(
  workspaceId: string,
  budgetId: string,
  vigenteApartir: string,
  values: Partial<typeof budgetVersions.$inferInsert> = {},
) {
  const now = new Date();
  testDb.db
    .insert(budgetVersions)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      budgetId,
      vigenteApartir,
      nome: "Orçamento",
      valorPadrao: 100_000,
      diaFechamento: 1,
      periodicidadeMeses: 1,
      baseValorPeriodo: "total",
      antecedenciaCiclos: 0,
      diaVencimento: 1,
      origens: "todas",
      cor: "#34d399",
      icone: "Target",
      categoriaIds: [categoryIdFor(workspaceId, "Mercado")],
      createdAt: now,
      updatedAt: now,
      ...values,
    })
    .run();
}

function workspaceBudgets(workspaceId: string) {
  return testDb.db
    .select()
    .from(budgets)
    .where(eq(budgets.workspaceId, workspaceId))
    .all();
}

beforeEach(() => {
  testDb = createTestDatabase();
  installTestDatabase(testDb);
  user = createWorkspaceUser(testDb, {
    nome: "Ana",
    email: "ana@verde.local",
  });
  destino = createWorkspaceUser(testDb, {
    nome: "Beto",
    email: "beto@verde.local",
  });
  setCurrent(user);
});

afterEach(() => {
  state.user = null;
  resetTestDatabase();
});

describe("backup JSON", () => {
  it("exporta a série completa do orçamento", () => {
    const mercado = insertBudget(user.workspaceId, {
      sobraPolicy: "rolar",
      sobraApenasAoFechar: true,
      periodicidadeMeses: 2,
      baseValorPeriodo: "mensal",
    });
    insertVersion(user.workspaceId, mercado, "2024-01", {
      periodicidadeMeses: 2,
      baseValorPeriodo: "mensal",
    });
    testDb.db
      .insert(budgetCycleExceptions)
      .values({
        id: crypto.randomUUID(),
        workspaceId: user.workspaceId,
        budgetId: mercado,
        ciclo: "2024-03",
        tipo: "ajustado",
        dados: { valorPadrao: 80_000 },
      })
      .run();
    testDb.db
      .insert(budgetCycleClosures)
      .values({
        id: crypto.randomUUID(),
        workspaceId: user.workspaceId,
        budgetId: mercado,
        ciclo: "2024-01",
        dataFechamento: "2024-02-02",
      })
      .run();

    const backup = exportAllData(user.workspaceId);

    expect(backup.data.budgetVersions).toHaveLength(1);
    expect(backup.data.budgetCycleExceptions).toHaveLength(1);
    expect(backup.data.budgetCycleClosures).toHaveLength(1);
    expect(backup.data.budgets[0]?.sobraPolicy).toBe("rolar");
  });

  it("restaura vigências, exceções, fechamentos e vínculos do orçamento", async () => {
    const mercado = insertBudget(user.workspaceId, {
      nome: "Orçamento Mercado",
      sobraPolicy: "realocar",
      sobraApenasAoFechar: true,
      periodicidadeMeses: 2,
      baseValorPeriodo: "mensal",
    });
    const lazer = insertBudget(user.workspaceId, {
      nome: "Orçamento Lazer",
      sobraPolicy: "liberar",
    });
    testDb.db
      .update(budgets)
      .set({ sobraDestinoBudgetId: lazer })
      .where(eq(budgets.id, mercado))
      .run();
    insertVersion(user.workspaceId, mercado, "2024-01", {
      periodicidadeMeses: 2,
      baseValorPeriodo: "mensal",
      valorPadrao: 90_000,
    });
    insertVersion(user.workspaceId, mercado, "2024-05", { valorPadrao: 120_000 });
    testDb.db
      .insert(budgetCycleExceptions)
      .values({
        id: crypto.randomUUID(),
        workspaceId: user.workspaceId,
        budgetId: mercado,
        ciclo: "2024-03",
        tipo: "excluido",
        dados: null,
      })
      .run();
    testDb.db
      .insert(budgetCycleClosures)
      .values({
        id: crypto.randomUUID(),
        workspaceId: user.workspaceId,
        budgetId: mercado,
        ciclo: "2024-01",
        dataFechamento: "2024-02-02",
      })
      .run();

    const backup = exportAllData(user.workspaceId);

    setCurrent(destino);
    const result = await importJsonAction({ json: JSON.stringify(backup) });
    if (!result.ok) throw new Error(result.error);

    const restored = workspaceBudgets(destino.workspaceId);
    const restaurado = restored.find((row) => row.nome === "Orçamento Mercado");
    const restauradoLazer = restored.find(
      (row) => row.nome === "Orçamento Lazer",
    );
    expect(restaurado).toBeDefined();
    expect(restaurado).toMatchObject({
      sobraPolicy: "realocar",
      sobraApenasAoFechar: true,
      periodicidadeMeses: 2,
      baseValorPeriodo: "mensal",
    });
    // O destino da sobra aponta para o orçamento novo, nunca para o id do backup.
    expect(restaurado?.sobraDestinoBudgetId).toBe(restauradoLazer?.id);
    expect(restaurado?.sobraDestinoBudgetId).not.toBe(lazer);
    expect(restaurado?.id).not.toBe(mercado);

    const versions = testDb.db
      .select()
      .from(budgetVersions)
      .where(eq(budgetVersions.workspaceId, destino.workspaceId))
      .all();
    expect(versions).toHaveLength(2);
    expect(versions.map((row) => row.vigenteApartir).sort()).toEqual([
      "2024-01",
      "2024-05",
    ]);
    expect(versions.every((row) => row.budgetId === restaurado?.id)).toBe(true);

    const excecoes = testDb.db
      .select()
      .from(budgetCycleExceptions)
      .where(eq(budgetCycleExceptions.workspaceId, destino.workspaceId))
      .all();
    expect(excecoes).toMatchObject([
      { ciclo: "2024-03", tipo: "excluido", budgetId: restaurado?.id },
    ]);

    const fechamentos = testDb.db
      .select()
      .from(budgetCycleClosures)
      .where(eq(budgetCycleClosures.workspaceId, destino.workspaceId))
      .all();
    expect(fechamentos).toMatchObject([
      { ciclo: "2024-01", dataFechamento: "2024-02-02" },
    ]);
  });

  it("funde categorias, contas e cartões existentes em vez de criar (2)", async () => {
    const conta = crypto.randomUUID();
    const cartao = crypto.randomUUID();
    testDb.db
      .insert(accounts)
      .values({
        id: conta,
        workspaceId: user.workspaceId,
        nome: "Conta",
        tipo: "corrente",
      })
      .run();
    testDb.db
      .insert(creditCards)      .values({
        id: cartao,
        workspaceId: user.workspaceId,
        nome: "Cartão",
        diaFechamento: 10,
        diaVencimento: 17,
      })
      .run();
    const nova = crypto.randomUUID();
    testDb.db
      .insert(categories)
      .values({
        id: nova,
        workspaceId: user.workspaceId,
        nome: "Categoria Nova",
        tipo: "despesa",
      })
      .run();

    // O workspace de destino já nasce com as categorias padrão semeadas.
    const backup = exportAllData(user.workspaceId);

    setCurrent(destino);
    const result = await importJsonAction({ json: JSON.stringify(backup) });
    if (!result.ok) throw new Error(result.error);

    const nomes = testDb.db
      .select({ nome: categories.nome })
      .from(categories)
      .where(eq(categories.workspaceId, destino.workspaceId))
      .all()
      .map((row) => row.nome);

    expect(nomes.some((nome) => /\(\d+\)$/.test(nome))).toBe(false);
    expect(nomes.filter((nome) => nome === "Mercado")).toHaveLength(1);
    expect(nomes).toContain("Categoria Nova");
    expect(result.counts.categories).toBe(1);

    const contas = testDb.db
      .select({ nome: accounts.nome })
      .from(accounts)
      .where(eq(accounts.workspaceId, destino.workspaceId))
      .all();
    expect(contas).toEqual([{ nome: "Conta" }]);
    expect(result.counts.accounts).toBe(1);

    const cartoes = testDb.db
      .select({ nome: creditCards.nome })
      .from(creditCards)
      .where(eq(creditCards.workspaceId, destino.workspaceId))
      .all();
    expect(cartoes).toEqual([{ nome: "Cartão" }]);
    expect(result.counts.creditCards).toBe(1);
  });

  it("restaura o orçamento manual e o rateio dos lançamentos e recorrências", async () => {
    const conta = crypto.randomUUID();
    testDb.db
      .insert(accounts)
      .values({
        id: conta,
        workspaceId: user.workspaceId,
        nome: "Conta",
        tipo: "corrente",
      })
      .run();
    const mercado = insertBudget(user.workspaceId, { nome: "Mercado" });
    const lazer = insertBudget(user.workspaceId, { nome: "Lazer" });
    const categoriaId = categoryIdFor(user.workspaceId, "Mercado");

    const manual = crypto.randomUUID();
    testDb.db
      .insert(transactions)
      .values({
        id: manual,
        workspaceId: user.workspaceId,
        tipo: "despesa",
        descricao: "Compra manual",
        valor: 10_000,
        data: "2024-01-10",
        contaId: conta,
        categoriaId,
        orcamentoId: mercado,
      })
      .run();
    const rateada = crypto.randomUUID();
    testDb.db
      .insert(transactions)
      .values({
        id: rateada,
        workspaceId: user.workspaceId,
        tipo: "despesa",
        descricao: "Compra rateada",
        valor: 10_000,
        data: "2024-01-11",
        contaId: conta,
        categoriaId,
        orcamentoRateio: [
          { budgetId: mercado, valor: 6_000 },
          { budgetId: lazer, valor: 4_000 },
        ],
      })
      .run();

    const recurrenceId = crypto.randomUUID();
    testDb.db
      .insert(recurrences)
      .values({
        id: recurrenceId,
        workspaceId: user.workspaceId,
        frequencia: "mensal",
        dataInicio: "2024-01-10",
        ativo: true,
        template: {
          tipo: "despesa",
          descricao: "Fixa rateada",
          valor: 10_000,
          contaId: conta,
          cartaoId: null,
          contaDestinoId: null,
          categoriaId,
          observacao: null,
          tagIds: [],
          pago: false,
          orcamentoRateio: [{ budgetId: mercado, valor: 10_000 }],
        },
      })
      .run();

    const backup = exportAllData(user.workspaceId);

    setCurrent(destino);
    const result = await importJsonAction({ json: JSON.stringify(backup) });
    if (!result.ok) throw new Error(result.error);

    const restaurados = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.workspaceId, destino.workspaceId))
      .all();
    const restauradoManual = restaurados.find(
      (row) => row.descricao === "Compra manual",
    );
    const restauradoRateado = restaurados.find(
      (row) => row.descricao === "Compra rateada",
    );

    const novosOrcamentos = workspaceBudgets(destino.workspaceId);
    const novoMercado = novosOrcamentos.find((row) => row.nome === "Mercado");
    const novoLazer = novosOrcamentos.find((row) => row.nome === "Lazer");
    expect(restauradoManual?.orcamentoId).toBe(novoMercado?.id);
    expect(restauradoRateado?.orcamentoRateio).toEqual([
      { budgetId: novoMercado?.id, valor: 6_000 },
      { budgetId: novoLazer?.id, valor: 4_000 },
    ]);

    const recorrencias = testDb.db
      .select()
      .from(recurrences)
      .where(eq(recurrences.workspaceId, destino.workspaceId))
      .all();
    expect(recorrencias[0]?.template.orcamentoRateio).toEqual([
      { budgetId: novoMercado?.id, valor: 10_000 },
    ]);
  });
});
