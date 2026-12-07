// ============================================================
// controllers/copiaPipefyController.js — Cópia única de um pipe do Pipefy (CRM BOXER SOLDAS)
// ============================================================
// 07/12/2026 (pedido do Dhiefferton): recriar o pipe "CRM BOXER SOLDAS" como tela do Boxer
// Operações e trazer TUDO numa leitura única da API do Pipefy (depois o Pipefy deixa de ser usado).
// Etapa 1 (este arquivo): tirar uma FOTO completa do pipe e guardar no banco, sem mexer em nada no
// Pipefy (só consultas). A montagem da tela e dos cards (etapa 2) trabalha só com a foto, sem voltar
// ao Pipefy.
//
// Foto = bx_pipefy_copias (estrutura: pipe, fases, campos, etiquetas, membros, condicionais,
// automações, e-mails, webhooks...) + bx_pipefy_copia_cards (cada card com valores, histórico de fases,
// comentários, anexos, responsáveis, etiquetas, conexões) + bx_pipefy_copia_registros (registros das
// databases (tabelas) ligadas aos campos de conexão).
//
// Roda em passos curtos (limite de tempo da Vercel): POST /iniciar e depois POST /:id/passo até
// "concluida". Cada passo guarda onde parou (cursor) — dá para continuar se cair no meio.
// As consultas são montadas só com campos que existem na API (lê o esquema antes), então um campo
// que o Pipefy não tiver não derruba a cópia.
// ============================================================
import { query } from '../config/db.js';
import { pipefyQueryPlanilhas } from '../integrations/pipefyService.js';

const pf = (q, v) => pipefyQueryPlanilhas(q, v); // só leitura (bloqueia mutation)
const LIMITE_MS = 7000;

let estrutura = null;
const garantir = () => (estrutura ||= query(`
  CREATE TABLE IF NOT EXISTS bx_pipefy_copias (
    id            SERIAL PRIMARY KEY,
    pipe_id       TEXT NOT NULL,
    pipe_nome     TEXT,
    etapa         TEXT NOT NULL DEFAULT 'estrutura',
    cursor        JSONB NOT NULL DEFAULT '{}'::jsonb,
    estrutura     JSONB NOT NULL DEFAULT '{}'::jsonb,
    erros         JSONB NOT NULL DEFAULT '[]'::jsonb,
    n_cards       INT NOT NULL DEFAULT 0,
    n_registros   INT NOT NULL DEFAULT 0,
    chamadas      INT NOT NULL DEFAULT 0,
    criado_por    TEXT,
    iniciado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    concluido_em  TIMESTAMPTZ
  );
  CREATE TABLE IF NOT EXISTS bx_pipefy_copia_cards (
    copia_id INT NOT NULL REFERENCES bx_pipefy_copias(id) ON DELETE CASCADE,
    card_id  TEXT NOT NULL,
    fase_id  TEXT,
    dados    JSONB NOT NULL,
    PRIMARY KEY (copia_id, card_id)
  );
  CREATE TABLE IF NOT EXISTS bx_pipefy_copia_registros (
    copia_id   INT NOT NULL REFERENCES bx_pipefy_copias(id) ON DELETE CASCADE,
    tabela_id  TEXT NOT NULL,
    registro_id TEXT NOT NULL,
    dados      JSONB NOT NULL,
    PRIMARY KEY (copia_id, tabela_id, registro_id)
  );`).catch(e => { estrutura = null; throw e; }));

// ── Esquema da API: só pede campos que existem ─────────────────
const cacheTipos = new Map();
async function camposDoTipo(tipo) {
  if (cacheTipos.has(tipo)) return cacheTipos.get(tipo);
  const d = await pf(`query($n:String!){ __type(name:$n){ fields { name args { name type { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } type { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } } }`, { n: tipo });
  const mapa = new Map((d?.__type?.fields || []).map(f => [f.name, f]));
  cacheTipos.set(tipo, mapa);
  return mapa;
}
// sel(tipo, ['id','name', ['phase', 'id name'], ...]) → só o que existe no tipo
async function sel(tipo, itens) {
  const mapa = await camposDoTipo(tipo);
  return itens.filter(i => mapa.has(Array.isArray(i) ? i[0] : i)).map(i => (Array.isArray(i) ? `${i[0]} { ${i[1]} }` : i)).join(' ');
}

