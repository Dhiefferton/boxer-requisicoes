// ============================================================
// integrations/sankhyaPedidoVenda.js — cria o pedido de venda no Sankhya até ficar LIBERADO para o WMS
// (21/12/2026). Usado pelas automações da Lojinha e do Orçamento (homologação Sankhya).
// ============================================================
// Liberado para o WMS = pedido confirmado (STATUSNOTA = 'L') e com Perfil de separação (AD_PERFILSP).
// Passos: acha o cliente (Parceiro pelo CPF/CNPJ) -> POST /v1/vendas/pedidos (o Sankhya cria "a confirmar")
// -> CACSP.confirmarNota -> confere no cabeçalho (STATUSNOTA e AD_PERFILSP).
// Campos do cabeçalho que não estão na documentação podem ir pelo nome do dicionário (ex.: CODNAT, AD_PERFILSP).
// ============================================================
import { sankhyaPost, confirmarNotaSankhya, sankhyaCarregar } from './sankhyaGateway.js';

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
export async function criarPedidoVendaSankhya({ codigoCliente, documento, perfil, itens, observacao, codigoVendedor,
  codigoEmpresa = 1, codigoTipoOperacao = 1001, notaModelo, extras = {}, confirmar = true } = {}) {
  const codPerfil = typeof perfil === 'number' ? perfil : PERFIL_SEPARACAO[String(perfil || '').toUpperCase()];
  if (!codPerfil) throw new Error(`Perfil de separação inválido: ${perfil}`);
  if (!Array.isArray(itens) || !itens.length) throw new Error('Pedido sem itens');
  const cliente = codigoCliente ? { codigo: Number(codigoCliente) } : await parceiroPorDocumento(documento);
  const { data, hora } = agoraSP();
  const corpo = {
    ...(notaModelo ? { notaModelo: Number(notaModelo) } : {}),
    codigoEmpresa: Number(codigoEmpresa),
    codigoCliente: cliente.codigo,
    ...(codigoVendedor ? { codigoVendedor: Number(codigoVendedor) } : {}),
    data, hora,
    ...(observacao ? { observacao: String(observacao).slice(0, 4000) } : {}),
    CODTIPOPER: Number(codigoTipoOperacao),
    AD_PERFILSP: codPerfil,
    ...extras,
    itens: itens.map(i => ({ codigoProduto: Number(i.codigoProduto), quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario) })),
  };
  const resp = await sankhyaPost('/v1/vendas/pedidos', corpo);
  const nunota = Number(resp?.retorno?.codigoPedido || resp?.codigoPedido || resp?.codigoNota);
  if (!nunota) throw Object.assign(new Error(`O Sankhya não devolveu o código do pedido: ${JSON.stringify(resp).slice(0, 300)}`), { resposta: resp });
  let confirmacao = null;
  if (confirmar) confirmacao = await confirmarNotaSankhya(nunota);
  const cab = await lerCabecalhoPedido(nunota).catch(() => null);
  const avisos = [];
  if (cab && confirmar && cab.STATUSNOTA !== 'L') avisos.push(`pedido não ficou confirmado (STATUSNOTA ${cab.STATUSNOTA})`);
  if (cab && Number(cab.AD_PERFILSP) !== codPerfil) avisos.push(`Perfil de separação não gravou (AD_PERFILSP ${cab.AD_PERFILSP ?? 'vazio'})`);
  return { nunota, numero: cab?.NUMNOTA || null, cliente, liberadoWms: !!cab && cab.STATUSNOTA === 'L' && Number(cab.AD_PERFILSP) === codPerfil,
    cabecalho: cab, avisos, resposta: resp, confirmacao };
}
