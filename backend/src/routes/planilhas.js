// ============================================================
// routes/planilhas.js — dados para planilhas do Excel (Power Query)
// ============================================================
// A planilha puxa os dados por um link com chave (sem login Microsoft):
//   GET /api/planilhas/insumos?chave=...&desde=2026-10-01
// Devolve as movimentações de Insumos e EPIs (tudo que não é Partes e
// Peças nem Máquinas) com as mesmas colunas da Tabela4 da planilha
// "Insumos e EPIs":
//   ENTRADA → tela Entradas (entradas_estoque)
//   SAÍDA   → tela do Operador (requisições entregues)
// Chave: variável de ambiente PLANILHA_CHAVE.
// ============================================================
import express from 'express';
import { query } from '../config/db.js';
import { sincronizarTemposPipefy } from '../integrations/pipefyTempos.js';
import { linhasSeparacaoTodas, linhasConferenciaTodas } from '../integrations/temposPedidos.js';
import { sincronizarFaturamento, linhasFaturamento } from '../integrations/faturamentoZen.js';

const router = express.Router();

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const CATEGORIAS_FORA = ['Partes e Peças', 'Máquinas'];

function chaveOk(req) {
  const chave = process.env.PLANILHA_CHAVE;
  return Boolean(chave) && (req.query.chave === chave || req.headers['x-chave'] === chave);
}

// GET /api/planilhas/insumos?chave=...&desde=AAAA-MM-DD&ate=AAAA-MM-DD
router.get('/insumos', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde || '') ? req.query.desde : '2026-10-01';
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(req.query.ate || '') ? req.query.ate : '2999-12-31';
  try {
    const r = await query(
      `WITH ent_ult AS (
         SELECT DISTINCT ON (material_id) material_id, valor_unitario
           FROM entradas_estoque WHERE valor_unitario IS NOT NULL
          ORDER BY material_id, created_at DESC
       ),
       mov AS (
         SELECT e.created_at AS quando, m.codigo, m.descricao, e.quantidade,
                'Almoxarifado' AS setor, u.nome AS solicitante, 'ENTRADA' AS tipo,
                COALESCE(e.valor_unitario, eu.valor_unitario) AS preco, e.id AS ordem
           FROM entradas_estoque e
           JOIN materiais m ON m.id = e.material_id
           LEFT JOIN categorias c ON c.id = m.categoria_id
           LEFT JOIN usuarios u ON u.id = e.usuario_id
           LEFT JOIN ent_ult eu ON eu.material_id = e.material_id
          WHERE COALESCE(c.nome, '') <> ALL($3::text[])
         UNION ALL
         SELECT h.quando, COALESCE(m.codigo, i.codigo_snapshot), COALESCE(m.descricao, i.descricao_snapshot), i.quantidade,
                d.nome, u.nome, 'SAÍDA', eu.valor_unitario, i.id
           FROM requisicoes r
           JOIN LATERAL (SELECT MAX(created_at) AS quando FROM historico_status
                          WHERE requisicao_id = r.id AND status_novo = 'entregue') h ON h.quando IS NOT NULL
           JOIN itens_requisicao i ON i.requisicao_id = r.id
           LEFT JOIN materiais m ON m.id = i.material_id
           LEFT JOIN categorias c ON c.id = m.categoria_id
           LEFT JOIN departamentos d ON d.id = r.departamento_id
           LEFT JOIN usuarios u ON u.id = r.usuario_id
           LEFT JOIN ent_ult eu ON eu.material_id = i.material_id
          WHERE r.status = 'entregue' AND COALESCE(c.nome, '') <> ALL($3::text[])
       )
       SELECT to_char(quando AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS dia, codigo, descricao, quantidade,
              setor, solicitante, tipo, preco
         FROM mov
        WHERE (quando AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1::date AND $2::date
        ORDER BY quando, tipo, ordem`,
      [desde, ate, CATEGORIAS_FORA]);

    const linhas = r.rows.map(x => {
      const dia = String(x.dia);
      const [ano, mes] = dia.split('-').map(Number);
      const cod = /^\d+$/.test(String(x.codigo || '')) ? Number(x.codigo) : x.codigo;
      const preco = x.preco == null ? null : Number(x.preco);
      const qtd = Number(x.quantidade) || 0;
      return {
        'Data': dia,
        'Cód.': cod,
        'Produto': x.descricao,
        'Qtd.': qtd,
        'Setor': x.setor || '',
        'Solicitante': x.solicitante || '',
        'Entrada/Saída': x.tipo,
        'Mês': MESES[mes - 1],
        'Ano': ano,
        'Preço Atual': preco,
        'Valor Total': preco == null ? null : Math.round(preco * qtd * 100) / 100,
        'Qtd. Saída': null,
      };
    });
    res.set('Cache-Control', 'no-store');
    res.json(linhas);
  } catch (e) {
    console.error('[Planilhas] insumos:', e.message);
    res.status(500).json({ erro: 'Erro ao gerar os dados da planilha.' });
  }
});

