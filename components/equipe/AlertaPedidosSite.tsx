"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/supabase-web";
import { imprimirAvisoEquipe, imprimirCupomSite, impressoraLocal, moeda, type PedidoSiteCupom } from "@/lib/pedido-site-cupom";

/**
 * Pedidos do site nas telas da equipe (painel e totem do balcão):
 * - imprime sozinho no D2 Mini (só o aparelho que tem o print server local tenta imprimir;
 *   a reserva no banco garante uma impressão só, mesmo com várias telas abertas);
 * - mostra o aviso "Novo pedido do site" por cima da tela, com som a cada 30 s até "Visto";
 * - avisa falha de impressão e pedido "NÃO IMPRESSO" (2 min sem impressão).
 * Só funciona em aparelho da equipe (sessão do painel ou cookie de aparelho): no celular do
 * cliente a API responde 401 e nada aparece.
 */

type PedidoPendente = PedidoSiteCupom & {
  id: string;
  status: string;
  impressoEm: string | null;
  impressaoReservadaEm: string | null;
  impressaoErro: string | null;
  impressaoErroEm: string | null;
  alertaVistoEm: string | null;
};

type AvisoEquipe = {
  id: string; titulo: string; texto: string; exibirEm: string;
  imprimir: boolean; impressoEm: string | null; impressaoErro: string | null; okEm: string | null;
};

type Estado = { empresaId: string; imprimir: boolean; alerta: boolean; pedidos: PedidoPendente[]; avisos: AvisoEquipe[] };

const CHAVE_AVISO_OK = "cb-aviso-equipe-ok:";

const ATRASO_NAO_IMPRESSO_MS = 2 * 60 * 1000;
const SOM_INTERVALO_MS = 30_000;
const CONSULTA_MS = 15_000;
const ESPERA_APOS_FALHA_MS = 60_000;
const CACHE_SEM_IMPRESSORA_MS = 60_000;

type Contexto = {
  /** Pedido do site sem impressão há mais de 2 minutos (impressão automática ligada). */
  naoImpresso: (pedidoId: string) => boolean;
  erroImpressao: (pedidoId: string) => string | null;
  atualizar: () => void;
};

const PedidosSiteContext = createContext<Contexto>({
  naoImpresso: () => false,
  erroImpressao: () => null,
  atualizar: () => {},
});

export function usePedidosSite() {
  return useContext(PedidosSiteContext);
}

async function postJson(url: string, corpo?: unknown) {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    return (await r.json()) as { ok: boolean; data?: Record<string, unknown>; error?: string };
  } catch {
    return { ok: false, error: "Sem conexão" };
  }
}

// ── Som ─────────────────────────────────────────────────────────────────────
let audioCtx: AudioContext | null = null;

function contextoAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  return audioCtx;
}

/** Toca o aviso. false = navegador bloqueou o som até alguém tocar na tela. */
function tocarAviso(): boolean {
  const ctx = contextoAudio();
  if (!ctx) return false;
  if (ctx.state !== "running") {
    // Sem toque na tela o navegador mantém o áudio suspenso: avisa e tenta liberar
    void ctx.resume().catch(() => {});
    return false;
  }
  const notas = [880, 660, 880, 660];
  notas.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = freq;
    const t = ctx.currentTime + i * 0.28;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  });
  return true;
}

