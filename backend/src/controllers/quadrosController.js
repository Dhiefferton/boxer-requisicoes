// ============================================================
// controllers/quadrosController.js — Telas novas (quadros de cards) e nomes das telas
// ============================================================
// O admin cria telas novas pelo próprio sistema (tela "Telas"): cada uma é um
// quadro de cards igual Lojinha/CIF — colunas e campos configuráveis na
// engrenagem (formulário inicial + campos por coluna), cards com anexos,
// histórico e mover entre colunas. Tabelas por quadro: qd<id>_colunas /
// qd<id>_campos (configQuadro.js); cards em bx_quadro_cards.
// Acesso: admin sempre; os outros pela tela "quadro_<id>" em Admin > Usuários.
// Também guarda os nomes das telas renomeadas (bx_config 'telas_nomes').
// ============================================================
import { query } from '../config/db.js';
import { criarConfigQuadro, exigidoAgora, bloqueioRegra, destinosPara } from './configQuadro.js';
import { telasDoUsuario } from '../middlewares/telas.js';
import { registrarArquivoBlob, excluirArquivoBlob as excluirBlobDireto, lerEnvioBlob } from './blobController.js';
import { pedidoOrcamentoCompleto } from './pedidosOrcamentoController.js';
import { emailsFaturamentoCard } from './faturamentoOrcamento.js';
import { arquivoNotaZen } from '../integrations/zenPedidoVenda.js';
import { aposCriarCard } from '../integrations/automacoesQuadro.js';
import { preencherPeloLogin, idsTravados } from './campoLogin.js';

// Cópias de cards compartilham o arquivo (blob) com o card original: só apaga se ninguém mais usa
async function excluirArquivoBlob(url) {
  if (!url) return;
  const uso = await query(`SELECT (SELECT COUNT(*) FROM bx_quadro_fotos WHERE blob_url = $1)
      + (SELECT COUNT(*) FROM orc_fotos WHERE blob_url = $1) AS n`, [url]).catch(() => ({ rows: [{ n: 1 }] }));
  if (Number(uso.rows[0]?.n) > 0) return;
  return excluirBlobDireto(url);
}

let estrutura = null;
export function garantirQuadros() {
  if (!estrutura) {
    estrutura = query(`
      CREATE TABLE IF NOT EXISTS bx_quadros (
        id        SERIAL PRIMARY KEY,
        nome      VARCHAR(80) NOT NULL,
        ativo     BOOLEAN NOT NULL DEFAULT TRUE,
        ordem     INTEGER NOT NULL DEFAULT 0,
        criado_por_nome VARCHAR(120),
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS bx_quadro_cards (
        id         SERIAL PRIMARY KEY,
        quadro_id  INTEGER NOT NULL REFERENCES bx_quadros(id),
        titulo     VARCHAR(200) NOT NULL,
        status     VARCHAR(60) NOT NULL,
        valores    JSONB NOT NULL DEFAULT '{}'::jsonb,
        criado_por INTEGER,
        criado_por_nome VARCHAR(120),
        criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        entrou_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_bx_quadro_cards_q ON bx_quadro_cards (quadro_id, status);
      CREATE TABLE IF NOT EXISTS bx_quadro_fotos (
        id           SERIAL PRIMARY KEY,
        quadro_id    INTEGER NOT NULL,
        pedido_id    INTEGER NOT NULL,
        campo_id     VARCHAR(120) NOT NULL,
        imagem       BYTEA NOT NULL,
        miniatura    BYTEA,
        mime         VARCHAR(120) NOT NULL DEFAULT 'image/jpeg',
        nome         VARCHAR(200),
        blob_url     TEXT,
        tamanho      BIGINT,
        usuario_id   INTEGER,
        usuario_nome VARCHAR(120),
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_bx_quadro_fotos_card ON bx_quadro_fotos (pedido_id);
      CREATE TABLE IF NOT EXISTS bx_quadro_movimentos (
        id           SERIAL PRIMARY KEY,
        quadro_id    INTEGER NOT NULL,
        pedido_id    INTEGER,
        referencia   TEXT,
        tipo         TEXT NOT NULL,
        de_status    TEXT,
        para_status  TEXT,
        descricao    TEXT,
        detalhes     JSONB,
        usuario_id   INTEGER,
        usuario_nome TEXT,
        origem       TEXT NOT NULL DEFAULT 'usuario',
        criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_bx_quadro_mov ON bx_quadro_movimentos (quadro_id, criado_em DESC);
      CREATE TABLE IF NOT EXISTS bx_config (
        chave VARCHAR(60) PRIMARY KEY,
        valor JSONB NOT NULL,
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`).catch(e => { estrutura = null; throw e; });
  }
  return estrutura;
}

// ── Configuração (colunas e campos) de cada quadro ──────────
const COLUNAS_PADRAO = [{ chave: 'entrada', nome: 'Entrada', cor: '#3b82f6', so_admin: false }];
const cfgs = new Map();
function cfgDe(id) {
  const n = Number(id);
  if (!cfgs.has(n)) {
    cfgs.set(n, criarConfigQuadro({ TC: `qd${n}_colunas`, TF: `qd${n}_campos`,
      tabPedidos: `(SELECT * FROM bx_quadro_cards WHERE quadro_id = ${n}) qc`, padrao: COLUNAS_PADRAO, tiposExtras: ['ns'] }));
  }
  return cfgs.get(n);
}


// ── Formulário inicial do SAC ───────────────────────────────
// A tela "Tratativa de manutenção - SAC" nasceu sem campos no Novo card. Na primeira vez que ela é
// aberta (uma vez só) o Formulário inicial recebe os campos do formulário do Pipefy:
// Nº do ticket (Blip), Telefone, Cliente, Origem do Card, Responsável pelo caso, Modelo máquina e problemas.
// Depois disso o admin edita tudo em Configurar → Formulário inicial (nada é refeito).
async function baseDeRegistro(rotuloRe, nomeBaseRe) {
  try { // reaproveita a base usada pelo mesmo campo no quadro de Orçamentos
    const r = await query(`SELECT lista FROM orc_campos WHERE ativo AND tipo = 'registro' AND lista IS NOT NULL AND rotulo ~* $1 ORDER BY id LIMIT 1`, [rotuloRe]);
    if (r.rows[0]?.lista) return String(r.rows[0].lista);
  } catch { /* quadro de orçamentos ainda sem campos */ }
  try {
    const r = await query(`SELECT id FROM bx_bases WHERE ativo AND nome ~* $1 ORDER BY id LIMIT 1`, [nomeBaseRe]);
    if (r.rows[0]) return String(r.rows[0].id);
  } catch { /* sem bases */ }
  return null;
}
// Liga o campo "Cliente" do Novo card da Tratativa à database de clientes (Cadastro Cliente), uma vez só,
// quando ele ainda é texto simples (como foi semeado antes da database existir).
async function ligarClienteSac(qid, TF) {
  const chave = `upg_cliente_${qid}`;
  try {
    const base = (await query(`SELECT id FROM bx_bases WHERE ativo AND nome ~* '^(cadastro +)?clientes?$' ORDER BY id LIMIT 1`)).rows[0];
    if (!base) return; // a database ainda não existe: tenta de novo na próxima abertura
    const reserva = await query(`INSERT INTO bx_config (chave, valor) VALUES ($1, 'true'::jsonb) ON CONFLICT (chave) DO NOTHING RETURNING chave`, [chave]);
    if (!reserva.rows[0]) return;
    await query(`UPDATE ${TF} SET tipo = 'registro', lista = $1 WHERE ativo AND coluna = 'inicio' AND tipo = 'texto' AND rotulo ~* '^cliente'`, [String(base.id)]);
    cfgDe(qid).invalidar();
  } catch (e) {
    console.error('⚠️ Cliente da Tratativa:', e.message);
    await query(`DELETE FROM bx_config WHERE chave = $1`, [chave]).catch(() => {});
  }
}
async function semearFormularioSac(qid) {
  try {
    const q = (await query(`SELECT id, nome FROM bx_quadros WHERE id = $1`, [qid])).rows[0];
    if (!q || !/tratativa.*manuten/i.test(q.nome)) return;
    const chave = `seed_inicio_${qid}`;
    // "Reserva" a semeadura de forma atômica: só uma requisição por vez faz (evita campos duplicados)
    const reserva = await query(`INSERT INTO bx_config (chave, valor) VALUES ($1, 'true'::jsonb) ON CONFLICT (chave) DO NOTHING RETURNING chave`, [chave]);
    const c = cfgDe(qid);
    await c.ler(); // cria as tabelas do quadro, se ainda não existirem
    const TF = `qd${Number(qid)}_campos`;
    if (!reserva.rows[0]) { await ligarClienteSac(qid, TF); return; }
    const ja = (await query(`SELECT COUNT(*)::int AS n FROM ${TF} WHERE ativo AND coluna = 'inicio'`)).rows[0].n;
    if (!ja) {
      const cliente = await baseDeRegistro('^cliente', 'cliente');
      const resp = await baseDeRegistro('respons', 'respons');
      const campos = [
        { tipo: 'texto', rotulo: 'Nº do ticket (Blip)' },
        { tipo: 'telefone', rotulo: 'Telefone', obrigatorio: true },
        cliente ? { tipo: 'registro', rotulo: 'Cliente', obrigatorio: true, lista: cliente } : { tipo: 'texto', rotulo: 'Cliente', obrigatorio: true },
        { tipo: 'unica', rotulo: 'Origem do Card', obrigatorio: true, opcoes: ['COMERCIAL', 'SUPORTE', 'ORÇAMENTO'], cria_opcoes: true },
        resp ? { tipo: 'registro', rotulo: 'Responsável pelo caso', lista: resp } : { tipo: 'texto', rotulo: 'Responsável pelo caso' },
        { tipo: 'conexao', rotulo: 'Modelo máquina', obrigatorio: true, lista: 'Modelos de máquina' },
        { tipo: 'longo', rotulo: 'Qual(is) o(s) problema(s) identificado(s)?' },
      ];
      for (const [i, f] of campos.entries()) {
        await query(
          `INSERT INTO ${TF} (coluna, tipo, rotulo, obrigatorio, opcoes, lista, ordem, cria_opcoes) VALUES ('inicio',$1,$2,$3,$4::jsonb,$5,$6,$7)`,
          [f.tipo, f.rotulo, !!f.obrigatorio, JSON.stringify(f.opcoes || []), f.lista || null, (i + 1) * 10, !!f.cria_opcoes]);
      }
      c.invalidar();
    }
    await ligarClienteSac(qid, TF);
  } catch (e) {
    console.error('⚠️ Formulário inicial do SAC:', e.message);
    await query(`DELETE FROM bx_config WHERE chave = $1`, [`seed_inicio_${qid}`]).catch(() => {}); // tenta de novo na próxima abertura
  }
}

