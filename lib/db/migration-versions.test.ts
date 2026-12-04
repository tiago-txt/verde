import { afterEach, describe, expect, it } from "vitest";
import {
  createPreviousStageDatabase,
  migrateRemaining,
  type TestDatabase,
} from "./testing";

const NOW = Date.now();

let testDb: TestDatabase | null = null;

afterEach(() => {
  testDb?.sqlite.close();
  testDb = null;
});

function seedStage7(db: TestDatabase): void {
  db.sqlite
    .prepare(
      "insert into workspaces (id, nome, created_at) values ('ws-1', 'Workspace', ?)",
    )
    .run(NOW);
  db.sqlite
    .prepare(
      `insert into categories (id, workspace_id, nome, tipo, icone, cor, categoria_pai_id, is_system, created_at, updated_at)
       values ('cat-1', 'ws-1', 'Mercado', 'despesa', 'ShoppingCart', '#84cc16', null, 0, ?, ?)`,
    )
    .run(NOW, NOW);
  db.sqlite
    .prepare(
      `insert into budgets (id, workspace_id, nome, valor_padrao_centavos, dia_fechamento, antecedencia_ciclos, data_da_reserva, dia_vencimento, origens, conta_id, cartao_id, data_inicio, data_fim, cor, icone, arquivado, created_at, updated_at, categoria_id, mes, valor_limite)
       values ('budget-1', 'ws-1', 'Alimentação', 50000, 10, 1, 'vencimento_da_fatura', 20, 'cartao', null, null, '2026-01', null, '#34d399', 'Target', 0, ?, ?, 'cat-1', '2026-01', 50000)`,
    )
    .run(NOW, NOW);
  db.sqlite
    .prepare(
      "insert into budget_categories (workspace_id, budget_id, category_id) values ('ws-1', 'budget-1', 'cat-1')",
    )
    .run();
  db.sqlite
    .prepare(
      `insert into budget_overrides (workspace_id, budget_id, ciclo, valor_centavos, created_at, updated_at)
       values ('ws-1', 'budget-1', '2026-03', 12345, ?, ?)`,
    )
    .run(NOW, NOW);
}

describe("migration 0009 (competência e fechamento do cartão)", () => {
  it("converte o modo removido e adiciona as colunas novas com padrão", () => {
    testDb = createPreviousStageDatabase(8);
    testDb.sqlite
      .prepare(
        "insert into workspaces (id, nome, created_at) values ('ws-1', 'Workspace', ?)",
      )
      .run(NOW);
    testDb.sqlite
      .prepare(
        `insert into categories (id, workspace_id, nome, tipo, icone, cor, categoria_pai_id, is_system, created_at, updated_at)
         values ('cat-1', 'ws-1', 'Mercado', 'despesa', 'ShoppingCart', '#84cc16', null, 0, ?, ?)`,
      )
      .run(NOW, NOW);
    testDb.sqlite
      .prepare(
        `insert into budgets (id, workspace_id, nome, valor_padrao_centavos, dia_fechamento, antecedencia_ciclos, data_da_reserva, dia_vencimento, origens, conta_id, cartao_id, data_inicio, data_fim, cor, icone, arquivado, created_at, updated_at, categoria_id, mes, valor_limite)
         values ('budget-1', 'ws-1', 'Alimentação', 50000, 10, 1, 'vencimento_da_fatura', 20, 'cartao', null, null, '2026-01', null, '#34d399', 'Target', 0, ?, ?, 'cat-1', '2026-01', 50000)`,
      )
      .run(NOW, NOW);

    migrateRemaining(testDb);

    const budget = testDb.sqlite
      .prepare("select data_da_reserva from budgets where id = 'budget-1'")
      .get() as { data_da_reserva: string };
    expect(budget.data_da_reserva).toBe("inicio_do_ciclo");

    const transactionColumns = testDb.sqlite
      .prepare("pragma table_info(transactions)")
      .all() as { name: string; dflt_value: string | null }[];
    expect(
      transactionColumns.find((column) => column.name === "orcamento_deslocamento")
        ?.dflt_value,
    ).toBe("0");
    expect(
      transactionColumns.some((column) => column.name === "cartao_fechamento"),
    ).toBe(true);
    expect(
      transactionColumns.some(
        (column) => column.name === "cartao_fechamento_compra",
      ),
    ).toBe(true);

    const cardColumns = testDb.sqlite
      .prepare("pragma table_info(credit_cards)")
      .all() as { name: string; dflt_value: string | null }[];
    expect(
      cardColumns.find((column) => column.name === "fechamento_compra")
        ?.dflt_value,
    ).toBe("'proxima_fatura'");

    const preferenceColumns = testDb.sqlite
      .prepare("pragma table_info(forecast_preferences)")
      .all() as { name: string }[];
    expect(preferenceColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        "user_id",
        "workspace_id",
        "horizonte",
        "margem",
        "contas",
        "incluir_estimativas",
      ]),
    );

    // Idempotente: reaplicar não muda o valor convertido.
    migrateRemaining(testDb);
    expect(
      (
        testDb.sqlite
          .prepare("select data_da_reserva from budgets where id = 'budget-1'")
          .get() as { data_da_reserva: string }
      ).data_da_reserva,
    ).toBe("inicio_do_ciclo");
  });
});

