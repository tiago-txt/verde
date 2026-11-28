"use client";

import { useState, useTransition } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Calculator,
  ChevronDown,
  Minus,
  Plus,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { CurrencyInput } from "@/components/currency-input";
import { DatePicker } from "@/components/calendar/date-picker";
import { EntityTile } from "@/components/entity-tile";
import { FormError } from "@/components/form-feedback";
import { simulateScenarioAction, recomendarDataDaCompraAction } from "@/lib/actions/forecast";
import { addMonths } from "@/lib/dates";
import {
  formatCurrency,
  formatDate,
  formatMonth,
  formatMonthShort,
} from "@/lib/format";
import {
  contagemDeAlavancasAtivas,
  dominioComFolga,
  descreverItemDoSimulador,
  monthTicks,
  resumoDaCompra,
  resumoDoAumento,
  resumoDoReajuste,
  rotuloDoEixo,
} from "@/lib/finance/forecast-display";
import { ForecastSkill } from "./forecast-skill";
import { ForecastLegend } from "./forecast-legend";
import {
  opcoesDoSimulador,
  type ForecastComparisonPoint,
} from "@/lib/finance/forecast";
import { cn } from "@/lib/utils";
import type { RecomendacaoDeCompra } from "@/lib/finance/purchase-date";
import type {
  ForecastData,
  ForecastScenarioInput,
  ForecastScenarioResult,
} from "@/lib/db/queries/forecast";

/**
 * Recomendação de data para a compra: qual mês pesa menos. Só apresenta o
 * resultado de `recomendarDataDaCompra`; nenhum número é calculado aqui.
 */
function RecomendacaoDeData({ dados }: { dados: RecomendacaoDeCompra }) {
  const melhor = dados.melhor;
  if (!melhor) return null;
  const tresPrimeiros = dados.candidatos.slice(0, 3);
  const mesAtual = dados.candidatos.find((c) => c.mes === dados.mesAtual);

  return (
    <section
      className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3"
      aria-live="polite"
    >
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {dados.melhorAte && dados.melhorAte.mes !== melhor.mes
              ? `A partir de ${formatMonth(melhor.mes)}, até ${formatMonth(dados.melhorAte.mes)}`
              : `Melhor data: ${formatMonth(melhor.mes)}`}
          </p>
          <p className="text-xs text-muted-foreground">
            Menor saldo de {formatCurrency(melhor.menorSaldo)} em{" "}
            {formatDate(melhor.menorData)}, com as parcelas até{" "}
            {formatDate(melhor.fimDaJanela)}
            {melhor.criaNegativo
              ? " — fica abaixo da margem."
              : " — sem ficar negativo."}
          </p>
        </div>
      </div>

      {mesAtual && mesAtual.mes !== melhor.mes && (
        <p className="text-xs text-muted-foreground">
          Comprando em {formatMonth(mesAtual.mes)}, o menor saldo seria{" "}
          {formatCurrency(mesAtual.menorSaldo)}
          {mesAtual.criaNegativo ? " (abaixo da margem)" : ""}.
        </p>
      )}

      <details className="text-xs">
        <summary className="cursor-pointer select-none py-2 text-muted-foreground">
          Ver os primeiros meses
        </summary>
        <ol className="mt-1 space-y-1">
          {tresPrimeiros.map((candidato) => (
            <li
              key={candidato.mes}
              className="flex items-baseline justify-between gap-2"
            >
              <span className="truncate">{formatMonth(candidato.mes)}</span>
              <span
                className={cn(
                  "tabular shrink-0",
                  candidato.criaNegativo && "text-error-text",
                )}
              >
                mínimo {formatCurrency(candidato.menorSaldo)}
              </span>
            </li>
          ))}
        </ol>
      </details>

      <p className="text-xs text-muted-foreground">
        Considera salário, parcelas em andamento, faturas e orçamentos já
        previstos.
      </p>
    </section>
  );
}

export type ForecastSimulatorCard = {
  id: string;
  nome: string;
};

export type ForecastSimulatorCategory = {
  id: string;
  nome: string;
  icone?: string;
  cor?: string;
};

type ForecastSimulatorProps = {
  data: ForecastData;
  cartoes: ForecastSimulatorCard[];
  categorias: ForecastSimulatorCategory[];
};

function mesesDoHorizonte(inicio: string, fim: string): string[] {
  const meses: string[] = [];
  const ultimo = fim.slice(0, 7);
  for (let mes = inicio.slice(0, 7); mes <= ultimo; mes = addMonths(mes, 1)) {
    meses.push(mes);
  }
  return meses;
}

