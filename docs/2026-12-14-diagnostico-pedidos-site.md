# Diagnóstico — pedidos do site que "não chegaram" (12–13/12/2026)

Data do diagnóstico: 14/12/2026. Feito somente com leitura: nenhum código, banco, variável de ambiente ou deploy foi alterado.
Horários em Brasília (BRT).

> **Atenção à data:** 13/12/2026 foi **domingo**. O sábado foi **12/12**. Os pedidos do site estão todos no **sábado, 12/12, entre 16:43 e 16:54**.
> No domingo, 13/12, não houve nenhuma tentativa de compra pelo site (nenhum login, checkout ou pagamento).

## Resumo

Os pedidos do site **foram gravados no sistema, sem nenhum erro**. Eles não foram **vistos** pela equipe porque:

1. Pedido do site com "pagar no balcão" **nunca é impresso automaticamente**. Ele só aparece na tela do KDS ou de Pedidos.
2. Pedido do site pago online só é impresso pelo **KDS**, e só se a tela do KDS estiver aberta no momento em que o pedido chega (`app/(painel)/kds/page.tsx`, `imprimirAutomatico`).
3. No sábado, **nenhum aparelho da equipe estava com o KDS ou a tela de Pedidos aberta** entre 16:00 e 17:50. Nos logs da Vercel só aparecem o totem (Android 10/Firefox, criando pedidos do totem) e os celulares dos clientes.
4. O KDS não é usado durante o atendimento desde ~26/11. Desde 27/11, nenhum pedido foi iniciado em menos de 2 horas. Os pedidos são "limpos" em lote dias depois. Os do sábado foram marcados como ENTREGUE só no **domingo, 13/12, às 08:28–08:32**: o aparelho do totem/caixa fez 397 mudanças de status em 4 minutos.

Resultado: **4 pedidos do site** ficaram no sistema sem ninguém ver, e um deles **já estava pago**.

## 1. Como o pedido do site chega ao sistema

- O projeto `C:\SOMAR\CLIENTES\coffe beats\site_coffebeats` é **só a página de apresentação** (Next 14, sem banco, sem API, sem Supabase). Os botões levam para `https://coffeebeats.somar.ia.br/web/login`. O último commit é de 09/11.
- A compra acontece **dentro do sistema**, no portal `/web` (login com Google pelo Supabase Auth):
  - `/web/carrinho` → `POST /api/web/checkout` (pagar no balcão: cria o `Pedido` com `origem=APP`, `status=RECEBIDO` e envia o broadcast `pedido:novo`).
  - `/web/carrinho` → `POST /api/pagamentos/mp/checkout-pro` (pagamento online: cria a `checkout_sessoes`; o pedido nasce quando o webhook `/api/pagamentos/mercadopago/webhook` confirma).
- O banco é um só: Supabase `jasnnodtxmvudgwrqcpx`, acessado pelo Prisma no servidor. Não há chave nem URL de integração entre o site e o sistema que possa ter vencido.

## 2. Pedidos do site (origem APP) de 06/12 até hoje

| Senha | Criado | Total | Pagamento |
|---|---|---|---|
| CB-349 | 12/12 16:43 | R$ 31,00 | pagar no balcão |
| CB-350 | 12/12 16:45 | R$ 53,80 | pagar no balcão |
| CB-351 | 12/12 16:52 | R$ 21,50 | **PAGO** — Mercado Pago, crédito, aprovado 16:52 (sessão `cmxktu0jy000a7lchiun3wrer`) |
| CB-352 | 12/12 16:54 | R$ 46,00 | pagar no balcão |

Nomes, WhatsApp, e-mails e itens dos clientes ficam fora do repositório, no arquivo local `backups/2026-12-14-contatos-pedidos-site.md` (pasta ignorada pelo git).

- Os 4 estão com status ENTREGUE, mas iniciado, pronto e entregue foram todos marcados em **13/12, entre 08:29 e 08:30** (a limpeza em lote). Não há registro de que tenham sido preparados no sábado.
- Os clientes ficaram acompanhando a página do pedido: CB-350 às 17:04, CB-352 às 17:55 e a página de um dos pedidos foi aberta de novo no domingo às 06:31. Isso indica que estavam esperando.
- Não houve nenhum outro pedido do site de 06/12 até hoje. O último antes disso foi em outubro.

## 3. Checkout, Mercado Pago e webhooks