const limpar = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Grava colunas e campos num quadro (mesmo caminho do "Configurar"). Usado pelo Construtor de telas ao aprovar. */
export function aplicarConfigNoQuadro(qid, dados, usuario = null) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(d) { if (this.statusCode >= 400) reject(Object.assign(new Error(d?.erro || 'Erro ao gravar a configuração.'), { status: this.statusCode })); else resolve(d); },
    };
    cfgDe(qid).salvarConfig({ body: dados, usuario, params: { qid: String(qid) } }, res, reject);
  });
}
/** Lê colunas e campos de um quadro (para copiar uma tela no Construtor). */
export const lerConfigDoQuadro = (qid) => cfgDe(qid).ler();

async function movimento(qid, card, tipo, { de = null, para = null, descricao = null, detalhes = null, usuario = null } = {}) {
  try {
    await query(`INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, de_status, para_status, descricao, detalhes, usuario_id, usuario_nome, origem)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11)`,
      [qid, card?.id || null, card?.titulo || null, tipo, de, para, descricao, detalhes ? JSON.stringify(detalhes) : null,
       usuario?.id || null, usuario?.nome || null, usuario ? 'usuario' : 'sistema']);
  } catch (e) { console.error('[Quadros] movimento:', e.message); }
}

// ── Acesso ──────────────────────────────────────────────────
async function nivelNoQuadro(usuario, qid) {
  if (!usuario) return 'nenhum';
  if (usuario.perfil === 'admin') return 'editar';
  const t = await telasDoUsuario(usuario.id).catch(() => null);
  const v = t?.[`quadro_${qid}`];
  return ['ver', 'editar'].includes(v) ? v : 'nenhum';
}
/** Middleware: quadro existe e o usuário tem acesso (GET com "Só ver"; o resto com "Ver e mexer"). */
export async function acessoQuadro(req, res, next) {
  try {
    await garantirQuadros();
    const qid = parseInt(req.params.qid) || 0;
    const q = (await query(`SELECT q.id, q.nome, q.ativo, COALESCE(to_jsonb(q) -> 'copiar_de', '[]'::jsonb) AS copiar_de FROM bx_quadros q WHERE q.id = $1`, [qid])).rows[0];
    if (!q || (!q.ativo && req.usuario?.perfil !== 'admin')) return res.status(404).json({ erro: 'Tela não encontrada.' });
    const nivel = await nivelNoQuadro(req.usuario, qid);
    const leitura = ['GET', 'HEAD'].includes(req.method);
    if (nivel === 'editar' || (nivel === 'ver' && leitura)) { req.quadro = q; return next(); }
    res.status(403).json({ erro: nivel === 'ver' ? 'Você só pode visualizar esta tela.' : 'Você não tem acesso a esta tela.' });
  } catch (err) { next(err); }
}

// ── Telas: lista, criar, renomear (admin) ───────────────────
// GET /telas — quadros criados + nomes das telas renomeadas (para o menu)
export async function verTelas(req, res, next) {
  try {
    await garantirCopia();
    const admin = req.usuario?.perfil === 'admin';
    const [q, n] = await Promise.all([
      query(`SELECT id, nome, ativo, ordem, COALESCE(copiar_de, '[]'::jsonb) AS copiar_de FROM bx_quadros ${admin ? '' : 'WHERE ativo'} ORDER BY ordem, id`),
      query(`SELECT valor FROM bx_config WHERE chave = 'telas_nomes'`),
    ]);
    res.json({ quadros: q.rows, nomes: n.rows[0]?.valor || {} });
  } catch (err) { next(err); }
}

// POST /telas/quadros { nome } (admin) — cria uma tela nova
export async function criarQuadro(req, res, next) {
  try {
    await garantirQuadros();
    const nome = limpar(req.body?.nome, 80);
    if (!nome) return res.status(400).json({ erro: 'Dê um nome para a tela.' });
    const ja = await query(`SELECT id FROM bx_quadros WHERE LOWER(nome) = LOWER($1) AND ativo`, [nome]);
    if (ja.rows[0]) return res.status(409).json({ erro: 'Já existe uma tela com esse nome.' });
    const r = await query(`INSERT INTO bx_quadros (nome, ordem, criado_por_nome) VALUES ($1, (SELECT COALESCE(MAX(ordem), 0) + 10 FROM bx_quadros), $2) RETURNING id, nome, ativo, ordem`,
      [nome, req.usuario?.nome || null]);
    await cfgDe(r.rows[0].id).ler(); // cria as tabelas de colunas/campos com a coluna "Entrada"
    res.status(201).json({ quadro: r.rows[0] });
  } catch (err) { next(err); }
}

// PATCH /telas/quadros/:id { nome?, ativo? } (admin)
export async function editarQuadro(req, res, next) {
  try {
    await garantirQuadros();
    const id = parseInt(req.params.id) || 0;
    const q = (await query(`SELECT * FROM bx_quadros WHERE id = $1`, [id])).rows[0];
    if (!q) return res.status(404).json({ erro: 'Tela não encontrada.' });
    const nome = req.body?.nome !== undefined ? limpar(req.body.nome, 80) : q.nome;
    if (!nome) return res.status(400).json({ erro: 'Dê um nome para a tela.' });
    const ativo = req.body?.ativo !== undefined ? !!req.body.ativo : q.ativo;
    await garantirCopia();
    // De quais telas copiar os cards que chegam em "Liberação de faturamento"
    const copiar = Array.isArray(req.body?.copiar_de)
      ? [...new Set(req.body.copiar_de.map(String).filter(k => (ORIGENS_COPIA[k] || /^quadro_\d+$/.test(k)) && k !== `quadro_${id}`))].slice(0, 20)
      : (q.copiar_de || []);
    const r = await query(`UPDATE bx_quadros SET nome = $2, ativo = $3, copiar_de = $4::jsonb WHERE id = $1 RETURNING id, nome, ativo, ordem, COALESCE(copiar_de, '[]'::jsonb) AS copiar_de`,
      [id, nome, ativo, JSON.stringify(copiar)]);
    res.json({ quadro: r.rows[0] });
  } catch (err) { next(err); }
}

// PUT /telas/nomes { nomes: { chave: nome } } (admin) — renomeia as telas do sistema (vazio = nome original)
export async function salvarNomesTelas(req, res, next) {
  try {
    await garantirQuadros();
    const ent = req.body?.nomes;
    if (!ent || typeof ent !== 'object' || Array.isArray(ent)) return res.status(400).json({ erro: 'Envie { nomes: { tela: nome } }.' });
    const nomes = {};
    for (const [k, v] of Object.entries(ent)) {
      if (!/^[a-z_]{2,40}$/.test(k)) continue;
      const n = limpar(v, 60);
      if (n) nomes[k] = n;
    }
    await query(`INSERT INTO bx_config (chave, valor) VALUES ('telas_nomes', $1::jsonb)
                 ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = NOW()`, [JSON.stringify(nomes)]);
    res.json({ nomes });
  } catch (err) { next(err); }
}

// ── Configuração do quadro (engrenagem) ─────────────────────
export const verConfigQuadro = async (req, res, next) => { await semearFormularioSac(Number(req.params.qid)); return cfgDe(req.params.qid).verConfig(req, res, next); };
export const salvarConfigQuadroDin = (req, res, next) => cfgDe(req.params.qid).salvarConfig(req, res, next);
export const adicionarOpcaoQuadro = (req, res, next) => cfgDe(req.params.qid).adicionarOpcao(req, res, next);

// ── Cópia de cards de outras telas ──────────────────────────
// Em Telas, cada tela criada escolhe de quais telas recebe uma cópia dos cards
// que chegam na coluna "Liberação de faturamento" (ex.: "Notas de Serviços").
// A cópia guarda de onde veio (etiqueta no card) e um resumo do card original.
export const ORIGENS_COPIA = { orcamentos: 'Orçamentos', lojinha: 'Lojinha Boxer', logistica_cif: 'Garantia - Boxer Soldas',
  // 18/12/2026: não é cópia de "Liberação de faturamento" — a tela puxa as notas da Devolução (NF) do WMS
  wms_devolucao: 'Devolução (NF) - WMS' };
