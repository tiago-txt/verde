"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Calculator, TrendingUp } from "lucide-react";
import { ForecastControls } from "./forecast-controls";
import { ForecastSummaryCards } from "./forecast-summary-cards";
import { ForecastView } from "./forecast-view";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ForecastData } from "@/lib/db/queries/forecast";
import type { ForecastAccount } from "@/lib/finance/forecast";
import type {
  ForecastSimulatorCard,
  ForecastSimulatorCategory,
} from "./forecast-simulator";

const ForecastSimulator = dynamic(
  () =>
    import("./forecast-simulator").then((module) => module.ForecastSimulator),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 animate-pulse rounded-xl bg-muted/30" />
    ),
  },
);

type Aba = "previsao" | "simulador";

export function ForecastPage({
  data,
  simulador,
  contas,
}: {
  data: ForecastData;
  simulador: {
    cartoes: ForecastSimulatorCard[];
    categorias: ForecastSimulatorCategory[];
  };
  contas: ForecastAccount[];
}) {
  const [aba, setAba] = useState<Aba>("previsao");

  // O endereço manda: #simulador abre o simulador; sair de lá limpa o hash sem
  // empurrar histórico.
  useEffect(() => {
    const ler = () => {
      setAba(window.location.hash === "#simulador" ? "simulador" : "previsao");
    };
    ler();
    window.addEventListener("hashchange", ler);
    return () => window.removeEventListener("hashchange", ler);
  }, []);

  function trocar(valor: string) {
    const proxima = valor === "simulador" ? "simulador" : "previsao";
    setAba(proxima);
    const url = new URL(window.location.href);
    if (proxima === "simulador") url.hash = "simulador";
    else url.hash = "";
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-3">
      <Tabs value={aba} onValueChange={trocar}>
        <TabsList className="h-auto w-full p-0.5 sm:w-auto">
          <TabsTrigger
            value="previsao"
            className="min-h-12 flex-1 gap-1.5 rounded-md px-3 sm:min-h-10 sm:flex-none data-[state=active]:ring-2 data-[state=active]:ring-primary data-[state=active]:ring-offset-1 data-[state=active]:ring-offset-muted"
          >
            <TrendingUp className="h-4 w-4" aria-hidden />
            Previsão
          </TabsTrigger>
          <TabsTrigger
            value="simulador"
            className="min-h-12 flex-1 gap-1.5 rounded-md px-3 sm:min-h-10 sm:flex-none data-[state=active]:ring-2 data-[state=active]:ring-primary data-[state=active]:ring-offset-1 data-[state=active]:ring-offset-muted"
          >
            <Calculator className="h-4 w-4" aria-hidden />
            Simulador
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <ForecastControls
        prefs={data.prefs}
        contas={contas.filter((conta) => !conta.arquivada)}
        fimISO={data.projection.fim}
      />

      {aba === "previsao" ? (
        <div className="space-y-3">
          <ForecastSummaryCards projection={data.projection} />
          <ForecastView data={data} />
        </div>
      ) : (
        <ForecastSimulator
          data={data}
          cartoes={simulador.cartoes}
          categorias={simulador.categorias}
        />
      )}
    </div>
  );
}
