"use server";

import { and, eq, gt, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/current-user";
import { addDaysISO, addMonths, isValidMonthKey, todayISO } from "@/lib/dates";
import { scopedDb } from "@/lib/db/scoped";
import {
  accounts,
  budgets,
  categories,
  creditCards,
  recurrences,
  tags,
  transactionTags,
  transactions,
  type RecurrenceTemplate,
} from "@/lib/db/schema";
import { getCategoryById } from "@/lib/db/queries/categories";
import { getSystemCategoryIds } from "@/lib/db/queries/categories";
import { getCardById } from "@/lib/db/queries/cards";
import { getBudgetNoticeForTransactions } from "@/lib/db/queries/budgets";
import { ensureRecurrencesForMonth } from "@/lib/db/queries/transactions";
import { invalidateForecastCache } from "@/lib/db/queries/forecast";
import { idsForCategoryChange } from "@/lib/finance/batch";
import { redistribuirRateio } from "@/lib/finance/budget-split";
import { resolveCategoryId } from "@/lib/finance/categories";
import { buildInstallmentPlan } from "@/lib/finance/installments";
import { addMonthsClamped } from "@/lib/finance/date-math";
import { generateRecurrenceDates } from "@/lib/finance/recurrence";
import {
  selectFixedRecurrenceTransactions,
  selectInstallmentTransactions,
} from "@/lib/finance/scopes";
import { idSchema } from "@/lib/validation/common";
import {
  createRecurrenceFromTransactionsSchema,
  createTransactionSchema,
  transactionUpdateSchema,
  type CreateRecurrenceFromTransactionsInput,
  type TransactionFormValues,
  type UpdateTransactionInput,
} from "@/lib/validation/transactions";
import type { ActionResult } from "./result";

type Db = ReturnType<typeof scopedDb>["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type RecurrenceRow = typeof recurrences.$inferSelect;

/** Encerra a série antes da ocorrência editada, sem tocar no passado. */
function endRecurrenceBefore(
  tx: Tx,
  recurrence: RecurrenceRow,
  anchorDate: string,
  now: Date,
): void {
  const end = addDaysISO(anchorDate, -1);
  const boundedEnd =
    recurrence.dataFim && recurrence.dataFim < end ? recurrence.dataFim : end;
  const values =
    boundedEnd < recurrence.dataInicio
      ? { ativo: false, updatedAt: now }
      : { dataFim: boundedEnd, updatedAt: now };
  tx.update(recurrences)
    .set(values)
    .where(
      and(
        eq(recurrences.id, recurrence.id),
        eq(recurrences.workspaceId, recurrence.workspaceId),
      ),
    )
    .run();
}

/** Próxima data da série depois da ocorrência editada (se houver). */
function nextRecurrenceDateAfter(
  recurrence: RecurrenceRow,
  anchorDate: string,
): string | null {
  if (!recurrence.ativo) return null;
  return (
    generateRecurrenceDates({
      frequencia: recurrence.frequencia,
      dataInicio: recurrence.dataInicio,
      dataFim: recurrence.dataFim,
    }).find((date) => date > anchorDate) ?? null
  );
}

/**
 * Destaca uma ocorrência de uma série fixa: a série original termina antes
 * dela e as próximas ocorrências continuam numa nova recorrência, com as
 * mesmas datas. A ocorrência editada fica avulsa.
 */
function splitRecurrenceAround(
  tx: Tx,
  workspaceId: string,
  recurrence: RecurrenceRow,
  anchorDate: string,
  now: Date,
): void {
  const nextDate = nextRecurrenceDateAfter(recurrence, anchorDate);
  endRecurrenceBefore(tx, recurrence, anchorDate, now);
  if (!nextDate) return;

  const nextRecurrenceId = crypto.randomUUID();
  tx.insert(recurrences)
    .values({
      id: nextRecurrenceId,
      workspaceId,
      frequencia: recurrence.frequencia,
      dataInicio: nextDate,
      dataFim: recurrence.dataFim,
      ativo: true,
      template: recurrence.template,
    })
    .run();
  tx.update(transactions)
    .set({ recorrenciaId: nextRecurrenceId })
    .where(
      and(
        eq(transactions.recorrenciaId, recurrence.id),
        eq(transactions.workspaceId, workspaceId),
        gt(transactions.data, anchorDate),
        isNull(transactions.deletedAt),
      ),
    )
    .run();
}

/** Remove o valor para preservar o valor próprio de cada ocorrência. */
function omitValue<T extends { valor: number }>(values: T): Omit<T, "valor"> {
  const next = { ...values };
  delete (next as Partial<T>).valor;
  return next;
}

/** Diferença em meses entre dois meses ISO (YYYY-MM-DD). */
function monthDeltaBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = from.slice(0, 7).split("-").map(Number);
  const [toYear, toMonth] = to.slice(0, 7).split("-").map(Number);
  if (!fromYear || !fromMonth || !toYear || !toMonth) return 0;
  return (toYear - fromYear) * 12 + (toMonth - fromMonth);
}

/**
 * Reenumera as parcelas ativas de um grupo. Uma parcela sozinha deixa de ser
 * parcelada e volta a ser avulsa.
 */
function normalizeInstallmentGroup(
  tx: Tx,
  workspaceId: string,
  groupId: string,
  now: Date,
): void {
  // Grupos importados usam ids como "parcela:..." e mantêm a numeração
  // original (as parcelas fora do período importado não podem ser renumeradas).
  if (!idSchema.safeParse(groupId).success) return;

  const rows = tx
    .select({ id: transactions.id, parcelaAtual: transactions.parcelaAtual })
    .from(transactions)
    .where(
      and(
        eq(transactions.parcelaGrupoId, groupId),
        eq(transactions.workspaceId, workspaceId),
        isNull(transactions.deletedAt),
      ),
    )
    .all()
    .sort((a, b) => (a.parcelaAtual ?? 0) - (b.parcelaAtual ?? 0));

  if (rows.length === 0) return;

  if (rows.length === 1) {
    const only = rows[0];
    if (!only) return;
    tx.update(transactions)
      .set({
        parcelaGrupoId: null,
        parcelaAtual: null,
        parcelaTotal: null,
        updatedAt: now,
      })
      .where(eq(transactions.id, only.id))
      .run();
    return;
  }

  rows.forEach((row, index) => {
    tx.update(transactions)
      .set({
        parcelaAtual: index + 1,
        parcelaTotal: rows.length,
        updatedAt: now,
      })
      .where(eq(transactions.id, row.id))
      .run();
  });
}

function fail(error: string, code?: string): ActionResult {
  return { ok: false, error, code };
}

function revalidateTransactions() {
  invalidateForecastCache();
  revalidatePath("/");
  revalidatePath("/lancamentos");
  revalidatePath("/contas");
  // Inclui o detalhe de fatura (/cartoes/[id]) e a lista.
  revalidatePath("/cartoes", "layout");
}

function normalizeObservation(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function insertTags(
  tx: Tx,
  workspaceId: string,
  transactionId: string,
  tagIds: string[],
) {
  if (tagIds.length === 0) return;
  tx.insert(transactionTags)
    .values(
      tagIds.map((tagId) => ({ workspaceId, transactionId, tagId })),
    )
    .onConflictDoNothing()
    .run();
}

function replaceTags(
  tx: Tx,
  workspaceId: string,
  transactionId: string,
  tagIds: string[],
) {
  tx.delete(transactionTags)
    .where(
      and(
        eq(transactionTags.transactionId, transactionId),
        eq(transactionTags.workspaceId, workspaceId),
      ),
    )
    .run();
  insertTags(tx, workspaceId, transactionId, tagIds);
}

type AllowedReferences = {
  contaIds?: Set<string>;
  cartaoIds?: Set<string>;
  categoriaId?: string | null;
};

/** Orçamentos citados no rateio precisam existir no mesmo workspace. */
function validateRateioBudgets(
  workspaceId: string,
  rateio: { budgetId: string; valor: number }[] | undefined,
): string | null {
  if (!rateio || rateio.length === 0) return null;
  const { db, ws } = scopedDb(workspaceId);
  const ids = [...new Set(rateio.map((item) => item.budgetId))];
  const found = db
    .select({ id: budgets.id })
    .from(budgets)
    .where(and(ws(budgets.workspaceId), inArray(budgets.id, ids)))
    .all();
  if (found.length !== ids.length) return "Um dos orçamentos do rateio não existe mais.";
  return null;
}

function validateReferences(
  workspaceId: string,
  data: Pick<
    TransactionFormValues,
    | "tipo"
    | "contaId"
    | "cartaoId"
    | "contaDestinoId"
    | "categoriaId"
    | "tagIds"
  >,
  allowed?: AllowedReferences,
): string | null {
  const { db, ws } = scopedDb(workspaceId);

  if (data.tipo === "transferencia") {
    if (!data.contaId) return "Escolha a conta de origem.";

    const account = db
      .select({ id: accounts.id, arquivada: accounts.arquivada })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, data.contaId),
          ws(accounts.workspaceId),
          isNull(accounts.deletedAt),
        ),
      )
      .get();

    if (!account) return "Conta não encontrada.";
    if (account.arquivada && !allowed?.contaIds?.has(account.id)) {
      return "A conta selecionada está arquivada.";
    }

    if (!data.contaDestinoId) return "Escolha a conta de destino.";
    if (data.contaDestinoId === data.contaId) {
      return "A conta de destino deve ser diferente da origem.";
    }

    const destination = db
      .select({ id: accounts.id, arquivada: accounts.arquivada })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, data.contaDestinoId),
          ws(accounts.workspaceId),
          isNull(accounts.deletedAt),
        ),
      )
      .get();

    if (!destination) return "Conta de destino não encontrada.";
    if (destination.arquivada && !allowed?.contaIds?.has(destination.id)) {
      return "A conta de destino está arquivada.";
    }
  } else if (data.cartaoId) {
    const card = db
      .select({ id: creditCards.id, arquivado: creditCards.arquivado })
      .from(creditCards)
      .where(
        and(
          eq(creditCards.id, data.cartaoId),
          ws(creditCards.workspaceId),
          isNull(creditCards.deletedAt),
        ),
      )
      .get();

    if (!card) return "Cartão não encontrado.";
    if (card.arquivado && !allowed?.cartaoIds?.has(card.id)) {
      return "O cartão selecionado está arquivado.";
    }
    if (data.contaId) {
      return "Escolha apenas conta ou cartão.";
    }
  } else if (data.contaId) {
    const account = db
      .select({ id: accounts.id, arquivada: accounts.arquivada })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, data.contaId),
          ws(accounts.workspaceId),
          isNull(accounts.deletedAt),
        ),
      )
      .get();

    if (!account) return "Conta não encontrada.";
    if (account.arquivada && !allowed?.contaIds?.has(account.id)) {
      return "A conta selecionada está arquivada.";
    }
  } else {
    return "Escolha uma conta ou cartão.";
  }

  if (data.tipo !== "transferencia" && data.categoriaId) {
    const category = db
      .select({
        id: categories.id,
        tipo: categories.tipo,
        deletedAt: categories.deletedAt,
      })
      .from(categories)
      .where(
        and(
          eq(categories.id, data.categoriaId),
          ws(categories.workspaceId),
        ),
      )
      .get();

    if (!category) return "Categoria não encontrada.";
    if (category.deletedAt && allowed?.categoriaId !== category.id) {
      return "A categoria selecionada está arquivada.";
    }
    if (category.tipo !== data.tipo) {
      return "A categoria não corresponde ao tipo do lançamento.";
    }
  }

  if (data.tagIds.length > 0) {
    const found = db
      .select({ id: tags.id })
      .from(tags)
      .where(
        and(ws(tags.workspaceId), inArray(tags.id, data.tagIds)),
      )
      .all();

    if (found.length !== new Set(data.tagIds).size) {
      return "Uma das tags selecionadas não existe mais.";
    }
  }

  return null;
}