let colCopia = null;
function garantirCopia() {
  return (colCopia ||= garantirQuadros().then(() => query(`
    ALTER TABLE bx_quadros ADD COLUMN IF NOT EXISTS copiar_de JSONB;
    ALTER TABLE bx_quadro_cards ADD COLUMN IF NOT EXISTS origem_tela VARCHAR(40);
    ALTER TABLE bx_quadro_cards ADD COLUMN IF NOT EXISTS origem_id INTEGER;
    ALTER TABLE bx_quadro_cards ADD COLUMN IF NOT EXISTS origem_nome VARCHAR(80);
    ALTER TABLE bx_quadro_cards ADD COLUMN IF NOT EXISTS origem_dados JSONB;
    CREATE UNIQUE INDEX IF NOT EXISTS ux_bx_quadro_cards_origem ON bx_quadro_cards (quadro_id, origem_tela, origem_id) WHERE origem_tela IS NOT NULL;`))
    .catch(e => { colCopia = null; throw e; }));
}
const normTxt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const ehLiberacao = (nome) => /libera\w*\s+(de\s+|para\s+)?fatura/.test(normTxt(nome));

async function nomeTela(tela) {
  const m = /^quadro_(\d+)$/.exec(tela);
  if (m) return (await query(`SELECT nome FROM bx_quadros WHERE id = $1`, [Number(m[1])])).rows[0]?.nome || 'Tela';
  const nomes = (await query(`SELECT valor FROM bx_config WHERE chave = 'telas_nomes'`)).rows[0]?.valor || {};
  return nomes[tela] || ORIGENS_COPIA[tela] || tela;
}

// Resumo do card original (vai na cópia)
async function resumoOrigem(tela, id) {
  const v = (rotulo, valor) => (valor == null || String(valor).trim() === '' ? null : { rotulo, valor: String(valor).trim() });
  if (tela === 'orcamentos') {
    const p = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1`, [id])).rows[0];
    if (!p) return null;
    return { titulo: p.cliente_nome || p.referencia || `Orçamento #${p.id}`, link: '/pedidos-orcamento', dados: [
      v('Card', `#${p.id}${p.pipefy_card_id ? ` · Pipefy #${p.pipefy_card_id}` : ''}`), v('Cliente', p.cliente_nome), v('CPF/CNPJ', p.cliente_cnpj),
      v('NS', p.ns_entrada), v('Pedido de venda', p.zen_venda_numero), v('Nota fiscal', p.zen_nf_numero), v('Aprovação', p.aprovacao)].filter(Boolean) };
  }
  if (tela === 'lojinha' || tela === 'logistica_cif') {
    const p = (await query(`SELECT * FROM lojinha_boxer_pedidos WHERE id = $1`, [id])).rows[0];
    if (!p) return null;
    return { titulo: `Pedido ${p.numero_pedido}${p.cliente_nome ? ` — ${p.cliente_nome}` : ''}`, link: tela === 'lojinha' ? '/lojinha' : '/logistica-cif', dados: [
      v('Pedido', p.numero_pedido), v('Cliente', p.cliente_nome), v('CPF/CNPJ', p.documento), v('Vendedora', p.vendedora),
      v('Envio', [p.tipo_envio, p.transportadora].filter(Boolean).join(' · ')), v('Pedido de venda', p.zen_venda_numero), v('Nota fiscal', p.zen_nf_numero)].filter(Boolean) };
  }
  const m = /^quadro_(\d+)$/.exec(tela);
  if (m) {
    const c = (await query(`SELECT * FROM bx_quadro_cards WHERE id = $1 AND quadro_id = $2`, [id, Number(m[1])])).rows[0];
    if (!c) return null;
    return { titulo: c.titulo, link: `/quadro/${m[1]}`, dados: [v('Card', `#${c.id}`)].filter(Boolean) };
  }
  return null;
}

/** Card chegou em "Liberação de faturamento" na tela `tela`: copia para as telas que pediram. Nunca lança erro. */
export async function copiarParaTelas(tela, id, usuario = null) {
  try {
    await garantirCopia();
    const qs = (await query(`SELECT id, nome FROM bx_quadros WHERE ativo AND copiar_de @> jsonb_build_array($1::text)`, [tela])).rows
      .filter(q => tela !== `quadro_${q.id}`);
    if (!qs.length) return;
    for (const q of qs) await copiarCardParaQuadro(q.id, tela, id, usuario);
  } catch (e) { console.error('[Quadros] copiar card:', e.message); }
}

/** Copia um card de `tela` para o quadro `qid` (sem duplicar). Devolve o card novo, ou null se já existia. */
export async function copiarCardParaQuadro(qid, tela, id, usuario = null) {
  await garantirCopia();
  const r = await resumoOrigem(tela, id);
  if (!r) return null;
  const nome = await nomeTela(tela);
  const cfg = await cfgDe(qid).ler();
  const col = cfg.colunas.find(x => !x.arquivada) || cfg.colunas[0];
  const ins = await query(
    `INSERT INTO bx_quadro_cards (quadro_id, titulo, status, valores, criado_por, criado_por_nome, origem_tela, origem_id, origem_nome, origem_dados)
     VALUES ($1, $2, $3, '{}'::jsonb, $4, $5, $6, $7, $8, $9::jsonb) ON CONFLICT DO NOTHING RETURNING *`,
    [Number(qid), String(r.titulo || `Card #${id}`).slice(0, 200), col?.chave || 'entrada', usuario?.id || null, usuario?.nome || 'Sistema',
     tela, id, nome.slice(0, 80), JSON.stringify({ dados: r.dados, link: r.link })]);
  if (ins.rows[0]) {
    await movimento(Number(qid), ins.rows[0], 'criado', { para: ins.rows[0].status, usuario,
      descricao: `Cópia do card de ${nome} (chegou em Liberação de faturamento)`, detalhes: { origem: tela, origem_id: id } });
    await fotografarCard(Number(qid), ins.rows[0].id).catch(e => console.error('[Quadros] cópia completa:', e.message));
  }
  return ins.rows[0] || null;
}

/**
 * Cópia fixa: grava no card desta tela tudo do card original naquele momento — campos de todas as fases,
 * peças, Zen (pedido/ordem/NF), e-mails de Notas de serviço/Retorno de conserto, fotos (copiadas para esta
 * tela) e o histórico (copiado para o histórico desta tela). Depois disso o card não depende mais do original.
 */
export async function fotografarCard(qid, cardId, { refazer = false } = {}) {
  const c = (await query(`SELECT * FROM bx_quadro_cards WHERE id = $1 AND quadro_id = $2`, [cardId, qid])).rows[0];
  if (!c || c.origem_tela !== 'orcamentos') return null;
  if (c.origem_dados?.snapshot && !refazer) return c;
  const pedido = await pedidoOrcamentoCompleto(c.origem_id);
  if (!pedido) return null;
  const emails = await emailsFaturamentoCard(c.origem_id).catch(() => null);
  const movs = (await query(`SELECT tipo, de_status, para_status, descricao, detalhes, usuario_id, usuario_nome, origem, criado_em
      FROM pedidos_orcamento_movimentos WHERE pedido_id = $1 ORDER BY criado_em, id`, [c.origem_id])).rows;
  // Fotos: copia para esta tela (o arquivo é o mesmo; só não apaga enquanto alguém usa)
  const jaTem = Number((await query(`SELECT COUNT(*) AS n FROM bx_quadro_fotos WHERE pedido_id = $1 AND quadro_id = $2`, [cardId, qid])).rows[0].n);
  if (!jaTem) {
    await query(`INSERT INTO bx_quadro_fotos (quadro_id, pedido_id, campo_id, imagem, miniatura, mime, nome, blob_url, tamanho, usuario_id, usuario_nome, created_at)
      SELECT $1, $2, campo_id, imagem, miniatura, mime, nome, blob_url, tamanho, usuario_id, usuario_nome, created_at FROM orc_fotos WHERE pedido_id = $3 ORDER BY id`,
      [qid, cardId, c.origem_id]);
  }
  // Histórico: as linhas do Orçamento entram no histórico desta tela (sem mexer nas fases daqui)
  const jaHist = Number((await query(`SELECT COUNT(*) AS n FROM bx_quadro_movimentos WHERE quadro_id = $1 AND pedido_id = $2 AND tipo LIKE 'orcamento:%'`, [qid, cardId])).rows[0].n);
  if (!jaHist) {
    for (const m of movs) {
      await query(`INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, descricao, detalhes, usuario_id, usuario_nome, origem, criado_em)
                   VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10)`,
        [qid, cardId, c.titulo, `orcamento:${m.tipo}`, `[Orçamento] ${m.descricao || m.tipo}`,
         JSON.stringify({ ...(m.detalhes || {}), de_orcamento: m.de_status, para_orcamento: m.para_status }),
         m.usuario_id, m.usuario_nome, m.origem || 'usuario', m.criado_em]);
    }
  }
  const snapshot = {
    pedido: { ...pedido, fotos_locais: undefined },
    movimentos: movs.map(m => ({ de_status: m.de_status, para_status: m.para_status, criado_em: m.criado_em })),
    emails, copiado_em: new Date().toISOString(),
  };
  const r = await query(`UPDATE bx_quadro_cards SET origem_dados = COALESCE(origem_dados, '{}'::jsonb) || jsonb_build_object('snapshot', $2::jsonb), atualizado_em = NOW()
                          WHERE id = $1 RETURNING *`, [cardId, JSON.stringify(snapshot)]);
  return r.rows[0];
}

