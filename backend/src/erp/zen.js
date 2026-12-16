// ============================================================
// erp/zen.js — Adaptador ZenERP da camada única do ERP (ver erp/index.js)
// ============================================================
// Mesmas chamadas de antes (mesmo token, mesmos filtros), só agrupadas por assunto.
// Mudar aqui é mudar a produção.
// ============================================================
import { getToken } from '../integrations/erpZen.js';

const ZEN_BASE_URL = 'https://api.zenerp.app.br';
const ZEN_TENANT = 'boxer';

// params → query string (q do Zen em RSQL, max, order...)
const qs = (params) => {
  const p = Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return p.length ? `?${p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}` : '';
};

async function get(caminho) {
  const token = await getToken();
  const r = await fetch(`${ZEN_BASE_URL}${caminho}`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, tenant: ZEN_TENANT },
    signal: AbortSignal.timeout(25000),
  });
  const texto = await r.text();
  let dados = null; try { dados = texto ? JSON.parse(texto) : null; } catch { /* não-JSON */ }
  if (!r.ok) throw new Error(`ZenERP GET ${caminho.split('?')[0]} → ${r.status}: ${dados?.message || texto.slice(0, 200)}`);
  return dados;
}

// Notas fiscais de entrada (recebimento de importação)
export const notasEntrada = {
  /** Lista notas de entrada (params: { q, order, max }). Devolve o JSON do Zen. */
  listar: (params) => get(`/fiscal/incomingInvoice${qs(params)}`),
  /** Uma nota de entrada pelo id do ERP. */
  porId: (id) => get(`/fiscal/incomingInvoice/${id}`),
  /** Itens fiscais de notas de entrada (params: { q: 'invoice.id==123', max }). */
  itens: (params) => get(`/fiscal/incomingInvoiceItem${qs(params)}`),
};