// GET /api/planilhas/pecas?chave=...&desde=AAAA-MM-DD&ate=AAAA-MM-DD
// Planilha "Partes e Peças" (Tabela3 / aba Movimentações): só as saídas da
// tela do Operador (requisições entregues) de itens da categoria Partes e Peças.
router.get('/pecas', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde || '') ? req.query.desde : '2026-10-01';
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(req.query.ate || '') ? req.query.ate : '2999-12-31';
  try {
    const r = await query(
      `SELECT to_char(h.quando AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS dia,
              u.nome AS funcionario, d.nome AS departamento,
              COALESCE(m.codigo, i.codigo_snapshot) AS codigo,
              COALESCE(m.descricao, i.descricao_snapshot) AS descricao, i.quantidade
         FROM requisicoes r
         JOIN LATERAL (SELECT MAX(created_at) AS quando FROM historico_status
                        WHERE requisicao_id = r.id AND status_novo = 'entregue') h ON h.quando IS NOT NULL
         JOIN itens_requisicao i ON i.requisicao_id = r.id
         JOIN materiais m ON m.id = i.material_id
         JOIN categorias c ON c.id = m.categoria_id
         LEFT JOIN departamentos d ON d.id = r.departamento_id
         LEFT JOIN usuarios u ON u.id = r.usuario_id
        WHERE r.status = 'entregue' AND c.nome = 'Partes e Peças'
          AND (h.quando AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $1::date AND $2::date
        ORDER BY h.quando, i.id`, [desde, ate]);
    res.set('Cache-Control', 'no-store');
    res.json(r.rows.map(x => ({
      'Data': String(x.dia),
      'Funcionário': (x.funcionario || '').trim(),
      'Departamento': x.departamento || '',
      'IDCódigo': /^\d+$/.test(String(x.codigo || '')) ? Number(x.codigo) : x.codigo,
      'NomeProduto': x.descricao,
      'Quantidade': Number(x.quantidade) || 0,
      'Grupo': 'Partes e Peças',
    })));
  } catch (e) {
    console.error('[Planilhas] pecas:', e.message);
    res.status(500).json({ erro: 'Erro ao gerar os dados da planilha.' });
  }
});

// ── Separação e Conferência ─────────────────────────────────
// Mesmas colunas dos relatórios "Almoxarifado - ... - Power Bi". Até 30/11/2026 tudo
// vem do Pipefy (uma linha por card). A partir de 01/12/2026: Expedição e Almoxarifado
// pelo WMS, Lojinha e Orçamento pelas telas, o resto pelo Pipefy (integrations/temposPedidos.js).
const periodo = (req) => ({
  desde: /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde || '') ? req.query.desde : '2026-10-01',
  ate: /^\d{4}-\d{2}-\d{2}$/.test(req.query.ate || '') ? req.query.ate : '2999-12-31',
});
const numeroOuTexto = (v) => { const t = String(v ?? '').trim(); return /^\d+$/.test(t) ? Number(t) : (t || null); };
async function atualizarDoPipefy() {
  try { return await sincronizarTemposPipefy(); }
  catch (e) { console.error('[Planilhas] sync Pipefy:', e.message); return { erro: e.message }; }
}