describe("migration 0021 (periodicidade do orçamento)", () => {
  it("preserva os dados existentes e aplica mensal/total como padrão", () => {
    testDb = createPreviousStageDatabase(20);
    const db = testDb.sqlite;
    db.prepare(
      "insert into workspaces (id, nome, created_at) values ('ws-1', 'Workspace', ?)",
    ).run(NOW);
    db.prepare(
      `insert into categories (id, workspace_id, nome, tipo, icone, cor, categoria_pai_id, is_system, created_at, updated_at)
       values ('cat-1', 'ws-1', 'Mercado', 'despesa', 'ShoppingCart', '#84cc16', null, 0, ?, ?)`,
    ).run(NOW, NOW);
    db.prepare(
      `insert into budgets (id, workspace_id, nome, valor_padrao_centavos, dia_fechamento, antecedencia_ciclos, data_da_reserva, dia_vencimento, origens, conta_id, cartao_id, data_inicio, data_fim, sobra_policy, cor, icone, arquivado, created_at, updated_at, categoria_id, mes, valor_limite)
       values ('budget-1', 'ws-1', 'Alimentação', 50000, 10, 1, 'inicio_do_ciclo', 20, 'cartao', null, null, '2026-01', null, 'liberar', '#34d399', 'Target', 0, ?, ?, 'cat-1', '2026-01', 50000)`,
    ).run(NOW, NOW);
    db.prepare(
      `insert into budget_versions (id, workspace_id, budget_id, vigente_apartir, nome, valor_padrao_centavos, dia_fechamento, antecedencia_ciclos, data_da_reserva, dia_vencimento, origens, conta_id, cartao_id, cor, icone, categoria_ids, created_at, updated_at)
       values ('version-1', 'ws-1', 'budget-1', '2026-01', 'Alimentação', 50000, 10, 1, 'inicio_do_ciclo', 20, 'cartao', null, null, '#34d399', 'Target', '["cat-1"]', ?, ?)`,
    ).run(NOW, NOW);

    migrateRemaining(testDb);

    const budget = db
      .prepare(
        "select nome, valor_padrao_centavos, periodicidade_meses, base_valor_periodo from budgets where id = 'budget-1'",
      )
      .get() as {
      nome: string;
      valor_padrao_centavos: number;
      periodicidade_meses: number;
      base_valor_periodo: string;
    };
    expect(budget).toEqual({
      nome: "Alimentação",
      valor_padrao_centavos: 50000,
      periodicidade_meses: 1,
      base_valor_periodo: "total",
    });

    const version = db
      .prepare(
        "select id, valor_padrao_centavos, periodicidade_meses, base_valor_periodo from budget_versions where budget_id = 'budget-1'",
      )
      .get() as {
      id: string;
      valor_padrao_centavos: number;
      periodicidade_meses: number;
      base_valor_periodo: string;
    };
    expect(version).toEqual({
      id: "version-1",
      valor_padrao_centavos: 50000,
      periodicidade_meses: 1,
      base_valor_periodo: "total",
    });
    expect(db.pragma("foreign_key_check")).toEqual([]);
  });
});

