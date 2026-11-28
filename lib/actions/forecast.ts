"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/current-user";
import { listAllAccounts } from "@/lib/db/queries/accounts";
import { getCardById } from "@/lib/db/queries/cards";
import { listAllCategories } from "@/lib/db/queries/categories";
import {
  getForecastData,
  invalidateForecastCache,
  recomendarDataDaCompra,
  saveForecastPreferences,
  simulateForecast,
  simulateScenario,
  type ForecastDraftInput,
  type ForecastScenarioInput,
  type ForecastScenarioResult,
} from "@/lib/db/queries/forecast";
import type { RecomendacaoDeCompra } from "@/lib/finance/purchase-date";
import {
  causasDoPeriodo,
  encontrarRecuperacao,
  gruposDoSimulador,
} from "@/lib/finance/forecast";
import {
  idSchema,
  isoDateSchema,
  monthKeySchema,
} from "@/lib/validation/common";

export type ForecastActionResult = { ok: true } | { ok: false; error: string };

const prefsSchema = z.object({
  horizonte: z.union([z.literal(6), z.literal(12), z.literal(24)]),
  margem: z
    .number()
    .int("Margem inválida")
    .min(0, "A margem não pode ser negativa"),
  contas: z.array(idSchema).min(1, "Escolha pelo menos uma conta"),
  incluirEstimativas: z.boolean(),
});

export async function saveForecastPreferencesAction(input: {
  horizonte: number;
  margem: number;
  contas: string[];
  incluirEstimativas: boolean;
}): Promise<ForecastActionResult> {
  const user = await requireUser();
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Preferências inválidas.",
    };
  }

  // Contas de investimento fazem parte do escopo total da previsão.
  const allowed = new Set(
    listAllAccounts(user.workspaceId).map((account) => account.id),
  );
  if (parsed.data.contas.some((id) => !allowed.has(id))) {
    return { ok: false, error: "Conta inválida para este workspace." };
  }

  saveForecastPreferences(user.workspaceId, user.id, parsed.data);
  revalidatePath("/previsao");
  revalidatePath("/");
  revalidatePath("/lancamentos");
  return { ok: true };
}

const draftSchema = z.object({
  tipo: z.enum(["despesa", "receita", "transferencia"]),
  descricao: z.string().trim().min(1).max(200),
  valor: z.number().int().positive(),
  data: isoDateSchema,
  parcelas: z.number().int().min(1).max(60),
  baseValor: z.enum(["total", "parcela"]),
  contaId: idSchema.nullable(),
  contaDestinoId: idSchema.nullable().optional(),
  cartaoId: idSchema.nullable(),
  categoriaId: idSchema.nullable(),
  orcamentoDeslocamento: z.number().int().min(-2).max(2).optional(),
});

export type ForecastHint = {
  temAlerta: boolean;
  periodo: {
    inicio: string;
    fim: string;
    menorSaldo: number;
    menorData: string;
    semRecuperacao: boolean;
    eventoInicial: {
      descricao: string;
      parcelaAtual: number | null;
      parcelaTotal: number | null;
    } | null;
    recuperacao: {
      data: string;
      descricao: string;
      kind: string;
    } | null;
    causas: { label: string; valor: number }[];
  } | null;
  maxParcela: {
    valorParcela: number;
    parcelas: number;
    valorTotal: number;
  } | null;
};