// Tratativa vinda do quadro do SAC (origem 'boxer'): fotos e vídeos dos campos de anexo, lidos do card de origem
export async function anexosTratativaBoxer(t) {
  if (!t || t.origem !== 'boxer' || !t.card_id) return t;
  try {
    const card = (await query(`SELECT id, quadro_id FROM bx_quadro_cards WHERE id = $1`, [parseInt(t.card_id) || 0])).rows[0];
    if (!card) return t;
    const fotos = (await query(`SELECT id, campo_id, nome, mime, blob_url FROM bx_quadro_fotos WHERE pedido_id = $1 AND quadro_id = $2 ORDER BY id`,
      [card.id, card.quadro_id])).rows;
    if (!fotos.length) return t;
    const c = cfgDe(card.quadro_id);
    const cfg = await c.ler();
    const nomeArq = (f, i) => f.nome || `${String(f.mime || '').startsWith('video/') ? 'Vídeo' : 'Foto'} ${i + 1}`;
    const usados = new Set();
    const anexos = [];
    for (const f of cfg.campos.filter(x => x.tipo === 'anexo')) {
      const id = c.idCampoConfig(f);
      const doCampo = fotos.filter(x => x.campo_id === id);
      if (!doCampo.length) continue;
      doCampo.forEach(x => usados.add(x.id));
      anexos.push({ id, nome: f.rotulo, tipo: 'anexo', anexos: doCampo.map((x, i) => ({ nome: nomeArq(x, i), caminho: `bx:${x.id}`, mime: x.mime })) });
    }
    const resto = fotos.filter(x => !usados.has(x.id));
    if (resto.length) anexos.push({ id: 'bx_fotos', nome: 'Fotos e vídeos', tipo: 'anexo', anexos: resto.map((x, i) => ({ nome: nomeArq(x, i), caminho: `bx:${x.id}`, mime: x.mime })) });
    return { ...t, campos: [...(t.campos || []).filter(x => !x.anexos), ...anexos] };
  } catch { return t; }
}

// Responde o anexo "bx:<foto>" de uma tratativa do SAC do Boxer: link do vídeo/arquivo (blob) ou a própria imagem
export async function responderAnexoTratativaBoxer(t, caminho, req, res) {
  const f = (await query(`SELECT id, imagem, mime, nome, blob_url FROM bx_quadro_fotos WHERE id = $1 AND pedido_id = $2`,
    [parseInt(String(caminho).slice(3)) || 0, parseInt(t?.card_id) || 0])).rows[0];
  if (!f) return res.status(404).json({ erro: 'Anexo não encontrado.' });
  if (f.blob_url) return res.json({ url: f.blob_url });
  if (req.query.baixar !== '1') return res.json({ inline: true, mime: f.mime || 'image/jpeg' });
  res.set('Content-Type', f.mime || 'image/jpeg');
  res.set('Cache-Control', 'private, max-age=86400');
  res.send(f.imagem);
}

