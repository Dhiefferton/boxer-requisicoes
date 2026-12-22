// ============================================================
// controllers/pedidosOrcamentoController.js — Pedidos de Orçamento
// ============================================================
// V1: só a estrutura (3 colunas, criar/mover/editar/cancelar).
// Ainda sem puxar do Pipefy nem gerar pedido no ZenERP — isso vem
// em passos seguintes.

import { z } from 'zod';
import { copiarParaTelas } from './quadrosController.js';
import { query } from '../config/db.js';
import {
  pipefyQuery, listarCardsDaFase, extrairDadosOrcamento, listarCardsNovosOrcamento,
  buscarSituacaoCards, ORCAMENTO_PHASE_APROVADO_RECUSADO, estruturaPipeOrcamento, CAMPO_DOC_CLIENTE,
  atualizarCamposCardPipefy, renovarClienteDosCampos, TIPOS_EDITAVEIS_PIPEFY, PIPEFY_ATIVO, listarCardsEntradaPipefy,
} from '../integrations/pipefyService.js';
import {
  criarPedidoVendaZen, consultarOrdemSeparacao, finalizarRomaneioZen, ordemAtualDaVenda,
  retirarPecasRecusadasZen, alterarPrazoPedidoZen, aplicarDescontoPedidoZen, converterSemCustoZen, finalizarSeparacaoPeloPedidoZen, separarCodigos, excluirPedidoVendaZen, atualizarItensPedidoZen, buscarClienteZen, documentosZen,
} from '../integrations/zenPedidoVenda.js';
import { emHomologacao } from '../config/tenant.js';
import { lerConfigOrcamento, idCampoConfig } from './configOrcamentoController.js';
import { avisarProntoRetirada } from './avisoRetirada.js';
import { liberarFaturamentoOrcamento, avisarFaturamentoOrcamento, ehLiberacaoFaturamentoOrc } from './faturamentoOrcamento.js';
import { exigidoAgora, bloqueioRegra, destinosPara } from './configQuadro.js';
import { preencherPeloLogin, idsTravados } from './campoLogin.js';
import { temBotao } from '../middlewares/telas.js';
import { registrarArquivoBlob, excluirArquivoBlob, lerEnvioBlob } from './blobController.js';
import { guardarTratativa } from './tratativaController.js';
import { garantirRegistroNS, preencherRegistroNS } from '../integrations/registroNS.js';

const BASE_SELECT = `
  SELECT
    p.id, p.referencia, p.pipefy_card_id, p.pipefy_campos, p.pipefy_url,
    p.pipefy_sincronizado_em, p.status, p.observacoes,
    p.cliente_nome, p.cliente_cnpj, p.tecnico, p.frete_por_conta,
    p.entregue_por, p.ns_entrada, p.itens,
    p.zen_pedido_id, p.zen_ordem_separacao_id, p.zen_erro, p.zen_enviado_em, p.aprovacao,
    p.zen_romaneio_id, p.zen_nota_id, p.zen_cancelado_id, p.zen_cancelado_em, p.zen_venda_numero, p.zen_nf_numero, p.zen_nf_status,
    p.pecas_recusadas, p.recusadas_retiradas_em, p.itens_recusados, p.itens_alterados_em,
    p.campos_editados, p.pipefy_fase, p.tratativa_card_id, to_jsonb(p) ->> 'prazo_pagamento_zen' AS prazo_pagamento_zen, to_jsonb(p) ->> 'sem_custo_zen_em' AS sem_custo_zen_em,
    (to_jsonb(p) ->> 'desconto_total')::numeric AS desconto_total, to_jsonb(p) ->> 'desconto_em' AS desconto_em, to_jsonb(p) ->> 'desconto_por' AS desconto_por,
    COALESCE((to_jsonb(p) ->> 'separacao_pendente_zen')::boolean, false) AS separacao_pendente_zen,
    (p.tratativa IS NOT NULL) AS tem_tratativa,
    p.created_at, p.atualizado_em,
    u.nome AS criado_por_nome,
    (SELECT COALESCE(json_agg(json_build_object('id', f.id, 'campo', f.campo_id, 'mime', f.mime, 'nome', f.nome, 'blob_url', f.blob_url, 'tamanho', f.tamanho) ORDER BY f.id), '[]'::json)
       FROM orc_fotos f WHERE f.pedido_id = p.id) AS fotos_locais
  FROM pedidos_orcamento p
  LEFT JOIN usuarios u ON u.id = p.criado_por
`;

/** Card do Orçamento completo (como a tela recebe), para a cópia fixa em outra tela. */
export async function pedidoOrcamentoCompleto(id) {
  await garantirColunas();
  return (await query(`${BASE_SELECT} WHERE p.id = $1`, [id])).rows[0] || null;
}

// Colunas do Aprovado Parcial (migration 020) — cria se ainda não existirem
let colunasOk = null;
let nomeManualOk = null;
function garantirNomeManual() {
  if (!nomeManualOk) nomeManualOk = query(`ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS nome_manual BOOLEAN DEFAULT false`).catch(e => { nomeManualOk = null; throw e; });
  return nomeManualOk;
}

function garantirColunas() {
  if (!colunasOk) {
    colunasOk = (async () => {
      await garantirNomeManual();
      await garantirRegistroNS(); // Registro de NS (nº da tratativa do SAC)
      const r = await query(
        `SELECT COUNT(*)::int AS n FROM information_schema.columns
          WHERE table_name = 'pedidos_orcamento'
            AND column_name IN ('pecas_recusadas', 'recusadas_retiradas_em', 'itens_recusados', 'cancelado_status', 'itens_alterados_em', 'nao_liberado_ignorado_em', 'campos_editados', 'pipefy_fase', 'zen_cancelado_id', 'zen_cancelado_em', 'zen_venda_numero', 'zen_nf_numero', 'zen_nf_status', 'zen_docs_em')`
      );
      if (r.rows[0].n < 14) {
        await query(
          `ALTER TABLE pedidos_orcamento
              ADD COLUMN IF NOT EXISTS pecas_recusadas        TEXT,
              ADD COLUMN IF NOT EXISTS recusadas_retiradas_em TIMESTAMPTZ,
              ADD COLUMN IF NOT EXISTS itens_recusados        JSONB,
              ADD COLUMN IF NOT EXISTS cancelado_status       TEXT,
              ADD COLUMN IF NOT EXISTS itens_alterados_em     TIMESTAMPTZ,
              ADD COLUMN IF NOT EXISTS nao_liberado_ignorado_em TIMESTAMPTZ,
              ADD COLUMN IF NOT EXISTS campos_editados        JSONB,
              ADD COLUMN IF NOT EXISTS pipefy_fase            TEXT,
              ADD COLUMN IF NOT EXISTS zen_cancelado_id       BIGINT,
              ADD COLUMN IF NOT EXISTS zen_cancelado_em       TIMESTAMPTZ,
              ADD COLUMN IF NOT EXISTS zen_venda_numero       VARCHAR(40),
              ADD COLUMN IF NOT EXISTS zen_nf_numero          VARCHAR(40),
              ADD COLUMN IF NOT EXISTS zen_nf_status          VARCHAR(40),
              ADD COLUMN IF NOT EXISTS zen_docs_em            TIMESTAMPTZ`
        );
        console.log('✅ pedidos_orcamento: colunas do Aprovado Parcial criadas');
      }
      // Peças acrescentadas pelo botão "Adicionar peças no Zen" (27/11/2026)
      const ad = await query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'pedidos_orcamento' AND column_name = 'itens_adicionados'`);
      if (ad.rowCount === 0) await query(`ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS itens_adicionados JSONB`);
      // Prazo (forma de pagamento faturada) escolhido no card - botão "Alterar forma de pagamento"
      const pz = await query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'pedidos_orcamento' AND column_name = 'prazo_pagamento_zen'`);
      if (pz.rowCount === 0) await query(`ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS prazo_pagamento_zen VARCHAR(20)`);
      // Desconto total no pedido do Zen (08/12/2026) - botão "Desconto no Zen" em Aguardando aprovação
      const dc = await query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'pedidos_orcamento' AND column_name = 'desconto_total'`);
      if (dc.rowCount === 0) {
        await query(`ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS desconto_total NUMERIC(12,2),
                                                ADD COLUMN IF NOT EXISTS desconto_em TIMESTAMPTZ,
                                                ADD COLUMN IF NOT EXISTS desconto_por TEXT`);
      }
      // Ordem nova (desconto / forma de pagamento) que ficou sem separação refeita no Zen (08/12/2026)
      const sp = await query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'pedidos_orcamento' AND column_name = 'separacao_pendente_zen'`);
      if (sp.rowCount === 0) {
        await query(`ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS separacao_pendente_zen BOOLEAN`);
        // Cards que já tiveram a ordem refeita sem separação (ex.: pedido #60086 em 08/12/2026)
        await query(`UPDATE pedidos_orcamento p SET separacao_pendente_zen = true
                      WHERE p.zen_nota_id IS NULL AND p.status != 'cancelado'
                        AND EXISTS (SELECT 1 FROM pedidos_orcamento_movimentos m
                                     WHERE m.pedido_id = p.id AND m.tipo IN ('desconto_zen', 'forma_pagamento_alterada')
                                       AND m.detalhes ->> 'ordem_anterior' IS NOT NULL
                                       AND COALESCE(m.detalhes ->> 'separacao', 'null') = 'null'
                                       AND (m.detalhes ->> 'ordem_nova') = p.zen_ordem_separacao_id::text)`)
          .catch(e => console.error('⚠️ separacao_pendente_zen (cards antigos):', e.message));
      }
      await garantirTabelaMovimentos();
      // NS de entrada: cards trazidos do Pipefy antes da correção. Desfaz o número do
      // próprio card (usado por engano) e pega o primeiro campo de NS preenchido.
      await query(`UPDATE pedidos_orcamento SET ns_entrada = NULL WHERE pipefy_card_id IS NOT NULL AND ns_entrada::text = pipefy_card_id::text`)
        .catch(e => console.error('⚠️ NS de entrada (desfazer):', e.message));
      await query(`
        UPDATE pedidos_orcamento p SET ns_entrada = x.v
          FROM (SELECT id, (SELECT e->>'valor' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(pipefy_campos) = 'array' THEN pipefy_campos ELSE '[]'::jsonb END) e
                             WHERE (e->>'id' IN ('ns_entrada_1', 'ns_entrada', 'ns_de_entrada') OR lower(trim(e->>'nome')) IN ('ns entrada', 'ns de entrada'))
                               AND COALESCE(e->>'valor', '') <> ''
                             ORDER BY COALESCE(array_position(ARRAY['ns_entrada_1', 'ns_entrada', 'ns_de_entrada'], e->>'id'), 9) LIMIT 1) AS v
                  FROM pedidos_orcamento WHERE COALESCE(ns_entrada::text, '') = '' AND pipefy_card_id IS NOT NULL) x
         WHERE x.id = p.id AND x.v IS NOT NULL`).catch(e => console.error('⚠️ NS de entrada (cards antigos):', e.message));
      // Fotos anexadas no B-Requisições (ficam só aqui, não vão para o Pipefy)
      await query(`
        CREATE TABLE IF NOT EXISTS orc_fotos (
          id           SERIAL PRIMARY KEY,
          pedido_id    INTEGER NOT NULL,
          campo_id     VARCHAR(120) NOT NULL,
          imagem       BYTEA NOT NULL,
          miniatura    BYTEA,
          mime         VARCHAR(40) NOT NULL DEFAULT 'image/jpeg',
          usuario_id   INTEGER,
          usuario_nome VARCHAR(120),
          created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_orc_fotos_pedido ON orc_fotos (pedido_id);
        ALTER TABLE orc_fotos ADD COLUMN IF NOT EXISTS nome VARCHAR(200);
        ALTER TABLE orc_fotos ALTER COLUMN mime TYPE VARCHAR(120);
        ALTER TABLE orc_fotos ADD COLUMN IF NOT EXISTS blob_url TEXT;
        ALTER TABLE orc_fotos ADD COLUMN IF NOT EXISTS tamanho BIGINT;`);
      // "Concluído - Não Liberado" é a fase depois da manutenção (conserto
      // pronto, aguardando liberação) — não é recusa. Cards que tiveram a
      // aprovação trocada por "Não liberado" voltam para a aprovação do Pipefy.
      await query(
        `UPDATE pedidos_orcamento p
            SET aprovacao = (SELECT m.detalhes->>'aprovacao' FROM pedidos_orcamento_movimentos m
                              WHERE m.pedido_id = p.id AND COALESCE(m.detalhes->>'aprovacao', '') NOT IN ('', 'Não liberado')
                              ORDER BY m.criado_em DESC LIMIT 1)
          WHERE p.aprovacao = 'Não liberado'`);
    })().catch(err => { colunasOk = null; throw err; });
  }
  return colunasOk;
}

