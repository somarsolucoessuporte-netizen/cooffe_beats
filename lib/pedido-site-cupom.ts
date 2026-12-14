"use client";

/**
 * Cupom do PEDIDO DO SITE no D2 Mini, pelo mesmo print server local das comandas do totem
 * (http://localhost:9100). O app de impressão não foi alterado: o layout usa os campos que ele
 * já imprime (via = faixa em negrito no topo, nomeCliente aceita várias linhas).
 * Não usa lib/sunmi-print.ts para não mexer nas comandas atuais.
 */

const SERVIDOR = "http://localhost:9100";

export type PedidoSiteCupom = {
  senha: string;
  total: number;
  pagoOnline: boolean;
  observacao: string | null;
  criadoEm: string;
  previsaoChegada: string | null;
  cliente: { nome: string; whatsapp: string | null } | null;
  pagamento: { metodo: string; status: string } | null;
  itens: Array<{
    quantidade: number;
    observacao: string | null;
    produto: { nome: string };
    adicionais: Array<{ adicional: { nome: string } }>;
  }>;
};

// A impressora térmica imprime ASCII com segurança; acentos e travessões viram texto simples
function ascii(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[–—]/g, "-").replace(/[^\x20-\x7E\n]/g, "");
}

function hora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

function whatsapp(w: string | null | undefined): string {
  if (!w) return "-";
  const n = w.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return w;
}

export function moeda(v: number): string {
  return "R$ " + v.toFixed(2).replace(".", ",");
}

const METODO: Record<string, string> = {
  PIX: "Pix", CARTAO_CREDITO: "Cartao de credito", CARTAO_DEBITO: "Cartao de debito",
  CARTAO_PREPAGO: "Cartao pre-pago", DINHEIRO: "Dinheiro",
};

export function montarCupomSite(p: PedidoSiteCupom) {
  const faixa = p.pagoOnline ? "PAGO ONLINE" : `A COBRAR - ${moeda(p.total)}`;
  const linhasCliente = [
    p.cliente?.nome ?? "Cliente do site",
    // O totem (sem login) não recebe telefone: a linha só sai quando o aparelho é da equipe
    ...(p.cliente?.whatsapp ? [`WhatsApp: ${whatsapp(p.cliente.whatsapp)}`] : []),
    `Pedido feito: ${hora(p.criadoEm)}`,
    ...(p.previsaoChegada ? [`Chegada prevista: ${hora(p.previsaoChegada)}`] : []),
    ...(p.observacao ? [`OBS DO PEDIDO: ${p.observacao}`] : []),
  ];
  return {
    // O print server imprime "*** VIA <via> ***" em negrito no topo: vira a faixa do site
    via:          ascii(`PEDIDO DO SITE ***\n*** ${faixa}`),
    origem:       "",
    numeroPedido: ascii(p.senha),
    nomeCliente:  ascii(linhasCliente.join("\n")),
    itens: p.itens.map((i) => {
      const adds = i.adicionais.map((a) => a.adicional.nome);
      return {
        nome:       ascii(adds.length ? `${i.produto.nome} + ${adds.join(", ")}` : i.produto.nome),
        quantidade: i.quantidade,
        ...(i.observacao ? { observacao: ascii(i.observacao) } : {}),
      };
    }),
    total: p.total,
    metodoPagamento: ascii(
      p.pagoOnline
        ? `PAGO ONLINE${p.pagamento?.metodo ? ` (${METODO[p.pagamento.metodo] ?? p.pagamento.metodo})` : ""}`
        : `A COBRAR NO BALCAO - ${moeda(p.total)}`,
    ),
  };
}

/** O aparelho tem o print server do D2 Mini? (PC e celular não têm: não tentam imprimir.) */
export async function impressoraLocal(): Promise<{ existe: boolean; pronta: boolean }> {
  try {
    const r = await fetch(`${SERVIDOR}/status`, { signal: AbortSignal.timeout(2500), cache: "no-store" });
    const d = (await r.json()) as { printer?: boolean };
    return { existe: true, pronta: d.printer === true };
  } catch {
    return { existe: false, pronta: false };
  }
}

async function enviarParaImpressora(cupom: Record<string, unknown>): Promise<{ ok: boolean; erro?: string }> {
  try {
    const r = await fetch(`${SERVIDOR}/print`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cupom),
      signal: AbortSignal.timeout(8000),
    });
    const d = (await r.json()) as { success?: boolean };
    if (d.success) return { ok: true };
    return { ok: false, erro: "A impressora recusou o cupom (sem papel, tampa aberta ou erro)" };
  } catch (e) {
    return { ok: false, erro: `Impressora do D2 Mini não respondeu (${e instanceof Error ? e.message : "erro"})` };
  }
}

export function imprimirCupomSite(p: PedidoSiteCupom): Promise<{ ok: boolean; erro?: string }> {
  return enviarParaImpressora(montarCupomSite(p));
}

// Quebra em linhas de 32 colunas (largura do papel do D2 Mini) sem cortar palavras
function quebrar(texto: string, largura = 32): string[] {
  const linhas: string[] = [];
  for (const paragrafo of texto.split("\n")) {
    let atual = "";
    for (const palavra of paragrafo.split(/\s+/).filter(Boolean)) {
      if (!atual) atual = palavra;
      else if ((atual + " " + palavra).length <= largura) atual += " " + palavra;
      else { linhas.push(atual); atual = palavra; }
    }
    linhas.push(atual);
  }
  return linhas;
}

/**
 * Aviso para a equipe pelo mesmo print server. O app imprime rótulos fixos
 * ("VIA", "Pedido:", "Cliente:", "TOTAL"): o texto vai no campo de várias linhas.
 */
export function imprimirAvisoEquipe(a: { titulo: string; texto: string }): Promise<{ ok: boolean; erro?: string }> {
  return enviarParaImpressora({
    via:          ascii("AVISO DA EQUIPE"),
    origem:       "",
    numeroPedido: ascii(a.titulo),
    nomeCliente:  ascii(["equipe do balcao", "", ...quebrar(a.texto)].join("\n")),
    itens:        [],
    total:        0,
  });
}