export async function createTransactionAction(
  input: TransactionFormValues,
): Promise<ActionResult> {
  const user = await requireUser();
  const { db } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = createTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }

  const data = parsed.data;
  const categoriaId = resolveCategoryId(
    { tipo: data.tipo, categoriaId: data.categoriaId },
    getSystemCategoryIds(workspaceId),
  );
  if (data.tipo !== "transferencia" && !categoriaId) {
    return fail(
      "A categoria padrão Outros não foi encontrada. Rode as migrations/seed novamente.",
    );
  }

  const referenceError = validateReferences(workspaceId, {
    ...data,
    categoriaId,
  });
  if (referenceError) return fail(referenceError);

  const rateioError = validateRateioBudgets(workspaceId, data.orcamentoRateio);
  if (rateioError) return fail(rateioError);

  const id = crypto.randomUUID();
  const observacao = normalizeObservation(data.observacao);
  const isCard = Boolean(data.cartaoId) && data.tipo !== "transferencia";
  const cartaoId = isCard ? data.cartaoId : null;
  const contaId = isCard ? null : data.contaId;
  const pago = isCard ? false : data.pago;
  const contaDestinoId =
    data.tipo === "transferencia" ? data.contaDestinoId : null;
  const orcamentoDeslocamento = data.orcamentoDeslocamento ?? 0;
  const card = isCard && cartaoId ? getCardById(workspaceId, cartaoId) : null;
  // Rateio não convive com "ignorar orçamento"; a validação já barra, mas a
  // normalização aqui garante um só estado gravado.
  const orcamentoRateio = data.orcamentoIgnorado
    ? []
    : (data.orcamentoRateio ?? []);
  const cardSnapshot = {
    cartaoFechamento: card?.diaFechamento ?? null,
    cartaoVencimento: card?.diaVencimento ?? null,
    cartaoFechamentoCompra: card?.fechamentoCompra ?? null,
    orcamentoId:
      orcamentoRateio.length > 0
        ? null
        : data.orcamentoIgnorado
          ? null
          : (data.orcamentoId ?? null),
    orcamentoIgnorado: data.orcamentoIgnorado ?? false,
    orcamentoRateio,
  };

  try {
    db.transaction((tx) => {
      if (data.repeticao === "fixa") {
        const recurrenceId = crypto.randomUUID();
        const template: RecurrenceTemplate = {
          tipo: data.tipo,
          descricao: data.descricao,
          valor: data.valor,
          contaId,
          cartaoId,
          contaDestinoId,
          categoriaId,
          observacao,
          tagIds: data.tagIds,
          pago: false,
          orcamentoDeslocamento,
          ...cardSnapshot,
        };

        tx.insert(recurrences)
          .values({
            id: recurrenceId,
            workspaceId,
            frequencia: data.frequencia,
            dataInicio: data.data,
            dataFim: data.dataFim,
            ativo: true,
            template,
          })
          .run();

        tx.insert(transactions)
          .values({
            id,
            workspaceId,
            tipo: data.tipo,
            descricao: data.descricao,
            valor: data.valor,
            data: data.data,
            pago,
            contaId,
            cartaoId,
            contaDestinoId,
            categoriaId,
            observacao,
            recorrenciaId: recurrenceId,
            orcamentoDeslocamento,
            faturaChaveOverride: isCard
              ? data.faturaChaveOverride ?? null
              : null,
            ...cardSnapshot,
          })
          .run();

        insertTags(tx, workspaceId, id, data.tagIds);
      } else if (data.repeticao === "parcelada") {
        const groupId = crypto.randomUUID();
        const plan = buildInstallmentPlan({
          valorCents: data.valor,
          parcelas: data.parcelas,
          dataInicio: data.data,
          baseValor: data.baseValor,
        });

        for (const item of plan) {
          // Cada parcela recebe a mesma proporção do rateio original.
          const rateioDaParcela = redistribuirRateio(
            orcamentoRateio,
            data.valor,
            item.valor,
          );
          const installmentId = crypto.randomUUID();
          tx.insert(transactions)
            .values({
              id: installmentId,
              workspaceId,
              tipo: data.tipo,
              descricao: data.descricao,
              valor: item.valor,
              data: item.data,
              pago: isCard ? false : item.numero === 1 ? pago : false,
              contaId,
              cartaoId,
              contaDestinoId: null,
              categoriaId,
              observacao,
              parcelaGrupoId: groupId,
              parcelaAtual: item.numero,
              parcelaTotal: plan.length,
              orcamentoDeslocamento,
              faturaChaveOverride:
                isCard && data.faturaChaveOverride
                  ? addMonths(data.faturaChaveOverride, item.numero - 1)
                  : null,
              ...cardSnapshot,
              orcamentoRateio: rateioDaParcela,
            })
            .run();

          insertTags(tx, workspaceId, installmentId, data.tagIds);
        }
      } else {
        tx.insert(transactions)
          .values({
            id,
            workspaceId,
            tipo: data.tipo,
            descricao: data.descricao,
            valor: data.valor,
            data: data.data,
            pago,
            contaId,
            cartaoId,
            contaDestinoId,
            categoriaId,
            observacao,
            orcamentoDeslocamento,
            faturaChaveOverride: isCard
              ? data.faturaChaveOverride ?? null
              : null,
            ...cardSnapshot,
          })
          .run();

        insertTags(tx, workspaceId, id, data.tagIds);
      }
    });
  } catch (error) {
    console.error("[verde] erro ao criar lançamento:", error);
    return fail(
      error instanceof Error
        ? error.message
        : "Não foi possível criar o lançamento.",
    );
  }

  if (data.repeticao === "fixa") {
    try {
      ensureRecurrencesForMonth(workspaceId, data.data.slice(0, 7));
    } catch (error) {
      // A primeira ocorrência já foi criada; a geração é idempotente e será
      // tentada novamente ao abrir a tela de lançamentos.
      console.error("[verde] erro ao gerar recorrências:", error);
    }
  }

  revalidateTransactions();
  return {
    ok: true,
    id,
    budgetNotice:
      data.tipo === "despesa"
        ? (getBudgetNoticeForTransactions(workspaceId, [
            {
              categoriaId,
              data: data.data,
              cartaoId: data.cartaoId ?? null,
              orcamentoDeslocamento,
              ...cardSnapshot,
            },
          ]) ?? undefined)
        : undefined,
  };
}

