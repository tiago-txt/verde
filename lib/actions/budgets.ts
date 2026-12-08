"use server";

import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/current-user";
import { addDaysISO, addMonths, currentMonth, todayISO } from "@/lib/dates";
import { scopedDb } from "@/lib/db/scoped";
import {
  accounts,
  budgetCategories,
  budgetCycleClosures,
  budgetCycleExceptions,
  budgetOverrides,
  budgetVersions,
  budgets,
  categories,
  creditCards,
  type BudgetVersionData,
} from "@/lib/db/schema";
import {
  getBudgetCycleDetail,
  getDefaultBudgetAccountId,
  loadBudgetSeries,
  seriesTemGasto,
} from "@/lib/db/queries/budgets";
import { listAllCategories } from "@/lib/db/queries/categories";
import { getTransactionRaw } from "@/lib/db/queries/transactions";
import { invalidateForecastCache } from "@/lib/db/queries/forecast";
import {
  calcularCiclo,
  ciclosEntre,
  ciclosRelevantesParaMes,
  cicloDaData,
  expandirCategorias,
  intervaloDoCiclo,
  mensagemMotivoNaoMover,
  motivoParaNaoMoverCiclo,
  resolverCiclo,
  transacaoConsomeOrcamento,
} from "@/lib/finance/budgets";
import { consumoPeloOrcamento } from "@/lib/finance/budget-split";
import {
  cicloCompetencia,
  clampBudgetOffset,
  faturaDaTransacao,
} from "@/lib/finance/competence";
import { idSchema, isoDateSchema } from "@/lib/validation/common";
import {
  budgetCycleClosureSchema,
  budgetMoveSchema,
  budgetOverrideSchema,
  createBudgetSchema,
  updateBudgetSchema,
  type BudgetCycleClosureInput,
  type BudgetFormInput,
  type BudgetFormValues,
  type BudgetMoveInput,
  type UpdateBudgetInput,
} from "@/lib/validation/budgets";
import type { ActionResult } from "./result";

type Db = ReturnType<typeof scopedDb>["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function fail(error: string): ActionResult {
  return { ok: false, error };
}

function revalidateBudgets(workspaceId: string) {
  invalidateForecastCache(workspaceId);
  revalidatePath("/limite-de-gastos");
  revalidatePath("/lancamentos");
  revalidatePath("/");
  revalidatePath("/contas");
}

function validateCategories(
  workspaceId: string,
  categoriaIds: string[],
): { error?: string; names?: Map<string, string> } {
  const rows = listAllCategories(workspaceId);
  const byId = new Map(rows.map((row) => [row.id, row]));

  for (const id of categoriaIds) {
    const category = byId.get(id);
    if (!category) return { error: "Categoria não encontrada." };
    if (category.deletedAt) {
      return { error: `A categoria "${category.nome}" está arquivada.` };
    }
    if (category.tipo !== "despesa") {
      return { error: "Orçamentos usam apenas categorias de despesa." };
    }
  }

  return { names: new Map(rows.map((row) => [row.id, row.nome])) };
}

/** Garante que conta/cartão vinculados pertencem ao workspace da sessão. */
function validateBudgetLinks(
  workspaceId: string,
  contaId: string | null,
  cartaoId: string | null,
): string | null {
  const { db, ws } = scopedDb(workspaceId);

  if (contaId) {
    const account = db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, contaId),
          ws(accounts.workspaceId),
          isNull(accounts.deletedAt),
        ),
      )
      .get();
    if (!account) return "Conta não encontrada.";
  }

  if (cartaoId) {
    const card = db
      .select({ id: creditCards.id })
      .from(creditCards)
      .where(
        and(
          eq(creditCards.id, cartaoId),
          ws(creditCards.workspaceId),
          isNull(creditCards.deletedAt),
        ),
      )
      .get();
    if (!card) return "Cartão não encontrado.";
  }

  return null;
}

function conflictError(
  workspaceId: string,
  selectedRootIds: string[],
  start: string,
  end: string | null,
  ignoreBudgetId?: string,
): string | null {
  const categories = listAllCategories(workspaceId).map((category) => ({
    id: category.id,
    categoriaPaiId: category.categoriaPaiId,
    nome: category.nome,
  }));
  const selected = expandirCategorias(categories, selectedRootIds);
  const series = loadBudgetSeries(workspaceId);

  // Para séries sem fim, valida uma janela segura de ciclos. O usuário pode
  // criar um orçamento futuro depois; nesse momento a validação roda de novo.
  const rangeEnd = end ?? addMonths(currentMonth(), 24);
  const cycles = ciclosEntre(start, rangeEnd, 120).filter(
    (ciclo) => ciclo >= start,
  );

  for (const row of series) {
    if (ignoreBudgetId && row.id === ignoreBudgetId) continue;
    for (const ciclo of cycles) {
      const resolved = resolverCiclo(row, ciclo);
      if (!resolved) continue;
      const covered = expandirCategorias(categories, resolved.categoriaIds);
      for (const id of selected) {
        if (covered.has(id)) {
          const name =
            categories.find((category) => category.id === id)?.nome ??
            "uma categoria";
          return `A categoria "${name}" já está no orçamento "${resolved.nome}" no ciclo ${ciclo}.`;
        }
      }
    }
  }

  return null;
}

function replaceLegacyCategories(
  tx: Tx,
  workspaceId: string,
  budgetId: string,
  ids: string[],
) {
  tx.delete(budgetCategories)
    .where(
      and(
        eq(budgetCategories.budgetId, budgetId),
        eq(budgetCategories.workspaceId, workspaceId),
      ),
    )
    .run();
  if (ids.length > 0) {
    tx.insert(budgetCategories)
      .values(ids.map((categoryId) => ({ workspaceId, budgetId, categoryId })))
      .onConflictDoNothing()
      .run();
  }
}

