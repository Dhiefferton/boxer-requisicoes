// ============================================================
// integrations/temposPedidos.js — Separação e Conferência para as planilhas
// Pedidos.xlsx (Dados Separação) e Conferência.xlsx (Dados Conferência)
// ============================================================
// 01/12/2026, pedido do Dhiefferton. Cada origem vem de um lugar (a partir de TEMPOS_DESDE):
//   - Expedição e Almoxarifado ........ WMS (o WMS manda pelo POST /api/integracoes/wms/tempos)
//       Separação: bipagem das peças do almoxarifado; Conferência: conferência de embarque.
//   - Lojinha ......................... campos do card da Lojinha (Em Separação / Em Conferência)
//   - Orçamento ....................... tela do Orçamento (coluna Separando)
//   - Suporte, Loja faturada e o resto  Pipefy (pipe Peças p/ Envio), como antes
// Antes de TEMPOS_DESDE tudo continua vindo do Pipefy. Uma ordem que veio do WMS ou das telas
// não entra de novo pelo Pipefy (sem duplicar). Quem separou na Lojinha/Orçamento vem do WMS
// (perfis LOJINHA/ORCAMENTO) quando a ordem passou pela separação do WMS.
// Horários devolvidos em hora de Brasília, sem fuso (mesmo formato do Pipefy).
// ============================================================
import { query } from '../config/db.js';
import { linhasSeparacao as pipefySeparacao, linhasConferencia as pipefyConferencia } from './pipefyTempos.js';

export const TEMPOS_DESDE = /^\d{4}-\d{2}-\d{2}$/.test(process.env.TEMPOS_PEDIDOS_DESDE || '') ? process.env.TEMPOS_PEDIDOS_DESDE : '2026-12-01';
// 02/12/2026: Lojinha, Orçamento e Almoxarifado (WMS) entram desde novembro - antes disso só o Pipefy.
// Expedição (Comercial) continua do Pipefy até TEMPOS_DESDE e do WMS depois. Uma ordem nunca repete:
// se veio da tela/WMS, a linha do Pipefy dela não entra.
export const TELAS_DESDE = /^\d{4}-\d{2}-\d{2}$/.test(process.env.TEMPOS_TELAS_DESDE || '') ? process.env.TEMPOS_TELAS_DESDE : '2026-11-01';
const desdeDoPerfil = (perfil) => (perfil === 'EXPEDICAO' ? TEMPOS_DESDE : TELAS_DESDE);
const ORIGEM_WMS = { EXPEDICAO: 'COMERCIAL', ALMOXARIFADO: 'ALMOXARIFADO' };
const LOCAL = (col) => `to_char(${col} AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')`;

let estrutura = null;
function garantirEstrutura() {
  if (!estrutura) {
    estrutura = query(`
      CREATE TABLE IF NOT EXISTS wms_tempos_pecas (
        tipo         TEXT NOT NULL,          -- separacao | conferencia
        ordem        TEXT NOT NULL,
        perfil       TEXT,
        inicio       TIMESTAMPTZ,
        termino      TIMESTAMPTZ,
        colaborador  TEXT,
        recebido_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (tipo, ordem)
      );
      ALTER TABLE wms_tempos_pecas ENABLE ROW LEVEL SECURITY;`).catch((e) => { estrutura = null; throw e; });
  }
  return estrutura;
}

// POST /api/integracoes/wms/tempos  { registros: [{ tipo, ordem, perfil, inicio, termino, colaborador }] }
export async function receberTemposWms(req, res, next) {
  try {
    await garantirEstrutura();
    const regs = (Array.isArray(req.body?.registros) ? req.body.registros : [])
      .filter((r) => ['separacao', 'conferencia'].includes(r?.tipo) && String(r?.ordem || '').trim())
      .slice(0, 1000);
    for (const r of regs) {
      await query(
        `INSERT INTO wms_tempos_pecas (tipo, ordem, perfil, inicio, termino, colaborador)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tipo, ordem) DO UPDATE SET perfil = EXCLUDED.perfil, inicio = EXCLUDED.inicio,
           termino = EXCLUDED.termino, colaborador = EXCLUDED.colaborador, recebido_em = NOW()`,
        [r.tipo, String(r.ordem).trim(), r.perfil ? String(r.perfil).toUpperCase() : null,
         r.inicio || null, r.termino || null, r.colaborador ? String(r.colaborador).slice(0, 300) : null]);
    }
    res.json({ recebidos: regs.length });
  } catch (err) { next(err); }
}

