// ============================================================
// lib/linksErp.js — links para abrir pedido, ordem e nota no ERP (22/12/2026)
// ============================================================
// Produção: ZenERP (como sempre). Homologação: Sankhya — tudo é uma nota da Central de Vendas aberta pelo
// Nro. Único (NUNOTA): pedido de venda, ordem de separação (no Sankhya é o próprio pedido), nota de saída e
// nota de entrada. Formato: /mge/system.jsp#app/<base64 do recurso>/<base64 de {"NUNOTA":n}>
// ============================================================
import { emHomologacao } from './ambiente';

const ZEN = 'https://boxer.zenerp.app.br';
const SANKHYA = 'https://boxersoldas.sankhyacloud.com.br/mge/system.jsp#app/';
const CENTRAL_NOTAS = 'br.com.sankhya.com.mov.CentralNotas';

const CAMINHO_ZEN = {
  pedido: (id) => `${ZEN}/sale/sale?q=id==${id}`,
  ordem: (id) => `${ZEN}/material/pickingOrder?q=id==${id}`,
  nota: (id) => `${ZEN}/fiscal/outgoingInvoice.html?q=id==${id}`,
  notaEntrada: (id) => `${ZEN}/fiscal/incomingInvoice.html?q=id==${id}`,
};

export const nomeErp = () => (emHomologacao() ? 'Sankhya' : 'Zen');

/** tipo: 'pedido' | 'ordem' | 'nota' | 'notaEntrada' */
export function linkErp(tipo, id) {
  if (id == null || id === '') return null;
  if (emHomologacao()) return `${SANKHYA}${btoa(CENTRAL_NOTAS)}/${btoa(JSON.stringify({ NUNOTA: Number(id) }))}`;
  return (CAMINHO_ZEN[tipo] || CAMINHO_ZEN.pedido)(id);
}
