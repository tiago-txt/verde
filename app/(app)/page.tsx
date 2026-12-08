import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BlockBoundary } from "@/components/dashboard/block-boundary";
import { DashboardMonthHeader } from "@/components/dashboard/month-header";
import { CategoryDonut, EvolutionChart } from "@/components/dashboard/report-charts-lazy";
import { DashboardSkeleton } from "@/components/dashboard/skeleton";
import { BudgetCycleOverview } from "@/components/budgets/budget-cycle-overview";
import { BudgetProgress } from "@/components/budgets/budget-progress";
import { UpcomingBlock } from "@/components/dashboard/upcoming-block";
import { ForecastMiniCard } from "@/components/forecast/forecast-mini-card";
import { EntityTile } from "@/components/entity-tile";
import { requireUser } from "@/lib/auth/current-user";
import { listBudgetCycleDetails } from "@/lib/db/queries/budgets";
import { getForecastData, getMonthProjection } from "@/lib/db/queries/forecast";
import { getCardBasis } from "@/lib/db/queries/finance-preferences";
import {
  getDashboardBalance,
  getDashboardCards,
  getDashboardMonth,
  getDashboardUpcoming,
} from "@/lib/db/queries/dashboard";
import { monthRange, isValidMonthKey, currentMonth, todayISO } from "@/lib/dates";
import { monthRatio } from "@/lib/finance/month-ratio";
import { CARD_BASIS_HELP, CARD_BASIS_LABELS } from "@/lib/finance/result";
import { cn } from "@/lib/utils";
import { reportTransactionsHref, type ReportFilters } from "@/lib/finance/report-filters";
import { formatCurrency, formatDate, formatMonthTitle } from "@/lib/format";
import { NumberSource } from "@/components/dashboard/number-source";
import { amountClassFor } from "@/lib/design/amount-tone";
import { shouldShowVariation } from "@/lib/design/dashboard-display";

export const metadata = { title: "Visão geral" };