// Período de uma coluna da tela: entrou em `status` (último movimento para ela) e saiu dela.
// tabela = loj_movimentos | pedidos_orcamento_movimentos; pedidos = lojinha_boxer_pedidos | pedidos_orcamento
async function periodosTela({ movimentos, pedidos, status, desde, ate }) {
  const r = await query(
    `WITH ent AS (
       SELECT DISTINCT ON (m.pedido_id) m.pedido_id, m.criado_em AS entrou
         FROM ${movimentos} m WHERE m.para_status = $1 ORDER BY m.pedido_id, m.criado_em DESC
     ), sai AS (
       SELECT DISTINCT ON (m.pedido_id) m.pedido_id, m.criado_em AS saiu, m.usuario_nome
         FROM ${movimentos} m WHERE m.de_status = $1 AND COALESCE(m.para_status, '') <> $1
        ORDER BY m.pedido_id, m.criado_em DESC
     )
     SELECT p.zen_ordem_separacao_id::text AS ordem, e.entrou, s.saiu,
            NULLIF(s.usuario_nome, 'Sistema') AS usuario
       FROM ent e JOIN ${pedidos} p ON p.id = e.pedido_id
       LEFT JOIN sai s ON s.pedido_id = e.pedido_id AND s.saiu >= e.entrou
      WHERE p.zen_ordem_separacao_id IS NOT NULL
        AND (e.entrou AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN GREATEST($2::date, $4::date) AND $3::date`,
    [status, desde, ate, TELAS_DESDE]);
  return r.rows;
}