// GET /api/planilhas/separacao?chave=...&desde=AAAA-MM-DD
router.get('/separacao', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  const { desde, ate } = periodo(req);
  try {
    await atualizarDoPipefy();
    const linhas = await linhasSeparacaoTodas(desde, ate);
    res.set('Cache-Control', 'no-store');
    res.json(linhas.map(x => ({
      'Número da Ordem de Separação': numeroOuTexto(x.ordem),
      'Início da Separação': x.inicio,
      'Término da Separação': x.fim,
      'Separador': x.separador,
      'Foi separado correto?': x.separado_correto,
      'Quais erros na separação?': x.erros_separacao,
      'Origem do Card': x.origem,
    })));
  } catch (e) {
    console.error('[Planilhas] separacao:', e.message);
    res.status(500).json({ erro: 'Erro ao gerar os dados da planilha.' });
  }
});

// GET /api/planilhas/conferencia?chave=...&desde=AAAA-MM-DD
router.get('/conferencia', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  const { desde, ate } = periodo(req);
  try {
    await atualizarDoPipefy();
    const linhas = await linhasConferenciaTodas(desde, ate);
    res.set('Cache-Control', 'no-store');
    res.json(linhas.map(x => ({
      'Número da Ordem de Separação': numeroOuTexto(x.ordem),
      'Início da Conferência': x.inicio,
      'Término da Conferência': x.fim,
      'Conferente': x.conferente,
      'Origem do Card': x.origem,
    })));
  } catch (e) {
    console.error('[Planilhas] conferencia:', e.message);
    res.status(500).json({ erro: 'Erro ao gerar os dados da planilha.' });
  }
});

// Força a cópia do Pipefy (para a primeira carga). GET /api/planilhas/pipefy-sync?chave=...
router.get('/pipefy-sync', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  try { res.json(await sincronizarTemposPipefy({ intervaloMs: 0, limiteMs: 40000 })); }
  catch (e) { res.status(502).json({ erro: e.message }); }
});

// ── Faturamento (notas de Entrada/Saída do Zen) ───────────────
// GET /api/planilhas/faturamento?chave=...&desde=AAAA-MM-DD
// Mesmas colunas da aba "Entrada Saída" da planilha Faturamento.xlsx.
router.get('/faturamento', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  const { desde, ate } = periodo(req);
  try {
    try { await sincronizarFaturamento(); } catch (e) { console.error('[Planilhas] sync faturamento:', e.message); }
    const linhas = await linhasFaturamento(desde, ate);
    res.set('Cache-Control', 'no-store');
    res.json(linhas.map(x => ({
      'Data': x.data,
      'Número da nota': numeroOuTexto(x.numero),
      'Perfil fiscal': x.perfil,
      'Entrada/Saída': x.tipo,
    })));
  } catch (e) {
    console.error('[Planilhas] faturamento:', e.message);
    res.status(500).json({ erro: 'Erro ao gerar os dados da planilha.' });
  }
});

// Força a cópia do Zen (primeira carga). GET /api/planilhas/faturamento-sync?chave=...
router.get('/faturamento-sync', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  try { res.json(await sincronizarFaturamento({ intervaloMs: 0, limiteMs: 45000 })); }
  catch (e) { res.status(502).json({ erro: e.message }); }
});

// ── Recebimento Peças e Acessórios (02/12/2026) ─────────────
// GET /api/planilhas/recebimento-pecas?chave=...&desde=AAAA-MM-DD
// Dois sistemas: tela Recebimento / Importação do Operações (rec_imp_*) + tela de Recebimento /
// Importação do WMS (ver recebimentoDoWms). Operações: uma linha por peça das NFs de importação
// (mesmas colunas da tabela "Controle" da planilha) + as peças extras lançadas na tela.
//   Data chegada ...... 1ª foto/conferência da nota (sem nada ainda: data da NF)
//   Início / final .... 1ª foto ou conferência da peça / quando foi marcada Conferido ou Divergente
//   Check ............. OK (Conferido) · Divergente
//   Status ............ Liberado (marcada) · Em conferência (só foto) · Aguardando conferência
//   Data prevista ..... = data final
// NF sem número (em digitação) e cancelada não entram. "Grupo de Produtos" vai vazio: a planilha
// completa pelo histórico.
// WMS (tela de Recebimento / Importação do coletor): GET /planilhas/recebimento-pecas do boxer-wms-api,
// com BOXER_WMS_API_URL + FROTAS_API_SECRET. Falhou: segue só com o Operações (e avisa no log).
async function recebimentoDoWms(desde) {
  const base = process.env.BOXER_WMS_API_URL, segredo = process.env.FROTAS_API_SECRET;
  if (!base || !segredo) return [];
  try {
    const r = await fetch(`${base.replace(/\/$/, '')}/planilhas/recebimento-pecas?desde=${desde}`,
      { headers: { Authorization: `Bearer ${segredo}` }, signal: AbortSignal.timeout(25000) });
    const linhas = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(linhas)) { console.error('[Planilhas] recebimento WMS respondeu', r.status); return []; }
    return linhas;
  } catch (e) { console.error('[Planilhas] recebimento WMS:', e.message); return []; }
}

