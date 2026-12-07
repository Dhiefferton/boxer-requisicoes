// ============================================================
// controllers/montarCrmController.js — Monta a tela do CRM a partir da foto do Pipefy (etapas 2 e 3)
// ============================================================
// 07/12/2026: depois da cópia única (copiaPipefyController.js), monta no Boxer Operações uma tela
// (quadro) igual ao pipe — SEM chamar o Pipefy de novo. Tudo sai da foto guardada no banco.
//   bases   → Databases "Empresas (RD)" e "Contatos (RD)" com todos os registros (campos de conexão)
//   tela    → quadro, colunas (fases, mesmas cores) e campos (formulário inicial e de cada fase, com
//             opções, obrigatórios e as regras de mostrar/esconder que dão para representar aqui)
//   cards   → todos os cards (valores, fase atual, datas), histórico de fases e comentários
//   anexos  → arquivos dos campos de anexo copiados para o Vercel Blob (os links do Pipefy expiram)
// Roda em passos (POST /admin/pipefy-copia/:id/montar até etapa "pronto"). Pode repetir sem duplicar
// (cards e registros têm o id do Pipefy guardado).
// ============================================================
import { put } from '@vercel/blob';
import { query } from '../config/db.js';
import { criarConfigQuadro } from './configQuadro.js';
import { garantirQuadros } from './quadrosController.js';
import { registrarArquivoBlob, blobConfigurado } from './blobController.js';

const LIMITE_MS = 7000;
const CORES_FASE = { sky: '#0ea5e9', yellow: '#eab308', indigo: '#6366f1', purple: '#a855f7', green: '#22c55e', red: '#ef4444',
  gray: '#64748b', grey: '#64748b', blue: '#3b82f6', orange: '#f97316', pink: '#ec4899', cyan: '#06b6d4', lime: '#84cc16', teal: '#14b8a6' };
const TIPO_DO_PIPEFY = {
  short_text: 'texto', long_text: 'longo', attachment: 'anexo', checklist_vertical: 'checkbox', checklist_horizontal: 'checkbox',
  assignee_select: 'responsavel', date: 'data', datetime: 'datahora', due_date: 'vencimento', label_select: 'etiquetas',
  email: 'email', phone: 'telefone', select: 'lista', radio_vertical: 'unica', radio_horizontal: 'unica', number: 'numero',
  currency: 'moeda', cpf: 'documento', cnpj: 'documento', connector: 'registro', time: 'texto', dynamic_content: 'longo', id: 'texto',
};
const MULTI = ['checklist_vertical', 'checklist_horizontal', 'label_select'];
// Campos que no Pipefy ficam sempre escondidos (condicional "Ocultar"): aqui ficam guardados mas fora da tela
const SEMPRE_OCULTOS_REGEX = /^\[ocultar\]|legados/i;

const lim = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Comentários migrados do RD chegaram ao Pipefy com acento quebrado ("nÃ£o", "ðŸ¤–") — às vezes misturado
// com texto certo no mesmo comentário. Conserta trecho a trecho: cada sequência que parece UTF-8 lido como
// Latin-1/Windows-1252 é decodificada; se não virar um caractere válido, fica como estava.
const W1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88,
  0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94,
  0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
const CONT = '[\\u0080-\\u00BF\\u20AC\\u201A\\u0192\\u201E\\u2026\\u2020\\u2021\\u02C6\\u2030\\u0160\\u2039\\u0152\\u017D\\u2018\\u2019\\u201C\\u201D\\u2022\\u2013\\u2014\\u02DC\\u2122\\u0161\\u203A\\u0153\\u017E\\u0178]';
const RE_MOJIBAKE = new RegExp(`[\\u00C2-\\u00DF]${CONT}|[\\u00E0-\\u00EF]${CONT}{2}|[\\u00F0-\\u00F4]${CONT}{3}`, 'g');
export function consertarAcentos(t) {
  const s = String(t ?? '');
  return s.replace(RE_MOJIBAKE, (seq) => {
    const bytes = [];
    for (const ch of seq) { const c = ch.codePointAt(0); bytes.push(c < 256 ? c : W1252[c]); }
    if (bytes.some(x => x === undefined)) return seq;
    const out = Buffer.from(bytes).toString('utf8');
    return out.includes('�') || [...out].length !== 1 ? seq : out;
  });
}

