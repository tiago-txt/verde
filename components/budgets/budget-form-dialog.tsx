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
  alternarCartao,
  cartaoInicialAberto,
  cartoesComAjuste,
  opcaoDeSobraVisivel,
  podeRealocar,
  previaDoCiclo,
  resumoDaReserva,
  resumoDoBlocoCiclo,
  resumoDosGastos,
  type CartaoDeOpcoes,
  type ValoresDosCartoes,
} from "@/lib/finance/budget-form-display";
import { formatDate } from "@/lib/format";
import { todayISO } from "@/lib/dates";
import { EntityTile } from "@/components/entity-tile";
import { cn } from "@/lib/utils";
import { BudgetCategoryField } from "./budget-category-field";
import { SomenteUmLayout } from "./only-one-layout";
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

/** Etiqueta de um campo do formulário, no mesmo peso em toda a tela. */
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

/** Título + resumo do cartão; o ponto marca ajuste fora do padrão. */
function CartaoDeOpcao({
  id,
  titulo,
  resumo,
  aberto,
  marcado,
  onToggle,
  className,
}: {
  id: string;
  titulo: string;
  resumo: string;
  aberto: boolean;
  marcado: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      id={`${id}-gatilho`}
      onClick={onToggle}
      aria-expanded={aberto}
      aria-controls={`${id}-painel`}
      className={cn(
        "flex min-h-14 w-full items-start gap-2 rounded-lg border p-2.5 text-left transition-colors sm:min-h-20",
        aberto
          ? "border-primary/50 bg-primary/5"
          : "border-border hover:border-primary/40 hover:bg-accent/40",
        className,
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-xs font-medium">{titulo}</span>
          {marcado && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
              aria-label="Fora do padrão"
            />
          )}
        </span>
        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
          {resumo}
        </span>
      </span>
      <ChevronDown
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform",
          aberto && "rotate-180",
        )}
        aria-hidden="true"
      />
    </button>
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
  const [cartaoAberto, setCartaoAberto] = useState<CartaoDeOpcoes | null>(null);
  const [aparenciaOpen, setAparenciaOpen] = useState(false);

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

  // Na edição, abre o primeiro cartão com ajuste e marca os demais.
  useEffect(() => {
    if (!open) return;
    setCartaoAberto(
      cartaoInicialAberto({
        ...defaultValues(budget, formData, ciclo),
        contaPadraoId: formData.defaultAccountId,
      }),
    );
    setAparenciaOpen(false);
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
  const podePassarAdiante = podeRealocar(destinations.length);

  // Ponto nos cartões que já vêm com ajuste (só faz sentido na edição).
  const valoresAtuais: ValoresDosCartoes = {
    periodicidadeMeses,
    cartaoId,
    origens,
    contaId,
    contaPadraoId: formData.defaultAccountId,
    antecedenciaCiclos: antecedencia,
    sobraPolicy,
    sobraDestinoBudgetId,
    sobraApenasAoFechar,
  };
  const marcados = budget ? cartoesComAjuste(valoresAtuais) : [];

  const painelCiclo = (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <CampoLabel htmlFor="budget-periodicidade">Repete</CampoLabel>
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

      <div className="space-y-1">
        <CampoLabel htmlFor="budget-cartao">Vincular a um cartão</CampoLabel>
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
                const card = formData.cards.find((item) => item.id === id);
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
      </div>

      <p className="text-xs text-muted-foreground sm:col-span-2">
        Usa o dia de fechamento do cartão e conta as compras pela fatura dele.
      </p>

      {periodicidadeMeses > 1 && (
        <p className="text-xs text-muted-foreground sm:col-span-2">
          O valor acima vale para os {periodicidadeMeses} meses do ciclo.
        </p>
      )}

      <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
        <div className="space-y-1">
          <CampoLabel>Começa em</CampoLabel>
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
          <FieldError message={formState.errors.dataInicio?.message} />
        </div>
        <div className="space-y-1">
          <CampoLabel>Termina em (opcional)</CampoLabel>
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
    </div>
  );

  const painelGastos = (
    <div className="space-y-1 sm:max-w-sm">
      <CampoLabel htmlFor="budget-origens">Gastos que contam</CampoLabel>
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
    </div>
  );

  const painelReserva = (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <CampoLabel htmlFor="budget-conta">Reservar na conta</CampoLabel>
        <Controller
          control={control}
          name="contaId"
          render={({ field }) => (
            <NativeSelect
              id="budget-conta"
              value={field.value ?? ""}
              onChange={(event) => field.onChange(event.target.value || null)}
            >
              <option value="">Conta principal</option>
              {formData.accounts.map((account) => (
                <option
                  key={account.id}
                  value={account.id}
                  disabled={account.arquivada && account.id !== field.value}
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
        {/*
         * A linha inteira aumenta o alvo de toque; o switch tem 24px de altura.
         * `<label>` não serve aqui: o Radix renderiza um `<button>`, e clicar no
         * label não aciona botão. O handler no contêiner resolve.
         */}
        <div
          className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3 max-sm:min-h-12"
        >
          <span id="budget-antecedencia-rotulo" className="flex-1 text-xs">
            Reservar com 1 ciclo de antecedência
          </span>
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
                aria-labelledby="budget-antecedencia-rotulo"
              />
            )}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Antecipa a reserva para o ciclo anterior.
        </p>
      </div>

      <div className="space-y-1">
        <CampoLabel htmlFor="budget-sobra">Sobra</CampoLabel>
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
        {!podePassarAdiante && (
          <p className="text-xs text-muted-foreground">
            Crie outro orçamento primeiro.
          </p>
        )}
      </div>

      {visivel.destino && (
        <div className="space-y-1">
          <CampoLabel htmlFor="budget-sobra-destino">
            Passar para
          </CampoLabel>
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
          <FieldError
            message={formState.errors.sobraDestinoBudgetId?.message}
          />
        </div>
      )}

      {visivel.esperarFechamento && (
        <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3 max-sm:min-h-12 sm:col-span-2">
          <span id="budget-sobra-fechar-rotulo" className="flex-1 text-xs">
            Esperar eu fechar o ciclo antes de mover a sobra
          </span>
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
        </div>
      )}
    </div>
  );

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

          <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:space-y-4 sm:p-5">
            <FormError message={error} />

            {/* Linha 1: pastilha de aparência + nome */}
            <div className="flex items-start gap-3">
              <Popover open={aparenciaOpen} onOpenChange={setAparenciaOpen}>
                <PopoverAnchor asChild>
                  <button
                    type="button"
                    onClick={() => setAparenciaOpen((current) => !current)}
                    aria-haspopup="dialog"
                    aria-expanded={aparenciaOpen}
                    aria-label="Escolher cor e ícone"
                    className="rounded-[12px] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

              <div className="min-w-0 flex-1 space-y-1">
                <CampoLabel htmlFor="budget-nome">Nome</CampoLabel>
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
            </div>

            {/* Linha 2: valor (7/12) e dia (5/12), mesma altura */}
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="space-y-1 sm:col-span-7">
                <CampoLabel htmlFor="budget-valor">Valor por ciclo</CampoLabel>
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
                <FieldError message={formState.errors.valorPadrao?.message} />
              </div>

              <div className="space-y-1 sm:col-span-5">
                <CampoLabel htmlFor="budget-fechamento">
                  O ciclo começa no dia
                </CampoLabel>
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

            {/*
             * Um layout por viewport: renderizar os dois gera ids duplicados
             * nos campos (o escondido continua no DOM).
             */}
            <SomenteUmLayout
              mobile={
                <div className="space-y-2">
                  <div className="rounded-lg border border-border">
                    <p className="border-b border-border px-3 py-2 text-xs font-medium">
                      Ciclo
                    </p>
                    <div className="space-y-3 p-3">{painelCiclo}</div>
                  </div>
                  <div className="rounded-lg border border-border">
                    <p className="border-b border-border px-3 py-2 text-xs font-medium">
                      Gastos que contam
                    </p>
                    <div className="p-3">{painelGastos}</div>
                  </div>
                  <div className="rounded-lg border border-border">
                    <p className="border-b border-border px-3 py-2 text-xs font-medium">
                      Reserva e sobra
                    </p>
                    <div className="p-3">{painelReserva}</div>
                  </div>
                </div>
              }
              desktop={
                <div>
                  <div className="grid grid-cols-3 gap-2">
                    <CartaoDeOpcao
                      id="cartao-ciclo"
                      titulo="Ciclo"
                      resumo={resumoDoBlocoCiclo({
                        repete: periodicidadeLabel(periodicidadeMeses),
                        cartaoNome,
                      })}
                      aberto={cartaoAberto === "ciclo"}
                      marcado={marcados.includes("ciclo")}
                      onToggle={() =>
                        setCartaoAberto((atual) =>
                          alternarCartao(atual, "ciclo"),
                        )
                      }
                    />
                    <CartaoDeOpcao
                      id="cartao-gastos"
                      titulo="Gastos que contam"
                      resumo={resumoDosGastos(origens)}
                      aberto={cartaoAberto === "gastos"}
                      marcado={marcados.includes("gastos")}
                      onToggle={() =>
                        setCartaoAberto((atual) =>
                          alternarCartao(atual, "gastos"),
                        )
                      }
                    />
                    <CartaoDeOpcao
                      id="cartao-reserva"
                      titulo="Reserva e sobra"
                      resumo={resumoDaReserva({
                        contaNome,
                        antecedenciaCiclos: antecedencia,
                        sobraPolicy: sobraPolicy ?? "liberar",
                        sobraDestinoNome: destinoNome,
                        sobraApenasAoFechar: Boolean(sobraApenasAoFechar),
                      })}
                      aberto={cartaoAberto === "reserva"}
                      marcado={marcados.includes("reserva")}
                      onToggle={() =>
                        setCartaoAberto((atual) =>
                          alternarCartao(atual, "reserva"),
                        )
                      }
                    />
                  </div>

                  {cartaoAberto && (
                    <div
                      id={`cartao-${cartaoAberto}-painel`}
                      className="mt-2 rounded-lg border border-border bg-surface-low p-3"
                    >
                      {cartaoAberto === "ciclo" && painelCiclo}
                      {cartaoAberto === "gastos" && painelGastos}
                      {cartaoAberto === "reserva" && painelReserva}
                    </div>
                  )}
                </div>
              }
            />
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
