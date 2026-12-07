// ============================================================
// routes/integracoesCrm.js — API de escrita do CRM para a Stegia (WhatsApp/IA), por chave de API
// ============================================================
// 07/12/2026: o CRM saiu do Pipefy. A Stegia criava e atualizava os cards do CRM pela API do Pipefy
// (campos 🤖, ID Conversa, emb_id...). Aqui ela faz o mesmo no Boxer Operações:
//   Authorization: Bearer bx_live_…  (chave criada em Integrações, com a tela "Quadro: CRM BOXER SOLDAS")
//   GET    /api/integracoes/crm/campos                 campos do CRM (chave = a MESMA do Pipefy, ex.: "cnpj")
//   GET    /api/integracoes/crm/cards?campo=&valor=    procura cards por um campo (ex.: campo=id_conversa)
//   GET    /api/integracoes/crm/cards/:id              um card (id daqui ou o id antigo do Pipefy)
//   POST   /api/integracoes/crm/cards                  { titulo?, fase?, campos: { chave: valor }, etiquetas?: [] }
//   PATCH  /api/integracoes/crm/cards/:id              { titulo?, fase?, campos?, etiquetas? } (só muda o que vier)
// Qual tela é o CRM: bx_config 'crm_quadro_id' (a montagem do CRM grava sozinha), ou ?quadro=<id>.
// ============================================================
import { Router } from 'express';
import { query } from '../config/db.js';
import { autenticarChave } from '../controllers/apiPublicaController.js';
import { aposCriarCard } from '../integrations/automacoesQuadro.js';

const router = Router();
router.use(autenticarChave);

const lim = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
async function quadroDoCrm(req) {
  const pedido = Number(req.query.quadro) || null;
  const cfg = pedido ? null : (await query(`SELECT valor FROM bx_config WHERE chave = 'crm_quadro_id'`).catch(() => ({ rows: [] }))).rows[0]?.valor;
  const qid = pedido || Number(cfg) || null;
  if (!qid) { const e = new Error('O CRM ainda não foi montado nesta base.'); e.status = 404; throw e; }
  if (!Array.isArray(req.chaveApi?.telas) || !req.chaveApi.telas.includes(`quadro_${qid}`)) {
    const e = new Error(`Esta chave não tem a tela do CRM (quadro_${qid}).`); e.status = 403; throw e;
  }
  return qid;
}
async function camposDo(qid) {
  const r = await query(`SELECT id, coluna, tipo, rotulo, opcoes, pipefy_campo, ativo FROM qd${Number(qid)}_campos ORDER BY coluna, ordem, id`);
  return r.rows.map(c => ({ ...c, chave: c.pipefy_campo || `bx_${c.id}` }));
}
async function colunasDo(qid) {
  return (await query(`SELECT chave, nome FROM qd${Number(qid)}_colunas WHERE ativo ORDER BY ordem, chave`)).rows;
}
function valorParaGravar(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return JSON.stringify(v.map(String));
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v).slice(0, 20000);
}
async function acharCard(qid, id) {
  const s = String(id);
  return (await query(`SELECT * FROM bx_quadro_cards WHERE quadro_id = $1 AND (pipefy_id = $2 OR ($2 ~ '^[0-9]{1,9}$' AND id = $2::int))`, [qid, s])).rows[0] || null;
}
const saida = (c) => ({ id: c.id, pipefy_id: c.pipefy_id || null, titulo: c.titulo, fase: c.status, campos: c.valores || {}, criado_em: c.criado_em, atualizado_em: c.atualizado_em });
const quem = (req) => `API: ${req.chaveApi?.nome || 'chave'}`;
const erro = (res, e, next) => (e.status ? res.status(e.status).json({ erro: e.message }) : next(e));

router.get('/campos', async (req, res, next) => {
  try {
    const qid = await quadroDoCrm(req);
    res.json({ quadro_id: qid, fases: await colunasDo(qid),
      campos: (await camposDo(qid)).map(c => ({ chave: c.chave, rotulo: c.rotulo, tipo: c.tipo, fase: c.coluna, opcoes: c.opcoes || null, visivel_na_tela: c.ativo })) });
  } catch (e) { erro(res, e, next); }
});

router.get('/cards', async (req, res, next) => {
  try {
    const qid = await quadroDoCrm(req);
    const campo = lim(req.query.campo, 80), valor = lim(req.query.valor, 300);
    if (!campo || !valor) return res.status(400).json({ erro: 'Informe ?campo=<chave>&valor=<valor>.' });
    const r = await query(`SELECT * FROM bx_quadro_cards WHERE quadro_id = $1 AND valores->>$2 = $3 ORDER BY id DESC LIMIT 20`, [qid, campo, valor]);
    res.json({ cards: r.rows.map(saida) });
  } catch (e) { erro(res, e, next); }
});