router.get('/recebimento-pecas', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde || '') ? req.query.desde : '2026-09-01';
  const dia = (c) => `to_char(${c} AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')`;
  try {
    const r = await query(
      `WITH notas AS (
         SELECT n.nf_erp_id, n.numero, n.data_nota, n.itens,
                LEAST((SELECT MIN(f.created_at) FROM rec_imp_fotos f WHERE f.nf_erp_id = n.nf_erp_id),
                      (SELECT MIN(i.atualizado_em) FROM rec_imp_itens i WHERE i.nf_erp_id = n.nf_erp_id AND i.situacao IS NOT NULL),
                      (SELECT MIN(e.created_at) FROM rec_imp_extras e WHERE e.nf_erp_id = n.nf_erp_id)) AS primeira
           FROM rec_imp_notas n
          WHERE COALESCE(n.numero, '') <> '' AND COALESCE(n.status_fiscal, '') <> 'CANCELED'
            AND jsonb_array_length(n.itens) > 0 AND n.data_nota >= $1::date
       ), pecas AS (
         SELECT n.*, x.item_erp_id, x.sku, x.descricao, x.quantidade,
                s.situacao, s.observacao, s.atualizado_em AS marcado_em,
                (SELECT MIN(f.created_at) FROM rec_imp_fotos f WHERE f.item_erp_id = x.item_erp_id) AS foto_em
           FROM notas n
           CROSS JOIN LATERAL jsonb_to_recordset(n.itens) AS x(item_erp_id bigint, sku text, descricao text, quantidade numeric)
           LEFT JOIN rec_imp_itens s ON s.item_erp_id = x.item_erp_id
       )
       SELECT numero, COALESCE(${dia('primeira')}, to_char(data_nota, 'YYYY-MM-DD')) AS chegada,
              ${dia(`LEAST(foto_em, CASE WHEN situacao IS NOT NULL THEN marcado_em END)`)} AS inicio,
              sku, descricao, quantidade, situacao, observacao,
              CASE WHEN situacao IS NOT NULL THEN ${dia('marcado_em')} END AS fim,
              (foto_em IS NOT NULL) AS tem_foto, false AS extra, item_erp_id AS ordem
         FROM pecas
       UNION ALL
       SELECT n.numero, COALESCE(${dia('n.primeira')}, to_char(n.data_nota, 'YYYY-MM-DD')),
              ${dia('e.created_at')}, e.sku, e.descricao, e.quantidade, 'divergente',
              TRIM(BOTH ' ' FROM 'Peça a mais (não está na NF). ' || COALESCE(e.observacao, '')),
              ${dia('e.created_at')}, true, true, 9000000000 + e.id
         FROM rec_imp_extras e JOIN notas n ON n.nf_erp_id = e.nf_erp_id
        ORDER BY 2, 1, 12`, [desde]);
    const num = (v) => { const t = String(v ?? '').trim(); return /^\d+$/.test(t) ? Number(t) : (t || null); };
    const wms = await recebimentoDoWms(desde);
    const operacoes = r.rows.map((x) => ({
      'Data chegada almoxarifado': x.chegada,
      'Núm.  NF': num(x.numero),
      ' Data inicio da conferência': x.inicio || null,
      'Código': num(x.sku),
      'Descrição': x.descricao || null,
      'Quantidade': Number(x.quantidade) || 0,
      'Check': x.situacao === 'conferido' ? 'OK' : x.situacao === 'divergente' ? 'Divergente' : null,
      'Grupo de Produtos': null,
      'Observação': (x.observacao || '').trim() || null,
      'Data final da conferêcia': x.fim || null,
      'Status': x.situacao ? 'Liberado' : x.tem_foto ? 'Em conferência' : 'Aguardando conferência',
      'Data prevista para liberação': x.fim || null,
      Sistema: 'Operações',
    }));
    // Os dois sistemas: a mesma peça (NF + código) que está na tela do Operações (foto/conferência
    // contra o catálogo) vale pelo Operações; o que só está no WMS (ex.: NF ou peça que não passou
    // pela tela do Operações, itens ALM, conferência por caixas do Almoxarifado vertical) entra pelo WMS.
    const chave = (nf, cod) => `${String(nf ?? '').trim()}|${String(cod ?? '').trim().toUpperCase()}`;
    // Peça ainda sem nada no Operações (Aguardando conferência) que o WMS já recebeu: vale o WMS.
    const comAtividade = new Set(operacoes.filter((x) => x.Status !== 'Aguardando conferência').map((x) => chave(x['Núm.  NF'], x['Código'])));
    const noWms = new Set(wms.filter((x) => x.nf != null).map((x) => chave(x.nf, x.codigo)));
    const operacoesFinal = operacoes.filter((x) => comAtividade.has(chave(x['Núm.  NF'], x['Código'])) || !noWms.has(chave(x['Núm.  NF'], x['Código'])));
    const noOperacoes = new Set(operacoesFinal.map((x) => chave(x['Núm.  NF'], x['Código'])));
    const doWms = wms.filter((x) => x.nf != null && !noOperacoes.has(chave(x.nf, x.codigo))).map((x) => ({
      'Data chegada almoxarifado': x.chegada,
      'Núm.  NF': x.nf,
      ' Data inicio da conferência': x.inicio || null,
      'Código': x.codigo,
      'Descrição': x.descricao || null,
      'Quantidade': Number(x.quantidade) || 0,
      'Check': x.check || null,
      'Grupo de Produtos': null,
      'Observação': x.observacao || null,
      'Data final da conferêcia': x.fim || null,
      'Status': x.status || null,
      'Data prevista para liberação': x.fim || null,
      Sistema: 'WMS',
    }));
    // Só notas já conferidas (02/12/2026, pedido do Dhiefferton): a NF entra quando TODAS as peças
    // dela estão Liberado; nota ainda em conferência ou aguardando não vai pra planilha.
    const juntas = [...operacoesFinal, ...doWms];
    const nfAberta = new Set(juntas.filter((x) => x.Status !== 'Liberado').map((x) => String(x['Núm.  NF'] ?? '')));
    const tudo = juntas.filter((x) => !nfAberta.has(String(x['Núm.  NF'] ?? ''))).sort((a, b) =>
      String(a['Data chegada almoxarifado'] || '').localeCompare(String(b['Data chegada almoxarifado'] || ''))
      || String(a['Núm.  NF'] ?? '').localeCompare(String(b['Núm.  NF'] ?? '')));
    res.set('Cache-Control', 'no-store');
    res.json(tudo);
  } catch (e) {
    console.error('[Planilhas] recebimento-pecas:', e.message);
    res.status(500).json({ erro: 'Erro ao gerar os dados da planilha.' });
  }
});

// GET /api/planilhas/insumos/excluidos?chave=... — códigos das categorias
// que não entram na planilha (Partes e Peças, Máquinas). A planilha usa
// para tirar esses códigos também do histórico digitado à mão.
router.get('/insumos/excluidos', async (req, res) => {
  if (!chaveOk(req)) return res.status(401).json({ erro: 'Chave inválida.' });
  try {
    const r = await query(
      `SELECT m.codigo FROM materiais m JOIN categorias c ON c.id = m.categoria_id
        WHERE c.nome = ANY($1::text[]) ORDER BY m.codigo`, [CATEGORIAS_FORA]);
    res.set('Cache-Control', 'no-store');
    res.json(r.rows.map(x => String(x.codigo).trim()));
  } catch (e) {
    console.error('[Planilhas] excluidos:', e.message);
    res.status(500).json({ erro: 'Erro ao gerar a lista.' });
  }
});

export default router;
