# Aviso de teste no D2 Mini — 14/12/2026 às 16:00 (Brasília)

## Caminho de impressão verificado (só leitura)

- Todas as impressões do sistema no D2 Mini partem do **navegador do próprio aparelho**, com `POST http://localhost:9100/print`.
- Quem atende é o app Android de impressão (`capacitor-app/print-server`, `HttpPrintServer.kt`), que usa a impressora interna Sunmi.
- Esse caminho é usado pelas comandas do totem (`lib/sunmi-print.ts`) e pelos pedidos do site (`lib/pedido-site-cupom.ts`, `components/equipe/AlertaPedidosSite.tsx`).
- O servidor da Vercel não alcança o `localhost` do aparelho. Por isso, quem imprime é a tela do sistema aberta no D2 Mini.
- `lib/sunmi-printer.ts` (ponte JavaScript do app Capacitor) não é usado pelo D2 Mini atual, que abre o sistema no Firefox.

## O que foi feito

Não foi criado um mecanismo novo de impressão. O aviso reaproveita o mesmo print server e a mesma reserva atômica no banco da impressão automática dos pedidos do site.

- Tabela nova `avisos_equipe` (migração `prisma/migrations/20261214173000_avisos_equipe`, aplicada com `prisma db execute`; só acrescenta).
- O aviso `aviso-lancamento-pedidos-site-20261214` foi inserido com:
  - liberação em 14/12 às 16:00 (19:00 UTC);
  - validade de 24 h (até 15/12 às 16:00);
  - texto pedido pelo Renato.
- `GET /api/pedidos-site` passou a devolver também os avisos liberados. As telas da equipe (painel e totem do balcão) consultam essa rota a cada 15 s.
- **Impressão única:** o aparelho com impressora reserva o aviso (`POST /api/avisos-equipe/[id]/impressao`, UPDATE condicional), imprime e grava `impressoEm`. Outro aparelho, ou uma nova consulta, não imprime de novo. Se o D2 Mini estiver fora às 16:00, imprime quando abrir o sistema, dentro das 24 h. Em caso de falha, grava `impressaoErro` e tenta de novo a cada 60 s.
- **Popup com OK:** aparece em cada tela da equipe. Cada aparelho fecha o seu (guardado no navegador). O primeiro OK fica registrado em `okEm` e `okPor`.
- Nada de pedido, caixa, pagamento ou totais foi criado ou alterado.

## Limitação do cupom

O app de impressão (não alterado) imprime rótulos fixos. O aviso sai assim:
- `*** VIA AVISO DA EQUIPE ***`;
- `Pedido: AVISO - COFFEE & BEATS`;
- `Cliente: equipe do balcao` e, em seguida, o texto em linhas de 32 colunas, sem acentos;
- no fim, `TOTAL: R$0.00`. Esse total aparece só no papel; não mexe em caixa nem em relatórios.

## Conferência

- Consultar o resultado: `SELECT "impressoEm", "impressaoErro", "okEm", "okPor" FROM avisos_equipe WHERE id = 'aviso-lancamento-pedidos-site-20261214';`
- Resultado: _preenchido após as 16:00, logo abaixo_.