router.get('/cards/:id', async (req, res, next) => {
  try {
    const qid = await quadroDoCrm(req);
    const c = await acharCard(qid, req.params.id);
    if (!c) return res.status(404).json({ erro: 'Card não encontrado.' });
    res.json({ card: saida(c) });
  } catch (e) { erro(res, e, next); }
});

async function faseDe(qid, fase) {
  const cols = await colunasDo(qid);
  if (!fase) return cols[0]?.chave || null;
  const f = lim(fase, 80).toLowerCase();
  const col = cols.find(c => c.chave.toLowerCase() === f || c.nome.trim().toLowerCase() === f);
  if (!col) { const e = new Error(`Fase "${fase}" não existe. Fases: ${cols.map(c => c.nome.trim()).join(', ')}.`); e.status = 400; throw e; }
  return col.chave;
}
async function montarValores(qid, body, base = {}) {
  const campos = await camposDo(qid);
  const chaves = new Set(campos.map(c => c.chave));
  const novo = { ...base };
  const ignorados = [];
  for (const [k, v] of Object.entries(body?.campos && typeof body.campos === 'object' ? body.campos : {})) {
    if (!chaves.has(k)) { ignorados.push(k); continue; }
    const g = valorParaGravar(v);
    if (g === '') delete novo[k]; else novo[k] = g;
  }
  if (Array.isArray(body?.etiquetas)) novo.__etiquetas = JSON.stringify(body.etiquetas.map(x => lim(x, 120)).filter(Boolean));
  return { valores: novo, ignorados };
}

router.post('/cards', async (req, res, next) => {
  try {
    const qid = await quadroDoCrm(req);
    const status = await faseDe(qid, req.body?.fase);
    const { valores, ignorados } = await montarValores(qid, req.body);
    const titulo = lim(req.body?.titulo, 200) || lim(valores.nome_fantasia, 200) || lim(valores.nome_do_contato, 200) || 'Card novo';
    let card = (await query(`INSERT INTO bx_quadro_cards (quadro_id, titulo, status, valores, criado_por_nome) VALUES ($1,$2,$3,$4::jsonb,$5) RETURNING *`,
      [qid, titulo, status, JSON.stringify(valores), quem(req)])).rows[0];
    await query(`INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, para_status, descricao, usuario_nome, origem) VALUES ($1,$2,$3,'criado',$4,$5,$6,'api')`,
      [qid, card.id, card.titulo, status, 'Card criado pela integração', quem(req)]);
    card = await aposCriarCard(qid, card, 'api');
    res.status(201).json({ card: saida(card), campos_ignorados: ignorados });
  } catch (e) { erro(res, e, next); }
});

router.patch('/cards/:id', async (req, res, next) => {
  try {
    const qid = await quadroDoCrm(req);
    const c = await acharCard(qid, req.params.id);
    if (!c) return res.status(404).json({ erro: 'Card não encontrado.' });
    const { valores, ignorados } = await montarValores(qid, req.body, c.valores || {});
    const status = req.body?.fase ? await faseDe(qid, req.body.fase) : c.status;
    const titulo = req.body?.titulo !== undefined ? (lim(req.body.titulo, 200) || c.titulo) : c.titulo;
    const r = (await query(`UPDATE bx_quadro_cards SET valores = $2::jsonb, status = $3, titulo = $4, atualizado_em = NOW(),
        entrou_em = CASE WHEN $3 <> status THEN NOW() ELSE entrou_em END WHERE id = $1 RETURNING *`,
      [c.id, JSON.stringify(valores), status, titulo])).rows[0];
    const mudou = Object.keys(req.body?.campos || {}).filter(k => !ignorados.includes(k));
    if (mudou.length || req.body?.etiquetas) {
      await query(`INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, descricao, usuario_nome, origem) VALUES ($1,$2,$3,'campos_editados',$4,$5,'api')`,
        [qid, c.id, r.titulo, `Campos preenchidos pela integração: ${[...mudou, ...(req.body?.etiquetas ? ['Etiquetas'] : [])].join(', ')}`, quem(req)]);
    }
    if (status !== c.status) {
      await query(`INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, de_status, para_status, descricao, usuario_nome, origem) VALUES ($1,$2,$3,'movido',$4,$5,'Movido pela integração',$6,'api')`,
        [qid, c.id, r.titulo, c.status, status, quem(req)]);
    }
    res.json({ card: saida(r), campos_ignorados: ignorados });
  } catch (e) { erro(res, e, next); }
});

export default router;