function versionDataFromForm(
  data: BudgetFormValues,
  categoriaIds: string[],
  contaId: string | null,
): BudgetVersionData {
  return {
    nome: data.nome,
    valorPadrao: data.valorPadrao,
    diaFechamento: data.diaFechamento,
    periodicidadeMeses: data.periodicidadeMeses ?? 1,
    baseValorPeriodo: data.baseValorPeriodo ?? "total",
    antecedenciaCiclos: data.antecedenciaCiclos,
    origens: data.origens,
    contaId,
    cartaoId: data.cartaoId ?? null,
    cor: data.cor,
    icone: data.icone,
    categoriaIds,
  };
}

/** Valor total do ciclo para a base escolhida (override legado é por ciclo). */
function valorTotalDoCiclo(data: BudgetFormValues): number {
  return data.baseValorPeriodo === "mensal"
    ? data.valorPadrao * (data.periodicidadeMeses ?? 1)
    : data.valorPadrao;
}

function insertVersion(
  tx: Tx,
  workspaceId: string,
  budgetId: string,
  vigenteApartir: string,
  data: BudgetVersionData,
) {
  tx.insert(budgetVersions)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      budgetId,
      vigenteApartir,
      ...data,
      // Colunas deprecated mantidas no banco apenas por compatibilidade.
      dataDaReserva: "inicio_do_ciclo",
      diaVencimento: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
}

function deleteVersionsFrom(
  tx: Tx,
  workspaceId: string,
  budgetId: string,
  ciclo: string,
) {
  tx.delete(budgetVersions)
    .where(
      and(
        eq(budgetVersions.workspaceId, workspaceId),
        eq(budgetVersions.budgetId, budgetId),
        gte(budgetVersions.vigenteApartir, ciclo),
      ),
    )
    .run();
}

function deleteExceptionsFrom(
  tx: Tx,
  workspaceId: string,
  budgetId: string,
  ciclo: string,
) {
  tx.delete(budgetCycleExceptions)
    .where(
      and(
        eq(budgetCycleExceptions.workspaceId, workspaceId),
        eq(budgetCycleExceptions.budgetId, budgetId),
        gte(budgetCycleExceptions.ciclo, ciclo),
      ),
    )
    .run();
}

function upsertException(
  tx: Tx,
  workspaceId: string,
  budgetId: string,
  ciclo: string,
  tipo: "excluido" | "ajustado",
  dados: Partial<BudgetVersionData> | null,
) {
  tx.insert(budgetCycleExceptions)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      budgetId,
      ciclo,
      tipo,
      dados,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        budgetCycleExceptions.budgetId,
        budgetCycleExceptions.ciclo,
      ],
      set: { tipo, dados, updatedAt: new Date() },
    })
    .run();
}

export async function createBudgetAction(
  input: BudgetFormInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const { db } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = createBudgetSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }

  const data = parsed.data;
  const categoryCheck = validateCategories(workspaceId, data.categoriaIds);
  if (categoryCheck.error) return fail(categoryCheck.error);
  if (data.sobraPolicy === "realocar") {
    if (!data.sobraDestinoBudgetId) {
      return fail("Escolha o orçamento de destino da sobra.");
    }
    const destination = loadBudgetSeries(workspaceId, {
      incluirArquivados: true,
    }).find((row) => row.id === data.sobraDestinoBudgetId);
    if (!destination || destination.arquivado) {
      return fail("Orçamento de destino inválido.");
    }
  }  const linkError = validateBudgetLinks(
    workspaceId,
    data.contaId ?? null,
    data.cartaoId ?? null,
  );
  if (linkError) return fail(linkError);

  const conflict = conflictError(
    workspaceId,
    data.categoriaIds,
    data.dataInicio,
    data.dataFim,
  );
  if (conflict) return fail(conflict);

  const id = crypto.randomUUID();
  const now = new Date();
  const contaId = data.contaId ?? getDefaultBudgetAccountId(workspaceId);
  const versionData = versionDataFromForm(data, data.categoriaIds, contaId);

  try {
    db.transaction((tx) => {
      tx.insert(budgets)
        .values({
          id,
          workspaceId,
          nome: data.nome,
          valorPadrao: data.valorPadrao,
          diaFechamento: data.diaFechamento,
          periodicidadeMeses: data.periodicidadeMeses ?? 1,
          baseValorPeriodo: data.baseValorPeriodo ?? "total",
          antecedenciaCiclos: data.antecedenciaCiclos,
          origens: data.origens,
          sobraPolicy: data.sobraPolicy ?? "liberar",
          sobraApenasAoFechar: data.sobraApenasAoFechar ?? false,
          sobraDestinoBudgetId:
            data.sobraPolicy === "realocar"
              ? (data.sobraDestinoBudgetId ?? null)
              : null,
          cartaoId: data.cartaoId ?? null,
          contaId,
          dataInicio: data.dataInicio,
          dataFim: data.dataFim,
          cor: data.cor,
          icone: data.icone,
          arquivado: false,
          createdAt: now,
          updatedAt: now,
          categoriaId: data.categoriaIds[0] as string,
          mes: data.dataInicio,
          valorLimite: valorTotalDoCiclo(data),
        })
        .run();

      insertVersion(tx, workspaceId, id, data.dataInicio, versionData);
      replaceLegacyCategories(tx, workspaceId, id, data.categoriaIds);
    });
  } catch (error) {
    console.error("[verde] erro ao criar orçamento:", error);
    return fail(
      error instanceof Error
        ? error.message
        : "Não foi possível criar o orçamento.",
    );
  }

  revalidateBudgets(workspaceId);
  return { ok: true, id };
}

