// ============================================================
// jobs/syncPdm.js — Itens do PDM → Catálogo de requisições e WMS (10/12/2026)
// ============================================================
// Todo dia (cron /api/erp/cron, só com a sincronização LIGADA) ou pelo botão em Integrações:
//  1. Lê o PDM (só leitura, chave pública): peças (bom_itens) e produtos (produtos).
//  2. Item que falta no Catálogo ou no WMS só entra se existir no ZenERP (consulta em lote).
//     Perfil MAQ no Zen = máquina (Catálogo › Máquinas; WMS serializado). O resto = peça
//     (Catálogo › Partes e Peças; WMS "separado pelo almoxarifado", depósito PEC).
//  3. Itens que já existem: atualiza a descrição (Catálogo e WMS) e, no WMS, medidas/peso da
//     caixa que o PDM tiver (produtos).
// Simular = mostra o que mudaria sem gravar nada.
// Variáveis: PDM_SUPABASE_URL / PDM_SUPABASE_KEY (as mesmas das fotos), BOXER_WMS_API_URL / FROTAS_API_SECRET.
// ============================================================
import { query } from '../config/db.js';
import { getToken } from '../integrations/erpZen.js';
import { MAQUINAS_LISTA } from './maquinasLista.js';

// Descrição das máquinas da lista oficial (Catálogo › Máquinas) não é trocada pelo PDM
const DA_LISTA_OFICIAL = new Set(MAQUINAS_LISTA.map((l) => l[0]));

const PDM_URL = (process.env.PDM_SUPABASE_URL || 'https://tufbuyfwysowgkxsvjmh.supabase.co').replace(/\/$/, '');
const ZEN_BASE_URL = 'https://api.zenerp.app.br';
const ZEN_TENANT = 'boxer';
const CAT_PECAS = 6;
const CAT_MAQUINAS = 12;

let estrutura = null;
function garantir() {
  if (!estrutura) {
    estrutura = query(`
      CREATE TABLE IF NOT EXISTS pdm_sync_config (id INT PRIMARY KEY DEFAULT 1, ligado BOOLEAN NOT NULL DEFAULT FALSE,
        atualizado_em TIMESTAMPTZ, atualizado_por TEXT);
      INSERT INTO pdm_sync_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
      CREATE TABLE IF NOT EXISTS pdm_sync_execucoes (id SERIAL PRIMARY KEY, quando TIMESTAMPTZ NOT NULL DEFAULT now(),
        origem TEXT, simulado BOOLEAN NOT NULL DEFAULT FALSE, ok BOOLEAN NOT NULL DEFAULT TRUE, resultado JSONB, erro TEXT, por TEXT);
      ALTER TABLE pdm_sync_config ENABLE ROW LEVEL SECURITY;
      ALTER TABLE pdm_sync_execucoes ENABLE ROW LEVEL SECURITY;
    `).catch((e) => { estrutura = null; throw e; });
  }
  return estrutura;
}

const limpa = (v, max = 255) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v) => (Number(v) > 0 ? Number(v) : null);

// ── PDM (PostgREST, paginado de 1000 em 1000) ──
async function lerPdm(tabela, campos, filtro = '') {
  const chave = process.env.PDM_SUPABASE_KEY;
  if (!chave) throw new Error('PDM_SUPABASE_KEY não configurada neste servidor.');
  const linhas = [];
  for (let inicio = 0; inicio < 50000; inicio += 1000) {
    const r = await fetch(`${PDM_URL}/rest/v1/${tabela}?select=${campos}${filtro}&order=id`, {
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, Accept: 'application/json', Range: `${inicio}-${inicio + 999}`, 'Range-Unit': 'items' },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok && r.status !== 206) throw new Error(`PDM ${tabela} respondeu ${r.status}`);
    const lote = await r.json();
    linhas.push(...lote);
    if (lote.length < 1000) break;
  }
  return linhas;
}

