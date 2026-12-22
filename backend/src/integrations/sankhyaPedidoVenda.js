// ============================================================
// integrations/sankhyaPedidoVenda.js — cria o pedido de venda no Sankhya até ficar LIBERADO para o WMS
// (21/12/2026). Usado pelas automações da Lojinha e do Orçamento (homologação Sankhya).
// ============================================================
// Liberado para o WMS = pedido confirmado (STATUSNOTA = 'L') e com Perfil de separação (AD_PERFILSP).
// Passos: acha o cliente (Parceiro pelo CPF/CNPJ) -> CACSP.incluirNota (o POST /v1/vendas/pedidos exige nota
// modelo, que não existe para a TOP 1001) -> CACSP.confirmarNota -> confere no cabeçalho (STATUSNOTA e AD_PERFILSP).
// Campos iguais ao pedido feito à mão no Portal de Vendas (95885): CODEMP 1, TOP 1001, CODTIPVENDA 15, CODPARC,
// AD_PERFILSP; itens com CODPROD, QTDNEG, VLRUNIT, CODVOL, CODLOCALORIG 0.
// ============================================================
import { incluirNotaSankhya, confirmarNotaSankhya, sankhyaCarregar, salvarRegistroSankhya } from './sankhyaGateway.js';

// Opções do campo "Perfil de separação" (AD_PERFILSP) no Sankhya
export const PERFIL_SEPARACAO = {
  SUPORTE: 1001, EXPEDICAO: 1002, ORCAMENTO: 1003, LOJINHA: 1004, LOJA_FATURADO: 1005, MERCADO_LIVRE: 1006,
  MARKETPLACE: 1007, ALMOXARIFADO: 1008, VISITA_TECNICA: 1009, BAIXA_ESTOQUE: 1010, PRE_VENDA_BOXER_DAY: 1011,
};

const soDigitos = (v) => String(v || '').replace(/\D/g, '');
function agoraSP() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit',
    year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { data: `${p.day}/${p.month}/${p.year}`, hora: `${p.hour}:${p.minute}` };
}

/** Código do parceiro (cliente) pelo CPF/CNPJ */
export async function parceiroPorDocumento(documento) {
  const doc = soDigitos(documento);
  if (doc.length !== 11 && doc.length !== 14) throw new Error('CPF/CNPJ inválido para buscar o cliente no Sankhya');
  const { linhas } = await sankhyaCarregar('Parceiro', { criterio: `this.CGC_CPF = '${doc}'`, campos: ['CODPARC', 'NOMEPARC', 'CGC_CPF', 'ATIVO', 'CLIENTE'] });
  const p = linhas.find(l => l.ATIVO !== 'N') || linhas[0];
  if (!p) throw new Error(`Cliente ${doc} não cadastrado no Sankhya`);
  return { codigo: Number(p.CODPARC), nome: p.NOMEPARC };
}

