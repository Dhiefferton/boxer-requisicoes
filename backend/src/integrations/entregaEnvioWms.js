// ============================================================
// integrations/entregaEnvioWms.js — Cliente que retira: envio concluído no WMS conclui o card
// ============================================================
// 03/12/2026, pedido do Dhiefferton. Quando o envio do WMS de "Próprio nominal" (cliente que
// retira) tem a saída registrada, o WMS chama POST /api/integracoes/wms/entrega com as notas.
// Para cada nota, o Operações procura o card pelo número da NF (zen_nf_numero) nas telas
// Orçamentos, Lojinha e Garantia, que esteja na coluna "Período de entrega"; preenche os campos
// dessa coluna (Próprio Nominal? = Sim, Entregue/Coletado = data da saída, Previsão de entrega,
// Rastreio e Observações - só os vazios) e move para "Concluído".
// O preenchimento e a movimentação usam as mesmas rotinas da tela (mesmas regras, campos
// obrigatórios e histórico), com o usuário "Envio WMS (automático)".
// Desligar: variável ENTREGA_ENVIO_WMS_DESLIGADO=1 na Vercel.
// ============================================================
import { query } from '../config/db.js';
import { lerConfigOrcamento, idCampoConfig as idCampoOrc } from '../controllers/configOrcamentoController.js';
import { editarCampos as editarCamposOrc, moverPedido as moverOrc } from '../controllers/pedidosOrcamentoController.js';
import { lerConfigLojinha, idCampoLojinha, editarCamposLojinha, moverPedidoLojinha } from '../controllers/lojinhaController.js';
import { lerConfigCif, idCampoCif, editarCamposCif, moverPedidoCif } from '../controllers/logisticaCifController.js';

const USUARIO = { id: null, nome: 'Envio WMS (automático)', perfil: 'admin', telas: {} };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const soDigitos = (v) => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');

// Chama um handler da tela (req/res de mentira) e devolve { status, corpo }
function chamar(handler, { id, body }) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(corpo) { resolve({ status: this.statusCode, corpo }); return this; },
    };
    Promise.resolve(handler({ params: { id: String(id) }, body, usuario: USUARIO, query: {} }, res, (erro) => resolve({ status: 500, corpo: { erro: erro?.message || String(erro) } })))
      .catch((erro) => resolve({ status: 500, corpo: { erro: erro?.message || String(erro) } }));
  });
}

const colunaPorNome = (colunas, re) => (colunas || []).find((c) => re.test(norm(c.nome)));
const RE_PERIODO = /periodo de entrega/;
const RE_CONCLUIDO = /^conclu[i]do$/;

