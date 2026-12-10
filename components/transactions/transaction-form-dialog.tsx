"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CopyPlus,
  CreditCard,
  Loader2,
  PencilLine,
  Plus,
  Repeat,
  StickyNote,
  Tag,
  Tags as TagsIcon,
  Target,
  Trash2,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { CategorySelect } from "./category-select";
import { SourceSelect } from "./source-select";
import { CurrencyInput } from "@/components/currency-input";
import { DatePicker } from "@/components/calendar/date-picker";
import { FieldError, FormError } from "@/components/form-feedback";
import {
  createTransactionAction,
  updateTransactionAction,
} from "@/lib/actions/transactions";
import {
  getBudgetHintAction,
  listBudgetChoicesAction,
  type BudgetCycleOption,
  type BudgetHint,
  type BudgetOption,
} from "@/lib/actions/budgets";
import {
  ajustarDeslocamento,
  cicloTemOrcamento,
  deveComecarSemOrcamento,
  type CiclosDisponiveis,
} from "@/lib/finance/budget-cycle-choice";
import { BudgetPicker } from "./budget-picker";
import {
  simulateForecastAction,
  type ForecastHint,
} from "@/lib/actions/forecast";
import { createTagAction } from "@/lib/actions/tags";import type {
  RecentDescription,
  TransactionFormData,
  TransactionListItem,
} from "@/lib/db/queries/transactions";
import type { BudgetSplit, TransactionType } from "@/lib/db/schema";
import { addMonths, todayISO } from "@/lib/dates";
import {
  buildInstallmentPlan,
  installmentTotal,
} from "@/lib/finance/installments";
import { datasDaFatura, faturaDaCompra } from "@/lib/finance/cards";
import type { Scope } from "@/lib/finance/scopes";
import { formatCurrency, formatDate, formatMonthShort, formatMonthTitle } from "@/lib/format";
import { useSheetViewport } from "@/lib/hooks/use-sheet-viewport";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import {
  applyCalculatorOperator,
  applyKeypadKey,
  backspaceKeypad,
  caretToSequence,
  insertKeypadDigits,
  keypadDisplay,
  sequenceToCaret,
  type KeypadOperator,
} from "@/lib/finance/numeric-keypad";
import { NumericKeypad } from "./numeric-keypad";
import { ScopeDialog } from "./scope-dialog";
import { DetachDialog, type DetachMode } from "./detach-dialog";
import {
  createTransactionSchema,
  type TransactionFormValues,
} from "@/lib/validation/transactions";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<TransactionType, string> = {
  despesa: "Despesa",
  receita: "Receita",
  transferencia: "Transferência",
};

const TYPE_BADGE: Record<
  TransactionType,
  "destructive" | "success" | "secondary"
> = {
  despesa: "destructive",
  receita: "success",
  transferencia: "secondary",
};

const REPETITION_LABELS = {
  nenhuma: "Não repetir",
  fixa: "Fixa",
  parcelada: "Parcelada",
} as const;

/** Fallback estável: um array novo a cada render dispararia efeitos à toa. */
const SEM_RATEIO: BudgetSplit[] = [];

/** Orçamento do formulário convertido para a opção de rateio. */
function toOption(budget: TransactionFormData["budgets"][number]): BudgetOption {
  return {
    id: budget.id,
    nome: budget.nome,
    cor: budget.cor,
    icone: budget.icone,
    ciclo: "",
    cicloInicio: "",
    cicloFim: "",
    restante: budget.restante ?? 0,
    limite: 0,
  };
}

function buildDefaults(
  transaction: TransactionListItem | null,
  formData: TransactionFormData,
  mode: "create" | "edit",
  initialCartaoId?: string | null,
  initialDate?: string | null,
  lastUsed?: { contaId: string | null; cartaoId: string | null } | null,
): TransactionFormValues {
  if (mode === "edit" && transaction) {
    return {
      tipo: transaction.tipo,
      descricao: transaction.descricao,
      valor: transaction.valor,
      data: transaction.data,
      pago: transaction.pago,
      contaId: transaction.contaId,
      cartaoId: transaction.cartaoId,
      contaDestinoId: transaction.contaDestinoId,
      categoriaId: transaction.categoriaId,
      tagIds: transaction.tags.map((tag) => tag.id),
      observacao: transaction.observacao ?? "",
      repeticao: transaction.recorrenciaId
        ? "fixa"
        : transaction.parcelaGrupoId && (transaction.parcelaTotal ?? 0) > 1
          ? "parcelada"
          : "nenhuma",
      frequencia: "mensal",
      dataFim: null,
      parcelas: 2,
      baseValor: transaction.recorrenciaId ? "parcela" : "total",
      faturaChaveOverride: transaction.faturaChaveOverride ?? null,
      orcamentoId: transaction.orcamentoId ?? null,
      orcamentoIgnorado: transaction.orcamentoIgnorado ?? false,
      orcamentoRateio: transaction.orcamentoRateio ?? [],
      orcamentoDeslocamento: transaction.orcamentoDeslocamento ?? 0,
    };
  }

  const lastCard = formData.cards.find(
    (card) =>
      card.id === (lastUsed ? lastUsed.cartaoId : formData.lastCardId) &&
      !card.arquivado,
  );
  const initialCard = formData.cards.find(
    (card) => card.id === initialCartaoId && !card.arquivado,
  );
  const lastAccount = formData.accounts.find(
    (account) =>
      account.id === (lastUsed ? lastUsed.contaId : formData.lastAccountId) &&
      !account.arquivada,
  );
  const firstAccount =
    lastAccount ??
    formData.accounts.find((account) => !account.arquivada) ??
    formData.accounts[0];
  const defaultCard = initialCard ?? lastCard ?? null;

  return {
    tipo: "despesa",
    descricao: "",
    valor: 0,
    data: initialDate ?? todayISO(),
    pago: true,
    contaId: defaultCard ? null : (firstAccount?.id ?? null),
    cartaoId: defaultCard?.id ?? null,
    contaDestinoId: null,
    categoriaId: null,
    tagIds: [],
    observacao: "",
    repeticao: "nenhuma",
    frequencia: "mensal",
    dataFim: null,
    parcelas: 2,
    baseValor: "total",
    faturaChaveOverride: null,
    orcamentoId: null,
    orcamentoIgnorado: false,
    orcamentoRateio: [],
    orcamentoDeslocamento: 0,
  };
}

function FieldLabel({
  htmlFor,
  children,
}: {
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <Label
      htmlFor={htmlFor}
      className="text-xs font-medium text-muted-foreground"
    >
      {children}
    </Label>
  );
}

