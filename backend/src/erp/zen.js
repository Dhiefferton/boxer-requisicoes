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
  /** Uma nota de saída pelo id. */
  porId: (id) => chamar('GET', `/fiscal/outgoingInvoice/${id}`),
  /** GRAVA: salva a nota de saída (PUT com o objeto inteiro; ex.: properties.comments). */
  salvar: (nota) => chamar('PUT', '/fiscal/outgoingInvoice', nota),
};

// Romaneio de saída (outgoingList)
export const romaneio = {
  /** Um romaneio pelo id (status: PICKED, PACKED, FINISHED...). */
  porId: (id) => chamar('GET', `/material/outgoingList/${id}`),
  /** GRAVA: marca o romaneio como embalado (PACKED). */
  embalar: (id) => chamar('POST', `/material/outgoingListOpPacked/${id}`),
  /** GRAVA: gera a nota fiscal de saída do romaneio ({ fiscalProfileOperationId, invoiceSeriesId }). */
  gerarNota: (id, dados) => chamar('POST', `/material/outgoingListOpOutgoingInvoiceCreate/${id}`, dados),
  /** GRAVA: desfaz a criação da nota do romaneio (nota ainda em preparação; romaneio volta para PACKED). */
  desfazerNota: (id) => chamar('POST', `/material/outgoingListOpOutgoingInvoiceCreateRevert/${id}`, {}),
};

// Pedido de venda (Orçamentos e Lojinha)
const opVenda = (op) => (id, corpo) => chamar('POST', `/sale/${op}/${id}`, corpo);
export const pedidosVenda = {
  /** Um pedido de venda pelo id (erro "→ 404" se não existe mais). */
  porId: (id) => chamar('GET', `/sale/sale/${id}`),
  /** Lista pedidos (params: { q, max }). */
  listar: (params) => chamar('GET', `/sale/sale${qs(params)}`),
  /** GRAVA: cria o pedido de venda. */
  criar: (corpo) => chamar('POST', '/sale/sale', corpo),
  /** GRAVA: salva o pedido inteiro (PUT). */
  salvar: (venda) => chamar('PUT', '/sale/sale', venda),
  /** GRAVA: exclui o pedido. */
  excluir: (id) => chamar('DELETE', `/sale/sale/${id}`),
  /** Itens do pedido (params: { q: 'sale.id==X', max }). */
  itens: (params) => chamar('GET', `/sale/saleItem${qs(params)}`),
  /** Um item pelo id (completo, com impostos). */
  item: (id) => chamar('GET', `/sale/saleItem/${id}`),
  /** GRAVA: cria / salva / exclui item. */
  criarItem: (corpo) => chamar('POST', '/sale/saleItem', corpo),
  salvarItem: (corpo) => chamar('PUT', '/sale/saleItem', corpo),
  excluirItem: (id) => chamar('DELETE', `/sale/saleItem/${id}`),
  /** GRAVA: etapas do pedido no Zen. */
  calcularImpostos: opVenda('saleOpTaxationCalc'),
  preparar: opVenda('saleOpPrepare'),
  desfazerPreparo: opVenda('saleOpPrepareRevert'),
  aprovar: opVenda('saleOpApproveUnconditionally'),
  desfazerAprovacao: opVenda('saleOpApproveRevert'),
  /** GRAVA: gera a ordem de separação (corpo: { pickingProfileId, properties }). Devolve a ordem. */
  gerarOrdemSeparacao: opVenda('saleOpPickingOrderCreate'),
  /** GRAVA: desfaz a ordem de separação do pedido. */
  desfazerOrdemSeparacao: (saleId, ordemId) => chamar('POST', `/sale/saleOpPickingOrderCreateRevert/${saleId}?pickingOrderId=${ordemId}`),
};

