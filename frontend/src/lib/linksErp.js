// ============================================================
// lib/linksErp.js — links para abrir pedido, ordem e nota no ERP (22/12/2026)
// ============================================================
// Produção: ZenERP (como sempre). Homologação: Sankhya — abre o Portal de Vendas com o filtro "Número único"
// (NUNOTA) já preenchido: pedido de venda, nota de saída e nota de entrada.
// Formato: /mge/system.jsp#app/<base64 do recurso>/<base64 de {"NUNOTA":n}>
// ============================================================
import { emHomologacao } from './ambiente';

const ZEN = 'https://boxer.zenerp.app.br';
const SANKHYA = 'https://boxersoldas.sankhyacloud.com.br/mge/system.jsp#app/';
const PORTAL_VENDAS = 'br.com.sankhya.mgecom.mov.selecaodedocumento';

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
  if (emHomologacao()) return `${SANKHYA}${btoa(PORTAL_VENDAS)}/${btoa(JSON.stringify({ NUNOTA: Number(id) }))}`;
  return (CAMINHO_ZEN[tipo] || CAMINHO_ZEN.pedido)(id);
}