function monthFromParams(
  params: Record<string, string | string[] | undefined>,
): string {
  const raw = Array.isArray(params.mes) ? params.mes[0] : params.mes;
  return raw && isValidMonthKey(raw) ? raw : currentMonth();
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const month = monthFromParams(params);
  const firstName = user.nome.split(/\s+/)[0] ?? user.nome;
  const workspaceId = user.workspaceId;
  const cardBasis = getCardBasis(workspaceId, user.id);

  return (
    <div className="space-y-4">
      <section className="relative flex min-h-32 items-center overflow-hidden rounded-lg border border-hero-line bg-hero-surface bg-hero p-5 shadow-hero max-sm:shadow-panel-mobile sm:min-h-36 sm:p-7">
        <div
          aria-hidden="true"
          className="deco-pattern-hero azulejo absolute inset-0"
        />
        <div
          aria-hidden="true"
          className="decor-glow pointer-events-none absolute hidden sm:block -right-20 -top-20 h-80 w-80 rounded-full bg-brand-200/40 blur-3xl"
        />
        <div className="relative z-10">
          <h1 className="font-display text-[34px] font-bold leading-[42px] tracking-tight sm:text-[48px] sm:leading-[56px]">
            Olá, {firstName}
          </h1>
        </div>
      </section>

      <DashboardMonthHeader month={month} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="order-1 lg:col-span-4">
          <Suspense fallback={<DashboardSkeleton lines={4} />}>
            <BlockBoundary label="o saldo">
              <BalanceBlock workspaceId={workspaceId} month={month} />
            </BlockBoundary>
          </Suspense>
        </div>

        <div className="order-2 lg:col-span-8">
          <Suspense fallback={<DashboardSkeleton lines={4} />}>
            <BlockBoundary label="o resumo do mês">
              <MonthBlock
                month={month}
                workspaceId={workspaceId}
                cardBasis={cardBasis}
              />
            </BlockBoundary>
          </Suspense>
        </div>

        <div className="order-3 lg:col-span-5">
          <Suspense fallback={<DashboardSkeleton lines={5} />}>
            <BlockBoundary label="os próximos vencimentos">
              <UpcomingServerBlock workspaceId={workspaceId} />
            </BlockBoundary>
          </Suspense>
        </div>

        <div className="order-4 lg:col-span-7">
          <Suspense fallback={<DashboardSkeleton lines={7} />}>
            <BlockBoundary label="o gráfico de categorias">
              <CategoryBlock
                month={month}
                workspaceId={workspaceId}
                cardBasis={cardBasis}
              />
            </BlockBoundary>
          </Suspense>
        </div>

        <div className="order-5 lg:col-span-4">
          <Suspense fallback={<DashboardSkeleton lines={4} />}>
            <BlockBoundary label="os orçamentos">
              <BudgetsBlock month={month} workspaceId={workspaceId} />
            </BlockBoundary>
          </Suspense>
        </div>

        <div className="order-6 lg:col-span-3">
          <Suspense fallback={<DashboardSkeleton lines={5} />}>
            <BlockBoundary label="os cartões">
              <CardsBlock workspaceId={workspaceId} />
            </BlockBoundary>
          </Suspense>
        </div>

        <div className="order-7 lg:col-span-5">
          <Suspense fallback={<DashboardSkeleton lines={6} />}>
            <BlockBoundary label="a evolução mensal">
              <EvolutionBlock
                month={month}
                workspaceId={workspaceId}
                cardBasis={cardBasis}
              />
            </BlockBoundary>
          </Suspense>
        </div>

        {/* Etapa 6: previsão de saldo. */}
        <div className="order-8 lg:col-span-5">
          <Suspense fallback={<DashboardSkeleton lines={4} />}>
            <BlockBoundary label="a previsão">
              <ForecastBlock userId={user.id} workspaceId={workspaceId} />
            </BlockBoundary>
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function BalanceBlock({
  workspaceId,
  month,
}: {
  workspaceId: string;
  month: string;
}) {
  const data = await getDashboardBalance(workspaceId);
  const projection = getMonthProjection(workspaceId, month);

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <EntityTile kind="conta" entity={{ nome: "Contas" }} size="xs" />
          Saldo total em contas
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div>
          <p className="tabular truncate text-[28px] font-semibold leading-[34px]">
            {formatCurrency(data.total)}
          </p>
          <p className="text-xs text-muted-foreground">
            em {formatDate(data.asOf)}.
          </p>
        </div>
        <dl className="space-y-1 text-xs text-muted-foreground">
          <div className="flex justify-between gap-2">
            <dt>
              {projection.modo === "realizado" ? "Fechamento" : "Previsto"} até
              o fim do mês (escopo total)
            </dt>
            <dd className="tabular text-on-surface">
              {formatCurrency(projection.saldo)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Operacional</dt>
            <dd className="tabular">{formatCurrency(data.operational)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Investimentos</dt>
            <dd className="tabular">{formatCurrency(data.investments)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Fatura atual / em aberto</dt>
            <dd
              className={cn(
                "tabular",
                // Dívida é alerta (âmbar); zero fica neutro.
                data.currentInvoiceDebt > 0 ? "text-amber" : undefined,
              )}
            >
              {formatCurrency(data.currentInvoiceDebt)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Parcelas futuras (compras feitas)</dt>
            <dd
              className={cn(
                "tabular",
                data.futureInstallmentsDebt > 0 ? "text-amber" : undefined,
              )}
            >
              {formatCurrency(data.futureInstallmentsDebt)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Compras futuras (fora da dívida)</dt>
            <dd className="tabular">{formatCurrency(data.futureCardDebt)}</dd>
          </div>
          <div className="flex justify-between gap-2 border-t border-border/70 pt-1">
            <dt className="font-medium text-on-surface">Patrimônio líquido</dt>
            <dd className="tabular font-semibold text-on-surface">
              {formatCurrency(data.netWorth)}
            </dd>
          </div>
        </dl>
        <NumberSource
          title="De onde vem o saldo total?"
          description="Escopo total: contas operacionais + investimentos. Compras no cartão não entram no saldo das contas."
          total={data.total}
          items={[
            {
              label: "Contas operacionais",
              value: data.operational,
              href: "/contas",
            },
            {
              label: "Contas de investimento",
              value: data.investments,
              href: "/contas",
            },
          ]}
          formula={`Saldo inicial + lançamentos pagos até ${formatDate(data.asOf)} (compras no cartão ficam de fora).`}
          note={`${projection.modo === "realizado" ? "Fechamento" : "Previsão"} até ${formatDate(projection.fim)}: ${formatCurrency(projection.saldo)}. Patrimônio líquido = saldo total − dívida atual do cartão (${formatCurrency(data.currentCardDebt)}), que inclui parcelas futuras de compras já feitas.`}
          triggerClassName="w-full justify-start"
        />
        <Button asChild variant="outline" size="sm" className="h-11 w-full max-sm:h-12 sm:h-9">
          <Link href="/contas">
            Ver contas
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function Variation({
  value,
  invert = false,
}: {
  value: number | null;
  invert?: boolean;
}) {
  // Sem base de comparação, o percentual não diz nada: some por completo.
  if (value === null || !shouldShowVariation(value)) return null;
  const positive = value >= 0;
  const good = invert ? !positive : positive;
  return (
    <span
      className={
        good
          ? "inline-flex items-center gap-0.5 text-xs font-medium text-success"
          : "inline-flex items-center gap-0.5 text-xs font-medium text-destructive"
      }
    >
      {positive ? (
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {Math.abs(value).toFixed(1)}%
    </span>
  );
}

async function MonthBlock({
  month,
  workspaceId,
  cardBasis,
}: {
  month: string;
  workspaceId: string;
  cardBasis: "caixa" | "competencia";
}) {
  const data = await getDashboardMonth(workspaceId, month, cardBasis);
  const { expenseVariation, incomeVariation, result } = data;
  const ratio = monthRatio(result.receitas, result.despesas);
  const semMovimento = result.receitas === 0 && result.despesas === 0;

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="text-sm">
          Receitas × despesas
          <span className="ml-2 rounded border border-grout bg-forest-high px-1.5 py-0.5 label-caps text-primary">
            {CARD_BASIS_LABELS[cardBasis]}
          </span>
        </CardTitle>
        <NumberSource
          title="De onde vem o resultado do mês?"
          description={`Base ${CARD_BASIS_LABELS[cardBasis].toLowerCase()}: ${CARD_BASIS_HELP[cardBasis]}`}
          total={result.receitas - result.despesas}
          items={[
            ...result.breakdown.receita,
            ...result.breakdown.despesa.map((item) => ({
              ...item,
              value: -item.value,
            })),
          ]}
          formula="Receitas − despesas do mês, sem contar transferências entre contas próprias."
          note="Gastos por categoria usam sempre a competência (data da compra) e são exibidos separadamente."
          triggerClassName="px-0"
        />
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative min-w-0 overflow-hidden rounded-lg border border-grout bg-forest-container/60 p-3 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
            <span className="absolute inset-x-0 top-0 h-1 bg-income-accent" aria-hidden="true" />
            <p className="text-xs text-muted-foreground">Receitas</p>
            <p
              className={cn(
                "tabular truncate text-lg font-semibold",
                amountClassFor(result.receitas),
              )}
            >
              {formatCurrency(result.receitas)}
            </p>
            <Variation value={incomeVariation} />
          </div>
          <div className="relative min-w-0 overflow-hidden rounded-lg border border-grout bg-forest-container/60 p-3 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
            <span className="absolute inset-x-0 top-0 h-1 bg-expense-accent" aria-hidden="true" />
            <p className="text-xs text-muted-foreground">Despesas</p>
            <p
              className={cn(
                "tabular truncate text-lg font-semibold",
                amountClassFor(result.despesas, "negative"),
              )}
            >
              {formatCurrency(result.despesas)}
            </p>
            <Variation value={expenseVariation} invert />
          </div>
          <div className="relative col-span-1 min-w-0 overflow-hidden rounded-lg border border-grout bg-forest-container/60 p-3 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 sm:col-span-1">
            <span
              className={cn(
                "absolute inset-x-0 top-0 h-1",
                result.saldo >= 0 ? "bg-result-accent" : "bg-destructive",
              )}
              aria-hidden="true"
            />
            <p className="text-xs text-muted-foreground">Resultado do mês</p>
            <p
              className={cn(
                "tabular truncate text-lg font-semibold",
                // O resultado positivo é verde; zero fica neutro e negativo vermelho.
                result.saldo === 0
                  ? undefined
                  : result.saldo > 0
                    ? "text-result-accent"
                    : "text-destructive",
              )}
            >
              {formatCurrency(result.saldo)}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              mês anterior: {formatCurrency(data.previousResult.saldo)}
            </p>
          </div>
        </div>

        {semMovimento ? (
          <p className="mt-auto flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-grout p-3 text-xs text-muted-foreground max-sm:rounded-none max-sm:border-0 max-sm:p-0">
            Nenhum movimento neste mês.
            <Link
              href={`/lancamentos?novo=1&mes=${month}`}
              className="font-medium text-primary hover:underline"
            >
              Lançar agora
            </Link>
          </p>
        ) : (
          <div className="mt-auto rounded-lg border border-grout bg-forest-container/50 p-3 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="label-caps text-outline">
                Comprometimento da receita
              </span>
              <span
                className={cn(
                  "tabular text-sm font-semibold",
                  ratio.excedeu ? "text-destructive" : "text-result-accent",
                )}
              >
                {ratio.comprometidoPct.toFixed(1)}%
              </span>
            </div>
            <div
              role="img"
              aria-label={`Receitas ${Math.round(ratio.receitaShare * 100)}% e despesas ${Math.round(
                ratio.despesaShare * 100,
              )}% do total`}
              className="mt-2 flex h-2 overflow-hidden rounded-full border border-grout/60 bg-forest-highest"
            >
              <span
                className="h-full bg-income-accent"
                style={{ width: `${ratio.receitaShare * 100}%` }}
              />
              <span
                className="h-full bg-expense-accent"
                style={{ width: `${ratio.despesaShare * 100}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {ratio.excedeu ? (
                <>
                  Despesas superam receitas em{" "}
                  <span className="tabular font-medium text-destructive">
                    {formatCurrency(Math.abs(ratio.economia))}
                  </span>
                  .
                </>
              ) : (
                <>
                  Economia do mês:{" "}
                  <span className="tabular font-medium text-result-accent">
                    {formatCurrency(ratio.economia)}
                  </span>
                  .
                </>
              )}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function dashboardReportFilters(month: string): ReportFilters {
  const range = monthRange(month);
  return {
    aba: "categoria",
    periodo: "mes",
    tipo: "despesa",
    mes: month,
    de: null,
    ate: null,
    contas: [],
    cartoes: [],
    categorias: [],
    tags: [],
    onlyPaid: false,
    range: { from: range.start, to: range.end },
  };
}

async function CategoryBlock({
  month,
  workspaceId,
  cardBasis,
}: {
  month: string;
  workspaceId: string;
  cardBasis: "caixa" | "competencia";
}) {
  const data = await getDashboardMonth(workspaceId, month, cardBasis);
  const base = dashboardReportFilters(month);
  const categories = data.categories.map((category) => ({
    ...category,
    href:
      category.others || category.id === "sem-categoria"
        ? undefined
        : reportTransactionsHref(base, { categoriaId: category.id }),
  }));

  return (
    <Card className="h-full">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-2">
        <CardTitle className="text-sm">
          Gastos por categoria
          <span className="ml-2 rounded border border-grout bg-forest-high px-1.5 py-0.5 label-caps text-primary">
            por competência
          </span>
        </CardTitle>
        <div className="flex items-center gap-1">
          <NumberSource
            title="De onde vêm os gastos por categoria?"
            description="Gastos por categoria são sempre por competência: a compra no cartão conta na data da compra."
            total={data.categoryReport.total}
            items={categories.map((category) => ({
              label: category.nome,
              value: category.total,
              href: category.href,
            }))}
            formula="Soma das despesas de conta e compras no cartão na data da compra; estornos no cartão abatem."
            note="Não mistura pagamento de fatura com a compra: o pagamento é transferência e não entra aqui."
            triggerClassName="px-0"
          />
          <Button asChild variant="ghost" size="sm" className="h-9 max-sm:min-h-12">
            <Link href={`/relatorios?periodo=mes&mes=${month}&tipo=despesa&aba=categoria`}>
              Relatório
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <CategoryDonut categories={categories} total={data.categoryReport.total} />
      </CardContent>
    </Card>
  );
}

async function EvolutionBlock({
  month,
  workspaceId,
  cardBasis,
}: {
  month: string;
  workspaceId: string;
  cardBasis: "caixa" | "competencia";
}) {
  const data = await getDashboardMonth(workspaceId, month, cardBasis);

  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm">
          Evolução mensal
          <span className="ml-2 rounded border border-grout bg-forest-high px-1.5 py-0.5 label-caps text-primary">
            {CARD_BASIS_LABELS[cardBasis]}
          </span>
        </CardTitle>
        <NumberSource
          title="De onde vem a evolução mensal?"
          description={`Resultado de cada mês na base ${CARD_BASIS_LABELS[cardBasis].toLowerCase()}.`}
          total={data.series6.reduce((sum, point) => sum + point.saldo, 0)}
          items={data.series6.map((point) => ({
            label: formatMonthTitle(point.mes),
            value: point.saldo,
            hint: `${formatCurrency(point.receitas)} − ${formatCurrency(point.despesas)}`,
            href: `/?mes=${point.mes}`,
          }))}
          formula="Soma do resultado dos últimos 6 meses: receitas − despesas."
          triggerClassName="px-0"
        />
      </CardHeader>
      <CardContent>
        <EvolutionChart series6={data.series6} series12={data.series12} />
      </CardContent>
    </Card>
  );
}

async function UpcomingServerBlock({ workspaceId }: { workspaceId: string }) {
  const data = await getDashboardUpcoming(workspaceId);
  const today = todayISO();
  const invoices = data.invoices.map((invoice) => ({
    id: invoice.id,
    cartaoId: invoice.cartaoId,
    cartaoNome: invoice.cartaoNome,
    cartaoCor: invoice.cartaoCor,
    cartaoIcone: invoice.cartaoIcone,
    faturaChave: invoice.faturaChave,
    vencimento: invoice.vencimento,
    restante: invoice.restante,
    dueInDays: Math.round(
      (new Date(`${invoice.vencimento}T12:00:00Z`).getTime() -
        new Date(`${today}T12:00:00Z`).getTime()) /
        86_400_000,
    ),
  }));

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Próximos vencimentos</CardTitle>
      </CardHeader>
      <CardContent>
        <UpcomingBlock expenses={data.expenses} invoices={invoices} />
      </CardContent>
    </Card>
  );
}

async function CardsBlock({ workspaceId }: { workspaceId: string }) {
  const cards = await getDashboardCards(workspaceId);

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <EntityTile kind="cartao" size="xs" />
          Cartões
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {cards.length === 0 ? (
          <div className="space-y-2 text-xs text-muted-foreground">
            <p>Nenhum cartão cadastrado.</p>
            <Button asChild variant="outline" size="sm" className="h-11 w-full max-sm:h-12 sm:h-9">
              <Link href="/cartoes">Cadastrar cartão</Link>
            </Button>
          </div>
        ) : (
          cards.slice(0, 3).map((card) => {
            const ratio =
              card.limite > 0 ? card.limiteUsado / card.limite : 0;
            const toneText =
              ratio >= 1
                ? "text-destructive"
                : ratio >= 0.8
                  ? "text-warning"
                  : "text-muted-foreground";
            return (
              <Link
                key={card.id}
                href={`/cartoes/${card.id}?fatura=${card.currentInvoice.chave}`}
                className="block space-y-1.5 rounded-lg border border-grout p-2.5 transition-colors hover:bg-forest-container/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <EntityTile
                      kind="cartao"
                      entity={{
                        id: card.id,
                        nome: card.nome,
                        cor: card.cor,
                        icone: card.icone,
                      }}
                      size="xs"
                    />
                    <span className="truncate text-xs font-medium">{card.nome}</span>
                  </span>
                  <Badge variant={card.currentInvoice.status === "paga" ? "success" : "secondary"}>
                    {card.currentInvoice.status}
                  </Badge>
                </div>
                <p
                  className={cn(
                    "tabular text-sm font-semibold",
                    amountClassFor(card.currentInvoice.restante),
                  )}
                >
                  {formatCurrency(card.currentInvoice.restante)}
                </p>
                <p className="text-xs text-muted-foreground">
                  vence {formatDate(card.currentInvoice.vencimento)}
                </p>
                <BudgetProgress
                  gasto={card.limiteUsado}
                  limite={card.limite}
                  size="sm"
                  label={`Limite usado do cartão ${card.nome} (inclui parcelas futuras)`}
                />
                <p className={`text-xs ${toneText}`}>
                  {ratio >= 0.8
                    ? `Limite em ${Math.round(ratio * 100)}%`
                    : `${formatCurrency(card.disponivel)} disponível`}
                </p>
              </Link>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

async function ForecastBlock({
  userId,
  workspaceId,
}: {
  userId: string;
  workspaceId: string;
}) {
  const data = getForecastData(workspaceId, userId);
  return <ForecastMiniCard data={data} />;
}

async function BudgetsBlock({
  month,
  workspaceId,
}: {
  month: string;
  workspaceId: string;
}) {
  const budgets = listBudgetCycleDetails(workspaceId, month).map(
    (detail) => detail.resumo,
  );

  return (
    <BudgetCycleOverview
      ciclo={month}
      budgets={budgets}
      className="h-full"
    />
  );
}