// GET /quadros/:qid/cards/:id/nf/:tipo — XML/PDF da nota do card copiado (nota guardada na cópia)
export async function arquivoNotaCardQuadro(req, res) {
  try {
    const tipo = req.params.tipo === 'xml' ? 'xml' : req.params.tipo === 'pdf' ? 'pdf' : null;
    if (!tipo) return res.status(400).json({ erro: 'Tipo inválido (xml ou pdf).' });
    const c = await cardDoQuadro(req.quadro.id, req.params.id);
    if (!c) return res.status(404).json({ erro: 'Card não encontrado.' });
    const nf = c.origem_dados?.snapshot?.pedido?.zen_nota_id;
    if (!nf) return res.status(409).json({ erro: 'Este card não tem nota fiscal no Zen.' });
    const a = await arquivoNotaZen(nf, tipo);
    res.setHeader('Content-Type', a.contentType);
    res.setHeader('Content-Disposition', `${tipo === 'pdf' ? 'inline' : 'attachment'}; filename="${a.nome}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(a.buffer);
  } catch (e) { res.status(e.status || 502).json({ erro: e.message }); }
}

// ── Cards ───────────────────────────────────────────────────
const SELECT_CARD = `SELECT c.*, (SELECT COALESCE(json_agg(json_build_object('id', f.id, 'campo', f.campo_id, 'mime', f.mime, 'nome', f.nome,
    'blob_url', f.blob_url, 'tamanho', f.tamanho) ORDER BY f.id), '[]'::json) FROM bx_quadro_fotos f WHERE f.pedido_id = c.id) AS fotos_locais
  FROM bx_quadro_cards c`;

// Campo "Nº de NS (automático)": o nº do card, gravado nos valores (como o ID do Pipefy no Registro de NS).
// Preenche os cards que ainda não têm (cards novos e os que já existiam quando o campo foi criado).
// Nº de NS: sequência própria (0000000001, 0000000002…), 10 dígitos, um por card, na ordem de criação.
let estNS = null;
const garantirNS = () => (estNS ||= query(`ALTER TABLE bx_quadro_cards ADD COLUMN IF NOT EXISTS ns VARCHAR(10);
  CREATE SEQUENCE IF NOT EXISTS bx_ns_seq START 1;
  CREATE UNIQUE INDEX IF NOT EXISTS uq_bx_quadro_cards_ns ON bx_quadro_cards (ns) WHERE ns IS NOT NULL;`).catch(e => { estNS = null; throw e; }));
async function preencherNS(qid, cfg, c, cardId = null) {
  const campos = cfg.campos.filter(x => x.tipo === 'ns');
  if (!campos.length) return;
  await garantirNS();
  const sem = (await query(`SELECT id FROM bx_quadro_cards WHERE quadro_id = $1 AND ns IS NULL${cardId ? ' AND id = $2' : ''} ORDER BY id`,
    cardId ? [qid, cardId] : [qid])).rows;
  for (const r of sem) {
    await query(`UPDATE bx_quadro_cards SET ns = LPAD(nextval('bx_ns_seq')::text, 10, '0') WHERE id = $1 AND ns IS NULL`, [r.id]);
  }
  for (const f of campos) {
    await query(`UPDATE bx_quadro_cards SET valores = COALESCE(valores, '{}'::jsonb) || jsonb_build_object($2::text, ns)
      WHERE quadro_id = $1 AND ns IS NOT NULL AND (valores->>$2::text) IS DISTINCT FROM ns${cardId ? ' AND id = $3' : ''}`,
      cardId ? [qid, c.idCampoConfig(f), cardId] : [qid, c.idCampoConfig(f)]);
  }
  // Cards já enviados para Orçamentos/Garantia: o Registro de NS de lá passa a ser o nº de NS
  if (!cardId) {
    for (const tab of ['pedidos_orcamento', 'lojinha_boxer_pedidos']) {
      await query(`UPDATE ${tab} p SET tratativa_card_id = c.ns, tratativa = jsonb_set(p.tratativa, '{ns}', to_jsonb(c.ns))
        FROM bx_quadro_cards c WHERE c.quadro_id = $1 AND c.ns IS NOT NULL AND p.tratativa->>'origem' = 'boxer'
          AND p.tratativa->>'card_id' = c.id::text AND p.tratativa_card_id IS DISTINCT FROM c.ns`, [qid]).catch(() => {});
    }
  }
}

// GET /quadros/:qid/cards
// Cópias que faltaram: orçamentos que chegaram em "Liberação de faturamento" nos últimos 15 dias e não têm
// cópia nesta tela (ex.: a tela ficou um tempo sem "Orçamentos" marcado). Roda na rotina do cron (não ao abrir a
// tela: a cópia completa é lenta), com tempo limitado; o que não der fica para a próxima rodada.
export async function recuperarCopiasOrcamentos({ limiteMs = 15000 } = {}) {
  const feitos = [];
  try {
    await garantirCopia();
    const qs = (await query(`SELECT id FROM bx_quadros WHERE ativo AND copiar_de @> '["orcamentos"]'::jsonb`)).rows;
    const fim = Date.now() + limiteMs;
    for (const { id: qid } of qs) feitos.push(...await recuperarDoQuadro(qid, fim));
  } catch (e) { console.error('[Quadros] recuperar cópias:', e.message); }
  return { copiados: feitos.length, cards: feitos };
}
async function recuperarDoQuadro(qid, fim) {
  const feitos = [];
  {
    await garantirCopia();
    const cols = (await query(`SELECT chave, nome FROM orc_colunas WHERE ativo`)).rows.filter(c => ehLiberacao(c.nome)).map(c => c.chave);
    if (!cols.length) return feitos;
    const faltam = (await query(
      `SELECT DISTINCT m.pedido_id FROM pedidos_orcamento_movimentos m
         JOIN pedidos_orcamento p ON p.id = m.pedido_id
        WHERE m.tipo = 'movido' AND m.para_status = ANY($2::text[]) AND m.criado_em > NOW() - INTERVAL '15 days'
          AND NOT EXISTS (SELECT 1 FROM bx_quadro_cards c WHERE c.quadro_id = $1 AND c.origem_tela = 'orcamentos' AND c.origem_id = m.pedido_id)
        ORDER BY m.pedido_id LIMIT 40`, [qid, cols])).rows.map(r => r.pedido_id);
    for (const id of faltam) {
      if (Date.now() > fim) break;
      const c = await copiarCardParaQuadro(qid, 'orcamentos', id, null).catch(e => { console.error('[Quadros] recuperar cópia:', e.message); return null; });
      if (c) feitos.push(id);
    }
  }
  return feitos;
}

// ── Notas de devolução do WMS (18/12/2026, pedido do Dhiefferton) ─────────────
// Tela com "Devolução (NF) - WMS" marcada: cada MÁQUINA (serial) de nota recebida com a tag Estoque devolução vira um card (na 1ª coluna),
// uma vez só (origem_tela 'wms_devolucao', origem_id = id da nota no Zen). O resumo (cliente, NF, andamento,
// itens) é atualizado a cada leitura; o card não é movido sozinho. Tudo em lote; no máximo 1 leitura a cada
// 3 min por tela, com tempo-limite (a tela abre com o que já tem se o WMS demorar).
const ultimaLeituraDev = new Map();
const fmtData = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : null);
const STATUS_DEV = { pendente: 'Pendente (não aberta no WMS)', em_andamento: 'Em andamento no WMS', concluida: 'Concluída no WMS' };
export async function sincronizarDevolucoesWms(qid, { forcar = false, timeoutMs = 5000 } = {}) {
  const agora = Date.now();
  if (!forcar && agora - (ultimaLeituraDev.get(qid) || 0) < 3 * 60 * 1000) return { pulado: true };
  ultimaLeituraDev.set(qid, agora);
  const base = String(process.env.BOXER_WMS_API_URL || '').replace(/\/+$/, '');
  const segredo = process.env.FROTAS_API_SECRET;
  if (!base || !segredo) return { erro: 'BOXER_WMS_API_URL / FROTAS_API_SECRET não configurados' };
  await garantirCopia();
  const r = await fetch(`${base}/operacoes/devolucoes?destino=estoque_devolucao`, { headers: { Authorization: `Bearer ${segredo}` }, signal: AbortSignal.timeout(timeoutMs) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.erro || `O WMS respondeu ${r.status}`);
  // 18/12/2026 (correção do Dhiefferton): só notas já recebidas (concluídas) e com a tag "Estoque devolução";
  // UM CARD POR MÁQUINA (serial do WMS), layout "máquina em destaque".
  const notas = Array.isArray(j?.notas)
    ? j.notas.filter(n => Number(n.id) > 0 && n.status === 'concluida' && n.destino === 'estoque_devolucao') : [];
  await garantirCopia();
  // Cards antigos (um por nota, origem 'wms_devolucao') que ninguém mexeu: saem (o novo é por máquina)
  await query(
    `DELETE FROM bx_quadro_cards c WHERE c.quadro_id = $1 AND c.origem_tela = 'wms_devolucao'
        AND c.valores = '{}'::jsonb AND NOT EXISTS (SELECT 1 FROM bx_quadro_fotos f WHERE f.pedido_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM bx_quadro_movimentos m WHERE m.pedido_id = c.id AND m.tipo <> 'criado')`, [qid])
    .catch(e => console.error('[Quadros] limpar cards por nota:', e.message));
  if (!notas.length) return { novos: 0, total: 0, avisos: j?.avisos || [] };
  const cfg = await cfgDe(qid).ler();
  const col = cfg.colunas.find(x => !x.arquivada) || cfg.colunas[0];
  const linhas = [];
  for (const n of notas) {
    const seriais = Array.isArray(n.seriais) ? n.seriais : [];
    const comSerial = new Set(seriais.map(x => String(x.sku || '')));
    const pecas = (Array.isArray(n.itens) ? n.itens : []).filter(i => !comSerial.has(String(i.sku || '')))
      .map(i => ({ sku: i.sku || null, descricao: i.descricao || null, quantidade: Number(i.quantidade) || 0 }));
    const entrada = n.recebidaEm ? new Date(n.recebidaEm).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : fmtData(n.data);
    for (const x of seriais) {
      const num = parseInt(String(x.serial || '').replace(/\D/g, ''), 10);
      if (!(num > 0)) continue;
      const dados = [
        { rotulo: 'Serial', valor: x.serial },
        { rotulo: 'Máquina', valor: [x.sku, x.descricao].filter(Boolean).join(' - ') || null },
        { rotulo: 'NF de devolução', valor: n.numero ? String(n.numero) : null },
        { rotulo: 'Cliente', valor: n.cliente || null },
        { rotulo: 'Entrada da nota', valor: entrada },
        { rotulo: 'Data da nota', valor: fmtData(n.data) },
        { rotulo: 'Peças da nota', valor: pecas.length ? pecas.map(p => `${p.sku || 's/ SKU'}${p.descricao ? ` ${String(p.descricao).slice(0, 50)}` : ''}${p.quantidade > 1 ? ` (${p.quantidade})` : ''}`).join(' · ') : null },
        { rotulo: 'ID da nota no Zen', valor: String(n.id) },
      ].filter(d => d.valor);
      linhas.push({ id: num, titulo: `${x.serial} — ${[x.sku, x.descricao].filter(Boolean).join(' ')}`.slice(0, 200),
        dados: { dados, link: '/wms/coletor/nf-devolucao',
          maquina: { serial: x.serial, sku: x.sku || null, descricao: x.descricao || null },
          nota: { id: Number(n.id), numero: n.numero || null, cliente: n.cliente || null, entrada, data: n.data || null },
          pecas } });
    }
  }
  if (!linhas.length) return { novos: 0, total: 0, avisos: j?.avisos || [] };
  // Cria os que faltam (um INSERT só) e atualiza o resumo dos que já existem (um UPDATE só)
  const ins = await query(
    `INSERT INTO bx_quadro_cards (quadro_id, titulo, status, valores, criado_por_nome, origem_tela, origem_id, origem_nome, origem_dados)
     SELECT $1, x.titulo, $2, '{}'::jsonb, 'Sistema', 'wms_devolucao_maq', x.id, 'Devolução (NF) - WMS', x.dados
       FROM jsonb_to_recordset($3::jsonb) AS x(id INTEGER, titulo TEXT, dados JSONB)
     ON CONFLICT DO NOTHING RETURNING id, titulo, status, origem_id`,
    [qid, col?.chave || 'entrada', JSON.stringify(linhas)]);
  await query(
    `UPDATE bx_quadro_cards c SET origem_dados = x.dados, atualizado_em = NOW()
       FROM jsonb_to_recordset($2::jsonb) AS x(id INTEGER, dados JSONB)
      WHERE c.quadro_id = $1 AND c.origem_tela = 'wms_devolucao_maq' AND c.origem_id = x.id AND c.origem_dados IS DISTINCT FROM x.dados`,
    [qid, JSON.stringify(linhas)]);
  if (ins.rows.length) {
    await query(
      `INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, de_status, para_status, descricao, detalhes, origem)
       SELECT $1, x.id, x.titulo, 'criado', NULL, x.status, 'Máquina da nota de devolução (Devolução (NF) do WMS, tag Estoque devolução)', jsonb_build_object('serial', x.origem_id), 'sistema'
         FROM jsonb_to_recordset($2::jsonb) AS x(id INTEGER, titulo TEXT, status TEXT, origem_id INTEGER)`,
      [qid, JSON.stringify(ins.rows)]).catch(e => console.error('[Quadros] movimentos devolução:', e.message));
  }
  return { novos: ins.rows.length, total: linhas.length, avisos: j?.avisos || [] };
}

export async function listarCards(req, res, next) {
  try {
    const qid = req.quadro.id;
    await semearFormularioSac(qid);
    if (Array.isArray(req.quadro.copiar_de) && req.quadro.copiar_de.includes('wms_devolucao')) {
      await sincronizarDevolucoesWms(qid, { forcar: req.query.atualizar === '1' }).catch(e => console.error('[Quadros] devoluções do WMS:', e.message));
    }
    const cfg = await cfgDe(qid).ler();
    await preencherNS(qid, cfg, cfgDe(qid));
    const arquivadas = cfg.colunas.filter(c => c.arquivada).map(c => c.chave);
    const r = await query(
      `SELECT * FROM ((${SELECT_CARD} WHERE c.quadro_id = $1 AND c.status <> '_encaminhado' AND NOT (c.status = ANY($2::text[])))
        UNION ALL (${SELECT_CARD} WHERE c.quadro_id = $1 AND c.status = ANY($2::text[]) ORDER BY c.entrou_em DESC LIMIT 100)) t
        ORDER BY t.entrou_em DESC, t.id DESC`, [qid, arquivadas]);
    res.json({ quadro: req.quadro, cards: r.rows });
  } catch (err) { next(err); }
}

// Aceita bx_<id> e as chaves dos campos configurados (ex.: campos trazidos do Pipefy, como os do CRM)
function limparValores(campos, aceitas = null, prefixo = /^bx_\d{1,10}$/) {
  const out = {};
  if (!campos || typeof campos !== 'object' || Array.isArray(campos)) return out;
  for (const [k, v] of Object.entries(campos)) {
    if (!prefixo.test(k) && !(aceitas && aceitas.has(k))) continue;
    const valor = v == null ? '' : String(v).slice(0, 5000);
    out[k] = valor;
  }
  return out;
}

// POST /quadros/:qid/cards { titulo, campos: { bx_<id>: valor } } — card novo (formulário inicial)
export async function criarCard(req, res, next) {
  try {
    const qid = req.quadro.id;
    const c = cfgDe(qid);
    const cfg = await c.ler();
    const valores = Object.fromEntries(Object.entries(limparValores(req.body?.campos, new Set(cfg.campos.map(f => c.idCampoConfig(f))))).filter(([, v]) => v !== ''));
    // Campos de nome do formulário inicial: quem criou o card (travados, pelo login)
    for (const k of idsTravados(cfg.campos, c.idCampoConfig)) delete valores[k];
    Object.assign(valores, await preencherPeloLogin(cfg.campos, c.idCampoConfig, ['inicio'], valores, req.usuario) || {});
    const faltando = cfg.campos.filter(f => f.coluna === 'inicio' && f.tipo !== 'anexo' && f.tipo !== 'ns' && exigidoAgora(f, cfg.campos, valores, c.idCampoConfig)
      && !String(valores[c.idCampoConfig(f)] ?? '').replace(/[\[\]"]/g, '').trim());
    if (faltando.length) return res.status(400).json({ erro: `Preencha: ${faltando.map(f => f.rotulo).join(', ')}.` });
    // Título automático (a tela não pede mais): o cliente, senão o 1º campo preenchido do formulário
    const legivel = (v) => {
      let t = String(v ?? '').trim();
      if (/^[\[{]/.test(t)) { try { const j = JSON.parse(t); const x = Array.isArray(j) ? j[0] : j; t = typeof x === 'object' && x ? String(x.descricao || x.nome || x.titulo || '') : String(x ?? ''); } catch { /* texto */ } }
      return limpar(t, 200);
    };
    const doInicio = cfg.campos.filter(f => f.coluna === 'inicio' && f.tipo !== 'anexo');
    const campoCliente = doInicio.find(f => /^cliente/i.test(f.rotulo) && legivel(valores[c.idCampoConfig(f)]));
    let titulo = limpar(req.body?.titulo, 200)
      || (campoCliente ? legivel(valores[c.idCampoConfig(campoCliente)]) : '')
      || doInicio.map(f => legivel(valores[c.idCampoConfig(f)])).find(Boolean) || '';
    const coluna = cfg.colunas.find(x => !x.arquivada) || cfg.colunas[0];
    const copiados = preencherCopias(cfg, c, ['inicio', coluna?.chave || 'entrada'], valores);
    if (copiados) Object.assign(valores, copiados);
    const r = await query(
      `INSERT INTO bx_quadro_cards (quadro_id, titulo, status, valores, criado_por, criado_por_nome)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6) RETURNING *`,
      [qid, titulo || 'Card novo', coluna?.chave || 'entrada', JSON.stringify(valores), req.usuario?.id || null, req.usuario?.nome || null]);
    let card = r.rows[0];
    if (!titulo) card = (await query(`UPDATE bx_quadro_cards SET titulo = $2 WHERE id = $1 RETURNING *`, [card.id, `Card #${card.id}`])).rows[0];
    if (cfg.campos.some(f => f.tipo === 'ns')) {
      await preencherNS(qid, cfg, c, card.id);
      card = (await query(`SELECT * FROM bx_quadro_cards WHERE id = $1`, [card.id])).rows[0];
    }
    await movimento(qid, card, 'criado', { para: card.status, usuario: req.usuario, descricao: `Card criado em ${coluna?.nome || card.status}` });
    card = await aposCriarCard(qid, card, 'tela'); // automações de card criado (ex.: CRM: emb_id e aviso para a Stegia)
    res.status(201).json({ card: { ...card, fotos_locais: [] } });
  } catch (err) { next(err); }
}