const listaJson = (v) => { try { const a = JSON.parse(v); return Array.isArray(a) ? a.map(String) : null; } catch { return null; } };

let estrutura = null;
const garantir = () => (estrutura ||= query(`
  ALTER TABLE bx_pipefy_copias ADD COLUMN IF NOT EXISTS montagem JSONB NOT NULL DEFAULT '{}'::jsonb;
  ALTER TABLE bx_quadro_cards ADD COLUMN IF NOT EXISTS pipefy_id TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS uq_bx_quadro_cards_pipefy ON bx_quadro_cards (quadro_id, pipefy_id) WHERE pipefy_id IS NOT NULL;
  ALTER TABLE bx_quadro_movimentos ADD COLUMN IF NOT EXISTS pipefy_ref TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS uq_bx_quadro_mov_pipefy ON bx_quadro_movimentos (quadro_id, pipefy_ref) WHERE pipefy_ref IS NOT NULL;`)
  .catch(e => { estrutura = null; throw e; }));

// ── bases ─────────────────────────────────────────────────────
function tipoColuna(t) {
  if (['number'].includes(t)) return 'numero';
  if (['currency'].includes(t)) return 'moeda';
  if (['date', 'datetime', 'due_date'].includes(t)) return 'data';
  if (['select', 'radio_vertical', 'radio_horizontal'].includes(t)) return 'opcoes';
  return 'texto';
}
async function montarBases(copia, est, m) {
  const usadas = new Set([...(est.formulario_inicial || []), ...(est.fases || []).flatMap(f => f.fields || [])]
    .filter(f => f.type === 'connector' && f.connectedRepo?.id).map(f => String(f.connectedRepo.id)));
  m.bases = m.bases || {};
  for (const t of est.tabelas || []) {
    if (!usadas.has(String(t.id)) || m.bases[t.id]?.importados) continue;
    let base = (await query(`SELECT id, nome FROM bx_bases WHERE ativo AND pipefy_tabela = $1`, [String(t.id)])).rows[0];
    const colunas = (t.table_fields || []).filter(f => String(f.id) !== String(t.title_field?.id) && f.type !== 'statement')
      .slice(0, 40).map((f, i) => ({ id: `c${String(f.id).replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 14) || i}`.slice(0, 17), nome: lim(f.label, 60), tipo: tipoColuna(f.type),
        opcoes: tipoColuna(f.type) === 'opcoes' ? (f.options || []).map(o => lim(o, 80)).slice(0, 200) : [], pipefy: String(f.id) }));
    // ids únicos de coluna
    const vistos = new Set();
    for (const c of colunas) { let id = c.id; let n = 1; while (vistos.has(id)) id = `${c.id.slice(0, 14)}${n++}`; c.id = id; vistos.add(id); }
    if (!base) {
      let nome = lim(t.name, 80);
      if ((await query(`SELECT 1 FROM bx_bases WHERE ativo AND LOWER(nome) = LOWER($1)`, [nome])).rows[0]) nome = lim(`${t.name} (CRM)`, 80);
      base = (await query(`INSERT INTO bx_bases (nome, com_valor, pipefy_tabela, colunas) VALUES ($1, FALSE, $2, $3::jsonb) RETURNING id, nome`,
        [nome, String(t.id), JSON.stringify(colunas.map(({ pipefy, ...c }) => c))])).rows[0];
    }
    const mapaCol = Object.fromEntries(colunas.map(c => [c.pipefy, c.id]));
    await query(`
      INSERT INTO bx_base_registros (base_id, descricao, valor, criado_por_nome, criado_em, pipefy_id, dados)
      SELECT $1, LEFT(COALESCE(NULLIF(TRIM(r.dados->>'title'), ''), '(sem título)'), 300), 0, r.dados->'created_by'->>'name',
             COALESCE((r.dados->>'created_at')::timestamptz, NOW()), r.registro_id,
             COALESCE((SELECT jsonb_object_agg($2::jsonb->>(f->'field'->>'id'), COALESCE(f->>'value', ''))
                         FROM jsonb_array_elements(COALESCE(r.dados->'record_fields', '[]'::jsonb)) f WHERE $2::jsonb ? (f->'field'->>'id')), '{}'::jsonb)
        FROM bx_pipefy_copia_registros r WHERE r.copia_id = $3 AND r.tabela_id = $4
      ON CONFLICT (base_id, pipefy_id) WHERE pipefy_id IS NOT NULL DO NOTHING`,
      [base.id, JSON.stringify(mapaCol), copia.id, String(t.id)]);
    const n = Number((await query(`SELECT COUNT(*)::int n FROM bx_base_registros WHERE base_id = $1 AND ativo`, [base.id])).rows[0].n);
    m.bases[t.id] = { base_id: base.id, nome: base.nome, registros: n, importados: true };
  }
}

