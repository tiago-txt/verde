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
  categories,
  creditCards,
  recurrences,
  transactions,
  users,
  type User,
} from "@/lib/db/schema";
import { simulateScenarioAction } from "@/lib/actions/forecast";
import { addMonths, todayISO } from "@/lib/dates";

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
let accountId: string;
let categoriaId: string;
let inicio: string;
let mesInicio: string;

function setCurrent(target: TestUser | null) {
  state.user = target
    ? (testDb.db.select().from(users).where(eq(users.id, target.id)).get() ??
      null)
    : null;
}

function inserirRecorrencia(
  tipo: "receita" | "despesa",
  descricao: string,
  valor: number,
): string {
  const id = crypto.randomUUID();
  testDb.db
    .insert(recurrences)
    .values({
      id,
      workspaceId: user.workspaceId,
      frequencia: "mensal",
      dataInicio: inicio,
      template: {
        tipo,
        descricao,
        valor,
        contaId: accountId,
        cartaoId: null,
        contaDestinoId: null,
        categoriaId: tipo === "despesa" ? categoriaId : null,
        observacao: null,
        tagIds: [],
        pago: false,
      },
    })
    .run();
  return id;
}

beforeEach(() => {
  testDb = createTestDatabase();
  installTestDatabase(testDb);
  user = createWorkspaceUser(testDb, {
    nome: "Ana",
    email: "ana@verde.local",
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
      saldoInicial: 1_000_000,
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

  mesInicio = addMonths(todayISO().slice(0, 7), 1);
  inicio = `${mesInicio}-10`;
});

afterEach(() => {
  state.user = null;
  resetTestDatabase();
});

describe("simulador da previsão", () => {
  it("injeta a compra parcelada na conta e devolve antes/depois", async () => {
    const result = await simulateScenarioAction({
      compra: {
        valor: 300_000,
        parcelas: 10,
        data: inicio,
        contaId: accountId,
        cartaoId: null,
        categoriaId: null,
      },
      salario: null,
      reajuste: null,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const final = result.result.serie.at(-1);
    expect(final).toBeDefined();
    expect((final?.depois ?? 0) - (final?.antes ?? 0)).toBe(-300_000);
    expect(result.result.eventosAdicionados).toBe(10);
    expect(result.result.menorDepois.saldo).toBeLessThan(
      result.result.menorAntes.saldo,
    );
  });

  it("injeta a compra no cartão pelo vencimento da fatura", async () => {
    const cartaoId = crypto.randomUUID();
    testDb.db
      .insert(creditCards)
      .values({
        id: cartaoId,
        workspaceId: user.workspaceId,
        nome: "Cartão",
        limite: 1_000_000,
        diaFechamento: 20,
        diaVencimento: 28,
        contaPagamentoId: accountId,
      })
      .run();

    const result = await simulateScenarioAction({
      compra: {
        valor: 100_000,
        parcelas: 1,
        data: inicio,
        contaId: null,
        cartaoId,
        categoriaId: null,
      },
      salario: null,
      reajuste: null,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const final = result.result.serie.at(-1);
    expect((final?.depois ?? 0) - (final?.antes ?? 0)).toBe(-100_000);
    expect(result.result.eventosAdicionados).toBe(1);
  });

  it("aumenta a receita escolhida em porcentagem", async () => {
    const salarioId = inserirRecorrencia("receita", "Salário", 500_000);

    const result = await simulateScenarioAction({
      compra: null,
      salario: {
        grupoId: salarioId,
        modo: "percentual",
        valor: 50,
        inicio: mesInicio,
      },
      reajuste: null,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const final = result.result.serie.at(-1);
    expect((final?.depois ?? 0) - (final?.antes ?? 0)).toBe(250_000 * 12);
    expect(result.result.eventosAdicionados).toBe(12);
    expect(result.result.saldoFinalDepois).toBeGreaterThan(
      result.result.saldoFinalAntes,
    );
  });

  it("reconhece receita lançada como transação futura", async () => {
    testDb.db
      .insert(transactions)
      .values({
        id: crypto.randomUUID(),
        workspaceId: user.workspaceId,
        tipo: "receita",
        descricao: "Salário",
        valor: 500_000,
        data: inicio,
        pago: false,
        contaId: accountId,
        categoriaId: null,
      })
      .run();

    const result = await simulateScenarioAction({
      compra: null,
      salario: {
        grupoId: `desc:Salário|${accountId}`,
        modo: "percentual",
        valor: 10,
        inicio: mesInicio,
      },
      reajuste: null,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const final = result.result.serie.at(-1);
    expect((final?.depois ?? 0) - (final?.antes ?? 0)).toBe(50_000 * 12);
    expect(result.result.meses.at(-1)?.depois.saldoFinal).toBe(
      result.result.saldoFinalDepois,
    );
    expect(result.result.meses.at(-1)?.antes.saldoFinal).toBe(
      result.result.saldoFinalAntes,
    );
  });

  it("reajusta só a despesa estimada escolhida", async () => {
    inserirRecorrencia("receita", "Salário", 500_000);
    const aluguelId = inserirRecorrencia("despesa", "Aluguel", 100_000);
    inserirRecorrencia("despesa", "Mensalidade", 50_000);

    const result = await simulateScenarioAction({
      compra: null,
      salario: null,
      reajuste: {
        percentual: 25,
        despesaIds: [aluguelId],
        budgetIds: [],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const final = result.result.serie.at(-1);
    expect((final?.depois ?? 0) - (final?.antes ?? 0)).toBe(-25_000 * 12);
    expect(result.result.eventosAdicionados).toBe(12);
  });

  it("recusa simulação vazia e vínculos inválidos", async () => {
    const vazia = await simulateScenarioAction({
      compra: null,
      salario: null,
      reajuste: null,
    });
    expect(vazia).toEqual({
      ok: false,
      error: "Escolha ao menos uma simulação.",
    });

    const receitaInvalida = await simulateScenarioAction({
      compra: null,
      salario: {
        grupoId: crypto.randomUUID(),
        modo: "valor",
        valor: 100_000,
        inicio: mesInicio,
      },
      reajuste: null,
    });
    expect(receitaInvalida).toEqual({
      ok: false,
      error: "Receita inválida para a simulação.",
    });

    const orcamentoInvalido = await simulateScenarioAction({
      compra: null,
      salario: null,
      reajuste: {
        percentual: 10,
        despesaIds: [],
        budgetIds: [crypto.randomUUID()],
      },
    });
    expect(orcamentoInvalido).toEqual({
      ok: false,
      error: "Despesa ou orçamento inválido para a simulação.",
    });
  });

  it("exige conta ou cartão na compra", async () => {
    const result = await simulateScenarioAction({
      compra: {
        valor: 100_000,
        parcelas: 1,
        data: inicio,
        contaId: null,
        cartaoId: null,
        categoriaId: null,
      },
      salario: null,
      reajuste: null,
    });

    expect(result.ok).toBe(false);
  });
});