- `checkout_sessoes` de 06/12 até hoje: **1 sessão** (12/12 16:47, Mercado Pago, PAGO, R$ 21,50, com pedido → CB-351).
- `POST /api/pagamentos/mp/checkout-pro` foi chamado **1 vez** no período (201). Logo, só uma pessoa chegou à tela de pagamento online, e o pedido dela foi criado.
- **Pagos sem pedido: nenhum encontrado** pelo banco e pelos logs. Não foi possível confirmar pela API do Mercado Pago: o `MP_ACCESS_TOKEN` do `.env` local é recusado pelo Mercado Pago (`401 Unauthorized use of live credentials`). O token de produção (na Vercel) funciona, já que os webhooks do sábado foram processados.
  - **Pendente — conferir no painel do Mercado Pago:** notificações de pagamento chegaram em 12/12 às **17:10, 17:46–17:47 e 23:50–23:51**, sem sessão de checkout correspondente. Provavelmente são atualizações de pagamentos do totem ou de pagamentos já existentes, mas é preciso confirmar no painel do Mercado Pago que não são pagamentos online sem pedido.
- Webhook `/api/pagamentos/mercadopago/webhook` no sábado: 2 × 200 (a notificação assinada "WebHook v1.0 payment", que criou o CB-351) e 21 × 401 `[MP Webhook] x-signature inválida`. Todos os 401 vêm do formato antigo "MercadoPago Feed v2.0" (IPN, `payment` e `merchant_order`), que é uma cópia da mesma notificação. **Não causou perda de pedido**, mas gera ruído e deve ser desligado no painel do Mercado Pago ou tratado.
- Rotas do `/web` no sábado: **nenhum erro 4xx ou 5xx** (`/api/web/checkout` 3 × 201, `/api/web/usuario/telefone` 3 × 200, `/api/web/me`, `/api/web/config` e `/api/web/auth/callback` sem falhas). Logs de função: só o aviso "Realtime send() is automatically falling back to REST API", que não é erro. O broadcast foi enviado.

## 4. Funil por dia (06/12 → 14/12)

Fontes: logs de requisição da Vercel, `auth.users`, `auth.flow_state`, `clientes`, `checkout_sessoes`, `Pedido` e `Pagamento`. `carrinhos_abandonados` não tem nenhum registro no período: essa tabela só é usada pelo totem.

| Dia | Login Google iniciado sem concluir | Entraram (login ok) | Abriram o carrinho | Chegaram ao pagamento online | Pagaram (MP) | Pedido criado | Desistiram/falharam |
|---|---|---|---|---|---|---|---|
| 06/12 sáb | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 07/12 dom | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 08/12 seg | 1 (22:46) | 1 | 0 | 0 | 0 | 0 | 1 |
| 09/12 ter | 0 | 1 | 1 | 0 | 0 | 0 | 1 |
| 10/12 qua | 0 | 1 | 0 | 0 | 0 | 0 | 1 |
| 11/12 qui | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **12/12 sáb** | **5** (16:11, 16:37 ×2, 16:38, 16:40) | **7** | **≥6** | **1** | **1** | **4** (3 balcão + 1 online) | **3** (sem pedido) |
| 13/12 dom | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 14/12 seg (até 14h) | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Os logins Google "iniciados sem concluir" são anônimos (o Supabase não guarda e-mail antes da conclusão). Parte deles é de pessoas que tentaram de novo e conseguiram em seguida (ex.: uma tentativa às 16:11 seguida de login concluído às 16:14).

## 5. Para o Renato entrar em contato

A lista com nome, WhatsApp e e-mail está no arquivo local `backups/2026-12-14-contatos-pedidos-site.md` (fora do git, por conter dados pessoais). Resumo:
- **Pagou e (provavelmente) não recebeu:** 1 cliente — CB-351, R$ 21,50, crédito pelo Mercado Pago, 12/12 às 16:52. Prioridade: devolver ou compensar.
- **Pediram para pagar no balcão e não foram atendidos:** 3 clientes — CB-349 (R$ 31,00), CB-350 (R$ 53,80) e CB-352 (R$ 46,00).
- **Entraram no portal e não chegaram a pedir:** 3 em 12/12 e 3 entre 08 e 10/12. Nenhuma dessas pessoas teve erro do servidor.

## 6. Mudanças desde 06/12