export async function updateTransactionAction(
  input: UpdateTransactionInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = transactionUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.");
  }

  const data = parsed.data;
  const existing = db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.id, data.id),
        ws(transactions.workspaceId),
        isNull(transactions.deletedAt),
      ),
    )
    .get();

  if (!existing) return fail("Lançamento não encontrado.");

  if (existing.faturaChave) {
    return fail(
      "Pagamentos de fatura não podem ser editados. Desfaça o pagamento e registre novamente.",
    );
  }

  const isFixed = Boolean(existing.recorrenciaId);
  const isInstallment =
    Boolean(existing.parcelaGrupoId) && (existing.parcelaTotal ?? 0) > 1;
  const isGrouped = isFixed || isInstallment;
  const budgetChanged =
    (data.orcamentoIgnorado !== undefined &&
      data.orcamentoIgnorado !== existing.orcamentoIgnorado) ||
    (data.orcamentoId !== undefined &&
      (data.orcamentoId ?? null) !== existing.orcamentoId) ||
    (data.orcamentoRateio !== undefined &&
      JSON.stringify(data.orcamentoRateio) !==
        JSON.stringify(existing.orcamentoRateio ?? []));
  const dateChanged = data.data !== existing.data;
  const invoiceChanged =
    data.faturaChaveOverride !== undefined &&
    (data.faturaChaveOverride ?? null) !==
      (existing.faturaChaveOverride ?? null);

  if (data.scope === "all") {
    return fail(
      "Alterações não podem incluir ocorrências passadas. Use a exclusão para remover o histórico.",
    );
  }

  if (isGrouped && data.tipo !== existing.tipo) {
    return fail(
      "Não é possível alterar o tipo de um lançamento recorrente ou parcelado.",
    );
  }

  const isConversion =
    (isFixed && data.repeticao === "parcelada") ||
    (isInstallment && data.repeticao === "fixa");
  if (isConversion && data.scope !== "future") {
    return fail("A conversão vale desta ocorrência em diante.");
  }

  const categoriaId = resolveCategoryId(
    { tipo: data.tipo, categoriaId: data.categoriaId },
    getSystemCategoryIds(workspaceId),
  );
  if (data.tipo !== "transferencia" && !categoriaId) {
    return fail(
      "A categoria padrão Outros não foi encontrada. Rode as migrations/seed novamente.",
    );
  }

  const referenceError = validateReferences(
    workspaceId,
    { ...data, categoriaId },
    {
      contaIds: new Set(
        [existing.contaId, existing.contaDestinoId].filter(
          (value): value is string => Boolean(value),
        ),
      ),
      cartaoIds: new Set(
        [existing.cartaoId].filter((value): value is string => Boolean(value)),
      ),
      categoriaId: existing.categoriaId,
    },
  );
  if (referenceError) return fail(referenceError);
  const rateioError = validateRateioBudgets(
    workspaceId,
    data.orcamentoRateio,
  );
  if (rateioError) return fail(rateioError);

  const observacao = normalizeObservation(data.observacao);
  const isCard = Boolean(data.cartaoId) && data.tipo !== "transferencia";
  const cartaoId = isCard ? data.cartaoId : null;
  const contaId = isCard ? null : data.contaId;
  const pago = isCard ? false : data.pago;
  const contaDestinoId =
    data.tipo === "transferencia" ? data.contaDestinoId : null;
  const orcamentoDeslocamento = data.orcamentoDeslocamento ?? 0;
  const card = isCard && cartaoId ? getCardById(workspaceId, cartaoId) : null;
  const orcamentoIgnorado =
    data.orcamentoIgnorado !== undefined
      ? data.orcamentoIgnorado
      : existing.orcamentoIgnorado;
  // Rateio vazio continua vazio: "sem rateio" é um estado explícito que volta
  // a consumir pelo orçamento manual/categoria.
  const orcamentoRateio = orcamentoIgnorado
    ? []
    : data.orcamentoRateio !== undefined
      ? data.orcamentoRateio
      : (existing.orcamentoRateio ?? []);
  const cardSnapshot = {
    cartaoFechamento: card?.diaFechamento ?? null,
    cartaoVencimento: card?.diaVencimento ?? null,
    cartaoFechamentoCompra: card?.fechamentoCompra ?? null,
    orcamentoId: orcamentoIgnorado
      ? null
      : orcamentoRateio.length > 0
        ? null
        : data.orcamentoId !== undefined
          ? data.orcamentoId
          : existing.orcamentoId,
    orcamentoIgnorado,
    orcamentoRateio,
  };
  const overrideValue = isCard
    ? data.faturaChaveOverride !== undefined
      ? data.faturaChaveOverride
      : existing.faturaChaveOverride
    : null;

  const updateValues = {
    tipo: data.tipo,
    descricao: data.descricao,
    valor: data.valor,
    contaId,
    cartaoId,
    contaDestinoId,
    categoriaId,
    observacao,
    orcamentoDeslocamento,
    ...cardSnapshot,
    updatedAt: new Date(),
  };
  // Em lançamentos agrupados a data é bloqueada; não a regravamos para não
  // colidir com a unique (recorrencia_id, data) nas outras ocorrências.
  const updateValuesWithDate = {
    ...updateValues,
    data: data.data,
    pago,
    faturaChaveOverride: overrideValue,
  };
  // Valor não alterado no formulário não deve sobrescrever o valor que cada
  // ocorrência já tem (ex.: série que passou de 100 para 200 em março). A não
  // ser que o usuário peça para aplicar o valor às próximas.
  const keepValues =
    isFixed &&
    data.repeticao === "fixa" &&
    data.scope === "future" &&
    data.valor === existing.valor &&
    data.aplicarValor !== true;
  // Ao editar vários lançamentos, preservamos o status de pagamento de cada
  // ocorrência (o usuário pode marcar pago individualmente ou em lote depois).
  const groupedUpdateValues =
    data.scope === "single"
      ? { ...updateValues, pago: isCard ? false : data.pago }
      : keepValues
        ? omitValue(updateValues)
        : updateValues;

  let convertedToFixed = false;
  let recreatedFixed = false;
  try {
    db.transaction((tx) => {
      if (!isGrouped) {
        // Conversão de um lançamento avulso em recorrência fixa. A ocorrência
        // editada vira a primeira da série; as próximas são geradas a partir
        // dela, sem tocar no histórico anterior.
        if (data.repeticao === "fixa") {
          const recurrenceId = crypto.randomUUID();
          const template: RecurrenceTemplate = {
            tipo: data.tipo,
            descricao: data.descricao,
            valor: data.valor,
            contaId,
            cartaoId,
            contaDestinoId,
            categoriaId,
            observacao,
            tagIds: data.tagIds,
            pago: false,
            orcamentoDeslocamento,
            ...cardSnapshot,
          };

          tx.insert(recurrences)
            .values({
              id: recurrenceId,
              workspaceId,
              frequencia: data.frequencia,
              dataInicio: data.data,
              dataFim: data.dataFim,
              ativo: true,
              template,
            })
            .run();

          tx.update(transactions)
            .set({ ...updateValuesWithDate, recorrenciaId: recurrenceId })
            .where(
              and(
                eq(transactions.id, data.id),
                eq(transactions.workspaceId, workspaceId),
              ),
            )
            .run();
          replaceTags(tx, workspaceId, data.id, data.tagIds);
          return;
        }

        // Conversão em parcelamento: a ocorrência editada vira a parcela 1/N
        // e as demais são criadas a partir da data editada.
        if (data.repeticao === "parcelada") {
          const groupId = crypto.randomUUID();
          const plan = buildInstallmentPlan({
            valorCents: data.valor,
            parcelas: data.parcelas,
            dataInicio: data.data,
            baseValor: data.baseValor,
          });
          const [first, ...rest] = plan;
          if (!first) return;

          tx.update(transactions)
            .set({
              ...updateValues,
              valor: first.valor,
              data: first.data,
              pago: isCard ? false : data.pago,
              recorrenciaId: null,
              parcelaGrupoId: groupId,
              parcelaAtual: first.numero,
              parcelaTotal: plan.length,
              faturaChaveOverride: overrideValue,
            })
            .where(
              and(
                eq(transactions.id, data.id),
                eq(transactions.workspaceId, workspaceId),
              ),
            )
            .run();
          replaceTags(tx, workspaceId, data.id, data.tagIds);

          for (const item of rest) {
            const installmentId = crypto.randomUUID();
            tx.insert(transactions)
              .values({
                id: installmentId,
                workspaceId,
                tipo: data.tipo,
                descricao: data.descricao,
                valor: item.valor,
                data: item.data,
                pago: false,
                contaId,
                cartaoId,
                contaDestinoId: null,
                categoriaId,
                observacao,
                parcelaGrupoId: groupId,
                parcelaAtual: item.numero,
                parcelaTotal: plan.length,
                orcamentoDeslocamento,
                faturaChaveOverride: overrideValue
                  ? addMonths(overrideValue, item.numero - 1)
                  : null,
                ...cardSnapshot,
              })
              .run();
            insertTags(tx, workspaceId, installmentId, data.tagIds);
          }
          return;
        }

        tx.update(transactions)
          .set(updateValuesWithDate)
          .where(
            and(
              eq(transactions.id, data.id),
              eq(transactions.workspaceId, workspaceId),
            ),
          )
          .run();
        replaceTags(tx, workspaceId, data.id, data.tagIds);
        return;
      }

      if (isGrouped && data.repeticao === "nenhuma") {
        const now = new Date();

        if (isFixed) {
          const recurrenceId = existing.recorrenciaId as string;
          const recurrence = tx
            .select()
            .from(recurrences)
            .where(
              and(
                eq(recurrences.id, recurrenceId),
                eq(recurrences.workspaceId, workspaceId),
              ),
            )
            .get();

          if (data.scope === "all") {
            const rows = tx
              .select({ id: transactions.id })
              .from(transactions)
              .where(
                and(
                  eq(transactions.recorrenciaId, recurrenceId),
                  eq(transactions.workspaceId, workspaceId),
                  isNull(transactions.deletedAt),
                ),
              )
              .all();
            if (rows.length > 0) {
              tx.update(transactions)
                .set({ ...groupedUpdateValues, recorrenciaId: null })
                .where(inArray(transactions.id, rows.map((row) => row.id)))
                .run();
              for (const row of rows) {
                replaceTags(tx, workspaceId, row.id, data.tagIds);
              }
            }
            if (recurrence) {
              tx.update(recurrences)
                .set({ ativo: false, updatedAt: now })
                .where(eq(recurrences.id, recurrenceId))
                .run();
            }
            return;
          }

          if (data.scope === "future") {
            if (recurrence) {
              endRecurrenceBefore(tx, recurrence, existing.data, now);
            }
            const rows = tx
              .select({ id: transactions.id })
              .from(transactions)
              .where(
                and(
                  eq(transactions.recorrenciaId, recurrenceId),
                  eq(transactions.workspaceId, workspaceId),
                  gte(transactions.data, existing.data),
                  isNull(transactions.deletedAt),
                ),
              )
              .all();
            if (rows.length > 0) {
              tx.update(transactions)
                .set({ ...groupedUpdateValues, recorrenciaId: null })
                .where(inArray(transactions.id, rows.map((row) => row.id)))
                .run();
              for (const row of rows) {
                replaceTags(tx, workspaceId, row.id, data.tagIds);
              }
            }
            return;
          }

          // "Manter só esta ocorrência": remove as próximas e destaca esta.
          if (data.detach === "only") {
            if (recurrence) {
              endRecurrenceBefore(tx, recurrence, existing.data, now);
              tx.update(transactions)
                .set({ deletedAt: now, updatedAt: now })
                .where(
                  and(
                    eq(transactions.recorrenciaId, recurrenceId),
                    eq(transactions.workspaceId, workspaceId),
                    gt(transactions.data, existing.data),
                    isNull(transactions.deletedAt),
                  ),
                )
                .run();
            }
            tx.update(transactions)
              .set({ ...updateValuesWithDate, recorrenciaId: null })
              .where(eq(transactions.id, data.id))
              .run();
            replaceTags(tx, workspaceId, data.id, data.tagIds);
            return;
          }

          // Só esta ocorrência: divide a série em antes/depois para que a
          // geração idempotente não recrie a data destacada.
          if (recurrence) {
            splitRecurrenceAround(
              tx,
              workspaceId,
              recurrence,
              existing.data,
              now,
            );
          }
          tx.update(transactions)
            .set({ ...updateValuesWithDate, recorrenciaId: null })
            .where(eq(transactions.id, data.id))
            .run();
          replaceTags(tx, workspaceId, data.id, data.tagIds);
          return;
        }

        if (isInstallment) {
          const groupId = existing.parcelaGrupoId as string;
          const rows = tx
            .select({
              id: transactions.id,
              parcelaAtual: transactions.parcelaAtual,
            })
            .from(transactions)
            .where(
              and(
                eq(transactions.parcelaGrupoId, groupId),
                eq(transactions.workspaceId, workspaceId),
                isNull(transactions.deletedAt),
              ),
            )
            .all();

          if (data.scope === "all") {
            if (rows.length > 0) {
              tx.update(transactions)
                .set({
                  ...groupedUpdateValues,
                  parcelaGrupoId: null,
                  parcelaAtual: null,
                  parcelaTotal: null,
                })
                .where(inArray(transactions.id, rows.map((row) => row.id)))
                .run();
              for (const row of rows) {
                replaceTags(tx, workspaceId, row.id, data.tagIds);
              }
            }
            return;
          }

          if (data.scope === "future") {
            const selected = selectInstallmentTransactions(
              rows.map((row) => ({
                id: row.id,
                data: existing.data,
                parcelaAtual: row.parcelaAtual,
              })),
              { id: data.id, parcelaAtual: existing.parcelaAtual ?? 1 },
              "future",
            );
            if (selected.length > 0) {
              tx.update(transactions)
                .set({
                  ...groupedUpdateValues,
                  parcelaGrupoId: null,
                  parcelaAtual: null,
                  parcelaTotal: null,
                })
                .where(inArray(transactions.id, selected.map((row) => row.id)))
                .run();
              for (const row of selected) {
                replaceTags(tx, workspaceId, row.id, data.tagIds);
              }
            }
            normalizeInstallmentGroup(tx, workspaceId, groupId, now);
            return;
          }

          const anchorNumber = existing.parcelaAtual ?? 1;
          const sorted = [...rows].sort(
            (a, b) => (a.parcelaAtual ?? 0) - (b.parcelaAtual ?? 0),
          );
          const next = sorted.filter(
            (row) => (row.parcelaAtual ?? 0) > anchorNumber,
          );

          if (data.detach === "only") {
            if (next.length > 0) {
              tx.update(transactions)
                .set({ deletedAt: now, updatedAt: now })
                .where(inArray(transactions.id, next.map((row) => row.id)))
                .run();
            }
          } else if (next.length > 0) {
            const nextGroupId = crypto.randomUUID();
            tx.update(transactions)
              .set({ parcelaGrupoId: nextGroupId, updatedAt: now })
              .where(inArray(transactions.id, next.map((row) => row.id)))
              .run();
            normalizeInstallmentGroup(tx, workspaceId, nextGroupId, now);
          }

          tx.update(transactions)
            .set({
              ...updateValuesWithDate,
              parcelaGrupoId: null,
              parcelaAtual: null,
              parcelaTotal: null,
            })
            .where(eq(transactions.id, data.id))
            .run();
          replaceTags(tx, workspaceId, data.id, data.tagIds);
          normalizeInstallmentGroup(tx, workspaceId, groupId, now);
          return;
        }
      }

      if (isFixed && data.repeticao === "parcelada") {
        const now = new Date();
        const recurrenceId = existing.recorrenciaId as string;
        const recurrence = tx
          .select()
          .from(recurrences)
          .where(
            and(
              eq(recurrences.id, recurrenceId),
              eq(recurrences.workspaceId, workspaceId),
            ),
          )
          .get();
        if (recurrence) {
          endRecurrenceBefore(tx, recurrence, existing.data, now);
        }

        // As ocorrências futuras antigas dão lugar às parcelas novas.
        tx.update(transactions)
          .set({ deletedAt: now, updatedAt: now })
          .where(
            and(
              eq(transactions.recorrenciaId, recurrenceId),
              eq(transactions.workspaceId, workspaceId),
              gt(transactions.data, existing.data),
              isNull(transactions.deletedAt),
            ),
          )
          .run();

        const plan = buildInstallmentPlan({
          valorCents: data.valor,
          parcelas: data.parcelas,
          dataInicio: data.data,
          baseValor: data.baseValor,
        });
        const [first, ...rest] = plan;
        if (!first) return;
        const groupId = crypto.randomUUID();

        tx.update(transactions)
          .set({
            ...updateValues,
            valor: first.valor,
            data: first.data,
            pago: isCard ? false : data.pago,
            recorrenciaId: null,
            parcelaGrupoId: groupId,
            parcelaAtual: first.numero,
            parcelaTotal: plan.length,
            faturaChaveOverride: overrideValue,
            orcamentoRateio: redistribuirRateio(
              orcamentoRateio,
              data.valor,
              first.valor,
            ),
          })
          .where(eq(transactions.id, data.id))
          .run();
        replaceTags(tx, workspaceId, data.id, data.tagIds);

        for (const item of rest) {
          const installmentId = crypto.randomUUID();
          tx.insert(transactions)
            .values({
              id: installmentId,
              workspaceId,
              tipo: data.tipo,
              descricao: data.descricao,
              valor: item.valor,
              data: item.data,
              pago: false,
              contaId,
              cartaoId,
              contaDestinoId: null,
              categoriaId,
              observacao,
              parcelaGrupoId: groupId,
              parcelaAtual: item.numero,
              parcelaTotal: plan.length,
              orcamentoDeslocamento,
              faturaChaveOverride: overrideValue
                ? addMonths(overrideValue, item.numero - 1)
                : null,
              ...cardSnapshot,
              orcamentoRateio: redistribuirRateio(
                orcamentoRateio,
                data.valor,
                item.valor,
              ),
            })
            .run();
          insertTags(tx, workspaceId, installmentId, data.tagIds);
        }
        return;
      }

      if (isInstallment && data.repeticao === "fixa") {
        const now = new Date();
        const groupId = existing.parcelaGrupoId as string;

        // As parcelas seguintes viram a série fixa a partir desta.
        tx.update(transactions)
          .set({ deletedAt: now, updatedAt: now })
          .where(
            and(
              eq(transactions.parcelaGrupoId, groupId),
              eq(transactions.workspaceId, workspaceId),
              gt(transactions.parcelaAtual, existing.parcelaAtual ?? 1),
              isNull(transactions.deletedAt),
            ),
          )
          .run();

        const recurrenceId = crypto.randomUUID();
        const template: RecurrenceTemplate = {
          tipo: data.tipo,
          descricao: data.descricao,
          valor: data.valor,
          contaId,
          cartaoId,
          contaDestinoId,
          categoriaId,
          observacao,
          tagIds: data.tagIds,
          pago: false,
          orcamentoDeslocamento,
          ...cardSnapshot,
        };
        tx.insert(recurrences)
          .values({
            id: recurrenceId,
            workspaceId,
            frequencia: data.frequencia,
            dataInicio: data.data,
            dataFim: data.dataFim,
            ativo: true,
            template,
          })
          .run();

        tx.update(transactions)
          .set({
            ...updateValues,
            data: data.data,
            pago: isCard ? false : data.pago,
            recorrenciaId: recurrenceId,
            parcelaGrupoId: null,
            parcelaAtual: null,
            parcelaTotal: null,
            faturaChaveOverride: overrideValue,
          })
          .where(eq(transactions.id, data.id))
          .run();
        replaceTags(tx, workspaceId, data.id, data.tagIds);
        convertedToFixed = true;
        return;
      }

      if (isFixed) {
        const recurrenceId = existing.recorrenciaId as string;

        if (dateChanged) {
          const now = new Date();
          const recurrence = tx
            .select()
            .from(recurrences)
            .where(
              and(
                eq(recurrences.id, recurrenceId),
                eq(recurrences.workspaceId, workspaceId),
              ),
            )
            .get();

          if (recurrence) {
            if (data.scope === "single") {
              // Só esta ocorrência: ela vira avulsa com a data nova; as
              // anteriores ficam na série e as próximas mantêm as datas.
              splitRecurrenceAround(
                tx,
                workspaceId,
                recurrence,
                existing.data,
                now,
              );
              tx.update(transactions)
                .set({ ...updateValuesWithDate, recorrenciaId: null })
                .where(eq(transactions.id, data.id))
                .run();
              replaceTags(tx, workspaceId, data.id, data.tagIds);
              return;
            }

            const delta = monthDeltaBetween(existing.data, data.data);
            const selected = tx
              .select({
                id: transactions.id,
                data: transactions.data,
                faturaChaveOverride: transactions.faturaChaveOverride,
              })
              .from(transactions)
              .where(
                and(
                  eq(transactions.recorrenciaId, recurrenceId),
                  eq(transactions.workspaceId, workspaceId),
                  gte(transactions.data, existing.data),
                  isNull(transactions.deletedAt),
                ),
              )
              .all()
              .sort((a, b) => a.data.localeCompare(b.data));

            const shiftedEnd = recurrence.dataFim
              ? addMonthsClamped(recurrence.dataFim, delta)
              : null;
            const newDates = generateRecurrenceDates({
              frequencia: recurrence.frequencia,
              dataInicio: data.data,
              dataFim: shiftedEnd,
              maxOccurrences: Math.max(selected.length + 1, 2),
            });
            const newRecurrenceId = crypto.randomUUID();

            endRecurrenceBefore(tx, recurrence, existing.data, now);

            const template: RecurrenceTemplate = {
              ...recurrence.template,
              tipo: data.tipo,
              descricao: data.descricao,
              valor: keepValues ? recurrence.template.valor : data.valor,
              contaId,
              cartaoId,
              contaDestinoId,
              categoriaId,
              observacao,
              tagIds: data.tagIds,
              pago: false,
              orcamentoDeslocamento,
              ...cardSnapshot,
            };
            tx.insert(recurrences)
              .values({
                id: newRecurrenceId,
                workspaceId,
                frequencia: recurrence.frequencia,
                dataInicio: data.data,
                dataFim: shiftedEnd,
                ativo: true,
                template,
              })
              .run();

            selected.forEach((row, index) => {
              const nextDate =
                newDates[index] ?? addMonthsClamped(row.data, delta);
              const currentOverride = row.faturaChaveOverride;
              const nextOverride =
                currentOverride && isValidMonthKey(currentOverride)
                  ? addMonths(
                      currentOverride,
                      monthDeltaBetween(row.data, nextDate),
                    )
                  : currentOverride;
              tx.update(transactions)
                .set({
                  ...groupedUpdateValues,
                  data: nextDate,
                  faturaChaveOverride: nextOverride,
                  recorrenciaId: newRecurrenceId,
                  updatedAt: now,
                })
                .where(eq(transactions.id, row.id))
                .run();
              replaceTags(tx, workspaceId, row.id, data.tagIds);
            });

            recreatedFixed = true;
          }
          return;
        }

        let ids: string[] = [data.id];

        if (data.scope !== "single") {
          const rows = tx
            .select({ id: transactions.id, data: transactions.data })
            .from(transactions)
            .where(
              and(
                eq(transactions.recorrenciaId, recurrenceId),
                eq(transactions.workspaceId, workspaceId),
                isNull(transactions.deletedAt),
              ),
            )
            .all();

          ids = selectFixedRecurrenceTransactions(
            rows.map((row) => ({ ...row, parcelaAtual: null })),
            { id: data.id, data: existing.data },
            data.scope,
          ).map((row) => row.id);
        }

        if (ids.length > 0) {
          tx.update(transactions)
            .set(groupedUpdateValues)
            .where(
              and(
                inArray(transactions.id, ids),
                eq(transactions.workspaceId, workspaceId),
              ),
            )
            .run();

          for (const transactionId of ids) {
            replaceTags(tx, workspaceId, transactionId, data.tagIds);
          }
        }

        if (data.scope !== "single") {
          const recurrence = tx
            .select()
            .from(recurrences)
            .where(
              and(
                eq(recurrences.id, recurrenceId),
                eq(recurrences.workspaceId, workspaceId),
              ),
            )
            .get();

          if (recurrence) {
            const template: RecurrenceTemplate = {
              ...recurrence.template,
              tipo: data.tipo,
              descricao: data.descricao,
              valor: keepValues ? recurrence.template.valor : data.valor,
              contaId,
              cartaoId,
              contaDestinoId,
              categoriaId,
              observacao,
              tagIds: data.tagIds,
              pago: false,
              orcamentoDeslocamento,
              ...cardSnapshot,
            };

            tx.update(recurrences)
              .set({ template, updatedAt: new Date() })
              .where(
                and(
                  eq(recurrences.id, recurrenceId),
                  eq(recurrences.workspaceId, workspaceId),
                ),
              )
              .run();
          }
        }
      }

      if (isInstallment) {
        const groupId = existing.parcelaGrupoId as string;
        let ids: string[] = [data.id];
        const datesById = new Map<string, string>([[data.id, existing.data]]);
        const overridesById = new Map<string, string | null>([
          [data.id, existing.faturaChaveOverride],
        ]);
        // Valor de cada parcela: o rateio é distribuído por parcela, não
        // copiado inteiro (as parcelas têm valores diferentes).
        const valoresById = new Map<string, number>([
          [data.id, data.valor],
        ]);

        if (data.scope !== "single" || budgetChanged) {
          const rows = tx
            .select({
              id: transactions.id,
              parcelaAtual: transactions.parcelaAtual,
              data: transactions.data,
              valor: transactions.valor,
              faturaChaveOverride: transactions.faturaChaveOverride,
            })
            .from(transactions)
            .where(
              and(
                eq(transactions.parcelaGrupoId, groupId),
                eq(transactions.workspaceId, workspaceId),
                isNull(transactions.deletedAt),
              ),
            )
            .all();

          for (const row of rows) {
            datesById.set(row.id, row.data);
            overridesById.set(row.id, row.faturaChaveOverride);
            valoresById.set(
              row.id,
              row.id === data.id ? data.valor : row.valor,
            );
          }

          ids = selectInstallmentTransactions(
            rows.map((row) => ({
              id: row.id,
              data: row.data,
              parcelaAtual: row.parcelaAtual,
            })),
            {
              id: data.id,
              parcelaAtual: existing.parcelaAtual ?? 1,
            },
            data.scope,
          ).map((row) => row.id);
        }

        if (ids.length > 0) {
          tx.update(transactions)
            .set(groupedUpdateValues)
            .where(
              and(
                inArray(transactions.id, ids),
                eq(transactions.workspaceId, workspaceId),
              ),
            )
            .run();

          if (orcamentoRateio.length > 0) {
            for (const transactionId of ids) {
              tx.update(transactions)
                .set({
                  orcamentoRateio: redistribuirRateio(
                    orcamentoRateio,
                    data.valor,
                    valoresById.get(transactionId) ?? existing.valor,
                  ),
                })
                .where(
                  and(
                    eq(transactions.id, transactionId),
                    eq(transactions.workspaceId, workspaceId),
                  ),
                )
                .run();
            }
          }

          if (data.data !== existing.data) {
            const delta = monthDeltaBetween(existing.data, data.data);
            const now = new Date();
            for (const transactionId of ids) {
              const nextDate =
                transactionId === data.id
                  ? data.data
                  : delta === 0
                    ? datesById.get(transactionId) ?? existing.data
                    : addMonthsClamped(
                        datesById.get(transactionId) ?? existing.data,
                        delta,
                      );
              const currentOverride =
                overridesById.get(transactionId) ?? null;
              const nextOverride =
                currentOverride &&
                isValidMonthKey(currentOverride) &&
                delta !== 0
                  ? addMonths(currentOverride, delta)
                  : currentOverride;
              tx.update(transactions)
                .set({
                  data: nextDate,
                  faturaChaveOverride: nextOverride,
                  updatedAt: now,
                })
                .where(
                  and(
                    eq(transactions.id, transactionId),
                    eq(transactions.workspaceId, workspaceId),
                  ),
                )
                .run();
            }
          }

          if (invoiceChanged) {
            const rows = tx
              .select({
                id: transactions.id,
                parcelaAtual: transactions.parcelaAtual,
              })
              .from(transactions)
              .where(inArray(transactions.id, ids))
              .all()
              .sort((a, b) => (a.parcelaAtual ?? 0) - (b.parcelaAtual ?? 0));
            const anchorNumber = existing.parcelaAtual ?? 1;
            for (const row of rows) {
              const offset = Math.max(
                (row.parcelaAtual ?? anchorNumber) - anchorNumber,
                0,
              );
              const override =
                row.id === data.id
                  ? data.faturaChaveOverride ?? null
                  : data.faturaChaveOverride
                    ? addMonths(data.faturaChaveOverride, offset)
                    : null;
              tx.update(transactions)
                .set({
                  faturaChaveOverride: override,
                  updatedAt: new Date(),
                })
                .where(eq(transactions.id, row.id))
                .run();
            }
          }

          for (const transactionId of ids) {
            replaceTags(tx, workspaceId, transactionId, data.tagIds);
          }
        }
      }
    });
  } catch (error) {
    console.error("[verde] erro ao atualizar lançamento:", error);
    return fail(
      error instanceof Error
        ? error.message
        : "Não foi possível salvar o lançamento.",
    );
  }

  if ((!isGrouped && data.repeticao === "fixa") || convertedToFixed || recreatedFixed) {
    try {
      ensureRecurrencesForMonth(workspaceId, data.data.slice(0, 7));
    } catch (error) {
      // A primeira ocorrência já foi convertida; a geração é idempotente e será
      // tentada novamente ao abrir a tela de lançamentos.
      console.error("[verde] erro ao gerar recorrências:", error);
    }
  }

  revalidateTransactions();
  return {
    ok: true,
    id: data.id,
    budgetNotice:
      data.tipo === "despesa"
        ? (getBudgetNoticeForTransactions(workspaceId, [
            {
              categoriaId,
              data: data.data,
              cartaoId: data.cartaoId ?? null,
              orcamentoDeslocamento,
              ...cardSnapshot,
            },
          ]) ?? undefined)
        : undefined,
  };
}