function ComparisonTooltip({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string | number;
  payload?: { payload?: ForecastComparisonPoint }[];
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  // Rótulo e valor em colunas: valor negativo não é espremido nem quebrado
  // no meio (o "R$" do Intl já traz espaço não separável).
  return (
    <div className="w-56 rounded-lg border border-border bg-card p-2.5 text-xs shadow-lg max-sm:shadow-md">
      <p className="font-medium">{formatDate(String(label ?? row.data))}</p>
      <div className="mt-1 space-y-0.5">
        <div className="flex items-baseline justify-between gap-2 text-muted-foreground">
          <span>Sem a simulação</span>
          <span className="tabular">{formatCurrency(row.antes)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">Com a simulação</span>
          <span className="tabular text-sm font-semibold">
            {formatCurrency(row.depois)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ForecastSimulator({
  data,
  cartoes,
  categorias,
}: ForecastSimulatorProps) {
  const hoje = data.projection.entrada.hoje;
  const fim = data.projection.fim;
  const contas = data.contas;
  const opcoes = opcoesDoSimulador(
    data.projection.entrada.eventos,
    data.contas.map((conta) => conta.id),
  );
  const meses = mesesDoHorizonte(hoje, fim);

  const destinos = [
    ...contas.map((conta) => ({
      value: `conta:${conta.id}`,
      label: conta.nome,
    })),
    ...cartoes.map((cartao) => ({
      value: `cartao:${cartao.id}`,
      label: `Cartão ${cartao.nome}`,
    })),
  ];

  const [compraAtiva, setCompraAtiva] = useState(false);
  const [compraAberta, setCompraAberta] = useState(false);
  const [valorCompra, setValorCompra] = useState(0);
  const [parcelas, setParcelas] = useState(10);
  const [dataCompra, setDataCompra] = useState(hoje);
  const [destino, setDestino] = useState(destinos[0]?.value ?? "");
  const [categoriaId, setCategoriaId] = useState("");

  const [salarioAtivo, setSalarioAtivo] = useState(false);
  const [salarioAberta, setSalarioAberta] = useState(false);
  const [salarioGrupo, setSalarioGrupo] = useState("");
  const [salarioModo, setSalarioModo] = useState<"valor" | "percentual">(
    "valor",
  );
  const [salarioValor, setSalarioValor] = useState(0);
  const [salarioPercentual, setSalarioPercentual] = useState(10);
  const [salarioInicio, setSalarioInicio] = useState(hoje.slice(0, 7));

  const [reajusteAtivo, setReajusteAtivo] = useState(false);
  const [reajusteAberta, setReajusteAberta] = useState(false);
  const [reajustePercentual, setReajustePercentual] = useState(25);
  const [reajusteInicio, setReajusteInicio] = useState(hoje.slice(0, 7));
  const [despesasSel, setDespesasSel] = useState<string[]>([]);
  const [orcamentosSel, setOrcamentosSel] = useState<string[]>([]);

  const [resultado, setResultado] = useState<ForecastScenarioResult | null>(
    null,
  );
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [recomendacao, setRecomendacao] = useState<RecomendacaoDeCompra | null>(
    null,
  );
  const [recomendando, setRecomendando] = useState(false);
  const [erroRecomendacao, setErroRecomendacao] = useState<string | null>(null);

  const grupoSalario = salarioGrupo || opcoes.receitas[0]?.id || "";
  const ativas = contagemDeAlavancasAtivas({
    compra: compraAtiva,
    receita: salarioAtivo,
    reajuste: reajusteAtivo,
  });
  const nomeDoDestino = (valor: string) =>
    destinos.find((item) => item.value === valor)?.label ?? "sem destino";
  const categoriaDaOpcao = (id?: string | null) => {
    const encontrada = id ? categorias.find((c) => c.id === id) : undefined;
    return encontrada
      ? {
          id: encontrada.id,
          nome: encontrada.nome,
          icone: encontrada.icone,
          cor: encontrada.cor,
        }
      : { id: null, nome: "Sem categoria" };
  };
  const opcaoSalario = opcoes.receitas.find(
    (opcao) => opcao.id === grupoSalario,
  );
  const mesCorrente = hoje.slice(0, 7);
  const ticksDoResultado = resultado
    ? monthTicks(
        resultado.serie[0]?.data ?? hoje,
        resultado.serie.at(-1)?.data ?? fim,
        5,
      ).filter((tick) => resultado.serie.some((point) => point.data === tick))
    : [];
  const margem = data.projection.margem;
  const dominioDoResultado: [number, number] | null = resultado
    ? dominioComFolga(
        Math.min(
          margem,
          ...resultado.serie.map((point) =>
            Math.min(point.antes, point.depois),
          ),
        ),
        Math.max(
          margem,
          ...resultado.serie.map((point) =>
            Math.max(point.antes, point.depois),
          ),
        ),
        margem,
      )
    : null;
  const parcelasEfetivas = Number.isFinite(parcelas)
    ? Math.min(60, Math.max(1, Math.trunc(parcelas)))
    : 1;
  const parcelaPreview =
    valorCompra > 0 && parcelas >= 1
      ? Math.round(valorCompra / parcelasEfetivas)
      : 0;

  function alternar(
    lista: string[],
    setLista: (lista: string[]) => void,
    id: string,
  ) {
    setLista(
      lista.includes(id)
        ? lista.filter((item) => item !== id)
        : [...lista, id],
    );
  }

  function montarPayload():
    | { ok: true; value: ForecastScenarioInput }
    | { ok: false; error: string } {
    if (!compraAtiva && !salarioAtivo && !reajusteAtivo) {
      return { ok: false, error: "Escolha ao menos uma simulação." };
    }

    let compra: ForecastScenarioInput["compra"] = null;
    if (compraAtiva) {
      if (valorCompra <= 0) {
        return { ok: false, error: "Informe o valor da compra." };
      }
      if (!destino) {
        return { ok: false, error: "Escolha a conta ou o cartão da compra." };
      }
      if (!Number.isFinite(parcelas) || parcelas < 1) {
        return { ok: false, error: "Informe o número de parcelas." };
      }
      compra = {
        valor: valorCompra,
        parcelas: parcelasEfetivas,
        data: dataCompra,
        contaId: destino.startsWith("conta:")
          ? destino.slice("conta:".length)
          : null,
        cartaoId: destino.startsWith("cartao:")
          ? destino.slice("cartao:".length)
          : null,
        categoriaId: categoriaId || null,
      };
    }

    let salario: ForecastScenarioInput["salario"] = null;
    if (salarioAtivo) {
      if (!grupoSalario) {
        return { ok: false, error: "Escolha a receita do aumento." };
      }
      const valor =
        salarioModo === "valor" ? salarioValor : salarioPercentual;
      if (valor <= 0) {
        return {
          ok: false,
          error:
            salarioModo === "valor"
              ? "Informe o valor do aumento."
              : "Informe o percentual do aumento.",
        };
      }
      salario = {
        grupoId: grupoSalario,
        modo: salarioModo,
        valor,
        inicio: salarioInicio,
      };
    }

    let reajuste: ForecastScenarioInput["reajuste"] = null;
    if (reajusteAtivo) {
      if (reajustePercentual <= 0) {
        return { ok: false, error: "Informe o percentual do reajuste." };
      }
      if (despesasSel.length === 0 && orcamentosSel.length === 0) {
        return {
          ok: false,
          error: "Escolha ao menos uma despesa ou orçamento para reajustar.",
        };
      }
      reajuste = {
        percentual: reajustePercentual,
        despesaIds: despesasSel,
        budgetIds: orcamentosSel,
        inicio: reajusteInicio,
      };
    }

    return { ok: true, value: { compra, salario, reajuste } };
  }

  function simular() {
    const payload = montarPayload();
    if (!payload.ok) {
      setErro(payload.error);
      return;
    }
    setErro(null);
    startTransition(async () => {
      const resposta = await simulateScenarioAction(payload.value);
      if (!resposta.ok) {
        setErro(resposta.error);
        return;
      }
      setResultado(resposta.result);
    });
  }

  function recomendarData() {
    if (valorCompra <= 0 || !destino) return;
    setErroRecomendacao(null);
    setRecomendando(true);
    const diaDoMes = Number(dataCompra.slice(8, 10)) || 1;
    recomendarDataDaCompraAction({
      valor: valorCompra,
      parcelas: parcelasEfetivas,
      contaId: destino.startsWith("conta:")
        ? destino.slice("conta:".length)
        : null,
      cartaoId: destino.startsWith("cartao:")
        ? destino.slice("cartao:".length)
        : null,
      categoriaId: categoriaId || null,
      diaDoMes,
    })
      .then((resposta) => {
        if (!resposta.ok) {
          setErroRecomendacao(resposta.error);
          return;
        }
        setRecomendacao(resposta.recomendacao);
      })
      .catch(() => setErroRecomendacao("Não foi possível calcular agora."))
      .finally(() => setRecomendando(false));
  }

  function limpar() {
    setCompraAtiva(false);
    setValorCompra(0);
    setParcelas(10);
    setDataCompra(hoje);
    setCategoriaId("");
    setSalarioAtivo(false);
    setSalarioModo("valor");
    setSalarioValor(0);
    setSalarioPercentual(10);
    setSalarioInicio(hoje.slice(0, 7));
    setReajusteAtivo(false);
    setReajustePercentual(25);
    setReajusteInicio(hoje.slice(0, 7));
    setDespesasSel([]);
    setOrcamentosSel([]);
    setResultado(null);
    setErro(null);
    setRecomendacao(null);
    setErroRecomendacao(null);
  }

  if (contas.length === 0 && cartoes.length === 0) {
    return (
      <section className="rounded-xl border border-border bg-card p-3 sm:p-4">
        <h2 className="text-sm font-semibold">Simulador</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Nenhuma conta ou cartão disponível para simular.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-3 sm:p-4">
      <div className="flex items-start gap-2">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Calculator className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Simulador</h2>
          <p className="text-xs text-muted-foreground">
            Teste uma compra parcelada, um aumento de receita e reajustes, sem
            gravar nada.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2 py-1 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
          Base: cenário conservador (com estimativas)
        </span>
        {ativas > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
            {ativas} {ativas === 1 ? "ativa" : "ativas"}
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        O simulador sempre parte do cenário conservador, mesmo com “Incluir
        estimativas” desligado na previsão.
      </p>

      <ForecastSkill
        titulo="Compra parcelada"
        descricao="Um gasto novo na conta ou no cartão."
        icone={ShoppingCart}
        ativa={compraAtiva}
        onAtivaChange={setCompraAtiva}
        aberta={compraAberta}
        onAbertaChange={setCompraAberta}
        resumo={
          valorCompra > 0 && destino
            ? resumoDaCompra({
                valor: valorCompra,
                parcelas: parcelasEfetivas,
                destino: nomeDoDestino(destino),
              })
            : null
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="sim-compra-valor" className="text-xs">
              Valor total
            </Label>
            <CurrencyInput
              id="sim-compra-valor"
              value={valorCompra}
              className="h-12 sm:h-11"
              onChange={setValorCompra}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sim-compra-parcelas" className="text-xs">
              Parcelas
            </Label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => setParcelas(Math.max(1, parcelasEfetivas - 1))}
                aria-label="Menos uma parcela"
              >
                <Minus className="h-4 w-4" aria-hidden />
              </Button>
              <Input
                id="sim-compra-parcelas"
                type="number"
                inputMode="numeric"
                min={1}
                max={60}
                value={parcelas}
                className="h-12 text-center sm:h-11"
                onChange={(event) =>
                  setParcelas(Number(event.target.value) || 0)
                }
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => setParcelas(Math.min(60, parcelasEfetivas + 1))}
                aria-label="Mais uma parcela"
              >
                <Plus className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            {parcelaPreview > 0 && (
              <p className="text-xs text-muted-foreground">
                {parcelasEfetivas}x de {formatCurrency(parcelaPreview)}
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="sim-compra-data" className="text-xs">
              Data da compra
            </Label>
            <DatePicker
              id="sim-compra-data"
              value={dataCompra}
              onChange={setDataCompra}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-12 px-0 text-xs sm:h-8"
              disabled={recomendando || valorCompra <= 0 || !destino}
              onClick={recomendarData}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              {recomendando ? "Calculando…" : "Qual data pesa menos?"}
            </Button>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sim-compra-destino" className="text-xs">
              Conta ou cartão
            </Label>
            <NativeSelect
              id="sim-compra-destino"
              value={destino}
              onChange={(event) => setDestino(event.target.value)}
            >
              {contas.length > 0 && (
                <optgroup label="Contas">
                  {contas.map((conta) => (
                    <option key={conta.id} value={`conta:${conta.id}`}>
                      {conta.nome}
                    </option>
                  ))}
                </optgroup>
              )}
              {cartoes.length > 0 && (
                <optgroup label="Cartões">
                  {cartoes.map((cartao) => (
                    <option key={cartao.id} value={`cartao:${cartao.id}`}>
                      Cartão {cartao.nome}
                    </option>
                  ))}
                </optgroup>
              )}
            </NativeSelect>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sim-compra-categoria" className="text-xs">
              Categoria (opcional)
            </Label>
            <NativeSelect
              id="sim-compra-categoria"
              value={categoriaId}
              onChange={(event) => setCategoriaId(event.target.value)}
            >
              <option value="">Sem categoria</option>
              {categorias.map((categoria) => (
                <option key={categoria.id} value={categoria.id}>
                  {categoria.nome}
                </option>
              ))}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">
              Com categoria, o simulador também calcula o efeito no orçamento.
            </p>
          </div>
        </div>
      </ForecastSkill>

      <ForecastSkill
        titulo="Aumento de receita"
        descricao="Um salário ou receita recorrente que passa a render mais."
        icone={TrendingUp}
        ativa={salarioAtivo}
        onAtivaChange={setSalarioAtivo}
        aberta={salarioAberta}
        onAbertaChange={setSalarioAberta}
        desabilitada={opcoes.receitas.length === 0}
        resumo={
          opcaoSalario
            ? resumoDoAumento({
                modo: salarioModo,
                valor: salarioModo === "valor" ? salarioValor : salarioPercentual,
                descricao: opcaoSalario.descricao,
              })
            : null
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <span className="text-xs font-medium">Receita</span>
            <div
              role="radiogroup"
              aria-label="Receita do aumento"
              className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-border p-2"
            >
              {opcoes.receitas.map((receita) => {
                const selecionada = receita.id === grupoSalario;
                return (
                  <button
                    key={receita.id}
                    type="button"
                    role="radio"
                    aria-checked={selecionada}
                    onClick={() => setSalarioGrupo(receita.id)}
                    className={cn(
                      "flex min-h-12 w-full items-center gap-2 rounded px-1 text-left text-sm hover:bg-accent sm:min-h-9",
                      selecionada && "bg-accent",
                    )}
                  >
                    <EntityTile
                      kind="categoria"
                      entity={categoriaDaOpcao(receita.categoriaId)}
                      size="xs"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {receita.descricao}
                    </span>
                    <span className="tabular shrink-0 text-xs text-muted-foreground">
                      {descreverItemDoSimulador(receita).valor}
                    </span>
                  </button>
                );
              })}
            </div>
            {opcaoSalario && (
              <p className="text-xs text-muted-foreground">
                {opcaoSalario.ocorrencias}{" "}
                {opcaoSalario.ocorrencias === 1 ? "ocorrência" : "ocorrências"}{" "}
                no horizonte.
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="sim-salario-modo" className="text-xs">
              Aumento em
            </Label>
            <NativeSelect
              id="sim-salario-modo"
              value={salarioModo}
              onChange={(event) =>
                setSalarioModo(event.target.value as "valor" | "percentual")
              }
            >
              <option value="valor">Valor mensal</option>
              <option value="percentual">Percentual</option>
            </NativeSelect>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sim-salario-valor" className="text-xs">
              {salarioModo === "valor" ? "Valor do aumento" : "Percentual"}
            </Label>
            {salarioModo === "valor" ? (
              <CurrencyInput
                id="sim-salario-valor"
                value={salarioValor}
                className="h-12 sm:h-11"
                onChange={setSalarioValor}
              />
            ) : (
              <div className="flex items-center gap-2">
                <Input
                  id="sim-salario-valor"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  value={salarioPercentual}
                  className="h-12 sm:h-11"
                  onChange={(event) =>
                    setSalarioPercentual(Number(event.target.value) || 0)
                  }
                />
                <span className="text-xs text-muted-foreground">%</span>
              </div>
            )}
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="sim-salario-inicio" className="text-xs">
              A partir de
            </Label>
            <NativeSelect
              id="sim-salario-inicio"
              value={salarioInicio}
              onChange={(event) => setSalarioInicio(event.target.value)}
            >
              {meses.map((mes) => (
                <option key={mes} value={mes}>
                  {formatMonth(mes)}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
      </ForecastSkill>

      <ForecastSkill
        titulo="Reajuste de despesas e orçamentos"
        descricao="Aumento percentual em despesas estimadas e reservas."
        icone={Receipt}
        ativa={reajusteAtivo}
        onAtivaChange={setReajusteAtivo}
        aberta={reajusteAberta}
        onAbertaChange={setReajusteAberta}
        desabilitada={
          opcoes.despesas.length === 0 && opcoes.orcamentos.length === 0
        }
        resumo={resumoDoReajuste({
          percentual: reajustePercentual,
          itens: despesasSel.length + orcamentosSel.length,
        })}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="sim-reajuste-percentual" className="text-xs">
              Reajuste
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="sim-reajuste-percentual"
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                value={reajustePercentual}
                className="h-12 sm:h-11"
                onChange={(event) =>
                  setReajustePercentual(Number(event.target.value) || 0)
                }
              />
              <span className="text-xs text-muted-foreground">%</span>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sim-reajuste-inicio" className="text-xs">
              A partir de
            </Label>
            <NativeSelect
              id="sim-reajuste-inicio"
              value={reajusteInicio}
              onChange={(event) => setReajusteInicio(event.target.value)}
            >
              {mesesDoHorizonte(hoje, fim).map((mes) => (
                <option key={mes} value={mes}>
                  {formatMonth(mes)}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          O percentual incide sobre as despesas estimadas e as reservas de
          orçamento selecionadas.
        </p>

        {opcoes.despesas.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Despesas estimadas
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-12 px-2 text-xs sm:h-8"
                onClick={() =>
                  setDespesasSel(
                    despesasSel.length === opcoes.despesas.length
                      ? []
                      : opcoes.despesas.map((opcao) => opcao.id),
                  )
                }
              >
                {despesasSel.length === opcoes.despesas.length
                  ? "Limpar seleção"
                  : "Selecionar tudo"}
              </Button>
            </div>
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {opcoes.despesas.map((opcao) => {
                const item = descreverItemDoSimulador(opcao);
                return (
                  <label
                    key={opcao.id}
                    className={cn(
                      "flex min-h-12 items-center gap-2 rounded px-1 text-sm sm:min-h-9",
                      item.desabilitado
                        ? "cursor-not-allowed opacity-60"
                        : "cursor-pointer hover:bg-accent",
                    )}
                  >
                    <Checkbox
                      checked={despesasSel.includes(opcao.id)}
                      disabled={item.desabilitado}
                      onCheckedChange={() =>
                        alternar(despesasSel, setDespesasSel, opcao.id)
                      }
                      aria-label={`Reajustar ${opcao.descricao}`}
                    />
                    <EntityTile
                      kind="categoria"
                      entity={categoriaDaOpcao(opcao.categoriaId)}
                      size="xs"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {opcao.descricao}
                    </span>
                    <span className="tabular shrink-0 text-xs text-muted-foreground">
                      {item.valor}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {opcoes.orcamentos.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Orçamentos
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-12 px-2 text-xs sm:h-8"
                onClick={() =>
                  setOrcamentosSel(
                    orcamentosSel.length === opcoes.orcamentos.length
                      ? []
                      : opcoes.orcamentos.map((opcao) => opcao.id),
                  )
                }
              >
                {orcamentosSel.length === opcoes.orcamentos.length
                  ? "Limpar seleção"
                  : "Selecionar tudo"}
              </Button>
            </div>
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {opcoes.orcamentos.map((opcao) => {
                const item = descreverItemDoSimulador(opcao);
                return (
                  <label
                    key={opcao.id}
                    className={cn(
                      "flex min-h-12 items-center gap-2 rounded px-1 text-sm sm:min-h-9",
                      item.desabilitado
                        ? "cursor-not-allowed opacity-60"
                        : "cursor-pointer hover:bg-accent",
                    )}
                  >
                    <Checkbox
                      checked={orcamentosSel.includes(opcao.id)}
                      disabled={item.desabilitado}
                      onCheckedChange={() =>
                        alternar(orcamentosSel, setOrcamentosSel, opcao.id)
                      }
                      aria-label={`Reajustar orçamento ${opcao.descricao}`}
                    />
                    <EntityTile
                      kind="orcamento"
                      entity={{
                        id: opcao.id,
                        nome: opcao.descricao,
                        icone: "Target",
                      }}
                      size="xs"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {opcao.descricao}
                    </span>
                    <span className="tabular shrink-0 text-xs text-muted-foreground">
                      {item.valor}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </ForecastSkill>

      <FormError message={erro} />

      <div className="hidden gap-2 sm:flex">
        <Button
          type="button"
          className="h-10"
          disabled={pending}
          onClick={simular}
        >
          {pending ? "Simulando…" : `Simular${ativas > 0 ? ` (${ativas})` : ""}`}
        </Button>
        {(resultado || erro) && (
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={pending}
            onClick={limpar}
          >
            Limpar
          </Button>
        )}
      </div>

      {/* Barra fixa no mobile: o botão de simular fica ao alcance do polegar,
          acima da barra de navegação e respeitando a área segura. */}
      <div
        className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-grout bg-surface-lowest px-3 py-2 sm:hidden"
        aria-hidden={false}
      >
        <Button
          type="button"
          className="h-12 flex-1"
          disabled={pending}
          onClick={simular}
        >
          {pending ? "Simulando…" : `Simular${ativas > 0 ? ` (${ativas})` : ""}`}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-12"
          disabled={pending || (!resultado && !erro)}
          onClick={limpar}
        >
          Limpar
        </Button>
      </div>
      <div aria-hidden className="h-16 sm:hidden" />

      {erroRecomendacao && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-xs">
          <p className="text-error-text">{erroRecomendacao}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-1 h-12 sm:h-8"
            onClick={recomendarData}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {recomendacao?.melhor && <RecomendacaoDeData dados={recomendacao} />}

      {resultado && (
        <div className="space-y-3 rounded-lg border border-border bg-surface-low p-3">
          <h3 className="text-sm font-semibold">Resultado da simulação</h3>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-card p-2.5">
              <p className="text-xs text-muted-foreground">
                Menor saldo no horizonte
              </p>
              <p className="tabular text-sm font-semibold">
                {formatCurrency(resultado.menorDepois.saldo)}
              </p>
              <p className="text-xs text-muted-foreground">
                Antes: {formatCurrency(resultado.menorAntes.saldo)} em{" "}
                {formatDate(resultado.menorAntes.data)}
              </p>
            </div>
            <div className="rounded-md border border-border bg-card p-2.5">
              <p className="text-xs text-muted-foreground">Saldo no fim</p>
              <p className="tabular text-sm font-semibold">
                {formatCurrency(resultado.saldoFinalDepois)}
              </p>
              <p className="text-xs text-muted-foreground">
                Antes: {formatCurrency(resultado.saldoFinalAntes)}
              </p>
            </div>
          </div>

          {resultado.novosPeriodos.length > 0 && (
            <p
              role="status"
              className="rounded-md border border-warning/40 bg-warning/5 px-2 py-1.5 text-xs text-muted-foreground"
            >
              A simulação cria {resultado.novosPeriodos.length}{" "}
              {resultado.novosPeriodos.length === 1 ? "período" : "períodos"}{" "}
              com saldo abaixo da margem. O primeiro começa em{" "}
              {formatDate(resultado.novosPeriodos[0]!.inicio)}.
            </p>
          )}

          <div
            className="h-56 w-full sm:h-64"
            role="img"
            aria-label={`Comparação da previsão. Antes, menor saldo ${formatCurrency(resultado.menorAntes.saldo)}; depois, menor saldo ${formatCurrency(resultado.menorDepois.saldo)}. Saldo no fim: antes ${formatCurrency(resultado.saldoFinalAntes)}, depois ${formatCurrency(resultado.saldoFinalDepois)}.`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={resultado.serie}
                margin={{ left: 0, right: 8, top: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="hsl(var(--border))"
                />
                <XAxis
                  dataKey="data"
                  ticks={ticksDoResultado}
                  tickFormatter={(value) =>
                    formatMonthShort(String(value).slice(0, 7))
                  }
                  tick={{ fill: "hsl(var(--outline))", fontSize: 12 }}
                  axisLine={{ stroke: "hsl(var(--border))" }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(value) => rotuloDoEixo(Number(value))}
                  tick={{ fill: "hsl(var(--outline))", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  domain={dominioDoResultado ?? ["auto", "auto"]}
                />
                <ReferenceArea
                  y1={dominioDoResultado?.[0] ?? 0}
                  y2={margem}
                  fill="hsl(var(--destructive))"
                  fillOpacity={0.1}
                />
                <ReferenceLine
                  y={margem}
                  stroke="hsl(var(--destructive))"
                  strokeDasharray="4 4"
                />
                <Tooltip
                  content={(props) => (
                    <ComparisonTooltip
                      active={props.active}
                      label={props.label}
                      payload={
                        props.payload as unknown as {
                          payload?: ForecastComparisonPoint;
                        }[]
                      }
                    />
                  )}
                />
                <Line
                  type="monotone"
                  dataKey="antes"
                  stroke="hsl(var(--outline))"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  dot={false}
                  activeDot={false}
                  name="Sem a simulação"
                />
                <Line
                  type="monotone"
                  dataKey="depois"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={{ r: 3 }}
                  name="Com a simulação"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <ForecastLegend
            itens={[
              { tipo: "linha-tracejada", rotulo: "Sem a simulação" },
              { tipo: "linha", rotulo: "Com a simulação" },
              { tipo: "margem", rotulo: "Margem de segurança" },
              { tipo: "abaixo", rotulo: "Abaixo da margem" },
            ]}
          />

          <div className="space-y-2">
            <div className="flex items-end justify-between gap-2">
              <h4 className="text-xs font-semibold">Mês a mês</h4>
              <span className="text-xs text-muted-foreground">
                Final antes × depois
              </span>
            </div>

            <div className="hidden overflow-x-auto rounded-lg border border-border sm:block">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Mês</th>
                    <th className="px-3 py-2 text-right font-medium">Inicial</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Entradas
                    </th>
                    <th className="px-3 py-2 text-right font-medium">Saídas</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Final antes
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      Final depois
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      Variação
                    </th>
                    <th className="px-3 py-2 text-right font-medium">Mínimo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {resultado.meses.map((month) => {
                    const variacao =
                      month.depois.saldoFinal - month.antes.saldoFinal;
                    const corrente = month.mes === mesCorrente;
                    return (
                      <tr
                        key={month.mes}
                        className={cn(
                          "transition-colors",
                          month.depois.negativo && "bg-destructive/5",
                        )}
                      >
                        <td className="whitespace-nowrap px-3 py-2 font-medium">
                          {formatMonthShort(month.mes)}
                          {corrente && (
                            <span className="ml-1.5 inline-flex rounded-full border border-warning/40 bg-warning/10 px-1.5 py-0.5 align-middle text-xs font-normal text-muted-foreground">
                              em andamento
                            </span>
                          )}
                        </td>
                        {/* No mês corrente, Inicial/Entradas/Saídas só existem
                            em "Ver detalhes": a simulação parte do saldo de hoje. */}
                        <td className="tabular whitespace-nowrap px-3 py-2 text-right">
                          {corrente ? (
                            <details className="group inline-block text-left">
                              <summary
                                className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 text-muted-foreground underline-offset-4 hover:bg-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden"
                                aria-label={`Ver detalhes de ${formatMonthShort(month.mes)}`}
                              >
                                Ver detalhes
                                <ChevronDown
                                  className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                                  aria-hidden
                                />
                              </summary>
                              <div className="mt-1 w-52 space-y-1 rounded-md border border-border bg-card px-2 py-1.5 text-right">
                                <p className="text-left text-muted-foreground">
                                  a simulação parte do saldo de hoje
                                </p>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">
                                    Inicial
                                  </span>
                                  <span className="tabular">
                                    {formatCurrency(month.depois.saldoInicial)}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">
                                    Entradas
                                  </span>
                                  <span className="tabular text-success">
                                    {formatCurrency(month.depois.entradas)}
                                  </span>
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span className="text-muted-foreground">
                                    Saídas
                                  </span>
                                  <span className="tabular text-error-text">
                                    {formatCurrency(month.depois.saidas)}
                                  </span>
                                </div>
                              </div>
                            </details>
                          ) : (
                            formatCurrency(month.depois.saldoInicial)
                          )}
                        </td>
                        <td className="tabular whitespace-nowrap px-3 py-2 text-right text-success">
                          {corrente ? "—" : formatCurrency(month.depois.entradas)}
                        </td>
                        <td className="tabular whitespace-nowrap px-3 py-2 text-right text-error-text">
                          {corrente ? "—" : formatCurrency(month.depois.saidas)}
                        </td>
                        <td className="tabular whitespace-nowrap px-3 py-2 text-right">
                          {formatCurrency(month.antes.saldoFinal)}
                        </td>
                        <td
                          className={cn(
                            "tabular whitespace-nowrap px-3 py-2 text-right font-semibold",
                            month.depois.saldoFinal < 0 && "text-error-text",
                          )}
                        >
                          {formatCurrency(month.depois.saldoFinal)}
                        </td>
                        <td
                          className={cn(
                            "tabular whitespace-nowrap px-3 py-2 text-right",
                            variacao < 0
                              ? "text-error-text"
                              : variacao > 0
                                ? "text-success"
                                : "text-muted-foreground",
                          )}
                        >
                          {variacao > 0 ? "+" : ""}
                          {formatCurrency(variacao)}
                        </td>
                        <td
                          className={cn(
                            "tabular whitespace-nowrap px-3 py-2 text-right",
                            month.depois.negativo &&
                              "font-semibold text-error-text",
                          )}
                        >
                          {formatCurrency(month.depois.minimo)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <details className="rounded-lg border border-border sm:hidden">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
                Ver mês a mês
                <ChevronDown className="h-4 w-4" aria-hidden />
              </summary>
              <ul className="space-y-2 border-t border-border/70 p-2">
                {resultado.meses.map((month) => {
                  const variacao =
                    month.depois.saldoFinal - month.antes.saldoFinal;
                  const corrente = month.mes === mesCorrente;
                  return (
                    <li
                      key={month.mes}
                      className={cn(
                        "rounded-lg border border-border bg-card p-2.5 text-sm",
                        month.depois.negativo &&
                          "border-destructive/40 bg-destructive/5",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 flex-wrap items-center gap-1.5 font-medium">
                          {formatMonthShort(month.mes)}
                          {corrente && (
                            <span className="rounded-full border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
                              em andamento
                            </span>
                          )}
                        </span>
                        <span
                          className={cn(
                            "tabular font-semibold",
                            month.depois.saldoFinal < 0 && "text-error-text",
                          )}
                        >
                          {formatCurrency(month.depois.saldoFinal)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        antes {formatCurrency(month.antes.saldoFinal)} · variação{" "}
                        {variacao > 0 ? "+" : ""}
                        {formatCurrency(variacao)}
                      </p>
                      {corrente ? (
                        <p className="text-xs text-muted-foreground">
                          a simulação parte do saldo de hoje; inicial,
                          entradas e saídas ficam em “Ver detalhes”.
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          inicial {formatCurrency(month.depois.saldoInicial)} ·
                          entradas {formatCurrency(month.depois.entradas)} ·
                          saídas {formatCurrency(month.depois.saidas)} · mínimo{" "}
                          {formatCurrency(month.depois.minimo)}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          </div>

          <p className="text-xs text-muted-foreground">
            Base: pior caso, com reservas e estimativas. Nada é gravado.
          </p>
        </div>
      )}
    </section>
  );
}
