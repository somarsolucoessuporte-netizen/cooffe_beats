import { prisma } from "@/lib/prisma";
import { autorizarEquipe } from "@/lib/pedido-site";
import { resposta, erroResposta } from "@/lib/api-response";

/** POST /api/avisos-equipe/[id]/ok — registra o primeiro "OK" (quem e quando). Cada aparelho fecha o seu popup. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const equipe = await autorizarEquipe();
  if (!equipe) return erroResposta("Não autorizado", 401);
  const { id } = await params;
  const { count } = await prisma.avisoEquipe.updateMany({
    where: { id, empresaId: equipe.empresaId, okEm: null },
    data:  { okEm: new Date(), okPor: equipe.quem.slice(0, 120) },
  });
  return resposta({ registrado: count > 0 });
}
