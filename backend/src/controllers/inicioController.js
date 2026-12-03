// ============================================================
// controllers/inicioController.js — Tela Início (Boxer Operações)
// ============================================================
// GET /inicio/resumo — quantos cards cada tela tem (sem os arquivados) e o
// desempenho de quem está logado no topo (cada um vê o seu); só leitura.
// Cada número é calculado à parte: se um falhar, volta null e a tela mostra "—".
// ============================================================
import { query } from '../config/db.js';
import { lerConfigOrcamento } from './configOrcamentoController.js';
import { lerConfigLojinha } from './lojinhaController.js';
import { lerConfigCif } from './logisticaCifController.js';

const TZ = `'America/Sao_Paulo'`;
const DIA = (col) => `(${col} AT TIME ZONE ${TZ})::date`;
const HOJE = `(NOW() AT TIME ZONE ${TZ})::date`;
const seguro = (p) => p.catch(e => { console.error('[Início]', e.message); return null; });
const n = (v) => (v == null ? null : Number(v));
const ehConcluido = (nome) => /conclu|finaliz/i.test(String(nome || ''));

const ehLibFat = (nome) => /libera.*fatur/i.test(String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, ''));

// Contagem de cards por tela: igual para todo mundo (cache de 1 min)
let cacheTelas = null;
async function contarTelas(cOrc, cLoj, cCif) {
  if (cacheTelas && Date.now() - cacheTelas.em < 60000) return cacheTelas.dados;
  const arq = (cfg) => (cfg?.colunas || []).filter(c => c.arquivada).map(c => c.chave);
  const telas = {};
  const contar = async (chave, sql, params) => { const r = await seguro(query(sql, params)); telas[chave] = r ? n(r.rows[0]?.n) : null; };
  const quadros = (await seguro(query(`SELECT id FROM bx_quadros WHERE ativo`)))?.rows || [];
  await Promise.all([
    contar('orcamentos', `SELECT COUNT(*) AS n FROM pedidos_orcamento WHERE status <> 'cancelado' AND NOT (status = ANY($1::text[]))`, [arq(cOrc)]),
    contar('lojinha', `SELECT COUNT(*) AS n FROM lojinha_boxer_pedidos WHERE status <> 'garantia' AND NOT (status = ANY($1::text[]))`, [arq(cLoj)]),
    contar('logistica_cif', `SELECT COUNT(*) AS n FROM lojinha_boxer_pedidos WHERE cif_status IS NOT NULL AND cif_status <> '_excluido' AND NOT (cif_status = ANY($1::text[]))`, [arq(cCif)]),
    ...quadros.map(q => contar(`quadro_${q.id}`,
      `SELECT COUNT(*) AS n FROM bx_quadro_cards c WHERE c.quadro_id = $1 AND c.status <> '_encaminhado'
          AND NOT EXISTS (SELECT 1 FROM qd${Number(q.id)}_colunas k WHERE k.chave = c.status AND k.arquivada)`, [q.id])),
  ]);
  cacheTelas = { em: Date.now(), dados: telas };
  return telas;
}

// Colunas "Concluído" e "Liberação de faturamento" dos quadros criados ("<quadro>:<chave>")
async function colunasQuadros() {
  const quadros = (await seguro(query(`SELECT id FROM bx_quadros WHERE ativo`)))?.rows || [];
  const fim = [], fat = [];
  await Promise.all(quadros.map(async (q) => {
    const r = await seguro(query(`SELECT chave, nome FROM qd${Number(q.id)}_colunas WHERE ativo`));
    for (const c of r?.rows || []) {
      if (ehConcluido(c.nome)) fim.push(`${q.id}:${c.chave}`);
      if (ehLibFat(c.nome)) fat.push(`${q.id}:${c.chave}`);
    }
  }));
  return { fim, fat };
}