// "Já vem preenchido com": campos destas colunas ainda vazios recebem o valor do campo de origem (a pessoa pode trocar depois)
const temValorCfg = (v) => !!String(v ?? '').replace(/[\[\]"]/g, '').trim();
function preencherCopias(cfg, c, colunas, valores) {
  const novo = { ...valores };
  let mudou = false;
  for (const f of cfg.campos) {
    if (!colunas.includes(f.coluna) || !f.copiar_de?.campo) continue;
    const k = c.idCampoConfig(f);
    if (temValorCfg(novo[k])) continue;
    const o = cfg.campos.find(x => String(x.id) === String(f.copiar_de.campo));
    const v = o ? novo[c.idCampoConfig(o)] : undefined;
    if (temValorCfg(v)) { novo[k] = v; mudou = true; }
  }
  return mudou ? novo : null;
}

async function cardDoQuadro(qid, id) {
  return (await query(`SELECT * FROM bx_quadro_cards WHERE id = $1 AND quadro_id = $2`, [parseInt(id) || 0, qid])).rows[0];
}

// POST /quadros/:qid/cards/:id/mover { status }
export async function moverCard(req, res, next) {
  try {
    const qid = req.quadro.id;
    const c = cfgDe(qid);
    const cfg = await c.ler();
    const col = new Map(cfg.colunas.map(x => [x.chave, x]));
    const status = String(req.body?.status || '');
    if (!col.has(status)) return res.status(400).json({ erro: 'Coluna inválida.' });
    const p = await cardDoQuadro(qid, req.params.id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado.' });
    const atual = p.status;
    if (status === atual) return res.json({ card: p });
    // Coluna restrita: só admin e operador tiram cards dela (entrar nela é livre)
    if (!['admin', 'operador'].includes(req.usuario?.perfil) && col.get(atual)?.so_admin) {
      return res.status(403).json({ erro: 'Mover cards nessa coluna é só do administrador e do operador.' });
    }
    const destinos = destinosPara(col.get(atual), req.usuario);
    if (Array.isArray(destinos) && !destinos.includes(status)) {
      return res.status(400).json({ erro: `De "${col.get(atual)?.nome || atual}" não dá para mover para "${col.get(status)?.nome || status}". Ajuste em Configurar.` });
    }
    let valores = p.valores || {};
    // Admin voltando o card para uma coluna anterior: não exige os campos obrigatórios da coluna atual
    const ordemCol = (k) => cfg.colunas.findIndex(x => x.chave === k);
    const voltandoAdmin = req.usuario?.perfil === 'admin' && ordemCol(status) >= 0 && ordemCol(status) < ordemCol(atual);
    // Campos de nome da coluna que o card está deixando: quem moveu (pelo login)
    const peloLogin = voltandoAdmin ? null : await preencherPeloLogin(cfg.campos, c.idCampoConfig, [atual, 'inicio'], valores, req.usuario);
    if (peloLogin) valores = { ...valores, ...peloLogin };
    // Regras da coluna (Configurar → "Regras para mover")
    const motivo = bloqueioRegra(col.get(atual), status, cfg.campos, valores, c.idCampoConfig);
    if (motivo) return res.status(400).json({ erro: `Não dá para mover para "${col.get(status)?.nome || status}": ${motivo} (regra da coluna "${col.get(atual)?.nome || atual}").` });
    const faltando = voltandoAdmin ? [] : cfg.campos.filter(f => f.coluna === atual && f.tipo !== 'anexo' && f.tipo !== 'ns' && exigidoAgora(f, cfg.campos, valores, c.idCampoConfig)
      && !String(valores[c.idCampoConfig(f)] ?? '').replace(/[\[\]"]/g, '').trim());
    if (faltando.length) return res.status(400).json({ erro: `Preencha antes de sair de "${col.get(atual)?.nome || atual}": ${faltando.map(f => f.rotulo).join(', ')}.` });
    const copiados = preencherCopias(cfg, c, [status], valores) || (peloLogin ? valores : null);
    const r = await query(`UPDATE bx_quadro_cards SET status = $2, valores = COALESCE($3::jsonb, valores), entrou_em = NOW(), atualizado_em = NOW() WHERE id = $1 RETURNING *`,
      [p.id, status, copiados ? JSON.stringify(copiados) : null]);
    await movimento(qid, r.rows[0], 'movido', { de: atual, para: status, usuario: req.usuario,
      descricao: `Movido de ${col.get(atual)?.nome || atual} para ${col.get(status)?.nome || status}` });
    if (ehLiberacao(col.get(status)?.nome)) await copiarParaTelas(`quadro_${qid}`, p.id, req.usuario);
    res.json({ card: r.rows[0] });
  } catch (err) { next(err); }
}

// ── Tratativa do SAC → Orçamentos / Garantia ────────────────────────────────
// Na coluna "Em Trânsito" da tela de Tratativa, depois de preencher os campos da fase, o colaborador clica em
// "Enviar para Orçamentos/Garantia": o card SAI da tratativa (some do quadro, histórico fica) e entra na tela certa:
//   • "Mover para" = Garantia, ou Situação p/ = "Garantia de Conserto"            → Garantia - Boxer Soldas
//   • "Mover para" = Orçamento, ou Situação p/ = Orçamento / Orçamento - Análise de
//     Garantia / Retorno em Garantia / SOS Boxer                                   → Orçamentos
//   • Análise de Troca / Troca (ou sem situação): não cria nada.
// O card novo leva a tratativa inteira (todos os campos preenchidos) para o Formulário inicial,
// igual vinha do Pipefy, e o Registro de NS (#nº do card da tratativa). Uma vez só por card.
export const ehEmTransito = (nome) => /em\s+transito/.test(normTxt(nome));
const ehTelaTratativa = (nome) => /tratativa/.test(normTxt(nome));
const textoValor = (v) => {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(x => (x && typeof x === 'object' ? (x.titulo ?? x.nome ?? x.title ?? '') : String(x ?? ''))).filter(Boolean).join(', ');
  if (typeof v === 'object') return String(v.titulo ?? v.nome ?? v.title ?? '');
  const t = String(v).trim();
  if (t.startsWith('[')) { try { const a = JSON.parse(t); if (Array.isArray(a)) return textoValor(a); } catch { /* texto */ } }
  return t;
};
export function destinoTratativa(situacao, moverPara) {
  const m = normTxt(moverPara), s = normTxt(situacao);
  if (/garantia/.test(m) && !/orcamento/.test(m)) return 'garantia';
  if (/orcamento/.test(m)) return 'orcamento';
  if (s === 'garantia de conserto') return 'garantia';
  if (/orcamento/.test(s) || s === 'retorno em garantia' || s === 'sos boxer') return 'orcamento';
  return null;
}
let estEnvios = null;
const garantirEnvios = () => (estEnvios ||= query(`
  CREATE TABLE IF NOT EXISTS bx_tratativa_envios (
    quadro_id  INTEGER NOT NULL,
    card_id    INTEGER NOT NULL,
    destino    VARCHAR(20) NOT NULL,
    destino_id INTEGER,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (quadro_id, card_id)
  );
  ALTER TABLE bx_tratativa_envios ENABLE ROW LEVEL SECURITY;
  ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS tratativa JSONB;
  ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS tratativa_em TIMESTAMPTZ;
  ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS tratativa_card_id TEXT;
  ALTER TABLE lojinha_boxer_pedidos ADD COLUMN IF NOT EXISTS tratativa JSONB;
  ALTER TABLE lojinha_boxer_pedidos ADD COLUMN IF NOT EXISTS tratativa_em TIMESTAMPTZ;
  ALTER TABLE lojinha_boxer_pedidos ADD COLUMN IF NOT EXISTS tratativa_card_id TEXT;`).catch(e => { estEnvios = null; throw e; }));

/** Cria o card no destino e tira o card da tratativa. Lança erro com mensagem para o usuário. */
export async function encaminharTratativa(qid, card, cfg, cq, usuario = null) {
  {
    const q = (await query(`SELECT id, nome FROM bx_quadros WHERE id = $1`, [qid])).rows[0];
    if (!q || !ehTelaTratativa(q.nome)) throw Object.assign(new Error('Só a tela de Tratativa envia cards para Orçamentos/Garantia.'), { status: 400 });
    const valores = card.valores || {};
    const valorDe = (re) => cfg.campos.filter(f => re.test(normTxt(f.rotulo))).map(f => textoValor(valores[cq.idCampoConfig(f)])).find(Boolean) || '';
    const situacao = valorDe(/^situacao/);
    const moverPara = valorDe(/^mover para/);
    const destino = destinoTratativa(situacao, moverPara);
    if (!destino) throw Object.assign(new Error(`A situação "${situacao || '—'}" não vai para Orçamentos nem para Garantia.`), { status: 400 });
    await garantirEnvios();
    const reserva = await query(`INSERT INTO bx_tratativa_envios (quadro_id, card_id, destino) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING card_id`, [qid, card.id, destino]);
    if (!reserva.rows[0]) throw Object.assign(new Error('Este card já foi enviado.'), { status: 409 });
    try {
    // Tratativa no mesmo formato da que vinha do Pipefy (TratativaSAC.jsx)
    const fase = cfg.colunas.find(x => x.chave === card.status)?.nome || card.status;
    const campos = cfg.campos.filter(f => f.tipo !== 'anexo')
      .map(f => ({ id: cq.idCampoConfig(f), nome: f.rotulo, tipo: f.tipo, valor: textoValor(valores[cq.idCampoConfig(f)]) }))
      .filter(x => x.valor);
    await garantirNS().catch(() => {});
    const ns = (await query(`SELECT ns FROM bx_quadro_cards WHERE id = $1`, [card.id]).catch(() => ({ rows: [] }))).rows[0]?.ns || null;
    const tratativa = { card_id: String(card.id), ns, titulo: card.titulo, url: null, pipe: q.nome, fase, origem: 'boxer',
      criado_em: card.criado_em, criado_por: card.criado_por_nome || null, campos };
    const cliente = (valorDe(/^cliente$/) || card.titulo || `Tratativa #${card.id}`).slice(0, 255);
    let destinoId = null, destinoNome = '';
    if (destino === 'orcamento') {
      const ins = await query(
        `INSERT INTO pedidos_orcamento (referencia, status, criado_por, pipefy_campos, tratativa, tratativa_em, tratativa_card_id)
         VALUES ($1, 'entrada', $2, '[]'::jsonb, $3::jsonb, NOW(), $4) RETURNING id`,
        [String(card.titulo || cliente).slice(0, 255), usuario?.id || null, JSON.stringify(tratativa), ns || String(card.id)]);
      destinoId = ins.rows[0].id; destinoNome = 'Orçamentos';
      await query(`INSERT INTO pedidos_orcamento_movimentos (pedido_id, tipo, para_status, descricao, detalhes, usuario_id, usuario_nome, origem)
                   VALUES ($1, 'criado_tratativa', 'entrada', $2, $3::jsonb, $4, $5, 'sistema')`,
        [destinoId, `Card criado pela tratativa do SAC #${card.id} (${q.nome}) — situação: ${situacao || moverPara}`,
         JSON.stringify({ quadro_id: qid, card_id: card.id }), usuario?.id || null, usuario?.nome || 'Sistema']).catch(() => {});
    } else {
      const col = (await query(`SELECT chave FROM cif_colunas WHERE ativo AND NOT arquivada ORDER BY ordem, chave LIMIT 1`).catch(() => ({ rows: [] }))).rows[0]?.chave || 'aguardando_envio';
      const ins = await query(
        `INSERT INTO lojinha_boxer_pedidos (documento, cliente_nome, data, numero_pedido, vendedora, tipo_envio, itens, status, origem,
            criado_por, criado_por_nome, cif_status, cif_entrou_em, tratativa, tratativa_em, tratativa_card_id)
         VALUES ('', $1, CURRENT_DATE, $2, $3, $4, '[]'::jsonb, 'garantia', 'tratativa_sac', $5, $6, $7, NOW(), $8::jsonb, NOW(), $9) RETURNING id`,
        [cliente, `GAR-BX-${card.id}`, (valorDe(/^responsavel/) || '—').slice(0, 150), (valorDe(/^frete por conta/) || valorDe(/^tipo de envio/) || '—').slice(0, 30),
         usuario?.id || null, usuario?.nome || 'Sistema', col, JSON.stringify(tratativa), ns || String(card.id)]);
      destinoId = ins.rows[0].id; destinoNome = 'Garantia';
      await query(`INSERT INTO loj_movimentos (pedido_id, referencia, cliente_nome, tipo, para_status, descricao, detalhes, usuario_id, usuario_nome, origem)
                   VALUES ($1, $2, $3, 'cif_entrada', $4, $5, $6::jsonb, $7, $8, 'sistema')`,
        [destinoId, `GAR-BX-${card.id}`, cliente, col, `Card criado pela tratativa do SAC #${card.id} (${q.nome}) — situação: ${situacao || moverPara}`,
         JSON.stringify({ quadro_id: qid, card_id: card.id }), usuario?.id || null, usuario?.nome || 'Sistema']).catch(() => {});
    }
    await query(`UPDATE bx_tratativa_envios SET destino_id = $3 WHERE quadro_id = $1 AND card_id = $2`, [qid, card.id, destinoId]);
    // Sai da tratativa: não aparece mais no quadro (o histórico continua guardado)
    await query(`UPDATE bx_quadro_cards SET status = '_encaminhado', entrou_em = NOW(), atualizado_em = NOW() WHERE id = $1`, [card.id]);
    await movimento(qid, card, 'encaminhado', { de: card.status, para: '_encaminhado', usuario,
      descricao: `Enviado para ${destinoNome} (#${destinoId}) — saiu da tratativa`, detalhes: { destino, destino_id: destinoId } });
    return { destino, id: destinoId, tela: destinoNome };
    } catch (e) {
      await query(`DELETE FROM bx_tratativa_envios WHERE quadro_id = $1 AND card_id = $2 AND destino_id IS NULL`, [qid, card.id]).catch(() => {});
      throw e;
    }
  }
}

// POST /quadros/:qid/cards/:id/encaminhar — "Enviar para Orçamentos/Garantia" (coluna Em Trânsito da Tratativa)
export async function encaminharCard(req, res, next) {
  try {
    const qid = req.quadro.id;
    const c = cfgDe(qid);
    const cfg = await c.ler();
    const p = await cardDoQuadro(qid, req.params.id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado.' });
    const col = cfg.colunas.find(x => x.chave === p.status);
    if (!ehEmTransito(col?.nome)) return res.status(400).json({ erro: 'O card precisa estar na coluna "Em Trânsito".' });
    const valores = p.valores || {};
    const faltando = cfg.campos.filter(f => f.coluna === p.status && f.tipo !== 'anexo' && f.tipo !== 'ns' && exigidoAgora(f, cfg.campos, valores, c.idCampoConfig)
      && !String(valores[c.idCampoConfig(f)] ?? '').replace(/[\[\]"]/g, '').trim());
    if (faltando.length) return res.status(400).json({ erro: `Preencha antes de enviar: ${faltando.map(f => f.rotulo).join(', ')}.` });
    const r = await encaminharTratativa(qid, p, cfg, c, req.usuario);
    res.json(r);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ erro: err.message });
    next(err);
  }
}

// POST /quadros/:qid/cards/:id/campos { campos: { bx_<id>: valor }, titulo? }
export async function editarCamposCard(req, res, next) {
  try {
    const qid = req.quadro.id;
    const p = await cardDoQuadro(qid, req.params.id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado.' });
    const cfg = await cfgDe(qid).ler();
    const rot = new Map(cfg.campos.map(f => [cfgDe(qid).idCampoConfig(f), f.rotulo]));
    const novo = { ...(p.valores || {}) };
    const alterados = [];
    const nsIds = new Set(cfg.campos.filter(f => f.tipo === 'ns').map(f => cfgDe(qid).idCampoConfig(f)));
    const travados = idsTravados(cfg.campos, cfgDe(qid).idCampoConfig);
    for (const [k, v] of Object.entries(limparValores(req.body?.campos, new Set(rot.keys())))) {
      if (nsIds.has(k)) continue; // Nº de NS automático: não se edita
      if (travados.has(k)) continue; // preenchido pelo login: não se edita
      if (v === '') delete novo[k]; else novo[k] = v;
      alterados.push(rot.get(k) || k);
    }
    const titulo = req.body?.titulo !== undefined ? (limpar(req.body.titulo, 200) || p.titulo) : p.titulo;
    if (titulo !== p.titulo) alterados.push('Título');
    const r = await query(`UPDATE bx_quadro_cards SET valores = $2::jsonb, titulo = $3, atualizado_em = NOW() WHERE id = $1 RETURNING *`,
      [p.id, JSON.stringify(novo), titulo]);
    if (alterados.length) await movimento(qid, r.rows[0], 'campos_editados', { usuario: req.usuario, descricao: `Campos preenchidos: ${alterados.join(', ')}`, detalhes: req.body?.campos || null });
    res.json({ card: r.rows[0] });
  } catch (err) { next(err); }
}

// DELETE /quadros/:qid/cards/:id (admin)
export async function excluirCard(req, res, next) {
  try {
    if (req.usuario?.perfil !== 'admin') return res.status(403).json({ erro: 'Só o administrador exclui cards.' });
    const qid = req.quadro.id;
    const p = await cardDoQuadro(qid, req.params.id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado.' });
    const blobs = (await query(`SELECT blob_url FROM bx_quadro_fotos WHERE pedido_id = $1 AND blob_url IS NOT NULL`, [p.id])).rows;
    await query(`DELETE FROM bx_quadro_fotos WHERE pedido_id = $1`, [p.id]);
    for (const b of blobs) await excluirArquivoBlob(b.blob_url).catch(() => {});
    await query(`DELETE FROM bx_quadro_cards WHERE id = $1`, [p.id]);
    await movimento(qid, p, 'excluido', { de: p.status, usuario: req.usuario, descricao: 'Card excluído' });
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// GET /quadros/:qid/movimentos?de&ate&pedido
export async function listarMovimentosQuadro(req, res, next) {
  try {
    const qid = req.quadro.id;
    const filtros = ['m.quadro_id = $1'], valores = [qid];
    if (req.query.de)     { valores.push(req.query.de);  filtros.push(`m.criado_em >= ($${valores.length}::date AT TIME ZONE 'America/Sao_Paulo')`); }
    if (req.query.ate)    { valores.push(req.query.ate); filtros.push(`m.criado_em <  (($${valores.length}::date + 1) AT TIME ZONE 'America/Sao_Paulo')`); }
    if (req.query.pedido) { valores.push(parseInt(req.query.pedido) || 0); filtros.push(`m.pedido_id = $${valores.length}`); }
    const r = await query(
      `SELECT m.id, m.pedido_id, m.tipo, m.de_status, m.para_status, m.descricao, m.detalhes, m.usuario_id, m.usuario_nome, m.origem, m.criado_em,
              COALESCE(c.titulo, m.referencia) AS cliente_nome, COALESCE(c.titulo, m.referencia) AS referencia, c.status AS status_atual
         FROM bx_quadro_movimentos m LEFT JOIN bx_quadro_cards c ON c.id = m.pedido_id
        WHERE ${filtros.join(' AND ')} ORDER BY m.criado_em DESC, m.id DESC LIMIT 5000`, valores);
    res.json({ movimentos: r.rows });
  } catch (err) { next(err); }
}

// ── Anexos (fotos, arquivos e vídeos) ──────────────────────
const MIMES_ANEXO = /^(image\/(?:jpeg|png|webp|gif)|application\/pdf|application\/msword|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.[\w.]+|text\/(?:plain|csv))$/;
const MAX_ARQUIVO = 2.5 * 1024 * 1024;
function dataUrlParaBuffer(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/s);
  if (!m || !MIMES_ANEXO.test(m[1])) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length ? { mime: m[1], buf } : null;
}
const nomeAnexo = (n) => String(n || '').replace(/[\r\n"\\/]/g, ' ').trim().slice(0, 200) || null;

// POST /quadros/:qid/cards/:id/fotos { campo_id, imagem, miniatura, nome } ou { campo_id, blob }
export async function enviarFotoQuadro(req, res, next) {
  try {
    const qid = req.quadro.id;
    const p = await cardDoQuadro(qid, req.params.id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado.' });
    const campo = String(req.body?.campo_id || '').trim().slice(0, 120);
    if (!campo) return res.status(400).json({ erro: 'Campo da foto não informado.' });
    if (req.body?.blob) {
      const b = lerEnvioBlob(req.body.blob);
      if (!b) return res.status(400).json({ erro: 'Envio do arquivo inválido.' });
      const r = await query(
        `INSERT INTO bx_quadro_fotos (quadro_id, pedido_id, campo_id, imagem, mime, usuario_id, usuario_nome, nome, blob_url, tamanho)
         VALUES ($1,$2,$3,'\\x'::bytea,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [qid, p.id, campo, b.mime, req.usuario?.id || null, req.usuario?.nome || null, b.nome, b.url, b.tamanho]);
      await registrarArquivoBlob({ ...b, quadro: 'qd', pedido_id: p.id, campo_id: campo, foto_id: r.rows[0].id, usuario: req.usuario });
      await movimento(qid, p, 'foto_adicionada', { usuario: req.usuario, descricao: b.mime.startsWith('video/') ? 'Vídeo adicionado' : 'Arquivo adicionado', detalhes: { foto_id: r.rows[0].id, campo } });
      return res.status(201).json({ id: r.rows[0].id });
    }
    const img = dataUrlParaBuffer(req.body?.imagem);
    const mini = dataUrlParaBuffer(req.body?.miniatura);
    if (!img) return res.status(400).json({ erro: 'Arquivo inválido. Envie foto, PDF, Word, Excel ou texto.' });
    const limite = img.mime.startsWith('image/') ? 1200 * 1024 : MAX_ARQUIVO;
    if (img.buf.length > limite) return res.status(413).json({ erro: img.mime.startsWith('image/') ? 'Foto muito grande.' : 'Arquivo muito grande (máximo 2,5 MB).' });
    const r = await query(
      `INSERT INTO bx_quadro_fotos (quadro_id, pedido_id, campo_id, imagem, miniatura, mime, usuario_id, usuario_nome, nome)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [qid, p.id, campo, img.buf, mini?.buf || null, img.mime, req.usuario?.id || null, req.usuario?.nome || null, nomeAnexo(req.body?.nome)]);
    await movimento(qid, p, 'foto_adicionada', { usuario: req.usuario, descricao: 'Foto adicionada', detalhes: { foto_id: r.rows[0].id, campo } });
    res.status(201).json({ id: r.rows[0].id });
  } catch (err) { next(err); }
}

// GET /quadros/:qid/fotos/:fotoId
export async function verFotoQuadro(req, res, next) {
  try {
    const f = (await query(`SELECT imagem, miniatura, mime, nome FROM bx_quadro_fotos WHERE id = $1 AND quadro_id = $2`,
      [parseInt(req.params.fotoId) || 0, req.quadro.id])).rows[0];
    if (!f) return res.status(404).json({ erro: 'Foto não encontrada.' });
    res.set('Content-Type', f.mime || 'image/jpeg');
    if (f.nome) res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.nome)}`);
    res.set('Cache-Control', 'private, max-age=86400');
    res.send(req.query.tam === 'mini' && f.miniatura ? f.miniatura : f.imagem);
  } catch (err) { next(err); }
}

// DELETE /quadros/:qid/fotos/:fotoId
export async function excluirFotoQuadro(req, res, next) {
  try {
    const qid = req.quadro.id;
    const f = (await query(`SELECT id, pedido_id, campo_id, usuario_id, blob_url FROM bx_quadro_fotos WHERE id = $1 AND quadro_id = $2`,
      [parseInt(req.params.fotoId) || 0, qid])).rows[0];
    if (!f) return res.status(404).json({ erro: 'Foto não encontrada.' });
    if (req.usuario?.perfil !== 'admin' && f.usuario_id !== req.usuario?.id) return res.status(403).json({ erro: 'Só o administrador ou quem enviou pode excluir.' });
    await query(`DELETE FROM bx_quadro_fotos WHERE id = $1`, [f.id]);
    if (f.blob_url) await excluirArquivoBlob(f.blob_url);
    const p = await cardDoQuadro(qid, f.pedido_id);
    await movimento(qid, p || { id: f.pedido_id }, 'foto_excluida', { usuario: req.usuario, descricao: 'Foto excluída', detalhes: { foto_id: f.id, campo: f.campo_id } });
    res.json({ ok: true });
  } catch (err) { next(err); }
}

