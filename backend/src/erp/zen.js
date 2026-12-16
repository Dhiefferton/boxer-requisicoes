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

// Cliente completo (mesma regra do zen() de integrations/zenPedidoVenda.js e zenLojinha.js):
// GET de registro por id que volta 200 sem corpo = "não existe mais" (404).
async function chamar(metodo, caminho, corpo) {
  const token = await getToken();
  const resp = await fetch(`${ZEN_BASE_URL}${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, tenant: ZEN_TENANT },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await resp.text();
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* não-JSON */ }
  if (!resp.ok) {
    const msg = dados?.message || dados?.error || dados?.errors?.[0]?.message || texto.slice(0, 300) || resp.status;
    throw new Error(`ZenERP ${metodo} ${caminho.split('?')[0]} → ${resp.status}: ${msg}`);
  }
  if (metodo === 'GET' && dados == null && /^\/[\w/]+\/\d+$/.test(caminho)) {
    throw new Error(`ZenERP GET ${caminho} → 404: não existe mais no Zen`);
  }
  return dados;
}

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

// Cadastros: pessoas do ERP (clientes, vendedoras, transportadoras, fornecedores)
export const cadastros = {
  /** Lista pessoas (params: { q, max, order }). Devolve o JSON do Zen (lista). */
  pessoas: (params) => chamar('GET', `/catalog/person/person${qs(params)}`),
  /** Uma pessoa pelo id do ERP (erro "→ 404" se não existe mais). */
  pessoa: (id) => chamar('GET', `/catalog/person/person/${id}`),
};
