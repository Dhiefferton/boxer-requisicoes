// ============================================================
// controllers/notificacoesController.js — Sino: novidades do sistema + avisos pessoais
// ============================================================
// Novidade (usuario_id NULL): vem de data/novidades.js; o front mostra só para quem vê a tela.
// Aviso (usuario_id = pessoa): tarefa recebida, convite de reunião... (Agenda Boxer).
// Lidas: notificacoes_lidas (por pessoa). Tela nova: destaque por 7 dias desde que a novidade
// chegou ao banco (deploy).
// ============================================================
import { query } from '../config/db.js';
import { NOVIDADES } from '../data/novidades.js';

let estrutura = null;
let sincronizado = 0;
function garantir() {
  return (estrutura ||= query(`
    CREATE TABLE IF NOT EXISTS notificacoes (
      id         SERIAL PRIMARY KEY,
      chave      VARCHAR(120) UNIQUE,
      usuario_id INTEGER,
      tipo       VARCHAR(30) NOT NULL,
      tela       VARCHAR(60),
      titulo     VARCHAR(250) NOT NULL,
      texto      TEXT,
      como_usar  TEXT,
      link       VARCHAR(300),
      itens      JSONB,
      criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_notificacoes_usuario ON notificacoes (usuario_id, criado_em DESC);
    CREATE TABLE IF NOT EXISTS notificacoes_lidas (
      notificacao_id INTEGER NOT NULL,
      usuario_id     INTEGER NOT NULL,
      lida_em        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (notificacao_id, usuario_id)
    );`).catch(e => { estrutura = null; throw e; }));
}

// Copia as novidades do código para o banco (uma vez por instância a cada 10 min; não altera a data de quem já existe)
async function sincronizarNovidades() {
  if (Date.now() - sincronizado < 600000) return;
  await garantir();
  const linhas = NOVIDADES.map(n => ({ chave: n.chave, tipo: n.tipo || 'novidade', tela: n.tela || null, titulo: n.titulo, texto: n.texto || null,
    como_usar: n.como_usar || null, link: n.link || null, itens: n.itens ? JSON.stringify(n.itens) : null }));
  await query(`INSERT INTO notificacoes (chave, tipo, tela, titulo, texto, como_usar, link, itens)
               SELECT x.chave, x.tipo, x.tela, x.titulo, x.texto, x.como_usar, x.link, x.itens::jsonb
                 FROM jsonb_to_recordset($1::jsonb) AS x(chave text, tipo text, tela text, titulo text, texto text, como_usar text, link text, itens text)
               ON CONFLICT (chave) DO UPDATE SET tipo = EXCLUDED.tipo, tela = EXCLUDED.tela, titulo = EXCLUDED.titulo, texto = EXCLUDED.texto,
                 como_usar = EXCLUDED.como_usar, link = EXCLUDED.link, itens = EXCLUDED.itens`, [JSON.stringify(linhas)]);
  sincronizado = Date.now();
}

/** Aviso pessoal no sino. Nunca lança (aviso não pode derrubar a ação principal). */
export async function avisar(usuarioId, { tipo = 'aviso', titulo, texto = null, link = null, tela = null }) {
  try {
    if (!usuarioId || !titulo) return;
    await garantir();
    await query(`INSERT INTO notificacoes (usuario_id, tipo, tela, titulo, texto, link) VALUES ($1,$2,$3,$4,$5,$6)`,
      [usuarioId, tipo, tela, String(titulo).slice(0, 250), texto ? String(texto).slice(0, 2000) : null, link]);
  } catch (e) { console.error('[Notificações] avisar:', e.message); }
}

// GET /notificacoes — novidades (últimos 60 dias) + avisos da pessoa (últimos 30 dias), telas em destaque
export async function listarNotificacoes(req, res, next) {
  try {
    await sincronizarNovidades();
    const eu = req.usuario.id;
    const r = await query(`
      SELECT n.id, n.tipo, n.tela, n.titulo, n.texto, n.como_usar, n.link, n.itens, n.criado_em, (l.notificacao_id IS NOT NULL) AS lida,
             (n.usuario_id IS NULL) AS novidade
        FROM notificacoes n
        LEFT JOIN notificacoes_lidas l ON l.notificacao_id = n.id AND l.usuario_id = $1
       WHERE (n.usuario_id IS NULL AND n.criado_em > NOW() - INTERVAL '60 days')
          OR (n.usuario_id = $1 AND n.criado_em > NOW() - INTERVAL '30 days')
       ORDER BY n.criado_em DESC, n.id DESC LIMIT 100`, [eu]);
    const destaques = r.rows.filter(n => n.tipo === 'tela_nova' && new Date(n.criado_em) > new Date(Date.now() - 7 * 864e5))
      .map(n => ({ id: n.id, tela: n.tela, titulo: n.titulo, link: n.link, ate: new Date(new Date(n.criado_em).getTime() + 7 * 864e5).toISOString() }));
    res.json({ notificacoes: r.rows, destaques });
  } catch (err) { next(err); }
}

// POST /notificacoes/lidas { ids: [] | 'todas' }
export async function marcarLidas(req, res, next) {
  try {
    await garantir();
    const eu = req.usuario.id;
    if (req.body?.ids === 'todas') {
      await query(`INSERT INTO notificacoes_lidas (notificacao_id, usuario_id)
                   SELECT n.id, $1 FROM notificacoes n WHERE (n.usuario_id IS NULL OR n.usuario_id = $1) AND n.criado_em > NOW() - INTERVAL '60 days'
                   ON CONFLICT DO NOTHING`, [eu]);
    } else {
      const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(n => n > 0))].slice(0, 200);
      if (ids.length) {
        await query(`INSERT INTO notificacoes_lidas (notificacao_id, usuario_id)
                     SELECT n.id, $1 FROM notificacoes n WHERE n.id = ANY($2::int[]) AND (n.usuario_id IS NULL OR n.usuario_id = $1)
                     ON CONFLICT DO NOTHING`, [eu, ids]);
      }
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
}