// ── Movimentação (relatório) ─────────────────────────────────
// Toda ação na tela de Orçamentos vira uma linha aqui: mudança de coluna,
// pedido/ordem/nota no Zen, erros do Zen, sincronização com o Pipefy, peças
// alteradas, peças recusadas, cancelamento... Nunca derruba a ação principal.
async function garantirTabelaMovimentos() {
  const existe = await query(`SELECT to_regclass('public.pedidos_orcamento_movimentos') AS t`);
  if (existe.rows[0].t) return;
  await query(`
    CREATE TABLE IF NOT EXISTS pedidos_orcamento_movimentos (
      id           SERIAL PRIMARY KEY,
      pedido_id    INTEGER REFERENCES pedidos_orcamento(id) ON DELETE SET NULL,
      tipo         TEXT NOT NULL,
      de_status    TEXT,
      para_status  TEXT,
      descricao    TEXT,
      detalhes     JSONB,
      usuario_id   INTEGER,
      usuario_nome TEXT,
      origem       TEXT NOT NULL DEFAULT 'usuario',
      criado_em    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await query(`CREATE INDEX IF NOT EXISTS idx_po_mov_criado ON pedidos_orcamento_movimentos (criado_em DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_po_mov_pedido ON pedidos_orcamento_movimentos (pedido_id, criado_em)`);
  await query(`ALTER TABLE pedidos_orcamento_movimentos ENABLE ROW LEVEL SECURITY`).catch(() => {});

  // Histórico do que já aconteceu antes do relatório existir (montado com as datas gravadas)
  await query(`
    INSERT INTO pedidos_orcamento_movimentos (pedido_id, tipo, para_status, descricao, usuario_nome, origem, criado_em)
    SELECT id, 'importado', 'solicitacao', 'Card importado do Pipefy', 'Sistema', 'historico', created_at
      FROM pedidos_orcamento`);
  await query(`
    INSERT INTO pedidos_orcamento_movimentos (pedido_id, tipo, de_status, para_status, descricao, detalhes, usuario_nome, origem, criado_em)
    SELECT id, 'zen_pedido_criado', 'solicitacao', 'separando',
           'Pedido de venda #' || zen_pedido_id || ' criado no Zen',
           jsonb_build_object('zen_pedido_id', zen_pedido_id, 'ordem_separacao', zen_ordem_separacao_id),
           'Sistema', 'historico', zen_enviado_em
      FROM pedidos_orcamento WHERE zen_enviado_em IS NOT NULL AND zen_pedido_id IS NOT NULL`);
  await query(`
    INSERT INTO pedidos_orcamento_movimentos (pedido_id, tipo, de_status, para_status, descricao, detalhes, usuario_nome, origem, criado_em)
    SELECT id, 'pecas_recusadas_retiradas', 'aprovado_recusado', 'separando',
           'Peças recusadas retiradas no Zen: ' || COALESCE(pecas_recusadas, ''),
           jsonb_build_object('ordem_separacao', zen_ordem_separacao_id),
           'Sistema', 'historico', recusadas_retiradas_em
      FROM pedidos_orcamento WHERE recusadas_retiradas_em IS NOT NULL`);
  await query(`
    INSERT INTO pedidos_orcamento_movimentos (pedido_id, tipo, de_status, para_status, descricao, detalhes, usuario_nome, origem, criado_em)
    SELECT id, 'finalizado', 'aprovado_recusado', 'finalizado',
           'Finalizado — nota fiscal #' || zen_nota_id || ' criada no Zen',
           jsonb_build_object('romaneio', zen_romaneio_id, 'nota', zen_nota_id),
           'Sistema', 'historico', atualizado_em
      FROM pedidos_orcamento WHERE status = 'finalizado'`);
  await query(`
    INSERT INTO pedidos_orcamento_movimentos (pedido_id, tipo, de_status, para_status, descricao, usuario_nome, origem, criado_em)
    SELECT id, 'cancelado', cancelado_status, 'cancelado', 'Pedido cancelado', 'Sistema', 'historico', atualizado_em
      FROM pedidos_orcamento WHERE status = 'cancelado'`);
  console.log('✅ pedidos_orcamento_movimentos criada (com histórico)');
}

async function registrarMovimento(pedidoId, tipo, { de = null, para = null, descricao = null, detalhes = null, usuario = null, origem = 'usuario' } = {}) {
  try {
    await query(
      `INSERT INTO pedidos_orcamento_movimentos
         (pedido_id, tipo, de_status, para_status, descricao, detalhes, usuario_id, usuario_nome, origem)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)`,
      [pedidoId || null, tipo, de, para, descricao, detalhes ? JSON.stringify(detalhes) : null,
       usuario?.id || null, usuario?.nome || (origem === 'usuario' ? null : 'Sistema'), origem]
    );
  } catch (err) {
    console.error('⚠️ Não consegui registrar a movimentação:', err.message);
  }
}

// Colunas = fases do pipe "Orçamento BOXER SOLDAS" + Em Separação / Separado
// (etapas do Zen). Solicitado = "Requisitar Peças"; Finalizado = "Expedição".
// Manter igual a frontend/src/utils/fasesOrcamento.js
const NOME_STATUS = {
  entrada: 'Entrada', divergencia_entrada: 'Divergência de entrada', liberado_orcar: 'Liberado p/ Orçar',
  orcando: 'Orçando', solicitacao: 'Requisitar Peças', separando: 'Em Separação', separado: 'Separado',
  envio_orcamento: 'Envio de orçamento', aguardando_aprovacao: 'Aguardando aprovação',
  aprovado_recusado: 'Aprovado/Recusado', em_manutencao: 'Em manutenção', nao_liberado: 'Concluído - Não Liberado',
  liberado_saida: 'Liberado para Saída', finalizado: 'Expedição', sucata: 'Sucata', cancelado: 'Cancelado',
};
// Colunas novas (vindas do Pipefy): só o admin move cards para elas ou a partir delas
const STATUS_ADMIN = ['entrada', 'divergencia_entrada', 'liberado_orcar', 'orcando', 'envio_orcamento',
  'aguardando_aprovacao', 'em_manutencao', 'nao_liberado', 'liberado_saida', 'sucata'];
// Até aqui a sincronização com o Pipefy ainda pode levar o card para Aprovado/Recusado
const STATUS_ANTES_APROVACAO = ['solicitacao', 'separando', 'separado', 'envio_orcamento', 'aguardando_aprovacao', 'aprovado_recusado'];
// Chegando em "Concluído - Não Liberado" (ou Expedição, se pulou essa fase), fecha o romaneio e cria a nota no Zen
const STATUS_FINALIZA_ZEN = ['nao_liberado', 'finalizado'];
const precisaFinalizarZen = (p, destino) => STATUS_FINALIZA_ZEN.includes(destino) && p.status !== destino
  && p.status !== 'finalizado' && !!p.zen_ordem_separacao_id && !p.zen_nota_id;
const parcialSemRetirar = p => /parcial/i.test(String(p.aprovacao || '')) && !p.recusadas_retiradas_em;

// Card chegou em "Requisitar Peças" no Pipefy: cria o pedido de venda + ordem de separação
// no Zen e manda direto para Em Separação. Sem peças ou com erro do Zen, o card fica na fase
// atual com o erro (registrado só quando muda) e tenta de novo na próxima sincronização.
const ANTES_DE_REQUISITAR = ['entrada', 'divergencia_entrada', 'liberado_orcar', 'orcando', 'solicitacao'];
async function enviarParaSeparacaoAuto(id, usuario) {
  const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [id])).rows[0];
  if (!pedido) return null;
  const registrarErro = async (msg, zenPedidoId = null) => {
    const texto = String(msg).slice(0, 1000);
    await query(`UPDATE pedidos_orcamento SET zen_pedido_id = COALESCE($1, zen_pedido_id), zen_erro = $2, atualizado_em = NOW() WHERE id = $3`,
      [zenPedidoId, texto, id]);
    if ((pedido.zen_erro || '') !== texto) {
      await registrarMovimento(id, 'erro_zen', {
        de: pedido.status, para: 'separando', usuario, origem: 'sincronizacao',
        descricao: `Card em "Requisitar Peças", mas não foi para Em Separação: ${texto.slice(0, 500)}`,
        detalhes: { acao: 'criar_pedido', zen_pedido_id: zenPedidoId },
      });
    }
    return null;
  };
  if (!(pedido.itens || []).some(i => i?.codigo && Number(i.quantidade) > 0)) {
    return registrarErro('Reparo sem peças');
  }
  await renovarClienteDoCard(pedido);
  try {
    // Card que já tinha pedido no Zen e voltou para Requisitar Peças (ex.: revertido para
    // incluir peça): reverte o pedido no Zen, acerta as peças com as do card e gera nova
    // ordem de separação. Sem diferença nas peças, segue com o pedido como está.
    // 22/12/2026: na homologação (Sankhya) não há pedido do Zen para reverter — vai direto para criarPedidoVendaZen,
    // que cria/confirma no Sankhya (e não duplica: usa o sankhya_nunota do card).
    if (pedido.zen_pedido_id && !emHomologacao()) {
      let r = null;
      try { r = await atualizarItensPedidoZen(pedido); }
      catch (err) { if (!/404/.test(err.message)) throw err; }
      if (r && !r.semAlteracao) {
        await query(
          `UPDATE pedidos_orcamento
              SET zen_ordem_separacao_id = $1, zen_romaneio_id = NULL, zen_nota_id = NULL, zen_erro = NULL,
                  itens_alterados_em = NULL, aprovacao = NULL, pecas_recusadas = NULL,
                  status = 'separando', atualizado_em = NOW()
            WHERE id = $2`,
          [r.ordemSeparacaoId, id]
        );
        const partes = [];
        if (r.adicionados?.length) partes.push(`incluídas ${r.adicionados.join(', ')}`);
        if (r.alterados?.length)   partes.push(`quantidade corrigida ${r.alterados.join(', ')}`);
        if (r.removidos?.length)   partes.push(`retiradas ${r.removidos.join(', ')}`);
        await registrarMovimento(id, 'pecas_atualizadas_zen', {
          de: pedido.status, para: 'separando', usuario, origem: 'sincronizacao',
          descricao: `Card voltou para "Requisitar Peças" — pedido #${pedido.zen_pedido_id} revertido e peças atualizadas no Zen (${partes.join('; ')}); nova ordem de separação #${r.ordemSeparacaoId}`,
          detalhes: { adicionados: r.adicionados, alterados: r.alterados, removidos: r.removidos,
                      ordem_anterior: pedido.zen_ordem_separacao_id, ordem_nova: r.ordemSeparacaoId },
        });
        return r;
      }
    }
    const zen = await criarPedidoVendaZen(pedido);
    await query(
      `UPDATE pedidos_orcamento SET zen_pedido_id = $1, zen_ordem_separacao_id = $2, zen_erro = NULL, itens_alterados_em = NULL,
              zen_enviado_em = NOW(), status = 'separando', atualizado_em = NOW() WHERE id = $3`,
      [zen.zenPedidoId, zen.ordemSeparacaoId, id]
    );
    await registrarMovimento(id, 'zen_pedido_criado', {
      de: pedido.status, para: 'separando', usuario, origem: 'sincronizacao',
      descricao: `Card chegou em "Requisitar Peças" — pedido de venda #${zen.zenPedidoId} ${zen.criadoAgora ? 'criado' : 'completado'} no Zen (ordem de separação #${zen.ordemSeparacaoId}) e card enviado para Em Separação`,
      detalhes: { zen_pedido_id: zen.zenPedidoId, ordem_separacao: zen.ordemSeparacaoId, itens_incluidos: zen.itensIncluidos },
    });
    return zen;
  } catch (err) {
    console.error(`❌ ZenERP pedido orçamento #${id} (automático):`, err.message);
    return registrarErro(`Erro no Zen: ${err.message}`, err.zenPedidoId || null);
  }
}

// Fecha o romaneio e cria a nota no Zen. Em caso de erro grava zen_erro + movimento e relança.
async function finalizarNoZen(pedido, destino, usuario, origem) {
  try {
    if (parcialSemRetirar(pedido)) {
      throw new Error('Aprovado Parcial: retire as peças recusadas no Zen (botão do card) antes de concluir — a nota não foi criada.');
    }
    let fim;
    try {
      fim = await finalizarRomaneioZen(pedido);
    } catch (errOrdem) {
      // 30/11/2026: a ordem do card não existe mais no Zen (foi desfeita e o pedido ganhou outra) -
      // troca o card para a ordem atual da venda e tenta de novo. Sem ordem na venda, explica o que fazer.
      if (!/pickingOrder\/\d+ → 404/.test(errOrdem.message) || !pedido.zen_pedido_id) throw errOrdem;
      const nova = await ordemAtualDaVenda(pedido.zen_pedido_id);
      if (!nova) throw new Error(`A ordem de separação #${pedido.zen_ordem_separacao_id} foi desfeita no Zen e o pedido de venda #${pedido.zen_pedido_id} está sem ordem de separação. Prepare e aprove o pedido no Zen para gerar a ordem nova — o card pega ela sozinho.`);
      if (String(nova) === String(pedido.zen_ordem_separacao_id)) throw errOrdem;
      await query(`UPDATE pedidos_orcamento SET zen_ordem_separacao_id = $1, zen_romaneio_id = NULL, zen_nota_id = NULL WHERE id = $2`, [nova, pedido.id]);
      await registrarMovimento(pedido.id, 'ordem_atualizada_zen', {
        de: pedido.status, para: pedido.status, usuario, origem,
        descricao: `A ordem de separação #${pedido.zen_ordem_separacao_id} não existe mais no Zen — card atualizado para a ordem atual do pedido de venda #${pedido.zen_pedido_id}: #${nova}`,
        detalhes: { ordem_anterior: pedido.zen_ordem_separacao_id, ordem_nova: nova },
      });
      pedido = { ...pedido, zen_ordem_separacao_id: nova };
      fim = await finalizarRomaneioZen(pedido);
    }
    await query(
      `UPDATE pedidos_orcamento SET zen_romaneio_id = $1, zen_nota_id = $2, zen_erro = NULL WHERE id = $3`,
      [fim.romaneioId, fim.notaId, pedido.id]
    );
    return fim;
  } catch (err) {
    console.error(`❌ ZenERP finalizar pedido orçamento #${pedido.id}:`, err.message);
    await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`,
      [err.message.slice(0, 1000), pedido.id]);
    // Na sincronização o mesmo erro se repete a cada sincronização: registra só quando muda
    if (origem !== 'sincronizacao' || pedido.zen_erro !== err.message.slice(0, 1000)) await registrarMovimento(pedido.id, 'erro_zen', {
      de: pedido.status, para: destino, usuario, origem,
      descricao: `Falha ao fechar o romaneio / criar a nota no Zen: ${err.message.slice(0, 500)}`,
      detalhes: { acao: 'finalizar' },
    });
    throw err;
  }
}
// Cards criados no Pipefy a partir daqui entram em qualquer fase (27/10/2026 00:00 de Brasília)
const CARDS_NOVOS_DESDE = '2026-10-27T03:00:00Z';
// Fase do Pipefy (pipe Orçamento BOXER SOLDAS) -> coluna aqui
const FASE_PARA_STATUS = {
  '309113139': 'entrada', '321786152': 'divergencia_entrada', '309251963': 'liberado_orcar',
  '309113140': 'orcando', '344449850': 'solicitacao', '309113141': 'envio_orcamento',
  '312761688': 'aguardando_aprovacao', '309113142': 'aprovado_recusado', '309252064': 'em_manutencao',
  '309113144': 'nao_liberado', '309713436': 'liberado_saida', '309113145': 'finalizado', '310056658': 'sucata',
};

// GET /pedidos-orcamento/movimentos?de=AAAA-MM-DD&ate=AAAA-MM-DD&pedido=ID
export async function listarMovimentos(req, res, next) {
  try {
    await garantirColunas();
    const filtros = [];
    const valores = [];
    if (req.query.de)     { valores.push(req.query.de);  filtros.push(`m.criado_em >= ($${valores.length}::date AT TIME ZONE 'America/Sao_Paulo')`); }
    if (req.query.ate)    { valores.push(req.query.ate); filtros.push(`m.criado_em <  (($${valores.length}::date + 1) AT TIME ZONE 'America/Sao_Paulo')`); }
    if (req.query.pedido) { valores.push(parseInt(req.query.pedido)); filtros.push(`m.pedido_id = $${valores.length}`); }
    const r = await query(
      `SELECT m.id, m.pedido_id, m.tipo, m.de_status, m.para_status, m.descricao, m.detalhes,
              m.usuario_id, m.usuario_nome, m.origem, m.criado_em,
              p.cliente_nome, p.referencia, p.ns_entrada, p.pipefy_card_id, p.pipefy_url,
              p.zen_pedido_id, p.status AS status_atual
         FROM pedidos_orcamento_movimentos m
         LEFT JOIN pedidos_orcamento p ON p.id = m.pedido_id
        ${filtros.length ? 'WHERE ' + filtros.join(' AND ') : ''}
        ORDER BY m.criado_em DESC, m.id DESC
        LIMIT 5000`,
      valores
    );
    res.json({ movimentos: r.rows });
  } catch (err) { next(err); }
}

const criarSchema = z.object({
  referencia:  z.string().min(1, 'Informe uma referência'),
  observacoes: z.string().max(1000).optional().nullable(),
});

// Nº do pedido de venda e da nota fiscal no Zen (caixa do card, igual à Lojinha).
// Poucos por vez, cada card no máximo a cada 10 min; só leitura no Zen.
let docsRodando = null, docsUltima = 0;
function atualizarDocumentosOrcamento() {
  if (docsRodando || Date.now() - docsUltima < 20000) return docsRodando || Promise.resolve();
  docsUltima = Date.now();
  docsRodando = (async () => {
    const r = await query(`SELECT id, zen_pedido_id, zen_ordem_separacao_id, zen_venda_numero, zen_nota_id, aprovacao, status, cliente_nome FROM pedidos_orcamento
       WHERE zen_pedido_id IS NOT NULL AND status != 'cancelado' AND created_at > NOW() - INTERVAL '90 days'
         AND (((zen_venda_numero IS NULL OR zen_nf_numero IS NULL) AND (zen_docs_em IS NULL OR zen_docs_em < NOW() - INTERVAL '10 minutes'))
           -- NF já lida: confere de novo a cada 30 min nos últimos 30 dias (nota cancelada e refeita muda o número)
           OR (zen_nf_numero IS NOT NULL AND zen_docs_em < NOW() - INTERVAL '30 minutes' AND created_at > NOW() - INTERVAL '30 days'))
       ORDER BY (zen_nf_numero IS NULL) DESC, zen_docs_em NULLS FIRST, id DESC LIMIT 4`);
    await Promise.all(r.rows.map(async (p) => {
      try {
        const d = await documentosZen(p);
        // Nota desfeita/excluída no Zen (15/12/2026): o Zen respondeu sem nota → limpa a nota guardada,
        // senão os botões "Cancelar/Excluir pedido no Zen" nunca voltam.
        const notaSumiu = !!d.nfConferida && !d.nfId && !!p.zen_nota_id;
        await query(`UPDATE pedidos_orcamento SET zen_venda_numero = COALESCE($2, zen_venda_numero), zen_nf_numero = $3,
            zen_nota_id = CASE WHEN $6::boolean THEN NULL ELSE COALESCE($4, zen_nota_id) END, zen_nf_status = $5, zen_docs_em = NOW() WHERE id = $1`,
          [p.id, d.vendaNumero, d.nfNumero, d.nfId, d.nfStatus, notaSumiu]);
        if (notaSumiu) {
          await registrarMovimento(p.id, 'nota_desfeita_zen', {
            de: p.status, para: p.status, usuario: null, origem: 'sistema',
            descricao: `A nota fiscal #${p.zen_nota_id} não existe mais no Zen (foi desfeita/excluída) — o pedido de venda #${p.zen_pedido_id} pode ser cancelado ou excluído de novo`,
            detalhes: { zen_pedido_id: p.zen_pedido_id, zen_nota_id_antiga: p.zen_nota_id, automatico: true },
          }).catch(() => {});
        }
        // Orçamento recusado com a NF CANCELADA no Zen (12/12/2026): o card vira pedido cancelado.
        // Só com "Aprovação" recusada: nota cancelada para ser refeita (orçamento aprovado) não mexe no card.
        if (/CANCEL/i.test(String(d.nfStatus || '')) && ehRecusado(p.aprovacao)) {
          const c = await query(`UPDATE pedidos_orcamento SET status = 'cancelado', cancelado_status = status, atualizado_em = NOW()
                                  WHERE id = $1 AND status != 'cancelado' RETURNING id`, [p.id]);
          if (c.rows[0]) {
            await registrarMovimento(p.id, 'cancelado', {
              de: p.status, para: 'cancelado', usuario: null, origem: 'sistema',
              descricao: `Pedido cancelado — orçamento recusado e a nota fiscal${d.nfNumero ? ` ${d.nfNumero}` : ''} (#${d.nfId}) foi cancelada no Zen`,
              detalhes: { zen_pedido_id: p.zen_pedido_id, zen_nota_id: d.nfId, nf_status: d.nfStatus, automatico: true },
            }).catch(() => {});
          }
        }
      } catch (e) {
        await query(`UPDATE pedidos_orcamento SET zen_docs_em = NOW() WHERE id = $1`, [p.id]).catch(() => {});
        console.error(`[Orçamento] documentos Zen card ${p.id}:`, e.message);
      }
    }));
  })().catch(e => console.error('[Orçamento] documentos Zen:', e.message)).finally(() => { docsRodando = null; });
  return docsRodando;
}

// GET /pedidos-orcamento
export async function listarPedidos(req, res, next) {
  try {
    await garantirColunas();
    await atualizarDocumentosOrcamento(); // Nº do pedido de venda e da NF
    await avisarFaturamentoOrcamento(); // e-mails ao faturamento que falharam (tenta de novo)
    await avisarProntoRetirada('orcamentos'); // Próprio nominal em "Período de entrega": e-mail de pronto para retirada
    await preencherRegistroNS('orcamento'); // Registro de NS dos cards que ainda não têm (lê o Pipefy, em lote)
    // ?ids=1,2,3 — só esses cards (ex.: cópias mostradas na tela Notas de Serviços), inclusive cancelados
    const ids = String(req.query.ids || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 500);
    const result = ids.length
      ? await query(`${BASE_SELECT} WHERE p.id = ANY($1::int[]) ORDER BY p.created_at DESC`, [ids])
      : await query(`${BASE_SELECT} WHERE p.status != 'cancelado' ORDER BY p.created_at DESC`);
    res.json({ pedidos: result.rows });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento — cria no status 'solicitacao'
export async function criarPedido(req, res, next) {
  try {
    const dados = criarSchema.parse(req.body);
    const usuarioId = req.usuario.id;

    await garantirColunas();
    const result = await query(
      `INSERT INTO pedidos_orcamento (referencia, observacoes, criado_por) VALUES ($1, $2, $3) RETURNING id`,
      [dados.referencia.trim(), dados.observacoes || null, usuarioId]
    );
    await registrarMovimento(result.rows[0].id, 'criado_manual', {
      para: 'solicitacao', descricao: `Pedido criado manualmente: ${dados.referencia.trim()}`, usuario: req.usuario,
    });

    res.status(201).json({ id: result.rows[0].id });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ erro: err.errors[0].message });
    next(err);
  }
}

