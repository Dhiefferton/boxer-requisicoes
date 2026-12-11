// ============================================================
// controllers/agendaController.js — Agenda Boxer (tarefas + compromissos)
// ============================================================
// Uso opcional, para todos com login. Cada pessoa vê SÓ:
//   tarefas que criou, que estão com ela (responsável) ou que foram compartilhadas com ela;
//   compromissos que criou ou para os quais foi convidada.
// Redirecionar = trocar o responsável (com recado); fica no histórico da tarefa.
// Avisos (tarefa recebida, convite) vão para o sino do sistema (notificacoesController).
// ============================================================
import { query, transaction } from '../config/db.js';
import { avisar } from './notificacoesController.js';

const STATUS = ['a_fazer', 'andamento', 'aguardando', 'concluido'];
const NOME_STATUS = { a_fazer: 'A fazer', andamento: 'Em andamento', aguardando: 'Aguardando', concluido: 'Concluído' };
const PRIORIDADES = ['baixa', 'media', 'alta', 'urgente'];
const MAX_ANEXO = 2.5 * 1024 * 1024;
const limpar = (v, max) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);
const idsValidos = (l) => [...new Set((Array.isArray(l) ? l : []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 50);
const dataOuNull = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };

let estrutura = null;
export function garantirAgenda() {
  return (estrutura ||= query(`
    CREATE TABLE IF NOT EXISTS agenda_tarefas (
      id            SERIAL PRIMARY KEY,
      titulo        VARCHAR(200) NOT NULL,
      descricao     TEXT,
      status        VARCHAR(20)  NOT NULL DEFAULT 'a_fazer',
      prioridade    VARCHAR(20)  NOT NULL DEFAULT 'media',
      prazo         TIMESTAMPTZ,
      checklist     JSONB        NOT NULL DEFAULT '[]'::jsonb,
      criado_por    INTEGER      NOT NULL,
      responsavel_id INTEGER     NOT NULL,
      ordem         DOUBLE PRECISION NOT NULL DEFAULT 0,
      concluido_em  TIMESTAMPTZ,
      excluido      BOOLEAN      NOT NULL DEFAULT FALSE,
      criado_em     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
      atualizado_em TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_agenda_tarefas_resp ON agenda_tarefas (responsavel_id) WHERE NOT excluido;
    CREATE INDEX IF NOT EXISTS idx_agenda_tarefas_criador ON agenda_tarefas (criado_por) WHERE NOT excluido;
    CREATE TABLE IF NOT EXISTS agenda_tarefa_pessoas (
      tarefa_id  INTEGER NOT NULL,
      usuario_id INTEGER NOT NULL,
      PRIMARY KEY (tarefa_id, usuario_id)
    );
    CREATE INDEX IF NOT EXISTS idx_agenda_tarefa_pessoas_u ON agenda_tarefa_pessoas (usuario_id);
    CREATE TABLE IF NOT EXISTS agenda_tarefa_eventos (
      id           SERIAL PRIMARY KEY,
      tarefa_id    INTEGER NOT NULL,
      tipo         VARCHAR(30) NOT NULL,
      texto        TEXT,
      detalhes     JSONB,
      usuario_id   INTEGER,
      usuario_nome VARCHAR(150),
      criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_agenda_eventos_tarefa ON agenda_tarefa_eventos (tarefa_id);
    CREATE TABLE IF NOT EXISTS agenda_anexos (
      id         SERIAL PRIMARY KEY,
      tarefa_id  INTEGER NOT NULL,
      nome       VARCHAR(200),
      mime       VARCHAR(120),
      conteudo   BYTEA NOT NULL,
      tamanho    INTEGER,
      usuario_id INTEGER,
      usuario_nome VARCHAR(150),
      criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_agenda_anexos_tarefa ON agenda_anexos (tarefa_id);
    CREATE TABLE IF NOT EXISTS agenda_compromissos (
      id            SERIAL PRIMARY KEY,
      titulo        VARCHAR(200) NOT NULL,
      descricao     TEXT,
      local         VARCHAR(300),
      inicio        TIMESTAMPTZ NOT NULL,
      fim           TIMESTAMPTZ NOT NULL,
      dia_inteiro   BOOLEAN NOT NULL DEFAULT FALSE,
      criado_por    INTEGER NOT NULL,
      excluido      BOOLEAN NOT NULL DEFAULT FALSE,
      criado_em     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_agenda_compromissos_inicio ON agenda_compromissos (inicio) WHERE NOT excluido;
    CREATE TABLE IF NOT EXISTS agenda_compromisso_pessoas (
      compromisso_id INTEGER NOT NULL,
      usuario_id     INTEGER NOT NULL,
      PRIMARY KEY (compromisso_id, usuario_id)
    );
    CREATE INDEX IF NOT EXISTS idx_agenda_comp_pessoas_u ON agenda_compromisso_pessoas (usuario_id);`)
    .catch(e => { estrutura = null; throw e; }));
}

// Quem pode ver a tarefa: criador, responsável ou compartilhado
const VISIVEL = `(t.criado_por = $1 OR t.responsavel_id = $1 OR EXISTS (SELECT 1 FROM agenda_tarefa_pessoas p WHERE p.tarefa_id = t.id AND p.usuario_id = $1))`;
const SELECT_TAREFA = `
  SELECT t.id, t.titulo, t.descricao, t.status, t.prioridade, t.prazo, t.checklist, t.criado_por, t.responsavel_id, t.ordem,
         t.concluido_em, t.criado_em, t.atualizado_em,
         uc.nome AS criado_por_nome, ur.nome AS responsavel_nome,
         COALESCE((SELECT json_agg(json_build_object('id', u.id, 'nome', u.nome) ORDER BY u.nome)
                     FROM agenda_tarefa_pessoas p JOIN usuarios u ON u.id = p.usuario_id WHERE p.tarefa_id = t.id), '[]'::json) AS pessoas,
         (SELECT COUNT(*)::int FROM agenda_anexos a WHERE a.tarefa_id = t.id) AS anexos,
         (SELECT COUNT(*)::int FROM agenda_tarefa_eventos e WHERE e.tarefa_id = t.id AND e.tipo = 'comentario') AS comentarios
    FROM agenda_tarefas t
    LEFT JOIN usuarios uc ON uc.id = t.criado_por
    LEFT JOIN usuarios ur ON ur.id = t.responsavel_id`;

async function tarefaVisivel(id, usuarioId) {
  return (await query(`${SELECT_TAREFA} WHERE t.id = $2 AND NOT t.excluido AND ${VISIVEL}`, [usuarioId, parseInt(id) || 0])).rows[0] || null;
}
const evento = (tarefaId, tipo, usuario, texto = null, detalhes = null, cli = null) =>
  (cli || { query }).query(`INSERT INTO agenda_tarefa_eventos (tarefa_id, tipo, texto, detalhes, usuario_id, usuario_nome) VALUES ($1,$2,$3,$4::jsonb,$5,$6)`,
    [tarefaId, tipo, texto, detalhes ? JSON.stringify(detalhes) : null, usuario?.id || null, usuario?.nome || null]);
async function usuariosAtivos(ids) {
  if (!ids.length) return [];
  return (await query(`SELECT id, nome FROM usuarios WHERE id = ANY($1::int[]) AND ativo`, [ids])).rows;
}
function normChecklist(l) {
  return (Array.isArray(l) ? l : []).slice(0, 100).map((c, i) => ({
    id: limpar(c?.id, 40) || `c${Date.now().toString(36)}${i}`, texto: limpar(c?.texto, 300), feito: !!c?.feito,
  })).filter(c => c.texto);
}

// GET /agenda/usuarios — todos com login (para responsável / compartilhar / convidar)
export async function listarUsuariosAgenda(req, res, next) {
  try {
    const r = await query(`SELECT u.id, u.nome, d.nome AS departamento FROM usuarios u LEFT JOIN departamentos d ON d.id = u.departamento_id
                            WHERE u.ativo ORDER BY u.nome`);
    res.json({ usuarios: r.rows });
  } catch (err) { next(err); }
}

// GET /agenda/tarefas?filtro=todas|minhas|compartilhadas|enviadas
export async function listarTarefas(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario.id;
    const filtro = String(req.query.filtro || 'todas');
    const extra = filtro === 'minhas' ? 'AND t.responsavel_id = $1'
      : filtro === 'compartilhadas' ? 'AND t.responsavel_id <> $1 AND t.criado_por <> $1'
      : filtro === 'enviadas' ? 'AND t.criado_por = $1 AND t.responsavel_id <> $1' : '';
    // Concluídas: só as dos últimos 30 dias no quadro
    const r = await query(`${SELECT_TAREFA} WHERE NOT t.excluido AND ${VISIVEL} ${extra}
        AND (t.status <> 'concluido' OR t.concluido_em > NOW() - INTERVAL '30 days')
      ORDER BY t.ordem, t.prazo NULLS LAST, t.id DESC LIMIT 500`, [eu]);
    res.json({ tarefas: r.rows });
  } catch (err) { next(err); }
}