// Tipo "de verdade" de um campo (tira NON_NULL/LIST)
function baseTipo(t) { let x = t; while (x && (x.kind === 'NON_NULL' || x.kind === 'LIST')) x = x.ofType; return x || {}; }
const cacheUniao = new Map();
async function tiposDaUniao(nome) {
  if (cacheUniao.has(nome)) return cacheUniao.get(nome);
  const d = await pf(`query($n:String!){ __type(name:$n){ possibleTypes { name } } }`, { n: nome });
  const l = (d?.__type?.possibleTypes || []).map(x => x.name);
  cacheUniao.set(nome, l);
  return l;
}
// Seleção automática: todos os campos simples do tipo e, até `prof` níveis, os objetos/uniões dentro dele.
// Pula campos que exigem argumento. Usada onde a API do Pipefy muda de forma entre versões.
async function selTudo(tipo, prof = 1, pular = []) {
  const mapa = await camposDoTipo(tipo);
  const partes = [];
  for (const [nome, f] of mapa) {
    if (pular.includes(nome)) continue;
    if ((f.args || []).some(a => a.type?.kind === 'NON_NULL')) continue;
    const b = baseTipo(f.type);
    if (b.kind === 'SCALAR' || b.kind === 'ENUM') { partes.push(nome); continue; }
    if (prof <= 0) continue;
    if (b.kind === 'OBJECT') {
      const dentro = await selTudo(b.name, prof - 1, pular);
      if (dentro) partes.push(`${nome} { ${dentro} }`);
    } else if (b.kind === 'UNION') {
      const frags = [];
      for (const t of await tiposDaUniao(b.name)) {
        const dentro = await selTudo(t, 0);
        if (dentro) frags.push(`... on ${t} { ${dentro} }`);
      }
      if (frags.length) partes.push(`${nome} { __typename ${frags.join(' ')} }`);
    }
  }
  return partes.join(' ');
}

// ── Peças das consultas ───────────────────────────────────────
async function selCampo() {
  const base = await sel('PhaseField', ['id', 'internal_id', 'uuid', 'label', 'type', 'description', 'help', 'required', 'editable',
    'options', 'is_multiple', 'minimal_view', 'custom_validation', 'index', 'index_name', 'synced_with_card', 'canConnectExisting',
    'canConnectMultiples', 'canCreateNewConnected', 'allChildrenMustBeDoneToFinishParent', 'allChildrenMustBeDoneToMoveParent',
    'childMustExistToMoveParent', 'childMustExistToFinishParent', 'unique', 'phase']);
  const mapa = await camposDoTipo('PhaseField');
  let repo = '';
  if (mapa.has('connectedRepo')) {
    const frags = [];
    for (const t of await tiposDaUniao(baseTipo(mapa.get('connectedRepo').type).name)) {
      const m = await camposDoTipo(t);
      const q = ['id', 'name'].filter(x => m.has(x)).join(' ');
      if (q) frags.push(`... on ${t} { ${q} }`);
    }
    if (frags.length) repo = ` connectedRepo { __typename ${frags.join(' ')} }`;
  }
  return base.replace(/\bphase\b/, 'phase { id name }') + repo;
}

