import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { COOKIE_APARELHO, gerarCookieAparelho } from "@/lib/pedido-site";

/**
 * POST /api/pedidos-site/aparelho — marca este navegador como aparelho da equipe.
 * Chamado pelo painel quando alguém da equipe está logado; o cookie mantém o alerta e a
 * impressão dos pedidos do site no modo totem (sem login) do mesmo aparelho.
 */
export async function POST() {
  const sessao = await getAdminSession(["ADMIN", "GERENTE", "BARISTA", "ATENDENTE", "SOMAR"]);
  if (sessao.erro) return sessao.erro;
  const session = await getServerSession(authOptions);
  const nome = session?.user?.name || session?.user?.email || "";
  const { valor, maxAge } = gerarCookieAparelho(sessao.empresaId, nome);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_APARELHO, valor, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge });
  return res;
}