// GET /agenda/tarefas/:id — com histórico, comentários e anexos
export async function verTarefa(req, res, next) {
  try {
    await garantirAgenda();
    const t = await tarefaVisivel(req.params.id, req.usuario.id);
    if (!t) return res.status(404).json({ erro: 'Tarefa não encontrada (ou não está compartilhada com você).' });
    const [ev, an] = await Promise.all([
      query(`SELECT id, tipo, texto, detalhes, usuario_id, usuario_nome, criado_em FROM agenda_tarefa_eventos WHERE tarefa_id = $1 ORDER BY criado_em, id`, [t.id]),
      query(`SELECT id, nome, mime, tamanho, usuario_nome, criado_em FROM agenda_anexos WHERE tarefa_id = $1 ORDER BY id`, [t.id]),
    ]);
    res.json({ tarefa: t, eventos: ev.rows, anexos: an.rows });
  } catch (err) { next(err); }
}

// POST /agenda/tarefas { titulo, descricao, prioridade, prazo, responsavel_id, pessoas[], checklist[] }
export async function criarTarefa(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const titulo = limpar(req.body?.titulo, 200);
    if (!titulo) return res.status(400).json({ erro: 'Dê um título para a tarefa.' });
    const prioridade = PRIORIDADES.includes(req.body?.prioridade) ? req.body.prioridade : 'media';
    const respId = Number(req.body?.responsavel_id) || eu.id;
    const [resp] = await usuariosAtivos([respId]);
    if (!resp) return res.status(400).json({ erro: 'Responsável não encontrado.' });
    const pessoas = (await usuariosAtivos(idsValidos(req.body?.pessoas))).filter(u => u.id !== respId && u.id !== eu.id);
    const t = await transaction(async (cli) => {
      const r = await cli.query(
        `INSERT INTO agenda_tarefas (titulo, descricao, prioridade, prazo, checklist, criado_por, responsavel_id, ordem)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7, EXTRACT(EPOCH FROM NOW())) RETURNING id`,
        [titulo, limpar(req.body?.descricao, 10000) || null, prioridade, dataOuNull(req.body?.prazo), JSON.stringify(normChecklist(req.body?.checklist)), eu.id, respId]);
      const id = r.rows[0].id;
      for (const p of pessoas) await cli.query(`INSERT INTO agenda_tarefa_pessoas (tarefa_id, usuario_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [id, p.id]);
      await evento(id, 'criada', eu, respId !== eu.id ? `Criou a tarefa e enviou para ${resp.nome}` : 'Criou a tarefa', null, cli);
      return id;
    });
    if (respId !== eu.id) await avisar(respId, { tipo: 'tarefa', titulo: `Nova tarefa de ${eu.nome}`, texto: titulo, link: `/agenda?tarefa=${t}` });
    for (const p of pessoas) await avisar(p.id, { tipo: 'tarefa', titulo: `${eu.nome} compartilhou uma tarefa com você`, texto: titulo, link: `/agenda?tarefa=${t}` });
    res.status(201).json({ tarefa: await tarefaVisivel(t, eu.id) });
  } catch (err) { next(err); }
}

// PATCH /agenda/tarefas/:id { titulo?, descricao?, status?, prioridade?, prazo?, checklist?, pessoas?, ordem? }
export async function editarTarefa(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const t = await tarefaVisivel(req.params.id, eu.id);
    if (!t) return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    const b = req.body || {};
    const sets = []; const vals = [t.id]; const mudou = [];
    const por = (col, v, rotulo, cast = '') => { vals.push(v); sets.push(`${col} = $${vals.length}${cast}`); if (rotulo) mudou.push(rotulo); };
    if (b.titulo !== undefined) { const v = limpar(b.titulo, 200); if (!v) return res.status(400).json({ erro: 'O título não pode ficar vazio.' }); if (v !== t.titulo) por('titulo', v, 'título'); }
    if (b.descricao !== undefined && limpar(b.descricao, 10000) !== (t.descricao || '')) por('descricao', limpar(b.descricao, 10000) || null, 'descrição');
    if (b.prioridade !== undefined && PRIORIDADES.includes(b.prioridade) && b.prioridade !== t.prioridade) por('prioridade', b.prioridade, 'prioridade');
    if (b.prazo !== undefined) por('prazo', dataOuNull(b.prazo), 'prazo');
    if (b.checklist !== undefined) por('checklist', JSON.stringify(normChecklist(b.checklist)), null, '::jsonb');
    if (b.ordem !== undefined && Number.isFinite(Number(b.ordem))) por('ordem', Number(b.ordem), null);
    let novoStatus = null;
    if (b.status !== undefined && STATUS.includes(b.status) && b.status !== t.status) {
      novoStatus = b.status;
      por('status', b.status, null);
      sets.push(b.status === 'concluido' ? 'concluido_em = NOW()' : 'concluido_em = NULL');
    }
    if (sets.length) {
      sets.push('atualizado_em = NOW()');
      await query(`UPDATE agenda_tarefas SET ${sets.join(', ')} WHERE id = $1`, vals);
    }
    if (novoStatus) {
      await evento(t.id, 'status', eu, `Moveu de "${NOME_STATUS[t.status]}" para "${NOME_STATUS[novoStatus]}"`, { de: t.status, para: novoStatus });
      if (novoStatus === 'concluido' && t.criado_por !== eu.id) {
        await avisar(t.criado_por, { tipo: 'tarefa', titulo: `${eu.nome} concluiu uma tarefa`, texto: t.titulo, link: `/agenda?tarefa=${t.id}` });
      }
    }
    if (mudou.length) await evento(t.id, 'editada', eu, `Alterou ${mudou.join(', ')}`);
    // Compartilhar: lista nova de pessoas (só quem criou ou o responsável mudam)
    if (Array.isArray(b.pessoas) && (t.criado_por === eu.id || t.responsavel_id === eu.id)) {
      const novas = (await usuariosAtivos(idsValidos(b.pessoas))).filter(u => u.id !== t.responsavel_id);
      const antes = new Set((t.pessoas || []).map(p => p.id));
      const depois = new Set(novas.map(p => p.id));
      const entram = novas.filter(p => !antes.has(p.id));
      const saem = (t.pessoas || []).filter(p => !depois.has(p.id));
      if (entram.length || saem.length) {
        await query(`DELETE FROM agenda_tarefa_pessoas WHERE tarefa_id = $1`, [t.id]);
        for (const p of novas) await query(`INSERT INTO agenda_tarefa_pessoas (tarefa_id, usuario_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [t.id, p.id]);
        await evento(t.id, 'compartilhada', eu, [entram.length && `Compartilhou com ${entram.map(p => p.nome).join(', ')}`, saem.length && `Tirou ${saem.map(p => p.nome).join(', ')}`].filter(Boolean).join(' · '));
        for (const p of entram) if (p.id !== eu.id) await avisar(p.id, { tipo: 'tarefa', titulo: `${eu.nome} compartilhou uma tarefa com você`, texto: t.titulo, link: `/agenda?tarefa=${t.id}` });
      }
    }
    res.json({ tarefa: await tarefaVisivel(t.id, eu.id) });
  } catch (err) { next(err); }
}