function dataISO(v) {
  const d = v ? new Date(v) : new Date();
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return p; // AAAA-MM-DD
}
function dataHoraBR(v) {
  const d = v ? new Date(v) : new Date();
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(d);
}
const vazio = (v) => !String(v ?? '').replace(/[[\]"]/g, '').trim();

/** Valores a preencher nos campos da coluna "Período de entrega" (só os vazios; Observações acrescenta). */
function valoresDaColuna(campos, coluna, atuais, idDe, envio) {
  const novos = {};
  const data = dataISO(envio.dataSaida);
  const obs = `Retirado pelo cliente em ${dataHoraBR(envio.dataSaida)} - envio ${envio.envio || ''}`
    + (envio.motorista ? ` - retirado por ${envio.motorista}` : '') + (envio.placa ? ` - placa ${envio.placa}` : '') + ' (automático pelo WMS)';
  for (const c of campos.filter((x) => x.coluna === coluna)) {
    const id = idDe(c);
    const r = norm(c.rotulo);
    const atual = atuais?.[id];
    if (/proprio nominal/.test(r)) {
      if (!vazio(atual)) continue;
      const ops = Array.isArray(c.opcoes) ? c.opcoes : [];
      const sim = ops.find((o) => norm(o) === 'sim') || 'Sim';
      novos[id] = c.tipo === 'checkbox' || c.tipo === 'etiquetas' ? JSON.stringify([sim]) : sim;
    } else if (/(entregue|coletad)/.test(r) || /previsao/.test(r)) {
      if (vazio(atual)) novos[id] = c.tipo === 'datahora' ? `${data}T${new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(envio.dataSaida || Date.now()))}` : data;
    } else if (/rastreio/.test(r)) {
      if (vazio(atual)) novos[id] = `Retirada - envio ${envio.envio || ''}`.trim();
    } else if (/observ/.test(r) && ['texto', 'longo'].includes(c.tipo)) {
      novos[id] = vazio(atual) ? obs : `${String(atual).trim()}\n${obs}`;
    }
  }
  return novos;
}

const TELAS = [
  {
    nome: 'Orçamentos',
    config: lerConfigOrcamento, idDe: idCampoOrc, editar: editarCamposOrc, mover: moverOrc,
    buscar: (coluna, nfs) => query(
      `SELECT id, status AS coluna, zen_nf_numero, cliente_nome AS cliente,
              COALESCE(campos_editados, '{}'::jsonb) AS editados, pipefy_campos
         FROM pedidos_orcamento
        WHERE status = $1 AND zen_nf_numero IS NOT NULL
          AND ltrim(regexp_replace(zen_nf_numero, '\\D', '', 'g'), '0') = ANY($2::text[])`, [coluna, nfs]),
    valoresAtuais: (p) => ({
      ...Object.fromEntries((Array.isArray(p.pipefy_campos) ? p.pipefy_campos : []).filter((c) => c?.id).map((c) => [c.id, c.valor])),
      ...(p.editados || {}),
    }),
  },
  {
    nome: 'Lojinha',
    config: lerConfigLojinha, idDe: idCampoLojinha, editar: editarCamposLojinha, mover: moverPedidoLojinha,
    buscar: (coluna, nfs) => query(
      `SELECT id, status AS coluna, zen_nf_numero, cliente_nome AS cliente, campos
         FROM lojinha_boxer_pedidos
        WHERE status = $1 AND zen_nf_numero IS NOT NULL
          AND ltrim(regexp_replace(zen_nf_numero, '\\D', '', 'g'), '0') = ANY($2::text[])`, [coluna, nfs]),
    valoresAtuais: (p) => p.campos || {},
  },
  {
    nome: 'Garantia',
    config: lerConfigCif, idDe: idCampoCif, editar: editarCamposCif, mover: moverPedidoCif,
    buscar: (coluna, nfs) => query(
      `SELECT id, cif_status AS coluna, zen_nf_numero, cliente_nome AS cliente, cif_valores
         FROM lojinha_boxer_pedidos
        WHERE cif_status = $1 AND zen_nf_numero IS NOT NULL
          AND ltrim(regexp_replace(zen_nf_numero, '\\D', '', 'g'), '0') = ANY($2::text[])`, [coluna, nfs]),
    valoresAtuais: (p) => p.cif_valores || {},
  },
];

/** POST /api/integracoes/wms/entrega  { envio, envioId, transportadora, dataSaida, motorista, placa, notas: [{ nf, cliente }] } */
export async function receberEntregaWms(req, res, next) {
  try {
    if (process.env.ENTREGA_ENVIO_WMS_DESLIGADO === '1') return res.json({ desligado: true, cards: [] });
    const envio = req.body || {};
    const nfs = [...new Set((Array.isArray(envio.notas) ? envio.notas : []).map((n) => soDigitos(n?.nf ?? n)).filter(Boolean))];
    if (!nfs.length) return res.status(400).json({ erro: 'Informe as notas do envio.' });

    const resultado = [];
    for (const tela of TELAS) {
      let cfg;
      try { cfg = await tela.config(); } catch (e) { resultado.push({ tela: tela.nome, erro: `configuração: ${e.message}` }); continue; }
      const periodo = colunaPorNome(cfg?.colunas, RE_PERIODO);
      const concluido = colunaPorNome(cfg?.colunas, RE_CONCLUIDO);
      if (!periodo || !concluido) continue;
      let cards = [];
      try { cards = (await tela.buscar(periodo.chave, nfs)).rows; } catch (e) { resultado.push({ tela: tela.nome, erro: e.message }); continue; }
      for (const p of cards) {
        const item = { tela: tela.nome, id: p.id, nf: p.zen_nf_numero, cliente: p.cliente || null };
        const novos = valoresDaColuna(cfg.campos || [], periodo.chave, tela.valoresAtuais(p), tela.idDe, envio);
        if (Object.keys(novos).length) {
          const r = await chamar(tela.editar, { id: p.id, body: { campos: novos } });
          if (r.status >= 400) { resultado.push({ ...item, erro: `campos: ${r.corpo?.erro || r.status}` }); continue; }
          item.preenchidos = Object.keys(novos).length;
        }
        const m = await chamar(tela.mover, { id: p.id, body: { status: concluido.chave } });
        if (m.status >= 400) { resultado.push({ ...item, erro: `mover: ${m.corpo?.erro || m.status}` }); continue; }
        resultado.push({ ...item, movido: concluido.nome });
      }
    }
    const achadas = new Set(resultado.filter((r) => r.nf).map((r) => soDigitos(r.nf)));
    console.log(`[entrega-wms] envio ${envio.envio || envio.envioId}: ${resultado.filter((r) => r.movido).length} card(s) concluído(s)`, JSON.stringify(resultado));
    res.json({ cards: resultado, semCard: nfs.filter((n) => !achadas.has(n)) });
  } catch (err) { next(err); }
}