export async function deleteTransactionAction(input: {
  id: string;
  scope?: "single" | "future" | "all";
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = z
    .object({
      id: idSchema,
      scope: z.enum(["single", "future", "all"]).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail("Lançamento inválido.");

  const { id, scope = "single" } = parsed.data;
  const existing = db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.id, id),
        ws(transactions.workspaceId),
        isNull(transactions.deletedAt),
      ),
    )
    .get();

  if (!existing) return fail("Lançamento não encontrado.");

  const now = new Date();

  db.transaction((tx) => {
    if (existing.recorrenciaId) {
      const recurrenceId = existing.recorrenciaId;

      if (scope === "single") {
        tx.update(transactions)
          .set({ deletedAt: now })
          .where(
            and(
              eq(transactions.id, id),
              eq(transactions.workspaceId, workspaceId),
            ),
          )
          .run();
        return;
      }

      if (scope === "future") {
        tx.update(transactions)
          .set({ deletedAt: now })
          .where(
            and(
              eq(transactions.recorrenciaId, recurrenceId),
              eq(transactions.workspaceId, workspaceId),
              gte(transactions.data, existing.data),
              isNull(transactions.deletedAt),
            ),
          )
          .run();

        tx.update(recurrences)
          .set({
            ativo: false,
            dataFim: addDaysISO(existing.data, -1),
            updatedAt: now,
          })
          .where(
            and(
              eq(recurrences.id, recurrenceId),
              eq(recurrences.workspaceId, workspaceId),
            ),
          )
          .run();
        return;
      }

      tx.update(transactions)
        .set({ deletedAt: now })
        .where(
          and(
            eq(transactions.recorrenciaId, recurrenceId),
            eq(transactions.workspaceId, workspaceId),
            isNull(transactions.deletedAt),
          ),
        )
        .run();

      tx.update(recurrences)
        .set({ ativo: false, updatedAt: now })
        .where(
          and(
            eq(recurrences.id, recurrenceId),
            eq(recurrences.workspaceId, workspaceId),
          ),
        )
        .run();
      return;
    }

    if (existing.parcelaGrupoId) {
      const groupId = existing.parcelaGrupoId;

      if (scope === "single") {
        tx.update(transactions)
          .set({ deletedAt: now })
          .where(
            and(
              eq(transactions.id, id),
              eq(transactions.workspaceId, workspaceId),
            ),
          )
          .run();
        normalizeInstallmentGroup(tx, workspaceId, groupId, now);
        return;
      }

      const condition =
        scope === "future"
          ? and(
              eq(transactions.parcelaGrupoId, groupId),
              eq(transactions.workspaceId, workspaceId),
              gte(transactions.parcelaAtual, existing.parcelaAtual ?? 1),
              isNull(transactions.deletedAt),
            )
          : and(
              eq(transactions.parcelaGrupoId, groupId),
              eq(transactions.workspaceId, workspaceId),
              isNull(transactions.deletedAt),
            );

      tx.update(transactions).set({ deletedAt: now }).where(condition).run();
      normalizeInstallmentGroup(tx, workspaceId, groupId, now);
      return;
    }

    tx.update(transactions)
      .set({ deletedAt: now })
      .where(
        and(
          eq(transactions.id, id),
          eq(transactions.workspaceId, workspaceId),
        ),
      )
      .run();
  });

  revalidateTransactions();
  return { ok: true };
}

