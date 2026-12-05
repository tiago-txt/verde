"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Info,
} from "lucide-react";
import {
  formatCurrency,
  formatDate,
  formatMonth,
  formatMonthShort,
} from "@/lib/format";
import {
  dominioComFolga,
  janelaDeZoom,
  marcadoresDoGrafico,
  monthTicks,
  rotuloDoEixo,
} from "@/lib/finance/forecast-display";
import { cn } from "@/lib/utils";
import { ForecastLegend } from "./forecast-legend";
import {
  serieDoGrafico,
  type ForecastChartPoint,
  type ForecastMonth,
  type ForecastProjection,
} from "@/lib/finance/forecast";

type Zoom = "90" | "180" | "tudo";

type ForecastChartProps = {
  projection: ForecastProjection;
  projectionCerto: ForecastProjection;
  incluirEstimativas: boolean;
  focus?: { inicio: string; fim: string } | null;
  accountId?: string | null;
  /** Resumo mensal já calculado, para o painel do dia. */
  meses: ForecastMonth[];
};

const TICKS_NO_GRAFICO = 7;

function TooltipContent({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string | number;
  payload?: { payload?: ForecastChartPoint }[];
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="w-52 rounded-lg border border-border bg-card p-2.5 text-xs shadow-panel">
      <p className="font-medium">{formatDate(String(label ?? row.data))}</p>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="text-muted-foreground">Saldo</span>
        <span className="tabular text-sm font-semibold">
          {formatCurrency(row.pior)}
        </span>
      </div>
    </div>
  );
}