async function itensDoPdm() {
  const [pecas, produtos] = await Promise.all([
    lerPdm('bom_itens', 'id,part_number,descricao'),
    lerPdm('produtos', 'id,codigo,nome,comprimento_cm,largura_cm,altura_cm,peso_bruto_kg,peso_liquido_kg'),
  ]);
  const mapa = new Map();
  for (const p of pecas) {
    const codigo = limpa(p.part_number, 60);
    if (codigo) mapa.set(codigo, { codigo, descricao: limpa(p.descricao) || null, origem: 'peca' });
  }
  // Produto do PDM tem as medidas da caixa: prevalece sobre a peça com o mesmo código
  for (const p of produtos) {
    const codigo = limpa(p.codigo, 60);
    if (!codigo) continue;
    mapa.set(codigo, {
      codigo, descricao: limpa(p.nome) || mapa.get(codigo)?.descricao || null, origem: 'produto',
      comprimentoCm: num(p.comprimento_cm), larguraCm: num(p.largura_cm), alturaCm: num(p.altura_cm),
      pesoKg: num(p.peso_bruto_kg) ?? num(p.peso_liquido_kg),
    });
  }
  return { itens: [...mapa.values()], pecas: pecas.length, produtos: produtos.length };
}

// ── ZenERP: quais códigos existem ──
// /material/product e /material/productPacking não existem na API do Zen (404); o cadastro vem pela
// embalagem do produto em /catalog/product/productPacking (o mesmo que a Lojinha e o pedido de venda usam). Em lote (vários product.code==X com vírgula = OU, lotes de 40, paginado) e, para o que
// o lote não achou, confere um por um (product.code==X) antes de dizer que não existe no Zen.
// Se /material/productPacking não responder, usa o estoque (/material/stock).
let fonteZen = null; // 'packing' | 'stock'
export const diagnosticoZen = { fonte: null, emLote: 0, umPorUm: 0, erros: [] };
async function zenLista(token, caminho, filtro) {
  const todos = [];
  for (let first = 0; first < 5000; first += 100) {
    const r = await fetch(`${ZEN_BASE_URL}${caminho}?q=${encodeURIComponent(filtro)}&first=${first}&max=100`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, tenant: ZEN_TENANT },
      signal: AbortSignal.timeout(25000),
    });
    if (!r.ok) { const e = new Error(`ZenERP ${caminho} respondeu ${r.status}`); e.status = r.status; throw e; }
    const d = await r.json();
    const lote = Array.isArray(d) ? d : d?.data || [];
    todos.push(...lote);
    if (lote.length < 100) break;
  }
  return todos;
}
function anotar(achados, registros) {
  for (const reg of registros) {
    // /catalog/product/productPacking: a embalagem tem o mesmo código do produto (code); /material/stock: productPacking.product
    const p = reg.product || reg.productPacking?.product || reg;
    const code = limpa(p.code || reg.code, 60);
    if (code && !achados.has(code)) {
      const perfil = p.productProfile?.code || reg.product?.productProfile?.code || null;
      achados.set(code, { maquina: String(perfil || '').toUpperCase() === 'MAQ', perfil, idEmbalagem: reg.product ? reg.id : (reg.productPacking?.id ?? reg.id), descricao: limpa(p.description || reg.description) || null });
    }
  }
}
async function consultar(token, filtroPacking, filtroStock) {
  if (fonteZen !== 'stock') {
    try { const r = await zenLista(token, '/catalog/product/productPacking', filtroPacking); fonteZen = 'packing'; return r; }
    catch (e) { if (e.status !== 404) throw e; fonteZen = 'stock'; diagnosticoZen.erros.push(e.message); }
  }
  return zenLista(token, '/material/stock', filtroStock);
}
async function produtosNoZen(codigos, opcoes = {}) {
  const achados = new Map();
  if (!codigos.length) return achados;
  const token = await getToken();
  const aspas = (c) => `"${c.replace(/"/g, '')}"`;
  Object.assign(diagnosticoZen, { fonte: null, emLote: 0, umPorUm: 0, erros: [] });
  const lotes = [];
  for (let i = 0; i < codigos.length; i += 25) lotes.push(codigos.slice(i, i + 25));
  // A primeira consulta decide a fonte (embalagem ou estoque); as outras vão 4 ao mesmo tempo
  const lote0 = lotes.shift();
  // OU do RSQL com vírgula (mesmo formato que o WMS já usa no Zen): (product.code=="a",product.code=="b")
  const filtros = (lote) => [`(${lote.map((c) => `code==${aspas(c)}`).join(',')})`, `(${lote.map((c) => `productPacking.product.code==${aspas(c)}`).join(',')})`];
  anotar(achados, await consultar(token, ...filtros(lote0)));
  let p = 0;
  const loteador = async () => { while (p < lotes.length) { const l = lotes[p++]; anotar(achados, await consultar(token, ...filtros(l))); } };
  await Promise.all([loteador(), loteador(), loteador(), loteador()]);
  diagnosticoZen.emLote = achados.size;
  // Confirmação um por um do que o lote não achou (até 200 códigos, 4 ao mesmo tempo)
  const faltam = codigos.filter((c) => !achados.has(c)).slice(0, 200);
  let k = 0;
  const trabalhador = async () => {
    while (k < faltam.length) {
      const c = faltam[k++];
      try {
        anotar(achados, await consultar(token, `code==${aspas(c)}`, `productPacking.product.code==${aspas(c)}`));
      } catch (e) { if (diagnosticoZen.erros.length < 5) diagnosticoZen.erros.push(`${c}: ${e.message}`); }
    }
  };
  await Promise.all([trabalhador(), trabalhador(), trabalhador(), trabalhador()]);
  diagnosticoZen.fonte = fonteZen;
  diagnosticoZen.umPorUm = achados.size - diagnosticoZen.emLote;
  // Perfil do produto (MAQ = máquina): a lista de embalagens pode não trazer; lê o detalhe da embalagem
  if (opcoes.perfil && fonteZen === 'packing') {
    const semPerfil = [...achados.entries()].filter(([, v]) => !v.perfil && v.idEmbalagem).slice(0, 300);
    let j = 0;
    const det = async () => {
      while (j < semPerfil.length) {
        const [code, v] = semPerfil[j++];
        try {
          const r = await fetch(`${ZEN_BASE_URL}/catalog/product/productPacking/${v.idEmbalagem}`, {
            headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, tenant: ZEN_TENANT }, signal: AbortSignal.timeout(20000) });
          if (!r.ok) throw new Error(`respondeu ${r.status}`);
          const d = await r.json();
          const perfil = d?.product?.productProfile?.code || d?.productProfile?.code || null;
          if (perfil) achados.set(code, { ...v, perfil, maquina: String(perfil).toUpperCase() === 'MAQ' });
        } catch (e) { if (diagnosticoZen.erros.length < 5) diagnosticoZen.erros.push(`perfil ${code}: ${e.message}`); }
      }
    };
    await Promise.all([det(), det(), det(), det()]);
    diagnosticoZen.semPerfil = [...achados.values()].filter((v) => !v.perfil).length;
  }
  return achados;
}