// GET /inicio/resumo — desempenho de quem está logado (03/12/2026, pedido do Dhiefferton: "cada
// colaborador vê o seu"). O admin pode ver o de outra pessoa com ?usuario=<id>.
// Conta pelo histórico das telas (Orçamentos, Lojinha, Garantia e telas criadas) onde a ação foi
// feita por essa pessoa; o que o sistema faz sozinho não entra.
export async function resumoInicio(req, res, next) {
  try {
    const admin = req.usuario?.perfil === 'admin';
    const pedido = parseInt(req.query.usuario, 10);
    const uid = admin && Number.isSafeInteger(pedido) && pedido > 0 ? pedido : Number(req.usuario?.id);
    const [cOrc, cLoj, cCif] = await Promise.all([seguro(lerConfigOrcamento()), seguro(lerConfigLojinha()), seguro(lerConfigCif())]);
    const fim = (cfg) => (cfg?.colunas || []).filter(c => ehConcluido(c.nome)).map(c => c.chave);
    const fat = (cfg) => (cfg?.colunas || []).filter(c => ehLibFat(c.nome)).map(c => c.chave);
    const [telas, qd] = await Promise.all([contarTelas(cOrc, cLoj, cCif), colunasQuadros()]);

    // Histórico da pessoa nos últimos 60 dias, das três tabelas, num formato só
    const MOVS = `WITH movs AS (
        SELECT 'orc' AS t, pedido_id::text AS card, tipo, de_status, para_status, criado_em, detalhes FROM pedidos_orcamento_movimentos
         WHERE usuario_id = $1 AND criado_em >= NOW() - INTERVAL '60 days'
        UNION ALL
        SELECT CASE WHEN tipo = 'cif_movido' THEN 'cif' ELSE 'loj' END, pedido_id::text, tipo, de_status, para_status, criado_em, detalhes FROM loj_movimentos
         WHERE usuario_id = $1 AND criado_em >= NOW() - INTERVAL '60 days'
        UNION ALL
        SELECT 'qd', quadro_id || ':' || pedido_id, tipo, quadro_id || ':' || de_status, quadro_id || ':' || para_status, criado_em, detalhes FROM bx_quadro_movimentos
         WHERE usuario_id = $1 AND criado_em >= NOW() - INTERVAL '60 days'
      ),
      mov AS (SELECT * FROM movs WHERE de_status IS NOT NULL AND para_status IS NOT NULL AND de_status <> para_status),
      chegou AS (SELECT * FROM mov WHERE (t = 'orc' AND para_status = ANY($2::text[])) OR (t = 'loj' AND para_status = ANY($3::text[]))
                                    OR (t = 'cif' AND para_status = ANY($4::text[])) OR (t = 'qd' AND para_status = ANY($5::text[]))),
      liberou AS (SELECT * FROM mov WHERE (t = 'orc' AND para_status = ANY($6::text[])) OR (t = 'loj' AND para_status = ANY($7::text[]))
                                    OR (t = 'cif' AND para_status = ANY($8::text[])) OR (t = 'qd' AND para_status = ANY($9::text[])))
      SELECT
        (SELECT COUNT(*) FROM mov WHERE ${DIA('criado_em')} = ${HOJE}) AS movidos_hoje,
        (SELECT COUNT(*) FROM mov WHERE ${DIA('criado_em')} = ${HOJE} - 1) AS movidos_ontem,
        (SELECT COUNT(DISTINCT t || card) FROM chegou WHERE criado_em >= NOW() - INTERVAL '7 days') AS concluidos_semana,
        (SELECT COUNT(DISTINCT t || card) FROM chegou WHERE criado_em >= NOW() - INTERVAL '14 days' AND criado_em < NOW() - INTERVAL '7 days') AS concluidos_anterior,
        (SELECT COUNT(*) FROM movs WHERE tipo = 'campos_editados' AND ${DIA('criado_em')} = ${HOJE}) AS campos_hoje,
        (SELECT COUNT(*) FROM movs WHERE tipo = 'campos_editados' AND ${DIA('criado_em')} = ${HOJE} - 1) AS campos_ontem,
        (SELECT COUNT(DISTINCT t || card) FROM liberou WHERE date_trunc('month', criado_em AT TIME ZONE ${TZ}) = date_trunc('month', NOW() AT TIME ZONE ${TZ})) AS faturamento_mes,
        (SELECT COUNT(DISTINCT t || card) FILTER (WHERE t = 'orc') FROM liberou WHERE date_trunc('month', criado_em AT TIME ZONE ${TZ}) = date_trunc('month', NOW() AT TIME ZONE ${TZ})) AS faturamento_orcamento,
        (SELECT COUNT(*)::numeric / 30 FROM mov WHERE criado_em >= NOW() - INTERVAL '30 days') AS media_dia,
        (SELECT COUNT(*)::numeric / 30 FROM mov WHERE criado_em >= NOW() - INTERVAL '60 days' AND criado_em < NOW() - INTERVAL '30 days') AS media_dia_anterior`;

    let prod = {};
    if (Number.isSafeInteger(uid) && uid > 0) {
      const r = await seguro(query(MOVS, [uid, fim(cOrc), fim(cLoj), fim(cCif), qd.fim, fat(cOrc), fat(cLoj), fat(cCif), qd.fat]));
      const x = r?.rows[0];
      if (x) {
        const um = (v) => (v == null ? null : Math.round(Number(v) * 10) / 10);
        prod = {
          movidos_hoje: n(x.movidos_hoje), movidos_ontem: n(x.movidos_ontem),
          concluidos_semana: n(x.concluidos_semana), concluidos_anterior: n(x.concluidos_anterior),
          campos_hoje: n(x.campos_hoje), campos_ontem: n(x.campos_ontem),
          faturamento_mes: n(x.faturamento_mes), faturamento_orcamento: n(x.faturamento_orcamento),
          media_dia: um(x.media_dia), media_dia_anterior: um(x.media_dia_anterior),
        };
      }
    }

    // Admin: lista de quem tem histórico nos últimos 60 dias (para escolher de quem ver)
    let pessoas;
    if (admin) {
      const r = await seguro(query(`SELECT usuario_id AS id, MAX(usuario_nome) AS nome FROM (
          SELECT usuario_id, usuario_nome FROM pedidos_orcamento_movimentos WHERE usuario_id IS NOT NULL AND criado_em >= NOW() - INTERVAL '60 days'
          UNION ALL SELECT usuario_id, usuario_nome FROM loj_movimentos WHERE usuario_id IS NOT NULL AND criado_em >= NOW() - INTERVAL '60 days'
          UNION ALL SELECT usuario_id, usuario_nome FROM bx_quadro_movimentos WHERE usuario_id IS NOT NULL AND criado_em >= NOW() - INTERVAL '60 days'
        ) x GROUP BY usuario_id ORDER BY 2`));
      pessoas = (r?.rows || []).map(p => ({ id: Number(p.id), nome: p.nome || `#${p.id}` }));
    }
    res.json({ telas, produtividade: prod, usuario_id: uid || null, pessoas });
  } catch (err) { next(err); }
}