/** Botão de ajuda com as dicas do gráfico, uma por linha. */
function Dica({ dicas }: { dicas: { rotulo: string; texto: string }[] }) {
  const [aberta, setAberta] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={() => setAberta((atual) => !atual)}
        aria-expanded={aberta}
        className="inline-flex min-h-12 items-center gap-1.5 rounded-md px-1 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-7"
      >
        <Info className="h-4 w-4 shrink-0" aria-hidden />
        Dicas do gráfico
      </button>
      {aberta && (
        <span
          role="tooltip"
          className="absolute bottom-full left-0 z-20 mb-1 w-72 space-y-2 rounded-md border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-lg"
        >
          {dicas.map((dica) => (
            <span key={dica.rotulo} className="block">
              <span className="block font-medium">{dica.rotulo}</span>
              <span className="block text-muted-foreground">{dica.texto}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

/** Segmentado pequeno, para zoom e cenário. */
function Segmentado<T extends string>({
  valor,
  opcoes,
  onEscolher,
  rotulo,
}: {
  valor: T;
  opcoes: { valor: T; rotulo: string }[];
  onEscolher: (valor: T) => void;
  rotulo: string;
}) {
  return (
    <div
      role="group"
      aria-label={rotulo}
      className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5"
    >
      {opcoes.map((opcao) => (
        <button
          key={opcao.valor}
          type="button"
          aria-pressed={valor === opcao.valor}
          onClick={() => onEscolher(opcao.valor)}
          className={cn(
            "min-h-11 rounded-md px-2 text-xs transition-colors sm:min-h-7",
            valor === opcao.valor
              ? "bg-card font-medium text-foreground shadow-sm ring-1 ring-primary"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {opcao.rotulo}
        </button>
      ))}
    </div>
  );
}

export function ForecastChart({
  projection,
  projectionCerto,
  incluirEstimativas,
  focus,
  accountId,
  meses,
}: ForecastChartProps) {
  const [dia, setDia] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Zoom>("tudo");
  const [aviso, setAviso] = useState("");
  const areaRef = useRef<HTMLDivElement | null>(null);
  const hoje = projection.entrada.hoje;

  const serieCompleta = useMemo(
    () => serieDoGrafico(projection, projectionCerto, accountId),
    [projection, projectionCerto, accountId],
  );

  const data = useMemo(() => {
    const dias = zoom === "tudo" ? null : zoom === "90" ? 90 : 180;
    return janelaDeZoom(serieCompleta, hoje, dias);
  }, [serieCompleta, zoom, hoje]);

  const saldos = data.map((point) => point.pior);
  const referenciaSaldos = saldos.length > 0 ? saldos : [0];
  const [dominioMin, dominioMax] = dominioComFolga(
    Math.min(...referenciaSaldos, projection.margem),
    Math.max(...referenciaSaldos, projection.margem),
    projection.margem,
  );


  const ticksX = monthTicks(
    data[0]?.data ?? hoje,
    data.at(-1)?.data ?? projection.fim,
    TICKS_NO_GRAFICO,
  ).filter((tick) => data.some((point) => point.data === tick));

  const marcadores = useMemo(
    () =>
      marcadoresDoGrafico(
        serieCompleta,
        projection.eventos.filter(
          (event) => incluirEstimativas || event.certeza === "certo",
        ),
        hoje,
        projection.margem,
      ),
    [serieCompleta, projection.eventos, projection.margem, incluirEstimativas, hoje],
  );

  const summary = data
    .filter((_, index) => index % Math.max(1, Math.ceil(data.length / 8)) === 0)
    .map((point) => {
      return `${formatDate(point.data)}: ${formatCurrency(point.pior)}`;
    })
    .join("; ");

  const diaSelecionado = dia ? data.find((point) => point.data === dia) : undefined;
  // Ao escolher um dia, o painel mostra o MÊS inteiro e destaca o dia.
  const mesDoDia = dia
    ? meses.find((item) => item.mes === dia.slice(0, 7)) ?? null
    : null;
  const eventosDoMes = dia
    ? projection.eventos.filter(
        (event) => event.data.slice(0, 7) === dia.slice(0, 7),
      )
    : [];

  // Teclado: setas mudam o dia, Enter fixa, Esc limpa. O aria-live anuncia.
  const indiceAtual = dia ? data.findIndex((point) => point.data === dia) : -1;

  useEffect(() => {
    if (!dia) {
      setAviso("Nenhum dia selecionado.");
      return;
    }
    const ponto = data.find((item) => item.data === dia);
    setAviso(
      ponto
        ? `${formatDate(dia)}. Saldo: ${formatCurrency(ponto.pior)}.`
        : "Nenhum dia selecionado.",
    );
  }, [dia, data]);

  function mover(novoIndice: number) {
    if (data.length === 0) return;
    const limitado = Math.max(0, Math.min(data.length - 1, novoIndice));
    setDia(data[limitado]?.data ?? null);
  }

  function aoTeclar(event: React.KeyboardEvent) {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      mover(indiceAtual < 0 ? 0 : indiceAtual + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      mover(indiceAtual < 0 ? data.length - 1 : indiceAtual - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (indiceAtual < 0) mover(0);
    } else if (event.key === "Escape") {
      setDia(null);
    }
  }

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Segmentado
          valor={zoom}
          rotulo="Zoom do gráfico"
          opcoes={[
            { valor: "90" as Zoom, rotulo: "90 dias" },
            { valor: "180" as Zoom, rotulo: "6 meses" },
            { valor: "tudo" as Zoom, rotulo: "Tudo" },
          ]}
          onEscolher={setZoom}
        />
      </div>

      {/* Cartão fixo acima do gráfico: mostra o dia sob o cursor/teclado. */}
      {dia && diaSelecionado && (
        <div className="mb-1 flex min-h-8 items-center justify-between gap-2 text-xs">
          <p className="tabular">
            <span className="font-medium">{formatDate(dia)}</span> ·{" "}
            {formatCurrency(diaSelecionado.pior)}
          </p>
          <button
            type="button"
            onClick={() => setDia(null)}
            className="min-h-11 shrink-0 rounded-md px-2 text-muted-foreground underline-offset-4 hover:underline"
          >
            Limpar
          </button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {aviso}
      </p>

      <div
        ref={areaRef}
        className="h-72 w-full rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-80"
        role="img"
        aria-label={`Previsão de saldo. ${summary}`}
        tabIndex={0}
        onKeyDown={aoTeclar}
        aria-describedby="forecast-grafico-teclado"
        onTouchMove={(event) => {
          // Toque/arraste: escolhe o ponto mais próximo pela posição horizontal.
          const alvo = event.currentTarget.querySelector(".recharts-surface");
          if (!alvo || data.length === 0) return;
          const caixa = alvo.getBoundingClientRect();
          const toque = event.touches[0];
          if (!toque) return;
          const proporcao = Math.max(
            0,
            Math.min(1, (toque.clientX - caixa.left) / caixa.width),
          );
          const indice = Math.round(proporcao * (data.length - 1));
          setDia(data[indice]?.data ?? null);
        }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ left: 0, right: 8, top: 8 }}
            onClick={(state) => {
              const label = state?.activeLabel;
              if (label === undefined) return;
              const valor = String(label);
              setDia((atual) => (atual === valor ? null : valor));
            }}
          >
            <CartesianGrid
              strokeDasharray="2 4"
              stroke="hsl(var(--chart-grid))"
              strokeOpacity={0.5}
            />
            <XAxis
              dataKey="data"
              ticks={ticksX}
              tickFormatter={(value) => formatMonthShort(String(value).slice(0, 7))}
              tick={{ fill: "hsl(var(--outline))", fontSize: 12 }}
              axisLine={{ stroke: "hsl(var(--chart-grid))" }}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(value) => rotuloDoEixo(Number(value))}
              tick={{ fill: "hsl(var(--outline))", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              width={52}
              domain={[dominioMin, dominioMax]}
            />
            <ReferenceArea
              y1={dominioMin}
              y2={projection.margem}
              fill="hsl(var(--chart-margin))"
              fillOpacity={0.08}
            />
            {focus && (
              <ReferenceArea
                x1={focus.inicio}
                x2={focus.fim}
                fill="hsl(var(--warning))"
                fillOpacity={0.12}
              />
            )}
            {/* Margem sempre visível, com rótulo próprio. */}
            <ReferenceLine
              y={projection.margem}
              stroke="hsl(var(--chart-margin))"
              strokeDasharray="4 4"
              label={{
                value: "margem",
                position: "insideTopRight",
                fill: "hsl(var(--chart-margin))",
                fontSize: 11,
              }}
            />
            {/* Linha do "Hoje". */}
            <ReferenceLine
              x={hoje}
              stroke="hsl(var(--outline))"
              strokeDasharray="2 2"
              label={{
                value: "hoje",
                position: "insideBottomLeft",
                fill: "hsl(var(--outline))",
                fontSize: 11,
              }}
            />
            <Tooltip
              content={(props) => (
                <TooltipContent
                  active={props.active}
                  label={props.label}
                  payload={
                    props.payload as unknown as { payload?: ForecastChartPoint }[]
                  }
                />
              )}
            />
            <defs>
              {/* Preenchimento vertical da marca: ~20% no topo, 0% na base. */}
              <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="hsl(var(--chart-line))"
                  stopOpacity={0.2}
                />
                <stop
                  offset="100%"
                  stopColor="hsl(var(--chart-line))"
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="pior"
              stroke="hsl(var(--chart-line))"
              strokeWidth={2}
              fill="url(#forecastFill)"
              fillOpacity={1}
              activeDot={{
                r: 4,
                fill: "hsl(var(--chart-line))",
                stroke: "hsl(var(--card))",
                strokeWidth: 2,
              }}
              name="Com reservas e estimativas"
            />
            {marcadores.map((marcador) => {
              const menorSaldo = marcador.rotulo === "Menor saldo";
              return (
                <ReferenceDot
                  key={`${marcador.data}:${marcador.rotulo}`}
                  x={marcador.data}
                  y={marcador.saldo}
                  r={menorSaldo ? 5.5 : 4}
                  fill={
                    menorSaldo
                      ? "hsl(var(--chart-line))"
                      : "hsl(var(--card))"
                  }
                  stroke="hsl(var(--chart-line))"
                  strokeWidth={menorSaldo ? 2.5 : 2}
                  label={{
                    value: marcador.rotulo,
                    position: "top",
                    fill: "hsl(var(--foreground))",
                    fontSize: 11,
                    fontWeight: menorSaldo ? 600 : 400,
                  }}
                />
              );
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p id="forecast-grafico-teclado" className="sr-only">
        Use as setas esquerda e direita para mudar o dia, Enter para fixar e
        Esc para limpar.
      </p>

      <ForecastLegend
        className="mt-2"
        itens={[
          { tipo: "linha", rotulo: "Saldo previsto" },
          { tipo: "area", rotulo: "Valor estimado" },
          { tipo: "margem", rotulo: "Margem de segurança" },
          { tipo: "abaixo", rotulo: "Abaixo da margem" },
        ]}
      />
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <Dica
          dicas={[
            {
              rotulo: "Como escolher um dia",
              texto:
                "Toque, arraste ou use as setas do teclado no gráfico para escolher um dia e ver as movimentações.",
            },
            {
              rotulo: "Área vermelha",
              texto:
                "É o trecho em que o saldo fica abaixo da margem de segurança.",
            },
          ]}
        />
      </div>

      {/* Painel do mês do dia escolhido: o mês inteiro, com o dia destacado. */}
      {dia && diaSelecionado && mesDoDia && (
        <div
          id="movimentacoes-do-dia"
          className="mt-2 rounded-lg border border-border bg-card p-2.5 text-xs"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-medium">
              {formatMonth(mesDoDia.mes)}
              <span className="ml-1.5 font-normal text-muted-foreground">
                · dia {formatDate(dia)}
              </span>
            </p>
            <p className="tabular text-muted-foreground">
              saldo final do mês: {formatCurrency(mesDoDia.saldoFinal)}
            </p>
          </div>

          {eventosDoMes.length > 0 ? (
            <ul className="mt-1 divide-y divide-border/60">
                {eventosDoMes.map((event) => {
                  const ehODia = event.data === dia;
                  const entrada = event.tipo === "entrada";
                  const saida = event.tipo === "saida";
                  const Icone = entrada
                    ? ArrowDownLeft
                    : saida
                      ? ArrowUpRight
                      : ArrowLeftRight;
                  return (
                    <li
                      key={event.id}
                      className={cn(
                        "flex items-baseline justify-between gap-3 py-1",
                        ehODia && "rounded bg-accent/60 px-1 font-medium",
                      )}
                    >
                      <span className="flex min-w-0 items-baseline gap-1.5">
                        <span className="tabular shrink-0 text-muted-foreground">
                          {event.data.slice(8, 10)}
                        </span>
                        <Icone
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            entrada
                              ? "text-success"
                              : saida
                                ? "text-terracotta"
                                : "text-info",
                          )}
                          aria-hidden
                        />
                        <span className="truncate">{event.descricao}</span>
                        {event.certeza === "estimado" && (
                          <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-xs font-normal text-warning">
                            Estimado
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="sr-only">
                          {entrada ? "Entrada de" : saida ? "Saída de" : "Transferência de"}
                        </span>
                        <span
                          className={cn(
                            "tabular",
                            entrada
                              ? "text-success"
                              : saida
                                ? "text-terracotta"
                                : "text-info",
                          )}
                        >
                          {entrada ? "+" : saida ? "−" : ""}
                          {formatCurrency(event.valor)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-1 text-muted-foreground">
                Nenhuma movimentação neste mês.
              </p>
            )}
        </div>
      )}
    </>
  );
}
