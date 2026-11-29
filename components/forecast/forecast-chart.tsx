"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Info } from "lucide-react";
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
/** Modo de destaque do eixo: tudo, ou só o trecho que aperta o caixa. */
type Destaque = "tudo" | "risco";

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
  const temFaixa = row.faixa > 0;

  return (
    <div className="w-52 rounded-lg border border-border bg-card p-2.5 text-xs shadow-lg max-sm:shadow-md">
      <p className="font-medium">{formatDate(String(label ?? row.data))}</p>
      <div className="mt-1 space-y-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">
            {temFaixa ? "Pior caso" : "Saldo"}
          </span>
          <span className="tabular text-sm font-semibold">
            {formatCurrency(row.pior)}
          </span>
        </div>
        {temFaixa && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground">Melhor caso</span>
            <span className="tabular">{formatCurrency(row.melhor)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Ícone ⓘ com a dica, no lugar do texto corrido. */
function Dica({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [aberta, setAberta] = useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={() => setAberta((atual) => !atual)}
        aria-label={rotulo}
        aria-expanded={aberta}
        className="grid h-12 w-11 place-items-center rounded-md text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-7 sm:w-7"
      >
        <Info className="h-4 w-4" aria-hidden />
      </button>
      {aberta && (
        <span
          role="tooltip"
          className="absolute bottom-full left-0 z-20 mb-1 w-64 rounded-md border border-border bg-popover p-2 text-xs text-popover-foreground shadow-lg"
        >
          {texto}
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
  const [destaque, setDestaque] = useState<Destaque>("tudo");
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

  // O gráfico principal mostra sempre o cenário conservador. O destaque é da
  // ESCALA: "risco" enquadra só o trecho que cruza a margem.
  const trechoDeRisco = useMemo(() => {
    const abaixo = data.filter((point) => point.pior < projection.margem);
    if (abaixo.length === 0) return null;
    const inicio = abaixo[0]!.data;
    const fim = abaixo.at(-1)!.data;
    return { inicio, fim };
  }, [data, projection.margem]);

  const saldos = data.map((point) => point.pior);
  const referenciaSaldos = saldos.length > 0 ? saldos : [0];
  // No destaque de risco o eixo enquadra só o trecho que cruza a margem; nos
  // demais, a série inteira do recorte.
  const saldosDoDestaque =
    destaque === "risco" && trechoDeRisco
      ? data
          .filter(
            (point) =>
              point.data >= trechoDeRisco.inicio &&
              point.data <= trechoDeRisco.fim,
          )
          .map((point) => point.pior)
      : referenciaSaldos;
  const [dominioMin, dominioMax] = dominioComFolga(
    Math.min(...(saldosDoDestaque.length > 0 ? saldosDoDestaque : referenciaSaldos), projection.margem),
    Math.max(...(saldosDoDestaque.length > 0 ? saldosDoDestaque : referenciaSaldos), projection.margem),
    projection.margem,
  );

  const temFaixa = data.some((point) => point.faixa > 0);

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
      if (point.faixa > 0 && temFaixa) {
        return `${formatDate(point.data)}: ${formatCurrency(point.pior)} (melhor caso: ${formatCurrency(point.melhor)})`;
      }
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
          valor={destaque}
          rotulo="Escala em destaque"
          opcoes={[
            { valor: "tudo" as Destaque, rotulo: "Tudo" },
            { valor: "risco" as Destaque, rotulo: "Trecho de risco" },
          ]}
          onEscolher={setDestaque}
        />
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
      <div className="mb-1 flex min-h-8 items-center justify-between gap-2 text-xs">
        <p className="tabular" aria-hidden>
          {dia && diaSelecionado ? (
            <>
              <span className="font-medium">{formatDate(dia)}</span> ·{" "}
              {formatCurrency(diaSelecionado.pior)}
            </>
          ) : (
            <span className="text-muted-foreground">
              Passe o dedo ou use as setas para ver um dia.
            </span>
          )}
        </p>
        {dia && (
          <button
            type="button"
            onClick={() => setDia(null)}
            className="min-h-11 shrink-0 rounded-md px-2 text-muted-foreground underline-offset-4 hover:underline"
          >
            Limpar
          </button>
        )}
      </div>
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
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis
              dataKey="data"
              ticks={ticksX}
              tickFormatter={(value) => formatMonthShort(String(value).slice(0, 7))}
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
              domain={[dominioMin, dominioMax]}
            />
            <ReferenceArea
              y1={dominioMin}
              y2={projection.margem}
              fill="hsl(var(--destructive))"
              fillOpacity={0.1}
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
              stroke="hsl(var(--destructive))"
              strokeDasharray="4 4"
              label={{
                value: "margem",
                position: "insideTopRight",
                fill: "hsl(var(--destructive))",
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
            <Area
              type="monotone"
              dataKey="pior"
              stackId="casos"
              stroke="hsl(var(--primary))"
              strokeWidth={2.5}
              fill="hsl(var(--primary))"
              fillOpacity={0.28}
              activeDot={{ r: 3 }}
              name="Com reservas e estimativas"
            />
            {temFaixa && (
              <Area
                type="monotone"
                dataKey="faixa"
                stackId="casos"
                stroke="none"
                fill="hsl(var(--warning))"
                fillOpacity={0.12}
                activeDot={false}
                name="Reservado ou estimado"
              />
            )}
            <Line
              type="monotone"
              dataKey="melhor"
              stroke="hsl(var(--outline))"
              strokeOpacity={0.8}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              activeDot={false}
              name="Só o que é certo"
            />
            {marcadores.map((marcador) => (
              <ReferenceDot
                key={`${marcador.data}:${marcador.rotulo}`}
                x={marcador.data}
                y={marcador.saldo}
                r={4}
                fill="hsl(var(--primary))"
                stroke="hsl(var(--card))"
                strokeWidth={2}
                label={{
                  value: marcador.rotulo,
                  position: "top",
                  fill: "hsl(var(--foreground))",
                  fontSize: 11,
                }}
              />
            ))}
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
          { tipo: "linha", rotulo: "Com reservas e estimativas (conservador)" },
          { tipo: "linha-tracejada", rotulo: "Só o que é certo (otimista)" },
          { tipo: "area", rotulo: "Reservado ou estimado" },
          { tipo: "margem", rotulo: "Margem de segurança" },
          { tipo: "abaixo", rotulo: "Abaixo da margem" },
        ]}
      />
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <Dica
          rotulo="Como escolher um dia no gráfico"
          texto="Toque, arraste ou use as setas do teclado no gráfico para escolher um dia e ver as movimentações."
        />
        <Dica
          rotulo="O que é a área vermelha"
          texto="A área vermelha é o trecho em que o saldo fica abaixo da margem de segurança."
        />
        <span className="text-xs text-muted-foreground">Dicas do gráfico</span>
      </div>

      {/* Painel do mês do dia escolhido: o mês inteiro, com o dia destacado. */}
      <div
        id="movimentacoes-do-dia"
        className="mt-2 rounded-lg border border-border bg-card p-2.5 text-xs"
      >
        {dia && diaSelecionado && mesDoDia ? (
          <>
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
                        <span className="truncate">{event.descricao}</span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-0.5 text-xs font-normal",
                            event.certeza === "certo"
                              ? "bg-success/15 text-success"
                              : "bg-warning/15 text-warning",
                          )}
                        >
                          {event.certeza === "certo" ? "Certo" : "Estimado"}
                        </span>
                      </span>
                      <span className="tabular shrink-0">
                        {event.tipo === "entrada"
                          ? "+"
                          : event.tipo === "saida"
                            ? "-"
                            : ""}
                        {formatCurrency(event.valor)}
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
          </>
        ) : (
          <p className="text-muted-foreground">
            Toque, arraste ou use as setas no gráfico para ver as movimentações
            do mês.
          </p>
        )}
      </div>
    </>
  );
}