// GET /inicio/busca?q= — procura card em todas as telas (cliente, CPF/CNPJ, NS, pedido, pedido de venda, NF, título)
export async function buscaInicio(req, res, next) {
  try {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) return res.json({ resultados: [] });
    const like = `%${q}%`;
    const dig = q.replace(/\D/g, '');
    const doc = dig.length >= 3 ? `%${dig}%` : '___nada___';
    const [orc, loj, qd] = await Promise.all([
      seguro(query(`SELECT id, cliente_nome, ns_entrada, zen_venda_numero, zen_nf_numero, status FROM pedidos_orcamento
         WHERE status <> 'cancelado' AND (cliente_nome ILIKE $1 OR referencia ILIKE $1 OR ns_entrada::text ILIKE $1 OR zen_venda_numero ILIKE $1
           OR zen_nf_numero ILIKE $1 OR pipefy_card_id::text ILIKE $1 OR regexp_replace(COALESCE(cliente_cnpj, ''), '[^0-9]', '', 'g') LIKE $2)
         ORDER BY id DESC LIMIT 8`, [like, doc])),
      seguro(query(`SELECT id, numero_pedido, cliente_nome, zen_venda_numero, zen_nf_numero, cif_status FROM lojinha_boxer_pedidos
         WHERE numero_pedido ILIKE $1 OR cliente_nome ILIKE $1 OR zen_venda_numero ILIKE $1 OR zen_nf_numero ILIKE $1
           OR regexp_replace(COALESCE(documento, ''), '[^0-9]', '', 'g') LIKE $2
         ORDER BY id DESC LIMIT 8`, [like, doc])),
      seguro(query(`SELECT c.id, c.titulo, c.quadro_id, q.nome FROM bx_quadro_cards c JOIN bx_quadros q ON q.id = c.quadro_id
         WHERE q.ativo AND (c.titulo ILIKE $1 OR c.valores::text ILIKE $1 OR COALESCE(c.origem_dados::text, '') ILIKE $1)
         ORDER BY c.id DESC LIMIT 8`, [like])),
    ]);
    const r = [];
    for (const p of orc?.rows || []) r.push({ tela: 'orcamentos', rota: '/pedidos-orcamento', busca: q, titulo: p.cliente_nome || `Orçamento #${p.id}`,
      sub: ['Orçamentos', p.ns_entrada && `NS ${p.ns_entrada}`, p.zen_venda_numero && `PV ${p.zen_venda_numero}`, p.zen_nf_numero && `NF ${p.zen_nf_numero}`].filter(Boolean).join(' · ') });
    for (const p of loj?.rows || []) {
      r.push({ tela: 'lojinha', rota: '/lojinha', busca: q, titulo: `Pedido ${p.numero_pedido}${p.cliente_nome ? ` — ${p.cliente_nome}` : ''}`,
        sub: ['Lojinha Boxer', p.zen_venda_numero && `PV ${p.zen_venda_numero}`, p.zen_nf_numero && `NF ${p.zen_nf_numero}`].filter(Boolean).join(' · ') });
      if (p.cif_status) r.push({ tela: 'logistica_cif', rota: '/logistica-cif', busca: q, titulo: `Pedido ${p.numero_pedido}${p.cliente_nome ? ` — ${p.cliente_nome}` : ''}`, sub: 'Garantia' });
    }
    for (const c of qd?.rows || []) r.push({ tela: `quadro_${c.quadro_id}`, rota: `/quadro/${c.quadro_id}`, busca: q, titulo: c.titulo, sub: c.nome });
    res.json({ resultados: r });
  } catch (err) { next(err); }
}
