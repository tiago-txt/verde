import { z } from "zod";
import {
  BUDGET_ORIGINS,
  BUDGET_SOBRA_POLICIES,
  BUDGET_VALUE_BASES,
} from "@/lib/db/schema";
import {
  hexColorSchema,
  iconNameSchema,
  idSchema,
  monthKeySchema,
} from "./common";

const budgetFields = z.object({
  nome: z
    .string()
    .trim()
    .min(1, "Informe um nome")
    .max(80, "Máximo de 80 caracteres"),
  valorPadrao: z
    .number()
    .int("Valor inválido")
    .positive("O valor do ciclo deve ser maior que zero"),
  diaFechamento: z
    .number()
    .int("Dia inválido")
    .min(1, "O dia de fechamento deve estar entre 1 e 31")
    .max(31, "O dia de fechamento deve estar entre 1 e 31"),
  periodicidadeMeses: z
    .number()
    .int("Periodicidade inválida")
    .min(1, "A periodicidade deve estar entre 1 e 12 meses")
    .max(12, "A periodicidade deve estar entre 1 e 12 meses")
    .default(1),
  baseValorPeriodo: z.enum(BUDGET_VALUE_BASES).default("total"),
  antecedenciaCiclos: z.union([z.literal(0), z.literal(1)], {
    error: "A antecedência deve ser 0 ou 1 ciclo",
  }),
  origens: z.enum(BUDGET_ORIGINS).default("todas"),
  sobraPolicy: z.enum(BUDGET_SOBRA_POLICIES).optional(),
  sobraDestinoBudgetId: idSchema.nullable().optional(),
  /** Só libera a sobra depois que o ciclo for fechado manualmente. */
  sobraApenasAoFechar: z.boolean().optional(),
  categoriaIds: z
    .array(idSchema)
    .min(1, "Escolha pelo menos uma categoria")
    .max(50, "Máximo de 50 categorias")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Categorias duplicadas",
    ),
  contaId: idSchema.nullable(),
  cartaoId: idSchema.nullable().default(null),
  cor: hexColorSchema,
  icone: iconNameSchema,
  dataInicio: monthKeySchema,
  dataFim: monthKeySchema.nullable(),
});

function refinePeriod(
  value: { dataInicio: string; dataFim: string | null },
  ctx: z.RefinementCtx,
): void {
  if (value.dataFim && value.dataFim < value.dataInicio) {
    ctx.addIssue({
      code: "custom",
      path: ["dataFim"],
      message: "O fim deve ser depois do início",
    });
  }
}

function refineSobra(
  value: {
    sobraPolicy?: "rolar" | "liberar" | "realocar";
    sobraDestinoBudgetId?: string | null;
  },
  ctx: z.RefinementCtx,
): void {
  if (
    value.sobraPolicy === "realocar" &&
    !value.sobraDestinoBudgetId
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["sobraDestinoBudgetId"],
      message: "Escolha o orçamento de destino",
    });
  }
}

function refineBudget(
  value: {
    dataInicio: string;
    dataFim: string | null;
    sobraPolicy?: "rolar" | "liberar" | "realocar";
    sobraDestinoBudgetId?: string | null;
  },
  ctx: z.RefinementCtx,
): void {
  refinePeriod(value, ctx);
  refineSobra(value, ctx);
}

export const createBudgetSchema = budgetFields.superRefine(refineBudget);

export const updateBudgetSchema = budgetFields
  .extend({
    id: idSchema,
    scope: z.enum(["single", "future", "all"]),
    ciclo: monthKeySchema,
  })
  .superRefine(refineBudget);

export const budgetOverrideSchema = z.object({
  budgetId: idSchema,
  ciclo: monthKeySchema,
  valorCentavos: z
    .number()
    .int("Valor inválido")
    .positive("O valor deve ser maior que zero"),
});

export const budgetCycleClosureSchema = z.object({
  budgetId: idSchema,
  ciclo: monthKeySchema,
});

/** Move o início da série em ±1 ciclo (adiar/adiantar). */
export const budgetMoveSchema = z.object({
  budgetId: idSchema,
  ciclo: monthKeySchema,
  delta: z.union([z.literal(-1), z.literal(1)], {
    error: "O movimento deve ser de um ciclo",
  }),
});

export type BudgetFormValues = z.infer<typeof budgetFields>;
/** Entrada aceita pela action: campos com default podem ser omitidos. */
export type BudgetFormInput = z.input<typeof budgetFields>;
export type UpdateBudgetInput = z.input<typeof updateBudgetSchema>;
export type BudgetOverrideInput = z.infer<typeof budgetOverrideSchema>;
export type BudgetCycleClosureInput = z.infer<typeof budgetCycleClosureSchema>;
export type BudgetMoveInput = z.infer<typeof budgetMoveSchema>;
