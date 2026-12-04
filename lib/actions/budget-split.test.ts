import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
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
  budgets,
  categories,
  transactions,
  users,
  type User,
} from "@/lib/db/schema";
import {
  createTransactionAction,
  duplicateTransactionAction,
  updateTransactionAction,
} from "@/lib/actions/transactions";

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
let outro: TestUser;
let accountId: string;
let categoriaId: string;

function setCurrent(target: TestUser | null) {
  state.user = target
    ? (testDb.db.select().from(users).where(eq(users.id, target.id)).get() ??
      null)
    : null;
}

function createBudgetFor(
  workspaceId: string,
  nome: string,
  categoryId: string,
): string {
  const id = crypto.randomUUID();
  const now = new Date();
  testDb.db
    .insert(budgets)
    .values({
      id,
      workspaceId,
      nome,
      valorPadrao: 100_000,
      diaFechamento: 1,
      antecedenciaCiclos: 0,
      dataInicio: "2024-01",
      cor: "#34d399",
      icone: "Target",
      categoriaId: categoryId,
      mes: "2024-01",
      valorLimite: 100_000,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    tipo: "despesa" as const,
    descricao: "Compra com rateio",
    valor: 15_000,
    data: "2024-01-10",
    pago: true,
    contaId: accountId,
    cartaoId: null,
    contaDestinoId: null,
    categoriaId,
    tagIds: [],
    observacao: null,
    orcamentoDeslocamento: 0,
    repeticao: "nenhuma" as const,
    frequencia: "mensal" as const,
    dataFim: null,
    parcelas: 2,
    baseValor: "total" as const,
    ...overrides,
  };
}

function lastTransaction() {
  return testDb.db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.workspaceId, user.workspaceId),
        isNull(transactions.deletedAt),
      ),
    )
    .all()
    .at(-1);
}

beforeEach(() => {
  testDb = createTestDatabase();
  installTestDatabase(testDb);
  user = createWorkspaceUser(testDb, {
    nome: "Ana",
    email: "ana@verde.local",
  });
  outro = createWorkspaceUser(testDb, {
    nome: "Beto",
    email: "beto@verde.local",
  });
  setCurrent(user);

  accountId = crypto.randomUUID();
  testDb.db
    .insert(accounts)
    .values({
      id: accountId,
      workspaceId: user.workspaceId,
      nome: "Conta",
      tipo: "corrente",
    })
    .run();

  categoriaId =
    testDb.db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.workspaceId, user.workspaceId),
          eq(categories.tipo, "despesa"),
        ),
      )
      .get()?.id ?? "";
});

afterEach(() => {
  state.user = null;
  resetTestDatabase();
});