describe("migration 0008 (versões e exceções de orçamento)", () => {
  it("cria a versão inicial e migra overrides para exceções ajustadas", () => {
    testDb = createPreviousStageDatabase(7);
    seedStage7(testDb);

    migrateRemaining(testDb);

    const version = testDb.sqlite
      .prepare(
        "select vigente_apartir, nome, valor_padrao_centavos, dia_fechamento, antecedencia_ciclos, data_da_reserva, dia_vencimento, origens, categoria_ids from budget_versions where budget_id = 'budget-1'",
      )
      .get() as {
      vigente_apartir: string;
      nome: string;
      valor_padrao_centavos: number;
      dia_fechamento: number;
      antecedencia_ciclos: number;
      data_da_reserva: string;
      dia_vencimento: number;
      origens: string;
      categoria_ids: string;
    };

    expect(version).toMatchObject({
      vigente_apartir: "2026-01",
      nome: "Alimentação",
      valor_padrao_centavos: 50000,
      dia_fechamento: 10,
      antecedencia_ciclos: 1,
      data_da_reserva: "inicio_do_ciclo",
      dia_vencimento: 20,
      origens: "cartao",
    });
    expect(JSON.parse(version.categoria_ids)).toEqual(["cat-1"]);

    const exception = testDb.sqlite
      .prepare(
        "select ciclo, tipo, dados from budget_cycle_exceptions where budget_id = 'budget-1'",
      )
      .get() as { ciclo: string; tipo: string; dados: string };
    expect(exception.ciclo).toBe("2026-03");
    expect(exception.tipo).toBe("ajustado");
    expect(JSON.parse(exception.dados)).toMatchObject({
      valorPadrao: 12345,
    });

    expect(testDb.sqlite.pragma("foreign_key_check")).toEqual([]);

    // Idempotente: reaplicar o migrator não duplica versão/exceção.
    migrateRemaining(testDb);
    expect(
      (
        testDb.sqlite
          .prepare("select count(*) as total from budget_versions")
          .get() as { total: number }
      ).total,
    ).toBe(1);
    expect(
      (
        testDb.sqlite
          .prepare("select count(*) as total from budget_cycle_exceptions")
          .get() as { total: number }
      ).total,
    ).toBe(1);
  });
});

describe("migration 0022 (rateio do orçamento)", () => {
  it("adiciona a coluna em banco existente sem perder lançamentos", () => {
    testDb = createPreviousStageDatabase(21);
    const db = testDb.sqlite;
    db.prepare(
      "insert into workspaces (id, nome, created_at) values ('ws-1', 'Workspace', ?)",
    ).run(NOW);
    db.prepare(
      `insert into users (id, workspace_id, nome, email, senha_hash, role, is_admin, ativo, must_change_password, created_at, updated_at)
       values ('user-1', 'ws-1', 'Ana', 'ana@verde.local', 'hash', 'membro', 0, 1, 0, ?, ?)`,
    ).run(NOW, NOW);
    const antes = Number(
      (
        db
          .prepare("select count(*) as total from transactions")
          .get() as { total: number }
      ).total,
    );
    db.prepare(
      `insert into transactions (id, workspace_id, tipo, descricao, valor, data, pago, created_at, updated_at)
       values ('tx-1', 'ws-1', 'despesa', 'Mercado', 5000, '2026-01-10', 1, ?, ?)`,
    ).run(NOW, NOW);

    migrateRemaining(testDb);

    const columns = db
      .prepare("pragma table_info(transactions)")
      .all() as { name: string; dflt_value: string | null }[];
    const coluna = columns.find((column) => column.name === "orcamento_rateio");
    expect(coluna).toBeDefined();
    expect(coluna?.dflt_value).toBe("'[]'");

    const row = db
      .prepare(
        "select id, valor, orcamento_rateio from transactions where id = 'tx-1'",
      )
      .get() as { id: string; valor: number; orcamento_rateio: string };
    expect(row.valor).toBe(5000);
    expect(JSON.parse(row.orcamento_rateio)).toEqual([]);
    expect(
      Number(
        (
          db
            .prepare("select count(*) as total from transactions")
            .get() as { total: number }
        ).total,
      ),
    ).toBe(antes + 1);
    expect(db.pragma("foreign_key_check")).toEqual([]);
  });
});
