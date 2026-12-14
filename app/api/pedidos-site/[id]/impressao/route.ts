import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { autorizarEquipe, avisarEquipe, RESERVA_SEGUNDOS } from "@/lib/pedido-site";
import { resposta, erroResposta } from "@/lib/api-response";

const Schema = z.object({
  acao: z.enum(["reservar", "concluir", "falhar", "dispensar"]),
  erro: z.string().max(300).optional(),
});

/**
 * POST /api/pedidos-site/[id]/impressao
 * reservar  — só um aparelho imprime: a reserva é um UPDATE condicional (atômico) que só passa
 *             se o pedido ainda não foi impresso e não há reserva viva de outro aparelho.
 * concluir  — impressão confirmada pela impressora: grava impressoEm.
 * falhar    — impressora não respondeu: libera a reserva e registra o erro (o alerta continua).
 * dispensar — equipe decide parar o aviso de falha (registra quem, em impressaoErro).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const equipe = await autorizarEquipe();
  if (!equipe) return erroResposta("Não autorizado", 401);

  const { id } = await params;
  const valid = Schema.safeParse(await req.json().catch(() => null));
  if (!valid.success) return erroResposta("Dados inválidos");
  const { acao, erro } = valid.data;
  const agora = new Date();
  const base = { id, empresaId: equipe.empresaId, origem: "APP" as const, impressoEm: null };

  let alterados = 0;
  if (acao === "reservar") {
    const { count } = await prisma.pedido.updateMany({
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

  if (acao === "concluir") {
    ({ count: alterados } = await prisma.pedido.updateMany({
      where: base,
      data:  { impressoEm: agora, impressaoReservadaEm: null, impressaoErro: null, impressaoErroEm: null },
    }));
  } else if (acao === "falhar") {
    ({ count: alterados } = await prisma.pedido.updateMany({
      where: base,
      data:  { impressaoReservadaEm: null, impressaoErro: erro || "Falha na impressão", impressaoErroEm: agora },
    }));
  } else {
    ({ count: alterados } = await prisma.pedido.updateMany({
      where: base,
      data:  {
        impressoEm: agora, impressaoReservadaEm: null, impressaoErroEm: agora,
        impressaoErro: `Impressão dispensada por ${equipe.quem}`.slice(0, 300),
      },
    }));
  }

  if (alterados > 0) await avisarEquipe(equipe.empresaId, id);
  return resposta({ alterado: alterados > 0 });
}