// PATCH /pedidos-orcamento/:id/mover — avança/retrocede de coluna
// Fase "Concluído - Não Liberado" do pipe Orçamento
const FASE_NAO_LIBERADO = String(process.env.PIPEFY_ORCAMENTO_PHASE_NAO_LIBERADO_ID || '309113144');

const STATUS_VALIDOS = Object.keys(NOME_STATUS).filter(s => s !== 'cancelado');
export async function moverPedido(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;
    // Colunas da configuração (inclui as criadas no B-Requisições)
    const cfg = await lerConfigOrcamento().catch(() => null);
    const colCfg = new Map((cfg?.colunas || []).map(c => [c.chave, c]));
    if (!STATUS_VALIDOS.includes(status) && !colCfg.has(status)) {
      return res.status(400).json({ erro: 'Coluna inválida.' });
    }
    const nomeCol = (k) => colCfg.get(k)?.nome || NOME_STATUS[k] || k;
    const soAdmin = (k) => (colCfg.has(k) ? colCfg.get(k).so_admin : STATUS_ADMIN.includes(k));
    await garantirColunas();
    const atual = await query(
      `SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`,
      [parseInt(id)]
    );
    const pedido = atual.rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    // Coluna restrita: só admin e operador tiram cards dela (entrar nela é livre)
    if (!temBotao(req.usuario, 'orc_mover') && soAdmin(pedido.status)) {
      return res.status(403).json({ erro: 'Mover cards nessa coluna não está liberado para você (Admin > Usuários).' });
    }
    // Para onde a coluna atual pode mover (Configurar → "Pode mover cards desta coluna para")
    const destinosCol = destinosPara(colCfg.get(pedido.status), req.usuario);
    if (Array.isArray(destinosCol) && status !== pedido.status && !destinosCol.includes(status)) {
      return res.status(400).json({ erro: `De "${nomeCol(pedido.status)}" não dá para mover para "${nomeCol(status)}". Ajuste em Configurar.` });
    }
    // Regras da coluna (Configurar → "Regras para mover"): ex. sem peças retiradas não vai para Envio de orçamento
    if (status !== pedido.status) {
      const valoresRegra = { ...Object.fromEntries((Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).filter(c => c?.id).map(c => [c.id, c.valor])),
        ...(pedido.campos_editados && typeof pedido.campos_editados === 'object' ? pedido.campos_editados : {}) };
      const motivoRegra = bloqueioRegra(colCfg.get(pedido.status), status, cfg?.campos, valoresRegra, idCampoConfig);
      if (motivoRegra) return res.status(400).json({ erro: `Não dá para mover para "${nomeCol(status)}": ${motivoRegra} (regra da coluna "${nomeCol(pedido.status)}").` });
    }
    const detalhesMov = {};

    // Admin voltando o card para uma coluna anterior: não exige os campos obrigatórios da coluna atual
    const ordemCol = (k) => (cfg?.colunas || []).findIndex(c => c.chave === k);
    const voltandoAdmin = req.usuario?.perfil === 'admin' && ordemCol(status) >= 0 && ordemCol(status) < ordemCol(pedido.status);
    // Campos de nome da coluna que o card está deixando: quem moveu (pelo login, travados)
    if ((!PIPEFY_ATIVO || !pedido.pipefy_card_id) && status !== pedido.status && !voltandoAdmin) {
      const atuaisLogin = Object.fromEntries((Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).filter(c => c?.id).map(c => [c.id, c.valor]));
      const peloLogin = await preencherPeloLogin(cfg?.campos, idCampoConfig, [pedido.status, 'inicio'], atuaisLogin, req.usuario);
      if (peloLogin) {
        await salvarCamposNativos(pedido, peloLogin);
        const recarregado = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1`, [pedido.id])).rows[0];
        if (recarregado) Object.assign(pedido, recarregado, { status: pedido.status });
      }
    }
    // Card criado no B-Requisições: campos obrigatórios da coluna atual (configuração) antes de sair dela
    if ((!PIPEFY_ATIVO || !pedido.pipefy_card_id) && status !== pedido.status && !voltandoAdmin) {
      const valores = Object.fromEntries((Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).filter(c => c?.id).map(c => [c.id, c.valor]));
      const faltando = (cfg?.campos || []).filter(c => c.coluna === pedido.status && exigidoAgora(c, cfg.campos, valores, idCampoConfig) && c.tipo !== 'anexo'
        && !String(valores[idCampoConfig(c)] ?? '').replace(/[\[\]"]/g, '').trim());
      if (faltando.length) {
        return res.status(400).json({ erro: `Preencha antes de sair de "${nomeCol(pedido.status)}": ${faltando.map(c => c.rotulo).join(', ')}.` });
      }
    }

    // Card do Pipefy só entra em Requisitar Peças quando o card for movido no Pipefy (sincronização)
    if (PIPEFY_ATIVO && status === 'solicitacao' && pedido.status !== 'solicitacao' && pedido.pipefy_card_id) {
      return res.status(400).json({ erro: 'Este card só vai para Requisitar Peças quando for movido no Pipefy. Mova o card lá e aguarde a atualização automática (até 30s).' });
    }

    // Trava: sem peças (código + quantidade) não vai para Em Separação — nem tenta o Zen
    if (status === 'separando' && pedido.status !== 'separando'
        && !(pedido.itens || []).some(i => i?.codigo && Number(i.quantidade) > 0)) {
      return res.status(400).json({ erro: PIPEFY_ATIVO && pedido.pipefy_card_id
        ? 'Este card não tem peças. Lance as peças no Pipefy (fase "Requisitar Peças") e aguarde a atualização automática (até 30s) antes de mandar para Em Separação.'
        : 'Este card não tem peças. Preencha as peças nos campos do card antes de mandar para Em Separação.' });
    }

    // Solicitação -> Separando: cria o pedido de venda no ZenERP antes de mover.
    // Se o Zen falhar, o card fica onde está e o erro aparece na tela.
    let zen = null;
    if (pedido.status === 'solicitacao' && status === 'separando' && (pedido.pipefy_card_id || (pedido.itens || []).length)) {
      try {
        await renovarClienteDoCard(pedido);
        zen = await criarPedidoVendaZen(pedido);
        await query(
          `UPDATE pedidos_orcamento SET zen_pedido_id = $1, zen_ordem_separacao_id = $2, zen_erro = NULL, zen_enviado_em = NOW() WHERE id = $3`,
          [zen.zenPedidoId, zen.ordemSeparacaoId, pedido.id]
        );
        detalhesMov.zen_pedido_id = zen.zenPedidoId;
        detalhesMov.ordem_separacao = zen.ordemSeparacaoId;
        detalhesMov.itens_incluidos = zen.itensIncluidos;
        await registrarMovimento(pedido.id, 'zen_pedido_criado', {
          de: pedido.status, para: status, usuario: req.usuario, detalhes: { ...detalhesMov },
          descricao: `Pedido de venda #${zen.zenPedidoId} ${zen.criadoAgora ? 'criado' : 'completado'} no Zen — ordem de separação #${zen.ordemSeparacaoId}`,
        });
      } catch (err) {
        console.error(`❌ ZenERP pedido orçamento #${pedido.id}:`, err.message);
        await query(
          `UPDATE pedidos_orcamento SET zen_pedido_id = COALESCE($1, zen_pedido_id), zen_erro = $2, atualizado_em = NOW() WHERE id = $3`,
          [err.zenPedidoId || null, err.message.slice(0, 1000), pedido.id]
        );
        await registrarMovimento(pedido.id, 'erro_zen', {
          de: pedido.status, para: status, usuario: req.usuario,
          descricao: `Falha ao criar o pedido no Zen: ${err.message.slice(0, 500)}`,
          detalhes: { acao: 'criar_pedido', zen_pedido_id: err.zenPedidoId || null },
        });
        return res.status(502).json({ erro: `Não foi possível criar o pedido no ZenERP: ${err.message}` });
      }
    }

    // -> Concluído - Não Liberado (ou Expedição): fecha o romaneio e cria a nota no Zen
    if (precisaFinalizarZen(pedido, status)) {
      try {
        const fim = await finalizarNoZen(pedido, status, req.usuario);
        detalhesMov.romaneio = fim.romaneioId;
        detalhesMov.nota = fim.notaId;
      } catch (err) {
        return res.status(502).json({ erro: `Não foi possível finalizar no ZenERP: ${err.message}` });
      }
    }

    await query(
      `UPDATE pedidos_orcamento SET status = $1, atualizado_em = NOW() WHERE id = $2`,
      [status, pedido.id]
    );
    await registrarMovimento(pedido.id, status === 'finalizado' ? 'finalizado' : 'movido', {
      de: pedido.status, para: status, usuario: req.usuario,
      detalhes: Object.keys(detalhesMov).length ? detalhesMov : null,
      descricao: detalhesMov.nota
        ? `${NOME_STATUS[status]} — romaneio #${detalhesMov.romaneio} fechado e nota fiscal #${detalhesMov.nota} criada no Zen`
        : `Movido de ${nomeCol(pedido.status)} para ${nomeCol(status)}`,
    });
    // Chegou na "Liberação de Faturamento": e-mails ao faturamento (nunca lança erro)
    if (status !== pedido.status && ehLiberacaoFaturamentoOrc(nomeCol(status))) { await liberarFaturamentoOrcamento(pedido.id, req.usuario); await copiarParaTelas('orcamentos', pedido.id, req.usuario); }
    // Sem o Pipefy: entrou em Requisitar Peças -> cria o pedido no Zen e vai para Em Separação
    // (se o Zen falhar, o card fica em Requisitar Peças com o erro na tela)
    if (!PIPEFY_ATIVO && status === 'solicitacao' && pedido.status !== 'solicitacao') {
      const r = await enviarParaSeparacaoAuto(pedido.id, req.usuario);
      if (!r) {
        const erroZen = (await query(`SELECT zen_erro FROM pedidos_orcamento WHERE id = $1`, [pedido.id])).rows[0]?.zen_erro;
        return res.status(502).json({ erro: `O card foi para Requisitar Peças, mas não foi para Em Separação: ${erroZen || 'erro no Zen'}` });
      }
      return res.json({ sucesso: true, zen_pedido_id: r.zenPedidoId || pedido.zen_pedido_id || null, zen_ordem_separacao_id: r.ordemSeparacaoId || null });
    }
    res.json({
      sucesso: true,
      zen_pedido_id: zen?.zenPedidoId || pedido.zen_pedido_id || null,
      zen_ordem_separacao_id: zen?.ordemSeparacaoId || pedido.zen_ordem_separacao_id || null,
    });
  } catch (err) { next(err); }
}

// Antes de criar o pedido no Zen: relê o cadastro do cliente no Pipefy. A sincronização mantém
// o cadastro lido na 1ª vez; se o CNPJ foi corrigido depois, o card ficava com o CNPJ velho.
async function renovarClienteDoCard(pedido) {
  // Card criado no sistema (Tratativa do SAC / perda de garantia): sem CNPJ/nome, usa o cliente da tratativa
  if (!pedido?.pipefy_card_id) {
    try {
      if (String(pedido?.cliente_cnpj || '').replace(/\D/g, '').length >= 11 && pedido?.cliente_nome) return;
      const t = (await query(`SELECT tratativa FROM pedidos_orcamento WHERE id = $1`, [pedido.id])).rows[0]?.tratativa;
      const { clienteDaTratativa } = await import('../integrations/registroNS.js');
      const c = clienteDaTratativa(t);
      if (!c.documento && !c.nome) return;
      await query(`UPDATE pedidos_orcamento SET cliente_cnpj = COALESCE(NULLIF(cliente_cnpj, ''), $2), cliente_nome = COALESCE(NULLIF(cliente_nome, ''), $3) WHERE id = $1`,
        [pedido.id, c.documento, c.nome ? c.nome.slice(0, 255) : null]);
      if (c.documento && String(pedido.cliente_cnpj || '').replace(/\D/g, '').length < 11) pedido.cliente_cnpj = c.documento;
      if (c.nome && !pedido.cliente_nome) pedido.cliente_nome = c.nome;
    } catch (e) { console.error(`⚠️ Não consegui ler o cliente da tratativa do card ${pedido?.id}:`, e.message); }
    return;
  }
  try {
    const campos = await renovarClienteDosCampos(pedido.pipefy_card_id, Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []);
    const d = extrairDadosOrcamento({ campos, titulo: null });
    await query(`UPDATE pedidos_orcamento SET pipefy_campos = $1::jsonb, cliente_cnpj = COALESCE($2, cliente_cnpj),
                   cliente_nome = CASE WHEN COALESCE(nome_manual, false) THEN cliente_nome ELSE COALESCE($3, cliente_nome) END WHERE id = $4`,
      [JSON.stringify(campos), d.cliente_cnpj || null, d.cliente_nome ? d.cliente_nome.slice(0, 255) : null, pedido.id]);
    pedido.pipefy_campos = campos;
    if (d.cliente_cnpj) pedido.cliente_cnpj = d.cliente_cnpj;
    if (d.cliente_nome) pedido.cliente_nome = d.cliente_nome;
  } catch (e) { console.error(`⚠️ Não consegui renovar o cliente do card ${pedido.id}:`, e.message); }
}

// POST /pedidos-orcamento/:id/voltar-separacao (admin)
// Card que foi para "Concluído - Não Liberado" no Pipefy antes de ter o pedido
// e a ordem de separação no Zen: cria o pedido de venda + ordem de separação
// (se ainda não existir) e volta o card para "Em Separação". A partir daí a
// sincronização não puxa mais esse card de volta para "Não liberado".
export async function voltarParaSeparacao(id, usuario) {
  await garantirColunas();
  const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(id)])).rows[0];
  if (!pedido) throw Object.assign(new Error('Pedido não encontrado.'), { status: 404 });
  if (pedido.status === 'finalizado') throw Object.assign(new Error('Pedido já finalizado.'), { status: 400 });
  let zen = null;
  if (!pedido.zen_pedido_id || !pedido.zen_ordem_separacao_id) {
    try {
      await renovarClienteDoCard(pedido);
      zen = await criarPedidoVendaZen(pedido);
    } catch (err) {
      await query(`UPDATE pedidos_orcamento SET zen_pedido_id = COALESCE($1, zen_pedido_id), zen_erro = $2, atualizado_em = NOW() WHERE id = $3`,
        [err.zenPedidoId || null, err.message.slice(0, 1000), pedido.id]);
      await registrarMovimento(pedido.id, 'erro_zen', { de: pedido.status, para: 'separando', usuario,
        descricao: `Falha ao criar o pedido no Zen: ${err.message.slice(0, 500)}`, detalhes: { acao: 'criar_pedido' } });
      throw Object.assign(new Error(`Não foi possível criar o pedido no ZenERP: ${err.message}`), { status: 502 });
    }
  }
  await query(
    `UPDATE pedidos_orcamento
        SET status = 'separando', aprovacao = NULL, nao_liberado_ignorado_em = NOW(),
            zen_pedido_id = COALESCE($1, zen_pedido_id), zen_ordem_separacao_id = COALESCE($2, zen_ordem_separacao_id),
            zen_erro = NULL, zen_enviado_em = COALESCE(zen_enviado_em, NOW()), atualizado_em = NOW()
      WHERE id = $3`,
    [zen?.zenPedidoId || null, zen?.ordemSeparacaoId || null, pedido.id]);
  await registrarMovimento(pedido.id, 'movido', {
    de: pedido.status, para: 'separando', usuario,
    detalhes: zen ? { zen_pedido_id: zen.zenPedidoId, ordem_separacao: zen.ordemSeparacaoId } : null,
    descricao: zen
      ? `Voltou para Em Separação — pedido de venda #${zen.zenPedidoId} e ordem de separação #${zen.ordemSeparacaoId} criados no Zen`
      : 'Voltou para Em Separação',
  });
  return { sucesso: true, zen_pedido_id: zen?.zenPedidoId || pedido.zen_pedido_id, zen_ordem_separacao_id: zen?.ordemSeparacaoId || pedido.zen_ordem_separacao_id };
}
export async function voltarSeparacaoRota(req, res, next) {
  try { res.json(await voltarParaSeparacao(req.params.id, req.usuario)); }
  catch (err) { if (err.status) return res.status(err.status).json({ erro: err.message }); next(err); }
}

// GET /pedidos-orcamento/estrutura — fases e campos do pipe (para mostrar os campos do card)
export async function estruturaOrcamento(req, res, next) {
  try { res.json({ fases: await estruturaPipeOrcamento() }); }
  catch (err) { next(err); }
}

