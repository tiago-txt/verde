import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
};

export const ACCOUNT_TYPES = [
  "corrente",
  "poupanca",
  "dinheiro",
  "investimento",
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CATEGORY_TYPES = ["despesa", "receita"] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];

export const TRANSACTION_TYPES = ["despesa", "receita", "transferencia"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const RECURRENCE_FREQUENCIES = [
  "mensal",
  "bimestral",
  "semanal",
  "anual",
] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const CARD_BRANDS = [
  "visa",
  "mastercard",
  "elo",
  "amex",
  "hipercard",
  "outra",
] as const;
export type CardBrand = (typeof CARD_BRANDS)[number];

/** Quando a reserva do envelope sai da conta. @deprecated sempre início do ciclo. */
export const BUDGET_RESERVE_DATES = [
  "inicio_do_ciclo",
  "vencimento_da_fatura",
] as const;
export type BudgetReserveDate = (typeof BUDGET_RESERVE_DATES)[number];

/** Compra feita no dia do fechamento entra nesta fatura ou na próxima. */
export const CARD_CLOSING_BEHAVIORS = [
  "proxima_fatura",
  "fatura_atual",
] as const;
export type CardClosingBehavior = (typeof CARD_CLOSING_BEHAVIORS)[number];

/** Origens de gasto que consomem o envelope. */
export const BUDGET_ORIGINS = ["todas", "cartao", "contas"] as const;
export type BudgetOrigin = (typeof BUDGET_ORIGINS)[number];

/** Destino da sobra não gasta no fim do ciclo. */
export const BUDGET_SOBRA_POLICIES = ["rolar", "liberar", "realocar"] as const;
export type BudgetSobraPolicy = (typeof BUDGET_SOBRA_POLICIES)[number];

export const BUDGET_EXCEPTION_TYPES = ["excluido", "ajustado"] as const;
export type BudgetExceptionType = (typeof BUDGET_EXCEPTION_TYPES)[number];

/** Como interpretar `valorPadrao` em uma periodicidade maior que 1 mês. */
export const BUDGET_VALUE_BASES = ["total", "mensal"] as const;
export type BudgetValueBase = (typeof BUDGET_VALUE_BASES)[number];

/**
 * Parte de um lançamento alocada a um orçamento. O que não estiver no rateio
 * não consome orçamento. `valor` em centavos.
 */
export type BudgetSplit = {
  budgetId: string;
  valor: number;
};

/** Campos de configuração que podem variar por vigência/exceção. */
export type BudgetVersionData = {
  nome: string;
  valorPadrao: number;
  diaFechamento: number;
  /** Meses por ciclo (1 = mensal, 2 = bimestral, ..., 12 = anual). */
  periodicidadeMeses: number;
  /** `total` = valor do período inteiro; `mensal` = valor por mês. */
  baseValorPeriodo: BudgetValueBase;
  antecedenciaCiclos: number;
  origens: BudgetOrigin;
  contaId: string | null;
  cartaoId: string | null;
  cor: string;
  icone: string;
  categoriaIds: string[];
};

export const USER_ROLES = ["admin", "membro"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const workspaces = sqliteTable("workspaces", {
  id: id(),
  nome: text("nome").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Campos copiados para cada lançamento gerado por uma recorrência. */
export type RecurrenceTemplate = {
  tipo: TransactionType;
  descricao: string;
  valor: number;
  contaId: string | null;
  cartaoId: string | null;
  contaDestinoId: string | null;
  categoriaId: string | null;
  observacao: string | null;
  tagIds: string[];
  pago: boolean;
  /** Deslocamento manual do ciclo de orçamento (-2..+2). */
  orcamentoDeslocamento?: number;
  /** Rateio do valor entre orçamentos, copiado para cada ocorrência. */
  orcamentoRateio?: BudgetSplit[];
  cartaoFechamento?: number | null;
  cartaoVencimento?: number | null;
  cartaoFechamentoCompra?: CardClosingBehavior | null;
};

export const users = sqliteTable(
  "users",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    email: text("email").notNull(),
    senhaHash: text("senha_hash").notNull(),
    role: text("role", { enum: USER_ROLES }).notNull().default("membro"),
    /** @deprecated use `role`; mantido em sincronia para compatibilidade. */
    isAdmin: integer("is_admin", { mode: "boolean" }).notNull().default(false),
    ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
    mustChangePassword: integer("must_change_password", { mode: "boolean" })
      .notNull()
      .default(false),
    lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("users_email_unique").on(table.email),
    index("users_workspace_idx").on(table.workspaceId),
  ],
);

/** Base de reconhecimento das compras no cartão. */
export const CARD_BASES = ["caixa", "competencia"] as const;
export type CardBasis = (typeof CARD_BASES)[number];

/** Preferências financeiras por usuário e workspace. */
export const financePreferences = sqliteTable(
  "finance_preferences",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** `caixa` (padrão) ou `competencia`. */
    cardBasis: text("card_basis", { enum: CARD_BASES })
      .notNull()
      .default("caixa"),
    ...timestamps,
  },
  (table) => [
    index("finance_preferences_workspace_idx").on(table.workspaceId),
    check(
      "finance_preferences_card_basis_check",
      sql`${table.cardBasis} in ('caixa', 'competencia')`,
    ),
  ],
);

/** Preferências da previsão de saldo, por usuário e workspace. */
export const forecastPreferences = sqliteTable(
  "forecast_preferences",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    horizonte: integer("horizonte").notNull().default(12),
    margem: integer("margem").notNull().default(0),
    /** JSON com IDs de contas incluídas. */
    contas: text("contas").notNull().default("[]"),
    incluirEstimativas: integer("incluir_estimativas", { mode: "boolean" })
      .notNull()
      .default(true),
    ...timestamps,
  },
  (table) => [
    index("forecast_preferences_workspace_idx").on(table.workspaceId),
    check(
      "forecast_preferences_horizonte_check",
      sql`${table.horizonte} in (6, 12, 24)`,
    ),
    check("forecast_preferences_margem_check", sql`${table.margem} >= 0`),
  ],
);

export const accounts = sqliteTable(
  "accounts",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    tipo: text("tipo", { enum: ACCOUNT_TYPES }).notNull(),
    saldoInicial: integer("saldo_inicial").notNull().default(0),
    cor: text("cor").notNull().default("#34d399"),
    icone: text("icone").notNull().default("Wallet"),
    arquivada: integer("arquivada", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("accounts_arquivada_idx").on(table.arquivada),
    index("accounts_workspace_idx").on(table.workspaceId),
    uniqueIndex("accounts_workspace_nome_unique").on(
      table.workspaceId,
      table.nome,
    ),
  ],
);

export const creditCards = sqliteTable(
  "credit_cards",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    bandeira: text("bandeira").notNull().default("outra"),
    limite: integer("limite").notNull().default(0),
    diaFechamento: integer("dia_fechamento").notNull(),
    diaVencimento: integer("dia_vencimento").notNull(),
    /** Compra no dia do fechamento entra nesta fatura ou na próxima. */
    fechamentoCompra: text("fechamento_compra", {
      enum: CARD_CLOSING_BEHAVIORS,
    })
      .notNull()
      .default("proxima_fatura"),
    /**
     * Faturas com vencimento até esta data são consideradas pagas no cálculo
     * do histórico/limite. Não cria pagamentos nem altera saldos de contas.
     */
    faturasPagasAte: text("faturas_pagas_ate"),
    /** Nomes antigos usados para reconhecer o cartão em importações. */
    apelidos: text("apelidos", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    contaPagamentoId: text("conta_pagamento_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    cor: text("cor").notNull().default("#818cf8"),
    icone: text("icone").notNull().default("CreditCard"),
    arquivado: integer("arquivado", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("credit_cards_arquivado_idx").on(table.arquivado),
    index("credit_cards_workspace_idx").on(table.workspaceId),
    uniqueIndex("credit_cards_workspace_nome_unique").on(
      table.workspaceId,
      table.nome,
    ),
    check("credit_cards_fechamento_check", sql`${table.diaFechamento} between 1 and 31`),
    check("credit_cards_vencimento_check", sql`${table.diaVencimento} between 1 and 31`),
    check("credit_cards_limite_check", sql`${table.limite} >= 0`),
  ],
);

export const categories = sqliteTable(
  "categories",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    tipo: text("tipo", { enum: CATEGORY_TYPES }).notNull(),
    icone: text("icone").notNull().default("CircleEllipsis"),
    cor: text("cor").notNull().default("#94a3b8"),
    categoriaPaiId: text("categoria_pai_id"),
    /** Categorias de sistema (ex.: Outros) não podem ser excluídas/arquivadas. */
    isSystem: integer("is_system", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("categories_tipo_idx").on(table.tipo),
    index("categories_pai_idx").on(table.categoriaPaiId),
    index("categories_workspace_idx").on(table.workspaceId),
    uniqueIndex("categories_workspace_tipo_nome_unique").on(
      table.workspaceId,
      table.tipo,
      table.nome,
    ),
    uniqueIndex("categories_system_workspace_unique")
      .on(table.workspaceId, table.tipo)
      .where(sql`${table.isSystem} = 1`),
  ],
);

export const recurrences = sqliteTable(
  "recurrences",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    frequencia: text("frequencia", { enum: RECURRENCE_FREQUENCIES }).notNull(),
    dataInicio: text("data_inicio").notNull(),
    dataFim: text("data_fim"),
    ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
    template: text("template", { mode: "json" })
      .$type<RecurrenceTemplate>()
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index("recurrences_ativo_idx").on(table.ativo),
    index("recurrences_workspace_idx").on(table.workspaceId),
  ],
);

export const transactions = sqliteTable(
  "transactions",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    tipo: text("tipo", { enum: TRANSACTION_TYPES }).notNull(),
    descricao: text("descricao").notNull(),
    /** Valor sempre positivo, em centavos. O tipo define entrada/saída. */
    valor: integer("valor").notNull(),
    data: text("data").notNull(),
    pago: integer("pago", { mode: "boolean" }).notNull().default(false),
    contaId: text("conta_id").references(() => accounts.id, { onDelete: "set null" }),
    cartaoId: text("cartao_id").references(() => creditCards.id, {
      onDelete: "set null",
    }),
    contaDestinoId: text("conta_destino_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    /** Destino de transferência que paga uma fatura de cartão. */
    cartaoDestinoId: text("cartao_destino_id").references(() => creditCards.id, {
      onDelete: "set null",
    }),
    /** Fatura paga por esta transferência (YYYY-MM do vencimento). */
    faturaChave: text("fatura_chave"),
    /**
     * Fatura explícita de uma compra importada (YYYY-MM). Quando presente,
     * prevalece sobre a fatura calculada pela data e pelo fechamento.
     */
    faturaChaveOverride: text("fatura_chave_override"),
    categoriaId: text("categoria_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    observacao: text("observacao"),
    recorrenciaId: text("recorrencia_id").references(() => recurrences.id, {
      onDelete: "set null",
    }),
    parcelaAtual: integer("parcela_atual"),
    parcelaTotal: integer("parcela_total"),
    /** Agrupa as parcelas de uma mesma compra. */
    parcelaGrupoId: text("parcela_grupo_id"),
    /** Identifica o lote de uma importação de CSV (permite desfazer). */
    importBatchId: text("import_batch_id"),
    /** Snapshot da regra do cartão no momento do lançamento. */
    cartaoFechamento: integer("cartao_fechamento"),
    cartaoVencimento: integer("cartao_vencimento"),
    cartaoFechamentoCompra: text("cartao_fechamento_compra", {
      enum: CARD_CLOSING_BEHAVIORS,
    }),
    /** Deslocamento manual do ciclo de orçamento (-2..+2). */
    orcamentoDeslocamento: integer("orcamento_deslocamento")
      .notNull()
      .default(0),
    /** Orçamento escolhido manualmente (sobrepõe a categoria). */
    orcamentoId: text("orcamento_id").references(() => budgets.id, {
      onDelete: "set null",
    }),
    /** Quando true, a compra não consome nenhum orçamento. */
    orcamentoIgnorado: integer("orcamento_ignorado", { mode: "boolean" })
      .notNull()
      .default(false),
    /**
     * Rateio do valor entre orçamentos. Vazio = comportamento anterior
     * (`orcamentoId`/categoria). O que sobrar do rateio fica fora de orçamento.
     */
    orcamentoRateio: text("orcamento_rateio", { mode: "json" })
      .$type<BudgetSplit[]>()
      .notNull()
      .default([]),
    ...timestamps,
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("transactions_workspace_idx").on(table.workspaceId),
    index("transactions_workspace_data_idx").on(
      table.workspaceId,
      table.data,
    ),
    index("transactions_workspace_conta_idx").on(
      table.workspaceId,
      table.contaId,
    ),
    index("transactions_workspace_cartao_idx").on(
      table.workspaceId,
      table.cartaoId,
    ),
    index("transactions_workspace_categoria_idx").on(
      table.workspaceId,
      table.categoriaId,
    ),
    index("transactions_data_idx").on(table.data),
    index("transactions_conta_idx").on(table.contaId),
    index("transactions_cartao_idx").on(table.cartaoId),
    index("transactions_cartao_data_idx").on(table.cartaoId, table.data),
    index("transactions_cartao_destino_idx").on(table.cartaoDestinoId),
    index("transactions_fatura_chave_idx").on(table.faturaChave),
    index("transactions_fatura_override_idx").on(
      table.workspaceId,
      table.cartaoId,
      table.faturaChaveOverride,
    ),
    index("transactions_categoria_idx").on(table.categoriaId),
    index("transactions_recorrencia_idx").on(table.recorrenciaId),
    index("transactions_parcela_grupo_idx").on(table.parcelaGrupoId),
    index("transactions_tipo_idx").on(table.tipo),
    index("transactions_pago_idx").on(table.pago),
    index("transactions_data_pago_idx").on(table.data, table.pago),
    index("transactions_data_categoria_idx").on(table.data, table.categoriaId),
    index("transactions_data_tipo_pago_idx").on(
      table.data,
      table.tipo,
      table.pago,
    ),
    index("transactions_import_batch_idx").on(table.importBatchId),
    // Garante idempotência da geração de recorrências (inclusive após soft delete).
    uniqueIndex("transactions_recorrencia_data_unique").on(
      table.workspaceId,
      table.recorrenciaId,
      table.data,
    ),
    check("transactions_valor_check", sql`${table.valor} >= 0`),
    check(
      "transactions_orcamento_deslocamento_check",
      sql`${table.orcamentoDeslocamento} between -2 and 2`,
    ),
  ],
);

/** Resumo persistido de uma importação, usado para histórico e bloqueio por hash. */
export type ImportBatchCounts = {
  total: number;
  imported: number;
  ignored: number;
  duplicates: number;
  invalid: number;
  byKind?: { conta: number; cartao: number };
  byType?: {
    despesa: number;
    receita: number;
    transferencia: number;
  };
};

export const importBatches = sqliteTable(
  "import_batches",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    /** SHA-256 do arquivo original, calculado no cliente. */
    fileHash: text("file_hash").notNull(),
    importedById: text("imported_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    counts: text("counts", { mode: "json" })
      .$type<ImportBatchCounts>()
      .notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("import_batches_workspace_idx").on(table.workspaceId),
    index("import_batches_workspace_hash_idx").on(
      table.workspaceId,
      table.fileHash,
    ),
  ],
);

export const tags = sqliteTable(
  "tags",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("tags_workspace_idx").on(table.workspaceId),
    uniqueIndex("tags_workspace_nome_unique").on(
      table.workspaceId,
      table.nome,
    ),
  ],
);

export const transactionTags = sqliteTable(
  "transaction_tags",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.transactionId, table.tagId] }),
    index("transaction_tags_tag_idx").on(table.tagId),
    index("transaction_tags_workspace_idx").on(table.workspaceId),
  ],
);

