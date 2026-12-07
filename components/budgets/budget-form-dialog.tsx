"use client";

import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { MonthPicker } from "@/components/calendar/month-picker";
import { ColorPicker } from "@/components/color-picker";
import { IconPicker } from "@/components/icon-picker";
import { CurrencyInput } from "@/components/currency-input";
import { FieldError, FormError } from "@/components/form-feedback";
import type {
  BudgetFormData,
  BudgetWithCategories,
} from "@/lib/db/queries/budgets";
import {
  createBudgetSchema,
  type BudgetFormValues,
} from "@/lib/validation/budgets";
import {
  opcaoDeSobraVisivel,
  podeRealocar,
  previaDoCiclo,
} from "@/lib/finance/budget-form-display";
import { formatDate } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { EntityTile } from "@/components/entity-tile";
import { cn } from "@/lib/utils";
import { BudgetCategoryField } from "./budget-category-field";
import { BUDGET_PERIODICIDADE_OPTIONS } from "./budget-period";

type BudgetFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  budget: BudgetWithCategories | null;
  formData: BudgetFormData;
  ciclo: string;
  onSubmit: (
    values: BudgetFormValues,
    relevantChange: boolean,
  ) => Promise<{ ok: boolean; error?: string }>;
};

function defaultValues(
  budget: BudgetWithCategories | null,
  formData: BudgetFormData,
  ciclo: string,
): BudgetFormValues {
  if (budget) {
    return {
      nome: budget.nome,
      valorPadrao: budget.valorPadrao,
      diaFechamento: budget.diaFechamento,
      periodicidadeMeses: budget.periodicidadeMeses,
      baseValorPeriodo: budget.baseValorPeriodo,
      antecedenciaCiclos: budget.antecedenciaCiclos === 1 ? 1 : 0,
      origens: budget.origens,
      sobraPolicy: budget.sobraPolicy,
      sobraDestinoBudgetId: budget.sobraDestinoBudgetId,
      sobraApenasAoFechar: budget.sobraApenasAoFechar,
      cartaoId: budget.cartaoId,
      categoriaIds: budget.categories.map((category) => category.id),
      contaId: budget.contaId,
      cor: budget.cor,
      icone: budget.icone as BudgetFormValues["icone"],
      dataInicio: budget.dataInicio,
      dataFim: budget.dataFim,
    };
  }

  return {
    nome: "",
    // Sem valor pré-preenchido: o campo nasce vazio (`emptyWhenZero`).
    valorPadrao: 0,
    diaFechamento: 1,
    periodicidadeMeses: 1,
    baseValorPeriodo: "total",
    antecedenciaCiclos: 0,
    origens: "todas",
    sobraPolicy: "liberar",
    sobraDestinoBudgetId: null,
    sobraApenasAoFechar: false,
    cartaoId: null,
    categoriaIds: [],
    contaId: formData.defaultAccountId,
    cor: "#34d399",
    icone: "Target",
    dataInicio: ciclo,
    dataFim: null,
  };
}

function relevantChange(
  budget: BudgetWithCategories,
  values: BudgetFormValues,
): boolean {
  if (budget.valorPadrao !== values.valorPadrao) return true;
  if (budget.diaFechamento !== values.diaFechamento) return true;
  if (budget.periodicidadeMeses !== values.periodicidadeMeses) return true;
  if (budget.baseValorPeriodo !== values.baseValorPeriodo) return true;
  if (budget.dataInicio !== values.dataInicio) return true;
  if ((budget.dataFim ?? null) !== (values.dataFim ?? null)) return true;
  if ((budget.cartaoId ?? null) !== (values.cartaoId ?? null)) return true;
  if (budget.origens !== values.origens) return true;
  if ((budget.sobraPolicy ?? "liberar") !== (values.sobraPolicy ?? "liberar")) {
    return true;
  }
  if (
    (budget.sobraApenasAoFechar ?? false) !==
    (values.sobraApenasAoFechar ?? false)
  ) {
    return true;
  }
  if (
    (budget.sobraDestinoBudgetId ?? null) !==
    (values.sobraDestinoBudgetId ?? null)
  ) {
    return true;
  }

  const before = budget.categories.map((category) => category.id).sort();
  const after = [...values.categoriaIds].sort();
  return (
    before.length !== after.length ||
    before.some((id, index) => id !== after[index])
  );
}

/** Rótulo de campo, no mesmo peso em toda a tela. */
function CampoLabel({
  htmlFor,
  children,
}: {
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
      {children}
    </Label>
  );
}