// PATCH /pedidos-orcamento/:id/campos (admin) — edita campos do card aqui no
// B-Requisições. Fica gravado em campos_editados (vale mais que o valor do
// Pipefy) e não é enviado ao Pipefy. Valor vazio/null volta a usar o do Pipefy.
export async function editarCampos(req, res, next) {
  try {
    await garantirColunas();
    const campos = req.body?.campos;
    if (!campos || typeof campos !== 'object' || Array.isArray(campos)) return res.status(400).json({ erro: 'Envie { campos: { id_do_campo: valor } }.' });
    // Campos preenchidos pelo login (travados): não se editam pela tela
    const travados = idsTravados((await lerConfigOrcamento().catch(() => null))?.campos, idCampoConfig);
    for (const k of Object.keys(campos)) if (travados.has(k)) delete campos[k];
    if (!Object.keys(campos).length) return res.json({ sucesso: true });
    const atual = (await query(`SELECT id, campos_editados, pipefy_card_id, pipefy_campos, status, itens, zen_pedido_id FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!atual) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!PIPEFY_ATIVO || !atual.pipefy_card_id) {
      // Card criado aqui (ou Pipefy desligado): os campos são do próprio card
      await salvarCamposNativos(atual, campos);
      // Edição local antiga do mesmo campo deixa de valer (o valor agora é do card)
      const resto = { ...(atual.campos_editados || {}) };
      for (const k of Object.keys(campos)) delete resto[k];
      if (Object.keys(resto).length !== Object.keys(atual.campos_editados || {}).length) {
        await query(`UPDATE pedidos_orcamento SET campos_editados = $1::jsonb WHERE id = $2`,
          [Object.keys(resto).length ? JSON.stringify(resto) : null, atual.id]);
      }
      await aplicarAprovacao(atual.id, campos);
      await registrarMovimento(atual.id, 'campos_editados', {
        usuario: req.usuario, descricao: `Campos do card preenchidos: ${Object.keys(campos).join(', ')}`, detalhes: campos,
      });
      return res.json({ sucesso: true });
    }
    // Card do Pipefy: grava no Pipefy também. O que o Pipefy aceitar entra nos
    // campos do card (pipefy_campos); o que não der para gravar lá (anexo,
    // campo só do Boxer, erro do Pipefy) fica como edição local (campos_editados).
    const estrutura = await estruturaPipeOrcamento();
    const infoCampo = new Map(estrutura.flatMap(f => f.campos.map(c => [c.id, c])));
    const validos = Object.entries(campos)
      .filter(([k]) => /^[a-z0-9_]{1,80}$/i.test(k))
      .map(([k, v]) => [k, v == null ? '' : String(v).slice(0, 5000)]);
    const paraPipefy = validos
      .filter(([k]) => { const c = infoCampo.get(k); return c && !c.boxer && TIPOS_EDITAVEIS_PIPEFY.has(c.tipo); })
      .map(([k, v]) => ({ id: k, tipo: infoCampo.get(k).tipo, valor: v }));
    const { gravados, erros } = paraPipefy.length
      ? await atualizarCamposCardPipefy(atual.pipefy_card_id, paraPipefy)
      : { gravados: [], erros: [] };
    const noPipefy = new Set(gravados);

    const novo = { ...(atual.campos_editados || {}) };
    const alterados = {};
    const confirmados = {};
    for (const [k, valor] of validos) {
      alterados[k] = valor || null;
      if (noPipefy.has(k)) { delete novo[k]; confirmados[k] = valor; continue; }
      if (valor === '') delete novo[k]; else novo[k] = valor;
    }
    await query(`UPDATE pedidos_orcamento SET campos_editados = $1::jsonb, atualizado_em = NOW() WHERE id = $2`,
      [Object.keys(novo).length ? JSON.stringify(novo) : null, atual.id]);
    // Atualiza os campos do card e os dados usados no Zen (cliente, CNPJ, peças…)
    if (Object.keys(confirmados).length) await salvarCamposNativos(atual, confirmados);
    // "Peças Recusadas" e "Aprovação" também alimentam o card (risco das peças, retirada no Zen)
    const normRot = (id) => String(infoCampo.get(id)?.rotulo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const [k, valor] of validos) {
      if (/pecas?\s+recusad/.test(normRot(k))) {
        await query(`UPDATE pedidos_orcamento SET pecas_recusadas = $1 WHERE id = $2 AND recusadas_retiradas_em IS NULL`, [valor || null, atual.id]);
      } else if (/^aprovacao$/.test(normRot(k).trim()) && valor) {
        await query(`UPDATE pedidos_orcamento SET aprovacao = $1 WHERE id = $2 AND recusadas_retiradas_em IS NULL`, [valor, atual.id]);
      }
    }

    const nomes = (ids) => ids.map(id => infoCampo.get(id)?.rotulo || id);
    await registrarMovimento(atual.id, 'campos_editados', {
      usuario: req.usuario,
      descricao: `Campos do card editados: ${nomes(Object.keys(alterados)).join(', ')}`
        + (gravados.length ? ` · gravados no Pipefy: ${gravados.length}` : '')
        + (erros.length ? ` · não gravados no Pipefy: ${nomes(erros.map(e => e.id)).join(', ')}` : ''),
      detalhes: { ...alterados, _pipefy: { gravados, erros } },
    });
    res.json({
      sucesso: true, campos_editados: novo,
      pipefy: {
        gravados: nomes(gravados),
        erros: erros.map(e => ({ campo: infoCampo.get(e.id)?.rotulo || e.id, erro: e.erro })),
        so_local: nomes(validos.map(([k]) => k).filter(k => !paraPipefy.some(p => p.id === k))),
      },
    });
  } catch (err) { next(err); }
}

// "Aprovação" e "Peças Recusadas" preenchidos no card alimentam o pedido
// (Aprovado Parcial: retirada das peças no Zen). Usado com o Pipefy desligado.
async function aplicarAprovacao(pedidoId, campos) {
  const estrutura = await estruturaPipeOrcamento();
  const cfg = await lerConfigOrcamento().catch(() => null);
  const rot = new Map(estrutura.flatMap(f => f.campos.map(c => [c.id, c.rotulo])));
  for (const c of cfg?.campos || []) rot.set(idCampoConfig(c), c.rotulo);
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const texto = (v) => {
    const s = String(v ?? '').trim();
    if (s.startsWith('[')) { try { const a = JSON.parse(s); if (Array.isArray(a)) return a.map(String).join(', '); } catch { /* texto */ } }
    return s;
  };
  for (const [k, v] of Object.entries(campos || {})) {
    const r = norm(rot.get(k));
    if (/pecas?\s+recusad/.test(r)) {
      await query(`UPDATE pedidos_orcamento SET pecas_recusadas = $1 WHERE id = $2 AND recusadas_retiradas_em IS NULL`, [texto(v) || null, pedidoId]);
    } else if (/^aprovacao$/.test(r) && texto(v)) {
      await query(`UPDATE pedidos_orcamento SET aprovacao = $1 WHERE id = $2 AND recusadas_retiradas_em IS NULL`, [texto(v), pedidoId]);
    }
  }
}

// ── Cards criados direto no B-Requisições (sem Pipefy) ─────────
// Os campos ficam em pipefy_campos (mesmo formato dos cards do Pipefy:
// [{ id, nome, valor }]) e os dados usados no Zen (cliente, CNPJ, técnico,
// NS, peças…) são recalculados a cada edição, como na sincronização.
async function salvarCamposNativos(pedido, novos) {
  const estrutura = await estruturaPipeOrcamento();
  const rotulos = new Map(estrutura.flatMap(f => f.campos.map(c => [c.id, c.rotulo])));
  const cfg = await lerConfigOrcamento().catch(() => null);
  for (const c of cfg?.campos || []) rotulos.set(idCampoConfig(c), c.rotulo);
  const lista = (Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).filter(c => c?.id);
  const porId = new Map(lista.map(c => [c.id, c]));
  for (const [k, v] of Object.entries(novos || {})) {
    if (!/^[a-z0-9_]{1,80}$/i.test(k)) continue;
    const valor = v == null ? '' : String(v).slice(0, 5000);
    if (valor === '') porId.delete(k);
    else porId.set(k, { id: k, nome: rotulos.get(k) || porId.get(k)?.nome || k, valor });
  }
  const campos = [...porId.values()];
  const d = extrairDadosOrcamento({ campos, titulo: null });
  d.itens = somarItensAdicionados(d.itens, pedido.itens_adicionados);
  const doc = String(campos.find(c => c.id === CAMPO_DOC_CLIENTE)?.valor || '').trim() || d.cliente_cnpj;
  await query(
    `UPDATE pedidos_orcamento
        SET pipefy_campos = $1::jsonb, referencia = COALESCE($2, referencia),
            cliente_nome = CASE WHEN COALESCE(nome_manual, false) THEN cliente_nome WHEN $10 THEN COALESCE($2, cliente_nome) ELSE $2 END,
            cliente_cnpj = CASE WHEN $10 THEN COALESCE($3, cliente_cnpj) ELSE $3 END,
            tecnico = CASE WHEN $10 THEN COALESCE($4, tecnico) ELSE $4 END,
            frete_por_conta = CASE WHEN $10 THEN COALESCE($5, frete_por_conta) ELSE $5 END,
            entregue_por = CASE WHEN $10 THEN COALESCE($6, entregue_por) ELSE $6 END,
            ns_entrada = CASE WHEN $10 THEN COALESCE($7, ns_entrada) ELSE $7 END,
            -- peças mudaram depois do pedido no Zen: marca para atualizar no Zen
            itens_alterados_em = CASE WHEN zen_pedido_id IS NOT NULL AND recusadas_retiradas_em IS NULL
                                       AND status IN ('separando', 'separado', 'aprovado_recusado')
                                       AND itens IS DISTINCT FROM $8::jsonb THEN NOW() ELSE itens_alterados_em END,
            itens = CASE WHEN recusadas_retiradas_em IS NULL THEN $8::jsonb ELSE itens END, atualizado_em = NOW()
      WHERE id = $9`,
    [JSON.stringify(campos), d.cliente_nome ? d.cliente_nome.slice(0, 255) : null, doc || null, d.tecnico, d.frete_por_conta,
     d.entregue_por, d.ns_entrada, JSON.stringify(d.itens), pedido.id, !!pedido.pipefy_card_id]);
}

// GET /pedidos-orcamento/cliente-zen?documento= (admin) — cadastro do cliente no Zen
// pelo CPF/CNPJ, para preencher o card novo. Só os dados de cadastro (nunca as
// observações/propriedades da pessoa no Zen).
export async function clienteZen(req, res, next) {
  try {
    const doc = String(req.query.documento || '').replace(/\D/g, '');
    if (doc.length !== 11 && doc.length !== 14) return res.status(400).json({ erro: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).' });
    let p;
    try { p = await buscarClienteZen(doc); }
    catch (e) {
      if (/não está cadastrado|inválido/i.test(e.message)) return res.status(404).json({ erro: e.message });
      throw e;
    }
    const uf = p.city?.state?.code || '';
    const endereco = [p.street, p.number, p.complement, p.district].filter(Boolean).join(', ');
    res.json({ cliente: {
      zen_id: p.id, nome: p.name || '', fantasia: p.fantasyName || '', tipo: p.type,
      documento: p.documentNumber || doc, ie: p.document2Number || '', perfil_fiscal: p.fiscalProfilePerson?.description || '',
      endereco, cidade: p.city?.name ? `${p.city.name}${uf ? ` / ${uf}` : ''}` : '', uf, estado: p.city?.state?.name || '',
      cep: p.zipcode || '', telefone: p.phone || '', email: p.email || '',
    } });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/novo-card (admin) — cria o card aqui, na coluna
// Entrada, com os campos do formulário inicial do Pipefy
export async function criarCardBoxer(req, res, next) {
  try {
    await garantirColunas();
    const campos = req.body?.campos || {};
    const cfg = await lerConfigOrcamento().catch(() => null);
    const inicioCfg = (cfg?.campos || []).filter(c => c.coluna === 'inicio');
    const inicio = inicioCfg.length
      ? inicioCfg.map(c => ({ id: idCampoConfig(c), rotulo: c.rotulo, obrigatorio: exigidoAgora(c, inicioCfg, campos, idCampoConfig) && c.tipo !== 'anexo', tipo: c.tipo }))
      : ((await estruturaPipeOrcamento()).find(f => f.faseId === 'inicio')?.campos || []);
    const faltando = inicio.filter(c => c.obrigatorio && c.tipo !== 'id' && !String(campos[c.id] ?? '').replace(/[\[\]"]/g, '').trim());
    if (faltando.length) return res.status(400).json({ erro: `Preencha: ${faltando.map(c => c.rotulo).join(', ')}.` });
    const ins = await query(
      `INSERT INTO pedidos_orcamento (referencia, status, criado_por, pipefy_campos) VALUES ('Card novo', 'entrada', $1, '[]'::jsonb) RETURNING *`,
      [req.usuario.id]);
    await salvarCamposNativos(ins.rows[0], campos);
    await registrarMovimento(ins.rows[0].id, 'criado_manual', {
      para: 'entrada', usuario: req.usuario, descricao: 'Card criado no B-Requisições',
    });
    res.status(201).json({ id: ins.rows[0].id });
  } catch (err) { next(err); }
}

// PATCH /pedidos-orcamento/:id — edita referência/observações
export async function editarPedido(req, res, next) {
  try {
    const { id } = req.params;
    const { referencia, observacoes } = req.body;

    const campos = [];
    const valores = [];
    let idx = 1;
    if (typeof referencia === 'string' && referencia.trim()) { campos.push(`referencia = $${idx++}`); valores.push(referencia.trim()); }
    if (typeof observacoes === 'string') { campos.push(`observacoes = $${idx++}`); valores.push(observacoes); }
    if (campos.length === 0) return res.status(400).json({ erro: 'Nada para atualizar.' });

    campos.push(`atualizado_em = NOW()`);
    valores.push(parseInt(id));
    const result = await query(
      `UPDATE pedidos_orcamento SET ${campos.join(', ')} WHERE id = $${idx} AND status != 'cancelado' RETURNING id`,
      valores
    );
    if (!result.rows[0]) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    await garantirColunas();
    await registrarMovimento(result.rows[0].id, 'editado', {
      usuario: req.usuario, descricao: 'Referência/observações editadas',
      detalhes: { referencia: referencia ?? undefined, observacoes: observacoes ?? undefined },
    });
    res.json({ sucesso: true });
  } catch (err) { next(err); }
}

// DIAGNÓSTICO — GET /pedidos-orcamento/pipefy-pipes
// Lista os pipes da organização Boxer Soldas no Pipefy, com suas fases,
// pra achar o pipe_id de "Orçamento BOXER SOLDAS" e o phase_id de
// "Requisitar peças". Só consulta, não mexe em nada. Admin only.
export async function listarPipesPipefy(req, res, next) {
  try {
    const gql = `
      query {
        organization(id: 327351) {
          name
          pipes {
            id
            name
            phases { id name }
          }
        }
      }
    `;
    const data = await pipefyQuery(gql);
    res.json(data);
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/importar-entrada (admin) — botão "Trazer do Pipefy" da tela Orçamentos.
// Lê só a fase "Entrada" do Pipefy (consulta; o pipe não é alterado) e cria aqui, na coluna
// Entrada, os cards que ainda não existem. Os que já existem não são lidos de novo nem alterados.
let importandoEntrada = null;
export async function importarEntradaPipefy(req, res, next) {
  if (importandoEntrada) return res.status(409).json({ erro: 'Já tem uma importação em andamento. Aguarde alguns segundos.' });
  importandoEntrada = (async () => {
    await garantirColunas();
    const ja = new Set((await query(`SELECT pipefy_card_id FROM pedidos_orcamento WHERE pipefy_card_id IS NOT NULL`)).rows.map(r => String(r.pipefy_card_id)));
    const { cards, faseNome, chamadas, nsExistentes = [] } = await listarCardsEntradaPipefy(ja);
    // NS de entrada preenchida no Pipefy depois que o card já tinha vindo para cá
    let nsAtualizadas = 0;
    for (const { id, ns } of nsExistentes) {
      const r = await query(`UPDATE pedidos_orcamento SET ns_entrada = $1 WHERE pipefy_card_id = $2 AND COALESCE(ns_entrada::text, '') = ''`, [String(ns).slice(0, 100), id]);
      nsAtualizadas += r.rowCount || 0;
    }
    let novos = 0;
    for (const card of cards) {
      const d = extrairDadosOrcamento(card);
      const r = await query(
        `INSERT INTO pedidos_orcamento
           (referencia, pipefy_card_id, pipefy_campos, pipefy_url, pipefy_sincronizado_em, pipefy_fase, status,
            cliente_nome, cliente_cnpj, tecnico, frete_por_conta, entregue_por, ns_entrada, itens, criado_por, created_at)
         VALUES ($1, $2, $3::jsonb, $4, NOW(), $5, 'entrada', $6, $7, $8, $9, $10, $11, $12::jsonb, $13, COALESCE($14::timestamptz, NOW()))
         ON CONFLICT (pipefy_card_id) WHERE pipefy_card_id IS NOT NULL DO NOTHING
         RETURNING id`,
        [(d.cliente_nome || card.titulo || `Card ${card.id}`).slice(0, 255), card.id, JSON.stringify(card.campos), card.url || null,
         faseNome, d.cliente_nome, d.cliente_cnpj, d.tecnico, d.frete_por_conta, d.entregue_por, d.ns_entrada,
         JSON.stringify(d.itens), req.usuario.id, card.criadoEm || null]);
      if (r.rows[0]) {
        novos++;
        await registrarMovimento(r.rows[0].id, 'importado', {
          para: 'entrada', usuario: req.usuario, origem: 'usuario',
          descricao: `Card trazido do Pipefy (fase "${faseNome}") pelo botão "Trazer do Pipefy"`,
          detalhes: { pipefy_card_id: card.id },
        });
        // Tratativa do SAC (formulário inicial): lida uma vez só, agora
        await guardarTratativa(r.rows[0].id, card.id);
      }
    }
    return { sucesso: true, novos, novos_no_pipefy: cards.length, ns_atualizadas: nsAtualizadas, chamadas_pipefy: chamadas };
  })();
  try { res.json(await importandoEntrada); }
  catch (err) { next(err); }
  finally { importandoEntrada = null; }
}

// POST /pedidos-orcamento/sincronizar-pipefy — chamado automaticamente pela tela (ver sincronizarPipefy abaixo)
// Puxa os cards da fase "Requisitar Peças" do pipe "Orçamento BOXER SOLDAS".
// Card novo entra em 'solicitacao'; card já existente só tem título/campos
// atualizados (status no app não é alterado).
// A tela chama a sincronização sozinha a cada ~30s. Várias telas abertas ao mesmo
// tempo compartilham a mesma execução, e um resultado recente (< 20s) é reaproveitado.
let syncEmAndamento = null;
let ultimaSync = { em: 0, resultado: null };
export async function sincronizarPipefy(req, res, next) {
  if (!syncEmAndamento && ultimaSync.resultado && Date.now() - ultimaSync.em < 20000) {
    return res.json({ ...ultimaSync.resultado, reaproveitado: true });
  }
  if (!syncEmAndamento) {
    syncEmAndamento = new Promise((resolve, reject) => {
      const resFalso = {
        json: d => resolve(d),
        status: c => ({ json: d => reject(Object.assign(new Error(d?.erro || 'Erro na sincronização'), { status: c, corpo: d })) }),
      };
      executarSincronizacao(req, resFalso, reject).catch(reject);
    }).then(d => { ultimaSync = { em: Date.now(), resultado: d }; return d; })
      .finally(() => { syncEmAndamento = null; });
  }
  try { res.json(await syncEmAndamento); }
  catch (err) { if (err.corpo) return res.status(err.status).json(err.corpo); next(err); }
}

async function executarSincronizacao(req, res, next) {
  try {
    await garantirColunas();
    // Pipefy desligado: só a parte do Zen (separação concluída -> Separado)
    const cards = PIPEFY_ATIVO ? await listarCardsDaFase() : [];
    let novos = 0, atualizados = 0;

    // Card que voltou pra "Requisitar Peças" depois de cancelado aqui (cancelado
    // já em andamento: separação, aprovado/recusado...) -> volta pra "Solicitado"
    // como um pedido novo, sem os vínculos antigos do Zen. Cancelado ainda em
    // "Solicitado" foi descartado de propósito e continua escondido.
    let reativados = 0;
    if (cards.length) {
      const r = await query(
        `UPDATE pedidos_orcamento
            SET status = 'solicitacao', cancelado_status = NULL,
                zen_pedido_id = NULL, zen_ordem_separacao_id = NULL, zen_romaneio_id = NULL,
                zen_nota_id = NULL, zen_erro = NULL, zen_enviado_em = NULL,
                aprovacao = NULL, pecas_recusadas = NULL, recusadas_retiradas_em = NULL,
                itens_recusados = NULL, atualizado_em = NOW()
          WHERE status = 'cancelado'
            AND COALESCE(cancelado_status, '') <> 'solicitacao'
            AND pipefy_card_id = ANY($1::text[])
          RETURNING id`,
        [cards.map(c => String(c.id))]
      );
      reativados = r.rowCount;
      for (const row of r.rows) {
        await registrarMovimento(row.id, 'reaberto', {
          de: 'cancelado', para: 'solicitacao', usuario: req.usuario, origem: 'sincronizacao',
          descricao: 'Card voltou para "Requisitar Peças" no Pipefy — reaberto como pedido novo',
        });
      }
    }

    // Card já em andamento que voltou pra "Requisitar Peças" com as peças mudadas
    // (alguém reverteu no Pipefy e incluiu/tirou peça) -> marca pra atualizar no Zen
    const assinatura = (itens) => (Array.isArray(itens) ? itens : [])
      .filter(i => i?.codigo).map(i => `${String(i.codigo).trim().toUpperCase()}:${Number(i.quantidade) || 0}`)
      .sort().join('|');
    const existentes = new Map();
    if (cards.length) {
      const ex = await query(
        `SELECT id, pipefy_card_id, status, itens, zen_pedido_id, recusadas_retiradas_em,
                cliente_nome, cliente_cnpj, tecnico, frete_por_conta, entregue_por, ns_entrada
           FROM pedidos_orcamento WHERE pipefy_card_id = ANY($1::text[])`,
        [cards.map(c => String(c.id))]
      );
      for (const row of ex.rows) existentes.set(String(row.pipefy_card_id), row);
    }
    let alterados = 0;

    for (const card of cards) {
      const d = extrairDadosOrcamento(card);
      const antes = existentes.get(String(card.id));
      const pecasMudaram = antes && !antes.recusadas_retiradas_em && assinatura(antes.itens) !== assinatura(d.itens);
      if (pecasMudaram) {
        const listaAntes  = assinatura(antes.itens).replace(/\|/g, ', ') || '—';
        const listaDepois = assinatura(d.itens).replace(/\|/g, ', ') || '—';
        const pendenteZen = antes.zen_pedido_id && ['separando', 'separado', 'aprovado_recusado'].includes(antes.status);
        if (pendenteZen) {
          await query(`UPDATE pedidos_orcamento SET itens_alterados_em = NOW() WHERE id = $1`, [antes.id]);
          alterados++;
        }
        await registrarMovimento(antes.id, 'pecas_alteradas_pipefy', {
          usuario: req.usuario, origem: 'sincronizacao',
          descricao: `Peças alteradas no Pipefy${pendenteZen ? ' — pedido do Zen precisa ser atualizado' : ''}`,
          detalhes: { antes: listaAntes, depois: listaDepois },
        });
      }
      if (antes) {
        const mudou = ['cliente_nome', 'cliente_cnpj', 'tecnico', 'frete_por_conta', 'entregue_por', 'ns_entrada']
          .filter(c => String(antes[c] ?? '') !== String(d[c] ?? ''));
        if (mudou.length) {
          await registrarMovimento(antes.id, 'dados_alterados_pipefy', {
            usuario: req.usuario, origem: 'sincronizacao',
            descricao: `Dados do card alterados no Pipefy: ${mudou.join(', ')}`,
            detalhes: Object.fromEntries(mudou.map(c => [c, { antes: antes[c] ?? null, depois: d[c] ?? null }])),
          });
        }
      }
      const result = await query(
        `INSERT INTO pedidos_orcamento
           (referencia, pipefy_card_id, pipefy_campos, pipefy_url, pipefy_sincronizado_em,
            cliente_nome, cliente_cnpj, tecnico, frete_por_conta, entregue_por, ns_entrada, itens,
            criado_por, created_at)
         VALUES ($1, $2, $3::jsonb, $4, NOW(), $5, $6, $7, $8, $9, $10, $11::jsonb, $12,
                 COALESCE($13::timestamptz, NOW()))
         ON CONFLICT (pipefy_card_id) WHERE pipefy_card_id IS NOT NULL
         DO UPDATE SET referencia      = EXCLUDED.referencia,
                       pipefy_campos   = EXCLUDED.pipefy_campos,
                       pipefy_url      = EXCLUDED.pipefy_url,
                       cliente_nome    = CASE WHEN COALESCE(pedidos_orcamento.nome_manual, false) THEN pedidos_orcamento.cliente_nome ELSE EXCLUDED.cliente_nome END,
                       cliente_cnpj    = EXCLUDED.cliente_cnpj,
                       tecnico         = EXCLUDED.tecnico,
                       frete_por_conta = EXCLUDED.frete_por_conta,
                       entregue_por    = EXCLUDED.entregue_por,
                       ns_entrada      = EXCLUDED.ns_entrada,
                       itens           = CASE WHEN pedidos_orcamento.recusadas_retiradas_em IS NULL
                                              THEN EXCLUDED.itens ELSE pedidos_orcamento.itens END,
                       pipefy_sincronizado_em = NOW()
         RETURNING id, (xmax = 0) AS inserido`,
        [
          (d.cliente_nome || card.titulo || `Card ${card.id}`).slice(0, 255),
          card.id,
          JSON.stringify(card.campos),
          card.url || null,
          d.cliente_nome,
          d.cliente_cnpj,
          d.tecnico,
          d.frete_por_conta,
          d.entregue_por,
          d.ns_entrada,
          JSON.stringify(d.itens),
          req.usuario.id,
          card.criadoEm || null,
        ]
      );
      if (result.rows[0]?.inserido) {
        novos++;
        await registrarMovimento(result.rows[0].id, 'importado', {
          para: 'solicitacao', usuario: req.usuario, origem: 'sincronizacao',
          descricao: `Card importado do Pipefy (${(d.itens || []).length} peça(s))`,
          detalhes: { pipefy_card_id: card.id, pecas: assinatura(d.itens).replace(/\|/g, ', ') },
        });
      } else atualizados++;
    }

    // Cards criados no Pipefy a partir de 27/10/2026 entram aqui em qualquer fase
    // (Entrada, Liberado p/ Orçar, Orçando…), já na coluna da fase atual.
    // Busca os atualizados nos últimos 7 dias (filtro do Pipefy) e importa os que faltam.
    let novosPipe = 0;
    if (PIPEFY_ATIVO) try {
      const desde7 = new Date(Date.now() - 7 * 86400000).toISOString();
      const atualizadosDesde = desde7 > CARDS_NOVOS_DESDE ? desde7 : CARDS_NOVOS_DESDE;
      const recentes = await listarCardsNovosOrcamento(CARDS_NOVOS_DESDE, atualizadosDesde);
      if (recentes.length) {
        const ja = new Set((await query(`SELECT pipefy_card_id FROM pedidos_orcamento WHERE pipefy_card_id = ANY($1::text[])`,
          [recentes.map(c => c.id)])).rows.map(r => String(r.pipefy_card_id)));
        for (const card of recentes) {
          if (ja.has(card.id)) continue;
          const status = FASE_PARA_STATUS[card.faseId];
          if (!status) continue;
          const d = extrairDadosOrcamento(card);
          const r = await query(
            `INSERT INTO pedidos_orcamento
               (referencia, pipefy_card_id, pipefy_campos, pipefy_url, pipefy_sincronizado_em, pipefy_fase, status,
                cliente_nome, cliente_cnpj, tecnico, frete_por_conta, entregue_por, ns_entrada, itens, criado_por, created_at)
             VALUES ($1, $2, $3::jsonb, $4, NOW(), $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, COALESCE($15::timestamptz, NOW()))
             ON CONFLICT (pipefy_card_id) WHERE pipefy_card_id IS NOT NULL DO NOTHING
             RETURNING id`,
            [(d.cliente_nome || card.titulo || `Card ${card.id}`).slice(0, 255), card.id, JSON.stringify(card.campos), card.url || null,
             card.faseNome, status, d.cliente_nome, d.cliente_cnpj, d.tecnico, d.frete_por_conta, d.entregue_por, d.ns_entrada,
             JSON.stringify(d.itens), req.usuario.id, card.criadoEm || null]);
          if (r.rows[0]) {
            novosPipe++;
            await registrarMovimento(r.rows[0].id, 'importado', {
              para: status, usuario: req.usuario, origem: 'sincronizacao',
              descricao: `Card novo importado do Pipefy (fase "${card.faseNome}")`,
              detalhes: { pipefy_card_id: card.id },
            });
          }
        }
      }
    } catch (err) {
      console.error('⚠️ Não consegui buscar os cards novos do Pipefy:', err.message);
    }
    novos += novosPipe;

    // Separando -> Separado: quando a reserva da ordem de separação é finalizada no Zen
    let separados = 0;
    const emSeparacao = await query(
      `SELECT id, zen_ordem_separacao_id, recusadas_retiradas_em FROM pedidos_orcamento
        WHERE status = 'separando' AND zen_ordem_separacao_id IS NOT NULL`
    );
    for (const p of emSeparacao.rows) {
      try {
        const situacao = await consultarOrdemSeparacao(p.zen_ordem_separacao_id);
        if (situacao.separado) {
          // Aprovado Parcial: depois de retirar as recusadas o card volta para separação só
          // para refazer a reserva — terminou, volta direto para Aprovado/Recusado (não
          // passa de novo por Separado / Envio de orçamento / Aguardando aprovação)
          const destino = p.recusadas_retiradas_em ? 'aprovado_recusado' : 'separado';
          const up = await query(
            `UPDATE pedidos_orcamento SET status = $2, atualizado_em = NOW() WHERE id = $1 AND status = 'separando' RETURNING id`,
            [p.id, destino]
          );
          if (up.rowCount) {
            await registrarMovimento(p.id, 'separado_automatico', {
              de: 'separando', para: destino, origem: 'sistema',
              descricao: `Separação concluída no Zen (ordem #${p.zen_ordem_separacao_id}, reserva finalizada)`
                + (destino === 'aprovado_recusado' ? ' — Aprovado Parcial: voltou para Aprovado/Recusado' : ''),
              detalhes: { ordem_separacao: p.zen_ordem_separacao_id },
            });
          }
          separados++;
        }
      } catch (err) {
        console.error(`⚠️ Não consegui consultar a ordem de separação ${p.zen_ordem_separacao_id}:`, err.message);
      }
    }

    // Os cards seguem a fase do Pipefy (mesma visualização nos dois sistemas).
    // Exceções (etapas do Zen):
    //  • Em Separação fica até a separação terminar no Zen quando o Pipefy ainda
    //    está antes da aprovação, ou quando as peças recusadas acabaram de ser
    //    retiradas (volta pra separação e só segue depois de separado de novo);
    //  • Separado fica enquanto o Pipefy estiver em "Requisitar Peças";
    //  • Expedição: card com ordem de separação e sem nota no Zen não vai sozinho
    //    (a nota é criada ao mover pra Expedição aqui) — fica marcado "No Pipefy: Expedição";
    //  • card que voltou de "Não liberado" para Em Separação ignora essa fase.
    let aprovadosRecusados = 0, naoLiberados = 0, movidosPipefy = 0;
    const colunasDoBReq = new Set(((await lerConfigOrcamento().catch(() => null))?.colunas || []).filter(c => !c.sistema).map(c => c.chave));
    const acompanhados = await query(
      `SELECT id, pipefy_card_id, status, aprovacao, nao_liberado_ignorado_em, pipefy_campos,
              recusadas_retiradas_em, zen_ordem_separacao_id, zen_nota_id, pipefy_fase, pecas_recusadas, zen_pedido_id, zen_erro
         FROM pedidos_orcamento
        WHERE pipefy_card_id IS NOT NULL
          AND status NOT IN ('finalizado', 'cancelado', 'sucata')`
    );
    if (PIPEFY_ATIVO && acompanhados.rows.length) {
      try {
        const situacao = await buscarSituacaoCards(acompanhados.rows.map(p => p.pipefy_card_id));
        for (const p of acompanhados.rows) {
          const s = situacao.get(String(p.pipefy_card_id));
          if (!s) continue;
          // Todos os campos preenchidos do card (todas as fases) — mantém os
          // registros conectados que já tinham sido lidos (ex.: cadastro do cliente)
          const novosCampos = s.campos?.length ? (() => {
            const antigos = new Map((Array.isArray(p.pipefy_campos) ? p.pipefy_campos : []).filter(c => c?.id).map(c => [c.id, c]));
            return s.campos.map(c => (antigos.get(c.id)?.conectados ? { ...c, conectados: antigos.get(c.id).conectados } : c));
          })() : null;
          await query(
            `UPDATE pedidos_orcamento SET pipefy_campos = COALESCE($1::jsonb, pipefy_campos), pipefy_fase = $2, pipefy_sincronizado_em = NOW() WHERE id = $3`,
            [novosCampos ? JSON.stringify(novosCampos) : null, s.faseNome || null, p.id]);
          // Dados do card (peças, técnico, NS, entregue por…) acompanham os campos do
          // Pipefy em qualquer fase. Ex.: card importado em "Orçando" (ainda sem
          // peças) que depois foi para "Requisitar Peças" com as peças preenchidas.
          // As peças só são trocadas aqui enquanto o card não tem pedido no Zen
          // (depois disso a troca passa pelo aviso de "peças alteradas").
          if (novosCampos) try {
            const d = extrairDadosOrcamento({ campos: novosCampos, titulo: null });
            await query(
              `UPDATE pedidos_orcamento
                  SET cliente_nome    = CASE WHEN COALESCE(nome_manual, false) THEN cliente_nome ELSE COALESCE($1, cliente_nome) END,
                      referencia      = COALESCE($9, referencia),
                      cliente_cnpj    = COALESCE($2, cliente_cnpj),
                      tecnico         = COALESCE($3, tecnico),
                      frete_por_conta = COALESCE($4, frete_por_conta),
                      entregue_por    = COALESCE($5, entregue_por),
                      ns_entrada      = COALESCE($6, ns_entrada),
                      itens = CASE WHEN zen_pedido_id IS NULL AND recusadas_retiradas_em IS NULL THEN $7::jsonb ELSE itens END
                WHERE id = $8`,
              [d.cliente_nome ? d.cliente_nome.slice(0, 255) : null, d.cliente_cnpj || null, d.tecnico || null,
               d.frete_por_conta || null, d.entregue_por || null, d.ns_entrada || null, JSON.stringify(d.itens || []), p.id,
               d.cliente_nome ? d.cliente_nome.slice(0, 255) : null]);
          } catch (e) { console.error(`⚠️ Não consegui atualizar os dados do card ${p.pipefy_card_id}:`, e.message); }

          // Aprovação e "Peças Recusadas" acompanham o Pipefy em qualquer fase
          // (o card pode ter sido corrigido depois de sair de Aprovado/Recusado),
          // até as recusadas serem retiradas do pedido no Zen.
          if (s.aprovacao && !p.recusadas_retiradas_em
              && (s.aprovacao !== p.aprovacao || (s.pecasRecusadas || null) !== (p.pecas_recusadas || null))) {
            await query(`UPDATE pedidos_orcamento SET aprovacao = $1, pecas_recusadas = $2 WHERE id = $3 AND recusadas_retiradas_em IS NULL`,
              [s.aprovacao, s.pecasRecusadas || null, p.id]);
            p.aprovacao = s.aprovacao;
          }

          const alvo = FASE_PARA_STATUS[s.faseId];
          if (!alvo) continue;
          // Card numa coluna criada no B-Requisições: só sai dela quando a fase mudar no Pipefy
          if (colunasDoBReq.has(p.status) && (s.faseNome || null) === (p.pipefy_fase || null)) continue;
          // Em Separação nunca segue o Pipefy: espera a separação terminar no Zen (vira Separado)
          // e só então acompanha a fase do Pipefy (ex.: Envio de orçamento)
          if (p.status === 'separando') continue;
          if (p.status === 'separado' && alvo === 'solicitacao') continue;
          if (alvo === 'nao_liberado' && p.nao_liberado_ignorado_em) continue;
          // Chegou em Concluído - Não Liberado (ou Expedição) no Pipefy: fecha o romaneio e cria a nota no Zen.
          // Se o Zen falhar, o card fica onde está com o erro e tenta de novo na próxima sincronização.
          let fimZen = null;
          if (precisaFinalizarZen(p, alvo)) {
            try { fimZen = await finalizarNoZen(p, alvo, req.usuario, 'sincronizacao'); }
            catch { continue; }
          }

          if (alvo === 'solicitacao' && ANTES_DE_REQUISITAR.includes(p.status)) {
            if (await enviarParaSeparacaoAuto(p.id, req.usuario)) movidosPipefy++;
            continue;
          }

          if (alvo === 'aprovado_recusado') {
            // Aprovação (Aprovado / Aprovado Parcial / Recusado) e "Peças Recusadas"
            await query(
              `UPDATE pedidos_orcamento
                  SET status = 'aprovado_recusado',
                      aprovacao = COALESCE($1, aprovacao),
                      pecas_recusadas = CASE WHEN recusadas_retiradas_em IS NULL THEN $2 ELSE pecas_recusadas END,
                      atualizado_em = CASE WHEN status <> 'aprovado_recusado' THEN NOW() ELSE atualizado_em END
                WHERE id = $3`,
              [s.aprovacao, s.pecasRecusadas, p.id]
            );
            if (p.status !== 'aprovado_recusado') {
              await registrarMovimento(p.id, 'aprovacao_pipefy', {
                de: p.status, para: 'aprovado_recusado', origem: 'sincronizacao', usuario: req.usuario,
                descricao: `Card chegou em "Aprovado/Recusado" no Pipefy${s.aprovacao ? ` — ${s.aprovacao}` : ''}`,
                detalhes: { aprovacao: s.aprovacao || null, pecas_recusadas: s.pecasRecusadas || null },
              });
              aprovadosRecusados++;
            } else if (s.aprovacao && s.aprovacao !== p.aprovacao) {
              await registrarMovimento(p.id, 'aprovacao_pipefy', {
                de: p.status, para: p.status, origem: 'sincronizacao', usuario: req.usuario,
                descricao: `Aprovação definida no Pipefy: ${s.aprovacao}`,
                detalhes: { aprovacao: s.aprovacao, pecas_recusadas: s.pecasRecusadas || null },
              });
            }
            continue;
          }
          if (alvo === p.status) continue;
          if (alvo === 'nao_liberado') {
            // Mantém a aprovação (Aprovado/Parcial/Recusado): "Não liberado" é só a fase
            await query(`UPDATE pedidos_orcamento SET status = 'nao_liberado', atualizado_em = NOW() WHERE id = $1`, [p.id]);
            naoLiberados++;
          } else {
            await query(`UPDATE pedidos_orcamento SET status = $1, atualizado_em = NOW() WHERE id = $2`, [alvo, p.id]);
          }
          movidosPipefy++;
          await registrarMovimento(p.id, 'fase_pipefy', {
            de: p.status, para: alvo, origem: 'sincronizacao', usuario: req.usuario,
            descricao: `Card movido no Pipefy para "${s.faseNome || NOME_STATUS[alvo]}"`
              + (fimZen ? ` — romaneio #${fimZen.romaneioId} fechado e nota fiscal #${fimZen.notaId} criada no Zen` : ''),
            detalhes: fimZen ? { romaneio: fimZen.romaneioId, nota: fimZen.notaId } : null,
          });
          {
            const nomeAlvo = ((await lerConfigOrcamento().catch(() => null))?.colunas || []).find(c => c.chave === alvo)?.nome || NOME_STATUS[alvo];
            if (ehLiberacaoFaturamentoOrc(nomeAlvo)) await liberarFaturamentoOrcamento(p.id, req.usuario); // movido pelo Pipefy: não copia para outras telas
          }
        }
      } catch (err) {
        console.error('⚠️ Não consegui consultar a fase dos cards no Pipefy:', err.message);
      }
    }

    // Sincronização automática (a cada ~30s): só registra no relatório quando algo mudou
    if (novos + reativados + alterados + separados + aprovadosRecusados + naoLiberados + movidosPipefy > 0) await registrarMovimento(null, 'sincronizacao', {
      usuario: req.usuario, origem: 'sincronizacao',
      descricao: `Sincronização (Pipefy/Zen): ${cards.length} card(s) em "Requisitar Peças" — ${novos} novo(s), ${reativados} reaberto(s), ${alterados} com peças alteradas, ${separados} separado(s), ${aprovadosRecusados} em Aprovado/Recusado, ${naoLiberados} não liberado(s), ${movidosPipefy} movido(s) conforme o Pipefy`,
      detalhes: { total: cards.length, novos, atualizados, reativados, alterados, separados, aprovadosRecusados, naoLiberados, movidosPipefy },
    });
    res.json({ total: cards.length, novos, atualizados, reativados, alterados, separados, aprovadosRecusados, naoLiberados, movidosPipefy });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/atualizar-itens-zen