// Ordem de separação (pickingOrder) — leitura e voltar etapas (usado ao desfazer o pedido)
const opOrdem = (op) => (id) => chamar('POST', `/material/${op}/${id}`);
export const ordensSeparacao = {
  porId: (id) => chamar('GET', `/material/pickingOrder/${id}`),
  desfazerFimReserva: opOrdem('pickingOrderOpReservationFinishRevert'),
  desfazerDistribuicao: opOrdem('pickingOrderOpDistributeRevert'),
  desfazerAprovacao: opOrdem('pickingOrderOpApproveRevert'),
  desfazerPreparo: opOrdem('pickingOrderOpPrepareRevert'),
};

// Reserva de estoque da ordem (reservation)
const opReserva = (op) => (id) => chamar('POST', `/material/${op}/${id}`);
export const reservas = {
  porId: (id) => chamar('GET', `/material/reservation/${id}`),
  /** GRAVA: iniciar / finalizar a reserva. */
  iniciar: opReserva('reservationOpStart'),
  finalizar: opReserva('reservationOpFinish'),
  /** GRAVA: aloca uma linha de estoque na reserva. */
  alocar: (reservaId, stockId, quantidade) => chamar('POST', `/material/reservationOpAllocateStock/${reservaId}?stockId=${stockId}&quantity=${quantidade}`),
  /** GRAVA: voltar etapas da reserva (usado ao desfazer o pedido). */
  desfazerFim: opReserva('reservationOpFinishRevert'),
  desfazerInicio: opReserva('reservationOpStartRevert'),
  desfazerAlocacaoAuto: opReserva('reservationOpAllocateAutoRevert'),
  desfazerAlocacao: opReserva('reservationOpAllocateRevert'),
  desalocarTudo: opReserva('reservationOpAllocateStockRevert'),
  desfazerAprovacao: opReserva('reservationOpApproveRevert'),
  desfazerPreparo: opReserva('reservationOpPrepareRevert'),
};

// Leituras do fluxo do pedido no mesmo cliente do pedido (sem tempo-limite próprio)
estoque.linhasDoPedido = (params) => chamar('GET', `/material/stock${qs(params)}`);
cadastros.produtos = (params) => chamar('GET', `/catalog/product/productPacking${qs(params)}`);
cadastros.produto = (id) => chamar('GET', `/catalog/product/productPacking/${id}`);

// Conteúdo do XML/PDF da NF-e (URL do arquivo ou /system/file/fileOpReadContent)
async function conteudoArquivo(arq) {
  if (arq?.url) {
    try { const r = await fetch(arq.url); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch { /* tenta pelo Zen */ }
  }
  if (!arq?.id) return null;
  const token = await getToken();
  const resp = await fetch(`${ZEN_BASE_URL}/system/file/fileOpReadContent/${arq.id}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, tenant: ZEN_TENANT },
  });
  if (!resp.ok) throw new Error(`ZenERP POST /system/file/fileOpReadContent → ${resp.status}`);
  const tipo = resp.headers.get('content-type') || '';
  const buf = Buffer.from(await resp.arrayBuffer());
  if (/json/i.test(tipo)) {
    // resposta em JSON: conteúdo em base64 (ou texto)
    let j = null; try { j = JSON.parse(buf.toString('utf8')); } catch { return buf; }
    const v = typeof j === 'string' ? j : (j?.content ?? j?.data ?? j?.base64 ?? j?.value ?? null);
    if (typeof v !== 'string') return null;
    return /^[A-Za-z0-9+/=\s]+$/.test(v) && v.length > 100 ? Buffer.from(v, 'base64') : Buffer.from(v, 'utf8');
  }
  return buf;
}
notasSaida.conteudoArquivo = conteudoArquivo;

// Diagnóstico (só leitura, caminho cru da API do Zen)
export const diagnostico = {
  ler: (caminho) => chamar('GET', caminho),
  // resposta crua (status + texto), para as rotas de diagnóstico
  async bruto(caminho) {
    const token = await getToken();
    const r = await fetch(`${ZEN_BASE_URL}${caminho}`, { headers: { Authorization: `Bearer ${token}`, tenant: ZEN_TENANT } });
    return { status: r.status, ok: r.ok, texto: await r.text() };
  },
};
