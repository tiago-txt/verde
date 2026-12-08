"use client";

import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowDownToLine,
  ArrowRightLeft,
  Loader2,
  Pencil,
  RotateCw,
  X,
  type LucideIcon,
} from "lucide-react";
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
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import {
  CONTROLE,
  FieldLabel,
  FormCell,
  FormGrid,
  FormSection,
  InputGroup,
} from "@/components/ui/form-layout";
import { MonthPicker } from "@/components/calendar/month-picker";
import { DatePicker } from "@/components/calendar/date-picker";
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
  contaDaReserva,
  dataDoPrimeiroCiclo,
  dividirDataEmCiclo,
  fraseDoPeriodo,
  opcaoDeSobraVisivel,
  podeRealocar,
} from "@/lib/finance/budget-form-display";
import type { BudgetSobraPolicy } from "@/lib/db/schema";
import { EntityTile } from "@/components/entity-tile";
import { cn } from "@/lib/utils";
import { BudgetCategoryField } from "./budget-category-field";
import { BudgetAccountSelect } from "./budget-account-select";
import { BudgetCardLink } from "./budget-card-link";
import { BUDGET_PERIODICIDADE_OPTIONS } from "./budget-period";

/** Destino da sobra, com ícone que diz o efeito de cada um. */
const OPCOES_DE_SOBRA: Array<{
  value: BudgetSobraPolicy;
  /** Texto visível: curto o bastante para caber em um segmento no mobile. */
  label: string;
  /** Nome completo para leitores de tela. */
  descricao: string;
  icone: LucideIcon;
}> = [
  {
    value: "liberar",
    label: "Liberar",
    descricao: "Liberar a sobra para o saldo",
    icone: ArrowDownToLine,
  },
  {
    value: "rolar",
    label: "Próximo ciclo",
    descricao: "Passar a sobra para o próximo ciclo",
    icone: RotateCw,
  },
  {
    value: "realocar",
    label: "Outro orçamento",
    descricao: "Passar a sobra para outro orçamento",
    icone: ArrowRightLeft,
  },
];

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

/** Um campo: rótulo + controle + erro, com o mesmo espaço entre as partes. */
function Campo({
  htmlFor,
  rotulo,
  ajuda,
  erro,
  children,
}: {
  htmlFor?: string;
  rotulo: string;
  ajuda?: React.ReactNode;
  erro?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldLabel htmlFor={htmlFor}>{rotulo}</FieldLabel>
      {children}
      {erro && <FieldError message={erro} />}
      {ajuda && (
        <p className="truncate text-xs leading-4 text-muted-foreground">
          {ajuda}
        </p>
      )}
    </div>
  );
}

/**
 * Interruptor com a linha inteira como alvo. O Radix renderiza um `<button>`,
 * então `<label>` não aciona; o texto acessível vem de `aria-labelledby`.
 * O alvo de toque do controle é ampliado por um `after` invisível.
 */
const ALVO_DO_SWITCH =
  "relative after:absolute after:-inset-x-0 after:-inset-y-3 after:content-['']";