// Peças do card mudaram no Pipefy depois do pedido já estar no Zen: desfaz a
// ordem de separação, acerta os itens do pedido de venda (inclui, tira e corrige
// quantidade), aprova de novo e gera nova ordem. O card volta pra "Em Separação".
export async function atualizarItensZen(req, res, next) {
  try {
    await garantirColunas();
    const atual = await query(
      `SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`,
      [parseInt(req.params.id)]
    );
    const pedido = atual.rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Pedido ainda não foi criado no Zen.' });
    if (!['separando', 'separado', 'aprovado_recusado'].includes(pedido.status)) {
      return res.status(400).json({ erro: 'Só dá pra atualizar as peças de pedidos em Em Separação, Separado ou Aprovado/Recusado.' });
    }

    let r;
    try {
      r = await atualizarItensPedidoZen(pedido);
    } catch (err) {
      console.error(`❌ ZenERP atualizar itens #${pedido.id}:`, err.message);
      await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`,
        [err.message.slice(0, 1000), pedido.id]);
      await registrarMovimento(pedido.id, 'erro_zen', {
        de: pedido.status, usuario: req.usuario, detalhes: { acao: 'atualizar_pecas' },
        descricao: `Falha ao atualizar as peças no Zen: ${err.message.slice(0, 500)}`,
      });
      return res.status(502).json({ erro: `Não foi possível atualizar as peças no ZenERP: ${err.message}` });
    }

    if (r.semAlteracao) {
      await query(`UPDATE pedidos_orcamento SET itens_alterados_em = NULL, zen_erro = NULL WHERE id = $1`, [pedido.id]);
      await registrarMovimento(pedido.id, 'pecas_conferidas_zen', {
        de: pedido.status, para: pedido.status, usuario: req.usuario,
        descricao: `Peças conferidas: pedido #${pedido.zen_pedido_id} no Zen já estava igual ao card`,
      });
      return res.json({ sucesso: true, sem_alteracao: true });
    }

    await query(
      `UPDATE pedidos_orcamento
          SET zen_ordem_separacao_id = $1, zen_romaneio_id = NULL, zen_nota_id = NULL, zen_erro = NULL,
              itens_alterados_em = NULL, aprovacao = NULL, pecas_recusadas = NULL,
              status = 'separando', atualizado_em = NOW()
        WHERE id = $2`,
      [r.ordemSeparacaoId, pedido.id]
    );
    {
      const partes = [];
      if (r.adicionados?.length) partes.push(`incluídas ${r.adicionados.join(', ')}`);
      if (r.alterados?.length)   partes.push(`quantidade corrigida ${r.alterados.join(', ')}`);
      if (r.removidos?.length)   partes.push(`retiradas ${r.removidos.join(', ')}`);
      await registrarMovimento(pedido.id, 'pecas_atualizadas_zen', {
        de: pedido.status, para: 'separando', usuario: req.usuario,
        descricao: `Peças do pedido #${pedido.zen_pedido_id} atualizadas no Zen (${partes.join('; ')}) — nova ordem de separação #${r.ordemSeparacaoId}`,
        detalhes: { adicionados: r.adicionados, alterados: r.alterados, removidos: r.removidos,
                    ordem_anterior: pedido.zen_ordem_separacao_id, ordem_nova: r.ordemSeparacaoId },
      });
    }
    res.json({
      sucesso: true,
      zen_ordem_separacao_id: r.ordemSeparacaoId,
      adicionados: r.adicionados, removidos: r.removidos, alterados: r.alterados,
    });
  } catch (err) { next(err); }
}