/** Um campo com rótulo; mantém altura e alinhamento iguais na grade. */
function Campo({
  htmlFor,
  rotulo,
  ajuda,
  erro,
  className,
  children,
}: {
  htmlFor?: string;
  rotulo: string;
  ajuda?: React.ReactNode;
  erro?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <CampoLabel htmlFor={htmlFor}>{rotulo}</CampoLabel>
      {children}
      {ajuda && <p className="text-xs text-muted-foreground">{ajuda}</p>}
      <FieldError message={erro} />
    </div>
  );
}

/**
 * Interruptor com a linha inteira como alvo. O Radix renderiza um `<button>`,
 * então `<label>` não aciona; o texto acessível vem de `aria-labelledby`.
 */
function LinhaDeSwitch({
  id,
  rotulo,
  className,
  children,
}: {
  id: string;
  rotulo: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 items-end", className)}>
      <div className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-input bg-surface-lowest px-3 max-sm:min-h-12">
        <span id={`${id}-rotulo`} className="min-w-0 flex-1 text-xs">
          {rotulo}
        </span>
        {children}
      </div>
    </div>
  );
}

export function BudgetFormDialog({
  open,
  onOpenChange,
  budget,
  formData,
  ciclo,
  onSubmit,
}: BudgetFormDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [aparenciaOpen, setAparenciaOpen] = useState(false);

  const form = useForm<BudgetFormValues>({
    resolver: zodResolver(createBudgetSchema) as Resolver<BudgetFormValues>,
    defaultValues: defaultValues(budget, formData, ciclo),
  });
  const { control, register, handleSubmit, reset, watch, formState } = form;
  const categoriaIds = watch("categoriaIds");
  const cor = watch("cor");
  const icone = watch("icone");
  const periodicidadeMeses = watch("periodicidadeMeses");
  const sobraPolicy = watch("sobraPolicy");
  const diaFechamento = watch("diaFechamento");
  const dataInicio = watch("dataInicio");
  const dataFim = watch("dataFim");

  const destinations = useMemo(
    () =>
      formData.activeBudgets.filter((item) => item.budgetId !== budget?.id),
    [formData.activeBudgets, budget?.id],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAparenciaOpen(false);
    reset(defaultValues(budget, formData, ciclo));
  }, [open, budget, formData, ciclo, reset]);

  async function submit(values: BudgetFormValues) {
    setError(null);
    const result = await onSubmit(
      values,
      budget ? relevantChange(budget, values) : true,
    );
    if (!result.ok) {
      setError(result.error ?? "Não foi possível salvar o orçamento.");
      return;
    }
    onOpenChange(false);
  }

  const previa = previaDoCiclo(diaFechamento, todayISO());
  const visivel = opcaoDeSobraVisivel(sobraPolicy);
  const podePassarAdiante = podeRealocar(destinations.length);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="form"
        className="max-h-[var(--verde-sheet-max-h,92dvh)] overflow-hidden p-0 sm:max-h-[90dvh]"
      >
        <form
          onSubmit={handleSubmit(submit)}
          /*
           * Foco deste formulário: um anel de 2px do token. O global aplica
           * ring + ring-offset (dois anéis); aqui o offset é zerado para ficar
           * um só, sem mudar o estilo global.
           */
          className="flex max-h-[var(--verde-sheet-max-h,92dvh)] min-h-0 flex-col overflow-hidden [&_*:focus-visible]:ring-offset-0 sm:max-h-[90dvh]"
        >
          <div className="flex justify-center pt-2 sm:hidden">
            <span className="h-1 w-10 rounded-full bg-border" />
          </div>

          <DialogHeader className="border-b border-border px-4 py-3 pr-12 sm:px-5">
            <DialogTitle className="text-base sm:text-lg">
              {budget ? "Editar orçamento" : "Novo orçamento"}
            </DialogTitle>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:space-y-4 sm:p-5">
            <FormError message={error} />

            {/* Identidade: pastilha + nome */}
            <div className="flex items-start gap-3">
              <Popover open={aparenciaOpen} onOpenChange={setAparenciaOpen}>
                <PopoverAnchor asChild>
                  <button
                    type="button"
                    onClick={() => setAparenciaOpen((current) => !current)}
                    aria-haspopup="dialog"
                    aria-expanded={aparenciaOpen}
                    aria-label="Escolher cor e ícone"
                    className="shrink-0 rounded-[12px] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <EntityTile
                      kind="orcamento"
                      entity={{ nome: "Orçamento", cor, icone }}
                      size="md"
                    />
                  </button>
                </PopoverAnchor>
                <PopoverContent align="start" className="w-[min(92vw,340px)] p-3">
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">Cor</p>
                      <Controller
                        control={control}
                        name="cor"
                        render={({ field }) => (
                          <ColorPicker
                            value={field.value}
                            onChange={field.onChange}
                          />
                        )}
                      />
                    </div>
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">Ícone</p>
                      <Controller
                        control={control}
                        name="icone"
                        render={({ field }) => (
                          <IconPicker
                            value={field.value}
                            onChange={field.onChange}
                          />
                        )}
                      />
                    </div>
                  </div>
                </PopoverContent>
              </Popover>

              <Campo
                htmlFor="budget-nome"
                rotulo="Nome"
                erro={formState.errors.nome?.message}
                className="flex-1"
              >
                <Input
                  id="budget-nome"
                  placeholder="Ex.: Mercado"
                  autoComplete="off"
                  autoFocus={!budget && !isTouch()}
                  className="max-sm:h-12"
                  aria-invalid={Boolean(formState.errors.nome)}
                  {...register("nome")}
                />
              </Campo>
            </div>

            {/* Valores e datas: uma linha de quatro no desktop */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Campo
                htmlFor="budget-valor"
                rotulo="Valor por ciclo"
                ajuda={
                  periodicidadeMeses > 1
                    ? `Vale para os ${periodicidadeMeses} meses.`
                    : undefined
                }
                erro={formState.errors.valorPadrao?.message}
              >
                <Controller
                  control={control}
                  name="valorPadrao"
                  render={({ field }) => (
                    <CurrencyInput
                      id="budget-valor"
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="0,00"
                      emptyWhenZero
                      className="max-sm:h-12"
                      aria-invalid={Boolean(formState.errors.valorPadrao)}
                    />
                  )}
                />
              </Campo>

              <Campo
                htmlFor="budget-fechamento"
                rotulo="O ciclo começa no dia"
                ajuda={
                  <>
                    Ciclo atual: {formatDate(previa.inicio).slice(0, 5)} a{" "}
                    {formatDate(previa.fim).slice(0, 5)}
                  </>
                }
                erro={formState.errors.diaFechamento?.message}
              >
                <Input
                  id="budget-fechamento"
                  type="number"
                  min={1}
                  max={31}
                  inputMode="numeric"
                  className="max-sm:h-12"
                  aria-invalid={Boolean(formState.errors.diaFechamento)}
                  {...register("diaFechamento", { valueAsNumber: true })}
                />
              </Campo>

              <Campo
                rotulo="Começa em"
                erro={formState.errors.dataInicio?.message}
              >
                <MonthPicker
                  month={dataInicio}
                  onChange={(month) =>
                    form.setValue("dataInicio", month, {
                      shouldValidate: true,
                      shouldDirty: true,
                    })
                  }
                  className="w-full justify-start border border-input bg-background px-3 text-sm font-normal"
                />
              </Campo>

              <Campo
                rotulo="Termina em (opcional)"
                erro={formState.errors.dataFim?.message}
              >
                <div className="flex gap-1">
                  <MonthPicker
                    month={dataFim ?? dataInicio}
                    empty={!dataFim}
                    placeholder="Sem data final"
                    onChange={(month) =>
                      form.setValue("dataFim", month, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                    className="w-full justify-start border border-input bg-background px-3 text-sm font-normal"
                  />
                  {dataFim && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-11 w-11 shrink-0"
                      onClick={() =>
                        form.setValue("dataFim", null, {
                          shouldValidate: true,
                          shouldDirty: true,
                        })
                      }
                      aria-label="Remover data final"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </Campo>
            </div>

            <BudgetCategoryField
              id="budget-categorias"
              options={formData.categories}
              value={categoriaIds}
              onChange={(ids) =>
                form.setValue("categoriaIds", ids, {
                  shouldValidate: true,
                  shouldDirty: true,
                })
              }
              budgetId={budget?.id}
              error={formState.errors.categoriaIds?.message}
            />

            {/* Regras do envelope: 3 colunas fixas, tudo visível */}
            <div className="grid gap-3 border-t border-border pt-3 lg:grid-cols-3">
              <Campo htmlFor="budget-periodicidade" rotulo="Repete">
                <Controller
                  control={control}
                  name="periodicidadeMeses"
                  render={({ field }) => (
                    <NativeSelect
                      id="budget-periodicidade"
                      value={String(field.value ?? 1)}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        field.onChange(value);
                        if (value === 1) {
                          form.setValue("baseValorPeriodo", "total", {
                            shouldDirty: true,
                          });
                        }
                      }}
                    >
                      {BUDGET_PERIODICIDADE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                />
              </Campo>

              <Campo
                htmlFor="budget-origens"
                rotulo="Gastos que contam"
                erro={undefined}
              >
                <Controller
                  control={control}
                  name="origens"
                  render={({ field }) => (
                    <NativeSelect
                      id="budget-origens"
                      value={field.value}
                      onChange={(event) => field.onChange(event.target.value)}
                    >
                      <option value="todas">Conta e cartão</option>
                      <option value="cartao">Só cartão</option>
                      <option value="contas">Só contas</option>
                    </NativeSelect>
                  )}
                />
              </Campo>

              <Campo
                htmlFor="budget-cartao"
                rotulo="Vincular a um cartão"
              >
                <Controller
                  control={control}
                  name="cartaoId"
                  render={({ field }) => (
                    <NativeSelect
                      id="budget-cartao"
                      value={field.value ?? ""}
                      onChange={(event) => {
                        const id = event.target.value || null;
                        field.onChange(id);
                        const card = formData.cards.find(
                          (item) => item.id === id,
                        );
                        if (card) {
                          form.setValue("diaFechamento", card.diaFechamento, {
                            shouldValidate: true,
                            shouldDirty: true,
                          });
                        }
                      }}
                    >
                      <option value="">Nenhum</option>
                      {formData.cards
                        .filter((card) => !card.arquivado)
                        .map((card) => (
                          <option key={card.id} value={card.id}>
                            {card.nome}
                          </option>
                        ))}
                    </NativeSelect>
                  )}
                />
              </Campo>
            </div>

            {/* Reserva e sobra */}
            <div className="grid gap-3 border-t border-border pt-3 lg:grid-cols-3">
              <Campo htmlFor="budget-conta" rotulo="Reservar na conta">
                <Controller
                  control={control}
                  name="contaId"
                  render={({ field }) => (
                    <NativeSelect
                      id="budget-conta"
                      value={field.value ?? ""}
                      onChange={(event) =>
                        field.onChange(event.target.value || null)
                      }
                    >
                      <option value="">Conta principal</option>
                      {formData.accounts.map((account) => (
                        <option
                          key={account.id}
                          value={account.id}
                          disabled={
                            account.arquivada && account.id !== field.value
                          }
                        >
                          {account.nome}
                          {account.arquivada ? " (arquivada)" : ""}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                />
              </Campo>

              <Campo
                htmlFor="budget-sobra"
                rotulo="Sobra"
                ajuda={
                  !podePassarAdiante ? "Crie outro orçamento primeiro." : undefined
                }
              >
                <Controller
                  control={control}
                  name="sobraPolicy"
                  render={({ field }) => (
                    <NativeSelect
                      id="budget-sobra"
                      value={field.value ?? "liberar"}
                      onChange={(event) => field.onChange(event.target.value)}
                    >
                      <option value="liberar">Liberar para o saldo</option>
                      <option value="rolar">Passar para o próximo ciclo</option>
                      <option value="realocar" disabled={!podePassarAdiante}>
                        Passar para outro orçamento
                      </option>
                    </NativeSelect>
                  )}
                />
              </Campo>

              {visivel.destino && (
                <Campo
                  htmlFor="budget-sobra-destino"
                  rotulo="Passar para"
                  erro={formState.errors.sobraDestinoBudgetId?.message}
                >
                  <Controller
                    control={control}
                    name="sobraDestinoBudgetId"
                    render={({ field }) => (
                      <NativeSelect
                        id="budget-sobra-destino"
                        value={field.value ?? ""}
                        onChange={(event) =>
                          field.onChange(event.target.value || null)
                        }
                      >
                        <option value="">Escolha o orçamento</option>
                        {destinations.map((item) => (
                          <option key={item.budgetId} value={item.budgetId}>
                            {item.budgetNome}
                          </option>
                        ))}
                      </NativeSelect>
                    )}
                  />
                </Campo>
              )}

              <LinhaDeSwitch
                id="budget-antecedencia"
                rotulo="Reservar com 1 ciclo de antecedência"
              >
                <Controller
                  control={control}
                  name="antecedenciaCiclos"
                  render={({ field }) => (
                    <Switch
                      id="budget-antecedencia"
                      checked={field.value === 1}
                      onCheckedChange={(checked) =>
                        field.onChange(checked ? 1 : 0)
                      }
                      contrast
                      aria-labelledby="budget-antecedencia-rotulo"
                    />
                  )}
                />
              </LinhaDeSwitch>

              {visivel.esperarFechamento && (
                <LinhaDeSwitch
                  id="budget-sobra-fechar"
                  rotulo="Esperar eu fechar o ciclo antes de mover a sobra"
                  className="lg:col-span-2"
                >
                  <Controller
                    control={control}
                    name="sobraApenasAoFechar"
                    render={({ field }) => (
                      <Switch
                        id="budget-sobra-fechar"
                        checked={field.value ?? false}
                        onCheckedChange={field.onChange}
                        contrast
                        aria-labelledby="budget-sobra-fechar-rotulo"
                      />
                    )}
                  />
                </LinhaDeSwitch>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={formState.isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={formState.isSubmitting}>
              {formState.isSubmitting && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Salvar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Foco automático só onde há teclado; no toque o teclado não deve abrir. */
function isTouch(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(hover: none)").matches;
}
