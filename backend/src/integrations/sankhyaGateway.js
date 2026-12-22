// ============================================================
// integrations/sankhyaGateway.js — cliente da API do Sankhya (Gateway), etapa E2 da troca do Zen
// ============================================================
// Autenticação OAuth 2.0 (client credentials) + cabeçalho X-Token:
//   POST {SANKHYA_BASE_URL}/authenticate  (form: client_id, client_secret, grant_type=client_credentials)
//   -> { access_token, expires_in }  — guardado em memória até 1 min antes de vencer.
// Chamadas:
//   REST:     GET {base}/v1/...                       (Authorization: Bearer)
//   Serviços: POST {base}/gateway/v1/{mge|mgecom}/service.sbr?serviceName=X&outputType=json
//             corpo { serviceName, requestBody }      -> { status: "1", responseBody } ("0" = erro)
// Variáveis na Vercel (o Dhiefferton cadastra): SANKHYA_BASE_URL, SANKHYA_CLIENT_ID,
// SANKHYA_CLIENT_SECRET, SANKHYA_X_TOKEN. Nada aqui grava no Sankhya por enquanto.
// ============================================================
const TIMEOUT_MS = 20000;
let tokenCache = null; // { token, vence }

export function sankhyaConfigurado() {
  const faltam = ['SANKHYA_BASE_URL', 'SANKHYA_CLIENT_ID', 'SANKHYA_CLIENT_SECRET', 'SANKHYA_X_TOKEN'].filter(k => !process.env[k]);
  return { ok: faltam.length === 0, faltam };
}
const base = () => String(process.env.SANKHYA_BASE_URL || '').replace(/\/+$/, '');

async function comTempo(url, opcoes, ms = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opcoes, signal: ctrl.signal }); }
  catch (e) { throw new Error(e.name === 'AbortError' ? `Sankhya não respondeu em ${ms / 1000} s` : `Sankhya: ${e.message}`); }
  finally { clearTimeout(t); }
}

async function lerResposta(r) {
  const texto = await r.text();
  try { return JSON.parse(texto); } catch { return texto; }
}

// Texto do erro: o gateway pode mandar { error: { code, message } }, { statusMessage }, string... (nunca "[object Object]")
function textoErro(corpo) {
  if (corpo == null) return '(sem corpo)';
  if (typeof corpo === 'string') return corpo.slice(0, 400);
  const partes = [];
  const visitar = (v) => {
    if (v == null) return;
    if (typeof v === 'string' || typeof v === 'number') { partes.push(String(v)); return; }
    if (typeof v === 'object') for (const k of ['code', 'codigo', 'error_description', 'statusMessage', 'message', 'mensagem', 'error', 'detail', 'details']) if (k in v) visitar(v[k]);
  };
  visitar(corpo);
  const txt = [...new Set(partes)].join(' - ');
  return (txt || JSON.stringify(corpo)).slice(0, 400);
}

function erroSankhya(etapa, status, corpo) {
  const msg = textoErro(corpo);
  const e = new Error(`Sankhya (${etapa}) respondeu ${status}: ${msg}`);
  e.status = status; e.corpo = corpo;
  return e;
}

