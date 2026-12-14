import { autorizarEquipe, listarPendentes } from "@/lib/pedido-site";
import { resposta, erroResposta } from "@/lib/api-response";

export const dynamic = "force-dynamic";

/** GET /api/pedidos-site — pedidos do site pendentes de impressão ou de "Visto" (só equipe). */
export async function GET() {
  const equipe = await autorizarEquipe();
  if (!equipe) return erroResposta("Não autorizado", 401);
  try {
    return resposta(await listarPendentes(equipe.empresaId));
  } catch (e) {
    console.error("[Pedido site] listar pendentes:", e);
    return erroResposta("Erro ao buscar pedidos do site", 500);
  }
}