- **Sistema:** nenhum commit e nenhum deploy desde 05/12 (`e56e22d`, cardápio público `/menu`). O deploy em produção é o mesmo desde 05/12. Há mudanças locais não publicadas (`package.json` sem `browserslist` e a pasta `app/api/internal/diagnostico-prisma`), que não afetam a produção.
- **Site:** último commit em 09/11. Nenhuma mudança.
- **RLS:** ligado só nas tabelas da divisão de conta (`ContaDividida`, `ParcelaConta`, `TentativaParcela`, `EventoParcela`, `DivisaoControle`, `DivisaoOperacaoLegada`), pela migração `20261110000000_dividir_conta`. Está **desligado** em `Pedido`, `ItemPedido`, `Pagamento`, `checkout_sessoes`, `clientes`, `configuracoes`, `caixas` e `cupons`. Não existe nenhuma policy em `public`. O app acessa o banco pelo Prisma como `postgres`, que ignora RLS. **O RLS não é a causa.**
- Não há chaves ou URLs de integração vencidas no caminho do pedido do site. O token do Mercado Pago de produção funcionou no sábado.

## 7. Tela de pedidos / KDS

- `GET /api/pedidos?empresaId=` não filtra por data, caixa nem origem. O KDS mostra todos os pedidos RECEBIDO e EM_PREPARO. A tela `/pedidos` mostra todos, por coluna de status. **Nenhum filtro esconde pedidos do site.**
- O tempo real funcionou: o broadcast `pedido:novo` foi enviado nos 4 casos. Mas não havia nenhuma tela inscrita no canal para recebê-lo.
- Regra de impressão (`kds/page.tsx`): imprime automaticamente só `pagamentoAntecipado && origem APP/WHATSAPP`, e só no navegador que estiver com o KDS aberto. Pedido do site com pagar no balcão nunca imprime.
- Desde 27/11, nenhum pedido foi iniciado no KDS em menos de 2 horas. Mediana entre a criação do pedido e o ENTREGUE: 05/12 = 48 h; 07/12 = 131 h; 08/12 = 108 h; 12/12 = 14 h (limpeza em lote). Em 21/11 e 26/11, a mediana era de 104 min. Na prática, a operação não olha o KDS.

## Causa

Não é falha técnica de gravação, de pagamento, de RLS nem de deploy. O pedido do site **depende de alguém estar com o KDS ou a tela de Pedidos aberta** para ser visto ou impresso, e a loja não mantém essas telas abertas. O totem e a impressão do totem só cuidam dos pedidos feitos no próprio totem.

## Correção proposta (aguardando autorização)

1. **Imediato (operação, sem código):** deixar o KDS (`/kds`) aberto o tempo todo num aparelho do balcão, com som, durante o atendimento. Avisar o Renato e contatar os 4 clientes da seção 5.
2. **Código — aviso e impressão que não dependem do KDS:**
   - Imprimir automaticamente **todo** pedido `origem=APP` (também os de pagar no balcão, marcados no cupom como "A COBRAR"), a partir do aparelho que fica sempre ligado (o totem/caixa), e não só da aba do KDS.
   - Alerta sonoro e visual no totem/caixa quando chega pedido do site, até alguém confirmar o recebimento.
   - Opcional: mensagem automática no WhatsApp da loja para cada pedido do site.
   - **O que pode quebrar:** impressão em duplicidade se o KDS e o totem estiverem abertos ao mesmo tempo (precisa de uma marca de "já impresso" no banco, não só na memória da aba); cupom de pedido não pago indo para a cozinha (precisa deixar claro "A COBRAR"); o alerta no totem pode atrapalhar o cliente que está comprando no totem se aparecer na tela dele (deve aparecer só no modo caixa).
3. **Menores:**
   - Desligar no painel do Mercado Pago as notificações IPN ("Feed v2.0") ou aceitá-las validando pela API, para acabar com os 401.
   - Atualizar o `MP_ACCESS_TOKEN` do `.env` local (está recusado), para permitir a conciliação.
   - Rever o login com Google: 5 tentativas não concluídas no sábado.

---

## Correção aplicada (14/12/2026) — impressão automática e alerta dos pedidos do site

Autorizada pelo item 2. Publicada na `main` no commit `8785bc2`.

### O que mudou

- **Banco** (`prisma/migrations/20261214150000_pedido_site_impressao_alerta`, aplicada com `prisma db execute`; só acrescenta colunas):
  - `Pedido`: `impressoEm`, `impressaoReservadaEm`, `impressaoErro`, `impressaoErroEm`, `reimpressaoEm`, `alertaVistoEm`, `alertaVistoPor`.
  - `configuracoes`: `pedidoSiteImprimir` e `pedidoSiteAlerta` (ambas `true` por padrão).