// Lojinha: campos do card (coluna Em Separação: início, término, colaboradores; coluna Em Conferência:
// início, término, conferente, foi separado correto?, quais erros). Os ids dos campos vêm da configuração.
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function cardsLojinha() {
  const campos = (await query(`SELECT id, coluna, tipo, rotulo, pipefy_campo FROM loj_campos WHERE ativo AND coluna IN ('separacao', 'conferencia')`)).rows;
  const id = (c) => (c ? (c.pipefy_campo || `bx_${c.id}`) : null);
  const achar = (coluna, tipo, re) => id(campos.find((c) => c.coluna === coluna && (!tipo || c.tipo === tipo) && re.test(semAcento(c.rotulo))));
  const k = {
    sepIni: achar('separacao', 'datahora', /inicio/), sepFim: achar('separacao', 'datahora', /termino|fim/),
    sep: achar('separacao', null, /colaborador|separador/),
    confIni: achar('conferencia', 'datahora', /inicio/), confFim: achar('conferencia', 'datahora', /termino|fim/),
    conf: achar('conferencia', null, /conferente/), ok: achar('conferencia', null, /separado correto/), erros: achar('conferencia', null, /erros/),
  };
  const r = await query(`SELECT zen_ordem_separacao_id::text AS ordem, campos FROM lojinha_boxer_pedidos WHERE zen_ordem_separacao_id IS NOT NULL AND campos IS NOT NULL`);
  const v = (c, key) => { const x = key ? c[key] : null; const t = String(x ?? '').replace(/[\[\]"]/g, '').trim(); return t || null; };
  const data = (t) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(t || ''); return m ? `${m[3]}-${m[2]}-${m[1]}T${m[4] || '00'}:${m[5] || '00'}:${m[6] || '00'}` : null; };
  return r.rows.map(({ ordem, campos: c }) => ({
    ordem, sepIni: data(v(c, k.sepIni)), sepFim: data(v(c, k.sepFim)), separador: v(c, k.sep),
    confIni: data(v(c, k.confIni)), confFim: data(v(c, k.confFim)), conferente: v(c, k.conf), ok: v(c, k.ok), erros: v(c, k.erros),
  }));
}
const dentro = (txt, desde, ate) => { const d = String(txt || '').slice(0, 10); return !!d && d >= desde && d <= ate && d >= TELAS_DESDE; };

async function wmsPorTipo(tipo) {
  await garantirEstrutura();
  const r = await query(
    `SELECT ordem, perfil, inicio, termino, colaborador, ${LOCAL('inicio')} AS inicio_txt, ${LOCAL('termino')} AS termino_txt
       FROM wms_tempos_pecas WHERE tipo = $1`, [tipo]);
  return new Map(r.rows.map((x) => [x.ordem, x]));
}

const txtLocal = (d) => {
  if (!d) return null;
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date(d)).reduce((o, x) => ({ ...o, [x.type]: x.value }), {});
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}`;
};
const diaLocal = (d) => (txtLocal(d) || '').slice(0, 10);
const ordemNum = (v) => { const t = String(v ?? '').trim(); return /^\d+$/.test(t) ? Number(t) : (t || null); };
const porInicio = (a, b) => String(a.inicio || '').localeCompare(String(b.inicio || ''));

// Linhas de Separação de todas as origens (mesmas colunas da API antiga)
export async function linhasSeparacaoTodas(desde, ate) {
  const wms = await wmsPorTipo('separacao');
  const noPeriodo = (d, perfil) => { const dia = diaLocal(d); return dia >= desde && dia <= ate && dia >= desdeDoPerfil(perfil); };
  const linhas = [];
  const ordensNovas = new Set();

  // Expedição e Almoxarifado: WMS
  for (const w of wms.values()) {
    if (!ORIGEM_WMS[w.perfil] || !noPeriodo(w.inicio, w.perfil)) continue;
    linhas.push({ ordem: w.ordem, inicio: w.inicio_txt, fim: w.termino_txt, separador: w.colaborador,
      separado_correto: null, erros_separacao: null, origem: ORIGEM_WMS[w.perfil] });
    ordensNovas.add(String(w.ordem));
  }
  // Lojinha: campos do card (separador do WMS quando o campo está vazio)
  for (const c of await cardsLojinha()) {
    if (ordensNovas.has(c.ordem) || !dentro(c.sepIni || c.sepFim, desde, ate)) continue;
    linhas.push({ ordem: c.ordem, inicio: c.sepIni, fim: c.sepFim, separador: c.separador || wms.get(c.ordem)?.colaborador || null,
      separado_correto: c.ok, erros_separacao: c.erros, origem: 'LOJINHA' });
    ordensNovas.add(c.ordem);
  }
  // Orçamento: tela (coluna Separando; horário e separador do WMS quando a ordem passou por lá)
  const telas = [
    { origem: 'ORÇAMENTO', movimentos: 'pedidos_orcamento_movimentos', pedidos: 'pedidos_orcamento', status: 'separando' },
  ];
  for (const t of telas) {
    for (const p of await periodosTela({ ...t, desde, ate })) {
      if (ordensNovas.has(p.ordem)) continue;
      const w = wms.get(p.ordem);
      linhas.push({ ordem: p.ordem, inicio: w?.inicio_txt || txtLocal(p.entrou), fim: w?.termino_txt || txtLocal(p.saiu),
        separador: w?.colaborador || p.usuario || null, separado_correto: null, erros_separacao: null, origem: t.origem });
      ordensNovas.add(p.ordem);
    }
  }
  // Pipefy: o que não veio do WMS/telas; Comercial só até TEMPOS_DESDE (depois vem do WMS)
  for (const x of await pipefySeparacao(desde, ate)) {
    const novo = String(x.inicio || '').slice(0, 10) >= TEMPOS_DESDE;
    if (ordensNovas.has(String(x.ordem)) || (novo && String(x.origem || '').toUpperCase() === 'COMERCIAL')) continue;
    linhas.push(x);
  }
  return linhas.sort(porInicio).map((x) => ({ ...x, ordem: ordemNum(x.ordem) }));
}

// Linhas de Conferência de todas as origens (Orçamento não tem coluna de conferência)
export async function linhasConferenciaTodas(desde, ate) {
  const wms = await wmsPorTipo('conferencia');
  const noPeriodo = (d, perfil) => { const dia = diaLocal(d); return dia >= desde && dia <= ate && dia >= desdeDoPerfil(perfil); };
  const linhas = [];
  const ordensNovas = new Set();
  for (const w of wms.values()) {
    if (!ORIGEM_WMS[w.perfil] || !noPeriodo(w.inicio, w.perfil)) continue;
    linhas.push({ ordem: w.ordem, inicio: w.inicio_txt, fim: w.termino_txt, conferente: w.colaborador, origem: ORIGEM_WMS[w.perfil] });
    ordensNovas.add(String(w.ordem));
  }
  for (const c of await cardsLojinha()) {
    if (ordensNovas.has(c.ordem) || !dentro(c.confIni || c.confFim, desde, ate)) continue;
    linhas.push({ ordem: c.ordem, inicio: c.confIni, fim: c.confFim, conferente: c.conferente, origem: 'LOJINHA' });
    ordensNovas.add(c.ordem);
  }
  // ordens do Orçamento/Lojinha que vieram pela tela também saem do Pipefy (separação marcou a ordem)
  const sepNovas = new Set((await periodosTela({ movimentos: 'pedidos_orcamento_movimentos', pedidos: 'pedidos_orcamento', status: 'separando', desde, ate })).map((p) => p.ordem));
  for (const x of await pipefyConferencia(desde, ate)) {
    const novo = String(x.inicio || '').slice(0, 10) >= TEMPOS_DESDE;
    if (ordensNovas.has(String(x.ordem)) || sepNovas.has(String(x.ordem)) || (novo && String(x.origem || '').toUpperCase() === 'COMERCIAL')) continue;
    linhas.push(x);
  }
  return linhas.sort(porInicio).map((x) => ({ ...x, ordem: ordemNum(x.ordem) }));
}
