// ============================================================
// lib/linksErp.js — links para abrir pedido, ordem e nota no ERP (22/12/2026)
// ============================================================
// Produção: ZenERP (como sempre). Homologação: Sankhya — abre o Portal de Vendas (pedido e nota de saída) ou o
// Portal de Compras (nota de entrada) com o filtro "Número único" (NUNOTA) já preenchido.
// Formato: /mge/system.jsp#app/<base64 do recurso>/<base64 de {"NUNOTA":n}>
// ============================================================
import { emHomologacao } from './ambiente';

const ZEN = 'https://boxer.zenerp.app.br';
const SANKHYA = 'https://boxersoldas.sankhyacloud.com.br/mge/system.jsp#app/';
const PORTAL_VENDAS = 'br.com.sankhya.mgecom.mov.selecaodedocumento';
const PORTAL_COMPRAS = 'br.com.sankhya.mgecom.mov.PortalCompras';
// O WMS guarda nota de entrada do Sankhya como 9.000.000.000 + NUNOTA (para não misturar com ids do Zen)
const nunotaDe = (id) => { const n = Number(id); return n > 9000000000 ? n - 9000000000 : n; };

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
  if (emHomologacao()) {
    const portal = tipo === 'notaEntrada' ? PORTAL_COMPRAS : PORTAL_VENDAS;
    return `${SANKHYA}${btoa(portal)}/${btoa(JSON.stringify({ NUNOTA: nunotaDe(id) }))}`;
  }
  return (CAMINHO_ZEN[tipo] || CAMINHO_ZEN.pedido)(id);
}