// POST /agenda/tarefas/:id/redirecionar { usuario_id, recado }
export async function redirecionarTarefa(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const t = await tarefaVisivel(req.params.id, eu.id);
    if (!t) return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    const [novo] = await usuariosAtivos([Number(req.body?.usuario_id)]);
    if (!novo) return res.status(400).json({ erro: 'Escolha para quem redirecionar.' });
    if (novo.id === t.responsavel_id) return res.status(400).json({ erro: `A tarefa já está com ${novo.nome}.` });
    const recado = limpar(req.body?.recado, 1000);
    await transaction(async (cli) => {
      await cli.query(`UPDATE agenda_tarefas SET responsavel_id = $2, atualizado_em = NOW() WHERE id = $1`, [t.id, novo.id]);
      // Quem passou a tarefa adiante continua vendo (fica compartilhada com ele)
      if (eu.id !== t.criado_por) await cli.query(`INSERT INTO agenda_tarefa_pessoas (tarefa_id, usuario_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [t.id, eu.id]);
      if (t.responsavel_id !== t.criado_por) await cli.query(`INSERT INTO agenda_tarefa_pessoas (tarefa_id, usuario_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [t.id, t.responsavel_id]);
      await cli.query(`DELETE FROM agenda_tarefa_pessoas WHERE tarefa_id = $1 AND usuario_id = $2`, [t.id, novo.id]);
      await evento(t.id, 'redirecionada', eu, `Redirecionou de ${t.responsavel_nome || '—'} para ${novo.nome}`, { de: t.responsavel_id, para: novo.id, recado: recado || null }, cli);
    });
    if (novo.id !== eu.id) await avisar(novo.id, { tipo: 'tarefa', titulo: `${eu.nome} redirecionou uma tarefa para você`, texto: recado ? `${t.titulo} — "${recado}"` : t.titulo, link: `/agenda?tarefa=${t.id}` });
    res.json({ tarefa: await tarefaVisivel(t.id, eu.id) });
  } catch (err) { next(err); }
}

