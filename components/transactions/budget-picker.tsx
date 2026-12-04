"use client";

import { useState } from "react";
import { ArrowRight, Check, ChevronDown, X } from "lucide-react";
import { EntityTile } from "@/components/entity-tile";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/form-feedback";
import { CurrencyInput } from "@/components/currency-input";
import { NativeSelect } from "@/components/ui/native-select";
import type { BudgetCycleOption, BudgetOption } from "@/lib/actions/budgets";
import type { BudgetSplit } from "@/lib/db/schema";
import { formatCurrency, formatDate, formatMonthTitle } from "@/lib/format";
import { MAX_RATEIO_ITEMS } from "@/lib/finance/budget-split";
import { cn } from "@/lib/utils";

/**
 * Escolha do orçamento de um lançamento, de cima para baixo:
 * 1. ciclo (define o que está disponível);
 * 2. orçamento — um único card sugerido, com troca;
 * 3. opções avançadas (dividir / não usar), discretas;
 * 4. nota de parcelas, só quando parcelada.
 *
 * Valor e cálculos vêm prontos do formulário: aqui só há escolha.
 */

type BudgetPickerProps = {
  /** Os três ciclos com data real, disponibilidade e motivo. */
  ciclos: BudgetCycleOption[];
  deslocamento: number;
  onDeslocamento: (deslocamento: number) => void;
  /** Orçamentos do ciclo escolhido. */
  options: BudgetOption[];
  /** Orçamento escolhido por "Trocar"; `null` usa o sugerido. */
  escolhidoId: string | null;
  onEscolher: (budgetId: string | null) => void;
  /** Sugestão pela categoria (pode não estar em `options`). */
  sugerido: BudgetOption | null;
  /** "Não usar orçamento" está ativo. */
  semOrcamento: boolean;
  /** Foi escolhido pelo usuário (mostra o estado neutro com desfazer). */
  semOrcamentoExplicito: boolean;
  onSemOrcamento: (ativo: boolean) => void;
  /** Divisão entre orçamentos. */
  rateio: BudgetSplit[];
  onRateio: (rateio: BudgetSplit[]) => void;
  rateioError: string | null;
  valor: number;
  totalDoRateio: number;
  restanteSemOrcamento: number;
  /** Compra parcelada: a nota só aparece nesse caso. */
  parcelada: boolean;
  /** Nenhum orçamento ativo no ciclo escolhido. */
  vazio: boolean;
  /** Ação do estado vazio (ir para um ciclo com orçamento). */
  onUsarOutroCiclo: (() => void) | null;
  /** Rótulo dessa ação (ex.: "Usar próximo ciclo"). */
  acaoOutroCiclo: string | null;
};

function rotuloDoCiclo(deslocamento: number): string {
  return deslocamento === -1
    ? "Anterior"
    : deslocamento === 1
      ? "Próximo"
      : "Atual";
}

function intervaloDoCiclo(ciclo: BudgetCycleOption): string {
  const inicio = formatDate(ciclo.inicio).slice(0, 5);
  const fim = formatDate(ciclo.fim).slice(0, 5);
  return `${formatMonthTitle(ciclo.ciclo)} · ${inicio} a ${fim}`;
}