function LinhaDeSwitch({
  id,
  rotulo,
  children,
}: {
  id: string;
  rotulo: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-linha-switch=""
      className={cn(
        "flex w-full items-center justify-between gap-3 rounded-lg border border-input bg-surface-lowest px-3",
        CONTROLE,
      )}
    >
      <span
        id={`${id}-rotulo`}
        className="min-w-0 flex-1 truncate text-xs leading-4"
        title={rotulo}
      >
        {rotulo}
      </span>
      <span className="flex shrink-0 items-center">{children}</span>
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

  /**
   * O campo de data só escreve `diaFechamento`/`dataInicio` quando o usuário
   * mexe nele. Sem mexer, o payload mantém o que estava salvo — é o que
   * garante round-trip exato para dia 31 e 29/02.
   */
  const [dataAlterada, setDataAlterada] = useState(false);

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
    setDataAlterada(false);
    reset(defaultValues(budget, formData, ciclo));
  }, [open, budget, formData, ciclo, reset]);

  async function submit(values: BudgetFormValues) {
    setError(null);
    /**
     * Em edição, sem o usuário mexer na data, o payload volta exatamente como
     * estava salvo — inclusive dia 31 e 29/02, que o campo de data mostra
     * "achatados" (28/02) e não devem ser regravados.
     */
    const payload =
      budget && !dataAlterada
        ? {
            ...values,
            diaFechamento: budget.diaFechamento,
            dataInicio: budget.dataInicio,
          }
        : values;
    const result = await onSubmit(
      payload,
      budget ? relevantChange(budget, payload) : true,
    );
    if (!result.ok) {
      setError(result.error ?? "Não foi possível salvar o orçamento.");
      return;
    }
    onOpenChange(false);
  }

  const dataDoCampo = dataDoPrimeiroCiclo(diaFechamento, dataInicio);
  const frase = fraseDoPeriodo({
    diaFechamento,
    dataInicio,
    periodicidadeMeses,
    dataFim,
  });
  const visivel = opcaoDeSobraVisivel(sobraPolicy);
  const podePassarAdiante = podeRealocar(destinations.length);

  /** Escolher uma data define o dia e o mês do ciclo, nada além. */
  function escolherData(iso: string) {
    if (!iso) return;
    const { diaFechamento: dia, dataInicio: mes } = dividirDataEmCiclo(iso);
    setDataAlterada(true);
    form.setValue("diaFechamento", dia, {
      shouldValidate: true,
      shouldDirty: true,
    });
    form.setValue("dataInicio", mes, {
      shouldValidate: true,
      shouldDirty: true,
    });
  }

  /**
   * Escolher um cartão copia o dia de fechamento, mantendo o mês. O cartão
   * fica salvo no orçamento, mas não filtra nenhum gasto — é só o atalho para
   * não digitar o dia.
   */
  function vincularCartao(id: string | null) {
    form.setValue("cartaoId", id, { shouldDirty: true });
    const card = formData.cards.find((item) => item.id === id);
    if (!card) return;
    setDataAlterada(true);
    form.setValue("diaFechamento", card.diaFechamento, {
      shouldValidate: true,
      shouldDirty: true,
    });
  }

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

          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pb-4 pt-4 sm:px-5 sm:pb-5 sm:pt-5">
            <FormError message={error} />

            {/* Seção 1: identidade, valor e repetição */}
            <FormSection divisor={false}>
              <FormGrid>
                <FormCell span={6}>
                  <Campo
                    htmlFor="budget-nome"
                    rotulo="Nome"
                    erro={formState.errors.nome?.message}
                  >
                    <InputGroup
                      adornment={
                        <Popover
                          open={aparenciaOpen}
                          onOpenChange={setAparenciaOpen}
                        >
                          <PopoverAnchor asChild>
                            <button
                              type="button"
                              onClick={() =>
                                setAparenciaOpen((current) => !current)
                              }
                              aria-haspopup="dialog"
                              aria-expanded={aparenciaOpen}
                              aria-label="Escolher cor e ícone"
                              className="relative grid h-8 w-8 place-items-center rounded-md transition-transform after:absolute after:-inset-2 after:content-[''] hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <EntityTile
                                kind="orcamento"
                                entity={{ nome: "Orçamento", cor, icone }}
                                size="xs"
                              />
                              {/* Lápis: o adereço é um botão de edição. */}
                              <span
                                aria-hidden="true"
                                className="absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm"
                              >
                                <Pencil className="h-2.5 w-2.5" />
                              </span>
                            </button>
                          </PopoverAnchor>
                          <PopoverContent
                            align="start"
                            className="w-[min(92vw,340px)] p-3"
                          >
                            <div className="space-y-3">
                              <div className="space-y-2">
                                <p className="text-xs text-muted-foreground">
                                  Cor
                                </p>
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
                                <p className="text-xs text-muted-foreground">
                                  Ícone
                                </p>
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
                      }
                    >
                      <Input
                        id="budget-nome"
                        placeholder="Ex.: Mercado"
                        autoComplete="off"
                        autoFocus={!budget && !isTouch()}
                        aria-invalid={Boolean(formState.errors.nome)}
                        className={CONTROLE}
                        {...register("nome")}
                      />
                    </InputGroup>
                  </Campo>
                </FormCell>

                <FormCell span={3}>
                  <Campo
                    htmlFor="budget-valor"
                    rotulo="Valor por ciclo"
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
                          className={CONTROLE}
                          aria-invalid={Boolean(formState.errors.valorPadrao)}
                        />
                      )}
                    />
                  </Campo>
                </FormCell>

                <FormCell span={3}>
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
                          className={CONTROLE}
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
                </FormCell>
              </FormGrid>
            </FormSection>

            {/* Seção 2: período. A faixa abaixo é o destaque, não uma caixa
                em volta dos campos. */}
            <FormSection>
              <FormGrid>
                <FormCell span={4}>
                  <Campo
                    htmlFor="budget-inicio"
                    rotulo="O primeiro ciclo começa em"
                    erro={
                      formState.errors.dataInicio?.message ??
                      formState.errors.diaFechamento?.message
                    }
                  >
                    <DatePicker
                      id="budget-inicio"
                      value={dataDoCampo}
                      onChange={escolherData}
                      className={CONTROLE}
                    />
                  </Campo>
                </FormCell>

                <FormCell span={4}>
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
                        className={cn(
                          CONTROLE,
                          "w-full justify-start whitespace-nowrap border border-input bg-surface-lowest px-3 text-sm font-normal",
                        )}
                      />
                      {dataFim && (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className={cn("w-10 shrink-0", CONTROLE)}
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
                </FormCell>

                <FormCell span={4} data-campo-cartao="">
                  <Campo htmlFor="budget-cartao" rotulo="Cartão">
                    <Controller
                      control={control}
                      name="cartaoId"
                      render={({ field }) => (
                        <BudgetCardLink
                          id="budget-cartao"
                          cards={formData.cards}
                          value={field.value ?? null}
                          onChange={vincularCartao}
                          className={CONTROLE}
                        />
                      )}
                    />
                  </Campo>
                </FormCell>

                <FormCell span={12}>
                  <p
                    data-faixa-periodo=""
                    className="rounded-lg border border-border bg-surface-low px-3 py-2 text-sm font-semibold leading-5"
                  >
                    <span className="mr-2 text-xs font-medium text-muted-foreground">
                      Período
                    </span>
                    {frase}
                  </p>
                </FormCell>
              </FormGrid>
            </FormSection>

            {/* Seção 3: categorias */}
            <FormSection>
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
            </FormSection>

            {/* Seção 4: reserva e sobra */}
            <FormSection>
              <FormGrid>
                <FormCell span={6}>
                  <Campo
                    htmlFor="budget-conta"
                    rotulo="Conta da reserva"
                    ajuda="O valor reservado sai do saldo previsto desta conta."
                  >
                    <Controller
                      control={control}
                      name="contaId"
                      render={({ field }) => (
                        <BudgetAccountSelect
                          id="budget-conta"
                          accounts={formData.accounts}
                          selected={contaDaReserva(
                            field.value ?? null,
                            formData.defaultAccountId,
                            formData.accounts,
                          )}
                          onChange={(accountId) => field.onChange(accountId)}
                        />
                      )}
                    />
                  </Campo>
                </FormCell>

                <FormCell span={6}>
                  <Campo htmlFor="budget-origens" rotulo="Gastos que contam">
                    <Controller
                      control={control}
                      name="origens"
                      render={({ field }) => (
                        <NativeSelect
                          id="budget-origens"
                          value={field.value}
                          onChange={(event) =>
                            field.onChange(event.target.value)
                          }
                          className={CONTROLE}
                        >
                          <option value="todas">Conta e cartão</option>
                          <option value="cartao">Só cartão</option>
                          <option value="contas">Só contas</option>
                        </NativeSelect>
                      )}
                    />
                  </Campo>
                </FormCell>

                <FormCell span={12}>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="text-xs font-medium leading-4 text-muted-foreground">
                      O que fazer com a sobra
                    </span>
                    <Controller
                      control={control}
                      name="sobraPolicy"
                      render={({ field }) => (
                        <div
                          role="radiogroup"
                          aria-label="O que fazer com a sobra"
                          className={cn("grid w-full grid-cols-3 gap-1.5")}
                        >
                          {OPCOES_DE_SOBRA.map((option) => {
                            const ativo =
                              (field.value ?? "liberar") === option.value;
                            const desabilitado =
                              option.value === "realocar" && !podePassarAdiante;
                            const Icone = option.icone;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                role="radio"
                                aria-checked={ativo}
                                aria-label={option.descricao}
                                title={option.descricao}
                                disabled={desabilitado}
                                onClick={() => field.onChange(option.value)}
                                className={cn(
                                  "flex min-w-0 items-center justify-center gap-1 rounded-lg border px-1.5 text-center text-xs font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:gap-2 sm:px-2",
                                  CONTROLE,
                                  ativo
                                    ? "border-primary/50 bg-primary/10 text-primary"
                                    : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
                                )}
                              >
                                <Icone
                                  className="hidden h-4 w-4 shrink-0 sm:block"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{option.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    />
                    {!podePassarAdiante && (
                      <p className="truncate text-xs leading-4 text-muted-foreground">
                        Crie outro orçamento para poder passar a sobra adiante.
                      </p>
                    )}
                  </div>
                </FormCell>

                <FormCell span={6}>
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
                          className={ALVO_DO_SWITCH}
                        />
                      )}
                    />
                  </LinhaDeSwitch>
                </FormCell>

                {visivel.esperarFechamento && (
                  <FormCell span={6}>
                    <LinhaDeSwitch
                      id="budget-sobra-fechar"
                      rotulo="Aguardar o fechamento para mover a sobra"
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
                            className={ALVO_DO_SWITCH}
                          />
                        )}
                      />
                    </LinhaDeSwitch>
                  </FormCell>
                )}

                {/* Depois das chaves: o destino aparece numa linha própria e
                    não desloca as duas chaves que formam a linha anterior. */}
                {visivel.destino && (
                  <FormCell span={6}>
                    <Campo
                      htmlFor="budget-sobra-destino"
                      rotulo="Orçamento de destino"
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
                            className={CONTROLE}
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
                  </FormCell>
                )}
              </FormGrid>
            </FormSection>
          </div>

          {/* Rodapé com fundo próprio: o corpo rola por baixo sem vazar. */}
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-card px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:px-5">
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
