import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/admin-auth";
import { avisarEquipe } from "@/lib/pedido-site";
import { resposta, erroResposta } from "@/lib/api-response";

/**
 * POST /api/pedidos-site/[id]/reimprimir — pede nova via do cupom do site.
 * Limpa impressoEm: o aparelho com impressora (D2 Mini) imprime de novo na próxima verificação.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getAdminSession(["ADMIN", "GERENTE", "BARISTA", "ATENDENTE", "SOMAR"]);
  if (sessao.erro) return sessao.erro;
  const { id } = await params;

  const { count } = await prisma.pedido.updateMany({
    where: { id, empresaId: sessao.empresaId, origem: "APP" },
    data:  { impressoEm: null, impressaoReservadaEm: null, impressaoErro: null, impressaoErroEm: null, reimpressaoEm: new Date() },
  });
  if (count === 0) return erroResposta("Pedido do site não encontrado", 404);
  await avisarEquipe(sessao.empresaId, id);
  return resposta({ ok: true });
}