/** Orçamento-envelope com ciclo (tipo fatura). */
export const budgets = sqliteTable(
  "budgets",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    nome: text("nome").notNull().default(""),
    valorPadrao: integer("valor_padrao_centavos").notNull().default(0),
    diaFechamento: integer("dia_fechamento").notNull().default(1),
    /** Meses por ciclo (1 = mensal, 2 = bimestral, ..., 12 = anual). */
    periodicidadeMeses: integer("periodicidade_meses").notNull().default(1),
    /** `total` = valor do período inteiro; `mensal` = valor por mês. */
    baseValorPeriodo: text("base_valor_periodo", { enum: BUDGET_VALUE_BASES })
      .notNull()
      .default("total"),
    antecedenciaCiclos: integer("antecedencia_ciclos").notNull().default(0),
    /** @deprecated mantido no banco; a reserva é sempre no início do ciclo. */
    dataDaReserva: text("data_da_reserva", { enum: BUDGET_RESERVE_DATES })
      .notNull()
      .default("inicio_do_ciclo"),
    /** @deprecated mantido no banco; não é mais usado pelo domínio. */
    diaVencimento: integer("dia_vencimento").notNull().default(1),
    /** Origens que consomem: todas, somente cartão ou somente contas. */
    origens: text("origens", { enum: BUDGET_ORIGINS })
      .notNull()
      .default("todas"),
    contaId: text("conta_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    /** Cartão vinculado: define fechamento/vencimento da fatura da reserva. */
    cartaoId: text("cartao_id").references(() => creditCards.id, {
      onDelete: "set null",
    }),
    /** Primeiro ciclo de vigência (YYYY-MM). */
    dataInicio: text("data_inicio").notNull().default(""),
    /** Último ciclo de vigência (YYYY-MM), inclusive. */
    dataFim: text("data_fim"),
    /** `rolar` soma a sobra ao limite do ciclo seguinte; `liberar` devolve. */
    sobraPolicy: text("sobra_policy", { enum: BUDGET_SOBRA_POLICIES })
      .notNull()
      .default("liberar"),
    /**
     * Quando ligado, a sobra do ciclo só entra na previsão depois que o ciclo
     * for fechado manualmente. Até lá, o restante fica reservado (pior caso).
     */
    sobraApenasAoFechar: integer("sobra_apenas_ao_fechar", {
      mode: "boolean",
    }),
    /** Destino quando `sobraPolicy` é `realocar`. */
    sobraDestinoBudgetId: text("sobra_destino_budget_id").references(
      (): AnySQLiteColumn => budgets.id,
      { onDelete: "set null" },
    ),
    cor: text("cor").notNull().default("#34d399"),
    icone: text("icone").notNull().default("Target"),
    arquivado: integer("arquivado", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
    /** @deprecated legado da Etapa 1 (limite por categoria/mês). */
    categoriaId: text("categoria_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    /** @deprecated legado da Etapa 1. */
    mes: text("mes").notNull(),
    /** @deprecated legado da Etapa 1. */
    valorLimite: integer("valor_limite").notNull(),
  },
  (table) => [
    index("budgets_arquivado_idx").on(table.arquivado),
    index("budgets_workspace_idx").on(table.workspaceId),
    check("budgets_valor_check", sql`${table.valorLimite} >= 0`),
    check(
      "budgets_fechamento_check",
      sql`${table.diaFechamento} between 1 and 31`,
    ),
    check(
      "budgets_periodicidade_check",
      sql`${table.periodicidadeMeses} between 1 and 12`,
    ),
    check(
      "budgets_base_valor_check",
      sql`${table.baseValorPeriodo} in ('total', 'mensal')`,
    ),
    check(
      "budgets_antecedencia_check",
      sql`${table.antecedenciaCiclos} in (0, 1)`,
    ),
    check(
      "budgets_data_reserva_check",
      sql`${table.dataDaReserva} in ('inicio_do_ciclo', 'vencimento_da_fatura')`,
    ),
    check(
      "budgets_dia_vencimento_check",
      sql`${table.diaVencimento} between 1 and 31`,
    ),
    check(
      "budgets_origens_check",
      sql`${table.origens} in ('todas', 'cartao', 'contas')`,
    ),
  ],
);

export const budgetCategories = sqliteTable(
  "budget_categories",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    budgetId: text("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.budgetId, table.categoryId] }),
    index("budget_categories_category_idx").on(table.categoryId),
    index("budget_categories_workspace_idx").on(table.workspaceId),
  ],
);

/** Valor específico de um ciclo (YYYY-MM) sem alterar o padrão. */
export const budgetOverrides = sqliteTable(
  "budget_overrides",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    budgetId: text("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    ciclo: text("ciclo").notNull(),
    valorCentavos: integer("valor_centavos").notNull(),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.budgetId, table.ciclo] }),
    index("budget_overrides_workspace_idx").on(table.workspaceId),
    check("budget_overrides_valor_check", sql`${table.valorCentavos} >= 0`),
  ],
);