/** Reenumera parcelamentos cujo total ficou antigo após exclusões avulsas. */
export async function normalizeOrphanInstallmentsAction(): Promise<
  { ok: true; fixed: number } | { ok: false; error: string }
> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const rows = db
    .select({
      groupId: transactions.parcelaGrupoId,
      parcelaAtual: transactions.parcelaAtual,
      parcelaTotal: transactions.parcelaTotal,
    })
    .from(transactions)
    .where(
      and(
        ws(transactions.workspaceId),
        isNull(transactions.deletedAt),
        isNotNull(transactions.parcelaGrupoId),
      ),
    )
    .all();

  const groups = new Map<
    string,
    { parcelaAtual: number | null; parcelaTotal: number | null }[]
  >();
  for (const row of rows) {
    const groupId = row.groupId;
    if (!groupId || !idSchema.safeParse(groupId).success) continue;
    const items = groups.get(groupId) ?? [];
    items.push({
      parcelaAtual: row.parcelaAtual,
      parcelaTotal: row.parcelaTotal,
    });
    groups.set(groupId, items);
  }

  let fixed = 0;
  try {
    db.transaction((tx) => {
      for (const [groupId, items] of groups) {
        const sorted = [...items].sort(
          (a, b) => (a.parcelaAtual ?? 0) - (b.parcelaAtual ?? 0),
        );
        // Um grupo com uma única linha não é parcelamento: volta a avulsa.
        const needs =
          sorted.length === 1
            ? true
            : sorted.some(
                (row, index) =>
                  row.parcelaAtual !== index + 1 ||
                  row.parcelaTotal !== sorted.length,
              );
        if (!needs) continue;
        normalizeInstallmentGroup(tx, workspaceId, groupId, new Date());
        fixed += 1;
      }
    });
  } catch (error) {
    console.error("[verde] erro ao corrigir parcelamentos:", error);
    return {
      ok: false,
      error: "Não foi possível corrigir os parcelamentos.",
    };
  }

  revalidateTransactions();
  return { ok: true, fixed };
}