export async function obterToken(forcar = false) {
  const cfg = sankhyaConfigurado();
  if (!cfg.ok) throw new Error(`Sankhya não configurado na Vercel (faltam: ${cfg.faltam.join(', ')})`);
  if (!forcar && tokenCache && Date.now() < tokenCache.vence) return tokenCache.token;
  const corpo = new URLSearchParams({
    client_id: process.env.SANKHYA_CLIENT_ID,
    client_secret: process.env.SANKHYA_CLIENT_SECRET,
    grant_type: 'client_credentials',
  });
  const r = await comTempo(`${base()}/authenticate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'X-Token': process.env.SANKHYA_X_TOKEN },
    body: corpo.toString(),
  });
  const dados = await lerResposta(r);
  if (!r.ok || !dados?.access_token) throw erroSankhya('autenticação', r.status, dados);
  const vida = Math.max(60, Number(dados.expires_in) || 300);
  tokenCache = { token: dados.access_token, vence: Date.now() + (vida - 60) * 1000 };
  return tokenCache.token;
}

async function comToken(fazer) {
  let token = await obterToken();
  let r = await fazer(token);
  if (r.status === 401) { token = await obterToken(true); r = await fazer(token); } // token vencido: renova 1 vez
  return r;
}

/** GET na API REST (ex.: '/v1/empresas', { page: 0 }) */
export async function sankhyaGet(caminho, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null)).toString();
  const url = `${base()}${caminho}${qs ? `?${qs}` : ''}`;
  const r = await comToken((token) => comTempo(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }));
  const dados = await lerResposta(r);
  if (!r.ok) throw erroSankhya(`GET ${caminho}`, r.status, dados);
  return dados;
}

/** Serviço do Gateway (modulo 'mge' = cadastros, 'mgecom' = movimentos) */
export async function sankhyaServico(modulo, serviceName, requestBody = {}, { topo = {}, completo = false } = {}) {
  const url = `${base()}/gateway/v1/${modulo}/service.sbr?serviceName=${encodeURIComponent(serviceName)}&outputType=json`;
  const r = await comToken((token) => comTempo(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ serviceName, requestBody, ...topo }),
  }));
  const dados = await lerResposta(r);
  if (!r.ok || (dados && typeof dados === 'object' && String(dados.status) === '0')) throw erroSankhya(serviceName, r.status, dados);
  return completo ? dados : (dados?.responseBody ?? dados);
}

// Resumo curto de uma resposta (lista ou objeto) para a tela de teste
function resumo(dados) {
  const lista = Array.isArray(dados) ? dados
    : (Object.values(dados || {}).find(v => Array.isArray(v)) || null);
  if (lista) return { total_na_pagina: lista.length, exemplo: lista.slice(0, 3) };
  return { resposta: typeof dados === 'string' ? dados.slice(0, 500) : dados };
}

/** Teste de conexão: autentica e LÊ empresas e locais de estoque (nada é gravado) */
export async function testarConexaoSankhya() {
  const cfg = sankhyaConfigurado();
  const saida = { configurado: cfg.ok, faltam: cfg.faltam, base: base() || null, etapas: [] };
  if (!cfg.ok) return saida;
  const etapa = async (nome, fn) => {
    const t0 = Date.now();
    try { const r = await fn(); saida.etapas.push({ nome, ok: true, ms: Date.now() - t0, ...r }); return true; }
    catch (e) { saida.etapas.push({ nome, ok: false, ms: Date.now() - t0, erro: e.message }); return false; }
  };
  const autenticou = await etapa('Autenticação (token)', async () => { await obterToken(true); return { detalhe: 'token recebido' }; });
  if (autenticou) {
    await etapa('Empresas (GET /v1/empresas)', async () => resumo(await sankhyaGet('/v1/empresas', { page: 0 })));
    await etapa('Locais de estoque (GET /v1/estoque/locais)', async () => resumo(await sankhyaGet('/v1/estoque/locais', { page: 0 })));
    // Mesmo dado pelo serviço do gateway (mge/CRUDServiceProvider.loadRecords): mostra se o caminho dos serviços funciona
    await etapa('Empresas pelo serviço (mge CRUDServiceProvider.loadRecords)', async () => resumo(await sankhyaServico('mge', 'CRUDServiceProvider.loadRecords', {
      dataSet: { rootEntity: 'Empresa', includePresentationFields: 'N', offsetPage: '0', entity: { fieldset: { list: 'CODEMP,NOMEFANTASIA' } } },
    })));
  }
  saida.ok = saida.etapas.length > 0 && saida.etapas.every(e => e.ok);
  return saida;
}

// ── Consulta de leitura para montar as integrações (21/12/2026) ──
// Só leitura e só o que foi liberado na Autorização de Api para o INTEGRACAO.WMS.
const REST_LIBERADOS = [/^\/v1\/empresas(\/[\w-]+)?$/, /^\/v1\/estoque\/locais(\/[\w-]+)?$/, /^\/v1\/vendas\/pedidos$/];
const ENTIDADES_LIBERADAS = ['Empresa', 'CabecalhoNota', 'ItemNota', 'TipoOperacao', 'Produto', 'Parceiro', 'TabelaPreco', 'Excecao'];

/** Converte a resposta do CRUDServiceProvider.loadRecords em linhas { CAMPO: valor } */
export function linhasDoLoadRecords(resp) {
  const ent = resp?.entities || {};
  const campos = [].concat(ent.metadata?.fields?.field || []).map(f => f.name);
  const brutas = [].concat(ent.entity || []);
  const linhas = brutas.map(e => Object.fromEntries(campos.map((c, i) => [c, e?.[`f${i}`]?.$ ?? null])));
  return { linhas, total: Number(ent.total) || linhas.length, temMais: String(ent.hasMoreResult) === 'true', pagina: Number(ent.offsetPage) || 0 };
}

/** loadRecords de uma entidade liberada (critério na sintaxe do Sankhya, ex.: "this.TIPMOV = 'P'") */
export async function sankhyaCarregar(entidade, { criterio = '', campos = [], pagina = 0 } = {}) {
  if (!ENTIDADES_LIBERADAS.includes(entidade)) throw new Error(`Entidade ${entidade} não liberada para consulta`);
  const dataSet = { rootEntity: entidade, includePresentationFields: 'N', offsetPage: String(pagina || 0) };
  if (criterio) dataSet.criteria = { expression: { $: criterio } };
  if (campos.length) dataSet.entity = { fieldset: { list: campos.join(',') } };
  return linhasDoLoadRecords(await sankhyaServico('mge', 'CRUDServiceProvider.loadRecords', { dataSet }));
}

export async function consultarSankhya({ tipo, caminho, params = {}, entidade, criterio, campos, pagina }) {
  if (tipo === 'rest') {
    if (!REST_LIBERADOS.some(re => re.test(String(caminho || '')))) throw new Error('Caminho REST não liberado para consulta');
    return sankhyaGet(caminho, params);
  }
  if (tipo === 'entidade') return sankhyaCarregar(entidade, { criterio, campos, pagina });
  throw new Error('tipo deve ser rest ou entidade');
}

// ── Gravação (21/12/2026): pedido de venda até ficar liberado para o WMS ──
// Liberado para o 51 INTEGRACAO.WMS: POST /v1/vendas/pedidos, CACSP.incluirNota, CACSP.confirmarNota, CACSP.excluirNotas.

/** POST na API REST (ex.: '/v1/vendas/pedidos') */
export async function sankhyaPost(caminho, corpo) {
  const url = `${base()}${caminho}`;
  const r = await comToken((token) => comTempo(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(corpo),
  }, 30000));
  const dados = await lerResposta(r);
  if (!r.ok) throw erroSankhya(`POST ${caminho}`, r.status, dados);
  return dados;
}

/** Confirma a nota/pedido (Confirmada = Sim) */
// 22/12/2026: a confirmação pode fazer perguntas à tela (ClientEvents, ex.: "br.com.utiliza.dtneg.servidor" —
// usar a data do servidor quando o pedido é de outro dia). Pela API a resposta vem com status "4" e a lista
// clientEvents (ou erro "ClientEvents não registrados: X"). Responde os eventos e repete; como a posição da
// lista no corpo varia entre versões do Sankhya, tenta no requestBody, dentro da nota e no topo do corpo.
const POSICOES_EVENTOS = ['requestBody', 'nota', 'topo'];
export async function confirmarNotaSankhya(nunota) {
  const eventos = new Set();
  let ultima = null;
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    const lista = eventos.size ? { clientEventList: { clientEvent: [...eventos].map(e => ({ $: e })) } } : {};
    const pos = POSICOES_EVENTOS[Math.max(0, tentativa - 1) % POSICOES_EVENTOS.length];
    const nota = { confirmacaoCentralNota: 'true', ehPedidoWeb: 'false', atualizaPrecoItemPedCompra: 'false',
      ownerServiceCall: 'CentralNotas_CentralNotas_0', NUNOTA: { $: String(nunota) }, ...(pos === 'nota' ? lista : {}) };
    let dados;
    try {
      dados = await sankhyaServico('mgecom', 'CACSP.confirmarNota', { nota, ...(pos === 'requestBody' ? lista : {}) },
        { topo: pos === 'topo' ? lista : {}, completo: true });
    } catch (e) {
      const m = String(e.message).match(/ClientEvents n[ãa]o registrados nesta aplica[çc][ãa]o:\s*([\w.,\s]+)/i);
      const novos = m ? m[1].split(/[,\s]+/).filter(x => /^[\w.]+$/.test(x) && x.includes('.')) : [];
      if (!novos.length) throw e;
      novos.forEach(x => eventos.add(x));
      ultima = e;
      continue;
    }
    const pedidos = [].concat(dados?.clientEvents || []).map(c => c?.id || c?.$).filter(Boolean);
    if (String(dados?.status) !== '4' || !pedidos.length) return dados?.responseBody ?? dados;
    pedidos.forEach(x => eventos.add(x));
    ultima = new Error(`Sankhya: a confirmação continua pedindo resposta (${pedidos.join(', ')})`);
  }
  throw ultima || new Error('Sankhya: confirmação pediu respostas demais (ClientEvents)');
}

/** Exclui notas/pedidos (só os criados pela integração, nos testes) */
export function excluirNotasSankhya(nunotas) {
  // O Sankhya espera NUNOTA como atributo de cada <nota> (em JSON: { NUNOTA: '123' })
  return sankhyaServico('mgecom', 'CACSP.excluirNotas', { notas: { nota: [].concat(nunotas).map(n => ({ NUNOTA: String(n) })) } });
}

/** Inclui nota/pedido pelo serviço CACSP.incluirNota (não precisa de nota modelo).
 *  cabecalho/itens: { CAMPO: valor } -> formato { CAMPO: { $: valor } } do Sankhya. Retorna o NUNOTA. */
export async function incluirNotaSankhya(cabecalho, itens) {
  const fmt = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, { $: String(v) }]));
  const resp = await sankhyaServico('mgecom', 'CACSP.incluirNota', {
    nota: { cabecalho: { NUNOTA: {}, ...fmt(cabecalho) }, itens: { INFORMARPRECO: 'True', item: itens.map(i => ({ NUNOTA: {}, ...fmt(i) })) } },
  });
  const nunota = Number(resp?.pk?.NUNOTA?.$ ?? resp?.pk?.NUNOTA);
  if (!nunota) throw Object.assign(new Error(`O Sankhya não devolveu o NUNOTA: ${JSON.stringify(resp).slice(0, 300)}`), { resposta: resp });
  return { nunota, resposta: resp };
}

/** CRUDServiceProvider.saveRecord (liberado só para a entidade Excecao = preço do produto na tabela) */
export async function salvarRegistroSankhya(entidade, chave, campos) {
  if (entidade !== 'Excecao') throw new Error(`Gravação na entidade ${entidade} não liberada`);
  const fmt = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { $: String(v ?? '') }]));
  return sankhyaServico('mge', 'CRUDServiceProvider.saveRecord', {
    dataSet: { rootEntity: entidade, includePresentationFields: 'N',
      dataRow: { localFields: fmt(campos), key: fmt(chave) },
      entity: { fieldset: { list: [...Object.keys(chave), ...Object.keys(campos)].join(',') } } },
  });
}
