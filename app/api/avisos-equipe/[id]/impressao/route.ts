import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { autorizarEquipe, avisarEquipe, RESERVA_SEGUNDOS } from "@/lib/pedido-site";
import { resposta, erroResposta } from "@/lib/api-response";

const Schema = z.object({
  acao: z.enum(["reservar", "concluir", "falhar"]),
  erro: z.string().max(300).optional(),
});

/**
 * POST /api/avisos-equipe/[id]/impressao — mesma regra dos pedidos do site:
 * reserva atômica (um aparelho imprime, uma vez só), conclusão e registro de falha.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const equipe = await autorizarEquipe();
  if (!equipe) return erroResposta("Não autorizado", 401);
  const { id } = await params;
  const valid = Schema.safeParse(await req.json().catch(() => null));
  if (!valid.success) return erroResposta("Dados inválidos");
  const { acao, erro } = valid.data;
  const agora = new Date();
  const base = { id, empresaId: equipe.empresaId, imprimir: true, impressoEm: null, exibirEm: { lte: agora }, expiraEm: { gt: agora } };

  if (acao === "reservar") {
    const { count } = await prisma.avisoEquipe.updateMany({
      where: {
        ...base,
        OR: [
          { impressaoReservadaEm: null },
          { impressaoReservadaEm: { lt: new Date(agora.getTime() - RESERVA_SEGUNDOS * 1000) } },
        ],
      },
      data: { impressaoReservadaEm: agora },
    });
    return resposta({ reservado: count === 1 });
  }

  const { count } = await prisma.avisoEquipe.updateMany({
    where: { id, empresaId: equipe.empresaId, impressoEm: null },
    data: acao === "concluir"
      ? { impressoEm: agora, impressaoReservadaEm: null, impressaoErro: null, impressaoErroEm: null }
      : { impressaoReservadaEm: null, impressaoErro: erro || "Falha na impressão", impressaoErroEm: agora },
  });
  if (count > 0) await avisarEquipe(equipe.empresaId, id);
  return resposta({ alterado: count > 0 });
}