async function lerEstrutura(pipeId, erros) {
  const est = {};
  const tentar = async (nome, fn) => { try { est[nome] = await fn(); } catch (e) { erros.push({ parte: nome, erro: e.message }); } };
  const campo = await selCampo();

  await tentar('pipe', async () => {
    const p = await sel('Pipe', ['id', 'uuid', 'name', 'description', 'icon', 'color', 'public', 'public_form', 'anyone_can_create_card',
      'only_admin_can_remove_cards', 'only_assignees_can_edit_cards', 'expiration_time_by_unit', 'expiration_unit', 'cards_count',
      'opened_cards_count', 'role', 'noun', 'emailAddress', 'create_card_label', 'title_field', 'organizationId', 'organization',
      'created_at', 'clone_from_id', 'subtitles']);
    const sp = p.replace(/\btitle_field\b/, 'title_field { id label }').replace(/\borganization\b/, 'organization { id name }')
      .replace(/\bsubtitles\b/, 'subtitles { id label }');
    return (await pf(`query($id:ID!){ pipe(id:$id){ ${sp} } }`, { id: pipeId }))?.pipe;
  });
  await tentar('fases', async () => {
    const f = await sel('Phase', ['id', 'name', 'description', 'done', 'lateness_time', 'sequentialId', 'color', 'index', 'cards_count',
      'can_receive_card_directly_from_draft', 'expiration_time', 'isDraft', 'cards_can_be_moved_to_phases', 'next_phase_ids', 'previous_phase_ids']);
    const sf = f.replace(/\bcards_can_be_moved_to_phases\b/, 'cards_can_be_moved_to_phases { id name }');
    return (await pf(`query($id:ID!){ pipe(id:$id){ phases { ${sf} fields { ${campo} } fieldConditions { id name } } } }`, { id: pipeId }).catch(async () =>
      pf(`query($id:ID!){ pipe(id:$id){ phases { ${sf} fields { ${campo} } } } }`, { id: pipeId })))?.pipe?.phases;
  });
  await tentar('formulario_inicial', async () => (await pf(`query($id:ID!){ pipe(id:$id){ start_form_fields { ${campo} } } }`, { id: pipeId }))?.pipe?.start_form_fields);
  await tentar('etiquetas', async () => (await pf(`query($id:ID!){ pipe(id:$id){ labels { id name color } } }`, { id: pipeId }))?.pipe?.labels);
  await tentar('membros', async () => (await pf(`query($id:ID!){ pipe(id:$id){ members { role_name user { id name email } } } }`, { id: pipeId }))?.pipe?.members);
  await tentar('condicionais', async () => {
    const d = await pf(`query($id:ID!){ pipe(id:$id){ fieldConditions { id name phase { id name }
      condition { id expressions_structure expressions { id structure_id field_address operation value } }
      actions { id actionId phaseField { id label } whenEvaluator } } } }`, { id: pipeId });
    return d?.pipe?.fieldConditions;
  });
  await tentar('webhooks', async () => (await pf(`query($id:ID!){ pipe(id:$id){ webhooks { id name url actions headers email } } }`, { id: pipeId }))?.pipe?.webhooks);
  await tentar('email_templates', async () => {
    const d = await pf(`query($id:ID!){ emailTemplates(repoId:$id, first:100){ edges { node { id name fromName fromEmail toEmail ccEmail bccEmail subject body timeZone } } } }`, { id: pipeId });
    return (d?.emailTemplates?.edges || []).map(e => e.node);
  });
  await tentar('relacoes', async () => {
    const m = await camposDoTipo('Pipe');
    const out = {};
    for (const nome of ['childrenRelations', 'parentsRelations']) {
      if (!m.has(nome)) continue;
      const q = await selTudo(baseTipo(m.get(nome).type).name, 1);
      out[nome] = (await pf(`query($id:ID!){ pipe(id:$id){ ${nome} { ${q} } } }`, { id: pipeId }))?.pipe?.[nome];
    }
    return out;
  });
  await tentar('automacoes', async () => {
    // Monta a chamada com os argumentos que a API de automações tiver nesta versão
    const orgId = est.pipe?.organizationId || est.pipe?.organization?.id;
    const qf = (await camposDoTipo('Query')).get('automations');
    if (!qf) throw new Error('A API não tem a consulta de automações.');
    const nomesArgs = (qf.args || []).map(x => x.name);
    const vars = {}, decl = [], uso = [];
    const add = (nome, tipoGql, valor) => { decl.push(`$${nome}:${tipoGql}`); uso.push(`${nome}:$${nome}`); vars[nome] = valor; };
    for (const x of qf.args || []) {
      const t = x.type?.kind === 'NON_NULL' ? `${baseTipo(x.type).name}!` : baseTipo(x.type).name;
      const ehLista = (x.type?.kind === 'LIST') || (x.type?.ofType?.kind === 'LIST');
      if (/organization/i.test(x.name)) add(x.name, t, orgId);
      else if (/repo/i.test(x.name) && ehLista) add(x.name, `[${baseTipo(x.type).name}]`, [pipeId]);
      else if (/repo/i.test(x.name)) add(x.name, t, pipeId);
      else if (/^first$/.test(x.name)) add(x.name, t, 500);
    }
    const tipoRet = baseTipo(qf.type).name;
    const mRet = await camposDoTipo(tipoRet);
    let corpo, ler;
    if (mRet.has('edges')) {
      const no = baseTipo((await camposDoTipo(baseTipo(mRet.get('edges').type).name)).get('node').type).name;
      corpo = `edges { node { ${await selTudo(no, 2)} } }`;
      ler = (d) => (d?.automations?.edges || []).map(e => e.node);
    } else {
      corpo = await selTudo(tipoRet, 2);
      ler = (d) => (Array.isArray(d?.automations) ? d.automations : [d?.automations].filter(Boolean));
    }
    const cab = `query${decl.length ? `(${decl.join(',')})` : ''}{ automations${uso.length ? `(${uso.join(',')})` : ''}`;
    let d, ultimo;
    // do mais completo ao mais simples ("Algo deu errado" do Pipefy costuma ser consulta pesada demais)
    const no = mRet.has('edges') ? baseTipo((await camposDoTipo(baseTipo(mRet.get('edges').type).name)).get('node').type).name : tipoRet;
    // campos de credencial (oauth, chaves, cabeçalhos) dão erro de permissão e não precisamos deles
    const SENSIVEIS = ['oauth2ClientData', 'authenticationKey', 'authenticationType', 'authenticationAddTo', 'hasAuthenticationValue', 'headers'];
    const corpos = mRet.has('edges')
      ? [`edges { node { ${await selTudo(no, 2, SENSIVEIS)} } }`, `edges { node { ${await selTudo(no, 1, SENSIVEIS)} } }`, `edges { node { ${await selTudo(no, 0)} } }`]
      : [await selTudo(tipoRet, 2, SENSIVEIS), await selTudo(tipoRet, 1, SENSIVEIS), await selTudo(tipoRet, 0)];
    const temPagina = mRet.has('pageInfo') && nomesArgs.includes('after');
    const tentativasErr = [];
    let usado = null;
    for (const cp of corpos) {
      try { d = await pf(`${cab} { ${cp} } }`.replace(/\{ edges/, temPagina ? '{ pageInfo { hasNextPage endCursor } edges' : '{ edges'), vars); usado = cp; ultimo = null; break; }
      catch (e) { ultimo = e; tentativasErr.push(String(e.message).slice(0, 120)); }
    }
    if (!d) throw new Error(`${ultimo?.message} (args: ${nomesArgs.join(',')}; tentativas: ${tentativasErr.join(' / ')})`);
    const lista = ler(d);
    // demais páginas
    if (temPagina) {
      if (!decl.some(x => x.startsWith('$after'))) { decl.push('$after:String'); uso.push('after:$after'); }
      const cab2 = `query(${decl.join(',')}){ automations(${uso.join(',')})`;
      let pg = d?.automations?.pageInfo;
      for (let i = 0; i < 20 && pg?.hasNextPage; i++) {
        const d2 = await pf(`${cab2} { pageInfo { hasNextPage endCursor } ${usado} } }`, { ...vars, after: pg.endCursor });
        lista.push(...ler(d2)); pg = d2?.automations?.pageInfo;
      }
    }
    // com repoId a API já filtra pelo pipe; sem ele, fica só o que cita o pipe
    const filtrou = nomesArgs.some(n => /repo/i.test(n));
    const toca = (a) => JSON.stringify(a).includes(`"${pipeId}"`);
    return { args: nomesArgs, todas: lista.length, nivel: corpos.indexOf(usado), tentativas_erro: tentativasErr, lista: filtrou ? lista : lista.filter(toca) };
  });

  // Databases e pipes ligados pelos campos de conexão
  const todosCampos = [...(est.formulario_inicial || []), ...(est.fases || []).flatMap(f => f.fields || [])];
  const repos = new Map();
  for (const c of todosCampos) if (c.connectedRepo?.id) repos.set(String(c.connectedRepo.id), c.connectedRepo);
  est.repos_conectados = [...repos.values()];
  for (const rel of est.relacoes?.childrenRelations || []) {
    if (/Table/.test(rel.child?.__typename || '') && rel.child?.id && !repos.has(String(rel.child.id))) {
      repos.set(String(rel.child.id), { id: rel.child.id, name: rel.child.name, __typename: rel.child.__typename, via: 'relacao' });
    }
  }
  est.repos_conectados = [...repos.values()];
  est.tabelas = [];
  for (const r of est.repos_conectados.filter(x => /Table/.test(x.__typename || ''))) {
    await tentar(`tabela_${r.id}`, async () => {
      const d = await pf(`query($id:ID!){ table(id:$id){ id name description table_records_count title_field { id label } table_fields { id label type description required options } } }`, { id: r.id });
      if (d?.table) est.tabelas.push(d.table);
    });
  }
  return est;
}

// ── Cards ─────────────────────────────────────────────────────
let selCardCache = null;
async function selCard() {
  if (selCardCache) return selCardCache;
  const base = await sel('Card', ['id', 'uuid', 'title', 'url', 'createdAt', 'updated_at', 'finished_at', 'due_date', 'done', 'expired',
    'late', 'emailMessagingAddress', 'age', 'current_phase_age', 'started_current_phase_at', 'suid', 'path']);
  const ext = [];
  const m = await camposDoTipo('Card');
  if (m.has('current_phase')) ext.push('current_phase { id name }');
  if (m.has('createdBy')) ext.push('createdBy { id name email }');
  if (m.has('assignees')) ext.push('assignees { id name email }');
  if (m.has('labels')) ext.push('labels { id name color }');
  if (m.has('fields')) {
    const cf = await sel('CardField', ['name', 'value', 'array_value', 'date_value', 'datetime_value', 'float_value', 'indexName', 'filled_at', 'updated_at', 'report_value']);
    ext.push(`fields { ${cf} field { id label type } }`);
  }
  if (m.has('phases_history')) ext.push('phases_history { phase { id name } firstTimeIn lastTimeIn lastTimeOut duration became_late created_at }');
  if (m.has('comments')) ext.push('comments { id text created_at author { id name email } }');
  if (m.has('attachments')) ext.push('attachments { url path createdAt field { id label } phase { id name } createdBy { id name email } }');
  if (m.has('child_relations')) ext.push('child_relations { id name pipe { id name } cards { id title } }');
  if (m.has('parent_relations')) ext.push('parent_relations { id name pipe { id name } cards { id title } }');
  if (m.has('inbox_emails')) ext.push('inbox_emails { id subject from to cc main_to state created_at body }');
  selCardCache = `${base} ${ext.join(' ')}`;
  return selCardCache;
}
// limpa partes que a API recusar (ex.: inbox_emails sem permissão): tira uma por vez
function semParte(selecao, parte) { return selecao.replace(new RegExp(`\\b${parte}\\s*\\{[^{}]*(\\{[^{}]*\\}[^{}]*)*\\}`), ''); }

async function lerPaginaCards(pipeId, after) {
  let s = await selCard();
  for (let i = 0; i < 4; i++) {
    try {
      const d = await pf(`query($p:ID!,$a:String){ allCards(pipeId:$p, first:30, after:$a){ pageInfo { hasNextPage endCursor } edges { node { ${s} } } } }`, { p: pipeId, a: after });
      return d?.allCards;
    } catch (e) {
      // campo sem permissão/inválido: tira a parte citada no erro e tenta de novo
      const parte = ['inbox_emails', 'attachments', 'comments', 'child_relations', 'parent_relations'].find(x => new RegExp(x, 'i').test(e.message));
      if (!parte) throw e;
      s = semParte(s, parte); selCardCache = s;
    }
  }
  throw new Error('Não consegui ler os cards.');
}

// ── Endpoints ─────────────────────────────────────────────────
// GET /admin/pipefy-copia/pipes?busca=crm — acha o pipe pelo nome (só leitura)
export async function procurarPipes(req, res) {
  try {
    const d = await pf(`query{ organizations { id name pipes { id name cards_count } } }`);
    const b = String(req.query.busca || '').toLowerCase();
    const pipes = (d?.organizations || []).flatMap(o => (o.pipes || []).map(p => ({ ...p, organizacao: o.name })))
      .filter(p => !b || String(p.name).toLowerCase().includes(b));
    res.json({ pipes });
  } catch (e) { res.status(502).json({ erro: `Pipefy: ${e.message}` }); }
}

// POST /admin/pipefy-copia/iniciar { pipe_id }
export async function iniciarCopia(req, res, next) {
  try {
    await garantir();
    const pipeId = String(req.body?.pipe_id || '').trim();
    if (!/^\d+$/.test(pipeId)) return res.status(400).json({ erro: 'Informe o id do pipe.' });
    const r = await query(`INSERT INTO bx_pipefy_copias (pipe_id, criado_por) VALUES ($1, $2) RETURNING id`, [pipeId, req.usuario?.nome || null]);
    res.json({ id: r.rows[0].id, etapa: 'estrutura' });
  } catch (err) { next(err); }
}

// POST /admin/pipefy-copia/:id/passo — faz um pedaço e devolve o andamento
export async function passoCopia(req, res, next) {
  try {
    await garantir();
    const c = (await query(`SELECT * FROM bx_pipefy_copias WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
    if (!c) return res.status(404).json({ erro: 'Cópia não encontrada.' });
    if (c.etapa === 'concluida') return res.json(resumo(c));
    const inicio = Date.now();
    const erros = Array.isArray(c.erros) ? [...c.erros] : [];
    let { etapa } = c; let cursor = c.cursor || {}; let est = c.estrutura || {};
    let chamadas = 0, nCards = c.n_cards, nReg = c.n_registros;
    try {
      while (Date.now() - inicio < LIMITE_MS && etapa !== 'concluida') {
        if (etapa === 'estrutura') {
          est = await lerEstrutura(c.pipe_id, erros); chamadas += 12;
          etapa = 'cards'; cursor = {};
          await query(`UPDATE bx_pipefy_copias SET pipe_nome = $2 WHERE id = $1`, [c.id, est.pipe?.name || null]);
          break; // estrutura já usa boa parte do tempo
        }
        if (etapa === 'cards') {
          const pg = await lerPaginaCards(c.pipe_id, cursor.after || null); chamadas++;
          for (const { node } of pg?.edges || []) {
            await query(`INSERT INTO bx_pipefy_copia_cards (copia_id, card_id, fase_id, dados) VALUES ($1, $2, $3, $4::jsonb)
              ON CONFLICT (copia_id, card_id) DO UPDATE SET fase_id = EXCLUDED.fase_id, dados = EXCLUDED.dados`,
              [c.id, String(node.id), node.current_phase?.id ? String(node.current_phase.id) : null, JSON.stringify(node)]);
          }
          nCards = Number((await query(`SELECT COUNT(*)::int n FROM bx_pipefy_copia_cards WHERE copia_id = $1`, [c.id])).rows[0].n);
          if (pg?.pageInfo?.hasNextPage) cursor = { after: pg.pageInfo.endCursor };
          else { etapa = 'registros'; cursor = { tabela: 0, after: null }; }
          continue;
        }
        if (etapa === 'registros') {
          const tabelas = est.tabelas || [];
          const t = tabelas[cursor.tabela || 0];
          if (!t) { etapa = 'concluida'; break; }
          const d = await pf(`query($id:ID!,$a:String){ table_records(table_id:$id, first:50, after:$a){ pageInfo { hasNextPage endCursor }
            edges { node { id title url created_at updated_at finished_at created_by { id name email } record_fields { name value array_value field { id label type } } } } } }`,
            { id: t.id, a: cursor.after || null }); chamadas++;
          const con = d?.table_records;
          for (const { node } of con?.edges || []) {
            await query(`INSERT INTO bx_pipefy_copia_registros (copia_id, tabela_id, registro_id, dados) VALUES ($1, $2, $3, $4::jsonb)
              ON CONFLICT (copia_id, tabela_id, registro_id) DO UPDATE SET dados = EXCLUDED.dados`, [c.id, String(t.id), String(node.id), JSON.stringify(node)]);
          }
          nReg = Number((await query(`SELECT COUNT(*)::int n FROM bx_pipefy_copia_registros WHERE copia_id = $1`, [c.id])).rows[0].n);
          cursor = con?.pageInfo?.hasNextPage ? { tabela: cursor.tabela || 0, after: con.pageInfo.endCursor } : { tabela: (cursor.tabela || 0) + 1, after: null };
          continue;
        }
      }
    } catch (e) {
      erros.push({ parte: etapa, erro: e.message, em: new Date().toISOString() });
      await query(`UPDATE bx_pipefy_copias SET erros = $2::jsonb, chamadas = chamadas + $3, atualizado_em = NOW() WHERE id = $1`, [c.id, JSON.stringify(erros.slice(-50)), chamadas]);
      return res.status(502).json({ erro: `Pipefy (${etapa}): ${e.message}`, ...resumo({ ...c, etapa, n_cards: nCards, n_registros: nReg, erros }) });
    }
    const r = (await query(`UPDATE bx_pipefy_copias SET etapa = $2, cursor = $3::jsonb, estrutura = COALESCE($4::jsonb, estrutura), erros = $5::jsonb, n_cards = $6, n_registros = $7,
        chamadas = chamadas + $8, atualizado_em = NOW(), concluido_em = CASE WHEN $2 = 'concluida' THEN NOW() ELSE NULL END WHERE id = $1 RETURNING *`,
      [c.id, etapa, JSON.stringify(cursor), c.etapa === 'estrutura' ? JSON.stringify(est) : null, JSON.stringify(erros.slice(-50)), nCards, nReg, chamadas])).rows[0];
    res.json(resumo(r));
  } catch (err) { next(err); }
}

function resumo(c) {
  const est = c.estrutura || {};
  return {
    id: c.id, pipe_id: c.pipe_id, pipe_nome: c.pipe_nome || est.pipe?.name || null, etapa: c.etapa,
    n_cards: c.n_cards, total_cards: est.pipe?.cards_count ?? null, n_registros: c.n_registros,
    fases: (est.fases || []).map(f => ({ id: f.id, nome: f.name, campos: (f.fields || []).length, cards: f.cards_count })),
    campos_formulario: (est.formulario_inicial || []).length, etiquetas: (est.etiquetas || []).length,
    automacoes: Array.isArray(est.automacoes) ? est.automacoes.length : (est.automacoes?.lista?.length ?? null), condicionais: (est.condicionais || []).length,
    tabelas: (est.tabelas || []).map(t => ({ id: t.id, nome: t.name, registros: t.table_records_count })),
    erros: c.erros || [], chamadas: c.chamadas, concluido_em: c.concluido_em,
  };
}

// POST /admin/pipefy-copia/:id/estrutura — lê de novo só a estrutura (fases, campos, automações...), sem mexer nos cards
export async function refazerEstrutura(req, res, next) {
  try {
    await garantir();
    const c = (await query(`SELECT * FROM bx_pipefy_copias WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
    if (!c) return res.status(404).json({ erro: 'Cópia não encontrada.' });
    const errosEst = [];
    const est = await lerEstrutura(c.pipe_id, errosEst);
    const voltarRegistros = c.etapa === 'concluida' && (est.tabelas || []).length > 0;
    const r = (await query(`UPDATE bx_pipefy_copias SET estrutura = $2::jsonb, pipe_nome = COALESCE($3, pipe_nome), atualizado_em = NOW(),
        etapa = CASE WHEN $4 THEN 'registros' ELSE etapa END, cursor = CASE WHEN $4 THEN '{"tabela":0}'::jsonb ELSE cursor END,
        concluido_em = CASE WHEN $4 THEN NULL ELSE concluido_em END WHERE id = $1 RETURNING *`,
      [c.id, JSON.stringify(est), est.pipe?.name || null, voltarRegistros])).rows[0];
    res.json({ ...resumo(r), erros_estrutura: errosEst });
  } catch (err) { next(err); }
}

// POST /admin/pipefy-copia/consulta { query, variables } — consulta livre SÓ DE LEITURA (admin), para conferir detalhes da cópia
export async function consultaLivre(req, res) {
  try {
    const q = String(req.body?.query || '');
    if (!q.trim() || /\bmutation\b/i.test(q)) return res.status(400).json({ erro: 'Só consultas (query).' });
    res.json({ data: await pf(q, req.body?.variables || {}) });
  } catch (e) { res.status(502).json({ erro: e.message }); }
}

// GET /admin/pipefy-copia/:id — andamento; ?completo=1 devolve a estrutura inteira
export async function verCopia(req, res, next) {
  try {
    await garantir();
    const c = (await query(`SELECT * FROM bx_pipefy_copias WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
    if (!c) return res.status(404).json({ erro: 'Cópia não encontrada.' });
    res.json(req.query.completo ? { ...resumo(c), estrutura: c.estrutura } : resumo(c));
  } catch (err) { next(err); }
}