// 22/12/2026 (decisão do Dhiefferton): o valor do Operações é sempre o certo. Antes de criar o pedido, o preço
// de cada peça na tabela de preço VIGENTE do Sankhya (Excecao = TGFEXC, última NUTAB de cada CODTAB com
// DTVIGOR <= hoje) passa a ser o valor do card. Assim o pedido não cai em "desconto acima do permitido".
// Atenção: o preço novo vale para todos que usam a tabela.
const num = (v) => Math.round(Number(v) * 100) / 100;
function dataBR(v) { const m = String(v || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; }
export async function ajustarPrecosTabela(itens) {
  const precos = new Map(itens.filter(i => Number(i.valorUnitario) > 0).map(i => [String(Number(i.codigoProduto)), num(i.valorUnitario)]));
  if (!precos.size) return [];
  const linhas = (await sankhyaCarregar('Excecao', { criterio: `this.CODPROD IN (${[...precos.keys()].join(',')})`,
    campos: ['NUTAB', 'CODPROD', 'CODLOCAL', 'CONTROLE', 'VLRVENDA'] })).linhas;
  if (!linhas.length) return [];
  const nutabs = [...new Set(linhas.map(l => Number(l.NUTAB)))];
  const tabs = (await sankhyaCarregar('TabelaPreco', { criterio: `this.NUTAB IN (${nutabs.join(',')})`, campos: ['NUTAB', 'CODTAB', 'DTVIGOR'] })).linhas;
  const hoje = new Date().toISOString().slice(0, 10);
  const vigente = new Map(); // CODTAB -> NUTAB mais recente já em vigor
  for (const t of tabs) {
    const d = dataBR(t.DTVIGOR);
    if (d && d > hoje) continue;
    const atual = vigente.get(t.CODTAB);
    if (!atual || d > atual.d) vigente.set(t.CODTAB, { nutab: Number(t.NUTAB), d });
  }
  const nutabsVigentes = new Set([...vigente.values()].map(v => v.nutab));
  const alteracoes = [];
  for (const l of linhas) {
    if (!nutabsVigentes.has(Number(l.NUTAB))) continue;
    const novo = precos.get(String(Number(l.CODPROD)));
    if (novo == null || num(l.VLRVENDA) === novo) continue;
    await salvarRegistroSankhya('Excecao', { NUTAB: l.NUTAB, CODPROD: l.CODPROD, CODLOCAL: l.CODLOCAL ?? 0, CONTROLE: l.CONTROLE ?? ' ' }, { VLRVENDA: novo });
    alteracoes.push({ codigoProduto: Number(l.CODPROD), nutab: Number(l.NUTAB), de: num(l.VLRVENDA), para: novo });
  }
  return alteracoes;
}

/** Estado do pedido no Sankhya (para conferir se ficou liberado) */
export async function lerCabecalhoPedido(nunota) {
  const { linhas } = await sankhyaCarregar('CabecalhoNota', { criterio: `this.NUNOTA = ${Number(nunota)}`,
    campos: ['NUNOTA', 'NUMNOTA', 'CODTIPOPER', 'STATUSNOTA', 'PENDENTE', 'AD_PERFILSP', 'CODPARC', 'VLRNOTA'] });
  return linhas[0] || null;
}

/**
 * Cria e confirma o pedido. itens: [{ codigoProduto, quantidade, valorUnitario }]
 * perfil: 'LOJINHA' | 'ORCAMENTO' | ... (ou o número 1001..1011)
 * extras: campos do cabeçalho pelo dicionário (ex.: { CODTIPVENDA: 11, CODNAT: 1010101 })
 */
export async function criarPedidoVendaSankhya({ codigoCliente, documento, perfil, itens, observacao, codigoVendedor = 0,
  codigoEmpresa = 1, codigoTipoOperacao = 1001, codigoTipoNegociacao = 15, extras = {}, confirmar = true, ajustarPreco = true } = {}) {
  const codPerfil = typeof perfil === 'number' ? perfil : PERFIL_SEPARACAO[String(perfil || '').toUpperCase()];
  if (!codPerfil) throw new Error(`Perfil de separação inválido: ${perfil}`);
  if (!Array.isArray(itens) || !itens.length) throw new Error('Pedido sem itens');
  const cliente = codigoCliente ? { codigo: Number(codigoCliente) } : await parceiroPorDocumento(documento);
  const { data } = agoraSP();
  const cabecalho = {
    CODEMP: Number(codigoEmpresa), TIPMOV: 'P', CODTIPOPER: Number(codigoTipoOperacao), CODTIPVENDA: Number(codigoTipoNegociacao),
    CODPARC: cliente.codigo, CODVEND: Number(codigoVendedor) || 0, DTNEG: data, AD_PERFILSP: codPerfil,
    // Vai no campo "Observação interna" do pedido (AD_OBSINTERNA), não na Observação (pedido do Dhiefferton, 22/12/2026)
    ...(observacao ? { AD_OBSINTERNA: String(observacao).slice(0, 4000) } : {}),
    ...extras,
  };
  const linhas = itens.map(i => ({
    CODPROD: Number(i.codigoProduto), QTDNEG: Number(i.quantidade), VLRUNIT: Number(i.valorUnitario),
    CODVOL: i.unidade || 'UN', CODLOCALORIG: i.local ?? 0, PERCDESC: Number(i.percentualDesconto) || 0,
  }));
  const precosAjustados = ajustarPreco ? await ajustarPrecosTabela(itens) : [];
  const { nunota, resposta } = await incluirNotaSankhya(cabecalho, linhas);
  let confirmacao = null;
  if (confirmar) confirmacao = await confirmarNotaSankhya(nunota);
  const cab = await lerCabecalhoPedido(nunota).catch(() => null);
  const avisos = [];
  if (cab && confirmar && cab.STATUSNOTA !== 'L') avisos.push(`pedido não ficou confirmado (STATUSNOTA ${cab.STATUSNOTA})`);
  if (cab && Number(cab.AD_PERFILSP) !== codPerfil) avisos.push(`Perfil de separação não gravou (AD_PERFILSP ${cab.AD_PERFILSP ?? 'vazio'})`);
  return { nunota, numero: cab?.NUMNOTA || null, cliente, liberadoWms: !!cab && cab.STATUSNOTA === 'L' && Number(cab.AD_PERFILSP) === codPerfil,
    cabecalho: cab, avisos, precosAjustados, resposta, confirmacao };
}