export async function updateBudgetAction(
  input: UpdateBudgetInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = updateBudgetSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }

  const data = parsed.data;
  const series = loadBudgetSeries(workspaceId, { incluirArquivados: true }).find(
    (row) => row.id === data.id,
  );
  if (!series) return fail("Orçamento não encontrado.");

  if (data.sobraPolicy === "realocar") {
    if (!data.sobraDestinoBudgetId) {
      return fail("Escolha o orçamento de destino da sobra.");
    }
    if (data.sobraDestinoBudgetId === series.id) {
      return fail("Escolha um orçamento de destino diferente.");
    }
    const destination = loadBudgetSeries(workspaceId, {
      incluirArquivados: true,
    }).find((row) => row.id === data.sobraDestinoBudgetId);
    if (!destination || destination.arquivado) {
      return fail("Orçamento de destino inválido.");
    }
  }

  const categoryCheck = validateCategories(workspaceId, data.categoriaIds);
  if (categoryCheck.error) return fail(categoryCheck.error);
  const linkError = validateBudgetLinks(
    workspaceId,
    data.contaId ?? null,
    data.cartaoId ?? null,
  );
  if (linkError) return fail(linkError);

  const scope = data.scope;
  const ciclo = data.ciclo;
  const start =
    scope === "single"
      ? ciclo
      : scope === "future"
        ? ciclo
        : data.dataInicio;
  const end = scope === "single" ? ciclo : data.dataFim;

  if (scope === "single") {
    const exception = series.exceptions.find(
      (item) => item.ciclo === ciclo && item.tipo === "excluido",
    );
    if (exception) {
      return fail("Este ciclo está excluído. Restaure-o antes de editar.");
    }
  }

  if (scope !== "all" && ciclo < series.dataInicio) {
    return fail("O ciclo escolhido está antes do início desta série.");
  }
  if (scope !== "all" && series.dataFim && ciclo > series.dataFim) {
    return fail("O ciclo escolhido está depois do fim desta série.");
  }
  if (end && end < start) {
    return fail("O fim deve ser depois do início.");
  }

  const conflict = conflictError(
    workspaceId,
    data.categoriaIds,
    start,
    end,
    series.id,
  );
  if (conflict) return fail(conflict);

  const contaId =
    data.contaId ?? getDefaultBudgetAccountId(workspaceId);
  const versionData = versionDataFromForm(
    data,
    data.categoriaIds,
    contaId,
  );
  const now = new Date();

  try {
    db.transaction((tx) => {
      if (
        data.sobraPolicy !== undefined ||
        data.sobraApenasAoFechar !== undefined
      ) {
        tx.update(budgets)
          .set({
            ...(data.sobraPolicy !== undefined
              ? {
                  sobraPolicy: data.sobraPolicy,
                  sobraDestinoBudgetId:
                    data.sobraPolicy === "realocar"
                      ? (data.sobraDestinoBudgetId ?? null)
                      : null,
                }
              : {}),
            ...(data.sobraApenasAoFechar !== undefined
              ? { sobraApenasAoFechar: data.sobraApenasAoFechar }
              : {}),
            updatedAt: now,
          })
          .where(and(eq(budgets.id, series.id), ws(budgets.workspaceId)))
          .run();
      }
      if (scope === "single") {
        // Exceção do ciclo: sobrepõe valor, categorias, fechamento etc.
        upsertException(
          tx,
          workspaceId,
          series.id,
          ciclo,
          "ajustado",
          versionData,
        );
        // Compatibilidade com o mecanismo antigo de override de valor.
        const valorDoCiclo = valorTotalDoCiclo(data);
        tx.insert(budgetOverrides)
          .values({
            workspaceId,
            budgetId: series.id,
            ciclo,
            valorCentavos: valorDoCiclo,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [budgetOverrides.budgetId, budgetOverrides.ciclo],
            set: {
              valorCentavos: valorDoCiclo,
              updatedAt: now,
            },
          })
          .run();
        return;
      }

      if (scope === "future") {
        // Ciclos anteriores ficam como estavam; do ciclo em diante, uma nova
        // vigência substitui versões/exceções futuras.
        if (ciclo <= series.dataInicio) {
          tx.delete(budgetVersions)
            .where(
              and(
                eq(budgetVersions.workspaceId, workspaceId),
                eq(budgetVersions.budgetId, series.id),
              ),
            )
            .run();
          tx.delete(budgetCycleExceptions)
            .where(
              and(
                eq(budgetCycleExceptions.workspaceId, workspaceId),
                eq(budgetCycleExceptions.budgetId, series.id),
              ),
            )
            .run();
          insertVersion(tx, workspaceId, series.id, series.dataInicio, versionData);
        } else {
          deleteVersionsFrom(tx, workspaceId, series.id, ciclo);
          deleteExceptionsFrom(tx, workspaceId, series.id, ciclo);
          insertVersion(tx, workspaceId, series.id, ciclo, versionData);
        }

        tx.update(budgets)
          .set({
            dataFim: data.dataFim,
            updatedAt: now,
          })
          .where(
            and(eq(budgets.id, series.id), ws(budgets.workspaceId)),
          )
          .run();
        return;
      }

      // Todos: uma única vigência com os novos valores, sem exceções.
      tx.delete(budgetVersions)
        .where(
          and(
            eq(budgetVersions.workspaceId, workspaceId),
            eq(budgetVersions.budgetId, series.id),
          ),
        )
        .run();
      tx.delete(budgetCycleExceptions)
        .where(
          and(
            eq(budgetCycleExceptions.workspaceId, workspaceId),
            eq(budgetCycleExceptions.budgetId, series.id),
          ),
        )
        .run();
      insertVersion(tx, workspaceId, series.id, data.dataInicio, versionData);

      tx.update(budgets)
        .set({
          nome: data.nome,
          valorPadrao: data.valorPadrao,
          diaFechamento: data.diaFechamento,
          periodicidadeMeses: data.periodicidadeMeses ?? 1,
          baseValorPeriodo: data.baseValorPeriodo ?? "total",
          antecedenciaCiclos: data.antecedenciaCiclos,
          origens: data.origens,
          cartaoId: data.cartaoId ?? null,
          contaId,
          dataInicio: data.dataInicio,
          dataFim: data.dataFim,
          cor: data.cor,
          icone: data.icone,
          updatedAt: now,
          categoriaId: data.categoriaIds[0] as string,
          mes: data.dataInicio,
          valorLimite: valorTotalDoCiclo(data),
        })
        .where(
          and(eq(budgets.id, series.id), ws(budgets.workspaceId)),
        )
        .run();

      replaceLegacyCategories(tx, workspaceId, series.id, data.categoriaIds);
    });
  } catch (error) {
    console.error("[verde] erro ao atualizar orçamento:", error);
    return fail(
      error instanceof Error
        ? error.message
        : "Não foi possível salvar o orçamento.",
    );
  }

  revalidateBudgets(workspaceId);
  return { ok: true, id: series.id };
}

