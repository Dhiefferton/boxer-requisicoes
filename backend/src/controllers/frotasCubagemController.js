// ============================================================
// controllers/frotasCubagemController.js — Frotas › Cubagem (10/12/2026)
// ============================================================
// Medidas do baú e carga útil de cada veículo (tabela frotas_veiculo_bau, criada sozinha),
// simulações salvas (frotas_cubagens) e ponte para o WMS (medidas dos produtos e itens das
// notas de importação), com o mesmo segredo de /frotas/nota.
// Acesso: tela "frotas" (Ver = consulta e calcula; Ver e mexer = grava baú e simulações).
// A conta em si é feita na tela (frontend/src/frotas/lib/cubagem.ts).
// ============================================================
import { emHomologacao } from '../config/tenant.js';
import { query } from '../config/db.js';
import { telasDoUsuario } from '../middlewares/telas.js';

let preparado = null;
function garantir() {
  if (!preparado) {
    preparado = query(`
      CREATE TABLE IF NOT EXISTS frotas_veiculo_bau (
        veiculo_id TEXT PRIMARY KEY,
        comprimento_m NUMERIC(8,3), largura_m NUMERIC(8,3), altura_m NUMERIC(8,3), carga_util_kg NUMERIC(10,1),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_por TEXT
      );
      CREATE TABLE IF NOT EXISTS frotas_cubagens (
        id SERIAL PRIMARY KEY,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
        criado_por TEXT, usuario_id INTEGER,
        veiculo_id TEXT, veiculo_placa TEXT,
        titulo TEXT, origem TEXT, nota_numero TEXT,
        itens JSONB NOT NULL DEFAULT '[]', resultado JSONB
      );
      CREATE INDEX IF NOT EXISTS frotas_cubagens_criado_idx ON frotas_cubagens (criado_em DESC);
      -- Só o backend lê/grava (sem acesso pela chave pública do Supabase)
      ALTER TABLE frotas_veiculo_bau ENABLE ROW LEVEL SECURITY;
      ALTER TABLE frotas_cubagens ENABLE ROW LEVEL SECURITY;
    `).catch((e) => { preparado = null; throw e; });
  }
  return preparado;
}

async function nivel(req) {
  const u = req.usuario;
  if (!u) return 'nenhum';
  if (u.perfil === 'admin') return 'editar';
  const telas = await telasDoUsuario(u.id).catch(() => null);
  const v = telas?.frotas;
  return v === 'ver' || v === 'editar' ? v : 'nenhum';
}
async function exigir(req, res, precisa) {
  const n = await nivel(req);
  if (n === 'nenhum' || (precisa === 'editar' && n !== 'editar')) {
    res.status(403).json({ erro: n === 'ver' ? 'Você só pode visualizar o Frotas.' : 'Você não tem acesso ao Frotas.' });
    return false;
  }
  return true;
}

// ── Ponte para o WMS (boxer-wms-api /frotas/cubagem) ──
async function wms(caminho, opcoes = {}) {
  const base = String(process.env.BOXER_WMS_API_URL || '').replace(/\/+$/, '');
  const segredo = process.env.FROTAS_API_SECRET;
  if (!base || !segredo) { const e = new Error('BOXER_WMS_API_URL / FROTAS_API_SECRET não configurados neste servidor'); e.status = 500; throw e; }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(`${base}/frotas/cubagem${caminho}`, {
      ...opcoes, signal: ctrl.signal,
      // homologação (16/12/2026): o WMS também usa o banco de teste e não consulta o Zen
      headers: { Authorization: `Bearer ${segredo}`, 'Content-Type': 'application/json', ...(emHomologacao() ? { 'x-ambiente': 'homologacao' } : {}) },
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error(j?.erro || `O WMS respondeu ${r.status}.`); e.status = r.status === 401 ? 502 : r.status; throw e; }
    return j;
  } catch (e) {
    if (e.name === 'AbortError') { const x = new Error('O WMS demorou para responder. Tente de novo.'); x.status = 504; throw x; }
    throw e;
  } finally { clearTimeout(t); }
}
const erroWms = (res, e) => res.status(e.status || 502).json({ erro: e.message || 'Erro ao consultar o WMS.' });

// GET /frotas/cubagem/produtos?q=
export async function cubagemProdutos(req, res) {
  if (!(await exigir(req, res, 'ver'))) return;
  try { res.json(await wms(`/produtos?q=${encodeURIComponent(String(req.query.q || ''))}`)); } catch (e) { erroWms(res, e); }
}
// POST /frotas/cubagem/medidas { skus }
export async function cubagemMedidas(req, res) {
  if (!(await exigir(req, res, 'ver'))) return;
  try { res.json(await wms('/medidas', { method: 'POST', body: JSON.stringify({ skus: req.body?.skus || [] }) })); } catch (e) { erroWms(res, e); }
}
// GET /frotas/cubagem/notas
export async function cubagemNotas(req, res) {
  if (!(await exigir(req, res, 'ver'))) return;
  try { res.json(await wms('/notas')); } catch (e) { erroWms(res, e); }
}
// GET /frotas/cubagem/notas/:id/itens
export async function cubagemItensNota(req, res) {
  if (!(await exigir(req, res, 'ver'))) return;
  try { res.json(await wms(`/notas/${encodeURIComponent(String(req.params.id || ''))}/itens`)); } catch (e) { erroWms(res, e); }
}

