import { z } from "zod";
import {
  RECURRENCE_FREQUENCIES,
  TRANSACTION_TYPES,
} from "@/lib/db/schema";
import {
  MAX_RATEIO_ITEMS,
  validarRateio,
} from "@/lib/finance/budget-split";
import { idSchema, isoDateSchema, monthKeySchema } from "./common";

const transactionFields = z.object({
  tipo: z.enum(TRANSACTION_TYPES),
  descricao: z
    .string()
    .trim()
    .min(1, "Informe uma descrição")
    .max(200, "Máximo de 200 caracteres"),
  valor: z
    .number()
    .int("Valor inválido")
    .min(0, "O valor não pode ser negativo"),
  data: isoDateSchema,
  pago: z.boolean(),
  contaId: idSchema.nullable(),
  cartaoId: idSchema.nullable(),
  contaDestinoId: idSchema.nullable(),
  categoriaId: idSchema.nullable(),
  tagIds: z
    .array(idSchema)
    .max(20, "Máximo de 20 tags")
    .refine((ids) => new Set(ids).size === ids.length, "Tags duplicadas"),
  observacao: z.string().trim().max(1000, "Máximo de 1000 caracteres").nullable(),
  /** Deslocamento manual do ciclo de orçamento (-2..+2). */
  orcamentoDeslocamento: z
    .number()
    .int("Deslocamento inválido")
    .min(-2, "O deslocamento vai de -2 a +2 ciclos")
    .max(2, "O deslocamento vai de -2 a +2 ciclos")
    .optional(),
  repeticao: z.enum(["nenhuma", "fixa", "parcelada"]),
  frequencia: z.enum(RECURRENCE_FREQUENCIES),
  dataFim: isoDateSchema.nullable(),
  parcelas: z
    .number()
    .int()
    .min(2, "O número de parcelas deve estar entre 2 e 60")
    .max(60, "O número de parcelas deve estar entre 2 e 60"),
  baseValor: z.enum(["total", "parcela"]),
  /** Fatura escolhida manualmente para compras no cartão (YYYY-MM). */
  faturaChaveOverride: monthKeySchema.nullable().optional(),
  /** Orçamento escolhido manualmente (sobrepõe a categoria). */
  orcamentoId: idSchema.nullable().optional(),
  /** Compra não consome nenhum orçamento. */
  orcamentoIgnorado: z.boolean().optional(),
  /**
   * Rateio do valor entre orçamentos. Vazio mantém o comportamento por
   * categoria/orçamento manual; o que sobrar fica fora de orçamento.
   */
  orcamentoRateio: z
    .array(
      z.object({
        budgetId: idSchema,
        valor: z.number().int().positive("Cada parte precisa ter valor"),
      }),
    )
    .max(MAX_RATEIO_ITEMS, `Máximo de ${MAX_RATEIO_ITEMS} orçamentos`)
    .optional(),
});

export type TransactionFormValues = z.infer<typeof transactionFields>;

type RefinableTransaction = Pick<
  TransactionFormValues,
  | "tipo"
  | "contaId"
  | "cartaoId"
  | "contaDestinoId"
  | "categoriaId"
  | "repeticao"
  | "data"
  | "dataFim"
  | "valor"
  | "parcelas"
  | "baseValor"
  | "orcamentoRateio"
  | "orcamentoIgnorado"
>;

function refineTransaction(
  value: RefinableTransaction,
  ctx: z.RefinementCtx,
): void {
  if (value.tipo === "transferencia") {
    if (value.orcamentoRateio && value.orcamentoRateio.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["orcamentoRateio"],
        message: "Transferências não consomem orçamento",
      });
    }
    if (!value.contaId) {
      ctx.addIssue({
        code: "custom",
        path: ["contaId"],
        message: "Escolha a conta de origem",
      });
    }
    if (value.cartaoId) {
      ctx.addIssue({
        code: "custom",
        path: ["cartaoId"],
        message: "Transferências não usam cartão",
      });
    }
    if (!value.contaDestinoId) {
      ctx.addIssue({
        code: "custom",
        path: ["contaDestinoId"],
        message: "Escolha a conta de destino",
      });
    } else if (value.contaDestinoId === value.contaId) {
      ctx.addIssue({
        code: "custom",
        path: ["contaDestinoId"],
        message: "A conta de destino deve ser diferente da origem",
      });
    }

    if (value.repeticao === "parcelada") {
      ctx.addIssue({
        code: "custom",
        path: ["repeticao"],
        message: "Transferências não podem ser parceladas",
      });
    }
  } else if (!value.contaId && !value.cartaoId) {
    ctx.addIssue({
      code: "custom",
      path: ["contaId"],
      message: "Escolha uma conta ou cartão",
    });
  } else if (value.contaId && value.cartaoId) {
    ctx.addIssue({
      code: "custom",
      path: ["cartaoId"],
      message: "Escolha apenas conta ou cartão",
    });
  } else if (value.cartaoId && value.contaDestinoId) {
    ctx.addIssue({
      code: "custom",
      path: ["contaDestinoId"],
      message: "Compra no cartão não tem conta de destino",
    });
  }

  if (value.repeticao === "fixa" && value.dataFim) {
    if (value.dataFim < value.data) {
      ctx.addIssue({
        code: "custom",
        path: ["dataFim"],
        message: "A data final deve ser depois da data inicial",
      });
    }
  }

  if (
    value.repeticao === "parcelada" &&
    value.baseValor === "total" &&
    value.valor < value.parcelas
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["parcelas"],
      message:
        "O valor total precisa ser de pelo menos 1 centavo por parcela",
    });
  }

  if (value.orcamentoRateio && value.orcamentoRateio.length > 0) {
    if (value.orcamentoIgnorado) {
      ctx.addIssue({
        code: "custom",
        path: ["orcamentoRateio"],
        message: "Remova o rateio ou deixe de ignorar o orçamento",
      });
    }
    const erro = validarRateio(value.orcamentoRateio, value.valor);
    if (erro) {
      ctx.addIssue({
        code: "custom",
        path: ["orcamentoRateio"],
        message: erro,
      });
    }
  }
}

export const createTransactionSchema = transactionFields.superRefine(
  refineTransaction,
);

export const transactionUpdateSchema = transactionFields
  .extend({
    id: idSchema,
    scope: z.enum(["single", "future", "all"]),
    /** Como destacar um lançamento agrupado. */
    detach: z.enum(["split", "only"]).optional(),
    /**
     * Em série fixa, propaga o valor do lançamento editado para as próximas
     * ocorrências. Sem isso, cada ocorrência mantém o próprio valor.
     */
    aplicarValor: z.boolean().optional(),
  })
  .superRefine(refineTransaction);

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.infer<typeof transactionUpdateSchema>;

/** Converte lançamentos existentes em uma única série de recorrência. */
export const createRecurrenceFromTransactionsSchema = z.object({
  ids: z
    .array(idSchema)
    .min(1, "Selecione ao menos um lançamento")
    .max(500, "Selecione no máximo 500 lançamentos")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Lançamentos duplicados na seleção",
    ),
  frequencia: z.enum(RECURRENCE_FREQUENCIES),
  dataFim: isoDateSchema.nullable().optional(),
});

export type CreateRecurrenceFromTransactionsInput = z.infer<
  typeof createRecurrenceFromTransactionsSchema
>;
