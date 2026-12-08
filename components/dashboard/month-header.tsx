"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/calendar/month-picker";
import { addMonths, currentMonth } from "@/lib/dates";

export function DashboardMonthHeader({ month }: { month: string }) {
  const router = useRouter();

  function go(next: string) {
    router.push(next === currentMonth() ? "/" : `/?mes=${next}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded-lg border border-grout bg-control-surface p-1 shadow-control">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="month-stepper h-11 w-11 rounded-lg"
          aria-label="Mês anterior"
          onClick={() => go(addMonths(month, -1))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <MonthPicker month={month} onChange={go} className="text-center" />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="month-stepper h-11 w-11 rounded-lg"
          aria-label="Próximo mês"
          onClick={() => go(addMonths(month, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <Button asChild variant="outline" className="h-11 max-sm:h-12">
          <a href="/relatorios">Relatórios</a>
        </Button>
        {/* No mobile a barra inferior já tem o "+": o botão do cabeçalho some. */}
        <Button asChild className="hidden h-11 sm:inline-flex">
          <a href={`/lancamentos?novo=1&mes=${month}`}>
            <Plus className="h-4 w-4" />
            <span>Novo lançamento</span>
          </a>
        </Button>
      </div>
    </div>
  );
}