// ── Adicionar peças no orçamento (27/11/2026) ─────────────────
// Campos do card "Adicionar peças no orçamento" (Sim/Não) e "Código das Peças"
// (ex.: 701598,401111). O botão "Adicionar peças no Zen" faz o contrário das
// peças recusadas: desfaz a ordem de separação, inclui as peças no pedido de
// venda (preço da base de peças), aprova de novo, gera nova ordem de separação
// e o card volta para "Em Separação". Código repetido = mais 1 unidade.
// As peças acrescentadas ficam em itens_adicionados e são somadas às peças
// dos campos sempre que o card é editado (não somem numa edição depois).
function somarItensAdicionados(itens, adicionados) {
  const lista = (Array.isArray(itens) ? itens : []).map(i => ({ ...i }));
  for (const a of Array.isArray(adicionados) ? adicionados : []) {
    const cod = String(a.codigo || '').trim().toUpperCase();
    const ja = lista.find(i => String(i.codigo || '').trim().toUpperCase() === cod);
    if (ja) ja.quantidade = (Number(ja.quantidade) || 0) + (Number(a.quantidade) || 0);
    else lista.push({ ...a });
  }
  return lista;
}

async function camposAdicionarPecas(pedido) {
  const cfg = await lerConfigOrcamento().catch(() => null);
  const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const ed = pedido.campos_editados || {};
  const pf = Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [];
  const valor = (re) => {
    for (const c of (cfg?.campos || []).filter(x => x.ativo !== false && re.test(norm(x.rotulo)))) {
      const id = idCampoConfig(c);
      const v = id in ed ? ed[id] : pf.find(x => x?.id === id)?.valor;
      if (v != null && String(v).trim() !== '') return String(v);
    }
    return '';
  };
  return { quer: /^sim/i.test(valor(/^adicionar pecas/).trim()), texto: valor(/^codigos? das pecas/) };
}

// Código -> quantidade (repetido soma), na ordem digitada
function contarCodigos(texto) {
  const m = new Map();
  for (const c of String(texto || '').split(/[\s,;|/]+/).map(x => x.trim().toUpperCase()).filter(Boolean)) m.set(c, (m.get(c) || 0) + 1);
  return m;
}

// POST /pedidos-orcamento/:id/adicionar-pecas
export async function adicionarPecas(req, res, next) {
  try {
    await garantirColunas();
    const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Pedido sem pedido de venda no Zen.' });
    if (pedido.zen_nota_id) return res.status(400).json({ erro: 'Este pedido já tem nota fiscal — não dá mais pra acrescentar peças.' });

    const { quer, texto } = await camposAdicionarPecas(pedido);
    if (!quer) return res.status(400).json({ erro: 'Marque "Adicionar peças no orçamento" = Sim no card.' });
    const pedidos = contarCodigos(texto);
    if (!pedidos.size) return res.status(400).json({ erro: 'Preencha "Código das Peças" no card (ex.: 701598,401111).' });
    const ultimo = (await query(
      `SELECT detalhes->>'texto' AS texto FROM pedidos_orcamento_movimentos WHERE pedido_id = $1 AND tipo = 'pecas_adicionadas' ORDER BY criado_em DESC LIMIT 1`,
      [pedido.id])).rows[0];
    if (ultimo && String(ultimo.texto || '').trim() === texto.trim()) {
      return res.status(400).json({ erro: `Estas peças (${texto}) já foram adicionadas. Para acrescentar outras, troque o "Código das Peças".` });
    }

    // Preço e descrição: base de peças usada nos campos "Peça N" do card
    const baseId = (await query(`SELECT lista FROM orc_campos WHERE ativo AND tipo = 'registro' AND lista ~ '^[0-9]+$' AND rotulo ~* '^pe[cç]a\\s*\\d' ORDER BY ordem, id LIMIT 1`)).rows[0]?.lista;
    const novos = [];
    const semBase = [];
    for (const [codigo, qtd] of pedidos) {
      const reg = baseId ? (await query(
        `SELECT descricao, valor FROM bx_base_registros WHERE base_id = $1 AND ativo AND descricao ~* $2 ORDER BY id LIMIT 1`,
        [Number(baseId), `^\\s*${codigo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*-`])).rows[0] : null;
      if (!reg) { semBase.push(codigo); continue; }
      const m = String(reg.descricao).match(/^\s*[^-]+-\s*(.*)$/s);
      novos.push({ codigo, descricao: m ? m[1].trim() : reg.descricao, quantidade: qtd, valor_unitario: reg.valor == null ? null : Number(reg.valor) });
    }
    if (semBase.length) {
      return res.status(400).json({ erro: `Peça(s) ${semBase.join(', ')} não encontrada(s) na base de peças (preço). Cadastre na base e tente de novo.` });
    }

    const itensNovos = somarItensAdicionados(pedido.itens, novos);
    let r;
    try {
      r = await atualizarItensPedidoZen({ ...pedido, itens: itensNovos });
    } catch (err) {
      console.error(`❌ ZenERP adicionar peças #${pedido.id}:`, err.message);
      await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`, [err.message.slice(0, 1000), pedido.id]);
      await registrarMovimento(pedido.id, 'erro_zen', {
        de: pedido.status, usuario: req.usuario, detalhes: { acao: 'adicionar_pecas', texto },
        descricao: `Falha ao adicionar as peças no Zen: ${err.message.slice(0, 500)}`,
      });
      return res.status(502).json({ erro: `Não foi possível adicionar as peças no ZenERP: ${err.message}` });
    }

    await query(
      `UPDATE pedidos_orcamento
          SET itens = $1::jsonb, itens_adicionados = $2::jsonb, zen_ordem_separacao_id = COALESCE($3, zen_ordem_separacao_id),
              zen_romaneio_id = NULL, zen_erro = NULL, itens_alterados_em = NULL,
              status = 'separando', atualizado_em = NOW()
        WHERE id = $4`,
      [JSON.stringify(itensNovos), JSON.stringify(somarItensAdicionados(pedido.itens_adicionados, novos)), r.ordemSeparacaoId || null, pedido.id]
    );
    const resumo = novos.map(n => `${n.codigo}${n.quantidade > 1 ? ` x${n.quantidade}` : ''}`).join(', ');
    await registrarMovimento(pedido.id, 'pecas_adicionadas', {
      de: pedido.status, para: 'separando', usuario: req.usuario,
      descricao: `Peças adicionadas ao pedido #${pedido.zen_pedido_id}: ${resumo} — nova ordem de separação #${r.ordemSeparacaoId || '—'}`,
      detalhes: { texto, pecas: novos, ordem_nova: r.ordemSeparacaoId || null },
    });
    res.json({ sucesso: true, adicionadas: novos, zen_ordem_separacao_id: r.ordemSeparacaoId || null });
  } catch (err) { next(err); }
}

// ── Alterar forma de pagamento (28/11/2026) ───────────────────
// Campo "Forma de pagamento" do card (fase Aguardando aprovação). Quando é faturado
// ("Faturado 7dd", "Faturamento - 28Dias", "Faturamento 14dd"), o prazo vai para o
// pedido de venda no Zen (paymentMethods). O Zen só deixa mudar em preparação: o botão
// desfaz a ordem de separação, volta o pedido, grava o prazo e refaz tudo sozinho
// (prepara, aprova, nova ordem de separação). O card NÃO muda de fase.
function prazoDaFormaPagamento(texto) {
  const t = String(texto || '');
  if (!/fatur/i.test(t)) return null;
  const m = t.match(/(\d+)\s*(dd|d\b|dias?)/i) || t.match(/(\d+)/);
  return m ? String(Number(m[1])) : null;
}

async function formaPagamentoDoCard(pedido) {
  const cfg = await lerConfigOrcamento().catch(() => null);
  const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const ed = pedido.campos_editados || {};
  const pf = Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [];
  const texto = (v) => {
    if (v == null) return '';
    if (Array.isArray(v)) return v.map(texto).filter(Boolean).join(', ');
    if (typeof v === 'object') return v.descricao || v.titulo || v.nome || '';
    const s = String(v).trim();
    if (s.startsWith('{') || s.startsWith('[')) { try { return texto(JSON.parse(s)); } catch { /* texto */ } }
    return s;
  };
  for (const c of (cfg?.campos || []).filter(x => x.ativo !== false && /^forma de pagamento/.test(norm(x.rotulo)))) {
    const id = idCampoConfig(c);
    const v = texto(id in ed ? ed[id] : pf.find(x => x?.id === id)?.valor);
    if (v) return v;
  }
  return '';
}

