import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { supabaseAdmin } from "@/lib/supabase";

/**
 * Pedidos do site (origem APP): impressão automática no D2 Mini e alerta da equipe.
 *
 * Quem pode ver/confirmar: sessão do painel (qualquer perfil) ou um aparelho da equipe.
 * O aparelho é marcado por um cookie assinado, gravado quando alguém da equipe abre o painel
 * nele — assim o D2 Mini continua recebendo o alerta no modo totem, sem login, e o celular de
 * um cliente nunca recebe (não tem o cookie).
 */

export const COOKIE_APARELHO = "cb_aparelho_equipe";
const VALIDADE_DIAS = 400;
const JANELA_HORAS = 12;
export const RESERVA_SEGUNDOS = 45;
const STATUS_ATIVOS = ["RECEBIDO", "EM_PREPARO", "PRONTO"] as const;

type Equipe = { empresaId: string; quem: string; sessao: boolean };

function segredo(): string {
  const s = process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("NEXTAUTH_SECRET ausente");
  return s;
}

function assinar(corpo: string): string {
  return createHmac("sha256", segredo()).update(corpo).digest("base64url");
}

export function gerarCookieAparelho(empresaId: string, nome: string): { valor: string; maxAge: number } {
  const maxAge = VALIDADE_DIAS * 24 * 60 * 60;
  const corpo = Buffer.from(JSON.stringify({ e: empresaId, n: nome.slice(0, 60), x: Date.now() + maxAge * 1000 })).toString("base64url");
  return { valor: `${corpo}.${assinar(corpo)}`, maxAge };
}

function lerCookieAparelho(valor: string | undefined): { empresaId: string; nome: string } | null {
  if (!valor) return null;
  const [corpo, assinatura] = valor.split(".");
  if (!corpo || !assinatura) return null;
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
  try {
    const d = JSON.parse(Buffer.from(corpo, "base64url").toString()) as { e?: string; n?: string; x?: number };
    if (!d.e || !d.x || d.x < Date.now()) return null;
    return { empresaId: d.e, nome: d.n ?? "" };
  } catch {
    return null;
  }
}

/** Sessão do painel ou aparelho da equipe. null = não autorizado. */
export async function autorizarEquipe(): Promise<Equipe | null> {
  const session = await getServerSession(authOptions);
  const user = session?.user as { empresaId?: string; name?: string | null; email?: string | null } | undefined;
  if (user?.empresaId) {
    return { empresaId: user.empresaId, quem: user.name || user.email || "Equipe", sessao: true };
  }
  const aparelho = lerCookieAparelho((await cookies()).get(COOKIE_APARELHO)?.value);
  if (aparelho) {
    return { empresaId: aparelho.empresaId, quem: `Aparelho do balcão${aparelho.nome ? ` (${aparelho.nome})` : ""}`, sessao: false };
  }
  return null;
}

/** Pedidos do site que ainda precisam de impressão ou de "Visto". */
export async function listarPendentes(empresaId: string) {
  const desde = new Date(Date.now() - JANELA_HORAS * 60 * 60 * 1000);
  const agora = new Date();
  const [config, pedidos, avisos] = await Promise.all([
    prisma.configuracao.findUnique({
      where:  { empresaId },
      select: { pedidoSiteImprimir: true, pedidoSiteAlerta: true },
    }),
    prisma.pedido.findMany({
      where: {
        empresaId,
        origem: "APP",
        status: { not: "CANCELADO" },
        OR: [
          // Alerta ou impressão pendentes de pedido em andamento
          {
            criadoEm: { gte: desde },
            status:   { in: [...STATUS_ATIVOS] },
            OR: [{ impressoEm: null }, { alertaVistoEm: null }],
          },
          // Reimpressão pedida na tela de Pedidos (vale para qualquer status)
          { impressoEm: null, reimpressaoEm: { gte: desde } },
        ],
      },
      orderBy: { criadoEm: "asc" },
      take: 30,
      select: {
        id: true, senha: true, status: true, total: true, pago: true, observacao: true,
        criadoEm: true, previsaoChegada: true,
        impressoEm: true, impressaoReservadaEm: true, impressaoErro: true, impressaoErroEm: true,
        alertaVistoEm: true,
        cliente:   { select: { nome: true, whatsapp: true } },
        pagamento: { select: { metodo: true, status: true } },
        itens: {
          select: {
            quantidade: true, observacao: true,
            produto:    { select: { nome: true } },
            adicionais: { select: { adicional: { select: { nome: true } } } },
          },
        },
      },
    }),
    // Avisos para a equipe já liberados e ainda válidos (impressão única + popup com OK)
    prisma.avisoEquipe.findMany({
      where:   { empresaId, exibirEm: { lte: agora }, expiraEm: { gt: agora } },
      orderBy: { exibirEm: "asc" },
      take:    5,
      select:  { id: true, titulo: true, texto: true, exibirEm: true, imprimir: true, impressoEm: true, impressaoErro: true, okEm: true },
    }),
  ]);

  return {
    empresaId,
    imprimir: config?.pedidoSiteImprimir ?? true,
    alerta:   config?.pedidoSiteAlerta ?? true,
    avisos,
    pedidos:  pedidos.map((p) => ({
      ...p,
      total: Number(p.total),
      pagoOnline: p.pago || p.pagamento?.status === "APROVADO",
    })),
  };
}

/** Avisa as outras telas da equipe que o estado de um pedido do site mudou. */
export async function avisarEquipe(empresaId: string, pedidoId: string) {
  await supabaseAdmin
    .channel(`empresa-${empresaId}`)
    .send({ type: "broadcast", event: "pedido-site:atualizado", payload: { id: pedidoId } })
    .catch((e: unknown) => console.warn("[Pedido site] broadcast falhou:", e));
}