export async function simulateForecastAction(
  input: ForecastDraftInput,
): Promise<{ ok: true; hint: ForecastHint } | { ok: false; error: string }> {
  const user = await requireUser();
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Rascunho inválido.",
    };
  }

  const accounts = new Set(
    listAllAccounts(user.workspaceId).map((account) => account.id),
  );
  for (const accountId of [parsed.data.contaId, parsed.data.contaDestinoId]) {
    if (accountId && !accounts.has(accountId)) {
      return { ok: false, error: "Conta inválida para este workspace." };
    }
  }
  if (
    parsed.data.cartaoId &&
    !getCardById(user.workspaceId, parsed.data.cartaoId)
  ) {
    return { ok: false, error: "Cartão inválido para este workspace." };
  }
  if (
    parsed.data.categoriaId &&
    !listAllCategories(user.workspaceId).some(
      (category) => category.id === parsed.data.categoriaId,
    )
  ) {
    return { ok: false, error: "Categoria inválida para este workspace." };
  }

  const { data, simulation, maxParcela } = simulateForecast(
    user.workspaceId,
    user.id,
    parsed.data,
  );
  const relevante =
    simulation.novosPeriodos.length > 0 ||
    simulation.aumentouProfundidade ||
    simulation.mudouRecuperacao;
  if (!relevante) {
    return {
      ok: true,
      hint: { temAlerta: false, periodo: null, maxParcela: null },
    };
  }

  const period =
    simulation.novosPeriodos[0] ??
    simulation.periodosDepois.reduce<typeof simulation.periodosDepois[number] | null>(
      (worst, current) =>
        !worst || current.menorSaldo < worst.menorSaldo ? current : worst,
      null,
    );
  if (!period) {
    return {
      ok: true,
      hint: { temAlerta: false, periodo: null, maxParcela: null },
    };
  }

  const recuperacao = encontrarRecuperacao(
    simulation.depois,
    period,
    data.prefs.margem,
  );
  const causas = causasDoPeriodo(simulation.depois, period);
  const eventoInicial =
    period.eventos.find((event) => event.data === period.inicio) ??
    period.eventos[0] ??
    null;

  return {
    ok: true,
    hint: {
      temAlerta: true,
      periodo: {
        inicio: period.inicio,
        fim: period.fim,
        menorSaldo: period.menorSaldo,
        menorData: period.menorData,
        semRecuperacao: period.semRecuperacao && !recuperacao,
        eventoInicial: eventoInicial
          ? {
              descricao: eventoInicial.descricao,
              parcelaAtual: eventoInicial.parcelaAtual ?? null,
              parcelaTotal: eventoInicial.parcelaTotal ?? null,
            }
          : null,
        recuperacao: recuperacao
          ? {
              data: recuperacao.data,
              descricao: recuperacao.evento.descricao,
              kind: recuperacao.evento.kind,
            }
          : null,
        causas: causas.map((cause) => ({
          label: cause.label,
          valor: cause.valor,
        })),
      },
      maxParcela,
    },
  };
}

const scenarioSchema = z.object({
  compra: z
    .object({
      valor: z
        .number()
        .int("Use centavos inteiros")
        .positive("Informe o valor da compra")
        .max(999_999_999_99, "Valor muito alto"),
      parcelas: z
        .number()
        .int("Número de parcelas inválido")
        .min(1, "Informe o número de parcelas")
        .max(60, "Máximo de 60 parcelas"),
      data: isoDateSchema,
      contaId: idSchema.nullable(),
      cartaoId: idSchema.nullable(),
      categoriaId: idSchema.nullable(),
    })
    .refine((compra) => Boolean(compra.contaId) !== Boolean(compra.cartaoId), {
      message: "Escolha a conta ou o cartão da compra.",
      path: ["contaId"],
    })
    .nullable(),
  salario: z
    .object({
      grupoId: z.string().min(1, "Receita inválida").max(120),
      modo: z.enum(["valor", "percentual"]),
      valor: z
        .number()
        .int("Use um valor inteiro")
        .positive("Informe o aumento")
        .max(999_999_999_99, "Valor muito alto"),
      inicio: monthKeySchema,
    })
    .nullable(),
  reajuste: z
    .object({
      percentual: z
        .number()
        .int("Use um percentual inteiro")
        .min(1, "Informe o percentual")
        .max(1000, "O percentual máximo é 1000%"),
      despesaIds: z.array(z.string().min(1).max(200)).max(200),
      budgetIds: z.array(idSchema).max(200),
      /** Primeiro mês do reajuste (YYYY-MM). Ausente = desde o começo. */
      inicio: monthKeySchema.optional(),
    })
    .nullable(),
});

export type ForecastScenarioActionResult =
  | { ok: true; result: ForecastScenarioResult }
  | { ok: false; error: string };

const recomendacaoSchema = z.object({
  valor: z.number().int().positive().max(999_999_999_99),
  parcelas: z.number().int().min(1).max(60),
  contaId: idSchema.nullable(),
  cartaoId: idSchema.nullable(),
  categoriaId: idSchema.nullable(),
  diaDoMes: z.number().int().min(1).max(31),
});