/** Vigências de um orçamento-série (a mais recente <= ciclo vence). */
export const budgetVersions = sqliteTable(
  "budget_versions",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    budgetId: text("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    vigenteApartir: text("vigente_apartir").notNull(),
    nome: text("nome").notNull(),
    valorPadrao: integer("valor_padrao_centavos").notNull(),
    diaFechamento: integer("dia_fechamento").notNull(),
    /** Meses por ciclo (1 = mensal, 2 = bimestral, ..., 12 = anual). */
    periodicidadeMeses: integer("periodicidade_meses").notNull().default(1),
    /** `total` = valor do período inteiro; `mensal` = valor por mês. */
    baseValorPeriodo: text("base_valor_periodo", { enum: BUDGET_VALUE_BASES })
      .notNull()
      .default("total"),
    antecedenciaCiclos: integer("antecedencia_ciclos").notNull(),
    dataDaReserva: text("data_da_reserva", { enum: BUDGET_RESERVE_DATES })
      .notNull()
      .default("inicio_do_ciclo"),
    diaVencimento: integer("dia_vencimento").notNull(),
    origens: text("origens", { enum: BUDGET_ORIGINS })
      .notNull()
      .default("todas"),
    contaId: text("conta_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    cartaoId: text("cartao_id").references(() => creditCards.id, {
      onDelete: "set null",
    }),
    cor: text("cor").notNull(),
    icone: text("icone").notNull(),
    categoriaIds: text("categoria_ids", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    ...timestamps,
  },
  (table) => [
    index("budget_versions_workspace_idx").on(table.workspaceId),
    index("budget_versions_budget_idx").on(table.budgetId),
    uniqueIndex("budget_versions_budget_vigencia_unique").on(
      table.budgetId,
      table.vigenteApartir,
    ),
    check(
      "budget_versions_fechamento_check",
      sql`${table.diaFechamento} between 1 and 31`,
    ),
    check(
      "budget_versions_periodicidade_check",
      sql`${table.periodicidadeMeses} between 1 and 12`,
    ),
    check(
      "budget_versions_base_valor_check",
      sql`${table.baseValorPeriodo} in ('total', 'mensal')`,
    ),
    check(
      "budget_versions_vencimento_check",
      sql`${table.diaVencimento} between 1 and 31`,
    ),
    check(
      "budget_versions_antecedencia_check",
      sql`${table.antecedenciaCiclos} in (0, 1)`,
    ),
  ],
);