// ── tela (quadro, colunas, campos) ────────────────────────────
async function montarTela(copia, est, m) {
  await garantirQuadros();
  if (!m.quadro_id) {
    let nome = lim(est.pipe?.name || 'CRM', 80);
    const ja = (await query(`SELECT id FROM bx_quadros WHERE LOWER(nome) = LOWER($1) AND ativo`, [nome])).rows[0];
    if (ja) nome = lim(`${nome} (novo)`, 80);
    m.quadro_id = (await query(`INSERT INTO bx_quadros (nome, ordem, criado_por_nome) VALUES ($1, (SELECT COALESCE(MAX(ordem), 0) + 10 FROM bx_quadros), 'Cópia do Pipefy') RETURNING id`, [nome])).rows[0].id;
  }
  const qid = m.quadro_id;
  const TC = `qd${qid}_colunas`, TF = `qd${qid}_campos`;
  const cfg = criarConfigQuadro({ TC, TF, tabPedidos: `(SELECT * FROM bx_quadro_cards WHERE quadro_id = ${qid}) qc`,
    padrao: [{ chave: 'entrada', nome: 'Entrada', cor: '#3b82f6', so_admin: false }], tiposExtras: ['ns'] });
  await cfg.ler(); // cria as tabelas

  // Colunas = fases (mesma ordem e cor); "Entrada" padrão sai
  const fases = (est.fases || []).filter(f => !f.isDraft);
  await query(`UPDATE ${TC} SET ativo = FALSE WHERE chave = 'entrada'`);
  for (const [i, f] of fases.entries()) {
    // fases finais (Venda Efetiva, Perdidos): coluna "arquivada" = mostra os 100 mais recentes (são milhares de cards)
    await query(`INSERT INTO ${TC} (chave, nome, cor, ordem, so_admin, arquivada) VALUES ($1, $2, $3, $4, FALSE, $5)
      ON CONFLICT (chave) DO UPDATE SET nome = EXCLUDED.nome, cor = EXCLUDED.cor, ordem = EXCLUDED.ordem, arquivada = EXCLUDED.arquivada, ativo = TRUE`,
      [`f${f.id}`, lim(f.name, 80), CORES_FASE[String(f.color || '').toLowerCase()] || '#64748b', (i + 1) * 10, !!f.done]);
  }

  m.colunas = fases.map(f => `f${f.id}`);

  // Campos
  const ocultos = new Set((est.condicionais || []).filter(c => SEMPRE_OCULTOS_REGEX.test(c.name || ''))
    .flatMap(c => (c.actions || []).filter(a => a.actionId === 'hide').map(a => String(a.phaseField?.id))));
  const grupos = [['inicio', est.formulario_inicial || []], ...fases.map(f => [`f${f.id}`, f.fields || []])];
  m.campos = m.campos || {};
  const internoParaId = {};
  for (const [coluna, campos] of grupos) {
    for (const [i, f] of campos.entries()) {
      if (f.type === 'statement') continue; // título de bloco do formulário: sem dado
      const tipo = TIPO_DO_PIPEFY[f.type] || 'texto';
      const chaveValor = String(f.id); // valor do card fica com o id do Pipefy (pipefy_campo)
      let lista = null;
      if (tipo === 'registro') lista = m.bases?.[f.connectedRepo?.id]?.base_id ? String(m.bases[f.connectedRepo.id].base_id) : null;
      const opcoes = Array.isArray(f.options) && f.options.length ? f.options.map(o => lim(o, 120)) : null;
      const ativo = !ocultos.has(chaveValor);
      const ja = (await query(`SELECT id FROM ${TF} WHERE pipefy_campo = $1 AND coluna = $2`, [chaveValor, coluna])).rows[0];
      let id;
      if (ja) {
        id = ja.id;
        await query(`UPDATE ${TF} SET tipo = $2, rotulo = $3, descricao = $4, obrigatorio = $5, opcoes = $6::jsonb, lista = $7, ordem = $8, ativo = $9 WHERE id = $1`,
          [id, tipo === 'registro' && !lista ? 'texto' : tipo, lim(f.label, 120), lim(f.description || f.help, 300) || null, !!f.required, opcoes ? JSON.stringify(opcoes) : null, lista, (i + 1) * 10, ativo]);
      } else {
        id = (await query(`INSERT INTO ${TF} (coluna, tipo, rotulo, descricao, obrigatorio, opcoes, lista, ordem, pipefy_campo, ativo)
          VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10) RETURNING id`,
          [coluna, tipo === 'registro' && !lista ? 'texto' : tipo, lim(f.label, 120), lim(f.description || f.help, 300) || null, !!f.required,
            opcoes ? JSON.stringify(opcoes) : null, lista, (i + 1) * 10, chaveValor, ativo])).rows[0].id;
      }
      m.campos[chaveValor] = { id, tipo, pipefy_tipo: f.type, base: lista, interno: f.internal_id || null };
      if (f.internal_id) internoParaId[String(f.internal_id)] = id;
    }
  }
  // Etiquetas do card e responsáveis do card (no Pipefy ficam no card, não em campo)
  const etq = est.etiquetas || [];
  for (const [chave, rotulo, tipo, opcoes, cores, ordem] of [
    ['__etiquetas', 'Etiquetas', 'etiquetas', etq.map(l => lim(l.name, 120)), Object.fromEntries(etq.map(l => [lim(l.name, 120), l.color])), 1],
    ['__responsaveis', 'Responsáveis do card', 'texto', null, null, 2],
  ]) {
    const ja = (await query(`SELECT id FROM ${TF} WHERE pipefy_campo = $1`, [chave])).rows[0];
    const id = ja ? ja.id : (await query(`INSERT INTO ${TF} (coluna, tipo, rotulo, opcoes, cores, ordem, pipefy_campo) VALUES ('inicio',$1,$2,$3::jsonb,$4::jsonb,$5,$6) RETURNING id`,
      [tipo, rotulo, opcoes ? JSON.stringify(opcoes) : null, cores ? JSON.stringify(cores) : null, ordem, chave])).rows[0].id;
    m.campos[chave] = { id, tipo };
  }

  // Regras de mostrar/esconder: aqui cada campo aceita "aparece só se <um campo> for <valores>".
  // Mostrar com OU entre valores do mesmo campo entra inteiro; com outros campos, fica a parte principal.
  m.condicoes = [];
  const idPorPipefy = (pf) => m.campos[String(pf)]?.id;
  for (const c of est.condicionais || []) {
    if (SEMPRE_OCULTOS_REGEX.test(c.name || '')) { m.condicoes.push({ nome: c.name, como: 'campos guardados e fora da tela (no Pipefy ficavam sempre escondidos)' }); continue; }
    const exps = c.condition?.expressions || [];
    const show = (c.actions || []).filter(a => a.actionId === 'show');
    const hide = (c.actions || []).filter(a => a.actionId === 'hide');
    const alvos = (show.length ? show : hide).map(a => String(a.phaseField?.id));
    let refId = null, valores = [], parcial = false;
    for (const e of exps) {
      const campo = e.field_address === 'assignees' ? m.campos.__responsaveis?.id : internoParaId[String(e.field_address)];
      if (!campo) { parcial = true; continue; }
      if (refId && refId !== campo) { parcial = true; continue; }
      refId = campo;
      if (e.operation === 'equals') valores.push(lim(e.value, 120));
      else if (e.operation === 'present') valores.push('(preenchido)');
      else if (e.operation === 'blank') valores.push(show.length ? '(vazio)' : '(preenchido)'); // "esconder quando vazio" = mostrar quando preenchido
      else parcial = true;
    }
    if (!refId || !valores.length) { m.condicoes.push({ nome: c.name, como: 'não representável aqui (campo fica sempre visível)' }); continue; }
    for (const a of alvos) {
      const id = idPorPipefy(a);
      if (id) await query(`UPDATE ${TF} SET visivel = $2::jsonb WHERE id = $1`, [id, JSON.stringify({ campo: refId, valor: [...new Set(valores)] })]);
    }
    m.condicoes.push({ nome: c.name, como: parcial ? 'parcial (só a condição principal)' : 'igual' });
  }
  // Tela do CRM para a integração (Stegia) e automações de card criado: emb_id (automação do Pipefy) e o
  // aviso de card criado pré-criado e desligado (era o webhook card.create do Pipefy)
  await query(`INSERT INTO bx_config (chave, valor) VALUES ('crm_quadro_id', $1::jsonb) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`, [JSON.stringify(qid)]);
  const fm = (est.automacoes?.lista || []).flatMap(a => a.action_params?.field_map || []);
  const preencher = {};
  for (const x of fm) if (x?.fieldId && x.value) { const alvo = Object.entries(m.campos).find(([, v]) => v.id && String(v.interno) === String(x.fieldId)); preencher[alvo ? alvo[0] : 'emb_id'] = x.value; }
  if (!Object.keys(preencher).length) preencher.emb_id = 'emb_fd5c601b31ce46a1';
  const wh = (est.webhooks || []).find(w => (w.actions || []).includes('card.create'));
  await query(`INSERT INTO bx_config (chave, valor) VALUES ($1, $2::jsonb) ON CONFLICT (chave) DO NOTHING`,
    [`quadro_automacoes_${qid}`, JSON.stringify({ preencher_vazio: preencher, webhook: { ativo: false, url: '', era_no_pipefy: wh?.url ? 'boxersoldas-links (RD) - trocar pelo endereço da Stegia' : null } })]);
  cfg.invalidar();
}

