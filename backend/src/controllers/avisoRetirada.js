// ============================================================
// controllers/avisoRetirada.js — E-mail "equipamento pronto para retirada"
// ============================================================
// Quando um card com Frete por conta = "Próprio nominal" chega na coluna
// "Período de entrega" (reconhecida pelo nome) do Orçamento ou da Garantia,
// manda um e-mail avisando que o equipamento está pronto e que o cliente
// pode ser avisado para vir retirar.
// Quem recebe: botão liberável em Admin > Usuários (orc_aviso_retirada na tela
// Orçamentos / cif_aviso_retirada na tela Garantia). Padrão: a Lawany.
// Um e-mail por card (tabela avisos_retirada); com erro tenta de novo até 3x.
// Os cards que já estavam na coluna quando isso entrou no ar não recebem aviso.
// ============================================================
import { query } from '../config/db.js';
import { enviarEmailRecuperacao, recuperacaoConfigurada } from '../integrations/email.js';
import { BOTOES } from '../middlewares/telas.js';
import { lerConfigOrcamento } from './configOrcamentoController.js';

export const EMAILS_AVISO_RETIRADA = ['lawany.rosa@boxersoldas.com.br'];
const ehColunaEntrega = (nome) => /per[ií]odo\s+de\s+entrega/i.test(String(nome || '').normalize('NFC'));
const ehProprioNominal = (txt) => /pr[oó]prio\s*nominal/i.test(String(txt || ''));
const APP_URL = () => (process.env.APP_URL || 'https://boxer-requisicoes.vercel.app').replace(/\/$/, '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());

let estrutura = null;
const garantir = () => (estrutura ||= query(`
  CREATE TABLE IF NOT EXISTS avisos_retirada (
    tela        TEXT NOT NULL,
    pedido_id   INTEGER NOT NULL,
    situacao    TEXT NOT NULL DEFAULT 'enviando',
    para        TEXT,
    erro        TEXT,
    tentativas  INTEGER NOT NULL DEFAULT 1,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    enviado_em  TIMESTAMPTZ,
    PRIMARY KEY (tela, pedido_id)
  )`).catch(e => { estrutura = null; throw e; }));

/** Quem recebe: marcado no cadastro; sem escolha = padrão (a Lawany). Admin só se marcado. */
async function destinatarios(chave) {
  const botao = BOTOES.find(b => b.chave === chave);
  const r = await query(`SELECT id, nome, email, email_recuperacao, perfil, telas FROM usuarios WHERE ativo = TRUE`);
  const lista = new Set();
  let lawanyTemConta = false;
  for (const u of r.rows) {
    const enderecos = [u.email, u.email_recuperacao].map(e => String(e || '').trim().toLowerCase());
    if (enderecos.some(e => EMAILS_AVISO_RETIRADA.includes(e))) lawanyTemConta = true;
    const escolhido = u.telas?._botoes?.[chave];
    const recebe = typeof escolhido === 'boolean' ? escolhido : u.perfil !== 'admin' && !!botao?.legado?.(u);
    if (!recebe) continue;
    const destino = emailValido(u.email_recuperacao) ? u.email_recuperacao : u.email;
    if (emailValido(destino)) lista.add(String(destino).trim().toLowerCase());
  }
  if (!lawanyTemConta) EMAILS_AVISO_RETIRADA.forEach(e => lista.add(e));
  return [...lista];
}

function montarEmail({ telaNome, cliente, linhas, link }) {
  const assunto = `Equipamento pronto para retirada — ${cliente}`;
  const texto = `Olá!

O equipamento do cliente ${cliente} está pronto (${telaNome}, fase "Período de entrega").
O frete é Próprio nominal: você já pode avisar o cliente para vir retirar.

${linhas.map(([k, v]) => `${k}: ${v}`).join('\n')}

Ver o card: ${link}`;
  const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;padding:0;background:#f4f5f8;font-family:Arial,Helvetica,sans-serif;color:#1f2330">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f8;padding:32px 16px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden">
      <tr><td style="background:#0b1f4d;padding:18px 24px;color:#ffffff;font-size:16px;font-weight:bold">Boxer Operações</td></tr>
      <tr><td style="padding:24px">
        <p style="margin:0 0 12px;font-size:16px"><b>Equipamento pronto para retirada</b></p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#4a5068">
          O equipamento do cliente <b>${esc(cliente)}</b> está pronto (${esc(telaNome)}, fase "Período de entrega").
          O frete é <b>Próprio nominal</b>: você já pode avisar o cliente para vir retirar.
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:13px;margin:0 0 20px">
          ${linhas.map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#8b91a8">${esc(k)}</td><td style="padding:3px 0"><b>${esc(v)}</b></td></tr>`).join('')}
        </table>
        <a href="${esc(link)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:10px 20px;border-radius:10px">Ver o card</a>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  return { assunto, html, texto };
}

// ── As duas telas ────────────────────────────────────────────
const TELAS = {
  orcamentos: {
    nome: 'Orçamento', chave: 'orc_aviso_retirada', rota: '/pedidos-orcamento',
    async colunas() { return (await lerConfigOrcamento()).colunas.filter(c => ehColunaEntrega(c.nome)).map(c => c.chave); },
    async cards(colunas) {
      return (await query(`SELECT id, status, referencia, cliente_nome, cliente_cnpj, ns_entrada, tecnico, frete_por_conta
                             FROM pedidos_orcamento WHERE status = ANY($1::text[])`, [colunas])).rows;
    },
    proprioNominal: (p) => ehProprioNominal(p.frete_por_conta),
    linhas: (p) => [['Card', p.referencia || `#${p.id}`], ['CNPJ/CPF', p.cliente_cnpj], ['NS de entrada', p.ns_entrada], ['Técnico', p.tecnico], ['Frete por conta', p.frete_por_conta]].filter(([, v]) => v),
    async registrar(p, descricao) {
      await query(`INSERT INTO pedidos_orcamento_movimentos (pedido_id, tipo, de_status, para_status, descricao, usuario_nome, origem)
                   VALUES ($1, 'aviso_retirada', $2, $2, $3, 'Sistema', 'sistema')`, [p.id, p.status, descricao]).catch(() => {});
    },
  },
  logistica_cif: {
    nome: 'Garantia', chave: 'cif_aviso_retirada', rota: '/logistica-cif',
    async colunas() {
      const { lerConfigCif } = await import('./logisticaCifController.js');
      return (await lerConfigCif()).colunas.filter(c => ehColunaEntrega(c.nome)).map(c => c.chave);
    },
    async cards(colunas) {
      const { lerConfigCif } = await import('./logisticaCifController.js');
      const cfg = await lerConfigCif();
      const camposFrete = (cfg.campos || []).filter(c => /frete/i.test(c.rotulo || '')).map(c => c.pipefy_campo || `cif_bx_${c.id}`);
      const r = await query(`SELECT id, cif_status AS status, numero_pedido, cliente_nome, tipo_envio, cif_valores, pipefy_garantia_campos
                               FROM lojinha_boxer_pedidos WHERE cif_status = ANY($1::text[])`, [colunas]);
      return r.rows.map(p => {
        const valores = p.cif_valores && typeof p.cif_valores === 'object' ? p.cif_valores : {};
        const doPipefy = (p.pipefy_garantia_campos?.campos || []).filter(f => /frete/i.test(f.nome || '')).map(f => f.valor);
        const frete = [p.tipo_envio, ...camposFrete.map(id => valores[id]), ...doPipefy].flat().filter(Boolean).map(String);
        return { ...p, frete: frete.find(ehProprioNominal) || frete[0] || '' };
      });
    },
    proprioNominal: (p) => ehProprioNominal(p.frete),
    linhas: (p) => [['Card', p.numero_pedido], ['Frete por conta', p.frete]].filter(([, v]) => v),
    async registrar(p, descricao) {
      const { registrarMovLoj } = await import('./lojinhaController.js');
      await registrarMovLoj({ id: p.id, numero_pedido: p.numero_pedido, cliente_nome: p.cliente_nome }, 'aviso_retirada',
        { de: p.status, para: p.status, descricao, origem: 'sistema' });
    },
  },
};

/** Manda os avisos pendentes da tela ('orcamentos' | 'logistica_cif'). Nunca lança erro. */
export async function avisarProntoRetirada(tela) {
  const t = TELAS[tela];
  if (!t) return;
  try {
    await garantir();
    const colunas = await t.colunas();
    if (!colunas.length) return;
    const cards = await t.cards(colunas);

    // Primeira vez: os cards que já estão na coluna ficam marcados sem aviso
    const inicio = await query(`INSERT INTO avisos_retirada (tela, pedido_id, situacao) VALUES ($1, 0, 'inicio')
                                ON CONFLICT DO NOTHING RETURNING tela`, [tela]);
    if (inicio.rows[0]) {
      for (const p of cards) {
        await query(`INSERT INTO avisos_retirada (tela, pedido_id, situacao) VALUES ($1, $2, 'ja_estava') ON CONFLICT DO NOTHING`, [tela, p.id]);
      }
      return;
    }
    if (!recuperacaoConfigurada()) return;

    const alvo = cards.filter(t.proprioNominal);
    if (!alvo.length) return;
    const feitos = new Map((await query(`SELECT pedido_id, situacao, tentativas, criado_em FROM avisos_retirada WHERE tela = $1 AND pedido_id = ANY($2::int[])`,
      [tela, alvo.map(p => p.id)])).rows.map(r => [r.pedido_id, r]));

    let para = null;
    for (const p of alvo.slice(0, 10)) {
      const ja = feitos.get(p.id);
      // trava (outra requisição ao mesmo tempo não manda de novo)
      let trava;
      if (!ja) {
        trava = await query(`INSERT INTO avisos_retirada (tela, pedido_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING pedido_id`, [tela, p.id]);
      } else if (ja.situacao === 'erro' && ja.tentativas < 3) {
        trava = await query(`UPDATE avisos_retirada SET situacao = 'enviando', tentativas = tentativas + 1, criado_em = NOW()
                              WHERE tela = $1 AND pedido_id = $2 AND situacao = 'erro' AND criado_em < NOW() - INTERVAL '2 minutes' RETURNING pedido_id`, [tela, p.id]);
      } else continue;
      if (!trava.rows[0]) continue;

      try {
        para ||= await destinatarios(t.chave);
        if (!para.length) { await query(`UPDATE avisos_retirada SET situacao = 'sem_destinatario' WHERE tela = $1 AND pedido_id = $2`, [tela, p.id]); continue; }
        const cliente = p.cliente_nome || `Card #${p.id}`;
        const m = montarEmail({ telaNome: t.nome, cliente, linhas: t.linhas(p), link: `${APP_URL()}${t.rota}` });
        for (const e of para) await enviarEmailRecuperacao({ para: e, assunto: m.assunto, html: m.html, texto: m.texto });
        await query(`UPDATE avisos_retirada SET situacao = 'enviado', para = $3, erro = NULL, enviado_em = NOW() WHERE tela = $1 AND pedido_id = $2`,
          [tela, p.id, para.join(', ')]);
        await t.registrar(p, `E-mail "equipamento pronto para retirada" enviado para ${para.join(', ')}`);
      } catch (err) {
        console.error(`[Aviso retirada] ${tela} card ${p.id}:`, err.message);
        await query(`UPDATE avisos_retirada SET situacao = 'erro', erro = $3 WHERE tela = $1 AND pedido_id = $2`, [tela, p.id, String(err.message).slice(0, 500)]).catch(() => {});
      }
    }
  } catch (e) { console.error(`[Aviso retirada] ${tela}:`, e.message); }
}