/** Exceções de um ciclo: excluído ou ajuste pontual sobre a vigência. */
export const budgetCycleExceptions = sqliteTable(
  "budget_cycle_exceptions",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    budgetId: text("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    ciclo: text("ciclo").notNull(),
    tipo: text("tipo", { enum: BUDGET_EXCEPTION_TYPES }).notNull(),
    dados: text("dados", { mode: "json" })
      .$type<Partial<BudgetVersionData>>(),
    ...timestamps,
  },
  (table) => [
    index("budget_cycle_exceptions_workspace_idx").on(table.workspaceId),
    index("budget_cycle_exceptions_budget_idx").on(table.budgetId),
    uniqueIndex("budget_cycle_exceptions_budget_ciclo_unique").on(
      table.budgetId,
      table.ciclo,
    ),
    check(
      "budget_cycle_exceptions_tipo_check",
      sql`${table.tipo} in ('excluido', 'ajustado')`,
    ),
  ],
);

/** Fechamento manual de um ciclo: libera a sobra somente a partir daqui. */
export const budgetCycleClosures = sqliteTable(
  "budget_cycle_closures",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    budgetId: text("budget_id")
      .notNull()
      .references(() => budgets.id, { onDelete: "cascade" }),
    ciclo: text("ciclo").notNull(),
    /** Data usada para reconhecer a sobra (última compra ou início + 1). */
    dataFechamento: text("data_fechamento"),
    ...timestamps,
  },
  (table) => [
    index("budget_cycle_closures_workspace_idx").on(table.workspaceId),
    index("budget_cycle_closures_budget_idx").on(table.budgetId),
    uniqueIndex("budget_cycle_closures_budget_ciclo_unique").on(
      table.budgetId,
      table.ciclo,
    ),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Workspace = typeof workspaces.$inferSelect;
export type NewWorkspace = typeof workspaces.$inferInsert;
export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
export type CreditCard = typeof creditCards.$inferSelect;
export type NewCreditCard = typeof creditCards.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type ImportBatch = typeof importBatches.$inferSelect;
export type NewImportBatch = typeof importBatches.$inferInsert;
export type Recurrence = typeof recurrences.$inferSelect;
export type NewRecurrence = typeof recurrences.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type NewBudget = typeof budgets.$inferInsert;
export type BudgetCategory = typeof budgetCategories.$inferSelect;
export type BudgetOverride = typeof budgetOverrides.$inferSelect;
export type BudgetVersion = typeof budgetVersions.$inferSelect;
export type NewBudgetVersion = typeof budgetVersions.$inferInsert;
export type BudgetCycleException = typeof budgetCycleExceptions.$inferSelect;
export type NewBudgetCycleException =
  typeof budgetCycleExceptions.$inferInsert;
export type BudgetCycleClosure = typeof budgetCycleClosures.$inferSelect;
export type NewBudgetCycleClosure = typeof budgetCycleClosures.$inferInsert;