// ── cards ─────────────────────────────────────────────────────
async function mapaRegistros(m) {
  const out = {};
  for (const b of Object.values(m.bases || {})) {
    const r = await query(`SELECT id, pipefy_id, descricao, criado_em FROM bx_base_registros WHERE base_id = $1 AND pipefy_id IS NOT NULL`, [b.base_id]);
    for (const x of r.rows) out[`${b.base_id}:${x.pipefy_id}`] = { id: x.id, base_id: b.base_id, base: b.nome, descricao: x.descricao, valor: 0, criado_em: x.criado_em, sem_valor: true };
  }
  return out;
}
function valoresDoCard(d, m, regs) {
  const v = {};
  for (const f of d.fields || []) {
    const fid = String(f.field?.id || '');
    const map = m.campos[fid];
    if (!map) continue;
    const t = f.field?.type;
    if (t === 'attachment') continue; // anexos vão para a etapa de anexos
    if (t === 'connector') {
      const ids = Array.isArray(f.array_value) ? f.array_value : [];
      const r = map.base ? regs[`${map.base}:${ids[0]}`] : null;
      v[fid] = r ? JSON.stringify(r) : (listaJson(f.value) || [f.value]).filter(Boolean).join(', ');
      continue;
    }
    if (MULTI.includes(t)) { const a = listaJson(f.value); v[fid] = a ? JSON.stringify(a) : (f.value || ''); continue; }
    if (t === 'assignee_select') { const a = listaJson(f.value); v[fid] = a ? a.join(', ') : (f.value || ''); continue; }
    if (t === 'date' || t === 'due_date') { v[fid] = f.date_value ? String(f.date_value).slice(0, 10) : (f.value || ''); continue; }
    if (t === 'datetime') { v[fid] = f.datetime_value ? String(f.datetime_value).slice(0, 16) : (f.value || ''); continue; }
    if ((t === 'currency' || t === 'number') && f.float_value != null) { v[fid] = String(f.float_value); continue; }
    v[fid] = consertarAcentos(f.value ?? '');
  }
  if ((d.labels || []).length) v.__etiquetas = JSON.stringify(d.labels.map(l => lim(l.name, 120)));
  if ((d.assignees || []).length) v.__responsaveis = d.assignees.map(a => a.name).join(', ');
  return v;
}
async function montarCards(copia, m, inicio) {
  const qid = m.quadro_id;
  const regs = await mapaRegistros(m);
  let feitos = 0;
  while (Date.now() - inicio < LIMITE_MS) {
    const lote = (await query(`SELECT card_id, dados FROM bx_pipefy_copia_cards WHERE copia_id = $1 AND card_id > $2 ORDER BY card_id LIMIT 60`,
      [copia.id, m.ultimo_card || ''])).rows;
    if (!lote.length) return true;
    for (const { card_id: pid, dados: d } of lote) {
      const status = d.current_phase?.id ? `f${d.current_phase.id}` : null;
      if (!status) { m.ultimo_card = pid; continue; }
      const criado = d.createdAt || d.created_at || new Date().toISOString();
      const ins = await query(`INSERT INTO bx_quadro_cards (quadro_id, titulo, status, valores, criado_por_nome, criado_em, entrou_em, atualizado_em, pipefy_id)
        VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9)
        ON CONFLICT (quadro_id, pipefy_id) WHERE pipefy_id IS NOT NULL DO UPDATE SET titulo = EXCLUDED.titulo, status = EXCLUDED.status, valores = EXCLUDED.valores
        RETURNING id`,
        [qid, lim(d.title || '(sem título)', 200), status, JSON.stringify(valoresDoCard(d, m, regs)), d.createdBy?.name || null, criado,
          d.started_current_phase_at || criado, d.updated_at || criado, pid]);
      const cardId = ins.rows[0].id;
      // Histórico: criado, fases (em ordem) e comentários
      const linhas = [[`c${pid}`, 'criado', null, null, `Card criado no Pipefy`, d.createdBy?.name || null, criado]];
      const hist = [...(d.phases_history || [])].filter(h => h.firstTimeIn && m.colunas?.includes(`f${h.phase?.id}`)).sort((a, b) => String(a.firstTimeIn).localeCompare(String(b.firstTimeIn)));
      let de = null;
      for (const h of hist) {
        const para = `f${h.phase?.id}`;
        linhas.push([`h${pid}:${h.phase?.id}:${h.firstTimeIn}`, 'movido', de, para, `Entrou em ${h.phase?.name || ''}`, null, h.firstTimeIn]);
        de = para;
      }
      for (const c of d.comments || []) linhas.push([`m${c.id}`, 'comentario', null, null, consertarAcentos(c.text).slice(0, 5000), c.author?.name || null, c.created_at || criado]);
      const vals = [], params = [];
      linhas.forEach((l, i) => {
        const b = i * 9;
        vals.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},'pipefy',$${b + 9})`);
        params.push(qid, cardId, lim(d.title, 200), l[1], l[2], l[3], l[4], l[5], l[6]);
      });
      // pipefy_ref vai no fim para cada linha
      const sql = `INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, de_status, para_status, descricao, usuario_nome, origem, criado_em, pipefy_ref)
        VALUES ${linhas.map((l, i) => vals[i].replace(/\)$/, `,$${linhas.length * 9 + i + 1})`)).join(',')}
        ON CONFLICT (quadro_id, pipefy_ref) WHERE pipefy_ref IS NOT NULL DO UPDATE SET descricao = EXCLUDED.descricao, de_status = EXCLUDED.de_status, para_status = EXCLUDED.para_status`;
      await query(sql, [...params, ...linhas.map(l => `${qid}:${l[0]}`.slice(0, 200))]);
      feitos++;
      m.ultimo_card = pid;
    }
    m.cards_feitos = Number((await query(`SELECT COUNT(*)::int n FROM bx_quadro_cards WHERE quadro_id = $1`, [qid])).rows[0].n);
  }
  return false;
}

// ── anexos ────────────────────────────────────────────────────
async function montarAnexos(copia, m, inicio) {
  if (!blobConfigurado()) { m.anexos_aviso = 'Vercel Blob não configurado: anexos não copiados.'; return true; }
  const qid = m.quadro_id;
  const lista = (await query(`
    SELECT c.card_id, f->'field'->>'id' AS campo, f->>'report_value' AS urls, f->>'value' AS valor
      FROM bx_pipefy_copia_cards c, jsonb_array_elements(COALESCE(c.dados->'fields', '[]'::jsonb)) f
     WHERE c.copia_id = $1 AND f->'field'->>'type' = 'attachment' AND c.card_id > $2 ORDER BY c.card_id`, [copia.id, m.ultimo_anexo || ''])).rows;
  m.anexos = m.anexos || { ok: 0, falhas: [] };
  for (const a of lista) {
    if (Date.now() - inicio > LIMITE_MS) return false;
    const card = (await query(`SELECT id, titulo FROM bx_quadro_cards WHERE quadro_id = $1 AND pipefy_id = $2`, [qid, a.card_id])).rows[0];
    const urls = String(a.urls || '').split(/,\s*(?=https?:)/).map(s => s.trim()).filter(u => /^https?:/.test(u));
    const usados = urls.length ? urls : (listaJson(a.valor) || []);
    for (const url of usados) {
      try {
        if (!card) throw new Error('card não importado');
        const nome = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'arquivo');
        const ja = (await query(`SELECT 1 FROM bx_quadro_fotos WHERE quadro_id = $1 AND pedido_id = $2 AND campo_id = $3 AND nome = $4`, [qid, card.id, a.campo, nome])).rows[0];
        if (ja) continue;
        const r = await fetch(url);
        if (!r.ok) throw new Error(`download ${r.status}`);
        const buf = Buffer.from(await r.arrayBuffer());
        const mime = r.headers.get('content-type') || 'application/octet-stream';
        const b = await put(`quadros/${qid}/${card.id}/${Date.now()}-${nome}`, buf, { access: 'public', contentType: mime });
        const f = await query(`INSERT INTO bx_quadro_fotos (quadro_id, pedido_id, campo_id, imagem, mime, nome, blob_url, tamanho, usuario_nome)
          VALUES ($1,$2,$3,''::bytea,$4,$5,$6,$7,'Pipefy') RETURNING id`, [qid, card.id, a.campo, mime, nome.slice(0, 200), b.url, buf.length]);
        await registrarArquivoBlob({ url: b.url, pathname: b.pathname, tamanho: buf.length, mime, nome, quadro: `quadro_${qid}`, pedido_id: card.id, campo_id: a.campo, foto_id: f.rows[0].id });
        m.anexos.ok++;
      } catch (e) { m.anexos.falhas.push({ card: a.card_id, erro: e.message }); }
    }
    m.ultimo_anexo = a.card_id;
  }
  return true;
}

// POST /admin/pipefy-copia/:id/montar — um passo da montagem
export async function passoMontar(req, res, next) {
  try {
    await garantir();
    const copia = (await query(`SELECT * FROM bx_pipefy_copias WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
    if (!copia) return res.status(404).json({ erro: 'Cópia não encontrada.' });
    const est = copia.estrutura || {};
    // Pode montar quando a cópia terminou ou quando já passou das databases usadas pelos campos de conexão
    // (o Cadastro, ligado só por relação e sem cards, pode continuar copiando depois).
    const usadas = new Set([...(est.formulario_inicial || []), ...(est.fases || []).flatMap(f => f.fields || [])]
      .filter(f => f.type === 'connector' && f.connectedRepo?.id).map(f => String(f.connectedRepo.id)));
    const ultimaUsada = Math.max(-1, ...(est.tabelas || []).map((t, i) => (usadas.has(String(t.id)) ? i : -1)));
    const passouBases = copia.etapa === 'registros' && Number(copia.cursor?.tabela || 0) > ultimaUsada;
    if (copia.etapa !== 'concluida' && !passouBases) return res.status(400).json({ erro: 'A cópia do Pipefy ainda não terminou as databases usadas pelo CRM.' });
    const m = copia.montagem || {};
    m.etapa = m.etapa || 'bases';
    if (!m.colunas && m.quadro_id) m.colunas = (est.fases || []).filter(f => !f.isDraft).map(f => `f${f.id}`);
    // recomeçar os cards (ex.: depois de corrigir a montagem): body { refazer_cards: true }
    if (req.body?.refazer_cards && ['cards', 'anexos', 'pronto'].includes(m.etapa)) {
      m.etapa = 'cards'; m.ultimo_card = ''; m.ultimo_anexo = '';
      if (m.quadro_id) await query(`DELETE FROM bx_quadro_movimentos WHERE quadro_id = $1 AND origem = 'pipefy' AND tipo = 'movido' AND para_status NOT IN (SELECT unnest($2::text[]))`, [m.quadro_id, m.colunas || []]);
    }
    const inicio = Date.now();
    try {
      if (m.etapa === 'bases') { await montarBases(copia, est, m); m.etapa = 'tela'; }
      else if (m.etapa === 'tela') { await montarTela(copia, est, m); m.etapa = 'cards'; }
      else if (m.etapa === 'cards') { if (await montarCards(copia, m, inicio)) m.etapa = 'anexos'; }
      else if (m.etapa === 'anexos') { if (await montarAnexos(copia, m, inicio)) m.etapa = 'pronto'; }
    } catch (e) {
      m.erro = e.message;
      await query(`UPDATE bx_pipefy_copias SET montagem = $2::jsonb WHERE id = $1`, [copia.id, JSON.stringify(m)]);
      return res.status(500).json({ erro: e.message, etapa: m.etapa });
    }
    delete m.erro;
    await query(`UPDATE bx_pipefy_copias SET montagem = $2::jsonb WHERE id = $1`, [copia.id, JSON.stringify(m)]);
    const { campos, ...resto } = m;
    res.json({ ...resto, n_campos: Object.keys(campos || {}).length, total_cards: copia.n_cards });
  } catch (err) { next(err); }
}