export async function duplicateTransactionAction(
  id: string,
): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return fail("Lançamento inválido.");

  const existing = db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.id, parsedId.data),
        ws(transactions.workspaceId),
        isNull(transactions.deletedAt),
      ),
    )
    .get();

  if (!existing) return fail("Lançamento não encontrado.");

  if (existing.faturaChave) {
    return fail("Pagamentos de fatura não podem ser duplicados.");
  }

  const tagRows = db
    .select({ tagId: transactionTags.tagId })
    .from(transactionTags)
    .where(
      and(
        eq(transactionTags.transactionId, parsedId.data),
        ws(transactionTags.workspaceId),
      ),
    )
    .all();

  const duplicatedCategoryId =
    existing.tipo === "transferencia"
      ? null
      : existing.categoriaId ??
        resolveCategoryId(
          { tipo: existing.tipo, categoriaId: null },
          getSystemCategoryIds(workspaceId),
        );

  const newId = crypto.randomUUID();

  db.transaction((tx) => {
    tx.insert(transactions)
      .values({
        id: newId,
        workspaceId,
        tipo: existing.tipo,
        descricao: existing.descricao,
        valor: existing.valor,
        data: existing.data,
        pago: false,
        contaId: existing.contaId,
        cartaoId: existing.cartaoId,
        contaDestinoId: existing.contaDestinoId,
        categoriaId: duplicatedCategoryId,
        observacao: existing.observacao,
        recorrenciaId: null,
        parcelaGrupoId: null,
        parcelaAtual: null,
        parcelaTotal: null,
        orcamentoDeslocamento: existing.orcamentoDeslocamento,
        orcamentoId: existing.orcamentoId,
        orcamentoIgnorado: existing.orcamentoIgnorado,
        orcamentoRateio: existing.orcamentoRateio ?? [],
        cartaoFechamento: existing.cartaoFechamento,
        cartaoVencimento: existing.cartaoVencimento,
        cartaoFechamentoCompra: existing.cartaoFechamentoCompra,
      })
      .run();

    insertTags(
      tx,
      workspaceId,
      newId,
      tagRows.map((row) => row.tagId),
    );
  });

  revalidateTransactions();
  return {
    ok: true,
    id: newId,
    budgetNotice:
      existing.tipo === "despesa"
        ? (getBudgetNoticeForTransactions(workspaceId, [
            {
              categoriaId: duplicatedCategoryId,
              data: existing.data,
              cartaoId: existing.cartaoId ?? null,
              orcamentoDeslocamento: existing.orcamentoDeslocamento,
              orcamentoId: existing.orcamentoId,
              orcamentoIgnorado: existing.orcamentoIgnorado,
              orcamentoRateio: existing.orcamentoRateio ?? [],
              cartaoFechamento: existing.cartaoFechamento,
              cartaoVencimento: existing.cartaoVencimento,
              cartaoFechamentoCompra: existing.cartaoFechamentoCompra,
            },
          ]) ?? undefined)
        : undefined,
  };
}