export function BudgetPicker({
  ciclos,
  deslocamento,
  onDeslocamento,
  options,
  escolhidoId,
  onEscolher,
  sugerido,
  semOrcamento,
  semOrcamentoExplicito,
  onSemOrcamento,
  rateio,
  onRateio,
  rateioError,
  valor,
  totalDoRateio,
  restanteSemOrcamento,
  parcelada,
  vazio,
  onUsarOutroCiclo,
  acaoOutroCiclo,
}: BudgetPickerProps) {
  const [trocando, setTrocando] = useState(false);
  const temRateio = rateio.length > 0;
  const cicloAtual = ciclos.find((item) => item.deslocamento === deslocamento);
  const manual = escolhidoId
    ? (options.find((budget) => budget.id === escolhidoId) ?? null)
    : null;
  const principal = semOrcamento ? null : (manual ?? sugerido);
  const restanteApos =
    principal && valor > 0
      ? Math.max(0, principal.restante - valor)
      : (principal?.restante ?? null);

  function voltarAoSugerido() {
    onRateio([]);
    onSemOrcamento(false);
    onEscolher(null);
    setTrocando(false);
  }

  return (
    <div className="space-y-4">
      {/* 1. Ciclo primeiro: define os orçamentos disponíveis. */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          Em qual ciclo essa compra entra?
        </p>
        <div
          role="group"
          aria-label="Ciclo do orçamento"
          className="grid grid-cols-3 gap-1.5"
        >
          {ciclos.map((ciclo) => {
            const ativo = deslocamento === ciclo.deslocamento;
            return (
              <button
                key={ciclo.deslocamento}
                type="button"
                disabled={!ciclo.disponivel}
                aria-pressed={ativo}
                onClick={() => onDeslocamento(ciclo.deslocamento)}
                className={cn(
                  "min-h-12 rounded-md border px-2 py-1 text-center text-xs font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  ativo && ciclo.disponivel
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : ciclo.disponivel
                      ? "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
                      : "cursor-not-allowed border-border/60 text-muted-foreground/60",
                )}
              >
                <span className="block">{rotuloDoCiclo(ciclo.deslocamento)}</span>
                {!ciclo.disponivel && ciclo.motivo && (
                  <span className="block text-xs font-normal">
                    {ciclo.motivo}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {cicloAtual && (
          <p className="text-xs text-muted-foreground">
            {intervaloDoCiclo(cicloAtual)}
          </p>
        )}
      </div>

      {vazio ? (
        /* 4. Estado vazio com ação. */
        <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
          <p className="text-sm">Nenhum orçamento ativo neste ciclo.</p>
          {onUsarOutroCiclo && acaoOutroCiclo && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onUsarOutroCiclo}
              className="w-full"
            >
              {acaoOutroCiclo}
            </Button>
          )}
        </div>
      ) : temRateio ? (
        /* 3a. Divisão ocupa o lugar do card único: lista plana, sem card
           dentro de card. */
        <div className="space-y-2">
          <div className="divide-y divide-border border-y border-border">
            {rateio.map((parte, index) => {
              const budget = options.find(
                (option) => option.id === parte.budgetId,
              );
              const depois = budget
                ? Math.max(0, budget.restante - parte.valor)
                : null;
              return (
                <div key={`${parte.budgetId}-${index}`} className="space-y-2 py-3">
                  <div className="flex items-center gap-2">
                    <EntityTile
                      kind="orcamento"
                      entity={{
                        id: budget?.id,
                        nome: budget?.nome,
                        cor: budget?.cor,
                        icone: budget?.icone,
                      }}
                      size="sm"
                    />
                    <NativeSelect
                      aria-label={`Orçamento da parte ${index + 1}`}
                      className="h-10 min-w-0 flex-1"
                      value={parte.budgetId}
                      onChange={(event) =>
                        onRateio(
                          rateio.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, budgetId: event.target.value }
                              : item,
                          ),
                        )
                      }
                    >
                      {options.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.nome}
                        </option>
                      ))}
                    </NativeSelect>
                    {rateio.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          onRateio(
                            rateio.filter((_, itemIndex) => itemIndex !== index),
                          )
                        }
                        aria-label={`Remover a parte ${index + 1}`}
                        title="Remover esta parte"
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                    <div className="w-full min-w-0 space-y-1 sm:w-auto sm:flex-1">
                      <label
                        htmlFor={`rateio-valor-${index}`}
                        className="block text-xs text-muted-foreground"
                      >
                        Valor da parte {index + 1}
                      </label>
                      <CurrencyInput
                        id={`rateio-valor-${index}`}
                        value={parte.valor}
                        onChange={(cents) =>
                          onRateio(
                            rateio.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, valor: cents }
                                : item,
                            ),
                          )
                        }
                        aria-invalid={Boolean(rateioError)}
                      />
                    </div>
                    {depois !== null && budget && budget.restante > 0 && (
                      <p className="shrink-0 pb-1 text-right text-xs text-muted-foreground">
                        <span className="tabular">
                          {formatCurrency(budget.restante)}
                        </span>
                        <ArrowRight
                          className="mx-1 inline h-3 w-3"
                          aria-hidden="true"
                        />
                        <span className="tabular font-medium text-foreground">
                          {formatCurrency(depois)}
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              {totalDoRateio > valor
                ? `Passa do valor em ${formatCurrency(totalDoRateio - valor)}`
                : restanteSemOrcamento > 0
                  ? `Fora dos orçamentos: ${formatCurrency(restanteSemOrcamento)}`
                  : "Valor todo distribuído"}
            </span>
            <button
              type="button"
              onClick={() =>
                onRateio([
                  ...rateio,
                  {
                    budgetId:
                      options.find(
                        (option) =>
                          !rateio.some((parte) => parte.budgetId === option.id),
                      )?.id ?? "",
                    valor: restanteSemOrcamento,
                  },
                ])
              }
              disabled={
                rateio.length >= MAX_RATEIO_ITEMS ||
                rateio.length >= options.length ||
                restanteSemOrcamento <= 0
              }
              className="min-h-11 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
            >
              + Dividir com outro orçamento
            </button>
          </div>
          {rateioError && <FieldError message={rateioError} />}
          {parcelada && (
            <p className="text-xs text-muted-foreground">
              A divisão se repete em cada parcela.
            </p>
          )}
          <button
            type="button"
            onClick={voltarAoSugerido}
            className="min-h-11 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Voltar ao orçamento sugerido
          </button>
        </div>

      ) : semOrcamento && semOrcamentoExplicito ? (
        /* 3b. Estado neutro de "sem orçamento", com desfazer. */
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-sm text-muted-foreground">
            Esta compra não vai consumir nenhum orçamento.
          </p>
          <button
            type="button"
            onClick={() => {
              onSemOrcamento(false);
              setTrocando(false);
            }}
            className="min-h-11 shrink-0 text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Usar orçamento
          </button>
        </div>
      ) : principal ? (
        /* 2. Card único, com o impacto do valor. */
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-3">
          <div className="flex items-start gap-3">
            <EntityTile
              kind="orcamento"
              entity={{
                id: principal.id,
                nome: principal.nome,
                cor: principal.cor,
                icone: principal.icone,
              }}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{principal.nome}</p>
              <p className="text-xs text-muted-foreground">
                {manual ? "Escolhido por você" : "Sugerido pela categoria"}
              </p>
              {restanteApos !== null && (
                <p className="mt-1 tabular text-xs text-muted-foreground">
                  {formatCurrency(principal.restante)}
                  <ArrowRight
                    className="mx-1 inline h-3 w-3"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-foreground">
                    {formatCurrency(restanteApos)}
                  </span>
                </p>
              )}
              {parcelada && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Vale para todas as parcelas.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setTrocando((current) => !current)}
              aria-expanded={trocando}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md border border-border px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Trocar
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  trocando && "rotate-180",
                )}
                aria-hidden="true"
              />
            </button>
          </div>

          {trocando && (
            <ul className="mt-2 space-y-1 border-t border-border pt-2">
              {options.map((budget) => {
                const selecionado = budget.id === principal.id;
                return (
                  <li key={budget.id}>
                    <button
                      type="button"
                      aria-pressed={selecionado}
                      onClick={() => {
                        onEscolher(budget.id);
                        setTrocando(false);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selecionado ? "bg-primary/10" : "hover:bg-accent",
                      )}
                    >
                      <EntityTile
                        kind="orcamento"
                        entity={{
                          id: budget.id,
                          nome: budget.nome,
                          cor: budget.cor,
                          icone: budget.icone,
                        }}
                        size="sm"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">
                          {budget.nome}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          restam {formatCurrency(budget.restante)}
                        </span>
                      </span>
                      {selecionado && (
                        <Check
                          className="h-4 w-4 shrink-0 text-primary"
                          aria-label="Selecionado"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : options.length > 0 ? (
        /* Sem sugestão pela categoria, mas há orçamento no ciclo: escolher. */
        <div className="rounded-lg border border-border p-3">
          <p className="text-sm font-medium">Escolha o orçamento</p>
          <p className="text-xs text-muted-foreground">
            Nenhum orçamento é sugerido para esta categoria.
          </p>
          {parcelada && (
            <p className="mt-1 text-xs text-muted-foreground">
              Vale para todas as parcelas.
            </p>
          )}
          <ul className="mt-2 space-y-1">
            {options.map((budget) => (
              <li key={budget.id}>
                <button
                  type="button"
                  aria-pressed={budget.id === escolhidoId}
                  onClick={() => onEscolher(budget.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    budget.id === escolhidoId ? "bg-primary/10" : "hover:bg-accent",
                  )}
                >
                  <EntityTile
                    kind="orcamento"
                    entity={{
                      id: budget.id,
                      nome: budget.nome,
                      cor: budget.cor,
                      icone: budget.icone,
                    }}
                    size="sm"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {budget.nome}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      restam{" "}
                      {formatCurrency(
                        valor > 0
                          ? Math.max(0, budget.restante - valor)
                          : budget.restante,
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        /* Nenhum orçamento na data/ciclo: aviso com ação, nunca só texto. */
        <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
          <p className="text-sm">Nenhum orçamento ativo neste ciclo.</p>
          {onUsarOutroCiclo && acaoOutroCiclo && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onUsarOutroCiclo}
              className="w-full"
            >
              {acaoOutroCiclo}
            </Button>
          )}
        </div>
      )}

      {/* 3. Opções avançadas: texto discreto, nunca botão de mesmo peso. */}
      {!temRateio && !semOrcamento && !vazio && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <button
            type="button"
            onClick={() => {
              onRateio([
                { budgetId: (principal ?? options[0])?.id ?? "", valor },
              ]);
              setTrocando(false);
            }}
            disabled={options.length === 0}
            className="min-h-11 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            Dividir entre orçamentos
          </button>
          <button
            type="button"
            onClick={() => {
              onSemOrcamento(true);
              setTrocando(false);
            }}
            className="min-h-11 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Não usar orçamento
          </button>
        </div>
      )}
    </div>
  );
}
