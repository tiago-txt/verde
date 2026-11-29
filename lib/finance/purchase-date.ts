import {
  construirProjecao,
  menorSaldoDaSerie,
  type ForecastEvent,
  type ForecastProjection,
} from "./forecast";
import { addMonths } from "@/lib/dates";

/**
 * Recomendação de DATA para a compra simulada.
 *
 * Reaproveita `construirProjecao` (a mesma função da previsão) para cada mês
 * candidato e responde à pergunta do dono: "a partir de quando a compra deixa
 * de apertar o saldo?".
 *
 * Critério, nesta ordem:
 *  1. meses em que a compra NÃO leva o saldo abaixo da margem;
 *  2. entre eles, o MAIS CEDO (é o "a partir de" que interessa);
 *  3. se nenhum escapa, o de maior menor saldo (o menos ruim).
 *
 * O horizonte é estendido até a última parcela, para a compra longa não
 * parecer barata só porque as parcelas ficaram fora da projeção.
 */

export type CandidatoDeCompra = {
  /** Data escolhida para a compra (YYYY-MM-DD). */
  data: string;
  mes: string;
  /** Última parcela (YYYY-MM-DD). */
  fimDaJanela: string;
  /** Menor saldo da série com a compra (com o horizonte estendido). */
  menorSaldo: number;
  /** Data em que esse menor saldo acontece. */
  menorData: string;
  /** Se a compra leva o saldo abaixo da margem em algum momento. */
  criaNegativo: boolean;
  /** Diferença no saldo final do horizonte em relação a não comprar. */
  impactoNoFim: number;
  /** Valor de cada parcela (a primeira leva o resto da divisão). */
  valorParcela: number;
  /** Quantas parcelas. */
  parcelas: number;
  /** Saldo no pior momento SEM a compra, no mesmo intervalo. */
  menorSaldoSemCompra: number;
  /** Data do pior momento SEM a compra. */
  menorDataSemCompra: string;
  /** Mês em que o saldo fica mais fundo. */
  mesDoPior: string;
  /** Primeira data em que o saldo fica abaixo da margem, com a compra. */
  primeiraFalta: { data: string; saldo: number } | null;
};

export type RecomendacaoDeCompra = {
  /** Todos os candidatos, em ordem cronológica. */
  candidatos: CandidatoDeCompra[];
  /** O melhor mês que NÃO aperta o caixa. `null` quando nenhum serve. */
  melhor: CandidatoDeCompra | null;
  /**
   * Último mês consecutivo que também não aperta (o "a partir de X até Y").
   * `null` quando não há mês seguro.
   */
  melhorAte: CandidatoDeCompra | null;
  /**
   * Mês menos ruim, quando nenhum serve. Existe só para explicar o tamanho do
   * problema, nunca para recomendar a compra.
   */
  menosRuim: CandidatoDeCompra | null;
  /** Mês de hoje, para comparar com a sugestão. */
  mesAtual: string;
  /** Menor saldo sem a compra, para dar contexto. */
  menorSaldoSemCompra: number;
};

export type RecomendacaoDeCompraParams = {
  base: ForecastProjection;
  margem: number;
  /** Meses candidatos, como YYYY-MM. */
  meses: string[];
  /** Eventos da compra para uma data de início. */
  criarEventos: (dia: string) => ForecastEvent[];
  /** Dia do mês usado como data da compra. */
  diaDoMes: number;
};

export function recomendarDataDaCompra(
  params: RecomendacaoDeCompraParams,
): RecomendacaoDeCompra {
  const { base, margem, meses, criarEventos, diaDoMes } = params;
  const menorSemCompra = menorSaldoDaSerie(base).saldo;
  const saldoFinalSemCompra = base.pontos.at(-1)?.saldo ?? base.saldoInicial;

  const candidatos: CandidatoDeCompra[] = [];
  for (const mes of meses) {
    const dia = `${mes}-${String(Math.min(28, Math.max(1, diaDoMes))).padStart(2, "0")}`;
    const eventosDaCompra = criarEventos(dia);
    if (eventosDaCompra.length === 0) continue;

    const ultimaParcela = eventosDaCompra.reduce(
      (ultima, event) => (event.data > ultima ? event.data : ultima),
      dia,
    );
    // Estende até a última parcela: uma compra de 24x num horizonte de 12
    // meses não pode parecer barata por ter as parcelas fora do gráfico.
    const fim = ultimaParcela > base.fim ? ultimaParcela : base.fim;
    const depois = construirProjecao({
      ...base.entrada,
      fim,
      eventos: [...base.entrada.eventos, ...eventosDaCompra],
    });
    const menor = menorSaldoDaSerie(depois);
    const saldoFinal = depois.pontos.at(-1)?.saldo ?? depois.saldoInicial;

    // Até onde o saldo cairia SEM a compra, no mesmo intervalo: é o que mostra
    // quanto do buraco é da compra e quanto já era do mês.
    const semCompra = construirProjecao({
      ...base.entrada,
      fim,
      eventos: base.entrada.eventos,
    });
    const menorSem = menorSaldoDaSerie(semCompra);

    candidatos.push({
      data: dia,
      mes,
      fimDaJanela: ultimaParcela,
      menorSaldo: menor.saldo,
      menorData: menor.data,
      criaNegativo: menor.saldo < margem,
      impactoNoFim: saldoFinal - saldoFinalSemCompra,
      valorParcela: eventosDaCompra[0]?.valor ?? 0,
      parcelas: eventosDaCompra.length,
      menorSaldoSemCompra: menorSem.saldo,
      menorDataSemCompra: menorSem.data,
      mesDoPior: menor.data.slice(0, 7),
      primeiraFalta: (() => {
        const ponto = depois.pontos.find((p) => p.saldo < margem);
        return ponto ? { data: ponto.data, saldo: ponto.saldo } : null;
      })(),
    });
  }

  // Ordem cronológica: o "a partir de" depende dela.
  const cronologico = [...candidatos].sort((a, b) =>
    a.data.localeCompare(b.data),
  );
  const seguros = cronologico.filter((c) => !c.criaNegativo);

  // Melhor = mês MAIS CEDO que não aperta. Se nenhum serve, não há sugestão.
  const melhor = seguros[0] ?? null;

  // Platô: do melhor até o último mês consecutivo que também é seguro.
  let melhorAte = melhor;
  if (melhor) {
    const indiceMelhor = cronologico.indexOf(melhor);
    for (let indice = indiceMelhor; indice < cronologico.length; indice += 1) {
      const candidato = cronologico[indice]!;
      if (candidato.criaNegativo) break;
      melhorAte = candidato;
    }
  }

  const menosRuim =
    seguros.length > 0
      ? null
      : ([...cronologico].sort((a, b) => b.menorSaldo - a.menorSaldo)[0] ??
        null);

  return {
    candidatos: cronologico,
    melhor,
    melhorAte,
    menosRuim,
    mesAtual: base.entrada.hoje.slice(0, 7),
    menorSaldoSemCompra: menorSemCompra,
  };
}

/** Meses candidatos a partir do mês de hoje, inclusive, limitados ao horizonte. */
export function mesesCandidatos(
  hojeISO: string,
  fimISO: string,
  limite = 24,
): string[] {
  const meses: string[] = [];
  const ultimo = fimISO.slice(0, 7);
  for (
    let mes = hojeISO.slice(0, 7);
    mes <= ultimo && meses.length < limite;
    mes = addMonths(mes, 1)
  ) {
    meses.push(mes);
  }
  return meses;
}