export async function recomendarDataDaCompraAction(input: {
  valor: number;
  parcelas: number;
  contaId: string | null;
  cartaoId: string | null;
  categoriaId: string | null;
  diaDoMes: number;
}): Promise<
  { ok: true; recomendacao: RecomendacaoDeCompra } | { ok: false; error: string }
> {
  const user = await requireUser();
  const parsed = recomendacaoSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Compra inválida.",
    };
  }
  const dados = parsed.data;
  if (Boolean(dados.contaId) === Boolean(dados.cartaoId)) {
    return { ok: false, error: "Escolha a conta ou o cartão da compra." };
  }
  const contas = new Set(
    listAllAccounts(user.workspaceId).map((account) => account.id),
  );
  if (dados.contaId && !contas.has(dados.contaId)) {
    return { ok: false, error: "Conta inválida para este workspace." };
  }
  if (dados.cartaoId && !getCardById(user.workspaceId, dados.cartaoId)) {
    return { ok: false, error: "Cartão inválido para este workspace." };
  }
  if (
    dados.categoriaId &&
    !listAllCategories(user.workspaceId).some(
      (category) => category.id === dados.categoriaId,
    )
  ) {
    return { ok: false, error: "Categoria inválida para este workspace." };
  }

  return {
    ok: true,
    recomendacao: recomendarDataDaCompra(
      user.workspaceId,
      user.id,
      dados,
    ),
  };
}

export async function simulateScenarioAction(
  input: ForecastScenarioInput,
): Promise<ForecastScenarioActionResult> {
  const user = await requireUser();
  const parsed = scenarioSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Simulação inválida.",
    };
  }

  const cenario = parsed.data;
  if (!cenario.compra && !cenario.salario && !cenario.reajuste) {
    return { ok: false, error: "Escolha ao menos uma simulação." };
  }

  const data = getForecastData(user.workspaceId, user.id);
  const eventos = data.projection.entrada.eventos;
  const escopo = new Set(data.contas.map((conta) => conta.id));
  const grupos = gruposDoSimulador(eventos, escopo);

  if (cenario.compra) {
    const accounts = new Set(
      listAllAccounts(user.workspaceId).map((account) => account.id),
    );
    if (cenario.compra.contaId) {
      if (!accounts.has(cenario.compra.contaId)) {
        return { ok: false, error: "Conta inválida para este workspace." };
      }
      if (!data.prefs.contas.includes(cenario.compra.contaId)) {
        return {
          ok: false,
          error: "A conta escolhida não está no escopo da previsão.",
        };
      }
    }
    if (cenario.compra.cartaoId) {
      const card = getCardById(user.workspaceId, cenario.compra.cartaoId);
      if (!card) {
        return { ok: false, error: "Cartão inválido para este workspace." };
      }
      if (
        card.contaPagamentoId &&
        !data.prefs.contas.includes(card.contaPagamentoId)
      ) {
        return {
          ok: false,
          error: "O cartão paga em uma conta fora do escopo da previsão.",
        };
      }
    }
    if (
      cenario.compra.categoriaId &&
      !listAllCategories(user.workspaceId).some(
        (category) =>
          category.id === cenario.compra?.categoriaId &&
          category.tipo === "despesa" &&
          !category.deletedAt,
      )
    ) {
      return { ok: false, error: "Categoria inválida para este workspace." };
    }
  }

  if (cenario.salario) {
    if (cenario.salario.modo === "percentual" && cenario.salario.valor > 1000) {
      return { ok: false, error: "O percentual máximo é 1000%." };
    }
    if (!grupos.receitas.has(cenario.salario.grupoId)) {
      return { ok: false, error: "Receita inválida para a simulação." };
    }
  }

  if (cenario.reajuste) {
    if (
      cenario.reajuste.despesaIds.length === 0 &&
      cenario.reajuste.budgetIds.length === 0
    ) {
      return {
        ok: false,
        error: "Escolha ao menos uma despesa ou orçamento para reajustar.",
      };
    }
    if (
      cenario.reajuste.despesaIds.some((id) => !grupos.despesas.has(id)) ||
      cenario.reajuste.budgetIds.some((id) => !grupos.orcamentos.has(id))
    ) {
      return {
        ok: false,
        error: "Despesa ou orçamento inválido para a simulação.",
      };
    }
  }

  const result = simulateScenario(user.workspaceId, user.id, cenario);
  return { ok: true, result };
}