// POST /pedidos-orcamento/:id/alterar-forma-pagamento
export async function alterarFormaPagamento(req, res, next) {
  try {
    // Só quem o admin liberou no cadastro (botão "Alterar forma de pagamento no Zen")
    if (!temBotao(req.usuario, 'orc_forma_pagamento')) return res.status(403).json({ erro: 'Você não tem acesso ao botão "Alterar forma de pagamento".' });
    await garantirColunas();
    const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Pedido sem pedido de venda no Zen.' });
    if (pedido.zen_nota_id) return res.status(400).json({ erro: 'Este pedido já tem nota fiscal — não dá mais pra mudar a forma de pagamento.' });
    const forma = await formaPagamentoDoCard(pedido);
    if (!forma) return res.status(400).json({ erro: 'Preencha a "Forma de pagamento" no card.' });
    const prazo = prazoDaFormaPagamento(forma);
    if (!prazo) return res.status(400).json({ erro: `A forma de pagamento "${forma}" não é faturada — não precisa mudar o pedido no Zen.` });

    let r;
    try {
      r = await alterarPrazoPedidoZen(pedido, prazo);
    } catch (err) {
      console.error(`❌ ZenERP alterar forma de pagamento #${pedido.id}:`, err.message);
      await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`, [err.message.slice(0, 1000), pedido.id]);
      await registrarMovimento(pedido.id, 'erro_zen', {
        de: pedido.status, usuario: req.usuario, detalhes: { acao: 'alterar_forma_pagamento', forma, prazo },
        descricao: `Falha ao alterar a forma de pagamento no Zen: ${err.message.slice(0, 500)}`,
      });
      return res.status(502).json({ erro: `Não foi possível alterar a forma de pagamento no ZenERP: ${err.message}` });
    }
    await query(
      `UPDATE pedidos_orcamento
          SET prazo_pagamento_zen = $1, zen_ordem_separacao_id = COALESCE($2, zen_ordem_separacao_id),
              zen_romaneio_id = CASE WHEN $3 THEN zen_romaneio_id ELSE NULL END, zen_erro = NULL,
              separacao_pendente_zen = CASE WHEN $3 THEN separacao_pendente_zen ELSE $5 END, atualizado_em = NOW()
        WHERE id = $4`,
      [prazo, r.ordemSeparacaoId || null, !!r.semAlteracao, pedido.id, (!!r.refeito && (!!r.refeito.erro || (r.refeito.faltas || []).length > 0 || r.refeito.finalizada === false))]
    );
    await registrarMovimento(pedido.id, 'forma_pagamento_alterada', {
      de: pedido.status, para: pedido.status, usuario: req.usuario,
      descricao: r.semAlteracao
        ? `Forma de pagamento "${forma}": o pedido #${pedido.zen_pedido_id} já estava com prazo ${prazo} dias no Zen`
        : `Forma de pagamento "${forma}" (prazo ${prazo} dias) gravada no pedido #${pedido.zen_pedido_id} — nova ordem de separação #${r.ordemSeparacaoId || '—'}`
          + (r.refeito?.erro ? ` · separação NÃO refeita: ${r.refeito.erro}`
            : r.refeito ? ` · separação refeita: ${r.refeito.alocadas} un. alocadas${r.refeito.finalizada ? ', reserva finalizada' : ''}${r.refeito.faltas.length ? `; faltou: ${r.refeito.faltas.join(', ')}` : ''}` : ''),
      detalhes: { forma, prazo, ordem_anterior: r.ordemCancelada || null, ordem_nova: r.ordemSeparacaoId || null, separacao: r.refeito || null },
    });
    res.json({ sucesso: true, forma, prazo, sem_alteracao: !!r.semAlteracao, zen_ordem_separacao_id: r.ordemSeparacaoId || null, separacao: r.refeito || null });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/desconto-zen  { valor }  (08/12/2026, pedido do Dhiefferton)
// Desconto TOTAL (R$) dividido entre todas as peças do pedido de venda no Zen, proporcional
// ao valor de cada uma. Fase Aguardando aprovação; liberado para todos os colaboradores.
// valor 0 tira o desconto. O card NÃO muda de fase; a separação é refeita sozinha.
export async function descontoZen(req, res, next) {
  try {
    await garantirColunas();
    const valor = Math.round(Number(String(req.body?.valor ?? '').replace(',', '.')) * 100) / 100;
    if (!Number.isFinite(valor) || valor < 0) return res.status(400).json({ erro: 'Informe o valor total do desconto em R$ (0 para tirar o desconto).' });
    const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (pedido.status !== 'aguardando_aprovacao') return res.status(400).json({ erro: 'O desconto é dado na coluna "Aguardando aprovação".' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Pedido sem pedido de venda no Zen.' });
    if (pedido.zen_nota_id) return res.status(400).json({ erro: 'Este pedido já tem nota fiscal — não dá mais pra dar desconto.' });

    let r;
    try {
      r = await aplicarDescontoPedidoZen(pedido, valor);
    } catch (err) {
      console.error(`❌ ZenERP desconto #${pedido.id}:`, err.message);
      const antesDeMexer = /precisa ser menor|sem peças|inválido|cancelado/.test(err.message);
      if (!antesDeMexer) {
        await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`, [err.message.slice(0, 1000), pedido.id]);
        await registrarMovimento(pedido.id, 'erro_zen', {
          de: pedido.status, usuario: req.usuario, detalhes: { acao: 'desconto', valor },
          descricao: `Falha ao dar desconto no Zen: ${err.message.slice(0, 500)}`,
        });
      }
      return res.status(antesDeMexer ? 400 : 502).json({ erro: antesDeMexer ? err.message : `Não foi possível dar o desconto no ZenERP: ${err.message}` });
    }
    await query(
      `UPDATE pedidos_orcamento
          SET desconto_total = $1, desconto_em = NOW(), desconto_por = $2,
              zen_ordem_separacao_id = COALESCE($3, zen_ordem_separacao_id),
              zen_romaneio_id = CASE WHEN $4 THEN zen_romaneio_id ELSE NULL END, zen_erro = NULL,
              separacao_pendente_zen = CASE WHEN $4 THEN separacao_pendente_zen ELSE $6 END, atualizado_em = NOW()
        WHERE id = $5`,
      [r.desconto, req.usuario?.nome || null, r.ordemSeparacaoId || null, !!r.semAlteracao, pedido.id, (!!r.refeito && (!!r.refeito.erro || (r.refeito.faltas || []).length > 0 || r.refeito.finalizada === false))]
    );
    const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    await registrarMovimento(pedido.id, 'desconto_zen', {
      de: pedido.status, para: pedido.status, usuario: req.usuario,
      descricao: r.semAlteracao
        ? `Desconto de ${brl(r.desconto)}: o pedido #${pedido.zen_pedido_id} já estava com esse desconto no Zen`
        : `Desconto total de ${brl(r.desconto)} no pedido #${pedido.zen_pedido_id} (peças ${brl(r.totalPecas)}), dividido entre ${r.itens.length} peça(s) — nova ordem de separação #${r.ordemSeparacaoId || '—'}`
          + (r.refeito?.erro ? ` · separação NÃO refeita: ${r.refeito.erro}`
            : r.refeito ? ` · separação refeita: ${r.refeito.alocadas} un. alocadas${r.refeito.finalizada ? ', reserva finalizada' : ''}${r.refeito.faltas.length ? `; faltou: ${r.refeito.faltas.join(', ')}` : ''}` : ''),
      detalhes: { valor, desconto: r.desconto, total_pecas: r.totalPecas, total_com_desconto: r.totalComDesconto || null, itens: r.itens || null,
        ordem_anterior: r.ordemCancelada || null, ordem_nova: r.ordemSeparacaoId || null, separacao: r.refeito || null },
    });
    res.json({ sucesso: true, sem_alteracao: !!r.semAlteracao, desconto: r.desconto, total_pecas: r.totalPecas,
      total_com_desconto: r.totalComDesconto || null, itens: r.itens || [], zen_ordem_separacao_id: r.ordemSeparacaoId || null, separacao: r.refeito || null });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/sem-custo-zen  (18/12/2026, pedido do Dhiefferton)
// "Orçamento sem custo?" = Sim: o pedido de venda vira BAIXA DE ESTOQUE no Zen (CFOP 5.927), com a
// observação do card na observação do pedido, e é finalizado de novo (ordem, separação e nota).
// Liberado para todos os colaboradores. O card não muda de fase.
const semAcentoRot = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export async function semCustoZen(req, res, next) {
  try {
    await garantirColunas();
    await query(`ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS sem_custo_zen_em TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS sem_custo_zen_por TEXT`).catch(() => {});
    const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Pedido sem pedido de venda no Zen.' });
    // Valores do card: "Orçamento sem custo?" e a "Observação" (de preferência a da mesma coluna)
    const cfg = await lerConfigOrcamento().catch(() => null);
    const valores = { ...Object.fromEntries((Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).filter(c => c?.id).map(c => [c.id, c.valor])),
      ...(pedido.campos_editados && typeof pedido.campos_editados === 'object' ? pedido.campos_editados : {}) };
    const texto = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).replace(/^\[|\]$/g, '').replace(/^"|"$/g, '').trim();
    const campos = cfg?.campos || [];
    const campoSemCusto = campos.find(c => /sem custo/.test(semAcentoRot(c.rotulo)));
    if (!campoSemCusto || !/^sim\b/i.test(texto(valores[idCampoConfig(campoSemCusto)]))) {
      return res.status(400).json({ erro: 'Marque "Orçamento sem custo?" como Sim (e salve o card) antes de usar o botão.' });
    }
    const obsCampos = campos.filter(c => /^observac/.test(semAcentoRot(c.rotulo)) && texto(valores[idCampoConfig(c)]));
    obsCampos.sort((a, b) => (b.coluna === campoSemCusto.coluna) - (a.coluna === campoSemCusto.coluna));
    const observacao = obsCampos.length ? texto(valores[idCampoConfig(obsCampos[0])]) : '';

    let r;
    try {
      r = await converterSemCustoZen(pedido, observacao);
    } catch (err) {
      console.error(`❌ ZenERP sem custo #${pedido.id}:`, err.message);
      await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`, [err.message.slice(0, 1000), pedido.id]);
      await registrarMovimento(pedido.id, 'erro_zen', {
        de: pedido.status, usuario: req.usuario, detalhes: { acao: 'sem_custo' },
        descricao: `Falha ao trocar o pedido para baixa de estoque (sem custo): ${err.message.slice(0, 500)}`,
      });
      return res.status(502).json({ erro: `Não foi possível trocar o pedido para baixa de estoque no ZenERP: ${err.message}` });
    }
    const separacaoPendente = !!r.refeito && (!!r.refeito.erro || (r.refeito.faltas || []).length > 0 || r.refeito.finalizada === false);
    await query(
      `UPDATE pedidos_orcamento
          SET sem_custo_zen_em = NOW(), sem_custo_zen_por = $1,
              zen_ordem_separacao_id = COALESCE($2, zen_ordem_separacao_id),
              zen_romaneio_id = CASE WHEN $6 THEN zen_romaneio_id ELSE $3 END,
              zen_nota_id = CASE WHEN $6 THEN zen_nota_id ELSE $4 END,
              zen_erro = NULL, separacao_pendente_zen = CASE WHEN $6 THEN separacao_pendente_zen ELSE $7 END, atualizado_em = NOW()
        WHERE id = $5`,
      [req.usuario?.nome || null, r.ordemSeparacaoId || null, r.romaneioId || null, r.notaId || null, pedido.id, !!r.jaConvertido, separacaoPendente]
    );
    await registrarMovimento(pedido.id, 'sem_custo_zen', {
      de: pedido.status, para: pedido.status, usuario: req.usuario,
      descricao: r.jaConvertido
        ? `Orçamento sem custo: o pedido #${pedido.zen_pedido_id} já estava como baixa de estoque, com nota #${r.notaId}`
        : `Orçamento sem custo: pedido #${pedido.zen_pedido_id} trocado para BAIXA DE ESTOQUE — ${r.passos.join(' · ')}`
          + (r.refeito?.faltas?.length ? ` · faltou alocar: ${r.refeito.faltas.join(', ')}` : '')
          + (r.avisoNota ? ` · atenção: ${r.avisoNota}` : ''),
      detalhes: { observacao: r.observacao || null, ordem_anterior: r.ordemCancelada || null, ordem_nova: r.ordemSeparacaoId || null,
        nota_nova: r.notaId || null, separacao: r.refeito || null, aviso: r.avisoNota || null },
    });
    res.json({ sucesso: true, ja_convertido: !!r.jaConvertido, zen_ordem_separacao_id: r.ordemSeparacaoId || null,
      zen_nota_id: r.notaId || null, separacao: r.refeito || null, aviso: r.avisoNota || null, passos: r.passos || [] });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/finalizar-separacao-zen  (08/12/2026)
// A ordem nova (depois do desconto / forma de pagamento) ficou sem separação no Zen: aloca
// estoque livre de cada peça do pedido na reserva da ordem atual e finaliza a reserva.
export async function finalizarSeparacaoZen(req, res, next) {
  try {
    await garantirColunas();
    const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Pedido sem pedido de venda no Zen.' });
    if (pedido.zen_nota_id) return res.status(400).json({ erro: 'Este pedido já tem nota fiscal.' });
    let r;
    try { r = await finalizarSeparacaoPeloPedidoZen(pedido); }
    catch (err) {
      await registrarMovimento(pedido.id, 'erro_zen', { de: pedido.status, usuario: req.usuario, detalhes: { acao: 'finalizar_separacao' },
        descricao: `Falha ao finalizar a separação no Zen: ${err.message.slice(0, 500)}` });
      return res.status(502).json({ erro: `Não foi possível finalizar a separação no ZenERP: ${err.message}` });
    }
    const ok = !!r.finalizada && !(r.faltas || []).length;
    await query(`UPDATE pedidos_orcamento SET separacao_pendente_zen = $1, zen_ordem_separacao_id = COALESCE($2, zen_ordem_separacao_id), atualizado_em = NOW() WHERE id = $3`,
      [!ok, r.ordemSeparacaoId || null, pedido.id]);
    await registrarMovimento(pedido.id, 'separacao_zen', {
      de: pedido.status, para: pedido.status, usuario: req.usuario,
      descricao: r.jaFinalizada ? `Ordem de separação #${r.ordemSeparacaoId} já estava finalizada no Zen`
        : `Separação da ordem #${r.ordemSeparacaoId} no Zen: ${r.alocadas} un. alocadas${r.finalizada ? ', reserva finalizada' : ''}${(r.faltas || []).length ? `; faltou: ${r.faltas.join(', ')}` : ''}`,
      detalhes: { ordem: r.ordemSeparacaoId, separacao: r },
    });
    res.json({ sucesso: ok, ...r });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/retirar-recusadas — Aprovado Parcial
// Cancela a ordem de separação no Zen, tira as peças do campo "Peças Recusadas"
// do pedido de venda, aprova de novo e gera uma nova ordem de separação.
// O card volta pra "Em Separação".
// Colunas em que ainda não dá para retirar peças recusadas (antes de separar / encerrado)
const FASES_SEM_RETIRAR = ['entrada', 'divergencia_entrada', 'liberado_orcar', 'orcando', 'solicitacao', 'separando', 'finalizado', 'sucata', 'cancelado'];
export async function retirarRecusadas(req, res, next) {
  try {
    await garantirColunas();
    const atual = await query(
      `SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`,
      [parseInt(req.params.id)]
    );
    const pedido = atual.rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    // 30/11/2026: vale em qualquer coluna depois da separação (inclusive Aguardando aprovação e as colunas
    // criadas aqui, ex.: Preparação (Exp.)) - antes só nas 4 colunas fixas, e o card travava em coluna nova
    if (FASES_SEM_RETIRAR.includes(pedido.status)) {
      return res.status(400).json({ erro: 'Só dá pra retirar peças depois que o pedido foi separado.' });
    }
    if (pedido.zen_nota_id) {
      return res.status(409).json({ erro: `Já existe nota fiscal (#${pedido.zen_nota_id}) para este pedido no Zen.` });
    }
    if (pedido.recusadas_retiradas_em) {
      return res.status(400).json({ erro: 'As peças recusadas deste pedido já foram retiradas.' });
    }
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Pedido sem pedido de venda no Zen.' });

    // Lê o card de novo no Pipefy pra pegar o campo "Peças Recusadas" atualizado
    let aprovacao = pedido.aprovacao;
    let pecasRecusadas = pedido.pecas_recusadas;
    if (PIPEFY_ATIVO && pedido.pipefy_card_id) {
      try {
        const s = (await buscarSituacaoCards([pedido.pipefy_card_id])).get(String(pedido.pipefy_card_id));
        if (s) { aprovacao = s.aprovacao || aprovacao; pecasRecusadas = s.pecasRecusadas ?? pecasRecusadas; }
      } catch (err) {
        console.error('⚠️ Pipefy (peças recusadas):', err.message);
      }
    }
    if (!/parcial/i.test(String(aprovacao || ''))) {
      return res.status(400).json({ erro: `O card está como "${aprovacao || 'sem aprovação'}" — esse botão é só para Aprovado Parcial.` });
    }

    const codigos = separarCodigos(pecasRecusadas);
    if (codigos.length === 0) {
      return res.status(400).json({ erro: 'O campo "Peças Recusadas" do card no Pipefy está vazio.' });
    }
    const doPedido = new Set((pedido.itens || []).map(i => String(i.codigo || '').trim().toUpperCase()));
    const naoEncontrados = codigos.filter(c => !doPedido.has(c));
    if (naoEncontrados.length) {
      return res.status(400).json({
        erro: `Código(s) em "Peças Recusadas" que não estão no pedido: ${naoEncontrados.join(', ')}. Corrija no Pipefy e tente de novo.`,
      });
    }

    let r;
    try {
      r = await retirarPecasRecusadasZen(pedido, codigos);
    } catch (err) {
      console.error(`❌ ZenERP retirar recusadas #${pedido.id}:`, err.message);
      await query(
        `UPDATE pedidos_orcamento SET zen_erro = $1, pecas_recusadas = $2, atualizado_em = NOW() WHERE id = $3`,
        [err.message.slice(0, 1000), pecasRecusadas, pedido.id]
      );
      await registrarMovimento(pedido.id, 'erro_zen', {
        de: pedido.status, usuario: req.usuario, detalhes: { acao: 'retirar_recusadas', codigos },
        descricao: `Falha ao retirar as peças recusadas no Zen: ${err.message.slice(0, 500)}`,
      });
      return res.status(502).json({ erro: `Não foi possível retirar as peças no ZenERP: ${err.message}` });
    }

    const recusados = new Set(codigos);
    const itensRecusados = (pedido.itens || []).filter(i => recusados.has(String(i.codigo || '').trim().toUpperCase()));
    await query(
      `UPDATE pedidos_orcamento
          SET itens = $1::jsonb, itens_recusados = $2::jsonb, pecas_recusadas = $3,
              recusadas_retiradas_em = NOW(), zen_ordem_separacao_id = $4,
              zen_romaneio_id = NULL, zen_nota_id = NULL, zen_erro = NULL,
              status = 'separando', atualizado_em = NOW()
        WHERE id = $5`,
      [JSON.stringify(r.itensAprovados), JSON.stringify(itensRecusados), pecasRecusadas, r.ordemSeparacaoId, pedido.id]
    );
    await registrarMovimento(pedido.id, 'pecas_recusadas_retiradas', {
      de: 'aprovado_recusado', para: 'separando', usuario: req.usuario,
      descricao: r.jaFeitoNoZen
        ? `Peças recusadas (${codigos.join(', ')}) já estavam fora do pedido no Zen — card atualizado`
        : `Aprovado Parcial: peças ${codigos.join(', ')} retiradas do pedido #${pedido.zen_pedido_id} — nova ordem de separação #${r.ordemSeparacaoId}`,
      detalhes: { codigos, ordem_anterior: r.ordemCancelada || pedido.zen_ordem_separacao_id, ordem_nova: r.ordemSeparacaoId },
    });

    res.json({
      sucesso: true,
      zen_ordem_separacao_id: r.ordemSeparacaoId,
      ordem_cancelada: r.ordemCancelada,
      itens_retirados: r.itensRetirados,
    });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/cancelar
// Na coluna Aprovado/Recusado: desfaz tudo no Zen (separação, reserva,
// aprovação) e exclui o pedido de venda antes de cancelar o card.
export async function cancelarPedido(req, res, next) {
  try {
    await garantirColunas();
    const atual = await query(
      `SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`,
      [parseInt(req.params.id)]
    );
    const pedido = atual.rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });

    let zenExcluido = false;
    if (pedido.status === 'aprovado_recusado' && pedido.zen_pedido_id) {
      try {
        const r = await excluirPedidoVendaZen(pedido);
        zenExcluido = r.excluido;
      } catch (err) {
        console.error(`❌ ZenERP excluir pedido orçamento #${pedido.id}:`, err.message);
        await query(
          `UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`,
          [err.message.slice(0, 1000), pedido.id]
        );
        await registrarMovimento(pedido.id, 'erro_zen', {
          de: pedido.status, para: 'cancelado', usuario: req.usuario, detalhes: { acao: 'excluir_pedido' },
          descricao: `Falha ao excluir o pedido #${pedido.zen_pedido_id} no Zen: ${err.message.slice(0, 500)}`,
        });
        return res.status(502).json({ erro: `Não foi possível excluir o pedido no ZenERP: ${err.message}` });
      }
    }

    await query(
      `UPDATE pedidos_orcamento SET status = 'cancelado', cancelado_status = $2, zen_erro = NULL, atualizado_em = NOW() WHERE id = $1`,
      [pedido.id, pedido.status]
    );
    await registrarMovimento(pedido.id, 'cancelado', {
      de: pedido.status, para: 'cancelado', usuario: req.usuario,
      descricao: zenExcluido ? `Pedido cancelado — pedido de venda #${pedido.zen_pedido_id} excluído no Zen` : 'Pedido cancelado',
      detalhes: pedido.zen_pedido_id ? { zen_pedido_id: pedido.zen_pedido_id, excluido_no_zen: zenExcluido } : null,
    });
    res.json({ sucesso: true, zen_excluido: zenExcluido, zen_pedido_id: pedido.zen_pedido_id || null });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/cancelar-zen
// Orçamento recusado: desfaz a separação e exclui o pedido de venda no Zen,
// mas o card continua no quadro (na mesma coluna). Sem pedido no Zen, as fases
// seguintes não tentam fechar romaneio / criar nota.
export const ehRecusado = (aprovacao) => /recus|reprov/i.test(String(aprovacao || '')) && !/parcial/i.test(String(aprovacao || ''));
export async function cancelarPedidoZen(req, res, next) {
  try {
    await garantirColunas();
    const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Este card não tem pedido de venda no Zen.' });
    if (!ehRecusado(pedido.aprovacao)) return res.status(400).json({ erro: 'Só dá para cancelar no Zen quando o orçamento foi recusado (campo "Aprovação").' });
    if (pedido.zen_nota_id) return res.status(409).json({ erro: `Já existe nota fiscal (#${pedido.zen_nota_id}) para este pedido no Zen — cancele a nota no Zen antes.` });
    let r;
    try {
      r = await excluirPedidoVendaZen(pedido);
    } catch (err) {
      console.error(`❌ ZenERP cancelar pedido orçamento #${pedido.id}:`, err.message);
      await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`, [err.message.slice(0, 1000), pedido.id]);
      await registrarMovimento(pedido.id, 'erro_zen', {
        de: pedido.status, para: pedido.status, usuario: req.usuario, detalhes: { acao: 'cancelar_pedido_zen' },
        descricao: `Falha ao cancelar o pedido #${pedido.zen_pedido_id} no Zen: ${err.message.slice(0, 500)}`,
      });
      return res.status(502).json({ erro: `Não foi possível cancelar o pedido no ZenERP: ${err.message}` });
    }
    await query(
      `UPDATE pedidos_orcamento SET zen_cancelado_id = zen_pedido_id, zen_cancelado_em = NOW(),
              zen_pedido_id = NULL, zen_ordem_separacao_id = NULL, zen_romaneio_id = NULL, zen_erro = NULL, atualizado_em = NOW()
        WHERE id = $1`, [pedido.id]);
    await registrarMovimento(pedido.id, 'zen_cancelado', {
      de: pedido.status, para: pedido.status, usuario: req.usuario,
      descricao: `Orçamento recusado — pedido de venda #${pedido.zen_pedido_id} cancelado no Zen${r.ordemCancelada ? ` (ordem de separação #${r.ordemCancelada} desfeita, peças de volta ao estoque)` : ''}${r.jaNaoExistia ? ' (já não existia no Zen)' : ''}. O card continua no quadro.`,
      detalhes: { zen_pedido_id: pedido.zen_pedido_id, ordem_separacao: pedido.zen_ordem_separacao_id },
    });
    res.json({ sucesso: true, zen_pedido_id: pedido.zen_pedido_id });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/:id/excluir-zen  (só admin, em qualquer fase)
// Exclui SOMENTE o pedido de venda no Zen (desfaz a ordem de separação antes).
// O card continua no quadro, na mesma coluna e com os mesmos campos.
export async function excluirPedidoZenAdmin(req, res, next) {
  try {
    await garantirColunas();
    const pedido = (await query(`SELECT * FROM pedidos_orcamento WHERE id = $1`, [parseInt(req.params.id)])).rows[0];
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    if (!pedido.zen_pedido_id) return res.status(400).json({ erro: 'Este card não tem pedido de venda no Zen.' });
    if (pedido.zen_nota_id) return res.status(409).json({ erro: `Já existe nota fiscal (#${pedido.zen_nota_id}) para este pedido no Zen — cancele a nota no Zen antes.` });
    let r;
    try {
      r = await excluirPedidoVendaZen(pedido);
    } catch (err) {
      console.error(`❌ ZenERP excluir pedido (admin) orçamento #${pedido.id}:`, err.message);
      await query(`UPDATE pedidos_orcamento SET zen_erro = $1, atualizado_em = NOW() WHERE id = $2`, [err.message.slice(0, 1000), pedido.id]);
      await registrarMovimento(pedido.id, 'erro_zen', {
        de: pedido.status, para: pedido.status, usuario: req.usuario, detalhes: { acao: 'excluir_pedido_zen_admin' },
        descricao: `Falha ao excluir o pedido #${pedido.zen_pedido_id} no Zen: ${err.message.slice(0, 500)}`,
      });
      return res.status(502).json({ erro: `Não foi possível excluir o pedido no ZenERP: ${err.message}` });
    }
    await query(
      `UPDATE pedidos_orcamento SET zen_cancelado_id = zen_pedido_id, zen_cancelado_em = NOW(),
              zen_pedido_id = NULL, zen_ordem_separacao_id = NULL, zen_romaneio_id = NULL, zen_erro = NULL, atualizado_em = NOW()
        WHERE id = $1`, [pedido.id]);
    await registrarMovimento(pedido.id, 'zen_cancelado', {
      de: pedido.status, para: pedido.status, usuario: req.usuario,
      descricao: `Pedido de venda #${pedido.zen_pedido_id} excluído no Zen pelo administrador${r.ordemCancelada ? ` (ordem de separação #${r.ordemCancelada} desfeita, peças de volta ao estoque)` : ''}${r.jaNaoExistia ? ' (já não existia no Zen)' : ''}. O card continua no quadro.`,
      detalhes: { zen_pedido_id: pedido.zen_pedido_id, ordem_separacao: pedido.zen_ordem_separacao_id, acao: 'excluir_pedido_zen_admin' },
    });
    res.json({ sucesso: true, zen_pedido_id: pedido.zen_pedido_id, ordem_cancelada: r.ordemCancelada || null });
  } catch (err) { next(err); }
}

// ── Fotos do card (só no B-Requisições) ─────────────────────
// Fotos e arquivos (PDF, Word, Excel, texto) anexados no card
const MIMES_ANEXO = /^(image\/(?:jpeg|png|webp|gif)|application\/pdf|application\/msword|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.[\w.]+|text\/(?:plain|csv))$/;
const MAX_ARQUIVO = 2.5 * 1024 * 1024;
function dataUrlParaBuffer(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/s);
  if (!m || !MIMES_ANEXO.test(m[1])) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length ? { mime: m[1], buf } : null;
}
const nomeAnexo = (n) => String(n || '').replace(/[\r\n"\\/]/g, ' ').trim().slice(0, 200) || null;
const limiteAnexo = (img) => (img.mime.startsWith('image/') ? 1200 * 1024 : MAX_ARQUIVO);

// POST /pedidos-orcamento/:id/fotos  { campo_id, imagem, miniatura } (data URLs já reduzidas no aparelho)
export async function enviarFotoOrcamento(req, res, next) {
  try {
    await garantirColunas();
    const id = parseInt(req.params.id);
    const campo = String(req.body?.campo_id || '').trim().slice(0, 120);
    if (!campo) return res.status(400).json({ erro: 'Campo da foto não informado.' });
    // Vídeo / arquivo grande: já foi enviado direto ao Vercel Blob; aqui só guarda o link
    if (req.body?.blob) {
      const b = lerEnvioBlob(req.body.blob);
      if (!b) return res.status(400).json({ erro: 'Envio do arquivo inválido.' });
      const p = await query(`SELECT id FROM pedidos_orcamento WHERE id = $1`, [id]);
      if (!p.rows[0]) return res.status(404).json({ erro: 'Pedido não encontrado.' });
      const r = await query(
        `INSERT INTO orc_fotos (pedido_id, campo_id, imagem, mime, usuario_id, usuario_nome, nome, blob_url, tamanho)
         VALUES ($1,$2,'\\x'::bytea,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [id, campo, b.mime, req.usuario?.id || null, req.usuario?.nome || null, b.nome, b.url, b.tamanho]);
      await registrarArquivoBlob({ ...b, quadro: 'orc', pedido_id: id, campo_id: campo, foto_id: r.rows[0].id, usuario: req.usuario });
      await registrarMovimento(id, 'foto_adicionada', {
        usuario: req.usuario, descricao: `${b.mime.startsWith('video/') ? 'Vídeo' : 'Arquivo'} adicionado no B-Requisições (${campo})`, detalhes: { foto_id: r.rows[0].id, campo },
      });
      return res.status(201).json({ id: r.rows[0].id });
    }
    const img = dataUrlParaBuffer(req.body?.imagem);
    const mini = dataUrlParaBuffer(req.body?.miniatura);
    if (!img) return res.status(400).json({ erro: 'Arquivo inválido. Envie foto, PDF, Word, Excel ou texto.' });
    if (img.buf.length > limiteAnexo(img)) return res.status(413).json({ erro: img.mime.startsWith('image/') ? 'Foto muito grande.' : 'Arquivo muito grande (máximo 2,5 MB).' });
    const p = await query(`SELECT id FROM pedidos_orcamento WHERE id = $1`, [id]);
    if (!p.rows[0]) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    const r = await query(
      `INSERT INTO orc_fotos (pedido_id, campo_id, imagem, miniatura, mime, usuario_id, usuario_nome, nome)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [id, campo, img.buf, mini?.buf || null, img.mime, req.usuario?.id || null, req.usuario?.nome || null, nomeAnexo(req.body?.nome)]);
    await registrarMovimento(id, 'foto_adicionada', {
      usuario: req.usuario, descricao: `Foto adicionada no B-Requisições (${campo})`, detalhes: { foto_id: r.rows[0].id, campo },
    });
    res.status(201).json({ id: r.rows[0].id });
  } catch (err) { next(err); }
}

// GET /pedidos-orcamento/fotos/:fotoId?tam=mini
export async function verFotoOrcamento(req, res, next) {
  try {
    await garantirColunas();
    const r = await query(`SELECT imagem, miniatura, mime, nome FROM orc_fotos WHERE id = $1`, [parseInt(req.params.fotoId) || 0]);
    const f = r.rows[0];
    if (!f) return res.status(404).json({ erro: 'Foto não encontrada.' });
    res.set('Content-Type', f.mime || 'image/jpeg');
    if (f.nome) res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.nome)}`);
    res.set('Cache-Control', 'private, max-age=86400');
    res.send(req.query.tam === 'mini' && f.miniatura ? f.miniatura : f.imagem);
  } catch (err) { next(err); }
}

// DELETE /pedidos-orcamento/fotos/:fotoId — admin ou quem enviou
export async function excluirFotoOrcamento(req, res, next) {
  try {
    await garantirColunas();
    const r = await query(`SELECT id, pedido_id, campo_id, usuario_id, blob_url FROM orc_fotos WHERE id = $1`, [parseInt(req.params.fotoId) || 0]);
    const f = r.rows[0];
    if (!f) return res.status(404).json({ erro: 'Foto não encontrada.' });
    if (req.usuario?.perfil !== 'admin' && f.usuario_id !== req.usuario?.id) {
      return res.status(403).json({ erro: 'Só o administrador ou quem enviou a foto pode excluir.' });
    }
    await query(`DELETE FROM orc_fotos WHERE id = $1`, [f.id]);
    if (f.blob_url) await excluirArquivoBlob(f.blob_url);
    await registrarMovimento(f.pedido_id, 'foto_excluida', {
      usuario: req.usuario, descricao: `Foto excluída no B-Requisições (${f.campo_id})`, detalhes: { foto_id: f.id, campo: f.campo_id },
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// ── Modelos de máquina (campo "Modelo máquina" do Novo card) ─────
// Lista própria do B-Requisições, começando do zero: cada modelo é criado
// aqui ("Criar registro"). Nada é consultado no Pipefy; o que já está gravado
// no banco (inclusive de uma versão anterior) aparece na lista.
let modelosOk = null;
function garantirModelos() {
  if (!modelosOk) {
    modelosOk = query(`
      CREATE TABLE IF NOT EXISTS orc_modelos (
        id              SERIAL PRIMARY KEY,
        nome            VARCHAR(200) NOT NULL,
        origem          VARCHAR(20)  NOT NULL DEFAULT 'b-req',
        criado_por_nome VARCHAR(120),
        criado_em       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS orc_modelos_nome_idx ON orc_modelos (UPPER(TRIM(nome)));`)
      .catch(err => { modelosOk = null; throw err; });
  }
  return modelosOk;
}

// GET /pedidos-orcamento/modelos
export async function listarModelos(req, res, next) {
  try {
    await garantirModelos();
    const r = await query(`SELECT id, nome, origem, criado_em FROM orc_modelos ORDER BY UPPER(nome)`);
    res.json({ modelos: r.rows });
  } catch (err) { next(err); }
}

// POST /pedidos-orcamento/modelos  { nome }
export async function criarModelo(req, res, next) {
  try {
    await garantirModelos();
    const nome = String(req.body?.nome || '').replace(/\s+/g, ' ').trim();
    if (nome.length < 2) return res.status(400).json({ erro: 'Informe o nome do modelo.' });
    const ja = await query(`SELECT id, nome, origem FROM orc_modelos WHERE UPPER(TRIM(nome)) = UPPER($1)`, [nome]);
    if (ja.rows[0]) {
      // Já existia escondido (versão anterior): passa a valer como criado aqui
      if (ja.rows[0].origem !== 'b-req') {
        await query(`UPDATE orc_modelos SET origem = 'b-req', criado_por_nome = $2, criado_em = NOW() WHERE id = $1`, [ja.rows[0].id, req.usuario?.nome || null]);
        return res.status(201).json({ modelo: { id: ja.rows[0].id, nome: ja.rows[0].nome } });
      }
      return res.json({ modelo: { id: ja.rows[0].id, nome: ja.rows[0].nome }, existente: true });
    }
    const r = await query(`INSERT INTO orc_modelos (nome, origem, criado_por_nome) VALUES ($1, 'b-req', $2) RETURNING id, nome`,
      [nome.slice(0, 200), req.usuario?.nome || null]);
    res.status(201).json({ modelo: r.rows[0] });
  } catch (err) { next(err); }
}


// Renomeia o card (nome mostrado no topo do card aberto). Fica marcado como manual:
// a sincronização com o Pipefy não sobrescreve mais.
export async function renomearPedido(req, res, next) {
  try {
    await garantirColunas();
    await garantirNomeManual();
    const nome = String(req.body?.nome ?? '').trim().slice(0, 255);
    if (!nome) return res.status(400).json({ erro: 'Informe o nome do card.' });
    const atual = (await query(`SELECT id, cliente_nome FROM pedidos_orcamento WHERE id = $1 AND status != 'cancelado'`, [parseInt(req.params.id)])).rows[0];
    if (!atual) return res.status(404).json({ erro: 'Pedido não encontrado.' });
    await query(`UPDATE pedidos_orcamento SET cliente_nome = $1, nome_manual = true WHERE id = $2`, [nome, atual.id]);
    await registrarMovimento(atual.id, 'campos_editados', {
      usuario: req.usuario, descricao: `Nome do card alterado: "${atual.cliente_nome || ''}" → "${nome}"`, detalhes: { nome },
    });
    res.json({ sucesso: true, nome });
  } catch (err) { next(err); }
}