// GET /frotas/cubagem/veiculos — veículos do Frotas com o baú (se cadastrado)
export async function cubagemVeiculos(req, res, next) {
  try {
    if (!(await exigir(req, res, 'ver'))) return;
    await garantir();
    const r = await query(`
      SELECT (to_jsonb(v) ->> 'id') AS id, v.placa, v.modelo, (to_jsonb(v) ->> 'tipo') AS tipo, (to_jsonb(v) ->> 'status') AS status,
             (to_jsonb(v) ->> 'cubagem') AS cubagem_texto,
             b.comprimento_m, b.largura_m, b.altura_m, b.carga_util_kg, b.atualizado_em, b.atualizado_por
        FROM frotas.veiculos v
        LEFT JOIN frotas_veiculo_bau b ON b.veiculo_id = (to_jsonb(v) ->> 'id')
       ORDER BY v.placa`);
    const n = (x) => (x == null ? null : Number(x));
    res.json({
      podeEditar: (await nivel(req)) === 'editar',
      veiculos: r.rows.map(v => ({
        id: v.id, placa: v.placa, modelo: v.modelo, tipo: v.tipo, status: v.status, cubagemTexto: v.cubagem_texto,
        bau: v.comprimento_m == null ? null : {
          comprimentoM: n(v.comprimento_m), larguraM: n(v.largura_m), alturaM: n(v.altura_m), cargaUtilKg: n(v.carga_util_kg),
          atualizadoEm: v.atualizado_em, atualizadoPor: v.atualizado_por,
        },
      })),
    });
  } catch (err) { next(err); }
}

// PUT /frotas/cubagem/veiculos/:id/bau { comprimentoM, larguraM, alturaM, cargaUtilKg }
export async function salvarBau(req, res, next) {
  try {
    if (!(await exigir(req, res, 'editar'))) return;
    await garantir();
    const id = String(req.params.id || '').trim();
    const b = req.body || {};
    const v = [b.comprimentoM, b.larguraM, b.alturaM, b.cargaUtilKg].map(Number);
    if (v.some(x => !(x > 0))) return res.status(400).json({ erro: 'Informe comprimento, largura e altura internos do baú (m) e a carga útil (kg), todos maiores que zero.' });
    if (v[0] > 20 || v[1] > 4 || v[2] > 5) return res.status(400).json({ erro: 'Medidas do baú em METROS (ex.: 4,2 × 2,0 × 2,1).' });
    const existe = await query(`SELECT 1 FROM frotas.veiculos v WHERE (to_jsonb(v) ->> 'id') = $1`, [id]);
    if (!existe.rows.length) return res.status(404).json({ erro: 'Veículo não encontrado.' });
    await query(
      `INSERT INTO frotas_veiculo_bau (veiculo_id, comprimento_m, largura_m, altura_m, carga_util_kg, atualizado_em, atualizado_por)
       VALUES ($1, $2, $3, $4, $5, now(), $6)
       ON CONFLICT (veiculo_id) DO UPDATE SET comprimento_m = EXCLUDED.comprimento_m, largura_m = EXCLUDED.largura_m,
         altura_m = EXCLUDED.altura_m, carga_util_kg = EXCLUDED.carga_util_kg, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por`,
      [id, ...v, req.usuario?.nome || null]);
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// GET /frotas/cubagem/simulacoes — últimas 50
export async function listarSimulacoes(req, res, next) {
  try {
    if (!(await exigir(req, res, 'ver'))) return;
    await garantir();
    const r = await query(`SELECT id, criado_em, criado_por, veiculo_placa, titulo, origem, nota_numero, resultado, itens
                             FROM frotas_cubagens ORDER BY criado_em DESC LIMIT 50`);
    res.json(r.rows);
  } catch (err) { next(err); }
}
// GET /frotas/cubagem/simulacoes/:id
export async function verSimulacao(req, res, next) {
  try {
    if (!(await exigir(req, res, 'ver'))) return;
    await garantir();
    const r = await query(`SELECT * FROM frotas_cubagens WHERE id = $1`, [parseInt(req.params.id) || 0]);
    if (!r.rows[0]) return res.status(404).json({ erro: 'Simulação não encontrada.' });
    res.json(r.rows[0]);
  } catch (err) { next(err); }
}
// POST /frotas/cubagem/simulacoes { veiculoId, veiculoPlaca, titulo, origem, notaNumero, itens, resultado }
export async function salvarSimulacao(req, res, next) {
  try {
    if (!(await exigir(req, res, 'editar'))) return;
    await garantir();
    const b = req.body || {};
    const itens = (Array.isArray(b.itens) ? b.itens : []).filter((i) => Number(i?.quantidade) > 0).slice(0, 500);
    if (!itens.length) return res.status(400).json({ erro: 'Nada para salvar: a simulação não tem itens.' });
    const r = await query(
      `INSERT INTO frotas_cubagens (criado_por, usuario_id, veiculo_id, veiculo_placa, titulo, origem, nota_numero, itens, resultado)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb) RETURNING id, criado_em`,
      [req.usuario?.nome || null, req.usuario?.id || null, b.veiculoId ? String(b.veiculoId) : null, b.veiculoPlaca || null,
       String(b.titulo || '').slice(0, 120) || null, b.origem === 'nota' ? 'nota' : 'manual', b.notaNumero ? String(b.notaNumero) : null,
       JSON.stringify(itens), JSON.stringify(b.resultado || null)]);
    res.status(201).json(r.rows[0]);
  } catch (err) { next(err); }
}
// DELETE /frotas/cubagem/simulacoes/:id
export async function excluirSimulacao(req, res, next) {
  try {
    if (!(await exigir(req, res, 'editar'))) return;
    await garantir();
    const r = await query(`DELETE FROM frotas_cubagens WHERE id = $1`, [parseInt(req.params.id) || 0]);
    if (!r.rowCount) return res.status(404).json({ erro: 'Simulação não encontrada.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
}