export async function setTransactionPaidAction(input: {
  id: string;
  pago: boolean;
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);

  const parsed = z
    .object({ id: idSchema, pago: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return fail("Lançamento inválido.");

  const existing = db
    .select({
      id: transactions.id,
      cartaoId: transactions.cartaoId,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.id, parsed.data.id),
        ws(transactions.workspaceId),
        isNull(transactions.deletedAt),
      ),
    )
    .get();

  if (!existing) return fail("Lançamento não encontrado.");
  if (existing.cartaoId) {
    return fail(
      "O status de compras no cartão é derivado da fatura e não pode ser alterado manualmente.",
    );
  }

  const result = db
    .update(transactions)
    .set({ pago: parsed.data.pago, updatedAt: new Date() })
    .where(
      and(
        eq(transactions.id, parsed.data.id),
        ws(transactions.workspaceId),
        isNull(transactions.deletedAt),
      ),
    )
    .run();

  if (result.changes === 0) return fail("Lançamento não encontrado.");

  revalidateTransactions();
  return { ok: true, id: parsed.data.id };
}

const batchIdsSchema = z.array(idSchema).min(1).max(500);

export async function bulkSetPaidAction(input: {
  ids: string[];
  pago: boolean;
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);

  const parsed = z
    .object({ ids: batchIdsSchema, pago: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return fail("Seleção inválida.");

  const result = db
    .update(transactions)
    .set({ pago: parsed.data.pago, updatedAt: new Date() })
    .where(
      and(
        ws(transactions.workspaceId),
        inArray(transactions.id, parsed.data.ids),
        isNull(transactions.deletedAt),
        isNull(transactions.cartaoId),
      ),
    )
    .run();

  revalidateTransactions();
  return { ok: true, count: result.changes };
}

export async function bulkChangeCategoryAction(input: {
  ids: string[];
  categoriaId: string;
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = z
    .object({ ids: batchIdsSchema, categoriaId: idSchema })
    .safeParse(input);
  if (!parsed.success) return fail("Seleção inválida.");

  const category = getCategoryById(workspaceId, parsed.data.categoriaId);
  if (!category) return fail("Categoria não encontrada.");

  const rows = db
    .select({
      id: transactions.id,
      tipo: transactions.tipo,
      pago: transactions.pago,
      categoriaId: transactions.categoriaId,
      cartaoId: transactions.cartaoId,
      data: transactions.data,
      orcamentoDeslocamento: transactions.orcamentoDeslocamento,
      cartaoFechamento: transactions.cartaoFechamento,
      cartaoVencimento: transactions.cartaoVencimento,
      cartaoFechamentoCompra: transactions.cartaoFechamentoCompra,
    })
    .from(transactions)
    .where(
      and(
        ws(transactions.workspaceId),
        inArray(transactions.id, parsed.data.ids),
        isNull(transactions.deletedAt),
      ),
    )
    .all();

  const { applicable, ignored } = idsForCategoryChange(rows, category.tipo);

  if (applicable.length === 0) {
    return {
      ok: false,
      ignored: ignored.length,
      error:
        "Nenhum lançamento compatível com o tipo da categoria. Transferências e o tipo oposto são ignorados.",
    };
  }

  db.transaction((tx) => {
    tx.update(transactions)
      .set({ categoriaId: category.id, updatedAt: new Date() })
      .where(
        and(
          inArray(transactions.id, applicable),
          eq(transactions.workspaceId, workspaceId),
        ),
      )
      .run();
  });

  revalidateTransactions();
  revalidatePath("/configuracoes/categorias");
  return {
    ok: true,
    count: applicable.length,
    ignored: ignored.length,
    budgetNotice:
      category.tipo === "despesa"
        ? (getBudgetNoticeForTransactions(
            workspaceId,
            rows
              .filter((row) => applicable.includes(row.id))
              .map((row) => ({
                categoriaId: category.id,
                data: row.data,
                cartaoId: row.cartaoId,
                orcamentoDeslocamento: row.orcamentoDeslocamento,
                cartaoFechamento: row.cartaoFechamento,
                cartaoVencimento: row.cartaoVencimento,
                cartaoFechamentoCompra: row.cartaoFechamentoCompra,
              })),
          ) ?? undefined)
        : undefined,
  };
}

export async function bulkSetBudgetOffsetAction(input: {
  ids: string[];
  deslocamento: number;
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = z
    .object({
      ids: batchIdsSchema,
      deslocamento: z.number().int().min(-2).max(2),
    })
    .safeParse(input);
  if (!parsed.success) return fail("Seleção inválida.");

  const rows = db
    .select({
      id: transactions.id,
      tipo: transactions.tipo,
      categoriaId: transactions.categoriaId,
      cartaoId: transactions.cartaoId,
      data: transactions.data,
      cartaoFechamento: transactions.cartaoFechamento,
      cartaoVencimento: transactions.cartaoVencimento,
      cartaoFechamentoCompra: transactions.cartaoFechamentoCompra,
    })
    .from(transactions)
    .where(
      and(
        ws(transactions.workspaceId),
        inArray(transactions.id, parsed.data.ids),
        isNull(transactions.deletedAt),
      ),
    )
    .all();

  if (rows.length === 0) return fail("Nenhum lançamento encontrado.");

  db.transaction((tx) => {
    tx.update(transactions)
      .set({
        orcamentoDeslocamento: parsed.data.deslocamento,
        updatedAt: new Date(),
      })
      .where(
        and(
          inArray(
            transactions.id,
            rows.map((row) => row.id),
          ),
          eq(transactions.workspaceId, workspaceId),
        ),
      )
      .run();
  });

  revalidateTransactions();
  return {
    ok: true,
    count: rows.length,
    budgetNotice:
      (getBudgetNoticeForTransactions(
        workspaceId,
        rows
          .filter((row) => row.tipo === "despesa")
          .map((row) => ({
            categoriaId: row.categoriaId,
            data: row.data,
            cartaoId: row.cartaoId,
            orcamentoDeslocamento: parsed.data.deslocamento,
            cartaoFechamento: row.cartaoFechamento,
            cartaoVencimento: row.cartaoVencimento,
            cartaoFechamentoCompra: row.cartaoFechamentoCompra,
          })),
      ) ?? undefined),
  };
}

export async function bulkAddTagAction(input: {
  ids: string[];
  tagId: string;
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = z
    .object({ ids: batchIdsSchema, tagId: idSchema })
    .safeParse(input);
  if (!parsed.success) return fail("Seleção inválida.");

  const tag = db
    .select({ id: tags.id })
    .from(tags)
    .where(
      and(
        eq(tags.id, parsed.data.tagId),
        ws(tags.workspaceId),
      ),
    )
    .get();
  if (!tag) return fail("Tag não encontrada.");

  const existing = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        ws(transactions.workspaceId),
        inArray(transactions.id, parsed.data.ids),
        isNull(transactions.deletedAt),
      ),
    )
    .all();

  if (existing.length === 0) return fail("Nenhum lançamento encontrado.");

  db.transaction((tx) => {
    tx.insert(transactionTags)
      .values(
        existing.map((row) => ({
          workspaceId,
          transactionId: row.id,
          tagId: tag.id,
        })),
      )
      .onConflictDoNothing()
      .run();
  });

  revalidateTransactions();
  revalidatePath("/configuracoes/categorias");
  return { ok: true, count: existing.length };
}

export async function bulkDeleteTransactionsAction(input: {
  ids: string[];
}): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);

  const parsed = z.object({ ids: batchIdsSchema }).safeParse(input);
  if (!parsed.success) return fail("Seleção inválida.");

  const result = db
    .update(transactions)
    .set({ deletedAt: new Date() })
    .where(
      and(
        ws(transactions.workspaceId),
        inArray(transactions.id, parsed.data.ids),
        isNull(transactions.deletedAt),
      ),
    )
    .run();

  revalidateTransactions();
  revalidatePath("/configuracoes/categorias");
  return { ok: true, count: result.changes };
}

/**
 * Transforma lançamentos existentes em uma recorrência única. A ocorrência
 * mais recente vira o modelo das próximas; as demais são vinculadas à série.
 */
export async function createRecurrenceFromTransactionsAction(
  input: CreateRecurrenceFromTransactionsInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const { db, ws } = scopedDb(user.workspaceId);
  const workspaceId = user.workspaceId;

  const parsed = createRecurrenceFromTransactionsSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Seleção inválida.");
  }

  const rows = db
    .select()
    .from(transactions)
    .where(
      and(
        ws(transactions.workspaceId),
        inArray(transactions.id, parsed.data.ids),
        isNull(transactions.deletedAt),
      ),
    )
    .all();

  if (rows.length !== parsed.data.ids.length) {
    return fail("Alguns lançamentos selecionados não foram encontrados.");
  }

  if (rows.some((row) => row.faturaChave)) {
    return fail(
      "Pagamentos de fatura não podem virar recorrência. Desfaça o pagamento primeiro.",
    );
  }
  if (rows.some((row) => row.parcelaGrupoId)) {
    return fail(
      "Lançamentos parcelados não podem virar recorrência. Edite a compra parcelada em vez disso.",
    );
  }
  if (rows.some((row) => row.recorrenciaId)) {
    return fail(
      "Um dos lançamentos já pertence a uma recorrência. Edite a série existente.",
    );
  }
  const latest = [...rows].sort((a, b) => a.data.localeCompare(b.data)).at(-1);
  if (!latest) return fail("Selecione ao menos um lançamento.");

  const sameSeries = rows.every(
    (row) =>
      row.tipo === latest.tipo &&
      row.valor === latest.valor &&
      row.contaId === latest.contaId &&
      row.cartaoId === latest.cartaoId &&
      row.contaDestinoId === latest.contaDestinoId &&
      row.categoriaId === latest.categoriaId,
  );
  if (!sameSeries) {
    return fail(
      "Os lançamentos precisam ter o mesmo tipo, valor, conta/cartão, conta de destino e categoria.",
    );
  }

  // A unique (workspace, recorrência, data) impede duas ocorrências no mesmo dia.
  if (new Set(rows.map((row) => row.data)).size !== rows.length) {
    return fail("Selecione no máximo um lançamento por data.");
  }

  if (parsed.data.dataFim && parsed.data.dataFim < latest.data) {
    return fail("A data final precisa ser depois da primeira ocorrência.");
  }

  const latestTags = db
    .select({ tagId: transactionTags.tagId })
    .from(transactionTags)
    .where(
      and(
        eq(transactionTags.workspaceId, workspaceId),
        eq(transactionTags.transactionId, latest.id),
      ),
    )
    .all()
    .map((row) => row.tagId);

  const card = latest.cartaoId
    ? getCardById(workspaceId, latest.cartaoId)
    : null;
  const cardSnapshot = latest.cartaoId
    ? {
        cartaoFechamento:
          latest.cartaoFechamento ?? card?.diaFechamento ?? null,
        cartaoVencimento:
          latest.cartaoVencimento ?? card?.diaVencimento ?? null,
        cartaoFechamentoCompra:
          latest.cartaoFechamentoCompra ?? card?.fechamentoCompra ?? null,
      }
    : {
        cartaoFechamento: null,
        cartaoVencimento: null,
        cartaoFechamentoCompra: null,
      };

  const recurrenceId = crypto.randomUUID();
  const template: RecurrenceTemplate = {
    tipo: latest.tipo,
    descricao: latest.descricao,
    valor: latest.valor,
    contaId: latest.cartaoId ? null : latest.contaId,
    cartaoId: latest.cartaoId,
    contaDestinoId:
      latest.tipo === "transferencia" ? latest.contaDestinoId : null,
    categoriaId: latest.categoriaId,
    observacao: latest.observacao,
    tagIds: latestTags,
    pago: false,
    orcamentoDeslocamento: latest.orcamentoDeslocamento ?? 0,
    ...cardSnapshot,
  };

  try {
    db.transaction((tx) => {
      tx.insert(recurrences)
        .values({
          id: recurrenceId,
          workspaceId,
          frequencia: parsed.data.frequencia,
          dataInicio: latest.data,
          dataFim: parsed.data.dataFim ?? null,
          ativo: true,
          template,
        })
        .run();

      tx.update(transactions)
        .set({ recorrenciaId: recurrenceId, updatedAt: new Date() })
        .where(
          and(
            eq(transactions.workspaceId, workspaceId),
            inArray(transactions.id, parsed.data.ids),
          ),
        )
        .run();
    });
  } catch (error) {
    console.error("[verde] erro ao criar recorrência em lote:", error);
    return fail(
      error instanceof Error
        ? error.message
        : "Não foi possível criar a recorrência.",
    );
  }

  try {
    ensureRecurrencesForMonth(workspaceId, todayISO().slice(0, 7));
  } catch (error) {
    // As ocorrências existentes já foram vinculadas; a geração é idempotente
    // e será tentada novamente ao abrir a tela de lançamentos.
    console.error("[verde] erro ao gerar recorrência em lote:", error);
  }

  revalidateTransactions();
  return { ok: true, id: recurrenceId, count: rows.length };
}
