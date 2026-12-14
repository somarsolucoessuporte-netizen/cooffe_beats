-- Avisos para a equipe: impressos uma vez no D2 Mini e mostrados em popup nas telas da equipe.
-- Só acrescenta (tabela nova + aviso agendado). Nenhum dado existente é alterado.

CREATE TABLE IF NOT EXISTS "avisos_equipe" (
  "id"                   TEXT         NOT NULL,
  "empresaId"            TEXT         NOT NULL,
  "titulo"               TEXT         NOT NULL,
  "texto"                TEXT         NOT NULL,
  "exibirEm"             TIMESTAMP(3) NOT NULL,
  "expiraEm"             TIMESTAMP(3) NOT NULL,
  "imprimir"             BOOLEAN      NOT NULL DEFAULT true,
  "impressoEm"           TIMESTAMP(3),
  "impressaoReservadaEm" TIMESTAMP(3),
  "impressaoErro"        TEXT,
  "impressaoErroEm"      TIMESTAMP(3),
  "okEm"                 TIMESTAMP(3),
  "okPor"                TEXT,
  "criadoEm"             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "avisos_equipe_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "avisos_equipe_empresaId_exibirEm_idx" ON "avisos_equipe" ("empresaId", "exibirEm");

-- Aviso de lançamento da impressão automática: 14/12/2026 16:00 (Brasília) = 19:00 UTC.
-- Vale por 24 h: se o D2 Mini estiver fora às 16:00, imprime quando abrir o sistema.
INSERT INTO "avisos_equipe" ("id", "empresaId", "titulo", "texto", "exibirEm", "expiraEm")
VALUES (
  'aviso-lancamento-pedidos-site-20261214',
  'cmq90dfai0000n903n5x5zt91',
  'AVISO — COFFEE & BEATS',
  'A partir de hoje, os pedidos feitos pelo site serão impressos automaticamente aqui no balcão e avisados com um alerta na tela do totem.
Para ver os detalhes, toque em "Ver pedido" no alerta ou acesse ADM → Pedidos.
(Impressão de teste)',
  TIMESTAMP '2026-12-14 19:00:00',
  TIMESTAMP '2026-12-15 19:00:00'
)
ON CONFLICT ("id") DO NOTHING;