describe("rateio do orçamento no lançamento", () => {
  it("grava o rateio e zera o orçamento manual", async () => {
    const mercado = createBudgetFor(user.workspaceId, "Mercado", categoriaId);
    const alimentacao = createBudgetFor(
      user.workspaceId,
      "Alimentação",
      categoriaId,
    );

    const result = await createTransactionAction(
      baseInput({
        categoriaId,
        orcamentoId: mercado,
        orcamentoRateio: [
          { budgetId: alimentacao, valor: 5_000 },
          { budgetId: mercado, valor: 4_000 },
        ],
      }),
    );

    expect(result.ok).toBe(true);
    const row = lastTransaction();
    expect(row?.orcamentoRateio).toEqual([
      { budgetId: alimentacao, valor: 5_000 },
      { budgetId: mercado, valor: 4_000 },
    ]);
    // Um lançamento rateado não guarda orçamento manual: o rateio manda.
    expect(row?.orcamentoId).toBeNull();
  });

  it("recusa rateio acima do valor do lançamento", async () => {
    const mercado = createBudgetFor(user.workspaceId, "Mercado", categoriaId);

    const result = await createTransactionAction(
      baseInput({
        valor: 5_000,
        orcamentoRateio: [{ budgetId: mercado, valor: 6_000 }],
      }),
    );

    expect(result).toMatchObject({ ok: false });
    if (result.ok) return;
    expect(result.error).toContain("não pode passar do valor");
    expect(lastTransaction()).toBeUndefined();
  });

  it("rateio de valor zero é recusado (parte nunca pode nascer zerada)", async () => {
    const mercado = createBudgetFor(user.workspaceId, "Mercado", categoriaId);

    const result = await createTransactionAction(
      baseInput({
        valor: 15_000,
        orcamentoRateio: [{ budgetId: mercado, valor: 0 }],
      }),
    );

    expect(result).toMatchObject({ ok: false });
    if (result.ok) return;
    expect(result.error).toContain("Cada parte precisa ter valor");
    expect(lastTransaction()).toBeUndefined();
  });

  it("recusa orçamento de outro workspace", async () => {
    const categoriaOutro =
      testDb.db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.workspaceId, outro.workspaceId),
            eq(categories.tipo, "despesa"),
          ),
        )
        .get()?.id ?? "";
    const alheio = createBudgetFor(
      outro.workspaceId,
      "Alheio",
      categoriaOutro,
    );

    const result = await createTransactionAction(
      baseInput({ orcamentoRateio: [{ budgetId: alheio, valor: 1_000 }] }),
    );

    expect(result).toMatchObject({ ok: false });
    if (result.ok) return;
    expect(result.error).toContain("não existe mais");
    expect(lastTransaction()).toBeUndefined();
  });

  it("distribui o rateio entre as parcelas proporcionalmente", async () => {
    const mercado = createBudgetFor(user.workspaceId, "Mercado", categoriaId);
    const alimentacao = createBudgetFor(
      user.workspaceId,
      "Alimentação",
      categoriaId,
    );

    const result = await createTransactionAction(
      baseInput({
        valor: 30_000,
        repeticao: "parcelada",
        parcelas: 3,
        orcamentoRateio: [
          { budgetId: alimentacao, valor: 10_000 },
          { budgetId: mercado, valor: 5_000 },
        ],
      }),
    );
    expect(result.ok).toBe(true);

    const parcelas = testDb.db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.workspaceId, user.workspaceId),
          isNull(transactions.deletedAt),
        ),
      )
      .all();
    expect(parcelas).toHaveLength(3);

    // Cada parcela de 10.000 leva 3.334 em Alimentação e 1.666 em Mercado
    // (o rateio original cobria 15.000 de 30.000, metade).
    for (const parcela of parcelas) {
      expect(parcela.valor).toBe(10_000);
      expect(parcela.orcamentoRateio).toEqual([
        { budgetId: alimentacao, valor: 3_334 },
        { budgetId: mercado, valor: 1_666 },
      ]);
    }
  });

  it("ao editar para sem rateio, volta a consumir pelo orçamento manual", async () => {
    const mercado = createBudgetFor(user.workspaceId, "Mercado", categoriaId);
    const alimentacao = createBudgetFor(
      user.workspaceId,
      "Alimentação",
      categoriaId,
    );

    const created = await createTransactionAction(
      baseInput({
        orcamentoRateio: [{ budgetId: alimentacao, valor: 5_000 }],
      }),
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const updated = await updateTransactionAction({
      ...baseInput({ orcamentoId: mercado, orcamentoRateio: [] }),
      id: created.id as string,
      scope: "single",
    });

    expect(updated.ok).toBe(true);
    const row = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, created.id as string))
      .get();
    expect(row?.orcamentoRateio).toEqual([]);
    expect(row?.orcamentoId).toBe(mercado);
  });

  it("duplicar preserva o rateio", async () => {
    const mercado = createBudgetFor(user.workspaceId, "Mercado", categoriaId);

    const created = await createTransactionAction(
      baseInput({ orcamentoRateio: [{ budgetId: mercado, valor: 5_000 }] }),
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const duplicated = await duplicateTransactionAction(created.id as string);
    expect(duplicated.ok).toBe(true);
    if (!duplicated.ok) return;

    const copy = testDb.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, duplicated.id as string))
      .get();
    expect(copy?.orcamentoRateio).toEqual([{ budgetId: mercado, valor: 5_000 }]);
  });
});