function AdvancedChip({
  icon: Icon,
  label,
  active,
  open,
  onClick,
  disabled,
  title,
  dot,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  open?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  dot?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-expanded={disabled ? undefined : open}
      aria-label={title ?? label}
      title={title}
      className={cn(
        "flex h-12 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8",
        active
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
        disabled && "cursor-not-allowed opacity-45 hover:bg-transparent",
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="max-w-[170px] truncate">{label}</span>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
    </button>
  );
}

function Accordion({
  open,
  children,
}: {
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className="grid"
      style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      aria-hidden={!open}
    >
      <div className="overflow-hidden">
        <div
          className="mt-2 rounded-lg border border-border bg-muted/20 p-3"
          inert={!open}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

type TransactionFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  transaction?: TransactionListItem | null;
  scope?: Scope;
  formData: TransactionFormData;
  initialCartaoId?: string | null;
  /** Data inicial ao criar; por padrão, hoje. */
  initialDate?: string | null;
  onSaved: () => void;
  onRequestDelete?: (transaction: TransactionListItem) => void;
};

export function TransactionFormDialog({
  open,
  onOpenChange,
  mode,
  transaction = null,
  scope = "single",
  formData,
  initialCartaoId = null,
  initialDate = null,
  onSaved,
  onRequestDelete,
}: TransactionFormDialogProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [scopePromptOpen, setScopePromptOpen] = useState(false);
  const [detachPromptOpen, setDetachPromptOpen] = useState(false);
  const [pendingDetach, setPendingDetach] = useState<{
    values: TransactionFormValues;
    keepOpen: boolean;
  } | null>(null);
  const [pendingSave, setPendingSave] = useState<{
    values: TransactionFormValues;
    keepOpen: boolean;
  } | null>(null);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const [accountTouched, setAccountTouched] = useState(false);
  const [activeChip, setActiveChip] = useState<
    "repetir" | "obs" | "tags" | "orcamento" | null
  >(null);
  const [budgetHint, setBudgetHint] = useState<BudgetHint | null>(null);
  const [budgetOptions, setBudgetOptions] = useState<BudgetOption[]>([]);
  const [ciclos, setCiclos] = useState<BudgetCycleOption[]>([]);
  /**
   * "Sem orçamento" escolhido pelo usuário (não o padrão derivado de ciclo
   * vazio). Só a escolha explícita mostra o estado neutro com desfazer.
   */
  const [semOrcamentoExplicito, setSemOrcamentoExplicito] = useState(false);
  const [ciclosDisponiveis, setCiclosDisponiveis] =
    useState<CiclosDisponiveis>({});
  const [forecastHint, setForecastHint] = useState<ForecastHint | null>(null);
  const [extraTags, setExtraTags] = useState<{ id: string; nome: string }[]>([]);
  const [newTagName, setNewTagName] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(true);
  /**
   * Caret do campo de valor do mobile, em posição de dígito. `null` = fim
   * (comportamento do teclado: cada dígito entra à direita).
   */
  const [valorCaret, setValorCaret] = useState<number | null>(null);
  const valorInputRef = useRef<HTMLInputElement>(null);
  const [invoiceSheetOpen, setInvoiceSheetOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const [calculatorLeft, setCalculatorLeft] = useState<number | null>(null);
  const [calculatorOperator, setCalculatorOperator] =
    useState<KeypadOperator | null>(null);
  const [calculatorFresh, setCalculatorFresh] = useState(false);
  const lastUsedRef = useRef<{
    contaId: string | null;
    cartaoId: string | null;
  } | null>(null);
  const skipConfirmRef = useRef(false);
  /**
   * O usuário já mexeu no rateio (valor/partes)? Só enquanto não mexeu é que
   * a parte única acompanha o valor do lançamento.
   */
  const rateioTocadoRef = useRef(false);
  const { toast } = useToast();
  // Este modal é carregado com `ssr: false`: ler a largura no primeiro render
  // evita montar o layout de desktop no celular antes do efeito do hook.
  const isMobile = useIsMobile({ immediate: true });

  useSheetViewport(open);

  useEffect(() => {
    if (!open || !isMobile || typeof window === "undefined") return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => {
      root.style.setProperty("--verde-form-h", `${viewport.height}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      root.style.removeProperty("--verde-form-h");
    };
  }, [open, isMobile]);

  const form = useForm<TransactionFormValues>({
    resolver: zodResolver(createTransactionSchema),
    defaultValues: buildDefaults(
      transaction,
      formData,
      mode,
      initialCartaoId,
      initialDate,
    ),
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState,
  } = form;

  const tipo = watch("tipo");
  const repeticao = watch("repeticao");
  const valor = watch("valor");
  const data = watch("data");
  const parcelas = watch("parcelas");
  const baseValor = watch("baseValor");
  const frequencia = watch("frequencia");
  const contaId = watch("contaId");
  const cartaoId = watch("cartaoId");
  const faturaChaveOverride = watch("faturaChaveOverride");
  const orcamentoId = watch("orcamentoId");
  const orcamentoIgnorado = watch("orcamentoIgnorado");
  const orcamentoRateio = watch("orcamentoRateio") ?? SEM_RATEIO;
  const categoriaId = watch("categoriaId");
  const tagIds = watch("tagIds");
  const observacao = watch("observacao");
  const descricao = watch("descricao");
  const pago = watch("pago");
  const orcamentoDeslocamento = watch("orcamentoDeslocamento") ?? 0;
  // Lido no render para o react-hook-form assinar as mudanças de estado sujo.
  const isDirty = formState.isDirty;
  const selectedCard =
    formData.cards.find((card) => card.id === cartaoId) ?? null;
  const isCard = Boolean(selectedCard) && tipo !== "transferencia";
  const cardInvoiceKey = selectedCard
    ? faturaDaCompra(data, selectedCard)
    : null;
  const cardInvoiceDates = selectedCard && cardInvoiceKey
    ? datasDaFatura(cardInvoiceKey, selectedCard)
    : null;
  const effectiveInvoiceKey = faturaChaveOverride ?? cardInvoiceKey;
  const effectiveInvoiceDates =
    selectedCard && effectiveInvoiceKey
      ? datasDaFatura(effectiveInvoiceKey, selectedCard)
      : null;
  const fixedSeries = repeticao === "fixa";
  const temRateio = orcamentoRateio.length > 0;
  const totalDoRateio = orcamentoRateio.reduce(
    (total, parte) => total + parte.valor,
    0,
  );
  const restanteSemOrcamento = Math.max(0, valor - totalDoRateio);
  /**
   * Orçamento sugerido pela categoria (do hint), mesmo quando o ciclo escolhido
   * não o lista — o card principal e o "Dividir" usam essa sugestão.
   */
  const sugeridoOption: BudgetOption | null = budgetHint
    ? (budgetOptions.find((budget) => budget.id === budgetHint.budgetId) ??
      toOption({
        id: budgetHint.budgetId,
        nome: budgetHint.nome,
        cor: "#34d399",
        icone: "Target",
        dataInicio: "",
        dataFim: null,
        restante: budgetHint.restante,
      }))
    : null;
  /**
   * Orçamento realmente resolvido para este lançamento: escolha manual ou
   * sugestão da categoria. `rateioOptions` não serve aqui — ele cai para todos
   * os orçamentos ativos e anunciaria um orçamento que nada vai consumir.
   * "Sem orçamento" explícito zera a resolução: nada é consumido.
   */
  const orcamentoResolvido: BudgetOption | null = orcamentoIgnorado
    ? null
    : orcamentoId
      ? (budgetOptions.find((budget) => budget.id === orcamentoId) ??
        sugeridoOption)
      : sugeridoOption;
  /** Um ciclo com orçamento, para o estado vazio oferecer a ação. */
  const cicloComOrcamento: number | null =
    [-1, 0, 1].find(
      (opcao) =>
        opcao !== orcamentoDeslocamento &&
        cicloTemOrcamento(ciclosDisponiveis, opcao),
    ) ?? null;
  const rotuloCicloComOrcamento =
    cicloComOrcamento === 1
      ? "Usar próximo ciclo"
      : cicloComOrcamento === -1
        ? "Usar ciclo anterior"
        : null;
  /**
   * Opções do rateio: os orçamentos válidos para a data/cartão, os que já estão
   * no rateio e, se nada casar (compra antiga, origem diferente), todos os
   * ativos. Rateio explícito não deve ficar impossível por falta de "ciclo".
   */
  const rateioOptions = useMemo(() => {
    const byId = new Map(
      budgetOptions.map((option) => [option.id, option]),
    );
    for (const parte of orcamentoRateio) {
      if (byId.has(parte.budgetId)) continue;
      const budget = formData.budgets.find(
        (option) => option.id === parte.budgetId,
      );
      if (budget) byId.set(budget.id, toOption(budget));
    }
    if (byId.size === 0) {
      for (const budget of formData.budgets) {
        byId.set(budget.id, toOption(budget));
      }
    }
    return [...byId.values()];
  }, [budgetOptions, formData.budgets, orcamentoRateio]);

  const partesValidas =
    orcamentoRateio.every(
      (parte) =>
        Boolean(rateioOptions.find((budget) => budget.id === parte.budgetId)) &&
        Number.isInteger(parte.valor) &&
        parte.valor > 0,
    ) &&
    new Set(orcamentoRateio.map((parte) => parte.budgetId)).size ===
      orcamentoRateio.length;
  /**
   * Erro visível do rateio. O `refine` do schema bloqueia o envio, mas o campo
   * não tem input registrado: sem isto o Salvar simplesmente não responderia.
   */
  const rateioError = !temRateio
    ? null
    : totalDoRateio > valor
      ? `O rateio passa do valor em ${formatCurrency(totalDoRateio - valor)}.`
      : !partesValidas
        ? orcamentoRateio.some((parte) => parte.valor <= 0)
          ? "Cada parte precisa ter valor maior que zero."
          : "Escolha um orçamento diferente para cada parte."
        : null;
  const invoiceOptions = useMemo(() => {
    if (!cardInvoiceKey) return [] as string[];
    const purchaseMonth = data.slice(0, 7);
    const keys = new Set<string>([
      purchaseMonth,
      addMonths(purchaseMonth, 1),
      addMonths(purchaseMonth, 2),
      cardInvoiceKey,
    ]);
    if (faturaChaveOverride) keys.add(faturaChaveOverride);
    return [...keys].sort();
  }, [cardInvoiceKey, data, faturaChaveOverride]);

  const isFixed = Boolean(transaction?.recorrenciaId);
  const isInstallment =
    Boolean(transaction?.parcelaGrupoId) &&
    (transaction?.parcelaTotal ?? 0) > 1;
  const isGrouped = isFixed || isInstallment;
  const showInvoicePicker =
    !fixedSeries && (!isInstallment || (transaction?.parcelaAtual ?? 1) <= 1);
  /**
   * A data escolhida passou do dia de fechamento do cartão? Só nesse caso vale
   * avisar: a compra entra na fatura seguinte à que o usuário talvez espere.
   * A fatura sugerida é a mesma que `faturaDaCompra` já calcula.
   */
  const passouDoFechamento = Boolean(
    selectedCard &&
      showInvoicePicker &&
      selectedCard.diaFechamento >= 1 &&
      Number(data.slice(8, 10)) > selectedCard.diaFechamento &&
      cardInvoiceDates &&
      cardInvoiceKey,
  );
  const sugestaoFatura = passouDoFechamento ? cardInvoiceKey : null;
  const faturaManual = Boolean(faturaChaveOverride);
  const isConversion =
    mode === "edit" &&
    ((isFixed && repeticao === "parcelada") ||
      (isInstallment && repeticao === "fixa"));
  const isKeepFixed = mode === "edit" && isFixed && repeticao === "fixa";
  const isKeepInstallment =
    mode === "edit" && isInstallment && repeticao === "parcelada";
  const canChangeType = mode === "create" || !isGrouped;
  const canChangeDate = true;
  const dateChanged =
    mode === "edit" && Boolean(transaction) && data !== transaction?.data;
  const valorChanged =
    mode === "edit" && Boolean(transaction) && valor !== transaction?.valor;
  const invoiceChanged =
    mode === "edit" &&
    Boolean(transaction) &&
    (faturaChaveOverride ?? null) !==
      (transaction?.faturaChaveOverride ?? null);
  const dateScopes: Scope[] | undefined =
    dateChanged && isFixed
      ? ["single", "future"]
      : dateChanged || invoiceChanged
        ? ["future"]
        : undefined;
  const paidLocked = mode === "edit" && isGrouped && scope !== "single";

  useEffect(() => {
    if (!open) return;
    skipConfirmRef.current = false;
    rateioTocadoRef.current = false;
    padraoAplicadoRef.current = false;
    setSemOrcamentoExplicito(false);
    setServerError(null);
    setActiveChip(null);
    setConfirmCloseOpen(false);
    setDescriptionOpen(false);
    setAccountTouched(false);
    setKeypadOpen(true);
    setCalculatorOpen(false);
    setCalculatorLeft(null);
    setCalculatorOperator(null);
    setCalculatorFresh(false);
    reset(
      buildDefaults(
        transaction,
        formData,
        mode,
        initialCartaoId,
        initialDate,
        lastUsedRef.current,
      ),
    );
  }, [
    open,
    transaction,
    formData,
    mode,
    reset,
    initialCartaoId,
    initialDate,
  ]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void listBudgetChoicesAction({
        data,
        cartaoId: cartaoId ?? null,
        orcamentoDeslocamento,
      })
        .then((result) => {
          if (cancelled) return;
          setBudgetOptions(result.options);
          setCiclos(result.ciclos);
          setCiclosDisponiveis(
            result.disponiveisPorCiclo as CiclosDisponiveis,
          );
        })
        .catch(() => {
          if (!cancelled) {
            setBudgetOptions([]);
            setCiclos([]);
            setCiclosDisponiveis({});
          }
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, data, cartaoId, orcamentoDeslocamento]);

  /**
   * Sem orçamento no ciclo da data: o lançamento começa sem orçamento (não há
   * o que consumir), mas isso é um estado derivado — se outro ciclo tem
   * orçamento, a UI oferece a ação. Só vale para o carregamento inicial.
   *
   * Depois de aplicar, o valor entra na base do formulário: o padrão vem do
   * sistema, então não pode contar como "alteração do usuário" na confirmação
   * de descarte. Se o usuário já mexeu em algo, não toca em nada.
   */
  const padraoAplicadoRef = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (Object.keys(ciclosDisponiveis).length === 0) return;
    if (padraoAplicadoRef.current) return;
    padraoAplicadoRef.current = true;
    if (!deveComecarSemOrcamento(ciclosDisponiveis)) return;
    if (orcamentoIgnorado || orcamentoId || orcamentoRateio.length > 0) return;
    if (formState.isDirty) return;
    setValue("orcamentoIgnorado", true, { shouldDirty: false });
    reset(getValues());
  }, [
    open,
    ciclosDisponiveis,
    orcamentoIgnorado,
    orcamentoId,
    orcamentoRateio,
    setValue,
    reset,
    getValues,
    formState.isDirty,
  ]);

  /**
   * Quando o ciclo escolhido esvazia (mudou data, origem ou cartão), volta ao
   * ciclo da data em vez de manter uma escolha que não consumiria nada.
   */
  useEffect(() => {
    if (!open) return;
    if (Object.keys(ciclosDisponiveis).length === 0) return;
    const proximo = ajustarDeslocamento(
      ciclosDisponiveis,
      orcamentoDeslocamento,
    );
    if (proximo === null) return;
    setValue("orcamentoDeslocamento", proximo, { shouldValidate: true });
  }, [open, ciclosDisponiveis, orcamentoDeslocamento, setValue]);

  const categoryOptions = formData.categories.filter(
    (category) =>
      category.tipo === tipo &&
      (!category.deletedAt || category.id === categoriaId),
  );

  /**
   * Uma única parte cobre o lançamento inteiro: enquanto ela estiver zerada
   * (usuário clicou em "Dividir" antes de digitar), acompanha o valor digitado.
   * Um rateio já preenchido — inclusive parcial salvo — nunca é sobrescrito.
   */
  useEffect(() => {
    if (!open) return;
    if (rateioTocadoRef.current) return;
    if (orcamentoRateio.length !== 1) return;
    const [parte] = orcamentoRateio;
    if (!parte || !parte.budgetId) return;
    if (parte.valor !== 0) return;
    if (valor <= 0) return;
    setValue(
      "orcamentoRateio",
      [{ budgetId: parte.budgetId, valor }],
      { shouldValidate: true },
    );
  }, [open, valor, orcamentoRateio, setValue]);

  const suggestions = useMemo(() => {
    const query = descricao.trim().toLowerCase();
    if (!query) return [];
    return formData.recentDescriptions
      .filter((item) => item.descricao.toLowerCase().includes(query))
      .slice(0, 5);
  }, [descricao, formData.recentDescriptions]);

  const installmentPreview = useMemo(() => {
    if (repeticao !== "parcelada") return null;
    try {
      const plan = buildInstallmentPlan({
        valorCents: valor,
        parcelas,
        dataInicio: data,
        baseValor,
      });
      return {
        total: installmentTotal(plan),
        first: plan[0]?.valor ?? 0,
        rest: plan[1]?.valor ?? plan[0]?.valor ?? 0,
      };
    } catch {
      return null;
    }
  }, [repeticao, valor, parcelas, data, baseValor]);

  const obsHasValue = Boolean(observacao?.trim());
  const tagsHasValue = tagIds.length > 0;

  useEffect(() => {
    if (!open || tipo !== "despesa") {
      setBudgetHint(null);
      return;
    }

    const effectiveCategoryId =
      categoriaId ??
      formData.categories.find(
        (category) => category.isSystem && category.tipo === "despesa",
      )?.id ??
      null;

    if (!effectiveCategoryId) {
      setBudgetHint(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getBudgetHintAction({
        categoriaId: effectiveCategoryId,
        data,
        cartaoId: cartaoId ?? null,
        orcamentoDeslocamento,
        orcamentoId: orcamentoId ?? null,
        orcamentoIgnorado: orcamentoIgnorado ?? false,
        excludeTransactionId: transaction?.id ?? null,
      })
        .then((hint) => {
          if (!cancelled) setBudgetHint(hint);
        })
        .catch(() => {
          if (!cancelled) setBudgetHint(null);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, tipo, categoriaId, data, transaction?.id, formData.categories, cartaoId, orcamentoDeslocamento, orcamentoId, orcamentoIgnorado]);

  useEffect(() => {
    if (
      !open ||
      tipo !== "despesa" ||
      valor <= 0 ||
      !data ||
      !Number.isFinite(valor)
    ) {
      setForecastHint(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void simulateForecastAction({
        tipo,
        descricao: descricao.trim() || "Nova compra",
        valor,
        data,
        parcelas: repeticao === "parcelada" ? parcelas : 1,
        baseValor,
        contaId: contaId ?? null,
        cartaoId: cartaoId ?? null,
        categoriaId: categoriaId ?? null,
        orcamentoDeslocamento,
      })
        .then((result) => {
          if (!cancelled) setForecastHint(result.ok ? result.hint : null);
        })
        .catch(() => {
          if (!cancelled) setForecastHint(null);
        });
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    tipo,
    descricao,
    valor,
    data,
    repeticao,
    parcelas,
    baseValor,
    contaId,
    cartaoId,
    categoriaId,
    orcamentoDeslocamento,
  ]);

  const repetitionChipLabel =
    mode === "edit" && isGrouped
      ? repeticao === "nenhuma"
        ? "Tornar avulsa"
        : isFixed && repeticao === "parcelada"
          ? "Converter em parcelada"
          : isInstallment && repeticao === "fixa"
            ? "Converter em fixa"
            : isInstallment
              ? `Parcela ${transaction?.parcelaAtual}/${transaction?.parcelaTotal}`
              : "Recorrente"
      : repeticao === "fixa"
        ? `Fixa · ${frequencia}`
        : repeticao === "parcelada"
          ? `Parcela 1/${parcelas || "?"}`
          : "Repetir";

  const repetitionOptions =
    mode === "edit" && isGrouped
      ? isFixed
        ? ([
            { value: "fixa", label: "Manter fixa" },
            { value: "nenhuma", label: "Tornar avulsa" },
            { value: "parcelada", label: "Converter em parcelada" },
          ] as const)
        : ([
            { value: "parcelada", label: "Manter parcelada" },
            { value: "nenhuma", label: "Tornar avulsa" },
            { value: "fixa", label: "Converter em fixa" },
          ] as const)
      : (["nenhuma", "fixa", "parcelada"] as const).map((value) => ({
          value,
          label: REPETITION_LABELS[value],
        }));

  function handleTypeChange(next: TransactionType) {
    setValue("tipo", next, { shouldValidate: true });
    setValue("categoriaId", null);
    setValue("contaDestinoId", null);
    if (next === "transferencia") {
      setValue("cartaoId", null);
      setValue("pago", true);
      if (!contaId) {
        const account =
          formData.accounts.find((item) => !item.arquivada) ??
          formData.accounts[0];
        setValue("contaId", account?.id ?? null);
      }
    }
    if (next === "transferencia" && repeticao === "parcelada") {
      setValue("repeticao", "nenhuma");
    }
  }

  function handleSourceChange(value: string) {
    setAccountTouched(true);
    if (value.startsWith("cartao:")) {
      const nextCartaoId = value.slice("cartao:".length) || null;
      // Limpa a conta antes de validar: evita o erro momentâneo de "conta ou cartão".
      setValue("contaId", null, { shouldDirty: true, shouldValidate: false });
      setValue("cartaoId", nextCartaoId, {
        shouldDirty: true,
        shouldValidate: false,
      });
      setValue("faturaChaveOverride", null, { shouldDirty: true });
      setValue("pago", false);
      if (tipo === "transferencia") {
        setValue("tipo", "despesa");
      }
      void form.trigger(["contaId", "cartaoId"]);
      return;
    }

    setValue("cartaoId", null, { shouldDirty: true, shouldValidate: false });
    setValue("faturaChaveOverride", null, { shouldDirty: true });
    setValue("contaId", value.slice("conta:".length) || null, {
      shouldDirty: true,
      shouldValidate: false,
    });
    void form.trigger(["contaId", "cartaoId"]);
  }

  function toggleChip(chip: "repetir" | "obs" | "tags" | "orcamento") {
    setActiveChip((current) => (current === chip ? null : chip));
  }

  function applySuggestion(suggestion: RecentDescription) {
    setValue("descricao", suggestion.descricao, {
      shouldDirty: true,
      shouldValidate: true,
    });

    if (!categoriaId && suggestion.categoriaId) {
      const category = formData.categories.find(
        (item) => item.id === suggestion.categoriaId && !item.deletedAt,
      );
      if (category) {
        setValue("categoriaId", category.id, { shouldValidate: true });
      }
    }

    if (valor === 0 && suggestion.valor > 0) {
      setValue("valor", suggestion.valor, { shouldValidate: true });
    }

    if (!accountTouched && !cartaoId && suggestion.contaId) {
      const account = formData.accounts.find(
        (item) => item.id === suggestion.contaId && !item.arquivada,
      );
      if (account) setValue("contaId", account.id);
    }

    setDescriptionOpen(false);
  }

  async function save(
    values: TransactionFormValues,
    keepOpen: boolean,
    saveScope: Scope,
    detach?: DetachMode,
    aplicarValor?: boolean,
  ) {
    const result =
      mode === "edit" && transaction
        ? await updateTransactionAction({
            ...values,
            id: transaction.id,
            scope: saveScope,
            detach,
            aplicarValor,
          })
        : await createTransactionAction(values);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    lastUsedRef.current = {
      contaId: values.contaId,
      cartaoId: values.cartaoId,
    };

    if (result.budgetNotice) {
      toast({
        description: result.budgetNotice.message,
        tone: result.budgetNotice.tone,
      });
    }

    if (forecastHint?.temAlerta && forecastHint.periodo) {
      toast({
        description: `Previsão: saldo negativo a partir de ${formatMonthShort(
          forecastHint.periodo.inicio.slice(0, 7),
        )}. Menor saldo: ${formatCurrency(forecastHint.periodo.menorSaldo)}.`,
        tone: "warning",
      });
    }

    if (mode === "edit") {
      skipConfirmRef.current = true;
      onOpenChange(false);
      onSaved();
      return;
    }

    if (keepOpen) {
      reset(
        buildDefaults(
          null,
          formData,
          "create",
          initialCartaoId,
          initialDate,
          lastUsedRef.current,
        ),
      );
      setActiveChip(null);
      setServerError(null);
      setKeypadOpen(true);
      setCalculatorOpen(false);
      setCalculatorLeft(null);
      setCalculatorOperator(null);
      setCalculatorFresh(false);
      onSaved();
      requestAnimationFrame(() => {
        // Mobile: o campo grande (cabeçalho). Desktop: o campo do formulário.
        (
          document.getElementById("transaction-valor") ??
          document.getElementById("transaction-valor-desktop")
        )?.focus();
      });
      return;
    }

    skipConfirmRef.current = true;
    onOpenChange(false);
    onSaved();
  }

  async function persist(values: TransactionFormValues, keepOpen: boolean) {
    setServerError(null);

    if (formData.accounts.length === 0) {
      setServerError("Cadastre uma conta antes de criar lançamentos.");
      return;
    }

    // Em lançamentos agrupados o alcance é escolhido na hora de salvar.
    if (mode === "edit" && transaction && isGrouped) {
      if (values.repeticao === "nenhuma") {
        setPendingDetach({ values, keepOpen });
        setDetachPromptOpen(true);
        return;
      }
      setPendingSave({ values, keepOpen });
      setScopePromptOpen(true);
      return;
    }

    await save(values, keepOpen, scope);
  }

  function handleDetachChoice(mode: DetachMode) {
    const pending = pendingDetach;
    setDetachPromptOpen(false);
    setPendingDetach(null);
    if (!pending) return;
    void save(pending.values, pending.keepOpen, "single", mode);
  }

  function handleSaveScope(
    choice: Scope,
    options?: { aplicarValor?: boolean },
  ) {
    const pending = pendingSave;
    setScopePromptOpen(false);
    setPendingSave(null);
    if (!pending) return;
    void save(
      pending.values,
      pending.keepOpen,
      choice,
      undefined,
      options?.aplicarValor,
    );
  }

  function setValor(next: number) {
    setValue("valor", next, {
      shouldValidate: true,
      shouldDirty: true,
    });
  }

  /** Guarda a posição do cursor (dígitos) e desenha o caret no lugar certo. */
  function syncValorCaret() {
    const input = valorInputRef.current;
    if (!input) return;
    const display = input.value;
    const caret = caretToSequence(input.selectionStart ?? display.length, display.length);
    setValorCaret(caret);
  }

  /** Depois de editar pelo cursor, reposiciona o caret na string nova. */
  function applyCaretAfterRender(sequenceCaret: number) {
    window.requestAnimationFrame(() => {
      const input = valorInputRef.current;
      if (!input) return;
      const target = sequenceToCaret(sequenceCaret, input.value.length);
      input.setSelectionRange(target, target);
    });
  }

  function handleValorSelect() {
    syncValorCaret();
  }

  /**
   * O campo usa `inputMode="none"`: o teclado do sistema não abre. Mesmo
   * assim, teclas físicas (desktop/tablet com teclado) são tratadas aqui,
   * respeitando a posição do cursor.
   */
  function handleValorInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const typed = event.target.value;
    const previous = keypadText;
    if (typed === previous) return;

    // Descobre o que mudou em relação à exibição anterior.
    let prefix = 0;
    while (
      prefix < typed.length &&
      prefix < previous.length &&
      typed[prefix] === previous[prefix]
    ) {
      prefix += 1;
    }
    let suffix = 0;
    while (
      suffix < typed.length - prefix &&
      suffix < previous.length - prefix &&
      typed[typed.length - 1 - suffix] === previous[previous.length - 1 - suffix]
    ) {
      suffix += 1;
    }
    const inserted = typed.slice(prefix, typed.length - suffix).replace(/\D/g, "");
    const removed = previous.slice(prefix, previous.length - suffix).replace(/\D/g, "");

    if (inserted) {
      const at = caretToSequence(prefix, previous.length);
      const next = insertKeypadDigits(valor, at, inserted);
      setValor(next.cents);
      setValorCaret(next.caret);
      applyCaretAfterRender(next.caret);
      return;
    }
    if (removed) {
      let state = { cents: valor, caret: caretToSequence(prefix + removed.length, previous.length) };
      for (let index = 0; index < removed.length; index += 1) {
        state = backspaceKeypad(state.cents, state.caret);
      }
      setValor(state.cents);
      setValorCaret(state.caret);
      applyCaretAfterRender(state.caret);
    }
  }

  function handleValorInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === "Tab" || event.key === "Escape") {
      return;
    }
    // Setas e Home/End movem o cursor normalmente; o resto é tratado pelo app.
    if (
      event.key.startsWith("Arrow") ||
      event.key === "Home" ||
      event.key === "End"
    ) {
      window.setTimeout(syncValorCaret, 0);
      return;
    }
    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      const at = valorCaret ?? keypadText.replace(/\D/g, "").length;
      const next = backspaceKeypad(valor, event.key === "Delete" ? at + 1 : at);
      setValor(next.cents);
      setValorCaret(next.caret);
      applyCaretAfterRender(next.caret);
      return;
    }
    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      const at = valorCaret ?? keypadText.replace(/\D/g, "").length;
      const next = insertKeypadDigits(valor, at, event.key);
      setValor(next.cents);
      setValorCaret(next.caret);
      applyCaretAfterRender(next.caret);
    }
  }

  function handleKeypadKey(key: string) {
    const base = calculatorFresh ? 0 : valor;
    // Sem cursor posicionado, mantém o comportamento do teclado (entra à
    // direita). Com cursor, o dígito/apagar acontece naquela posição.
    if (!calculatorFresh && valorCaret !== null && /^\d{1,2}$/.test(key)) {
      const next = insertKeypadDigits(base, valorCaret, key);
      setValor(next.cents);
      setValorCaret(next.caret);
      applyCaretAfterRender(next.caret);
      return;
    }
    if (!calculatorFresh && valorCaret !== null && key === "backspace") {
      const next = backspaceKeypad(base, valorCaret);
      setValor(next.cents);
      setValorCaret(next.caret);
      applyCaretAfterRender(next.caret);
      return;
    }
    setValor(applyKeypadKey(base, key));
    setValorCaret(null);
    if (calculatorFresh && /^\d/.test(key)) setCalculatorFresh(false);
  }

  function handleCalculatorOperator(operator: KeypadOperator) {
    if (calculatorLeft === null) {
      setCalculatorLeft(valor);
    } else if (calculatorOperator && !calculatorFresh) {
      setCalculatorLeft(
        applyCalculatorOperator(calculatorLeft, valor, calculatorOperator),
      );
    }
    setCalculatorOperator(operator);
    setCalculatorFresh(true);
    setValor(0);
  }

  function handleCalculatorEquals() {
    if (calculatorLeft === null || !calculatorOperator) return;
    const result = applyCalculatorOperator(
      calculatorLeft,
      calculatorFresh ? 0 : valor,
      calculatorOperator,
    );
    setValor(result);
    setCalculatorLeft(null);
    setCalculatorOperator(null);
    setCalculatorFresh(false);
  }

  function handleCalculatorClear() {
    setCalculatorLeft(null);
    setCalculatorOperator(null);
    setCalculatorFresh(false);
    setValor(0);
  }

  function toggleCalculator() {
    if (calculatorOpen) {
      if (calculatorLeft !== null && calculatorOperator) {
        setValor(
          applyCalculatorOperator(
            calculatorLeft,
            calculatorFresh ? 0 : valor,
            calculatorOperator,
          ),
        );
      }
      setCalculatorLeft(null);
      setCalculatorOperator(null);
      setCalculatorFresh(false);
    }
    setCalculatorOpen(!calculatorOpen);
  }

  const onSubmit = handleSubmit((values) =>
    persist({ ...values, orcamentoRateio }, false),
  );
  const onSubmitAndNew = handleSubmit((values) =>
    persist({ ...values, orcamentoRateio }, true),
  );

  function handleOpenChange(next: boolean) {
    if (next) {
      onOpenChange(true);
      return;
    }

    if (skipConfirmRef.current) {
      skipConfirmRef.current = false;
      onOpenChange(false);
      return;
    }

    if (isDirty && !formState.isSubmitting) {
      setConfirmCloseOpen(true);
      return;
    }

    onOpenChange(false);
  }

  async function handleCreateTag(
    current: string[],
    setIds: (ids: string[]) => void,
  ) {
    const nome = newTagName.trim();
    if (!nome || creatingTag) return;

    const existing = [...formData.tags, ...extraTags].find(
      (tag) => tag.nome.toLowerCase() === nome.toLowerCase(),
    );
    if (existing) {
      if (!current.includes(existing.id)) setIds([...current, existing.id]);
      setNewTagName("");
      return;
    }

    setCreatingTag(true);
    const result = await createTagAction({ nome });
    setCreatingTag(false);

    if (!result.ok || !result.id) {
      setServerError(result.ok ? "Não foi possível criar a tag." : result.error);
      return;
    }

    setExtraTags((tags) => [...tags, { id: result.id!, nome }]);
    setIds([...current, result.id]);
    setNewTagName("");
  }

  function handleFormKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (mode === "create") void onSubmitAndNew();
      else void onSubmit();
      return;
    }

    if (event.key !== "Enter" || event.shiftKey || event.defaultPrevented) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.tagName === "TEXTAREA") return;
    if (
      target.tagName === "BUTTON" ||
      target.tagName === "A" ||
      target.getAttribute("role") === "button"
    ) {
      return;
    }

    event.preventDefault();
    void onSubmit();
  }

  const hasAccounts = formData.accounts.length > 0;
  const headerTone =
    tipo === "receita"
      ? "bg-emerald text-white"
      : tipo === "transferencia"
        ? "bg-info text-white"
        : "bg-terracotta text-white";

  const suggestionList =
    descriptionOpen && suggestions.length > 0 ? (
      <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-border bg-popover shadow-lg max-sm:shadow-md">
        {suggestions.map((suggestion) => (
          <button
            key={`${suggestion.descricao}-${suggestion.valor}`}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => applySuggestion(suggestion)}
            className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent"
          >
            <span className="min-w-0 flex-1 truncate">
              {suggestion.descricao}
              {suggestion.categoriaNome && (
                <span className="ml-2 text-xs text-muted-foreground">
                  {suggestion.categoriaNome}
                </span>
              )}
            </span>
            <span className="tabular text-xs text-muted-foreground">
              {formatCurrency(suggestion.valor)}
            </span>
          </button>
        ))}
      </div>
    ) : null;

  const keypadText = keypadDisplay(valor);
  const calculatorExpression =
    calculatorOpen && calculatorLeft !== null && calculatorOperator
      ? `${formatCurrency(calculatorLeft)} ${
          calculatorOperator === "+" ? "+" : "−"
        } ${calculatorFresh ? "…" : formatCurrency(valor)}`
      : null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className={cn(
          isMobile
            ? "!inset-0 !h-[var(--verde-form-h,100dvh)] !max-h-[var(--verde-form-h,100dvh)] !w-full !max-w-none !translate-x-0 !translate-y-0 !overflow-hidden !rounded-none !border-0 p-0"
            : "max-h-[var(--verde-sheet-max-h,92dvh)] overflow-hidden p-0 sm:max-h-[90dvh] sm:max-w-[700px]",
        )}
        showClose={false}
      >
        <form
          onSubmit={onSubmit}
          onKeyDown={handleFormKeyDown}
          className={cn(
            "flex flex-col",
            isMobile
              ? "h-full"
              : "max-h-[var(--verde-sheet-max-h,92dvh)] sm:max-h-[90dvh]",
          )}
        >
          {isMobile ? (
            <div className={cn("shrink-0 px-4 pb-1 pt-1", headerTone)}>
              <div className="flex h-12 items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {mode === "edit" ? "Editar lançamento" : "Novo lançamento"}
                </p>
                <button
                  type="button"
                  onClick={() => handleOpenChange(false)}
                  aria-label="Fechar"
                  className="grid h-12 w-12 place-items-center rounded-xl bg-black/10 transition-colors active:bg-black/20"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {canChangeType ? (
                <div
                  role="tablist"
                  aria-label="Tipo de lançamento"
                  className="mt-1 flex h-10 rounded-full bg-black/20 p-0.5"
                >
                  {(["despesa", "receita", "transferencia"] as TransactionType[])
                    .filter((type) => !(isCard && type === "transferencia"))
                    .map((type) => (
                      <button
                        key={type}
                        type="button"
                        role="tab"
                        aria-selected={tipo === type}
                        onClick={() => handleTypeChange(type)}
                        className={cn(
                          "h-9 flex-1 rounded-full px-1 text-xs font-semibold transition-colors",
                          tipo === type
                            ? "bg-card text-foreground shadow-sm"
                            : "text-current opacity-75 hover:opacity-100",
                        )}
                      >
                        {isCard && type === "receita"
                          ? "Estorno/crédito"
                          : TYPE_LABELS[type]}
                      </button>
                    ))}
                </div>
              ) : (
                <p className="mt-1 flex h-10 items-center justify-center text-xs opacity-80">
                  {TYPE_LABELS[tipo]}
                </p>
              )}

              <div className="mt-1 flex h-14 items-center justify-between gap-3">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="text-xl font-medium opacity-80">R$</span>
                  {/* Campo de valor do mobile: permite posicionar o cursor para
                      corrigir um dígito. A digitação continua no teclado do app
                      (inputMode="none"), então o teclado do sistema não abre. */}
                  <input
                    id="transaction-valor"
                    ref={valorInputRef}
                    type="text"
                    inputMode="none"
                    autoComplete="off"
                    aria-label="Valor do lançamento"
                    aria-invalid={Boolean(formState.errors.valor)}
                    value={keypadText}
                    onChange={handleValorInputChange}
                    onKeyDown={handleValorInputKeyDown}
                    onSelect={handleValorSelect}
                    onClick={handleValorSelect}
                    onFocus={() => setKeypadOpen(true)}
                    className={cn(
                      "min-w-0 cursor-text bg-transparent font-display font-bold leading-none tracking-tight tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-current/40 rounded-md",
                      keypadText.length > 9 ? "text-3xl" : "text-[2.75rem]",
                    )}
                  />
                  {isCard && (
                    <span className="shrink-0 rounded-full bg-black/15 px-2 py-0.5 text-xs font-semibold">
                      Na fatura
                    </span>
                  )}
                </div>
                {!isCard && (
                  <button
                    type="button"
                    onClick={() =>
                      setValue("pago", !pago, { shouldDirty: true })
                    }
                    disabled={paidLocked}
                    aria-label={
                      pago ? "Marcar como não pago" : "Marcar como pago"
                    }
                    aria-pressed={pago}
                    className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-black/15 px-3 text-xs font-semibold disabled:opacity-50"
                  >
                    {pago ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Circle className="h-4 w-4" aria-hidden="true" />
                    )}
                    {pago ? "Pago" : "Não pago"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div
              className={cn(
                "flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5 text-white sm:flex-nowrap sm:gap-3 sm:px-5 sm:py-3",
                headerTone,
              )}
            >
              <DialogHeader className="min-w-0 flex-1">
                <DialogTitle className="text-base">
                  {mode === "edit" ? "Editar lançamento" : "Novo lançamento"}
                </DialogTitle>
                {mode === "edit" && isGrouped && (
                  <p className="text-xs opacity-80">
                    Alterações recorrentes pedem o alcance ao salvar.
                  </p>
                )}
              </DialogHeader>

              {canChangeType ? (
                <div
                  role="tablist"
                  aria-label="Tipo de lançamento"
                  className="order-3 flex w-full gap-0.5 rounded-xl bg-black/10 p-0.5 sm:order-2 sm:mr-12 sm:ml-auto sm:w-auto"
                >
                  {(
                    ["despesa", "receita", "transferencia"] as TransactionType[]
                  )
                    .filter((type) => !(isCard && type === "transferencia"))
                    .map((type) => (
                      <button
                        key={type}
                        type="button"
                        role="tab"
                        aria-selected={tipo === type}
                        onClick={() => handleTypeChange(type)}
                        className={cn(
                          "h-10 flex-1 rounded-lg px-2 text-xs font-medium transition-colors sm:h-9 sm:flex-none sm:px-3",
                          tipo === type
                            ? "bg-card text-foreground shadow-sm"
                            : "text-current opacity-70 hover:opacity-100",
                        )}
                      >
                        {isCard && type === "receita"
                          ? "Estorno/crédito"
                          : TYPE_LABELS[type]}
                      </button>
                    ))}
                </div>
              ) : (
                <Badge variant={TYPE_BADGE[tipo]} className="order-3 sm:order-2">
                  {TYPE_LABELS[tipo]}
                </Badge>
              )}

              <button
                type="button"
                onClick={() => handleOpenChange(false)}
                aria-label="Fechar"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-black/10 hover:bg-black/20 sm:order-3"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          )}

          <div
            className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
            onPointerDownCapture={() => setKeypadOpen(false)}
          >
            {serverError && (
              <div className="mb-4">
                <FormError message={serverError} />
              </div>
            )}

            {!hasAccounts && (
              <div className="mb-4 rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
                Cadastre uma conta antes de lançar.{" "}
                <Link href="/contas" className="font-medium underline">
                  Criar conta
                </Link>
              </div>
            )}

            <div className="space-y-6">
              {isMobile && (
                <div className="col-span-full divide-y divide-border">
                  <div className="flex min-h-14 items-center gap-3 py-1">
                    <PencilLine
                      className="h-5 w-5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="transaction-descricao"
                        className="block text-xs text-muted-foreground"
                      >
                        Descrição
                      </label>
                      <div className="relative mt-0.5">
                        <Input
                          id="transaction-descricao"
                          placeholder={
                            tipo === "transferencia"
                              ? "Transferência para poupança"
                              : "Ex.: Mercado do mês"
                          }
                          autoComplete="off"
                          aria-invalid={Boolean(formState.errors.descricao)}
                          onFocus={(event) => {
                            setDescriptionOpen(true);
                            const input = event.currentTarget;
                            window.setTimeout(() => {
                              input.scrollIntoView({
                                block: "center",
                                behavior: "smooth",
                              });
                            }, 250);
                          }}
                          onKeyDown={(event) => {
                            if (
                              event.key === "Enter" &&
                              !event.ctrlKey &&
                              !event.metaKey &&
                              descriptionOpen &&
                              suggestions[0]
                            ) {
                              event.preventDefault();
                              applySuggestion(suggestions[0]);
                            }
                          }}
                          className="h-7 border-0 bg-transparent p-0 text-base font-medium shadow-none focus-visible:ring-0"
                          {...register("descricao", {
                            onBlur: () =>
                              window.setTimeout(
                                () => setDescriptionOpen(false),
                                150,
                              ),
                          })}
                        />
                        {suggestionList}
                      </div>
                    </div>
                  </div>

                  <Controller
                    control={control}
                    name="data"
                    render={({ field }) => (
                      <DatePicker
                        id="transaction-data"
                        rowMode
                        value={field.value}
                        onChange={field.onChange}
                        disabled={!canChangeDate}
                        aria-invalid={Boolean(formState.errors.data)}
                      />
                    )}
                  />

                  {tipo === "transferencia" ? (
                    <>
                      <Controller
                        control={control}
                        name="contaId"
                        render={({ field }) => (
                          <SourceSelect
                            id="transaction-conta"
                            rowMode={{ icon: Wallet, label: "Origem" }}
                            value={field.value ? `conta:${field.value}` : ""}
                            onChange={(next) => {
                              setAccountTouched(true);
                              field.onChange(
                                next.slice("conta:".length) || null,
                              );
                            }}
                            accounts={formData.accounts}
                            cards={[]}
                            accountsOnly
                            title="Conta de origem"
                            aria-invalid={Boolean(formState.errors.contaId)}
                          />
                        )}
                      />
                      <div
                        className="flex items-center justify-center py-0.5 text-muted-foreground"
                        aria-hidden="true"
                      >
                        <ArrowRight className="h-4 w-4 rotate-90" />
                      </div>
                      <Controller
                        control={control}
                        name="contaDestinoId"
                        render={({ field }) => (
                          <SourceSelect
                            id="transaction-destino"
                            rowMode={{ icon: Wallet, label: "Destino" }}
                            value={field.value ? `conta:${field.value}` : ""}
                            onChange={(next) =>
                              field.onChange(
                                next.slice("conta:".length) || null,
                              )
                            }
                            accounts={formData.accounts}
                            cards={[]}
                            accountsOnly
                            excludeAccountId={contaId}
                            title="Conta de destino"
                            placeholder="Selecione"
                            aria-invalid={Boolean(
                              formState.errors.contaDestinoId,
                            )}
                          />
                        )}
                      />
                    </>
                  ) : (
                    <SourceSelect
                      id="transaction-conta"
                      rowMode={{ icon: Wallet, label: "Conta/Cartão" }}
                      value={
                        cartaoId
                          ? `cartao:${cartaoId}`
                          : contaId
                            ? `conta:${contaId}`
                            : ""
                      }
                      aria-invalid={Boolean(
                        formState.errors.contaId || formState.errors.cartaoId,
                      )}
                      onChange={handleSourceChange}
                      accounts={formData.accounts}
                      cards={formData.cards}
                      emptyLabel="Nenhuma conta ou cartão"
                    />
                  )}

                  {tipo !== "transferencia" && (
                    <Controller
                      control={control}
                      name="categoriaId"
                      render={({ field }) => (
                        <CategorySelect
                          id="transaction-categoria"
                          rowMode={{ icon: Tag, label: "Categoria" }}
                          options={categoryOptions}
                          value={field.value}
                          onChange={field.onChange}
                          disabled={formState.isSubmitting}
                        />
                      )}
                    />
                  )}

                  {isCard && selectedCard && cardInvoiceKey && (
                    <button
                      type="button"
                      id="transaction-fatura"
                      onClick={() => setInvoiceSheetOpen(true)}
                      aria-haspopup="dialog"
                      aria-expanded={invoiceSheetOpen}
                      className="flex min-h-14 w-full items-center gap-3 py-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CreditCard
                        className="h-5 w-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs text-muted-foreground">
                          Fatura
                        </span>
                        <span className="mt-0.5 block truncate text-base font-medium">
                          {formatMonthTitle(
                            effectiveInvoiceKey ?? cardInvoiceKey,
                          )}{" "}
                          · vence{" "}
                          {formatDate(
                            (effectiveInvoiceDates ?? cardInvoiceDates)!
                              .vencimento,
                          ).slice(0, 5)}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  {passouDoFechamento && !faturaManual && (
                    <p className="py-2 text-xs text-amber">
                      Passou do fechamento (dia{" "}
                      {selectedCard?.diaFechamento}). Sugerimos{" "}
                      {formatMonthTitle(sugestaoFatura ?? "")}.{" "}
                      <button
                        type="button"
                        onClick={() =>
                          setValue("faturaChaveOverride", sugestaoFatura, {
                            shouldDirty: true,
                            shouldValidate: true,
                          })
                        }
                        className="min-h-11 font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Usar
                      </button>
                    </p>
                  )}
                </div>
              )}

              {isMobile && (
                <div className="col-span-full space-y-1 px-1">
                  <FieldError message={formState.errors.descricao?.message} />
                  <FieldError message={formState.errors.valor?.message} />
                  <FieldError message={formState.errors.data?.message} />
                  <FieldError message={formState.errors.contaId?.message} />
                  <FieldError message={formState.errors.cartaoId?.message} />
                  <FieldError
                    message={formState.errors.categoriaId?.message}
                  />
                </div>
              )}

              {/* Desktop: campos completos. No mobile as linhas compactas acima
                  já são os mesmos campos (um bloco por viewport, ids únicos). */}
              {!isMobile && (
                <div className="space-y-2">
                  <FieldLabel htmlFor="transaction-descricao">
                    Descrição
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="transaction-descricao"
                      placeholder={
                        tipo === "transferencia"
                          ? "Transferência para poupança"
                          : "Ex.: Mercado do mês"
                      }
                      autoComplete="off"
                      aria-invalid={Boolean(formState.errors.descricao)}
                      onFocus={() => setDescriptionOpen(true)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.ctrlKey &&
                          !event.metaKey &&
                          descriptionOpen &&
                          suggestions[0]
                        ) {
                          event.preventDefault();
                          applySuggestion(suggestions[0]);
                        }
                      }}
                      {...register("descricao", {
                        onBlur: () =>
                          window.setTimeout(
                            () => setDescriptionOpen(false),
                            150,
                          ),
                      })}
                    />
                    {suggestionList}
                  </div>
                  <FieldError message={formState.errors.descricao?.message} />
                </div>
              )}

              {/* Data e Valor na mesma linha no desktop. No mobile a data e o
                  valor já estão nas linhas compactas e no cabeçalho. */}
              {!isMobile && (
                <div className="grid gap-6 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
                  <div className="space-y-2">
                    <div className="flex min-h-7 items-center">
                      <FieldLabel htmlFor="transaction-data">Data</FieldLabel>
                    </div>
                    <Controller
                      control={control}
                      name="data"
                      render={({ field }) => (
                        <DatePicker
                          id="transaction-data"
                          value={field.value}
                          onChange={field.onChange}
                          disabled={!canChangeDate}
                          className="h-14 text-base tabular"
                          aria-invalid={Boolean(formState.errors.data)}
                        />
                      )}
                    />
                    <FieldError message={formState.errors.data?.message} />
                  </div>

                  {/* Valor do desktop. No mobile o campo é o número grande do
                      cabeçalho, para não duplicar. */}
                  <div className="space-y-2">
                    <div className="flex min-h-7 items-center justify-between gap-2">
                      <FieldLabel htmlFor="transaction-valor-desktop">
                        {isInstallment ? "Valor da parcela" : "Valor"}
                      </FieldLabel>
                      {isCard ? (
                        <Badge variant="secondary" className="shrink-0">
                          Na fatura
                        </Badge>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setValue("pago", !pago, {
                              shouldDirty: true,
                              shouldValidate: true,
                            })
                          }
                          disabled={paidLocked}
                          aria-pressed={pago}
                          title={
                            paidLocked
                              ? "O status é mantido ao editar vários lançamentos"
                              : pago
                                ? "Marcar como não pago"
                                : "Marcar como pago"
                          }
                          className={cn(
                            "inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
                            pago
                              ? "border-primary/40 bg-primary/10 text-primary"
                              : "border-amber/40 bg-amber/10 text-amber",
                          )}
                        >
                          {pago ? (
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <Circle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                          {pago ? "Pago" : "A receber"}
                        </button>
                      )}
                    </div>
                    <Controller
                      control={control}
                      name="valor"
                      render={({ field }) => (
                        <CurrencyInput
                          id="transaction-valor-desktop"
                          value={field.value}
                          onChange={field.onChange}
                          autoFocus
                          className="h-14 !text-4xl font-semibold"
                          aria-invalid={Boolean(formState.errors.valor)}
                        />
                      )}
                    />
                    <FieldError message={formState.errors.valor?.message} />
                  </div>
                </div>
              )}

              {/* Alerta de previsão */}
              {tipo !== "transferencia" &&
                forecastHint?.temAlerta &&
                forecastHint.periodo && (
                <div
                  aria-live="polite"
                  className="flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-xs text-muted-foreground"
                >
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <p>
                      Com esta compra, seu saldo fica negativo a partir de{" "}
                      <span className="font-medium text-destructive">
                        {formatMonthShort(
                          forecastHint.periodo.inicio.slice(0, 7),
                        )}
                      </span>
                      {forecastHint.periodo.eventoInicial?.parcelaAtual &&
                      (forecastHint.periodo.eventoInicial.parcelaTotal ?? 0) > 1
                        ? ` (parcela ${forecastHint.periodo.eventoInicial.parcelaAtual}/${forecastHint.periodo.eventoInicial.parcelaTotal})`
                        : ""}
                      . Menor saldo:{" "}
                      <span className="font-medium text-destructive">
                        {formatCurrency(forecastHint.periodo.menorSaldo)}
                      </span>
                      .{" "}
                      {forecastHint.periodo.recuperacao
                        ? `Volta ao positivo em ${formatMonthShort(
                            forecastHint.periodo.recuperacao.data.slice(0, 7),
                          )} com ${forecastHint.periodo.recuperacao.descricao}.`
                        : "Sem previsão de recuperação no horizonte."}
                    </p>
                    {forecastHint.maxParcela &&
                      forecastHint.maxParcela.valorParcela > 0 && (
                        <p className="flex flex-wrap items-center gap-1.5">
                          <span>
                            Para não ficar negativo, o máximo por parcela é{" "}
                            <strong>
                              {formatCurrency(
                                forecastHint.maxParcela.valorParcela,
                              )}
                            </strong>
                            .
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const next =
                                baseValor === "total"
                                  ? forecastHint.maxParcela!.valorTotal
                                  : forecastHint.maxParcela!.valorParcela;
                              setValue("valor", next, {
                                shouldValidate: true,
                                shouldDirty: true,
                              });
                            }}
                            className="min-h-11 rounded-md border border-primary/40 px-2 font-medium text-primary hover:bg-primary/10"
                          >
                            Usar{" "}
                            {formatCurrency(
                              forecastHint.maxParcela.valorParcela,
                            )}
                          </button>
                        </p>
                      )}
                  </div>
                </div>
              )}

              {/* Conta/Cartão | Fatura — a fatura só existe com cartão e não é
                  repetida nas linhas compactas do mobile. */}
              {tipo === "transferencia"
                ? !isMobile && (
                    <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                      <div className="space-y-2">
                        <FieldLabel htmlFor="transaction-conta">
                          Origem
                        </FieldLabel>
                        <Controller
                          control={control}
                          name="contaId"
                          render={({ field }) => (
                            <SourceSelect
                              id="transaction-conta"
                              value={field.value ? `conta:${field.value}` : ""}
                              onChange={(next) => {
                                setAccountTouched(true);
                                field.onChange(
                                  next.slice("conta:".length) || null,
                                );
                              }}
                              accounts={formData.accounts}
                              cards={[]}
                              accountsOnly
                              title="Conta de origem"
                              aria-invalid={Boolean(formState.errors.contaId)}
                            />
                          )}
                        />
                        <FieldError
                          message={formState.errors.contaId?.message}
                        />
                      </div>

                      <ArrowRight
                        className="mb-3 h-4 w-4 text-muted-foreground"
                        aria-hidden="true"
                      />

                      <div className="space-y-2">
                        <FieldLabel htmlFor="transaction-destino">
                          Destino
                        </FieldLabel>
                        <Controller
                          control={control}
                          name="contaDestinoId"
                          render={({ field }) => (
                            <SourceSelect
                              id="transaction-destino"
                              value={field.value ? `conta:${field.value}` : ""}
                              onChange={(next) =>
                                field.onChange(
                                  next.slice("conta:".length) || null,
                                )
                              }
                              accounts={formData.accounts}
                              cards={[]}
                              accountsOnly
                              excludeAccountId={contaId}
                              title="Conta de destino"
                              placeholder="Selecione"
                              aria-invalid={Boolean(
                                formState.errors.contaDestinoId,
                              )}
                            />
                          )}
                        />
                        <FieldError
                          message={formState.errors.contaDestinoId?.message}
                        />
                      </div>
                    </div>
                  )
                : null}

              {/* Conta/Categoria (desktop) e a fatura (também no mobile). */}
              {tipo !== "transferencia" && (
                <div className="grid gap-6 sm:grid-cols-2">
                  {!isMobile && (
                    <div className="space-y-2">
                      <FieldLabel htmlFor="transaction-conta">
                        {isCard ? "Cartão" : "Conta"}
                      </FieldLabel>
                      <SourceSelect
                        id="transaction-conta"
                        value={
                          cartaoId
                            ? `cartao:${cartaoId}`
                            : contaId
                              ? `conta:${contaId}`
                              : ""
                        }
                        aria-invalid={Boolean(
                          formState.errors.contaId ||
                            formState.errors.cartaoId,
                        )}
                        onChange={handleSourceChange}
                        accounts={formData.accounts}
                        cards={formData.cards}
                        emptyLabel="Nenhuma conta ou cartão"
                      />
                      <FieldError message={formState.errors.contaId?.message} />
                      <FieldError
                        message={formState.errors.cartaoId?.message}
                      />
                    </div>
                  )}

                  {!isMobile && (
                    <div className="space-y-2 sm:contents">
                      <Controller
                        control={control}
                        name="categoriaId"
                        render={({ field }) => (
                          <CategorySelect
                            id="transaction-categoria"
                            inline
                            inlineLarguraTotal
                            label="Categoria"
                            options={categoryOptions}
                            value={field.value}
                            onChange={field.onChange}
                            disabled={formState.isSubmitting}
                          />
                        )}
                      />
                      <FieldError
                        message={formState.errors.categoriaId?.message}
                      />
                    </div>
                  )}

                  {!isMobile && isCard && selectedCard && cardInvoiceKey && (
                    <div className="space-y-2 sm:col-start-1">
                      <FieldLabel htmlFor="transaction-fatura-desktop">
                        Fatura
                      </FieldLabel>
                      {showInvoicePicker ? (
                        <NativeSelect
                          id="transaction-fatura-desktop"
                          value={effectiveInvoiceKey ?? cardInvoiceKey}
                          onChange={(event) => {
                            const next = event.target.value;
                            setValue(
                              "faturaChaveOverride",
                              next === cardInvoiceKey ? null : next,
                              {
                                shouldDirty: true,
                                shouldValidate: true,
                              },
                            );
                          }}
                        >
                          {invoiceOptions.map((key) => {
                            const dates = datasDaFatura(key, selectedCard);
                            return (
                              <option key={key} value={key}>
                                {formatMonthTitle(key)} · vence{" "}
                                {formatDate(dates.vencimento).slice(0, 5)}
                              </option>
                            );
                          })}
                        </NativeSelect>
                      ) : (
                        <p className="flex h-12 items-center gap-1.5 rounded-xl border border-border bg-muted/30 px-3 text-xs text-muted-foreground">
                          <CreditCard
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: selectedCard.cor }}
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {formatMonthTitle(
                              effectiveInvoiceKey ?? cardInvoiceKey,
                            )}{" "}
                            · vence{" "}
                            {formatDate(
                              (effectiveInvoiceDates ?? cardInvoiceDates)!
                                .vencimento,
                            ).slice(0, 5)}
                          </span>
                        </p>
                      )}
                      {passouDoFechamento && !faturaManual && (
                        <p className="text-xs text-amber">
                          Passou do fechamento (dia{" "}
                          {selectedCard.diaFechamento}). Sugerimos{" "}
                          {formatMonthTitle(sugestaoFatura ?? "")}.{" "}
                          <button
                            type="button"
                            onClick={() =>
                              setValue(
                                "faturaChaveOverride",
                                sugestaoFatura,
                                {
                                  shouldDirty: true,
                                  shouldValidate: true,
                                },
                              )
                            }
                            className="min-h-11 font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Usar
                          </button>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Mais opções: chips de mesma natureza, sem item inativo. */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Mais opções
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <AdvancedChip
                    icon={Repeat}
                    label={repetitionChipLabel}
                    active={
                      (mode === "edit" && isGrouped) || repeticao !== "nenhuma"
                    }
                    open={activeChip === "repetir"}
                    onClick={() => toggleChip("repetir")}
                    title={
                      mode === "edit"
                        ? "Alterar a repetição ou o parcelamento"
                        : "Repetir"
                    }
                  />
                  <AdvancedChip
                    icon={Target}
                    label={
                      temRateio
                        ? `Dividido · ${orcamentoRateio.length}`
                        : orcamentoIgnorado
                          ? "Sem orçamento"
                          : orcamentoResolvido
                            ? `Orçamento: ${orcamentoResolvido.nome}`
                            : "Orçamento"
                    }
                    active={
                      temRateio ||
                      Boolean(orcamentoResolvido) ||
                      orcamentoDeslocamento !== 0
                    }
                    open={activeChip === "orcamento"}
                    onClick={() => toggleChip("orcamento")}
                    dot={
                      temRateio ||
                      Boolean(orcamentoResolvido) ||
                      (orcamentoDeslocamento !== 0 &&
                        cicloTemOrcamento(ciclosDisponiveis, 0))
                    }
                    title="Ciclo e orçamento desta compra"
                  />
                  <AdvancedChip
                    icon={StickyNote}
                    label="Obs."
                    active={obsHasValue}
                    open={activeChip === "obs"}
                    onClick={() => toggleChip("obs")}
                    dot={obsHasValue}
                    title="Observação"
                  />
                  <AdvancedChip
                    icon={TagsIcon}
                    label={tagsHasValue ? `${tagIds.length} tags` : "Tags"}
                    active={tagsHasValue}
                    open={activeChip === "tags"}
                    onClick={() => toggleChip("tags")}
                    dot={tagsHasValue}
                    title="Tags"
                  />
                </div>
              </div>

              <div>
                <Accordion open={activeChip === "orcamento"}>
                  <BudgetPicker
                    ciclos={ciclos}
                    deslocamento={orcamentoDeslocamento}
                    onDeslocamento={(deslocamento) => {
                      setValue("orcamentoIgnorado", false, {
                        shouldDirty: true,
                      });
                      setValue("orcamentoDeslocamento", deslocamento, {
                        shouldValidate: true,
                        shouldDirty: true,
                      });
                    }}
                    options={
                      budgetOptions.length > 0 ? budgetOptions : rateioOptions
                    }
                    escolhidoId={orcamentoId ?? null}
                    onEscolher={(budgetId) => {
                      setValue("orcamentoIgnorado", false, {
                        shouldDirty: true,
                      });
                      setValue("orcamentoId", budgetId, {
                        shouldDirty: true,
                      });
                      setValue("orcamentoRateio", [], {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    sugerido={sugeridoOption}
                    semOrcamento={Boolean(orcamentoIgnorado)}
                    semOrcamentoExplicito={semOrcamentoExplicito}
                    onSemOrcamento={(ativo) => {
                      setSemOrcamentoExplicito(ativo);
                      setValue("orcamentoIgnorado", ativo, {
                        shouldDirty: true,
                      });
                      if (ativo) {
                        setValue("orcamentoId", null, { shouldDirty: true });
                        setValue("orcamentoRateio", [], {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                      }
                    }}
                    rateio={orcamentoRateio}
                    onRateio={(proximo) => {
                      rateioTocadoRef.current = true;
                      setValue("orcamentoIgnorado", false, {
                        shouldDirty: true,
                      });
                      setValue("orcamentoId", null, { shouldDirty: true });
                      setValue("orcamentoRateio", proximo, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    rateioError={rateioError}
                    valor={valor}
                    totalDoRateio={totalDoRateio}
                    restanteSemOrcamento={restanteSemOrcamento}
                    parcelada={repeticao === "parcelada"}
                    vazio={
                      !temRateio && !sugeridoOption && budgetOptions.length === 0
                    }
                    onUsarOutroCiclo={
                      cicloComOrcamento !== null
                        ? () => {
                            setSemOrcamentoExplicito(false);
                            setValue("orcamentoIgnorado", false, {
                              shouldDirty: true,
                            });
                            setValue(
                              "orcamentoDeslocamento",
                              cicloComOrcamento,
                              { shouldValidate: true, shouldDirty: true },
                            );
                          }
                        : null
                    }
                    acaoOutroCiclo={rotuloCicloComOrcamento}
                  />
                </Accordion>
                <Accordion open={activeChip === "repetir"}>

                  <div className="space-y-2">
                    <div
                      className={cn(
                        "grid gap-1.5",
                        mode === "edit" && isGrouped
                          ? "grid-cols-1 sm:grid-cols-3"
                          : "grid-cols-3",
                      )}
                    >
                      {repetitionOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() =>
                            setValue("repeticao", option.value, {
                              shouldValidate: true,
                            })
                          }
                          disabled={
                            option.value === "parcelada" &&
                            tipo === "transferencia"
                          }
                          className={cn(
                            "min-h-12 whitespace-normal rounded-md border px-2 py-1.5 text-xs font-medium leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-10",
                            repeticao === option.value
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border text-muted-foreground hover:bg-accent",
                          )}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>

                    {mode === "edit" && isGrouped && repeticao === "nenhuma" && (
                      <p className="text-xs text-muted-foreground">
                        {isInstallment
                          ? "A parcela será separada do parcelamento. O alcance é escolhido ao salvar."
                          : "A ocorrência será separada da série. O alcance é escolhido ao salvar."}
                      </p>
                    )}

                    {isKeepFixed && (
                      <p className="text-xs text-muted-foreground">
                        A série continua com a frequência e o fim atuais.
                      </p>
                    )}

                    {isKeepInstallment && (
                      <p className="text-xs text-muted-foreground">
                        O parcelamento atual será mantido.
                      </p>
                    )}

                    {repeticao === "fixa" && !isKeepFixed && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <FieldLabel htmlFor="transaction-frequencia">
                            Frequência
                          </FieldLabel>
                          <NativeSelect
                            id="transaction-frequencia"
                            className="h-10"
                            {...register("frequencia")}
                          >
                            <option value="mensal">Mensal</option>
                            <option value="bimestral">Bimestral (2 meses)</option>
                            <option value="semanal">Semanal</option>
                            <option value="anual">Anual</option>
                          </NativeSelect>
                        </div>
                        <div className="space-y-1">
                          <FieldLabel htmlFor="transaction-data-fim">
                            Data final
                          </FieldLabel>
                          <Controller
                            control={control}
                            name="dataFim"
                            render={({ field }) => (
                              <DatePicker
                                id="transaction-data-fim"
                                value={field.value ?? ""}
                                onChange={(iso) =>
                                  field.onChange(iso || null)
                                }
                                className="h-10"
                              />
                            )}
                          />
                          <FieldError
                            message={formState.errors.dataFim?.message}
                          />
                        </div>
                      </div>
                    )}

                    {repeticao === "parcelada" && !isKeepInstallment && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <FieldLabel htmlFor="transaction-parcelas">
                              Parcelas
                            </FieldLabel>
                            <Input
                              id="transaction-parcelas"
                              type="number"
                              min={2}
                              max={60}
                              inputMode="numeric"
                              className="h-10"
                              {...register("parcelas", {
                                valueAsNumber: true,
                              })}
                            />
                            <FieldError
                              message={formState.errors.parcelas?.message}
                            />
                          </div>
                          <div className="space-y-1">
                            <FieldLabel>Valor é</FieldLabel>
                            <div className="grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setValue("baseValor", "total", {
                                    shouldValidate: true,
                                  })
                                }
                                className={cn(
                                  "h-10 rounded-md border px-1 text-xs font-medium",
                                  baseValor === "total"
                                    ? "border-primary/50 bg-primary/10 text-primary"
                                    : "border-border text-muted-foreground hover:bg-accent",
                                )}
                              >
                                Total
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setValue("baseValor", "parcela", {
                                    shouldValidate: true,
                                  })
                                }
                                className={cn(
                                  "h-10 rounded-md border px-1 text-xs font-medium",
                                  baseValor === "parcela"
                                    ? "border-primary/50 bg-primary/10 text-primary"
                                    : "border-border text-muted-foreground hover:bg-accent",
                                )}
                              >
                                Parcela
                              </button>
                            </div>
                          </div>
                        </div>

                        {installmentPreview ? (
                          <p className="text-xs text-muted-foreground">
                            {parcelas}x de{" "}
                            {formatCurrency(installmentPreview.rest)}
                            {installmentPreview.first !==
                              installmentPreview.rest &&
                              ` (1ª ${formatCurrency(installmentPreview.first)})`}{" "}
                            · total{" "}
                            {formatCurrency(installmentPreview.total)}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            Informe valor e parcelas válidos.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </Accordion>

                <Accordion open={activeChip === "obs"}>
                  <div className="space-y-1">
                    <FieldLabel htmlFor="transaction-observacao">
                      Observação
                    </FieldLabel>
                    <Textarea
                      id="transaction-observacao"
                      placeholder="Opcional"
                      maxLength={1000}
                      className="min-h-[72px]"
                      {...register("observacao")}
                    />
                    <FieldError
                      message={formState.errors.observacao?.message}
                    />
                  </div>
                </Accordion>

                <Accordion open={activeChip === "tags"}>
                  <Controller
                    control={control}
                    name="tagIds"
                    render={({ field }) => (
                      <div className="space-y-2">
                        <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                          {[...formData.tags, ...extraTags].map((tag) => {
                            const checked = field.value.includes(tag.id);
                            return (
                              <label
                                key={tag.id}
                                htmlFor={`transaction-tag-${tag.id}`}
                                className={cn(
                                  "flex h-12 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs transition-colors sm:h-9",
                                  checked
                                    ? "border-primary/40 bg-primary/10 text-primary"
                                    : "border-border hover:bg-accent",
                                )}
                              >
                                <Checkbox
                                  id={`transaction-tag-${tag.id}`}
                                  checked={checked}
                                  onCheckedChange={(value) => {
                                    field.onChange(
                                      value
                                        ? [...field.value, tag.id]
                                        : field.value.filter(
                                            (tagId) => tagId !== tag.id,
                                          ),
                                    );
                                  }}
                                />
                                {tag.nome}
                              </label>
                            );
                          })}
                          {formData.tags.length === 0 && extraTags.length === 0 && (
                            <p className="text-xs text-muted-foreground">
                              Nenhuma tag ainda.
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <Input
                            value={newTagName}
                            onChange={(event) =>
                              setNewTagName(event.target.value)
                            }
                            placeholder="Nova tag"
                            aria-label="Nome da nova tag"
                            className="h-11"
                            onKeyDown={(event) => {
                              if (event.key !== "Enter") return;
                              event.preventDefault();
                              void handleCreateTag(field.value, field.onChange);
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-11 w-11 shrink-0"
                            aria-label="Criar tag"
                            disabled={creatingTag || !newTagName.trim()}
                            onClick={() =>
                              void handleCreateTag(field.value, field.onChange)
                            }
                          >
                            {creatingTag ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Plus className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                        <FieldError message={formState.errors.tagIds?.message} />
                      </div>
                    )}
                  />
                </Accordion>
              </div>
            </div>
          </div>

          {isMobile ? (
            <div className="shrink-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
              <div className="flex h-16 items-center gap-2 px-3">
                {mode === "edit" && transaction && onRequestDelete ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 shrink-0 gap-2 px-3 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => onRequestDelete(transaction)}
                    disabled={formState.isSubmitting}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Excluir
                  </Button>
                ) : mode === "create" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 shrink-0 gap-2 px-3 text-xs"
                    onClick={() => void onSubmitAndNew()}
                    disabled={formState.isSubmitting || !hasAccounts}
                  >
                    {formState.isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CopyPlus className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span className="whitespace-nowrap">Salvar e criar</span>
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  type="submit"
                  className="h-12 flex-1 gap-2 text-sm"
                  disabled={formState.isSubmitting || !hasAccounts}
                >
                  {formState.isSubmitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Check className="h-5 w-5" aria-hidden="true" />
                  )}
                  Salvar
                </Button>
              </div>

              {keypadOpen && (
                <div className="border-t border-border px-3">
                  <div className="mx-auto flex h-11 max-w-sm items-center justify-between gap-2 px-1">
                    <span className="min-w-0 truncate text-xs text-muted-foreground">
                      {calculatorExpression ?? "Valor em reais"}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={toggleCalculator}
                        aria-label={
                          calculatorOpen
                            ? "Desativar calculadora"
                            : "Abrir calculadora"
                        }
                        aria-pressed={calculatorOpen}
                        className={cn(
                          "grid h-10 w-10 place-items-center rounded-full transition-colors",
                          calculatorOpen
                            ? "bg-primary/15 text-primary"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground",
                        )}
                      >
                        <Calculator className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setKeypadOpen(false)}
                        className="inline-flex h-10 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        Ocultar teclado
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <NumericKeypad
                    onKey={handleKeypadKey}
                    calculator={
                      calculatorOpen
                        ? {
                            operator: calculatorOperator,
                            onOperator: handleCalculatorOperator,
                            onEquals: handleCalculatorEquals,
                            onClear: handleCalculatorClear,
                          }
                        : undefined
                    }
                    className="mx-auto max-w-sm"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="shrink-0 border-t border-border bg-card px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <div className="flex items-center gap-3">
                {mode === "edit" && transaction && onRequestDelete && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label="Excluir lançamento"
                    title="Excluir lançamento"
                    onClick={() => onRequestDelete(transaction)}
                    disabled={formState.isSubmitting}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}

                <div className="ml-auto flex items-center gap-2">
                  {mode === "create" && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 gap-1.5"
                      onClick={() => void onSubmitAndNew()}
                      disabled={formState.isSubmitting || !hasAccounts}
                    >
                      {formState.isSubmitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Salvar e criar outro
                    </Button>
                  )}

                  <Button
                    type="submit"
                    className="h-11 gap-2"
                    disabled={formState.isSubmitting || !hasAccounts}
                  >
                    {formState.isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    )}
                    Salvar
                  </Button>
                </div>
              </div>

              <p
                className="mt-2 text-right text-[12px] text-muted-foreground"
                aria-hidden="true"
              >
                Enter salva · Ctrl/Cmd+Enter{" "}
                {mode === "create" ? "cria outro" : "salva"}
              </p>
            </div>
          )}
        </form>
      </DialogContent>

      {transaction && (
        <>
          <ScopeDialog
            open={scopePromptOpen}
            onOpenChange={(next) => {
              setScopePromptOpen(next);
              if (!next) setPendingSave(null);
            }}
            mode="edit"
            transaction={transaction}
            scopes={isConversion ? ["future"] : dateScopes}
            valuePrompt={
              isKeepFixed && !valorChanged ? { valor } : null
            }
            note={
              invoiceChanged
                ? "A fatura desta parcela mudou. As próximas parcelas acompanham; as anteriores não serão alteradas."
                : dateChanged
                  ? isFixed
                    ? "“Só este lançamento” separa esta ocorrência da série; “Este e os próximos” desloca as próximas. As passadas não mudam."
                    : "A data desta parcela mudou. As próximas parcelas acompanham; as anteriores não serão alteradas."
                  : undefined
            }
            onSelect={handleSaveScope}
          />

          <DetachDialog
            open={detachPromptOpen}
            onOpenChange={(next) => {
              setDetachPromptOpen(next);
              if (!next) setPendingDetach(null);
            }}
            transaction={transaction}
            onSelect={handleDetachChoice}
          />
        </>
      )}

      {/* Fatura no mobile: bottom sheet na mesma linguagem dos outros campos. */}
      <Dialog open={invoiceSheetOpen} onOpenChange={setInvoiceSheetOpen}>
        <DialogContent
          className="max-h-[min(85dvh,var(--verde-sheet-max-h,85dvh))] overflow-hidden p-0"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader className="shrink-0 border-b border-border px-4 py-3 pr-10">
            <DialogTitle>Fatura</DialogTitle>
            <DialogDescription>
              Em qual fatura esta compra entra?
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {invoiceOptions.map((key) => {
              const dates = selectedCard ? datasDaFatura(key, selectedCard) : null;
              const active = (effectiveInvoiceKey ?? cardInvoiceKey) === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setValue(
                      "faturaChaveOverride",
                      key === cardInvoiceKey ? null : key,
                      { shouldDirty: true, shouldValidate: true },
                    );
                    setInvoiceSheetOpen(false);
                  }}
                  aria-pressed={active}
                  className={cn(
                    "flex min-h-14 w-full items-center justify-between gap-3 rounded-lg px-3 text-left transition-colors",
                    active ? "bg-primary/10" : "hover:bg-accent/40",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {formatMonthTitle(key)}
                    </span>
                    {dates && (
                      <span className="block text-xs text-muted-foreground">
                        vence {formatDate(dates.vencimento).slice(0, 5)}
                      </span>
                    )}
                  </span>
                  {active && (
                    <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Descartar lançamento?</DialogTitle>
            <DialogDescription>
              Há dados preenchidos que ainda não foram salvos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmCloseOpen(false)}
            >
              Continuar editando
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmCloseOpen(false);
                skipConfirmRef.current = true;
                onOpenChange(false);
              }}
            >
              Descartar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
