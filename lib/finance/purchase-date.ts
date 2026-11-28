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
};

export type RecomendacaoDeCompra = {
  /** Todos os candidatos, do melhor para o pior. */
  candidatos: CandidatoDeCompra[];
  /** O melhor mês para comprar. */
  melhor: CandidatoDeCompra | null;
  /**
   * Último mês que ainda não é problema (o "a partir de X até Y").
   * Igual a `melhor` quando só um mês serve.
   */
  melhorAte: CandidatoDeCompra | null;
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

  const candidatos: CandidatoDeCompra[] = [];
  for (const mes of meses) {
    const dia = `${mes}-${String(Math.min(28, Math.max(1, diaDoMes))).padStart(2, "0")}`;
    const eventosDaCompra = criarEventos(dia);
    if (eventosDaCompra.length === 0) continue;

    const ultimaParcela = eventosDaCompra.reduce(
      (ultima, event) => (event.data > ultima ? event.data : ultima),
      dia,
    );
    const depois = construirProjecao({
      ...base.entrada,
      fim: ultimaParcela > base.fim ? ultimaParcela : base.fim,
      eventos: [...base.entrada.eventos, ...eventosDaCompra],
    });
    const menor = menorSaldoDaSerie(depois);

    candidatos.push({
      data: dia,
      mes,
      fimDaJanela: ultimaParcela,
      menorSaldo: menor.saldo,
      menorData: menor.data,
      criaNegativo: menor.saldo < margem,
    });
  }

  // Ordena por data primeiro: o "a partir de" depende da ordem cronológica.
  const cronologico = [...candidatos].sort((a, b) =>
    a.data.localeCompare(b.data),
  );
  const semProblema = cronologico.filter((c) => !c.criaNegativo);

  // Melhor = mês mais cedo sem problema. Sem nenhum, o de maior menor saldo.
  const melhor =
    semProblema[0] ??
    [...cronologico].sort((a, b) => b.menorSaldo - a.menorSaldo)[0] ??
    null;

  // Platô: do melhor até o último mês consecutivo que também não é problema.
  let melhorAte = melhor;
  if (melhor && semProblema.length > 0) {
    const indiceMelhor = cronologico.indexOf(melhor);
    for (let indice = indiceMelhor; indice < cronologico.length; indice += 1) {
      const candidato = cronologico[indice]!;
      if (candidato.criaNegativo) break;
      melhorAte = candidato;
    }
  }

  return {
    candidatos: cronologico,
    melhor,
    melhorAte,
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
