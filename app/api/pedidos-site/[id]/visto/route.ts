import { prisma } from "@/lib/prisma";
import { autorizarEquipe, avisarEquipe } from "@/lib/pedido-site";
import { resposta, erroResposta } from "@/lib/api-response";

/** POST /api/pedidos-site/[id]/visto — equipe confirmou o alerta; registra quem e quando. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const equipe = await autorizarEquipe();
  if (!equipe) return erroResposta("Não autorizado", 401);
  const { id } = await params;

  const { count } = await prisma.pedido.updateMany({
    where: { id, empresaId: equipe.empresaId, origem: "APP", alertaVistoEm: null },
    data:  { alertaVistoEm: new Date(), alertaVistoPor: equipe.quem.slice(0, 120) },
  });
  if (count > 0) await avisarEquipe(equipe.empresaId, id);
  return resposta({ alterado: count > 0 });
}
