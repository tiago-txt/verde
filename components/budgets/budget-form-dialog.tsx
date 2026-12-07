"use client";

import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  aparenciaNaoPadrao,
  opcaoDeSobraVisivel,
  previaDoCiclo,
  resumoDaReserva,
  resumoDoBlocoCiclo,
  resumoDosGastos,
  temValorNaoPadrao,
} from "@/lib/finance/budget-form-display";
import { formatDate } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { EntityTile } from "@/components/entity-tile";
import { cn } from "@/lib/utils";
import { BudgetCategoryField } from "./budget-category-field";
import { BUDGET_PERIODICIDADE_OPTIONS, periodicidadeLabel } from "./budget-period";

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

/** Bloco recolhível; o cabeçalho resume o que está escolhido. */
function Bloco({
  titulo,
  resumo,
  open,
  onToggle,
  children,
}: {
  titulo: string;
  resumo: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center gap-2 rounded-lg px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium">{titulo}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {resumo}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      {open && <div className="space-y-3 border-t border-border p-3">{children}</div>}
    </section>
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
  const [maisOpcoes, setMaisOpcoes] = useState(false);
  const [aparicaoOpen, setAparicaoOpen] = useState(false);
  const [aberto, setAberto] = useState({
    ciclo: false,
    gastos: false,
    reserva: false,
  });

  const form = useForm<BudgetFormValues>({
    resolver: zodResolver(createBudgetSchema) as Resolver<BudgetFormValues>,
    defaultValues: defaultValues(budget, formData, ciclo),
  });
  const { control, register, handleSubmit, reset, watch, formState } = form;
  const categoriaIds = watch("categoriaIds");
  const cor = watch("cor");
  const icone = watch("icone");
  const antecedencia = watch("antecedenciaCiclos");
  const periodicidadeMeses = watch("periodicidadeMeses");
  const cartaoId = watch("cartaoId");
  const origens = watch("origens");
  const contaId = watch("contaId");
  const sobraPolicy = watch("sobraPolicy");
  const sobraDestinoBudgetId = watch("sobraDestinoBudgetId");
  const sobraApenasAoFechar = watch("sobraApenasAoFechar");
  const diaFechamento = watch("diaFechamento");

  const destinations = useMemo(
    () =>
      formData.activeBudgets.filter((item) => item.budgetId !== budget?.id),
    [formData.activeBudgets, budget?.id],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    reset(defaultValues(budget, formData, ciclo));
  }, [open, budget, formData, ciclo, reset]);

  // "Mais opções" abre sozinho quando algo já está configurado fora do padrão.
  useEffect(() => {
    if (!open) return;
    const valores = defaultValues(budget, formData, ciclo);
    setMaisOpcoes(
      temValorNaoPadrao({
        ...valores,
        contaPadraoId: formData.defaultAccountId,
        ciclo,
      }),
    );

    setAparicaoOpen(aparenciaNaoPadrao(valores));
    setAberto({
      ciclo: valores.periodicidadeMeses !== 1 || valores.cartaoId !== null,
      gastos: valores.origens !== "todas",
      reserva:
        valores.contaId !== formData.defaultAccountId ||
        valores.antecedenciaCiclos !== 0 ||
        (valores.sobraPolicy ?? "liberar") !== "liberar" ||
        Boolean(valores.sobraApenasAoFechar),
    });
  }, [open, budget, formData, ciclo]);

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
  const cartaoNome =
    formData.cards.find((card) => card.id === cartaoId)?.nome ?? null;
  const contaNome =
    formData.accounts.find((account) => account.id === contaId)?.nome ?? null;
  const destinoNome =
    destinations.find((item) => item.budgetId === sobraDestinoBudgetId)
      ?.budgetNome ?? null;
  const visivel = opcaoDeSobraVisivel(sobraPolicy);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[var(--verde-sheet-max-h,92dvh)] overflow-hidden p-0 sm:max-h-[90dvh] sm:max-w-[640px]">
        <form
          onSubmit={handleSubmit(submit)}
          /*
           * Foco deste formulário: um anel de 2px do token. O global aplica
           * ring + ring-offset (dois anéis); aqui o offset é zerado para ficar
           * um só, sem mudar o estilo global.
           */
          className="flex max-h-[var(--verde-sheet-max-h,92dvh)] flex-col [&_*:focus-visible]:ring-offset-0 sm:max-h-[90dvh]"
        >
          <div className="flex justify-center pt-2 sm:hidden">
            <span className="h-1 w-10 rounded-full bg-border" />
          </div>

          <DialogHeader className="border-b border-border px-4 py-3 pr-12 sm:px-5">
            <DialogTitle className="text-base sm:text-lg">
              {budget ? "Editar orçamento" : "Novo orçamento"}
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            <FormError message={error} />

            {/* Essenciais */}
            <div className="space-y-1">
              <Label htmlFor="budget-nome" className="text-xs text-muted-foreground">
                Nome
              </Label>
              <Input
                id="budget-nome"
                placeholder="Ex.: Mercado"
                autoComplete="off"
                autoFocus={!budget && !isTouch()}
                className="max-sm:h-12"
                aria-invalid={Boolean(formState.errors.nome)}
                {...register("nome")}
              />
              <FieldError message={formState.errors.nome?.message} />
            </div>

            <div className="space-y-1">
              <Label htmlFor="budget-valor" className="text-xs text-muted-foreground">
                Valor por ciclo
              </Label>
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
                    large
                    aria-invalid={Boolean(formState.errors.valorPadrao)}
                  />
                )}
              />
              <FieldError message={formState.errors.valorPadrao?.message} />
            </div>

            <div className="space-y-1">
              <Label
                htmlFor="budget-fechamento"
                className="text-xs text-muted-foreground"
              >
                O ciclo começa no dia
              </Label>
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
              <p className="text-xs text-muted-foreground">
                Ciclo atual: {formatDate(previa.inicio).slice(0, 5)} a{" "}
                {formatDate(previa.fim).slice(0, 5)}
              </p>
              <FieldError message={formState.errors.diaFechamento?.message} />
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

            {/* Mais opções */}
            <div className="border-t border-border pt-3">
              <button
                type="button"
                onClick={() => setMaisOpcoes((current) => !current)}
                aria-expanded={maisOpcoes}
                className="flex min-h-11 w-full items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-12"
              >
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                    maisOpcoes && "rotate-180",
                  )}
                  aria-hidden="true"
                />
                <span className="text-xs font-medium">Mais opções</span>
              </button>

              {maisOpcoes && (
                <div className="space-y-2 pt-2">
                  <Bloco
                    titulo="Ciclo"
                    resumo={resumoDoBlocoCiclo({
                      repete: periodicidadeLabel(periodicidadeMeses),
                      cartaoNome,
                    })}
                    open={aberto.ciclo}
                    onToggle={() =>
                      setAberto((current) => ({ ...current, ciclo: !current.ciclo }))
                    }
                  >
                    <div className="space-y-1">
                      <Label
                        htmlFor="budget-periodicidade"
                        className="text-xs text-muted-foreground"
                      >
                        Repete
                      </Label>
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
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          Começa em
                        </Label>
                        <MonthPicker
                          month={watch("dataInicio")}
                          onChange={(month) =>
                            form.setValue("dataInicio", month, {
                              shouldValidate: true,
                              shouldDirty: true,
                            })
                          }
                          className="w-full justify-start border border-input bg-background px-3 text-sm font-normal"
                        />
                        <FieldError
                          message={formState.errors.dataInicio?.message}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          Termina em (opcional)
                        </Label>
                        <div className="flex gap-1">
                          <MonthPicker
                            month={watch("dataFim") ?? watch("dataInicio")}
                            empty={!watch("dataFim")}
                            placeholder="Sem data final"
                            onChange={(month) =>
                              form.setValue("dataFim", month, {
                                shouldValidate: true,
                                shouldDirty: true,
                              })
                            }
                            className="w-full justify-start border border-input bg-background px-3 text-sm font-normal"
                          />
                          {watch("dataFim") && (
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
                        <FieldError message={formState.errors.dataFim?.message} />
                      </div>
                    </div>

                    {formData.cards.length > 0 && (
                      <div className="space-y-1">
                        <Label
                          htmlFor="budget-cartao"
                          className="text-xs text-muted-foreground"
                        >
                          Copiar o fechamento de um cartão
                        </Label>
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
                                  form.setValue(
                                    "diaFechamento",
                                    card.diaFechamento,
                                    { shouldValidate: true, shouldDirty: true },
                                  );
                                }
                              }}
                            >
                              <option value="">Não copiar</option>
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
                        <p className="text-xs text-muted-foreground">
                          Usa o dia de fechamento do cartão e acompanha os
                          lançamentos dele.
                        </p>
                      </div>
                    )}
                  </Bloco>

                  <Bloco
                    titulo="Gastos que contam"
                    resumo={resumoDosGastos(origens)}
                    open={aberto.gastos}
                    onToggle={() =>
                      setAberto((current) => ({ ...current, gastos: !current.gastos }))
                    }
                  >
                    <Controller
                      control={control}
                      name="origens"
                      render={({ field }) => (
                        <NativeSelect
                          id="budget-origens"
                          aria-label="Gastos que contam"
                          value={field.value}
                          onChange={(event) => field.onChange(event.target.value)}
                        >
                          <option value="todas">Conta e cartão</option>
                          <option value="cartao">Só cartão</option>
                          <option value="contas">Só contas</option>
                        </NativeSelect>
                      )}
                    />
                  </Bloco>

                  <Bloco
                    titulo="Reserva e sobra"
                    resumo={resumoDaReserva({
                      contaNome,
                      antecedenciaCiclos: antecedencia,
                      sobraPolicy: sobraPolicy ?? "liberar",
                      sobraDestinoNome: destinoNome,
                      sobraApenasAoFechar: Boolean(sobraApenasAoFechar),
                    })}
                    open={aberto.reserva}
                    onToggle={() =>
                      setAberto((current) => ({
                        ...current,
                        reserva: !current.reserva,
                      }))
                    }
                  >
                    <div className="space-y-1">
                      <Label
                        htmlFor="budget-conta"
                        className="text-xs text-muted-foreground"
                      >
                        Reservar na conta
                      </Label>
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
                    </div>

                    <div className="space-y-1">
                      <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3">
                        <Label
                          htmlFor="budget-antecedencia"
                          className="text-xs"
                        >
                          Reservar com 1 ciclo de antecedência
                        </Label>
                        <Controller
                          control={control}
                          name="antecedenciaCiclos"
                          render={({ field }) => (
                            <Switch
                              id="budget-antecedencia"
                              checked={antecedencia === 1}
                              onCheckedChange={(checked) =>
                                field.onChange(checked ? 1 : 0)
                              }
                              contrast
                              aria-label="Reservar com 1 ciclo de antecedência"
                            />
                          )}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        A reserva sai do saldo um ciclo antes do início.
                      </p>
                    </div>

                    <div className="space-y-1">
                      <Label
                        htmlFor="budget-sobra"
                        className="text-xs text-muted-foreground"
                      >
                        Sobra
                      </Label>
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
                            <option value="realocar">
                              Passar para outro orçamento
                            </option>
                          </NativeSelect>
                        )}
                      />
                    </div>

                    {visivel.destino && (
                      <div className="space-y-1">
                        <Label
                          htmlFor="budget-sobra-destino"
                          className="text-xs text-muted-foreground"
                        >
                          Orçamento de destino
                        </Label>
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
                        {destinations.length === 0 && (
                          <p className="text-xs text-muted-foreground">
                            Crie outro orçamento ativo para poder passar adiante.
                          </p>
                        )}
                        <FieldError
                          message={formState.errors.sobraDestinoBudgetId?.message}
                        />
                      </div>
                    )}

                    {visivel.esperarFechamento && (
                      <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3">
                        <Label htmlFor="budget-sobra-fechar" className="text-xs">
                          Esperar eu fechar o ciclo para liberar
                        </Label>
                        <Controller
                          control={control}
                          name="sobraApenasAoFechar"
                          render={({ field }) => (
                            <Switch
                              id="budget-sobra-fechar"
                              checked={field.value ?? false}
                              onCheckedChange={field.onChange}
                              contrast
                              aria-label="Esperar eu fechar o ciclo para liberar"
                            />
                          )}
                        />
                      </div>
                    )}
                  </Bloco>

                  <section className="rounded-lg border border-border">
                    <button
                      type="button"
                      onClick={() => setAparicaoOpen((current) => !current)}
                      aria-expanded={aparicaoOpen}
                      className="flex min-h-12 w-full items-center gap-2 rounded-lg px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <EntityTile
                        kind="orcamento"
                        entity={{ nome: "Orçamento", cor, icone }}
                        size="xs"
                      />
                      <span className="flex-1 text-xs font-medium">Aparência</span>
                      <span
                        className="h-3 w-3 rounded-full border border-border"
                        style={{ backgroundColor: cor }}
                        aria-hidden="true"
                      />
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                          aparicaoOpen && "rotate-180",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                    {aparicaoOpen && (
                      <div className="space-y-3 border-t border-border p-3">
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
                    )}
                  </section>
                </div>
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
