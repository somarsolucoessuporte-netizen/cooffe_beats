import { prisma } from "@/lib/prisma";
import { formatarMoeda } from "@/lib/utils";

// Cardápio PÚBLICO (QR do balcão): só leitura, sem login, sem carrinho.
// Atualiza sozinho a partir do banco (cache curto).
export const revalidate = 60;

const EMPRESA_ID = process.env.NEXT_PUBLIC_EMPRESA_ID ?? "";

export default async function MenuPage() {
  const [categorias, config] = await Promise.all([
    prisma.categoria.findMany({
      where: { empresaId: EMPRESA_ID, ativo: true },
      orderBy: { ordem: "asc" },
      include: {
        produtos: {
          where: { disponivel: true },
          orderBy: [{ destaque: "desc" }, { ordem: "asc" }],
          include: { adicionais: { include: { adicional: true } } },
        },
      },
    }),
    prisma.configuracao.findUnique({
      where: { empresaId: EMPRESA_ID },
      select: { endereco: true, numero: true, bairro: true, cidade: true, estado: true },
    }),
  ]);

  const secoes = categorias.filter(function (c) {
    return c.produtos.length > 0 && c.nome.toLowerCase() !== "adicionais";
  });

  const endereco = config
    ? [
        [config.endereco, config.numero].filter(Boolean).join(", "),
        config.bairro,
        [config.cidade, config.estado].filter(Boolean).join(" - "),
      ].filter(Boolean).join(" · ")
    : "";

  return (
    <div className="min-h-dvh bg-[#F6F0E5] text-[#3B2415] overflow-x-hidden" style={{ fontSize: 16 }}>
      <header className="bg-[#3B2415] text-white flex items-center gap-3 px-4 py-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Coffee & Beats" width={44} height={44} className="w-11 h-11 object-contain brightness-0 invert" />
        <div>
          <h1 className="text-xl font-extrabold leading-tight">Coffee &amp; Beats</h1>
          <p className="text-sm text-[#E5A84E]">Nosso cardápio</p>
        </div>
      </header>

      <nav aria-label="Categorias" className="sticky top-0 z-10 bg-white border-b border-[#EDE0C4] shadow-sm">
        <ul className="flex gap-2 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
          {secoes.map(function (c) {
            return (
              <li key={c.id} className="shrink-0">
                <a
                  href={"#cat-" + c.id}
                  className="flex items-center gap-1 min-h-11 px-4 rounded-full bg-[#F6F0E5] font-bold text-base whitespace-nowrap active:bg-[#E5A84E]"
                >
                  <span aria-hidden>{c.emoji}</span> {c.nome}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <main className="px-3 pb-8">
        {secoes.map(function (c) {
          return (
            <section key={c.id} id={"cat-" + c.id} className="pt-5 scroll-mt-16">
              <h2 className="text-2xl font-extrabold mb-3">
                <span aria-hidden>{c.emoji}</span> {c.nome}
              </h2>
              <ul className="space-y-3">
                {c.produtos.map(function (p) {
                  const adics = p.adicionais.filter(function (pa) { return pa.adicional.ativo; });
                  return (
                    <li key={p.id} className="flex gap-3 bg-white rounded-2xl p-3 shadow-sm">
                      {p.fotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.fotoUrl}
                          alt={p.nome}
                          loading="lazy"
                          decoding="async"
                          width={96}
                          height={96}
                          className="w-24 h-24 rounded-xl object-cover shrink-0 bg-[#F6F0E5]"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <h3 className="text-lg font-extrabold leading-tight">{p.nome}</h3>
                        {p.descricao ? (
                          <p className="text-base text-[#3B2415]/80 mt-1 line-clamp-3">{p.descricao}</p>
                        ) : null}
                        {adics.length > 0 ? (
                          <p className="text-sm text-[#3B2415]/70 mt-1">
                            Adicionais:{" "}
                            {adics.map(function (pa) {
                              const v = Number(pa.adicional.preco);
                              return pa.adicional.nome + (v > 0 ? " (+" + formatarMoeda(v) + ")" : "");
                            }).join(", ")}
                          </p>
                        ) : null}
                        <p className="text-2xl font-extrabold text-[#6B3A1F] mt-2">{formatarMoeda(Number(p.preco))}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {secoes.length === 0 ? <p className="py-10 text-center text-lg">Cardápio indisponível no momento.</p> : null}
      </main>

      <footer className="bg-[#3B2415] text-white px-4 py-6 text-center space-y-3">
        {endereco ? <p className="text-base">{endereco}</p> : null}
        <a
          href="/web/cardapio"
          className="inline-flex items-center justify-center min-h-12 px-6 rounded-full bg-[#E5A84E] text-[#3B2415] font-extrabold text-lg"
        >
          Fazer pedido online
        </a>
      </footer>
    </div>
  );
}