export async function setBudgetOverrideAction(input: {
  budgetId: string;
  ciclo: string;
  valorCentavos: number;
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = budgetOverrideSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }

  const series = loadBudgetSeries(workspaceId, { incluirArquivados: true }).find(
    (row) => row.id === parsed.data.budgetId,
  );
  if (!series) return fail("Orçamento não encontrado.");
  const resolved = resolverCiclo(series, parsed.data.ciclo);
  if (!resolved) return fail("O ciclo escolhido não existe neste orçamento.");

  try {
    db.transaction((tx) => {
      const existing = series.exceptions.find(
        (item) => item.ciclo === parsed.data.ciclo,
      );
      const dados = {
        ...(existing?.tipo === "ajustado" ? (existing.dados ?? {}) : {}),
        valorPadrao: parsed.data.valorCentavos,
      };
      upsertException(
        tx,
        workspaceId,
        series.id,
        parsed.data.ciclo,
        "ajustado",
        dados,
      );
      tx.insert(budgetOverrides)
        .values({
          workspaceId,
          budgetId: series.id,
          ciclo: parsed.data.ciclo,
          valorCentavos: parsed.data.valorCentavos,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [budgetOverrides.budgetId, budgetOverrides.ciclo],
          set: {
            valorCentavos: parsed.data.valorCentavos,
            updatedAt: new Date(),
          },
        })
        .run();
    });
  } catch (error) {
    console.error("[verde] erro ao ajustar orçamento:", error);
    return fail("Não foi possível ajustar o valor deste ciclo.");
  }

  revalidateBudgets(workspaceId);
  return { ok: true, id: series.id };
}