- **API** (`app/api/pedidos-site/*`, só para a equipe):
  - `GET /api/pedidos-site`: pedidos do site (`origem=APP`) das últimas 12 h, ativos, ainda sem impressão ou sem "Visto".
  - `POST /api/pedidos-site/aparelho`: marca o navegador como aparelho da equipe (cookie assinado, 400 dias). É chamado sozinho quando alguém da equipe abre o painel.
  - `POST /api/pedidos-site/[id]/impressao`:
    - `reservar`: UPDATE condicional atômico, só um aparelho imprime;
    - `concluir`: grava `impressoEm`;
    - `falhar`: grava o erro e mantém o alerta;
    - `dispensar`: para o aviso de falha e registra quem.
  - `POST /api/pedidos-site/[id]/visto`: grava quem confirmou e quando (`alertaVistoEm` e `alertaVistoPor`).
  - `POST /api/pedidos-site/[id]/reimprimir`: limpa `impressoEm`, e o D2 Mini imprime nova via.
- **Telas** (`components/equipe/AlertaPedidosSite.tsx`, montado nos layouts do painel e do totem):
  - Imprime sozinho no D2 Mini pelo print server local (`localhost:9100`, o mesmo das comandas). Só o aparelho que tem o print server tenta imprimir; PC e celular não.
  - Cupom: faixa "PEDIDO DO SITE" e "A COBRAR - R$ X,XX" ou "PAGO ONLINE" em negrito no topo; senha; nome; WhatsApp; horário do pedido; chegada prevista; observação do pedido; itens com adicionais e observações; total; forma de pagamento.
  - **Popup "Novo pedido do site"** por cima de qualquer tela da equipe, sem fechar nem apagar o que está aberto. Mostra senha, nome do cliente, valor, situação ("PAGO ONLINE" ou "A COBRAR"), resumo dos itens e a situação da impressão.
    - Toca um som ao abrir e repete a cada 30 s até alguém tocar em **Ver pedido** ou **Visto**. Os dois botões registram quem confirmou e quando (`alertaVistoPor` e `alertaVistoEm`).
    - Vários pedidos ficam empilhados num popup só ("3 novos pedidos do site"), com a lista.
    - **Ver pedido** abre a tela de Pedidos com o cartão destacado (`/pedidos?pedido=ID`). No totem, abre em **outra aba**, para o atendente voltar exatamente onde estava; ali a tela de Pedidos pede login se o aparelho não estiver logado.
    - O popup não aparece no celular do cliente, no visor `/fila` nem no cardápio `/menu`: só é montado no painel e no totem, e só aparece em aparelho da equipe.
  - Falha de impressão (sem resposta da impressora ou impressora desconectada): aviso laranja com som, nova tentativa automática a cada 60 s, e os botões "Tentar de novo" e "Parar aviso (já atendido)".
  - KDS e Pedidos: o cartão fica destacado com **⚠ NÃO IMPRESSO** quando passam 2 minutos sem impressão. A tela de Pedidos ganhou **🖨️ Reimprimir** nos pedidos do site.
  - O KDS deixou de imprimir sozinho os pedidos online pagos: isso agora é feito pelo componente acima, com controle no banco. O botão 🖨️ manual do KDS e as comandas do totem não mudaram.
- **Configurações** (Admin → Configurações → Operação → "Pedidos do Site"): duas caixas de marcação.

### Como desligar

- Pelo painel: **Admin → Configurações → aba Operação → Pedidos do Site**. Desmarque "Imprimir automaticamente no D2 Mini" e/ou "Alerta sonoro nas telas da equipe" e salve. Vale em até 15 s em todos os aparelhos, sem deploy.
- Pelo banco (emergência): `UPDATE configuracoes SET "pedidoSiteImprimir" = false, "pedidoSiteAlerta" = false;`

### Requisito no aparelho

- O D2 Mini precisa abrir o **painel** (login da equipe) **uma vez** depois deste deploy, para receber o cookie de aparelho da equipe. Depois disso, o alerta e a impressão funcionam também no modo totem, mesmo após sair da conta.
- O som só toca depois do primeiro toque na tela desde que a página abriu (regra dos navegadores). Até lá, o aviso mostra "🔇 Toque aqui para ativar o som".

### O que pode quebrar / limitações