// ── Componente ──────────────────────────────────────────────────────────────
export default function AlertaPedidosSite({
  modo,
  children,
}: {
  modo: "painel" | "totem";
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [autorizado, setAutorizado] = useState<boolean | null>(null);
  const [somBloqueado, setSomBloqueado] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const [avisosFechados, setAvisosFechados] = useState<Set<string>>(() => new Set());

  const aparelhoRegistrado = useRef(false);
  const processando = useRef(false);
  const ultimaFalha = useRef(new Map<string, number>());
  const impressora = useRef<{ existe: boolean; pronta: boolean; em: number } | null>(null);
  const alertasTocados = useRef(new Set<string>());
  const clienteRealtime = useRef<SupabaseClient | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/pedidos-site", { cache: "no-store" });
      if (r.status === 401 || r.status === 403) { setAutorizado(false); return; }
      const d = (await r.json()) as { ok: boolean; data?: Estado };
      if (!d.ok || !d.data) return;
      setAutorizado(true);
      setEstado(d.data);
    } catch { /* sem conexão: tenta de novo na próxima consulta */ }
  }, []);

  const atualizarEmBreve = useCallback(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { void carregar(); }, 600);
  }, [carregar]);

  // Painel com alguém logado: marca o aparelho como da equipe (vale também no modo totem)
  useEffect(() => {
    if (modo !== "painel" || aparelhoRegistrado.current) return;
    let cancelado = false;
    void (async () => {
      const r = await postJson("/api/pedidos-site/aparelho");
      if (cancelado) return;
      if (r.ok) aparelhoRegistrado.current = true;
      void carregar();
    })();
    return () => { cancelado = true; };
  }, [modo, pathname, carregar]);

  // Totem: uma consulta ao abrir (celular de cliente recebe 401 e para aqui)
  useEffect(() => {
    if (modo === "totem") void carregar();
  }, [modo, carregar]);

  // Consulta periódica (garantia caso o tempo real falhe)
  useEffect(() => {
    if (!autorizado) return;
    const id = setInterval(() => { void carregar(); setAgora(Date.now()); }, CONSULTA_MS);
    return () => clearInterval(id);
  }, [autorizado, carregar]);

  // Tempo real: cliente Supabase próprio, para não disputar o canal com o KDS e a tela de Pedidos
  useEffect(() => {
    const empresaId = estado?.empresaId;
    if (!autorizado || !empresaId) return;
    clienteRealtime.current ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, storageKey: "cb-alerta-pedidos-site" },
    });
    const sb = clienteRealtime.current;
    const canal = sb
      .channel(`empresa-${empresaId}`)
      .on("broadcast", { event: "pedido:novo" }, ({ payload }) => {
        if ((payload as { origem?: string })?.origem === "APP") atualizarEmBreve();
      })
      .on("broadcast", { event: "pedido-site:atualizado" }, () => atualizarEmBreve())
      .on("broadcast", { event: "pedido:atualizado" }, () => atualizarEmBreve())
      .subscribe();
    return () => { void sb.removeChannel(canal); };
  }, [autorizado, estado?.empresaId, atualizarEmBreve]);

  // Libera o som no primeiro toque na tela (regra dos navegadores)
  useEffect(() => {
    const liberar = () => {
      const ctx = contextoAudio();
      if (ctx && ctx.state !== "running") void ctx.resume().then(() => setSomBloqueado(false)).catch(() => {});
      else setSomBloqueado(false);
    };
    window.addEventListener("pointerdown", liberar);
    window.addEventListener("keydown", liberar);
    return () => {
      window.removeEventListener("pointerdown", liberar);
      window.removeEventListener("keydown", liberar);
    };
  }, []);

  // ── Impressão automática (só no aparelho com o print server do D2 Mini) ──
  const verificarImpressora = useCallback(async () => {
    const atual = impressora.current;
    if (atual && !atual.existe && Date.now() - atual.em < CACHE_SEM_IMPRESSORA_MS) return atual;
    const r = await impressoraLocal();
    impressora.current = { ...r, em: Date.now() };
    return impressora.current;
  }, []);

  const processarFila = useCallback(async (pedidos: PedidoPendente[]) => {
    if (processando.current) return;
    const fila = pedidos.filter(
      (p) => !p.impressoEm && Date.now() - (ultimaFalha.current.get(p.id) ?? 0) > ESPERA_APOS_FALHA_MS,
    );
    if (fila.length === 0) return;
    processando.current = true;
    let mudou = false;
    try {
      const imp = await verificarImpressora();
      if (!imp.existe) return; // PC, celular da equipe: quem imprime é o D2 Mini
      for (const p of fila) {
        const reserva = await postJson(`/api/pedidos-site/${p.id}/impressao`, { acao: "reservar" });
        if (!reserva.ok || reserva.data?.reservado !== true) continue;
        mudou = true;
        const res = imp.pronta
          ? await imprimirCupomSite(p)
          : { ok: false, erro: "Impressora interna do D2 Mini desconectada" };
        if (res.ok) {
          ultimaFalha.current.delete(p.id);
          await postJson(`/api/pedidos-site/${p.id}/impressao`, { acao: "concluir" });
        } else {
          ultimaFalha.current.set(p.id, Date.now());
          impressora.current = null; // verifica de novo na próxima tentativa
          await postJson(`/api/pedidos-site/${p.id}/impressao`, { acao: "falhar", erro: res.erro });
        }
      }
    } finally {
      processando.current = false;
      if (mudou) void carregar();
    }
  }, [verificarImpressora, carregar]);

  useEffect(() => {
    if (estado?.imprimir) void processarFila(estado.pedidos);
  }, [estado, processarFila]);

  // Avisos para a equipe: impressão única no D2 Mini (mesma reserva atômica dos pedidos do site)
  const imprimindoAviso = useRef(false);
  useEffect(() => {
    const fila = (estado?.avisos ?? []).filter(
      (a) => a.imprimir && !a.impressoEm && Date.now() - (ultimaFalha.current.get(a.id) ?? 0) > ESPERA_APOS_FALHA_MS,
    );
    if (fila.length === 0 || imprimindoAviso.current) return;
    imprimindoAviso.current = true;
    void (async () => {
      let mudou = false;
      try {
        const imp = await verificarImpressora();
        if (!imp.existe) return;
        for (const a of fila) {
          const reserva = await postJson(`/api/avisos-equipe/${a.id}/impressao`, { acao: "reservar" });
          if (!reserva.ok || reserva.data?.reservado !== true) continue;
          mudou = true;
          const res = imp.pronta ? await imprimirAvisoEquipe(a) : { ok: false, erro: "Impressora interna do D2 Mini desconectada" };
          if (res.ok) await postJson(`/api/avisos-equipe/${a.id}/impressao`, { acao: "concluir" });
          else {
            ultimaFalha.current.set(a.id, Date.now());
            impressora.current = null;
            await postJson(`/api/avisos-equipe/${a.id}/impressao`, { acao: "falhar", erro: res.erro });
          }
        }
      } finally {
        imprimindoAviso.current = false;
        if (mudou) void carregar();
      }
    })();
  }, [estado, verificarImpressora, carregar]);

  // Popup do aviso: cada aparelho fecha o seu com "OK" (guardado no navegador)
  const avisosAbertos = useMemo(() => {
    if (typeof window === "undefined") return [];
    return (estado?.avisos ?? []).filter((a) => {
      if (avisosFechados.has(a.id)) return false;
      try { return !window.localStorage.getItem(CHAVE_AVISO_OK + a.id); } catch { return true; }
    });
  }, [estado, avisosFechados]);

  const fecharAviso = useCallback((id: string) => {
    try { window.localStorage.setItem(CHAVE_AVISO_OK + id, new Date().toISOString()); } catch { /* modo privado */ }
    setAvisosFechados((prev) => new Set(prev).add(id));
    void postJson(`/api/avisos-equipe/${id}/ok`);
  }, []);

  // ── Alerta ──
  const novos = useMemo(
    () => (estado?.alerta ? estado.pedidos.filter((p) => !p.alertaVistoEm && ["RECEBIDO", "EM_PREPARO", "PRONTO"].includes(p.status)) : []),
    [estado],
  );
  const falhas = useMemo(
    () => (estado?.imprimir ? estado.pedidos.filter((p) => !p.impressoEm && p.impressaoErro) : []),
    [estado],
  );
  const alertaAtivo = novos.length > 0 || falhas.length > 0;

  // Toca na chegada de cada pedido novo (ou nova falha) e repete a cada 30 s enquanto houver alerta.
  // A chave é texto: a consulta a cada 15 s recria as listas, mas não reinicia o intervalo do som.
  const chaveAlerta = [...novos.map((p) => `n:${p.id}`), ...falhas.map((p) => `f:${p.id}:${p.impressaoErroEm}`)].join("|");
  useEffect(() => {
    if (!chaveAlerta) return;
    const chaves = chaveAlerta.split("|");
    if (chaves.some((c) => !alertasTocados.current.has(c))) {
      chaves.forEach((c) => alertasTocados.current.add(c));
      setSomBloqueado(!tocarAviso());
    }
    const id = setInterval(() => setSomBloqueado(!tocarAviso()), SOM_INTERVALO_MS);
    return () => clearInterval(id);
  }, [chaveAlerta]);

  const marcarVisto = useCallback(async (id: string) => {
    setEnviando(id);
    await postJson(`/api/pedidos-site/${id}/visto`);
    setEnviando(null);
    void carregar();
  }, [carregar]);

  // "Ver pedido": confirma o alerta e abre o pedido na tela de Pedidos.
  // No totem abre em outra aba, para não perder a compra que está em andamento na tela.
  const verPedido = useCallback(async (id: string) => {
    const url = `/pedidos?pedido=${encodeURIComponent(id)}`;
    if (modo === "totem") window.open(url, "_blank", "noopener");
    else {
      router.push(url);
      // Se a tela de Pedidos já estiver aberta, ela só destaca o pedido
      window.dispatchEvent(new CustomEvent("cb:ver-pedido", { detail: id }));
    }
    await marcarVisto(id);
  }, [modo, router, marcarVisto]);

  const tentarDeNovo = useCallback((id: string) => {
    ultimaFalha.current.delete(id);
    impressora.current = null;
    if (estado) void processarFila(estado.pedidos);
  }, [estado, processarFila]);

  const dispensarFalha = useCallback(async (id: string) => {
    setEnviando(id);
    await postJson(`/api/pedidos-site/${id}/impressao`, { acao: "dispensar" });
    setEnviando(null);
    void carregar();
  }, [carregar]);

  const contexto = useMemo<Contexto>(() => {
    const porId = new Map((estado?.pedidos ?? []).map((p) => [p.id, p]));
    return {
      naoImpresso: (id) => {
        const p = porId.get(id);
        return !!(estado?.imprimir && p && !p.impressoEm && agora - new Date(p.criadoEm).getTime() > ATRASO_NAO_IMPRESSO_MS);
      },
      erroImpressao: (id) => {
        const p = porId.get(id);
        return p && !p.impressoEm ? p.impressaoErro : null;
      },
      atualizar: () => { void carregar(); },
    };
  }, [estado, agora, carregar]);

  function situacaoImpressao(p: PedidoPendente): { texto: string; cor: string } | null {
    if (!estado?.imprimir) return null;
    if (p.impressoEm) return { texto: "🖨 Impresso", cor: "text-green-700" };
    if (p.impressaoErro) return { texto: `⚠ Falha na impressão: ${p.impressaoErro}`, cor: "text-red-700 font-bold" };
    if (agora - new Date(p.criadoEm).getTime() > ATRASO_NAO_IMPRESSO_MS)
      return { texto: "⚠ NÃO IMPRESSO — abra o sistema no D2 Mini", cor: "text-red-700 font-bold" };
    return { texto: "🖨 Imprimindo no D2 Mini…", cor: "text-zinc-500" };
  }

  return (
    <PedidosSiteContext.Provider value={contexto}>
      {children}
      {avisosAbertos.length > 0 && (
        <div className="fixed inset-0 z-[2147482999] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white text-zinc-900 shadow-2xl p-6 flex flex-col gap-4" role="dialog" aria-modal="true">
            <p className="text-lg font-extrabold">{avisosAbertos[0].titulo}</p>
            <p className="text-base whitespace-pre-line leading-relaxed">{avisosAbertos[0].texto}</p>
            <button
              onClick={() => fecharAviso(avisosAbertos[0].id)}
              className="self-end bg-zinc-900 text-white font-extrabold text-base px-8 py-3 rounded-xl active:scale-95"
            >
              OK
            </button>
          </div>
        </div>
      )}
      {alertaAtivo && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[2147483000] flex justify-center p-3">
          <div className="pointer-events-auto w-full max-w-xl flex flex-col gap-2" role="alert" aria-live="assertive">
            {novos.length > 0 && (
              <div className="rounded-2xl bg-red-600 text-white shadow-2xl ring-4 ring-red-300/60 overflow-hidden">
                <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
                  <p className="text-lg font-extrabold">
                    🔔 {novos.length === 1 ? "Novo pedido do site" : `${novos.length} novos pedidos do site`}
                  </p>
                </div>
                <div className="max-h-[60vh] overflow-y-auto flex flex-col gap-2 px-3 pb-3">
                  {novos.map((p) => {
                    const imp = situacaoImpressao(p);
                    const itens = p.itens.map((i) => `${i.quantidade}x ${i.produto.nome}`);
                    return (
                      <div key={p.id} className="rounded-xl bg-white text-zinc-900 p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-2xl font-extrabold leading-none text-red-700">{p.senha}</p>
                            <p className="text-sm font-semibold mt-1 truncate">{p.cliente?.nome ?? "Cliente do site"}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-lg font-extrabold">{moeda(p.total)}</p>
                            <span className={`inline-block text-xs font-extrabold px-2 py-0.5 rounded-full ${
                              p.pagoOnline ? "bg-green-600 text-white" : "bg-amber-400 text-zinc-900"
                            }`}>
                              {p.pagoOnline ? "PAGO ONLINE" : "A COBRAR"}
                            </span>
                          </div>
                        </div>
                        <p className="text-sm text-zinc-700 mt-2 line-clamp-2">
                          {itens.slice(0, 4).join(" · ")}{itens.length > 4 ? ` · +${itens.length - 4}` : ""}
                        </p>
                        {imp && <p className={`text-xs mt-1 ${imp.cor}`}>{imp.texto}</p>}
                        <div className="flex gap-2 mt-3">
                          <button
                            onClick={() => void verPedido(p.id)}
                            disabled={enviando === p.id}
                            className="flex-1 bg-zinc-900 text-white font-bold py-2.5 rounded-lg active:scale-95 disabled:opacity-60"
                          >
                            Ver pedido
                          </button>
                          <button
                            onClick={() => void marcarVisto(p.id)}
                            disabled={enviando === p.id}
                            className="flex-1 bg-red-600 text-white font-extrabold py-2.5 rounded-lg active:scale-95 disabled:opacity-60"
                          >
                            {enviando === p.id ? "…" : "Visto"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {falhas
              .filter((f) => !novos.some((n) => n.id === f.id))
              .slice(0, 3)
              .map((p) => (
                <div key={p.id} className="rounded-2xl bg-amber-500 text-zinc-900 shadow-2xl p-4">
                  <p className="font-extrabold">⚠ Pedido do site {p.senha} NÃO foi impresso</p>
                  <p className="text-sm mt-0.5">{p.impressaoErro} — verifique papel e impressora do D2 Mini.</p>
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => tentarDeNovo(p.id)}
                      className="bg-zinc-900 text-white text-sm font-bold px-4 py-2 rounded-lg active:scale-95"
                    >
                      Tentar de novo
                    </button>
                    <button
                      onClick={() => void dispensarFalha(p.id)}
                      disabled={enviando === p.id}
                      className="bg-white/70 text-zinc-900 text-sm font-bold px-4 py-2 rounded-lg active:scale-95 disabled:opacity-60"
                    >
                      Parar aviso (já atendido)
                    </button>
                  </div>
                </div>
              ))}
            {somBloqueado && (
              <button
                onClick={() => setSomBloqueado(!tocarAviso())}
                className="self-center rounded-full bg-zinc-900 text-white text-xs font-bold px-4 py-2 shadow-lg"
              >
                🔇 Toque aqui para ativar o som do aviso
              </button>
            )}
          </div>
        </div>
      )}
    </PedidosSiteContext.Provider>
  );
}