export async function setBudgetArchivedAction(input: {
  id: string;
  arquivado: boolean;
}): Promise<ActionResult> {
  const user = await requireUser();
  const workspaceId = user.workspaceId;
  const { db, ws } = scopedDb(workspaceId);

  const parsed = z
    .object({ id: idSchema, arquivado: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return fail("Orçamento inválido.");

  const result = db
    .update(budgets)
    .set({ arquivado: parsed.data.arquivado, updatedAt: new Date() })
    .where(
      and(eq(budgets.id, parsed.data.id), ws(budgets.workspaceId)),
    )
    .run();

  if (result.changes === 0) return fail("Orçamento não encontrado.");

  revalidateBudgets(workspaceId);
  return { ok: true, id: parsed.data.id };
}

export async function deleteBudgetAction(input: {
  id: string;
  ciclo?: string;
  scope?: "single" | "future" | "all";
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = z
    .object({
      id: idSchema,
      ciclo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
      scope: z.enum(["single", "future", "all"]).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail("Orçamento inválido.");

  const scope = parsed.data.scope ?? "all";
  const ciclo = parsed.data.ciclo;
  const series = loadBudgetSeries(workspaceId, { incluirArquivados: true }).find(
    (row) => row.id === parsed.data.id,
  );
  if (!series) return fail("Orçamento não encontrado.");
  if (scope !== "all") {
    if (!ciclo) return fail("Ciclo obrigatório.");
    if (ciclo < series.dataInicio) {
      return fail("O ciclo escolhido está antes do início desta série.");
    }
    if (series.dataFim && ciclo > series.dataFim) {
      return fail("O ciclo escolhido está depois do fim desta série.");
    }
  }

  try {
    db.transaction((tx) => {
      if (scope === "single") {
        if (!ciclo) throw new Error("Ciclo obrigatório.");
        const existing = series.exceptions.find(
          (item) => item.ciclo === ciclo,
        );
        upsertException(
          tx,
          workspaceId,
          series.id,
          ciclo,
          "excluido",
          existing?.tipo === "ajustado" ? (existing.dados ?? null) : null,
        );
        return;
      }

      if (scope === "future") {
        if (!ciclo) throw new Error("Ciclo obrigatório.");
        if (ciclo <= series.dataInicio) {
          tx.delete(budgets)
            .where(
              and(eq(budgets.id, series.id), ws(budgets.workspaceId)),
            )
            .run();
          return;
        }
        tx.update(budgets)
          .set({
            dataFim: addMonths(ciclo, -1),
            updatedAt: new Date(),
          })
          .where(
            and(eq(budgets.id, series.id), ws(budgets.workspaceId)),
          )
          .run();
        return;
      }

      // Todos: remove a série, versões, exceções e vínculos; lançamentos ficam.
      tx.delete(budgets)
        .where(and(eq(budgets.id, series.id), ws(budgets.workspaceId)))
        .run();
    });
  } catch (error) {
    console.error("[verde] erro ao excluir orçamento:", error);
    return fail(
      error instanceof Error
        ? error.message
        : "Não foi possível excluir o orçamento.",
    );
  }

  revalidateBudgets(workspaceId);
  return { ok: true };
}

/**
 * Move o orçamento em ±1 mês.
 *
 * Série mensal: o ciclo escolhido e os seguintes andam um mês; o mês de
 * origem fica vazio (exceção restorável) e os anteriores não mudam.
 *
 * Série com ciclos longos (bimestral, trimestral…): deslocar só uma
 * ocorrência quebraria o alinhamento (jan/mar/mai viraria fev/mar/mai), então
 * a série inteira anda um mês — jan/mar/mai vira fev/abr/jun. Isso só é
 * aceito quando nenhum ciclo teve gasto.
 */
export async function moveBudgetCycleAction(
  input: BudgetMoveInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = budgetMoveSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }
  const { budgetId, ciclo, delta } = parsed.data;

  const series = loadBudgetSeries(workspaceId, { incluirArquivados: true }).find(
    (row) => row.id === budgetId,
  );
  if (!series) return fail("Orçamento não encontrado.");

  const resolved = resolverCiclo(series, ciclo);
  if (!resolved) return fail("O ciclo escolhido não existe neste orçamento.");

  const detail = getBudgetCycleDetail(workspaceId, budgetId, ciclo);
  if (!detail) return fail("Não foi possível consultar o ciclo.");

  const longo = resolved.periodicidadeMeses !== 1;
  const motivo = motivoParaNaoMoverCiclo({
    ciclo,
    dataInicio: series.dataInicio,
    mesAtual: currentMonth(),
    delta,
    periodicidadeMeses: resolved.periodicidadeMeses,
    gastoDoCiclo: detail.resumo.gasto,
    cicloAjustado: Boolean(resolved.exception) || resolved.fechado,
    gastoNaSerie: longo ? seriesTemGasto(workspaceId, budgetId) : false,
  });
  if (motivo) return fail(mensagemMotivoNaoMover(motivo));

  const destino = addMonths(ciclo, delta);
  // Em ciclos longos a série inteira anda; no mensal só o início ao adiantar.
  const deslocaSerie = longo || delta < 0;
  const novoInicio = deslocaSerie ? addMonths(series.dataInicio, delta) : series.dataInicio;
  // Série sem fim continua sem fim: o deslocamento nunca inventa um prazo.
  const novoFim = series.dataFim ? addMonths(series.dataFim, delta) : null;
  if (novoFim && novoFim < destino) {
    return fail("Não há espaço para mover este ciclo.");
  }

  const conflict = conflictError(
    workspaceId,
    resolved.categoriaIds,
    deslocaSerie ? novoInicio : ciclo,
    deslocaSerie ? (novoFim ?? addMonths(ciclo, 24)) : (novoFim ?? destino),
    series.id,
  );
  if (conflict) return fail(conflict);

  // Em série longa tudo andam; no mensal, do ciclo escolhido em diante.
  const limite = deslocaSerie ? series.dataInicio : ciclo;

  try {
    db.transaction((tx) => {
      // Tudo o que está no marco ou depois anda junto. A ordem de atualização
      // evita colisão com os índices únicos (budget_id, ciclo).
      const ordem = delta > 0 ? desc : asc;

      const versions = tx
        .select()
        .from(budgetVersions)
        .where(
          and(
            eq(budgetVersions.workspaceId, workspaceId),
            eq(budgetVersions.budgetId, series.id),
            gte(budgetVersions.vigenteApartir, limite),
          ),
        )
        .orderBy(ordem(budgetVersions.vigenteApartir))
        .all();
      for (const row of versions) {
        tx.update(budgetVersions)
          .set({ vigenteApartir: addMonths(row.vigenteApartir, delta) })
          .where(eq(budgetVersions.id, row.id))
          .run();
      }

      const exceptions = tx
        .select()
        .from(budgetCycleExceptions)
        .where(
          and(
            eq(budgetCycleExceptions.workspaceId, workspaceId),
            eq(budgetCycleExceptions.budgetId, series.id),
            gte(budgetCycleExceptions.ciclo, limite),
          ),
        )
        .orderBy(ordem(budgetCycleExceptions.ciclo))
        .all();
      for (const row of exceptions) {
        tx.update(budgetCycleExceptions)
          .set({ ciclo: addMonths(row.ciclo, delta) })
          .where(eq(budgetCycleExceptions.id, row.id))
          .run();
      }

      const closures = tx
        .select()
        .from(budgetCycleClosures)
        .where(
          and(
            eq(budgetCycleClosures.workspaceId, workspaceId),
            eq(budgetCycleClosures.budgetId, series.id),
            gte(budgetCycleClosures.ciclo, limite),
          ),
        )
        .orderBy(ordem(budgetCycleClosures.ciclo))
        .all();
      for (const row of closures) {
        tx.update(budgetCycleClosures)
          .set({ ciclo: addMonths(row.ciclo, delta) })
          .where(eq(budgetCycleClosures.id, row.id))
          .run();
      }

      const overrides = tx
        .select()
        .from(budgetOverrides)
        .where(
          and(
            eq(budgetOverrides.workspaceId, workspaceId),
            eq(budgetOverrides.budgetId, series.id),
            gte(budgetOverrides.ciclo, limite),
          ),
        )
        .orderBy(ordem(budgetOverrides.ciclo))
        .all();
      for (const row of overrides) {
        tx.update(budgetOverrides)
          .set({ ciclo: addMonths(row.ciclo, delta) })
          .where(
            and(
              eq(budgetOverrides.budgetId, row.budgetId),
              eq(budgetOverrides.ciclo, row.ciclo),
            ),
          )
          .run();
      }

      if (delta > 0 && !deslocaSerie) {
        // O mês de origem fica vazio, mas restorável: excluir não apaga nada.
        upsertException(tx, workspaceId, series.id, ciclo, "excluido", null);
      }
      tx.update(budgets)
        .set({
          dataInicio: novoInicio,
          ...(novoFim ? { dataFim: novoFim } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(budgets.id, series.id), ws(budgets.workspaceId)))
        .run();
    });
  } catch (error) {
    console.error("[verde] erro ao mover orçamento:", error);
    return fail("Não foi possível mover este ciclo.");
  }

  revalidateBudgets(workspaceId);
  return { ok: true, id: series.id };
}

export async function restoreBudgetCycleAction(input: {
  id: string;
  ciclo: string;
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = z
    .object({
      id: idSchema,
      ciclo: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    })
    .safeParse(input);
  if (!parsed.success) return fail("Ciclo inválido.");

  const exception = db
    .select()
    .from(budgetCycleExceptions)
    .where(
      and(
        eq(budgetCycleExceptions.workspaceId, workspaceId),
        eq(budgetCycleExceptions.budgetId, parsed.data.id),
        eq(budgetCycleExceptions.ciclo, parsed.data.ciclo),
        eq(budgetCycleExceptions.tipo, "excluido"),
      ),
    )
    .get();
  if (!exception) return fail("Ciclo excluído não encontrado.");

  const result = exception.dados
    ? db
        .update(budgetCycleExceptions)
        .set({ tipo: "ajustado", updatedAt: new Date() })
        .where(eq(budgetCycleExceptions.id, exception.id))
        .run()
    : db
        .delete(budgetCycleExceptions)
        .where(eq(budgetCycleExceptions.id, exception.id))
        .run();

  if (result.changes === 0) return fail("Ciclo excluído não encontrado.");

  revalidateBudgets(workspaceId);
  return { ok: true, id: parsed.data.id };
}

export type BudgetHint = {
  budgetId: string;
  nome: string;
  ciclo: string;
  /** Intervalo inclusivo do ciclo consumido. */
  inicio: string;
  fim: string;
  limite: number;
  gasto: number;
  restante: number;
  estouro: number;
  fechamento: string;
  viaFatura: string | null;
};

/**
 * Informação ao vivo no modal de lançamento. Não bloqueia nada: apenas mostra
 * quanto resta no orçamento que cobre a categoria/data escolhidas.
 */
export async function getBudgetHintAction(input: {
  categoriaId: string;
  data: string;
  cartaoId?: string | null;
  orcamentoDeslocamento?: number | null;
  excludeTransactionId?: string | null;
  orcamentoId?: string | null;
  orcamentoIgnorado?: boolean;
}): Promise<BudgetHint | null> {
  const user = await requireUser();
  const workspaceId = user.workspaceId;

  const parsed = z
    .object({
      categoriaId: idSchema,
      data: isoDateSchema,
      cartaoId: idSchema.nullable().optional(),
      orcamentoDeslocamento: z.number().int().min(-2).max(2).optional(),
      excludeTransactionId: idSchema.nullable().optional(),
      orcamentoId: idSchema.nullable().optional(),
      orcamentoIgnorado: z.boolean().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return null;

  const {
    categoriaId,
    data,
    cartaoId,
    orcamentoDeslocamento,
    excludeTransactionId,
    orcamentoId,
    orcamentoIgnorado,
  } = parsed.data;
  if (orcamentoIgnorado) return null;
  const series = loadBudgetSeries(workspaceId);
  const categories = listAllCategories(workspaceId);
  const { db, ws } = scopedDb(workspaceId);
  const cardRows = db
    .select({
      id: creditCards.id,
      diaFechamento: creditCards.diaFechamento,
      diaVencimento: creditCards.diaVencimento,
      fechamentoCompra: creditCards.fechamentoCompra,
    })
    .from(creditCards)
    .where(ws(creditCards.workspaceId))
    .all();
  const cardById = new Map(cardRows.map((card) => [card.id, card]));
  const card = cartaoId ? cardById.get(cartaoId) : null;
  const monthKey = data.slice(0, 7);
  const candidateCycles = new Set<string>();
  for (let delta = -12; delta <= 6; delta += 1) {
    candidateCycles.add(addMonths(monthKey, delta));
  }

  for (const row of series) {
    if (row.arquivado) continue;
    if (orcamentoId && row.id !== orcamentoId) continue;
    for (const ciclo of candidateCycles) {
      const resolved = resolverCiclo(row, ciclo);
      if (!resolved) continue;

      const consumed = cicloCompetencia(
        {
          tipo: "despesa",
          data,
          cartaoId: cartaoId ?? null,
          orcamentoDeslocamento,
        },
        resolved.diaFechamento,
        card,
        {
          periodicidadeMeses: resolved.periodicidadeMeses,
          dataInicio: resolved.dataInicio,
        },
      );
      if (consumed !== ciclo) continue;

      const expanded = expandirCategorias(categories, resolved.categoriaIds);
      if (!orcamentoId && !expanded.has(categoriaId)) continue;
      if (!transacaoConsomeOrcamento(resolved.origens, cartaoId)) continue;

      const detail = getBudgetCycleDetail(workspaceId, row.id, ciclo);
      if (!detail) return null;

      let gasto = detail.resumo.gasto;
      if (excludeTransactionId) {
        const transaction = getTransactionRaw(workspaceId, excludeTransactionId);
        const transactionCard = transaction?.cartaoId
          ? cardById.get(transaction.cartaoId)
          : null;
        // Mesma precedência do gasto do ciclo (rateio > manual > categoria).
        const consumido = transaction
          ? consumoPeloOrcamento(
              {
                valor: transaction.valor,
                categoriaId: transaction.categoriaId,
                orcamentoId: transaction.orcamentoId,
                orcamentoIgnorado: transaction.orcamentoIgnorado,
                orcamentoRateio: transaction.orcamentoRateio,
              },
              { id: row.id, categoriaIds: expanded },
            )
          : null;
        if (
          transaction &&
          transaction.tipo !== "transferencia" &&
          consumido !== null &&
          transacaoConsomeOrcamento(resolved.origens, transaction.cartaoId) &&
          cicloCompetencia(
            {
              tipo: transaction.tipo,
              data: transaction.data,
              cartaoId: transaction.cartaoId,
              faturaChaveOverride: transaction.faturaChaveOverride,
              orcamentoDeslocamento: transaction.orcamentoDeslocamento,
            },
            resolved.diaFechamento,
            transactionCard,
            {
              periodicidadeMeses: resolved.periodicidadeMeses,
              dataInicio: resolved.dataInicio,
            },
          ) === ciclo
        ) {
          const signed =
            transaction.tipo === "despesa" ? consumido : -consumido;
          gasto = Math.max(0, gasto - signed);
        }
      }

      return {
        budgetId: row.id,
        nome: resolved.nome,
        ciclo,
        inicio: detail.resumo.inicio,
        fim: detail.resumo.fim,
        limite: detail.resumo.limite,
        gasto,
        restante: Math.max(0, detail.resumo.limite - gasto),
        estouro: Math.max(0, gasto - detail.resumo.limite),
        fechamento: detail.resumo.fechamento,
        viaFatura: faturaDaTransacao(
          { tipo: "despesa", data, cartaoId: cartaoId ?? null },
          card,
        )?.vencimento ?? null,
      };
    }
  }

  return null;
}

export async function closeBudgetCycleAction(
  input: BudgetCycleClosureInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const workspaceId = user.workspaceId;
  const parsed = budgetCycleClosureSchema.safeParse(input);
  if (!parsed.success) return fail("Ciclo inválido.");

  const { db } = scopedDb(workspaceId);
  const series = loadBudgetSeries(workspaceId, {
    incluirArquivados: true,
  }).find((row) => row.id === parsed.data.budgetId);
  if (!series) return fail("Orçamento não encontrado.");

  const resolved = resolverCiclo(series, parsed.data.ciclo);
  if (!resolved) return fail("Ciclo não encontrado.");

  const detail = getBudgetCycleDetail(
    workspaceId,
    parsed.data.budgetId,
    parsed.data.ciclo,
  );
  if (!detail) return fail("Ciclo não encontrado.");
  const lastPurchase = detail.transactions.reduce<string | null>(
    (latest, transaction) =>
      !latest || transaction.data > latest ? transaction.data : latest,
    null,
  );
  const dataFechamento =
    lastPurchase && lastPurchase > detail.resumo.inicio
      ? lastPurchase
      : addDaysISO(detail.resumo.inicio, 1);

  const now = new Date();
  db.insert(budgetCycleClosures)
    .values({
      id: crypto.randomUUID(),
      workspaceId,
      budgetId: parsed.data.budgetId,
      ciclo: parsed.data.ciclo,
      dataFechamento,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .run();

  revalidateBudgets(workspaceId);
  return { ok: true };
}

export async function reopenBudgetCycleAction(
  input: BudgetCycleClosureInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const workspaceId = user.workspaceId;
  const parsed = budgetCycleClosureSchema.safeParse(input);
  if (!parsed.success) return fail("Ciclo inválido.");

  const { db, ws } = scopedDb(workspaceId);
  db.delete(budgetCycleClosures)
    .where(
      and(
        ws(budgetCycleClosures.workspaceId),
        eq(budgetCycleClosures.budgetId, parsed.data.budgetId),
        eq(budgetCycleClosures.ciclo, parsed.data.ciclo),
      ),
    )
    .run();

  revalidateBudgets(workspaceId);
  return { ok: true };
}


export type BudgetOption = {
  id: string;
  nome: string;
  cor: string;
  icone: string;
  /** Ciclo que a escolha do deslocamento selecionou. */
  ciclo: string;
  /** Início e fim (inclusive) desse ciclo. */
  cicloInicio: string;
  cicloFim: string;
  restante: number;
  limite: number;
};

export async function listBudgetOptionsAction(input: {
  data: string;
  cartaoId?: string | null;
  /** Deslocamento de ciclo escolhido no formulário (-2..+2). */
  orcamentoDeslocamento?: number | null;
}): Promise<BudgetOption[]> {
  const result = await listBudgetChoicesAction(input);
  return result.options;
}

export type BudgetCycleOption = {
  /** Deslocamento (-1, 0, +1) relativo ao ciclo da data. */
  deslocamento: number;
  /** `YYYY-MM` do ciclo. */
  ciclo: string;
  /** Intervalo inclusivo do ciclo. */
  inicio: string;
  fim: string;
  /** Orçamentos que aceitam o lançamento neste ciclo. */
  disponivel: boolean;
  /** Motivo curto quando indisponível, para o próprio botão. */
  motivo: string | null;
};

export type BudgetChoices = {
  /** Orçamentos disponíveis no ciclo escolhido. */
  options: BudgetOption[];
  /** Quantos orçamentos existem em cada ciclo (-1, 0, +1). */
  disponiveisPorCiclo: Record<string, number>;
  /** Os três ciclos com data real, disponibilidade e motivo. */
  ciclos: BudgetCycleOption[];
};

/**
 * Orçamentos do lançamento e disponibilidade em cada ciclo. Uma só consulta
 * responde as duas coisas para a UI não precisar adivinhar quando um ciclo
 * está vazio.
 */
export async function listBudgetChoicesAction(input: {
  data: string;
  cartaoId?: string | null;
  orcamentoDeslocamento?: number | null;
}): Promise<BudgetChoices> {
  const user = await requireUser();
  const workspaceId = user.workspaceId;
  const parsed = z
    .object({
      data: isoDateSchema,
      cartaoId: idSchema.nullable().optional(),
      orcamentoDeslocamento: z.number().int().min(-2).max(2).optional(),
    })
    .safeParse(input);
  if (!parsed.success) {
    return { options: [], disponiveisPorCiclo: {}, ciclos: [] };
  }

  const deslocamento = clampBudgetOffset(parsed.data.orcamentoDeslocamento);
  const { db, ws } = scopedDb(workspaceId);
  const cardRows = db
    .select({
      id: creditCards.id,
      diaFechamento: creditCards.diaFechamento,
      diaVencimento: creditCards.diaVencimento,
      fechamentoCompra: creditCards.fechamentoCompra,
    })
    .from(creditCards)
    .where(ws(creditCards.workspaceId))
    .all();
  const cardById = new Map(cardRows.map((card) => [card.id, card]));
  const card = parsed.data.cartaoId
    ? (cardById.get(parsed.data.cartaoId) ?? null)
    : null;
  const monthKey = parsed.data.data.slice(0, 7);
  const out: BudgetOption[] = [];

  for (const row of loadBudgetSeries(workspaceId)) {
    if (row.arquivado) continue;
    // Um orçamento por série: o primeiro ciclo (do mais antigo ao mais novo)
    // em que ela existe para este lançamento.
    for (let delta = -14; delta <= 4; delta += 1) {
      const ciclo = addMonths(monthKey, delta);
      const resolved = resolverCiclo(row, ciclo);
      if (!resolved) continue;
      if (
        !transacaoConsomeOrcamento(resolved.origens, parsed.data.cartaoId ?? null)
      ) {
        continue;
      }
      if (
        cicloCompetencia(
          {
            tipo: "despesa",
            data: parsed.data.data,
            cartaoId: parsed.data.cartaoId ?? null,
            // A lista precisa refletir o ciclo escolhido, não só a data base.
            orcamentoDeslocamento: deslocamento,
          },
          resolved.diaFechamento,
          card,
          {
            periodicidadeMeses: resolved.periodicidadeMeses,
            dataInicio: resolved.dataInicio,
          },
        ) !== ciclo
      ) {
        continue;
      }
      const detail = getBudgetCycleDetail(workspaceId, row.id, ciclo);
      if (!detail) continue;
      const intervalo = intervaloDoCiclo(
        ciclo,
        resolved.diaFechamento,
        resolved.periodicidadeMeses,
      );
      out.push({
        id: row.id,
        nome: resolved.nome,
        cor: resolved.cor,
        icone: resolved.icone,
        ciclo,
        cicloInicio: intervalo.inicio,
        cicloFim: intervalo.fim,
        restante: detail.resumo.restante,
        limite: detail.resumo.limite,
      });
      break;
    }
  }

  // Disponibilidade por ciclo: o mesmo orçamento pode existir em vários, e um
  // lançamento pode escolher o ciclo antes de mudar data/origem. Os três
  // ciclos aparecem sempre, com data real e motivo quando vazios.
  const disponiveisPorCiclo: Record<string, number> = {};
  const ciclos: BudgetCycleOption[] = [];
  // Sem orçamento no ciclo ainda precisamos da data real do botão: o dia de
  // fechamento de qualquer série ativa é a melhor referência disponível.
  const serieReferencia = loadBudgetSeries(workspaceId).find(
    (row) => !row.arquivado,
  );
  const fechamentoPadrao =
    serieReferencia?.versions.at(-1)?.diaFechamento ?? 1;
  const periodicidadePadrao =
    serieReferencia?.versions.at(-1)?.periodicidadeMeses ?? 1;

  for (const delta of [-1, 0, 1]) {
    const alvo = addMonths(monthKey, delta);
    let quantidade = 0;
    let intervalo: { inicio: string; fim: string } | null = null;

    for (const row of loadBudgetSeries(workspaceId)) {
      if (row.arquivado) continue;
      for (let passos = -14; passos <= 4; passos += 1) {
        const ciclo = addMonths(monthKey, passos);
        const resolved = resolverCiclo(row, ciclo);
        if (!resolved) continue;
        if (
          !transacaoConsomeOrcamento(
            resolved.origens,
            parsed.data.cartaoId ?? null,
          )
        ) {
          continue;
        }
        if (
          cicloCompetencia(
            {
              tipo: "despesa",
              data: parsed.data.data,
              cartaoId: parsed.data.cartaoId ?? null,
              orcamentoDeslocamento: delta,
            },
            resolved.diaFechamento,
            card,
            {
              periodicidadeMeses: resolved.periodicidadeMeses,
              dataInicio: resolved.dataInicio,
            },
          ) !== ciclo
        ) {
          continue;
        }
        quantidade += 1;
        // O dia de fechamento define o intervalo de todos os orçamentos; se as
        // séries divergirem, vale a primeira que respondeu.
        intervalo ??= intervaloDoCiclo(
          ciclo,
          resolved.diaFechamento,
          resolved.periodicidadeMeses,
        );
        break;
      }
    }

    intervalo ??= intervaloDoCiclo(
      alvo,
      fechamentoPadrao,
      periodicidadePadrao,
    );

    disponiveisPorCiclo[delta] = quantidade;
    ciclos.push({
      deslocamento: delta,
      ciclo: alvo,
      inicio: intervalo.inicio,
      fim: intervalo.fim,
      disponivel: quantidade > 0,
      motivo: quantidade > 0 ? null : "Sem orçamento",
    });
  }

  return {
    options: out.sort((a, b) => a.nome.localeCompare(b.nome)),
    disponiveisPorCiclo,
    ciclos,
  };
}