// ── WMS (boxer-wms-api /operacoes/pdm-produtos) ──
async function wms(corpo) {
  const base = String(process.env.BOXER_WMS_API_URL || '').replace(/\/+$/, '');
  const segredo = process.env.FROTAS_API_SECRET;
  if (!base || !segredo) throw new Error('BOXER_WMS_API_URL / FROTAS_API_SECRET não configurados neste servidor.');
  const r = await fetch(`${base}/operacoes/pdm-produtos`, {
    method: 'POST', headers: { Authorization: `Bearer ${segredo}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo), signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.erro || `O WMS respondeu ${r.status}`);
  return j;
}

export async function sincronizarPdm({ simular = false, origem = 'manual', por = null } = {}) {
  await garantir();
  const inicio = Date.now();
  try {
    const pdm = await itensDoPdm();
    const codigos = pdm.itens.map((i) => i.codigo);

    // Catálogo e WMS: o que já existe
    const cat = await query(`SELECT id, codigo, descricao FROM materiais WHERE codigo = ANY($1::text[])`, [codigos]);
    const noCatalogo = new Map(cat.rows.map((r) => [r.codigo, r]));
    const { faltam: faltamWmsLista } = await wms({ itens: codigos.map((sku) => ({ sku })), apenasFaltantes: true });
    const faltamWms = new Set(faltamWmsLista || []);
    const faltamCatalogo = codigos.filter((c) => !noCatalogo.has(c));

    // Só os novos passam pelo Zen
    const conferir = [...new Set([...faltamCatalogo, ...faltamWms])];
    const zen = await produtosNoZen(conferir, { perfil: true });
    const foraDoZen = conferir.filter((c) => !zen.has(c));

    // ── Catálogo ──
    const porCodigo = new Map(pdm.itens.map((i) => [i.codigo, i]));
    const novosCat = faltamCatalogo.filter((c) => zen.has(c)).map((c) => {
      const z = zen.get(c);
      return { codigo: c, descricao: (porCodigo.get(c).descricao || z.descricao || c).slice(0, 255), categoria: z.maquina ? CAT_MAQUINAS : CAT_PECAS };
    });
    const mudarCat = pdm.itens
      .filter((i) => i.descricao && !DA_LISTA_OFICIAL.has(i.codigo) && noCatalogo.has(i.codigo) && noCatalogo.get(i.codigo).descricao !== i.descricao)
      .map((i) => ({ id: noCatalogo.get(i.codigo).id, codigo: i.codigo, antes: noCatalogo.get(i.codigo).descricao, descricao: i.descricao }));

    if (!simular) {
      if (novosCat.length) {
        await query(
          `WITH novos AS (
             INSERT INTO materiais (codigo, descricao, categoria_id, unidade)
             SELECT x.codigo, x.descricao, x.categoria, 'UN' FROM jsonb_to_recordset($1::jsonb) AS x(codigo text, descricao text, categoria int)
             ON CONFLICT (codigo) DO NOTHING RETURNING id)
           INSERT INTO estoques (material_id, quantidade, nivel_minimo) SELECT id, 0, 0 FROM novos ON CONFLICT (material_id) DO NOTHING`,
          [JSON.stringify(novosCat)]);
      }
      if (mudarCat.length) {
        await query(
          `UPDATE materiais m SET descricao = x.descricao, updated_at = NOW()
             FROM jsonb_to_recordset($1::jsonb) AS x(id int, descricao text) WHERE m.id = x.id`,
          [JSON.stringify(mudarCat.map(({ id, descricao }) => ({ id, descricao })))]);
      }
    }

    // ── WMS ──
    const itensWms = pdm.itens.map((i) => ({
      sku: i.codigo, descricao: i.descricao || zen.get(i.codigo)?.descricao || null,
      novo: faltamWms.has(i.codigo) && zen.has(i.codigo), maquina: zen.get(i.codigo)?.maquina === true,
      comprimentoCm: i.comprimentoCm ?? null, larguraCm: i.larguraCm ?? null, alturaCm: i.alturaCm ?? null, pesoKg: i.pesoKg ?? null,
    }));
    const resWms = await wms({ itens: itensWms, simular });

    const resultado = {
      pdm: { pecas: pdm.pecas, produtos: pdm.produtos, codigos: codigos.length },
      catalogo: {
        criados: novosCat.length, maquinas: novosCat.filter((n) => n.categoria === CAT_MAQUINAS).length, descricoesAtualizadas: mudarCat.length,
        exemplosCriados: novosCat.slice(0, 10).map((n) => `${n.codigo} ${n.descricao}`),
        exemplosDescricao: mudarCat.slice(0, 10).map((m) => `${m.codigo}: "${m.antes}" → "${m.descricao}"`),
      },
      wms: resWms,
      foraDoZen: { total: foraDoZen.length, exemplos: foraDoZen.slice(0, 20) },
      zen: { ...diagnosticoZen },
      segundos: Math.round((Date.now() - inicio) / 100) / 10,
    };
    await query(`INSERT INTO pdm_sync_execucoes (origem, simulado, ok, resultado, por) VALUES ($1, $2, TRUE, $3, $4)`,
      [origem, simular, JSON.stringify(resultado), por]);
    return resultado;
  } catch (e) {
    await query(`INSERT INTO pdm_sync_execucoes (origem, simulado, ok, erro, por) VALUES ($1, $2, FALSE, $3, $4)`,
      [origem, simular, String(e.message || e).slice(0, 500), por]).catch(() => {});
    throw e;
  }
}

/** Chamado pelo cron diário: só roda com a sincronização ligada. */
export async function sincronizarPdmSeLigado() {
  await garantir();
  const c = await query(`SELECT ligado FROM pdm_sync_config WHERE id = 1`);
  if (!c.rows[0]?.ligado) return { desligado: true };
  return sincronizarPdm({ origem: 'cron' });
}

// ── Itens do PDM que não têm cadastro no ZenERP (consulta, não grava nada) ──
// Confere TODOS os códigos do PDM no Zen, em lotes de 80 com 4 consultas ao mesmo tempo.
export async function itensPdmSemZen() {
  const [pecas, produtos] = await Promise.all([
    lerPdm('bom_itens', 'id,part_number,descricao,em_desenvolvimento,substituido_por,created_at'),
    lerPdm('produtos', 'id,codigo,nome,status,categoria,created_at'),
  ]);
  const itens = new Map();
  for (const p of pecas) {
    const codigo = limpa(p.part_number, 60);
    if (codigo) itens.set(codigo, { codigo, tipo: 'Peça', descricao: limpa(p.descricao) || null,
      situacao: p.em_desenvolvimento ? 'Em desenvolvimento' : p.substituido_por ? 'Substituído' : 'Ativo', criado: p.created_at ? String(p.created_at).slice(0, 10) : null });
  }
  for (const p of produtos) {
    const codigo = limpa(p.codigo, 60);
    if (codigo) itens.set(codigo, { codigo, tipo: 'Produto', categoria: p.categoria || null, descricao: limpa(p.nome) || null,
      situacao: p.status || null, criado: p.created_at ? String(p.created_at).slice(0, 10) : null });
  }
  const codigos = [...itens.keys()];
  const achados = new Set((await produtosNoZen(codigos)).keys());
  const sem = codigos.filter((c) => !achados.has(c)).map((c) => itens.get(c))
    .sort((a, b) => a.tipo.localeCompare(b.tipo) || String(b.criado || '').localeCompare(String(a.criado || '')));
  return { totalPdm: codigos.length, noZen: achados.size, semZen: sem, zen: { ...diagnosticoZen } };
}

// ── Rotas (só admin) ──
const soAdmin = (req, res) => {
  if (req.usuario?.perfil === 'admin') return true;
  res.status(403).json({ erro: 'Só o administrador.' });
  return false;
};
// GET /pdm/status
export async function statusPdm(req, res, next) {
  try {
    if (!soAdmin(req, res)) return;
    await garantir();
    const c = await query(`SELECT ligado, atualizado_em, atualizado_por FROM pdm_sync_config WHERE id = 1`);
    const e = await query(`SELECT id, quando, origem, simulado, ok, resultado, erro, por FROM pdm_sync_execucoes ORDER BY quando DESC LIMIT 10`);
    res.json({ config: c.rows[0], execucoes: e.rows });
  } catch (err) { next(err); }
}
// POST /pdm/sincronizar { simular }
export async function executarPdm(req, res) {
  if (!soAdmin(req, res)) return;
  try { res.json(await sincronizarPdm({ simular: req.body?.simular === true, origem: 'manual', por: req.usuario?.nome || null })); }
  catch (e) { res.status(502).json({ erro: e.message }); }
}
// PUT /pdm/config { ligado }
export async function configPdm(req, res, next) {
  try {
    if (!soAdmin(req, res)) return;
    await garantir();
    await query(`UPDATE pdm_sync_config SET ligado = $1, atualizado_em = now(), atualizado_por = $2 WHERE id = 1`, [req.body?.ligado === true, req.usuario?.nome || null]);
    res.json({ ok: true });
  } catch (err) { next(err); }
}
// GET /pdm/sem-zen
export async function semZenPdm(req, res) {
  if (!soAdmin(req, res)) return;
  try { res.json(await itensPdmSemZen()); }
  catch (e) { res.status(502).json({ erro: e.message }); }
}
