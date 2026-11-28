"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { CurrencyInput } from "@/components/currency-input";
import { EntityTile } from "@/components/entity-tile";
import { FormError } from "@/components/form-feedback";
import { saveForecastPreferencesAction } from "@/lib/actions/forecast";
import { contagemDeAjustes, rotuloDoHorizonte } from "@/lib/finance/forecast-display";
import type { ForecastAccount, ForecastHorizon } from "@/lib/finance/forecast";
import { cn } from "@/lib/utils";

type ForecastPreferences = {
  horizonte: ForecastHorizon;
  margem: number;
  contas: string[];
  incluirEstimativas: boolean;
};

function useMediaQuery(consulta: string): boolean {
  const [combina, setCombina] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(consulta);
    setCombina(media.matches);
    const ouvinte = (event: MediaQueryListEvent) => setCombina(event.matches);
    media.addEventListener("change", ouvinte);
    return () => media.removeEventListener("change", ouvinte);
  }, [consulta]);

  return combina;
}

export function ForecastControls({
  prefs,
  contas,
  fimISO,
}: {
  prefs: ForecastPreferences;
  contas: ForecastAccount[];
  fimISO: string;
}) {
  const router = useRouter();
  const [state, setState] = useState(prefs);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ajustesOpen, setAjustesOpen] = useState(false);
  const [margemTexto, setMargemTexto] = useState(prefs.margem);
  const ehDesktop = useMediaQuery("(min-width: 640px)");
  const umaConta = contas.length === 1;

  function aplicar(next: ForecastPreferences) {
    if (next.contas.length === 0) {
      setError("Escolha pelo menos uma conta.");
      return;
    }
    setError(null);
    setState(next);
    setAjustesOpen(false);
    startTransition(async () => {
      const result = await saveForecastPreferencesAction(next);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  function alternarConta(id: string) {
    setState({
      ...state,
      contas: state.contas.includes(id)
        ? state.contas.filter((item) => item !== id)
        : [...state.contas, id],
    });
  }

  const ajustes = contagemDeAjustes({
    margem: state.margem,
    contasSelecionadas: state.contas.length,
    totalDeContas: contas.length,
  });

  const painelDeAjustes = (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="forecast-margem" className="text-xs font-medium">
          Margem de segurança
        </label>
        <CurrencyInput
          id="forecast-margem"
          value={margemTexto}
          disabled={pending}
          className="h-12 sm:h-11"
          onChange={setMargemTexto}
        />
        <p className="text-xs text-muted-foreground">
          O saldo abaixo deste valor é tratado como negativo.
        </p>
      </div>

      {!umaConta && (
        <div className="space-y-1">
          <p className="text-xs font-medium">Contas incluídas</p>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-border p-2">
            {contas.map((conta) => (
              <label
                key={conta.id}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded px-1 text-sm hover:bg-accent"
              >
                <Checkbox
                  contrast
                  className="tap-48"
                  checked={state.contas.includes(conta.id)}
                  onCheckedChange={() => alternarConta(conta.id)}
                  aria-label={`Incluir ${conta.nome}`}
                />
                <EntityTile
                  kind="conta"
                  entity={{
                    id: conta.id,
                    nome: conta.nome,
                    cor: conta.cor,
                    icone: conta.icone,
                  }}
                  size="sm"
                />
                <span className="truncate">{conta.nome}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <Button
        type="button"
        className="h-12 w-full sm:h-10"
        disabled={pending || state.contas.length === 0}
        onClick={() => aplicar({ ...state, margem: margemTexto })}
      >
        Aplicar
      </Button>
    </div>
  );

  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-2 sm:p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex flex-1 items-center gap-1"
          role="group"
          aria-label="Horizonte da previsão"
        >
          {([6, 12, 24] as const).map((horizonte) => (
            <Button
              key={horizonte}
              type="button"
              size="sm"
              variant="outline"
              className={cn(
                "h-11 flex-1 px-1 text-xs sm:h-9 sm:flex-none sm:px-3",
                state.horizonte === horizonte &&
                  "border-primary bg-primary text-primary-foreground hover:bg-primary hover:brightness-105",
              )}
              disabled={pending}
              aria-pressed={state.horizonte === horizonte}
              onClick={() => aplicar({ ...state, horizonte })}
            >
              {horizonte}m
            </Button>
          ))}
        </div>

        <span className="order-last w-full text-xs text-muted-foreground sm:order-none sm:w-auto">
          {rotuloDoHorizonte(fimISO)}
        </span>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs">
            <Switch
              contrast
              className="tap-48"
              checked={state.incluirEstimativas}
              disabled={pending}
              onCheckedChange={(incluirEstimativas) =>
                aplicar({ ...state, margem: margemTexto, incluirEstimativas })
              }
              aria-label="Incluir estimativas na previsão"
            />
            <span className="hidden sm:inline">Estimativas</span>
          </label>

          {contas.length > 0 && (
            <>
              {ehDesktop ? (
                <Popover open={ajustesOpen} onOpenChange={setAjustesOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-11 gap-1.5 px-2 text-xs sm:h-9"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
                      Ajustes
                      {ajustes > 0 && (
                        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
                          {ajustes}
                        </span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-80">
                    {painelDeAjustes}
                  </PopoverContent>
                </Popover>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11 gap-1.5 px-2 text-xs"
                  onClick={() => setAjustesOpen(true)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
                  Ajustes
                  {ajustes > 0 && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">
                      {ajustes}
                    </span>
                  )}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {umaConta && contas[0] && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2 py-1 text-xs text-muted-foreground">
          <EntityTile
            kind="conta"
            entity={{
              id: contas[0].id,
              nome: contas[0].nome,
              cor: contas[0].cor,
              icone: contas[0].icone,
            }}
            size="xs"
          />
          {contas[0].nome}
        </span>
      )}

      <FormError message={error} />
      {pending && (
        <p className="text-xs text-muted-foreground">Atualizando previsão…</p>
      )}

      {!ehDesktop && (
        <Dialog open={ajustesOpen} onOpenChange={setAjustesOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Ajustes da previsão</DialogTitle>
              <DialogDescription>
                Margem de segurança e contas incluídas no total.
              </DialogDescription>
            </DialogHeader>
            {painelDeAjustes}
            <FormError message={error} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="h-12 sm:h-10"
                onClick={() => setAjustesOpen(false)}
              >
                Cancelar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
