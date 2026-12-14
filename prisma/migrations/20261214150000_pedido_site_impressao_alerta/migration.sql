-- Pedidos do site: impressão automática no balcão e alerta para a equipe.
-- Só acrescenta colunas (idempotente). Nenhum dado existente é alterado.

ALTER TABLE "Pedido" ADD COLUMN IF NOT EXISTS "impressoEm"           TIMESTAMP(3);
ALTER TABLE "Pedido" ADD COLUMN IF NOT EXISTS "impressaoReservadaEm" TIMESTAMP(3);
ALTER TABLE "Pedido" ADD COLUMN IF NOT EXISTS "impressaoErro"        TEXT;
ALTER TABLE "Pedido" ADD COLUMN IF NOT EXISTS "impressaoErroEm"      TIMESTAMP(3);
ALTER TABLE "Pedido" ADD COLUMN IF NOT EXISTS "reimpressaoEm"        TIMESTAMP(3);
ALTER TABLE "Pedido" ADD COLUMN IF NOT EXISTS "alertaVistoEm"        TIMESTAMP(3);
ALTER TABLE "Pedido" ADD COLUMN IF NOT EXISTS "alertaVistoPor"       TEXT;

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "pedidoSiteImprimir" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "pedidoSiteAlerta"   BOOLEAN NOT NULL DEFAULT true;
