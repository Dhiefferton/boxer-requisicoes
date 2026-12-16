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
  listar: (params, opcoes = {}) => (opcoes.timeoutMs
    ? lerComTempo(`/fiscal/incomingInvoice${qs(params)}`, opcoes.timeoutMs)
    : get(`/fiscal/incomingInvoice${qs(params)}`)),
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

// Estoque (sincronização do catálogo e PDM). Erros: Error com .status (HTTP do Zen).
async function lerEstoque(caminho, rotulo, { timeoutMs = 25000, metodo = 'GET', corpo } = {}) {
  const token = await getToken();
  const r = await fetch(`${ZEN_BASE_URL}${caminho}`, {
    method: metodo,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, tenant: ZEN_TENANT },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) {
    const texto = await r.text().catch(() => '');
    const e = new Error(`ZenERP ${rotulo} respondeu ${r.status}: ${texto.slice(0, 200)}`);
    e.status = r.status;
    throw e;
  }
  return r.json();
}
export const estoque = {
  /** Linhas de estoque (params: { q, first, max }). Devolve o JSON do Zen (lista). */
  linhas: (params) => lerEstoque(`/material/stock${qs(params)}`, '/material/stock'),
  /** Saldo agrupado (relatório stockCube). parametros: { PRODUCT_PROFILE_IDS, SHOW_ADDRESS, ... }. */
  cubo: (parametros) => lerEstoque('/system/data/dataSourceOpRead', 'stockCube', {
    metodo: 'POST', timeoutMs: 120000, corpo: { code: '/material/report/stockCube', parameters: parametros },
  }),
  /** Embalagens do produto no catálogo (params: { q, first, max }). */
  embalagens: (params) => lerEstoque(`/catalog/product/productPacking${qs(params)}`, '/catalog/product/productPacking'),
  /** Uma embalagem pelo id (traz product.productProfile). */
  embalagem: (id) => lerEstoque(`/catalog/product/productPacking/${id}`, 'productPacking', { timeoutMs: 20000 }),
};

// Leitura com tempo-limite (faturamento e saídas de marketplace): erro "ZenERP <caminho> → <status>"
async function lerComTempo(caminho, timeoutMs) {
  const token = await getToken();
  const r = await fetch(`${ZEN_BASE_URL}${caminho}`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, tenant: ZEN_TENANT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`ZenERP ${caminho.split('?')[0]} → ${r.status}`);
  return r.json();
}

// Notas fiscais de saída
export const notasSaida = {
  /** Lista notas de saída (params: { q, first, max }). opcoes.timeoutMs = leitura com tempo-limite. */
  listar: (params, opcoes = {}) => (opcoes.timeoutMs
    ? lerComTempo(`/fiscal/outgoingInvoice${qs(params)}`, opcoes.timeoutMs)
    : chamar('GET', `/fiscal/outgoingInvoice${qs(params)}`)),
  /** Itens das notas de saída (params: { q, first, max }). */
  itens: (params, opcoes = {}) => (opcoes.timeoutMs
    ? lerComTempo(`/fiscal/outgoingInvoiceItem${qs(params)}`, opcoes.timeoutMs)
    : chamar('GET', `/fiscal/outgoingInvoiceItem${qs(params)}`)),
  /** Documentos da NF-e autorizada (XML/DANFE) — params: { max, q: 'invoice.id==X' }. */
  documentosNfe: (params) => chamar('GET', `/fiscal/br/dfeNfeProcOut${qs(params)}`),
  /** Um documento da NF-e pelo id (traz file = XML, fileDanfe = PDF). */
  documentoNfe: (id) => chamar('GET', `/fiscal/br/dfeNfeProcOut/${id}`),
};

// Romaneio de saída (outgoingList)
export const romaneio = {
  /** Um romaneio pelo id (status: PICKED, PACKED, FINISHED...). */
  porId: (id) => chamar('GET', `/material/outgoingList/${id}`),
  /** GRAVA: marca o romaneio como embalado (PACKED). */
  embalar: (id) => chamar('POST', `/material/outgoingListOpPacked/${id}`),
  /** GRAVA: gera a nota fiscal de saída do romaneio ({ fiscalProfileOperationId, invoiceSeriesId }). */
  gerarNota: (id, dados) => chamar('POST', `/material/outgoingListOpOutgoingInvoiceCreate/${id}`, dados),
};
