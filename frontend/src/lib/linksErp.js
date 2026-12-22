// ============================================================
// lib/linksErp.js — links para abrir pedido, ordem e nota no ERP (22/12/2026)
// ============================================================
// Produção: ZenERP (como sempre). Homologação: Sankhya — pedido e nota de saída abrem no Portal de Vendas e nota
// de entrada no Portal de Compras, já filtrados pela nota (sem precisar clicar em "Aplicar"): o portal aceita
// {"MULTNOTAS":{"TIPMOV":..,"NOTAS":[NUNOTA]}} e já pesquisa. Formato: /mge/system.jsp#app/<base64 do recurso>/<base64 do filtro>
// ============================================================
import { emHomologacao } from './ambiente';

const ZEN = 'https://boxer.zenerp.app.br';
const SANKHYA = 'https://boxersoldas.sankhyacloud.com.br/mge/system.jsp#app/';
const PORTAL_VENDAS = 'br.com.sankhya.mgecom.mov.selecaodedocumento';
const PORTAL_COMPRAS = 'br.com.sankhya.mgecom.mov.PortalCompras';
// Tipo de movimento do Sankhya por tipo de link: P = pedido de venda, V = nota de venda, C = nota de compra
const TIPMOV = { pedido: 'P', ordem: 'P', nota: 'V', notaEntrada: 'C' };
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
    const filtro = { MULTNOTAS: { TIPMOV: TIPMOV[tipo] || 'P', NOTAS: [nunotaDe(id)] } };
    return `${SANKHYA}${btoa(portal)}/${btoa(JSON.stringify(filtro))}`;
  }
  return (CAMINHO_ZEN[tipo] || CAMINHO_ZEN.pedido)(id);
}
