import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ForecastPage } from "@/components/forecast/forecast-page";
import { requireUser } from "@/lib/auth/current-user";
import { listAllCategories } from "@/lib/db/queries/categories";
import { listCards } from "@/lib/db/queries/cards";
import { getForecastData } from "@/lib/db/queries/forecast";

export const metadata: Metadata = { title: "Previsão" };

export default async function ForecastRoute() {
  const user = await requireUser();
  const data = getForecastData(user.workspaceId, user.id);
  const cartoes = listCards(user.workspaceId)
    .filter(
      (card) =>
        !card.arquivado &&
        (card.contaPagamentoId === null ||
          data.prefs.contas.includes(card.contaPagamentoId)),
    )
    .map((card) => ({ id: card.id, nome: card.nome }));
  const categorias = listAllCategories(user.workspaceId)
    .filter((categoria) => categoria.tipo === "despesa" && !categoria.deletedAt)
    .map((categoria) => ({
      id: categoria.id,
      nome: categoria.nome,
      icone: categoria.icone,
      cor: categoria.cor,
      categoriaPaiId: categoria.categoriaPaiId,
    }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Previsão de saldo"
        description="Como seu saldo deve evoluir nos próximos meses, separando o que é certo do que é estimado."
      />

      <ForecastPage
        data={data}
        simulador={{ cartoes, categorias }}
        contas={data.contasDisponiveis}
      />
    </div>
  );
}