// POST /agenda/tarefas/:id/comentarios { texto }
export async function comentarTarefa(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const t = await tarefaVisivel(req.params.id, eu.id);
    if (!t) return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    const texto = limpar(req.body?.texto, 4000);
    if (!texto) return res.status(400).json({ erro: 'Escreva o comentário.' });
    await evento(t.id, 'comentario', eu, texto);
    const avisados = new Set([t.criado_por, t.responsavel_id, ...(t.pessoas || []).map(p => p.id)]);
    avisados.delete(eu.id);
    for (const uid of avisados) await avisar(uid, { tipo: 'tarefa', titulo: `${eu.nome} comentou numa tarefa`, texto: `${t.titulo}: ${texto.slice(0, 140)}`, link: `/agenda?tarefa=${t.id}` });
    res.status(201).json({ ok: true });
  } catch (err) { next(err); }
}

// POST /agenda/tarefas/:id/anexos { nome, arquivo: dataURL }
export async function anexarTarefa(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const t = await tarefaVisivel(req.params.id, eu.id);
    if (!t) return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    const m = String(req.body?.arquivo || '').match(/^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/s);
    if (!m) return res.status(400).json({ erro: 'Arquivo inválido.' });
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > MAX_ANEXO) return res.status(400).json({ erro: 'O arquivo pode ter até 2,5 MB.' });
    const nome = limpar(req.body?.nome, 200).replace(/[\r\n"\\/]/g, ' ') || 'arquivo';
    await query(`INSERT INTO agenda_anexos (tarefa_id, nome, mime, conteudo, tamanho, usuario_id, usuario_nome) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [t.id, nome, m[1].slice(0, 120), buf, buf.length, eu.id, eu.nome]);
    await evento(t.id, 'anexo', eu, `Anexou "${nome}"`);
    res.status(201).json({ ok: true });
  } catch (err) { next(err); }
}

// GET /agenda/anexos/:id — o arquivo (só quem vê a tarefa)
export async function baixarAnexoAgenda(req, res, next) {
  try {
    await garantirAgenda();
    const a = (await query(`SELECT a.* FROM agenda_anexos a JOIN agenda_tarefas t ON t.id = a.tarefa_id
                              WHERE a.id = $2 AND NOT t.excluido AND ${VISIVEL}`, [req.usuario.id, parseInt(req.params.id) || 0])).rows[0];
    if (!a) return res.status(404).json({ erro: 'Anexo não encontrado.' });
    res.set('Content-Type', a.mime || 'application/octet-stream');
    res.set('Content-Disposition', `attachment; filename="${encodeURIComponent(a.nome || 'arquivo')}"`);
    res.send(a.conteudo);
  } catch (err) { next(err); }
}

// DELETE /agenda/anexos/:id — quem anexou ou quem criou a tarefa
export async function excluirAnexoAgenda(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const a = (await query(`SELECT a.id, a.nome, a.tarefa_id, a.usuario_id, t.criado_por FROM agenda_anexos a JOIN agenda_tarefas t ON t.id = a.tarefa_id
                              WHERE a.id = $2 AND NOT t.excluido AND ${VISIVEL}`, [eu.id, parseInt(req.params.id) || 0])).rows[0];
    if (!a) return res.status(404).json({ erro: 'Anexo não encontrado.' });
    if (a.usuario_id !== eu.id && a.criado_por !== eu.id) return res.status(403).json({ erro: 'Só quem anexou ou quem criou a tarefa exclui o anexo.' });
    await query(`DELETE FROM agenda_anexos WHERE id = $1`, [a.id]);
    await evento(a.tarefa_id, 'anexo', eu, `Excluiu o anexo "${a.nome}"`);
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// DELETE /agenda/tarefas/:id — só quem criou (fica marcada como excluída, não some do banco)
export async function excluirTarefa(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const t = await tarefaVisivel(req.params.id, eu.id);
    if (!t) return res.status(404).json({ erro: 'Tarefa não encontrada.' });
    if (t.criado_por !== eu.id) return res.status(403).json({ erro: 'Só quem criou a tarefa pode excluir.' });
    await query(`UPDATE agenda_tarefas SET excluido = TRUE, atualizado_em = NOW() WHERE id = $1`, [t.id]);
    await evento(t.id, 'excluida', eu, 'Excluiu a tarefa');
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// ── Compromissos / reuniões ──
const SELECT_COMP = `
  SELECT c.id, c.titulo, c.descricao, c.local, c.inicio, c.fim, c.dia_inteiro, c.criado_por, u.nome AS criado_por_nome,
         COALESCE((SELECT json_agg(json_build_object('id', x.id, 'nome', x.nome) ORDER BY x.nome)
                     FROM agenda_compromisso_pessoas p JOIN usuarios x ON x.id = p.usuario_id WHERE p.compromisso_id = c.id), '[]'::json) AS pessoas
    FROM agenda_compromissos c LEFT JOIN usuarios u ON u.id = c.criado_por`;
const VISIVEL_COMP = `(c.criado_por = $1 OR EXISTS (SELECT 1 FROM agenda_compromisso_pessoas p WHERE p.compromisso_id = c.id AND p.usuario_id = $1))`;

// GET /agenda/compromissos?de=ISO&ate=ISO — compromissos + prazos das tarefas no período
export async function listarCompromissos(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario.id;
    const de = dataOuNull(req.query.de) || new Date(Date.now() - 7 * 864e5).toISOString();
    const ate = dataOuNull(req.query.ate) || new Date(Date.now() + 35 * 864e5).toISOString();
    const [c, t] = await Promise.all([
      query(`${SELECT_COMP} WHERE NOT c.excluido AND ${VISIVEL_COMP} AND c.fim >= $2 AND c.inicio <= $3 ORDER BY c.inicio LIMIT 1000`, [eu, de, ate]),
      query(`SELECT t.id, t.titulo, t.prazo, t.status, t.prioridade, ur.nome AS responsavel_nome FROM agenda_tarefas t
               LEFT JOIN usuarios ur ON ur.id = t.responsavel_id
              WHERE NOT t.excluido AND ${VISIVEL} AND t.prazo BETWEEN $2 AND $3 ORDER BY t.prazo LIMIT 1000`, [eu, de, ate]),
    ]);
    res.json({ compromissos: c.rows, prazos: t.rows });
  } catch (err) { next(err); }
}

function lerCompromisso(b) {
  const titulo = limpar(b?.titulo, 200);
  const inicio = dataOuNull(b?.inicio);
  let fim = dataOuNull(b?.fim) || inicio;
  if (!titulo) return { erro: 'Dê um título para o compromisso.' };
  if (!inicio) return { erro: 'Informe a data e a hora de início.' };
  if (new Date(fim) < new Date(inicio)) fim = inicio;
  return { titulo, inicio, fim, descricao: limpar(b?.descricao, 5000) || null, local: limpar(b?.local, 300) || null, dia_inteiro: !!b?.dia_inteiro };
}

// POST /agenda/compromissos { titulo, inicio, fim, dia_inteiro, local, descricao, pessoas[] }
export async function criarCompromisso(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const d = lerCompromisso(req.body);
    if (d.erro) return res.status(400).json({ erro: d.erro });
    const pessoas = (await usuariosAtivos(idsValidos(req.body?.pessoas))).filter(u => u.id !== eu.id);
    const id = await transaction(async (cli) => {
      const r = await cli.query(`INSERT INTO agenda_compromissos (titulo, descricao, local, inicio, fim, dia_inteiro, criado_por) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [d.titulo, d.descricao, d.local, d.inicio, d.fim, d.dia_inteiro, eu.id]);
      for (const p of pessoas) await cli.query(`INSERT INTO agenda_compromisso_pessoas (compromisso_id, usuario_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [r.rows[0].id, p.id]);
      return r.rows[0].id;
    });
    const quando = new Date(d.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: d.dia_inteiro ? undefined : 'short' });
    for (const p of pessoas) await avisar(p.id, { tipo: 'compromisso', titulo: `${eu.nome} convidou você: ${d.titulo}`, texto: `${quando}${d.local ? ` · ${d.local}` : ''}`, link: `/agenda?compromisso=${id}` });
    res.status(201).json({ compromisso: (await query(`${SELECT_COMP} WHERE c.id = $1`, [id])).rows[0] });
  } catch (err) { next(err); }
}

// PATCH /agenda/compromissos/:id — só quem criou
export async function editarCompromisso(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const c = (await query(`${SELECT_COMP} WHERE c.id = $2 AND NOT c.excluido AND ${VISIVEL_COMP}`, [eu.id, parseInt(req.params.id) || 0])).rows[0];
    if (!c) return res.status(404).json({ erro: 'Compromisso não encontrado.' });
    if (c.criado_por !== eu.id) return res.status(403).json({ erro: 'Só quem marcou o compromisso pode alterar.' });
    const d = lerCompromisso({ ...c, ...req.body });
    if (d.erro) return res.status(400).json({ erro: d.erro });
    await query(`UPDATE agenda_compromissos SET titulo=$2, descricao=$3, local=$4, inicio=$5, fim=$6, dia_inteiro=$7, atualizado_em=NOW() WHERE id=$1`,
      [c.id, d.titulo, d.descricao, d.local, d.inicio, d.fim, d.dia_inteiro]);
    if (Array.isArray(req.body?.pessoas)) {
      const novas = (await usuariosAtivos(idsValidos(req.body.pessoas))).filter(u => u.id !== eu.id);
      const antes = new Set((c.pessoas || []).map(p => p.id));
      await query(`DELETE FROM agenda_compromisso_pessoas WHERE compromisso_id = $1`, [c.id]);
      for (const p of novas) await query(`INSERT INTO agenda_compromisso_pessoas (compromisso_id, usuario_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [c.id, p.id]);
      for (const p of novas.filter(x => !antes.has(x.id))) await avisar(p.id, { tipo: 'compromisso', titulo: `${eu.nome} convidou você: ${d.titulo}`, texto: new Date(d.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }), link: `/agenda?compromisso=${c.id}` });
    }
    res.json({ compromisso: (await query(`${SELECT_COMP} WHERE c.id = $1`, [c.id])).rows[0] });
  } catch (err) { next(err); }
}

// DELETE /agenda/compromissos/:id — quem criou cancela; convidado só sai da lista
export async function excluirCompromisso(req, res, next) {
  try {
    await garantirAgenda();
    const eu = req.usuario;
    const c = (await query(`${SELECT_COMP} WHERE c.id = $2 AND NOT c.excluido AND ${VISIVEL_COMP}`, [eu.id, parseInt(req.params.id) || 0])).rows[0];
    if (!c) return res.status(404).json({ erro: 'Compromisso não encontrado.' });
    if (c.criado_por === eu.id) {
      await query(`UPDATE agenda_compromissos SET excluido = TRUE, atualizado_em = NOW() WHERE id = $1`, [c.id]);
      for (const p of c.pessoas || []) await avisar(p.id, { tipo: 'compromisso', titulo: `${eu.nome} cancelou: ${c.titulo}`, texto: new Date(c.inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }), link: '/agenda' });
      return res.json({ ok: true, cancelado: true });
    }
    await query(`DELETE FROM agenda_compromisso_pessoas WHERE compromisso_id = $1 AND usuario_id = $2`, [c.id, eu.id]);
    res.json({ ok: true, saiu: true });
  } catch (err) { next(err); }
}
