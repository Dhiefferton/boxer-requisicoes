// ============================================================
// integrations/automacoesQuadro.js — automações de "card criado" das telas (quadros)
// ============================================================
// 07/12/2026: o CRM saiu do Pipefy. Lá havia, para todo card criado:
//   • a automação "[Dev.Stegia] Card criado (emb_id em branco) → Atualize campo" (preenche o emb_id);
//   • o webhook card.create (era "RD CRM (boxersoldas-links)"; hoje será da Stegia).
// Aqui isso vira uma configuração por tela, em bx_config 'quadro_automacoes_<id>':
//   { preencher_vazio: { "<chave do campo>": "valor" },
//     webhook: { ativo: false, url: "https://...", segredo: "opcional" } }
// O webhook fica PRÉ-CRIADO e desligado até ter o endereço (pedido do Dhiefferton).
// O aviso vai no mesmo formato do Pipefy: { data: { action: "card.create", card: { id, title, ... } } }.
// ============================================================
import { query } from '../config/db.js';

export async function configAutomacoes(qid) {
  try {
    return (await query(`SELECT valor FROM bx_config WHERE chave = $1`, [`quadro_automacoes_${Number(qid)}`])).rows[0]?.valor || null;
  } catch { return null; }
}

/** Depois de criar um card (pela tela ou pela API): preenche campos vazios e avisa o webhook. Nunca lança erro. */
export async function aposCriarCard(qid, card, origem = 'tela') {
  try {
    const cfg = await configAutomacoes(qid);
    if (!cfg || !card?.id) return card;
    let atual = card;
    const preencher = cfg.preencher_vazio && typeof cfg.preencher_vazio === 'object' ? cfg.preencher_vazio : {};
    const novos = {};
    for (const [k, v] of Object.entries(preencher)) {
      if (!String(atual.valores?.[k] ?? '').trim()) novos[k] = String(v);
    }
    if (Object.keys(novos).length) {
      atual = (await query(`UPDATE bx_quadro_cards SET valores = COALESCE(valores, '{}'::jsonb) || $2::jsonb WHERE id = $1 RETURNING *`,
        [card.id, JSON.stringify(novos)])).rows[0] || atual;
      await query(`INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, descricao, origem) VALUES ($1,$2,$3,'automacao',$4,'sistema')`,
        [qid, card.id, atual.titulo, `Automação: preencheu ${Object.keys(novos).join(', ')}`]).catch(() => {});
    }
    const wh = cfg.webhook;
    if (wh?.ativo && /^https:\/\//i.test(String(wh.url || ''))) {
      const corpo = { data: { action: 'card.create', origem, card: { id: String(atual.id), title: atual.titulo, phase: atual.status, quadro_id: Number(qid), fields: atual.valores || {} } } };
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      try {
        const r = await fetch(wh.url, { method: 'POST', signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json', ...(wh.segredo ? { 'X-Boxer-Segredo': String(wh.segredo) } : {}) }, body: JSON.stringify(corpo) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
      } catch (e) {
        await query(`INSERT INTO bx_quadro_movimentos (quadro_id, pedido_id, referencia, tipo, descricao, origem) VALUES ($1,$2,$3,'webhook_erro',$4,'sistema')`,
          [qid, atual.id, atual.titulo, `Aviso de card criado não foi entregue (${e.message})`]).catch(() => {});
      } finally { clearTimeout(t); }
    }
    return atual;
  } catch (e) {
    console.error('[automacoesQuadro]', e.message);
    return card;
  }
}