- **Papel acabando sem aviso:** o app de impressão atual responde "sucesso" ao receber o cupom. Ele só acusa falha quando a impressora interna está desconectada ou quando o app não responde. Falta de papel pode não ser detectada sem mudar o APK.
- **Layout do cupom:** como o APK não foi alterado, a faixa sai como `*** VIA PEDIDO DO SITE ***` / `*** A COBRAR - R$ X,XX ***`, sem acentos. Os preços por item não são impressos; o total sim.
- **Aparelho sem o cookie:** se o navegador do D2 Mini for limpo, ou se trocarem o navegador, o alerta no modo totem some até alguém abrir o painel de novo. As telas do painel continuam funcionando com o login.
- **Celular pessoal da equipe:** quem abrir o painel no próprio celular passa a receber o alerta também no modo totem desse celular.
- **Carga:** cada tela da equipe consulta `/api/pedidos-site` a cada 15 s e também a cada evento de tempo real (com espera de 0,6 s). São poucas linhas, mas é tráfego novo no banco.
- **Pedidos antigos:** só entram pedidos do site das últimas 12 h e ainda em andamento. Pedidos já entregues não são impressos de novo, salvo por "Reimprimir".
- **Tempo real:** o componente usa uma conexão de tempo real própria, separada da do KDS e da tela de Pedidos. É uma conexão a mais por aparelho.
- **Sobreposição no totem:** o aviso aparece no topo da tela do D2 Mini, também durante a compra de um cliente no totem. Ele não fecha nada, mas cobre a parte de cima da tela até alguém tocar em "Visto".

### Teste a fazer

Com o D2 Mini ligado, depois de abrir o painel nele uma vez, faça um pedido pelo site (`/web`, "pagar no balcão"). Em até alguns segundos:
1. o D2 Mini imprime o cupom "PEDIDO DO SITE / A COBRAR";
2. o alerta vermelho aparece com som;
3. tocar em "Visto" faz o alerta sumir em todas as telas.

Repita com um pagamento online para conferir a faixa "PAGO ONLINE".

---

## Ajuste (14/12/2026) — D2 Mini sem login: zero configuração

Commit: _ver abaixo_.

### Verificação (só leitura)

- O totem funciona sem login. As rotas do totem (`/api/pedidos`, `/api/caixa/status`, pagamentos) são públicas, e a empresa vem de `NEXT_PUBLIC_EMPRESA_ID`.
- O tempo real usa a chave pública do Supabase no canal `empresa-{id}`. As comandas saem pelo navegador do D2 Mini em `http://localhost:9100/print`.
- Não existe chave nem identificação de dispositivo. O cookie `cb_dispositivo` só escolhe o layout (totem ou celular).
- A tela inicial do totem (`/`), onde o D2 Mini fica parado, estava fora do layout do totem e não recebia o alerta.

### O que mudou

- `lib/pedido-site.ts` (`autorizarEquipe`): sem sessão e sem cookie de aparelho, o acesso passa a ser o da **tela do totem**, com o mesmo acesso público que o totem já usa. A versão anterior respondia 401 nesse caso.
- **Totem: dados limitados.** `GET /api/pedidos-site` devolve só senha, **primeiro nome**, itens (com adicionais e observação do item), valor e situação (PAGO ONLINE ou A COBRAR), além dos horários e do estado da impressão. Nunca devolve telefone, e-mail, observação geral do pedido nem forma de pagamento. A sessão do painel continua recebendo tudo.
- **Totem: ações limitadas.** Só pode marcar "Visto" e "impresso" (reservar, concluir, falhar, dispensar), e "OK" e "impresso" dos avisos. "Reimprimir" continua exigindo login. Nenhuma outra tela ou rota do ADM foi aberta.
- **Cupom:** a linha de WhatsApp só sai quando quem imprime tem login; no totem, não sai.
- **Tela inicial do totem (`/`)** e todas as telas do totem montam o alerta. Em celular (layout mobile do totem), nada é montado.
- **Som:** é liberado no primeiro toque normal na tela. O botão "toque aqui para ativar o som" foi removido.
- A proteção contra impressão em dobro (reserva atômica no banco) foi mantida.
- "Ver pedido" no totem abre `/pedidos` em outra aba, que pede o login do ADM.

### Como desligar

As mesmas caixas de antes: **Admin → Configurações → Operação → Pedidos do Site**. Elas valem também para o totem, em até 15 s.

### O que pode quebrar

- **Rota pública:** quem souber o endereço `/api/pedidos-site` vê os pedidos do site em andamento das últimas 12 h (senha, primeiro nome, itens, valor e situação). Também pode marcar um pedido como visto ou impresso, o que suprimiria o alerta ou a impressão daquele pedido. Pedidos e pagamentos não são alterados. É o mesmo nível de proteção do resto do totem.
- **Cupom do totem:** sai sem WhatsApp e sem a observação geral do pedido.
- **Tela inicial (`/`):** passa a consultar o servidor a cada 15 s.
- **D2 Mini identificado como celular:** se isso acontecer, ou com `?dispositivo=celular`, o alerta não aparece. Para corrigir, abrir `?dispositivo=totem` uma vez.
- **Som depois de reiniciar:** se o totem reiniciar e ninguém tocar na tela, o popup aparece sem som até o primeiro toque.
