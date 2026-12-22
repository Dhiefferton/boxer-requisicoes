// ============================================================
// integrations/zenPedidoVenda.js — Cria pedido de venda no ZenERP
// a partir de um Pedido de Orçamento (card do Pipefy)
// ============================================================
// Disparado ao mover o pedido de "Solicitação" para "Separando".
//   1. Cliente do pedido = cliente do card do Pipefy, buscado no Zen pelo
//      CNPJ/CPF (GET /catalog/person/person?q=documentNumber==...)
//   2. Cria o pedido (POST /sale/sale) — perfil de venda "Venda padrão",
//      perfil fiscal de operação "Venda"
//   3. Para cada peça: busca a embalagem pelo código e inclui o item
//      (POST /sale/saleItem) com o CFOP conforme o cliente:
//      SP 5.102 · fora de SP com IE 6.102 · fora de SP sem IE 6.108
//   4. Finaliza a preparação     (POST /sale/saleOpPrepare/{id})
//   5. Aprova incondicionalmente (POST /sale/saleOpApproveUnconditionally/{id})
//   6. Inclui a ordem de separação, perfil ORCAMENTO
//      (POST /sale/saleOpPickingOrderCreate/{id}) -> ID vai pro card
// Cliente Eletro Soldas: o pedido sai em nome da TEKWELD, perfil fiscal de
// operação "Baixa estoque" e CFOP 5.927 (mesmo padrão das baixas feitas à mão).
// Idempotente: segue do status atual do pedido no Zen — dá pra reenviar
// depois de um erro sem duplicar pedido, item ou ordem de separação.
// ============================================================

import * as erp from '../erp/index.js'; // camada única do ERP (cadastros)
import { emHomologacao } from '../config/tenant.js';
import { query } from '../config/db.js';
import { criarPedidoVendaSankhya, lerCabecalhoPedido, ajustarPrecosTabela } from './sankhyaPedidoVenda.js';
import { confirmarNotaSankhya } from './sankhyaGateway.js';

const ZEN_TENANT   = 'boxer';

// IDs fixos (configuráveis por variável de ambiente)
const CFG = {
  company:                Number(process.env.ZEN_PV_COMPANY_ID         || 1009),  // TEKSP
  saleProfile:            Number(process.env.ZEN_PV_SALE_PROFILE_ID    || 1001),  // DEFAULT — Venda padrão
  fiscalProfileOperation: Number(process.env.ZEN_PV_FISCAL_OP_ID       || 1061),  // Venda
  salesperson:            Number(process.env.ZEN_PV_SALESPERSON_ID     || 64131), // Lawany Andrade Rosa (antes 62770 Daiani; troca em 08/12/2026)
  ufEmpresa:              process.env.ZEN_PV_UF_EMPRESA || 'SP',                  // TEKSP
  cfopDentroEstado:       Number(process.env.ZEN_PV_CFOP_INTERNO_ID    || 1260),  // 5.102
  cfopForaEstado:         Number(process.env.ZEN_PV_CFOP_INTERESTADUAL_ID || 1401), // 6.102
  cfopNaoContribuinte:    Number(process.env.ZEN_PV_CFOP_NAO_CONTRIB_ID || 1407), // 6.108
  currency:               Number(process.env.ZEN_PV_CURRENCY_ID        || 1001),  // BRL
  pickingProfile:         Number(process.env.ZEN_PV_PICKING_PROFILE_ID || 1003),  // ORCAMENTO
  paymentMethods:         process.env.ZEN_PV_PAYMENT_METHODS || '0',              // prazo: 0 = à vista
  invoiceSeries:          Number(process.env.ZEN_PV_INVOICE_SERIES_ID  || 1001),  // NF-e
  // Eletro Soldas → baixa de estoque em nome da Tekweld
  pessoaTekweld:          Number(process.env.ZEN_PV_TEKWELD_PERSON_ID  || 1001),  // Tekweld Importação E Comercio
  fiscalOpNaoContrib:     Number(process.env.ZEN_PV_FISCAL_OP_NC_ID    || 1070),  // VendaNaoContribuinte (CFOP 6.108)
  fiscalOpBaixa:          Number(process.env.ZEN_PV_FISCAL_OP_BAIXA_ID || 1003),  // BaixaEstoque
  cfopBaixa:              Number(process.env.ZEN_PV_CFOP_BAIXA_ID      || 1392),  // 5.927
};

// Card do cliente Eletro Soldas? (pelo nome do cliente ou CNPJs configurados)
const CNPJS_ELETRO = (process.env.ZEN_PV_ELETRO_CNPJS || '').split(',').map(s => s.replace(/\D/g, '')).filter(Boolean);
export function ehEletroSoldas(pedido) {
  if (/eletro\s*-?\s*solda/i.test(String(pedido?.cliente_nome || ''))) return true;
  const doc = String(pedido?.cliente_cnpj || '').replace(/\D/g, '');
  return Boolean(doc) && CNPJS_ELETRO.includes(doc);
}

// Forma de pagamento (prazo, campo paymentMethods) por cliente:
// Eletro Soldas = 28 dd; Equip NEXT = 14 dd; os demais = padrão (0 = à vista)
export const PRAZO_ELETRO = process.env.ZEN_PV_PRAZO_ELETRO || '28';
export const PRAZO_NEXT = process.env.ZEN_PV_PRAZO_NEXT || '14';
const ehNext = (nome) => /\bnext\b/i.test(String(nome || ''));
export function prazoDoCliente(pedido, cliente = null) {
  // Prazo escolhido no card (botão "Alterar forma de pagamento", faturado) vale sobre as regras
  if (pedido?.prazo_pagamento_zen != null && String(pedido.prazo_pagamento_zen).trim() !== '') return String(pedido.prazo_pagamento_zen).trim();
  if (ehEletroSoldas(pedido)) return PRAZO_ELETRO;
  if (ehNext(pedido?.cliente_nome) || ehNext(cliente?.name) || ehNext(cliente?.fantasyName)) return PRAZO_NEXT;
  return null; // sem regra: usa o padrão
}


const q = (expr) => encodeURIComponent(expr);

/** Só leitura (diagnóstico): GET no Zen */
export const zenLeitura = (caminho) => erp.diagnostico.ler(caminho);

async function buscarEmbalagem(codigo) {
  const lista = await erp.cadastros.produtos({ q: `code=="${codigo}"`, max: 2 });
  if (!Array.isArray(lista) || lista.length === 0) {
    throw new Error(`Peça ${codigo} não encontrada no ZenERP.`);
  }
  // detalhe completo pra pegar o perfil fiscal do produto
  return erp.cadastros.produto(lista[0].id);
}

// ---------- Cliente (pelo CNPJ/CPF do card) ----------
function mascararDocumento(doc) {
  let d = String(doc || '').replace(/\D/g, '');
  // Planilha/Pipefy como número perde o zero à esquerda (ex.: 5794316000116 → 05794316000116)
  if (d.length === 13) d = d.padStart(14, '0');
  else if (d.length === 10) d = d.padStart(11, '0');
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return null;
}

// Busca o cliente pelo CNPJ/CPF. Se o documento do card estiver errado
// (dígito a mais/a menos) ou não achar, tenta pelo nome exato do cliente —
// só aceita se houver UM cadastro com esse nome no Zen.
export async function buscarClienteZen(documento, nome) {
  const mascarado = mascararDocumento(documento);
  if (mascarado) {
    const digitos = mascarado.replace(/\D/g, '');
    for (const valor of [mascarado, digitos]) {
      const lista = await erp.cadastros.pessoas({ q: `documentNumber=="${valor}"`, max: 2 });
      if (Array.isArray(lista) && lista.length > 0) {
        return erp.cadastros.pessoa(lista[0].id);
      }
    }
  }
  const n = String(nome || '').trim().replace(/"/g, '');
  if (n) {
    const lista = await erp.cadastros.pessoas({ q: `name=="${n}"`, max: 3 });
    if (Array.isArray(lista) && lista.length === 1) {
      const pessoa = await erp.cadastros.pessoa(lista[0].id);
      pessoa._achadoPeloNome = true;
      return pessoa;
    }
  }
  if (!mascarado) throw new Error(`CNPJ/CPF do cliente inválido no card ("${documento || ''}") e não achei "${n || '—'}" pelo nome no Zen. Corrija o CNPJ/CPF do card.`);
  throw new Error(`Cliente ${mascarado} não está cadastrado no Zen. Cadastre o cliente no Zen e tente de novo.`);
}

// CFOP conforme o cliente (mesma regra da Lojinha):
//   SP (mesmo estado) ............................................. 5.102
//   outro estado, "Regime Normal" com I.E. (contribuinte) ......... 6.102
//   outro estado, "Consumidor" / pessoa física / PJ sem I.E. ...... 6.108 → operação "Venda não contribuinte"
function cfopDoCliente(pessoa) {
  const uf = String(pessoa?.city?.state?.code || '').toUpperCase();
  if (!uf || uf === CFG.ufEmpresa) return CFG.cfopDentroEstado;
  const ie = String(pessoa?.document2Number || '');
  const temIE = /\d/.test(ie) && !/isent/i.test(ie);
  if (pessoa?.type === 'CORPORATION' && !temIE) return CFG.cfopNaoContribuinte;
  const regime = String(pessoa?.fiscalProfilePerson?.description || '');
  if (/regime\s+normal/i.test(regime)) return CFG.cfopForaEstado;
  if (/consumidor/i.test(regime) || pessoa?.type === 'INDIVIDUAL') return CFG.cfopNaoContribuinte;
  return temIE ? CFG.cfopForaEstado : CFG.cfopNaoContribuinte;
}
// Operação fiscal do pedido: "Venda não contribuinte" quando o CFOP é 6.108; senão "Venda"
const operacaoDoCliente = (pessoa) => (cfopDoCliente(pessoa) === CFG.cfopNaoContribuinte ? CFG.fiscalOpNaoContrib : CFG.fiscalProfileOperation);

function hojeSP() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); // YYYY-MM-DD
}

// Campo do card do Pipefy (guardado em pipefy_campos na sincronização)
function campoPipefy(pedido, id, nomeRe) {
  const campos = Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [];
  const c = campos.find(x => x.id === id) || campos.find(x => nomeRe.test(String(x.nome || '')));
  const v = c?.valor;
  if (v === null || v === undefined) return '';
  return String(Array.isArray(v) ? v.join(', ') : v).trim();
}

function montarObservacoes(pedido) {
  const ns      = pedido.ns_entrada || campoPipefy(pedido, 'ns_entrada_1', /^ns entrada$/i) || campoPipefy(pedido, 'ns_entrada', /^ns de entrada$/i);
  const remessa = campoPipefy(pedido, 'remessa_de_conserto_n', /^remessa de conserto/i);
  const linhas = [];
  if (ns)      linhas.push(`NS DE ENTRADA: ${ns}`);
  if (remessa) linhas.push(`REMESSA DE CONSERTO Nº: ${remessa}`);
  return linhas.join('\n');
}

/**
 * Cria (ou completa) o pedido de venda no ZenERP.
 * @param pedido linha de pedidos_orcamento
 * @returns {{ zenPedidoId: number, ordemSeparacaoId: number, itensIncluidos: number }}
 */
export async function criarPedidoVendaZen(pedido) {
  const itens = (pedido.itens || []).filter(i => i.codigo && Number(i.quantidade) > 0);
  if (itens.length === 0) throw new Error('Pedido sem peças com código e quantidade.');
  // 21/12/2026: na HOMOLOGAÇÃO o ERP é o Sankhya — o pedido de venda nasce lá, confirmado e com Perfil de
  // separação ORCAMENTO (fica liberado para o WMS puxar). O "número da ordem" passa a ser o NUNOTA.
  if (emHomologacao()) return criarPedidoOrcamentoSankhya(pedido, itens);

  let zenPedidoId = pedido.zen_pedido_id;

  // Pedido excluído no Zen? Começa do zero.
  if (zenPedidoId) {
    try {
      await erp.pedidosVenda.porId(zenPedidoId);
    } catch (err) {
      if (/→ 404/.test(err.message)) zenPedidoId = null;
      else throw err;
    }
  }

  const resultado = { zenPedidoId: null, ordemSeparacaoId: null, itensIncluidos: 0, criadoAgora: false };

  // 1. Cliente do card (no reenvio, usa o cliente que já está no pedido)
  let cliente = null;
  const baixa = ehEletroSoldas(pedido);

  // 1–2. Cabeçalho
  if (!zenPedidoId) {
    cliente = baixa ? await erp.cadastros.pessoa(CFG.pessoaTekweld) : await buscarClienteZen(pedido.cliente_cnpj, pedido.cliente_nome);
    const obs = montarObservacoes(pedido);
    const venda = await erp.pedidosVenda.criar({
      company:                { id: CFG.company },
      saleProfile:            { id: CFG.saleProfile },
      fiscalProfileOperation: { id: baixa ? CFG.fiscalOpBaixa : operacaoDoCliente(cliente) },
      person:                 { id: cliente.id },
      personSalesperson:      { id: CFG.salesperson },
      freightType:            'NONE',
      currency:               { id: CFG.currency },
      availabilityDate:       hojeSP(),
      properties:             { comments: baixa ? ['BAIXA DE ESTOQUE - ELETRO SOLDA', obs].filter(Boolean).join('\n') : obs,
                                paymentMethods: prazoDoCliente(pedido, cliente) || CFG.paymentMethods },
    });
    zenPedidoId = venda?.id;
    if (!zenPedidoId) throw new Error('ZenERP não retornou o ID do pedido criado.');
    resultado.criadoAgora = true;
  }
  resultado.zenPedidoId = zenPedidoId;

  try {
    let venda = await erp.pedidosVenda.porId(zenPedidoId);

    // 3. Itens — só enquanto o pedido está em preparação
    if (venda.status === 'PREPARING') {
      if (!cliente) cliente = await erp.cadastros.pessoa(venda.person.id);
      const ehBaixa = Number(venda.fiscalProfileOperation?.id) === CFG.fiscalOpBaixa;
      // Pedido já criado com a operação errada (ex.: consumidor de MG como "Venda"): corrige antes dos itens
      if (!ehBaixa && Number(venda.fiscalProfileOperation?.id) !== operacaoDoCliente(cliente)) {
        venda.fiscalProfileOperation = { id: operacaoDoCliente(cliente) };
        await erp.pedidosVenda.salvar(venda);
        venda = await erp.pedidosVenda.porId(zenPedidoId);
      }
      const cfop = ehBaixa ? CFG.cfopBaixa : cfopDoCliente(cliente);
      const existentes = await erp.pedidosVenda.itens({ q: `sale.id==${zenPedidoId}`, max: 200 });
      const jaIncluidos = new Set((existentes || []).map(i => String(i.productPacking?.code || '')));

      for (const item of itens) {
        if (jaIncluidos.has(String(item.codigo))) continue;
        const embalagem = await buscarEmbalagem(item.codigo);
        const corpo = {
          sale:              { id: zenPedidoId },
          productPacking:    { id: embalagem.id },
          taxationOperation: { id: cfop },
          quantity:          Number(item.quantidade),
          unitValue:         Number(item.valor_unitario) || 0,
          currency:          { id: CFG.currency },
          discountType:      'NONE',
        };
        if (embalagem.product?.fiscalProfileProduct?.id) {
          corpo.fiscalProfileProduct = { id: embalagem.product.fiscalProfileProduct.id };
        }
        await erp.pedidosVenda.criarItem(corpo);
        resultado.itensIncluidos++;
      }

      // 4. Finalizar preparação — exige forma de pagamento (prazo) no pedido.
      // Eletro Soldas (28 dd) e NEXT (14 dd) sempre com o prazo deles.
      const prazo = prazoDoCliente(pedido, Number(venda.fiscalProfileOperation?.id) === CFG.fiscalOpBaixa ? null : cliente);
      if (venda.properties?.paymentMethods == null || (prazo && String(venda.properties.paymentMethods).trim() !== prazo)) {
        venda.properties = { ...(venda.properties || {}), paymentMethods: prazo || CFG.paymentMethods };
        await erp.pedidosVenda.salvar(venda);
      }
      await erp.pedidosVenda.preparar(zenPedidoId);
      venda = await erp.pedidosVenda.porId(zenPedidoId);
    }

    // 5. Aprovar incondicionalmente
    if (venda.status === 'PREPARED') {
      await erp.pedidosVenda.aprovar(zenPedidoId);
      venda = await erp.pedidosVenda.porId(zenPedidoId);
    }

    // 6. Ordem de separação (ponto final)
    if (venda.pickingOrder?.id) {
      resultado.ordemSeparacaoId = venda.pickingOrder.id;
    } else if (venda.status === 'APPROVED') {
      const tag = new Date().toISOString().replace(/\D/g, '').substring(2, 14);
      const ordem = await erp.pedidosVenda.gerarOrdemSeparacao(zenPedidoId, {
        pickingProfileId: CFG.pickingProfile,
        properties: { saleOpPickingOrderCreate_tag: tag },
      });
      resultado.ordemSeparacaoId = ordem?.id
        || (await erp.pedidosVenda.porId(zenPedidoId))?.pickingOrder?.id
        || null;
    } else {
      throw new Error(`Pedido ${zenPedidoId} no Zen está com status ${venda.status} — não dá pra gerar a ordem de separação.`);
    }

    if (!resultado.ordemSeparacaoId) {
      throw new Error(`Ordem de separação do pedido ${zenPedidoId} não retornou ID.`);
    }
  } catch (err) {
    err.zenPedidoId = zenPedidoId; // cabeçalho já existe — guardar pra reenvio
    throw err;
  }

  return resultado;
}

/**
 * Situação da ordem de separação no Zen.
 * A separação está concluída quando a reserva é finalizada (FINISHED).
 */
export async function consultarOrdemSeparacao(ordemId) {
  const ordem = await erp.ordensSeparacao.porId(ordemId);
  return {
    status:        ordem?.status || null,
    reservaStatus: ordem?.reservation?.status || null,
    separado:      ordem?.reservation?.status === 'FINISHED',
  };
}

/**
 * Nº do pedido de venda e da nota fiscal no Zen (Lojinha / CIF). Só leitura.
 * A NF só existe depois que o faturamento cria/emite a nota do romaneio.
 */
export async function documentosZen({ zen_pedido_id, zen_ordem_separacao_id, zen_venda_numero }) {
  // nfConferida: o Zen respondeu e deu para saber se existe nota (sem nota = nota desfeita/excluída no Zen)
  const r = { vendaNumero: zen_venda_numero || null, nfNumero: null, nfId: null, nfStatus: null, nfConferida: false };
  if (zen_pedido_id && !r.vendaNumero) {
    const v = await erp.pedidosVenda.porId(zen_pedido_id).catch(() => null);
    r.vendaNumero = v ? String(v.number ?? v.code ?? zen_pedido_id) : null;
  }
  if (zen_ordem_separacao_id) {
    const ordem = await erp.ordensSeparacao.porId(zen_ordem_separacao_id);
    const romaneioId = ordem?.outgoingList?.id;
    if (ordem && !romaneioId) r.nfConferida = true; // ordem sem romaneio: não tem nota
    if (romaneioId) {
      const notas = await erp.notasSaida.listar({ q: `outgoingList.id==${romaneioId}`, max: 5 }).catch(() => null);
      if (notas !== null) r.nfConferida = true;
      const lista = Array.isArray(notas) ? notas : (notas?.content || notas?.data || []);
      // Nota refeita (cancelada e emitida de novo): vale a mais nova que não foi cancelada/denegada
      const validas = lista.filter(x => x && !/CANCEL|DENIED|DENEG|INUTIL/i.test(String(x.status || ''))).sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
      const ordenadas = (validas.length ? validas : [...lista].sort((a, b) => Number(b?.id || 0) - Number(a?.id || 0)));
      const n = ordenadas.find(x => x?.number) || ordenadas[0];
      if (n) { r.nfId = n.id || null; r.nfNumero = n.number ? String(n.number) : null; r.nfStatus = n.status || null; }
    }
  }
  return r;
}

// ============================================================
// XML e PDF (DANFE) da nota fiscal — só depois de autorizada (faturada)
// ============================================================
// A NF-e autorizada fica em /fiscal/br/dfeNfeProcOut (invoice.id = nota de saída):
// file = XML, fileDanfe = PDF. O conteúdo vem da URL do arquivo ou, se ela não
// abrir, de /system/file/fileOpReadContent/{id}. Só leitura.
const conteudoArquivoZen = (arq) => erp.notasSaida.conteudoArquivo(arq); // camada única do ERP

/** XML ou PDF (DANFE) da nota de saída nfId. Erro 409 enquanto a nota não foi autorizada. */
export async function arquivoNotaZen(nfId, tipo) {
  const xml = tipo === 'xml';
  const lista = await erp.notasSaida.documentosNfe({ max: 5, q: `invoice.id==${nfId}` }).catch(() => []);
  const dfe = (Array.isArray(lista) ? lista : []).find(d => d?.status === 'PROCESSED' || d?.statusCode === 'PROCESSED');
  if (!dfe) throw Object.assign(new Error('A nota ainda não foi faturada (autorizada) no Zen.'), { status: 409 });
  const doc = (xml ? dfe.file : dfe.fileDanfe) ? dfe : await erp.notasSaida.documentoNfe(dfe.id);
  const arq = xml ? doc.file : doc.fileDanfe;
  if (!arq?.id && !arq?.url) throw Object.assign(new Error(`O Zen ainda não gerou o ${xml ? 'XML' : 'PDF (DANFE)'} desta nota.`), { status: 409 });
  const buffer = await conteudoArquivoZen(arq);
  if (!buffer?.length) throw Object.assign(new Error(`Não consegui baixar o ${xml ? 'XML' : 'PDF'} da nota no Zen.`), { status: 502 });
  return { buffer, contentType: arq.contentType || (xml ? 'application/xml' : 'application/pdf'),
    nome: `NF-${doc.number || nfId}${doc.chNFe ? `-${doc.chNFe}` : ''}.${xml ? 'xml' : 'pdf'}` };
}

/** Romaneio de saída da ordem de separação (e-mail ao faturamento da Lojinha). Só leitura. */
export async function romaneioDaOrdem(ordemId) {
  const ordem = await erp.ordensSeparacao.porId(ordemId);
  const id = ordem?.outgoingList?.id;
  if (!id) return null;
  let r = null;
  try { r = await erp.romaneio.porId(id); } catch { r = null; }
  const num = (...vs) => { for (const v of vs) { const n = Number(v); if (v != null && v !== '' && Number.isFinite(n) && n > 0) return n; } return null; };
  return {
    id,
    numero: r?.number ?? r?.code ?? id,
    peso: num(r?.grossWeight, r?.totalGrossWeight, r?.weight, r?.totalWeight, r?.netWeight),
    volumes: num(r?.volumes, r?.volumeQuantity, r?.volumesQuantity, r?.packageQuantity, r?.quantityVolumes),
  };
}

/**
 * Botão "Mover p/ Finalizado": finaliza o romaneio de saída e cria a nota
 * fiscal (fica em preparação no Zen pra alguém revisar e emitir).
 *   romaneio PICKED  -> POST /material/outgoingListOpPacked/{id}            -> PACKED
 *   romaneio PACKED  -> POST /material/outgoingListOpOutgoingInvoiceCreate/{id} -> FINISHED + nota
 * Idempotente: se o romaneio já está FINISHED, só localiza a nota.
 * @returns {{ romaneioId: number, notaId: number }}
 */
// Ordem de separação que o pedido de venda tem AGORA no Zen (30/11/2026): quando a ordem gravada no card
// some do Zen (alguém desfez e gerou outra), o card passa a usar a ordem nova da venda.
export async function ordemAtualDaVenda(zenPedidoId) {
  if (!zenPedidoId) return null;
  const venda = await erp.pedidosVenda.porId(zenPedidoId).catch(() => null);
  return venda?.pickingOrder?.id ? Number(venda.pickingOrder.id) : null;
}

export async function finalizarRomaneioZen(pedido) {
  if (!pedido.zen_ordem_separacao_id) throw new Error('Pedido sem ordem de separação no Zen.');

  const ordem = await erp.ordensSeparacao.porId(pedido.zen_ordem_separacao_id);
  const romaneioId = ordem?.outgoingList?.id;
  if (!romaneioId) throw new Error(`Ordem de separação ${pedido.zen_ordem_separacao_id} sem romaneio de saída.`);

  let romaneio = await erp.romaneio.porId(romaneioId);

  if (romaneio.status === 'PICKED') {
    await erp.romaneio.embalar(romaneioId);
    romaneio = await erp.romaneio.porId(romaneioId);
  }

  let notaId = null;
  if (romaneio.status === 'PACKED') {
    let fop = CFG.fiscalProfileOperation;
    if (pedido.zen_pedido_id) {
      const venda = await erp.pedidosVenda.porId(pedido.zen_pedido_id).catch(() => null);
      if (venda?.fiscalProfileOperation?.id) fop = Number(venda.fiscalProfileOperation.id);
    }
    const nota = await erp.romaneio.gerarNota(romaneioId, {
      fiscalProfileOperationId: fop,
      invoiceSeriesId:          CFG.invoiceSeries,
    });
    notaId = nota?.id || null;
  } else if (romaneio.status !== 'FINISHED') {
    throw new Error(`Romaneio ${romaneioId} está com status ${romaneio.status} — a separação ainda não terminou.`);
  }

  if (!notaId) {
    const notas = await erp.notasSaida.listar({ q: `outgoingList.id==${romaneioId}`, max: 5 });
    notaId = (notas || []).filter(n => n.status !== 'CANCELED').map(n => n.id).sort((a, b) => b - a)[0] || null;
  }
  if (!notaId) throw new Error(`Romaneio ${romaneioId} finalizado, mas a nota fiscal não foi encontrada.`);

  return { romaneioId, notaId };
}

// ============================================================
// Aprovado Parcial — retirar as peças recusadas do pedido no Zen
// ============================================================
//   1. Cancela a ordem de separação atual (desfaz reserva/ordem passo a
//      passo até o Zen aceitar POST /sale/saleOpPickingOrderCreateRevert)
//      -> a reserva é desfeita e as peças voltam pro estoque
//   2. Volta o pedido pra preparação (saleOpApproveRevert / saleOpPrepareRevert)
//   3. Exclui os itens recusados (DELETE /sale/saleItem/{id})
//   4. Prepara, aprova e gera uma nova ordem de separação (criarPedidoVendaZen)
// Idempotente: se parar no meio, dá pra apertar o botão de novo.

const normCodigo = (c) => String(c || '').trim().toUpperCase();

/** "123, 456\n789" -> ['123','456','789'] · "402086.701894" (campo numérico do Pipefy) -> ['402086','701894'] */
export function separarCodigos(texto) {
  return [...new Set(String(texto || '')
    .split(/[\s,;|/.]+/)
    .map(normCodigo)
    .filter(Boolean))];
}

// Executa uma etapa no ERP e devolve o erro (ou null), sem lançar
async function tentar(etapa) {
  try { await etapa(); return null; }
  catch (err) { return err; }
}

// Desfaz a ordem de separação até o Zen aceitar a reversão no pedido
async function cancelarOrdemSeparacao(saleId, ordemId) {
  const erros = [];
  for (let passo = 0; passo < 15; passo++) {
    const erroRevert = await tentar(() => erp.pedidosVenda.desfazerOrdemSeparacao(saleId, ordemId));
    if (!erroRevert) return;
    erros.push(erroRevert.message);

    // Ainda não deu: recua um passo na ordem / reserva / romaneio
    const ordem    = await erp.ordensSeparacao.porId(ordemId);
    const reserva  = ordem?.reservation?.id   ? await erp.reservas.porId(ordem.reservation.id)    : null;
    const romaneio = ordem?.outgoingList?.id  ? await erp.romaneio.porId(ordem.outgoingList.id) : null;

    if (romaneio?.status === 'FINISHED') {
      throw new Error(`O romaneio ${romaneio.id} já foi finalizado (nota fiscal criada). Cancele a nota no Zen antes de retirar peças.`);
    }

    // Sequência do Zen (igual à feita à mão na tela):
    //   romaneio SEPARADO -> EMBALADO (outgoingListOpPacked) — o Zen só reverte
    //   a finalização da reserva com o romaneio embalado;
    //   reserva FINALIZADA -> INICIADA -> APROVADA; depois o pedido de venda
    //   aceita a reversão da ordem de separação (topo do laço).
    const candidatos = [];
    if (ordem?.status === 'RESERVATION_FINISHED') {
      candidatos.push(() => erp.ordensSeparacao.desfazerFimReserva(ordemId));
    }
    if (reserva) {
      const r = reserva.status;
      if (r === 'FINISHED') {
        if (romaneio?.status === 'PICKED') candidatos.push(() => erp.romaneio.embalar(romaneio.id));
        candidatos.push(() => erp.reservas.desfazerFim(reserva.id));
      }
      if (r === 'STARTED') {
        candidatos.push(() => erp.reservas.desfazerInicio(reserva.id));
        // "notEmpty": a reserva ainda tem estoque alocado — desaloca e tenta de novo
        candidatos.push(() => erp.reservas.desfazerAlocacaoAuto(reserva.id));
        candidatos.push(() => erp.reservas.desfazerAlocacao(reserva.id));
        candidatos.push(() => erp.reservas.desalocarTudo(reserva.id));
      }
      if (r === 'ALLOCATED') candidatos.push(() => erp.reservas.desfazerAlocacao(reserva.id));
      // Reserva APROVADA já deveria liberar a reversão no pedido; se não liberar, recua mais
      if (r === 'APPROVED')  candidatos.push(() => erp.reservas.desfazerAprovacao(reserva.id));
      if (r === 'PREPARED')  candidatos.push(() => erp.reservas.desfazerPreparo(reserva.id));
    }
    if (ordem?.status === 'DISTRIBUTED') candidatos.push(() => erp.ordensSeparacao.desfazerDistribuicao(ordemId));
    if (ordem?.status === 'APPROVED')    candidatos.push(() => erp.ordensSeparacao.desfazerAprovacao(ordemId));
    if (ordem?.status === 'PREPARED')    candidatos.push(() => erp.ordensSeparacao.desfazerPreparo(ordemId));

    let avancou = false;
    for (const etapa of candidatos) {
      const erro = await tentar(etapa);
      if (!erro) { avancou = true; break; }
      erros.push(erro.message);
    }
    if (!avancou) {
      throw new Error(
        `Não consegui cancelar a ordem de separação ${ordemId} no Zen ` +
        `(ordem ${ordem?.status || '?'}, reserva ${reserva?.status || '-'}, romaneio ${romaneio?.status || '-'}). ` +
        `Erros: ${erros.slice(-5).join(' | ') || erroRevert.message}`
      );
    }
  }
  throw new Error(`Ordem de separação ${ordemId}: muitas tentativas sem conseguir cancelar.`);
}

/**
 * @param pedido linha de pedidos_orcamento
 * @param codigosRecusados códigos (já normalizados) a retirar
 * @returns {{ zenPedidoId, ordemSeparacaoId, ordemCancelada, itensRetirados: string[] }}
 */
export async function retirarPecasRecusadasZen(pedido, codigosRecusados) {
  const saleId = pedido.zen_pedido_id;
  if (!saleId) throw new Error('Pedido sem pedido de venda no Zen.');
  const recusados = new Set((codigosRecusados || []).map(normCodigo));
  if (recusados.size === 0) throw new Error('Nenhuma peça recusada informada.');

  const aprovados = (pedido.itens || []).filter(i => !recusados.has(normCodigo(i.codigo)));
  if (aprovados.length === 0) {
    throw new Error('Todas as peças do pedido estão como recusadas — nesse caso cancele o pedido no Zen.');
  }

  let venda = await erp.pedidosVenda.porId(saleId);
  if (venda.status === 'CANCELED') throw new Error(`Pedido ${saleId} está cancelado no Zen.`);

  // Já ajustado à mão no Zen? (peças fora do pedido e ordem de separação nova)
  // -> não mexe em nada, só devolve a situação pra atualizar o card
  const itensAntes = await erp.pedidosVenda.itens({ q: `sale.id==${saleId}`, max: 200 });
  const aindaTemRecusada = (itensAntes || []).some(i => recusados.has(normCodigo(i.productPacking?.code)));
  if (!aindaTemRecusada && venda.pickingOrder?.id
      && String(venda.pickingOrder.id) !== String(pedido.zen_ordem_separacao_id || '')) {
    return {
      zenPedidoId:      saleId,
      ordemSeparacaoId: venda.pickingOrder.id,
      ordemCancelada:   pedido.zen_ordem_separacao_id || null,
      itensRetirados:   [...recusados],
      itensAprovados:   aprovados,
      jaFeitoNoZen:     true,
    };
  }

  // 1. Cancela a ordem de separação atual
  let ordemCancelada = null;
  if (venda.pickingOrder?.id) {
    ordemCancelada = venda.pickingOrder.id;
    await cancelarOrdemSeparacao(saleId, ordemCancelada);
    venda = await erp.pedidosVenda.porId(saleId);
  }

  // 2. Volta pra preparação
  if (venda.status === 'APPROVED') {
    await erp.pedidosVenda.desfazerAprovacao(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status === 'PREPARED') {
    await erp.pedidosVenda.desfazerPreparo(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status !== 'PREPARING') {
    throw new Error(`Pedido ${saleId} no Zen ficou com status ${venda.status} — não consegui voltar pra preparação.`);
  }

  // 3. Exclui os itens recusados
  const itensZen = await erp.pedidosVenda.itens({ q: `sale.id==${saleId}`, max: 200 });
  const itensRetirados = [];
  for (const item of itensZen || []) {
    const codigo = normCodigo(item.productPacking?.code);
    if (recusados.has(codigo)) {
      await erp.pedidosVenda.excluirItem(item.id);
      itensRetirados.push(codigo);
    }
  }

  // 4. Prepara, aprova e gera a nova ordem — só com as peças aprovadas
  const novo = await criarPedidoVendaZen({ ...pedido, zen_pedido_id: saleId, itens: aprovados });
  return {
    zenPedidoId:      saleId,
    ordemSeparacaoId: novo.ordemSeparacaoId,
    ordemCancelada,
    itensRetirados,
    itensAprovados:   aprovados,
  };
}

// ============================================================
// Alterar forma de pagamento (prazo) do pedido de venda (28/11/2026)
// ============================================================
//   Faturado (ex.: 28 dias) só muda com o pedido em preparação: desfaz a ordem de
//   separação, volta pra preparação, grava o prazo (properties.paymentMethods) e
//   criarPedidoVendaZen prepara, aprova e gera a nova ordem de separação.
export async function alterarPrazoPedidoZen(pedido, prazo) {
  const saleId = pedido.zen_pedido_id;
  if (!saleId) throw new Error('Pedido sem pedido de venda no Zen.');
  let venda = await erp.pedidosVenda.porId(saleId);
  if (venda.status === 'CANCELED') throw new Error(`Pedido ${saleId} está cancelado no Zen.`);
  if (String(venda.properties?.paymentMethods ?? '').trim() === String(prazo)) {
    return { semAlteracao: true, ordemSeparacaoId: venda.pickingOrder?.id || null };
  }
  const reaberto = await reabrirPedidoZen(saleId, venda);
  venda = reaberto.venda;
  venda.properties = { ...(venda.properties || {}), paymentMethods: String(prazo) };
  await erp.pedidosVenda.salvar(venda);
  const fechado = await fecharPedidoZen({ ...pedido, zen_pedido_id: saleId, prazo_pagamento_zen: String(prazo) }, reaberto.antes);
  return { zenPedidoId: saleId, ordemSeparacaoId: fechado.ordemSeparacaoId, ordemCancelada: reaberto.ordemCancelada, refeito: fechado.refeito };
}

// Volta o pedido de venda para PREPARING guardando a foto da separação (28/11/2026, extraído
// em 08/12/2026 para o desconto): o que está alocado na reserva da ordem e em que ponto ela está.
async function reabrirPedidoZen(saleId, venda) {
  let antes = null;
  if (venda.pickingOrder?.id) {
    const ordem = await erp.ordensSeparacao.porId(venda.pickingOrder.id);
    const reservaId = ordem?.reservation?.id || null;
    if (reservaId) {
      const reserva = await erp.reservas.porId(reservaId);
      const romaneio = ordem?.outgoingList?.id ? await erp.romaneio.porId(ordem.outgoingList.id) : null;
      const paraLinha = (l) => ({
        id: l.id, qtd: Number(l.quantity) || 0, sku: l.productPacking?.product?.code || l.productPacking?.code,
        serial: l.serial?.id && Number(l.serial.id) !== 0 && l.serial.code && l.serial.code !== '-' ? l.serial.code : null,
        endereco: l.address?.code || null,
      });
      let linhas = ((await erp.estoque.linhasDoPedido({ q: `reservation.id==${reservaId}`, max: 1000 })) || []).map(paraLinha).filter(l => l.sku && l.qtd > 0);
      let fonte = 'reserva';
      // 08/12/2026: pedido #60086 - a reserva finalizada não devolveu linhas e a ordem nova ficou sem
      // separação. Tenta pelo romaneio e, se nada, pelas peças do pedido (qualquer estoque livre do SKU).
      if (!linhas.length && romaneio?.id) {
        try {
          linhas = ((await erp.estoque.linhasDoPedido({ q: `outgoingList.id==${romaneio.id}`, max: 1000 })) || []).map(paraLinha).filter(l => l.sku && l.qtd > 0);
          fonte = 'romaneio';
        } catch { linhas = []; }
      }
      const separada = reserva?.status === 'FINISHED' || ['PICKED', 'PACKED'].includes(romaneio?.status);
      if (!linhas.length && separada) {
        linhas = await linhasDasPecasDoPedido(saleId);
        fonte = 'pecas_do_pedido';
      }
      antes = { reservaStatus: reserva?.status || null, romaneioStatus: romaneio?.status || null, linhas, fonte, separada };
    }
  }
  let ordemCancelada = null;
  if (venda.pickingOrder?.id) {
    ordemCancelada = venda.pickingOrder.id;
    await cancelarOrdemSeparacao(saleId, ordemCancelada);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status === 'APPROVED') {
    await erp.pedidosVenda.desfazerAprovacao(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status === 'PREPARED') {
    await erp.pedidosVenda.desfazerPreparo(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status !== 'PREPARING') {
    throw new Error(`Pedido ${saleId} no Zen ficou com status ${venda.status} — não consegui voltar pra preparação.`);
  }
  return { venda, antes, ordemCancelada };
}

// Peças do pedido como "linhas" para refazer a separação sem foto da reserva: SKU e quantidade,
// sem serial/endereço (refazerSeparacao pega estoque livre do SKU).
async function linhasDasPecasDoPedido(saleId) {
  const itens = (await erp.pedidosVenda.itens({ q: `sale.id==${saleId}`, max: 200 })) || [];
  const porSku = {};
  for (const it of itens) {
    const sku = String(it.productPacking?.product?.code || it.productPacking?.code || '').trim();
    if (sku) porSku[sku] = (porSku[sku] || 0) + (Number(it.quantity) || 0);
  }
  return Object.entries(porSku).filter(([, n]) => n > 0).map(([sku, qtd]) => ({ id: null, qtd, sku, serial: null, endereco: null }));
}

// Refaz/finaliza a separação da ordem ATUAL do pedido pelas peças do pedido (botão do card,
// 08/12/2026): aloca estoque livre de cada SKU na reserva da ordem e finaliza a reserva.
export async function finalizarSeparacaoPeloPedidoZen(pedido) {
  const saleId = pedido.zen_pedido_id;
  if (!saleId) throw new Error('Pedido sem pedido de venda no Zen.');
  const venda = await erp.pedidosVenda.porId(saleId);
  const ordemId = venda.pickingOrder?.id;
  if (!ordemId) throw new Error(`Pedido ${saleId} está sem ordem de separação no Zen.`);
  const ordem = await erp.ordensSeparacao.porId(ordemId);
  const reserva = ordem?.reservation?.id ? await erp.reservas.porId(ordem.reservation.id) : null;
  if (reserva?.status === 'FINISHED') return { ordemSeparacaoId: ordemId, jaFinalizada: true, alocadas: 0, faltas: [], finalizada: true };
  const linhas = await linhasDasPecasDoPedido(saleId);
  if (!linhas.length) throw new Error(`Pedido ${saleId} está sem peças no Zen.`);
  // O que já está alocado nessa reserva não é alocado de novo
  if (reserva?.id) {
    const ja = ((await erp.estoque.linhasDoPedido({ q: `reservation.id==${reserva.id}`, max: 1000 })) || []);
    for (const l of linhas) {
      const n = ja.filter(x => String(x.productPacking?.product?.code || x.productPacking?.code) === l.sku).reduce((t, x) => t + (Number(x.quantity) || 0), 0);
      l.qtd = Math.max(0, l.qtd - n);
    }
  }
  const r = await refazerSeparacao(ordemId, { reservaStatus: 'FINISHED', romaneioStatus: null, linhas: linhas.filter(l => l.qtd > 0), fonte: 'pecas_do_pedido' });
  return { ordemSeparacaoId: ordemId, ...r };
}

// Prepara, aprova, gera a nova ordem e devolve a separação para o mesmo ponto (sem rebipar no WMS).
async function fecharPedidoZen(pedido, antes) {
  const novo = await criarPedidoVendaZen(pedido);
  let refeito = null;
  if (antes && antes.linhas.length && novo.ordemSeparacaoId) {
    try { refeito = { ...(await refazerSeparacao(novo.ordemSeparacaoId, antes)), fonte: antes.fonte || null }; }
    catch (err) { refeito = { erro: err.message, fonte: antes.fonte || null }; }
  } else if (antes?.separada && novo.ordemSeparacaoId) {
    // Tinha ordem antes, mas não deu para saber o que estava separado: avisa (não fica em silêncio)
    refeito = { erro: `não achei o que estava separado na ordem anterior (reserva ${antes.reservaStatus || '-'}, romaneio ${antes.romaneioStatus || '-'})`, fonte: antes.fonte || null };
  }
  return { ordemSeparacaoId: novo.ordemSeparacaoId, refeito };
}

// ============================================================
// Desconto no pedido de venda (08/12/2026, pedido do Dhiefferton)
// ============================================================
//   O colaborador informa o desconto TOTAL em R$ (fase Aguardando aprovação). O valor é dividido
//   entre todas as peças do pedido proporcionalmente ao valor de cada uma (quantidade x preço),
//   e vai para cada item como desconto em % (o mesmo jeito da Lojinha). 0 tira o desconto.
//   O Zen só aceita mudar item em preparação: reabre o pedido (desfaz a ordem), grava os
//   descontos, confere os centavos, prepara, aprova, gera a ordem nova e refaz a separação.
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

async function itensDoPedido(saleId) {
  const lista = (await erp.pedidosVenda.itens({ q: `sale.id==${saleId}`, max: 200 })) || [];
  const itens = [];
  for (const resumo of lista) itens.push(await erp.pedidosVenda.item(resumo.id));
  return itens;
}
const baseDoItem = (it) => r2(Number(it.grossProductValue) || (Number(it.quantity) || 0) * (Number(it.unitValue) || 0));

// Divide o desconto (R$) pelas peças, proporcional à base, acertando os centavos na maior.
export function dividirDesconto(bases, valor) {
  const total = bases.reduce((t, b) => t + b, 0);
  if (total <= 0) return bases.map(() => 0);
  const partes = bases.map(b => r2(valor * b / total));
  const dif = r2(valor - partes.reduce((t, x) => t + x, 0));
  if (Math.abs(dif) >= 0.005) {
    const maior = bases.indexOf(Math.max(...bases));
    partes[maior] = r2(partes[maior] + dif);
  }
  return partes;
}

export async function aplicarDescontoPedidoZen(pedido, valor) {
  const saleId = pedido.zen_pedido_id;
  if (!saleId) throw new Error('Pedido sem pedido de venda no Zen.');
  valor = r2(valor);
  if (!(valor >= 0)) throw new Error('Desconto inválido.');
  let venda = await erp.pedidosVenda.porId(saleId);
  if (venda.status === 'CANCELED') throw new Error(`Pedido ${saleId} está cancelado no Zen.`);

  // Confere antes de mexer no pedido: desconto cabe no valor das peças?
  let itens = await itensDoPedido(saleId);
  if (!itens.length) throw new Error(`Pedido ${saleId} está sem peças no Zen.`);
  const totalPecas = r2(itens.reduce((t, it) => t + baseDoItem(it), 0));
  if (valor >= totalPecas) throw new Error(`O desconto (R$ ${valor.toFixed(2)}) precisa ser menor que o valor das peças (R$ ${totalPecas.toFixed(2)}).`);
  const descontoAtual = r2(itens.reduce((t, it) => t + (Number(it.discountValue) || 0), 0));
  if (Math.abs(descontoAtual - valor) < 0.005) {
    return { semAlteracao: true, desconto: descontoAtual, totalPecas, ordemSeparacaoId: venda.pickingOrder?.id || null };
  }

  const reaberto = await reabrirPedidoZen(saleId, venda);
  itens = await itensDoPedido(saleId);
  const bases = itens.map(baseDoItem);
  const alvos = dividirDesconto(bases, valor);
  const gravar = async (it, pct) => {
    const corpo = { ...it, discountType: pct > 0 ? 'PERCENTAGE' : 'NONE', discountAmount: pct > 0 ? pct : 0 };
    for (const k of ['discountValue', 'productValue', 'operationValue', 'insideTaxValue', 'outsideTaxValue', 'totalValue', 'effectiveValue']) delete corpo[k];
    await erp.pedidosVenda.salvarItem(corpo);
  };
  const pctDe = (alvo, base) => (base > 0 ? Math.max(0, Math.min(99.9999, Math.round((alvo / base) * 1e6) / 1e4)) : 0);
  for (let i = 0; i < itens.length; i++) await gravar(itens[i], pctDe(alvos[i], bases[i]));

  // Confere os centavos (o % tem 4 casas): acerta item a item até 3 voltas
  let finais = [];
  for (let volta = 0; volta < 3; volta++) {
    await erp.pedidosVenda.calcularImpostos(saleId).catch(() => {});
    finais = await itensDoPedido(saleId);
    let mexeu = false;
    for (let i = 0; i < finais.length; i++) {
      const it = finais[i];
      const k = itens.findIndex(x => x.id === it.id);
      if (k < 0) continue;
      const atual = r2(it.discountValue);
      if (Math.abs(atual - alvos[k]) < 0.005) continue;
      const pctAtual = Number(it.discountType === 'PERCENTAGE' ? it.discountAmount : 0) || 0;
      // desconto em R$ = base x % : corrige o % pela diferença que faltou (ou sobrou)
      const novoPct = bases[k] > 0 ? Math.max(0, Math.min(99.9999, Math.round((pctAtual + ((alvos[k] - atual) / bases[k]) * 100) * 1e4) / 1e4)) : 0;
      if (Math.abs(novoPct - pctAtual) < 0.00005) continue;
      await gravar(it, novoPct);
      mexeu = true;
    }
    if (!mexeu) break;
  }
  const desconto = r2(finais.reduce((t, it) => t + (Number(it.discountValue) || 0), 0));
  const totalComDesconto = r2(finais.reduce((t, it) => t + (Number(it.totalValue) || 0), 0));

  const codigos = finais.map(it => ({ codigo: String(it.productPacking?.code || ''), quantidade: Number(it.quantity) || 0 }))
    .filter(i => i.codigo && i.quantidade > 0);
  // Só as peças que já estão no pedido do Zen (o desconto não pode acrescentar peça do card)
  const fechado = await fecharPedidoZen({ ...pedido, zen_pedido_id: saleId, itens: codigos }, reaberto.antes);
  return { zenPedidoId: saleId, desconto, totalPecas, totalComDesconto, ordemSeparacaoId: fechado.ordemSeparacaoId,
    ordemCancelada: reaberto.ordemCancelada, refeito: fechado.refeito,
    itens: finais.map((it, i) => ({ codigo: it.productPacking?.code, base: baseDoItem(it), desconto: r2(it.discountValue), alvo: alvos[itens.findIndex(x => x.id === it.id)] ?? null })) };
}

// ============================================================
// Orçamento sem custo → pedido de BAIXA DE ESTOQUE (18/12/2026, pedido do Dhiefferton)
// ============================================================
//   Botão do card (todos podem usar), quando "Orçamento sem custo?" = Sim:
//   1. Nota ainda em preparação: desfaz a criação da nota no romaneio (nota emitida/autorizada = para).
//   2. Reabre o pedido (desfaz a ordem guardando o que estava separado) → PREPARING.
//   3. Troca a operação para BaixaEstoque (fiscalOpBaixa) e o CFOP das peças para 5.927 (cfopBaixa);
//      grava na observação do pedido "ORÇAMENTO SEM CUSTO" + a observação do card.
//   4. Prepara, aprova, gera a ordem nova e refaz a separação (mesmas linhas), e gera a nota de novo
//      (já como baixa: a operação vem do pedido) com a mesma observação.
//   Idempotente: pedido que já é baixa e já tem nota de baixa só é conferido.
const MARCA_SEM_CUSTO = 'ORÇAMENTO SEM CUSTO';

function observacaoSemCusto(atual, observacaoCard) {
  const linhas = String(atual || '').split('\n').map(l => l.trimEnd()).filter(l => l && !l.startsWith(MARCA_SEM_CUSTO));
  const extra = String(observacaoCard || '').trim();
  return [`${MARCA_SEM_CUSTO}${extra ? ` - ${extra}` : ''}`, ...linhas].join('\n');
}

async function notaDoRomaneio(romaneioId) {
  const notas = ((await erp.notasSaida.listar({ q: `outgoingList.id==${romaneioId}`, max: 10 })) || []).filter(n => n.status !== 'CANCELED');
  notas.sort((a, b) => b.id - a.id);
  return notas[0] || null;
}

export async function converterSemCustoZen(pedido, observacaoCard) {
  const saleId = pedido.zen_pedido_id;
  if (!saleId) throw new Error('Pedido sem pedido de venda no Zen.');
  let venda = await erp.pedidosVenda.porId(saleId);
  if (venda.status === 'CANCELED') throw new Error(`Pedido ${saleId} está cancelado no Zen.`);
  // 18/12/2026: toda baixa sem custo sai em nome da TEKWELD; o cliente do card fica registrado na observação
  const clienteOriginal = Number(venda.person?.id) !== CFG.pessoaTekweld
    ? (venda.person?.name || venda.person?.fantasyName || pedido.cliente_nome || '')
    : (pedido.cliente_nome || '');
  const obsNova = observacaoSemCusto(venda.properties?.comments, [observacaoCard, clienteOriginal ? `Cliente: ${clienteOriginal}` : ''].filter(Boolean).join(' - '));
  const passos = [];

  // Romaneio e nota atuais
  const ordemAtual = venda.pickingOrder?.id ? await erp.ordensSeparacao.porId(venda.pickingOrder.id) : null;
  const romaneioId = ordemAtual?.outgoingList?.id || null;
  let notaAtual = romaneioId ? await notaDoRomaneio(romaneioId) : null;

  // Já convertido? (pedido de baixa em nome da Tekweld + nota de baixa) → só confere
  const jaBaixa = Number(venda.fiscalProfileOperation?.id) === CFG.fiscalOpBaixa && Number(venda.person?.id) === CFG.pessoaTekweld;
  if (jaBaixa && notaAtual && Number(notaAtual.fiscalProfileOperation?.id) === CFG.fiscalOpBaixa) {
    return { jaConvertido: true, zenPedidoId: saleId, ordemSeparacaoId: venda.pickingOrder?.id || null, notaId: notaAtual.id, passos };
  }

  // 1. Nota existente: só dá para desfazer em preparação
  if (notaAtual) {
    if (notaAtual.status !== 'PREPARING') {
      throw new Error(`A nota ${notaAtual.number || notaAtual.id} já está ${notaAtual.status} no Zen (não está mais em preparação) — cancele/devolva a nota no Zen antes.`);
    }
    await erp.romaneio.desfazerNota(romaneioId);
    notaAtual = await notaDoRomaneio(romaneioId);
    if (notaAtual) throw new Error(`O Zen não desfez a nota ${notaAtual.id} do romaneio ${romaneioId}.`);
    passos.push(`nota em preparação desfeita (romaneio ${romaneioId})`);
  }

  // 2. Reabre o pedido (guarda o que estava separado)
  const reaberto = await reabrirPedidoZen(saleId, venda);
  venda = reaberto.venda;
  if (reaberto.ordemCancelada) passos.push(`ordem ${reaberto.ordemCancelada} desfeita`);

  // 3. Baixa de estoque em nome da Tekweld + observação
  venda.person = { id: CFG.pessoaTekweld };
  venda.fiscalProfileOperation = { id: CFG.fiscalOpBaixa };
  venda.properties = { ...(venda.properties || {}), comments: obsNova };
  await erp.pedidosVenda.salvar(venda);
  const itens = await itensDoPedido(saleId);
  for (const it of itens) {
    if (Number(it.taxationOperation?.id) === CFG.cfopBaixa) continue;
    const corpo = { ...it, taxationOperation: { id: CFG.cfopBaixa } };
    for (const k of ['discountValue', 'productValue', 'operationValue', 'insideTaxValue', 'outsideTaxValue', 'totalValue', 'effectiveValue']) delete corpo[k];
    await erp.pedidosVenda.salvarItem(corpo);
  }
  await erp.pedidosVenda.calcularImpostos(saleId).catch(() => {});
  venda = await erp.pedidosVenda.porId(saleId);
  if (Number(venda.fiscalProfileOperation?.id) !== CFG.fiscalOpBaixa) {
    throw new Error(`O Zen não gravou a operação de baixa de estoque no pedido ${saleId} (ficou ${venda.fiscalProfileOperation?.id || '?'}).`);
  }
  if (Number(venda.person?.id) !== CFG.pessoaTekweld) {
    throw new Error(`O Zen não trocou o cliente do pedido ${saleId} para a Tekweld (ficou ${venda.person?.name || venda.person?.id || '?'}).`);
  }
  passos.push('pedido trocado para baixa de estoque em nome da TEKWELD (CFOP 5.927) com a observação');

  // 4. Prepara, aprova, gera a ordem nova e refaz a separação
  const codigos = itens.map(it => ({ codigo: String(it.productPacking?.code || ''), quantidade: Number(it.quantity) || 0 }))
    .filter(i => i.codigo && i.quantidade > 0);
  const fechado = await fecharPedidoZen({ ...pedido, zen_pedido_id: saleId, itens: codigos }, reaberto.antes);
  passos.push(`ordem nova ${fechado.ordemSeparacaoId || '—'}`);

  // 5. Nota de novo (só se a separação voltou a ficar finalizada)
  let notaId = null, romaneioNovo = null, avisoNota = null;
  const separacaoOk = !reaberto.antes?.separada || (fechado.refeito && !fechado.refeito.erro && fechado.refeito.finalizada && !(fechado.refeito.faltas || []).length);
  if (reaberto.antes?.separada && separacaoOk && fechado.ordemSeparacaoId) {
    try {
      const r = await finalizarRomaneioZen({ ...pedido, zen_pedido_id: saleId, zen_ordem_separacao_id: fechado.ordemSeparacaoId });
      notaId = r.notaId; romaneioNovo = r.romaneioId;
      try {
        const nota = await erp.notasSaida.porId(notaId);
        if (nota && String(nota.properties?.comments || '') !== obsNova) {
          nota.properties = { ...(nota.properties || {}), comments: obsNova };
          await erp.notasSaida.salvar(nota);
        }
      } catch { /* observação da nota: melhor esforço */ }
      passos.push(`nota nova ${notaId} (baixa de estoque)`);
    } catch (err) { avisoNota = `não consegui gerar a nota nova: ${err.message}`; }
  } else if (reaberto.antes?.separada) {
    avisoNota = 'a separação não voltou inteira (veja as faltas): finalize a separação e gere a nota depois';
  }
  return { zenPedidoId: saleId, ordemSeparacaoId: fechado.ordemSeparacaoId, ordemCancelada: reaberto.ordemCancelada,
    refeito: fechado.refeito, notaId, romaneioId: romaneioNovo, avisoNota, observacao: obsNova, passos };
}

// Reserva da ordem nova: inicia, aloca as mesmas linhas (ou outra livre igual: mesmo
// produto, endereço e serial) e, se a antiga estava finalizada, finaliza também.
async function refazerSeparacao(ordemId, antes) {
  const ordem = await erp.ordensSeparacao.porId(ordemId);
  const reservaId = ordem?.reservation?.id;
  if (!reservaId) throw new Error(`a ordem ${ordemId} veio sem reserva`);
  const reservadoDoSku = async (sku) => ((await erp.estoque.linhasDoPedido({ q: `reservation.id==${reservaId};productPacking.product.code=='${sku}'`, max: 1000 })) || [])
    .reduce((t, l) => t + (Number(l.quantity) || 0), 0);

  let reserva = await erp.reservas.porId(reservaId);
  if (!['STARTED', 'FINISHED'].includes(reserva?.status)) {
    await erp.reservas.iniciar(reservaId);
  }

  const faltas = [];
  let alocadas = 0;
  for (const l of antes.linhas) {
    let falta = l.qtd;
    const candidatas = [];
    const mesma = ((await erp.estoque.linhasDoPedido({ q: `id==${l.id}`, max: 1 })) || [])[0];
    if (mesma && Number(mesma.reservation?.id || 0) === 0) candidatas.push(mesma);
    const filtro = [`reservation.id==0`, `productPacking.product.code=='${l.sku}'`,
      l.endereco ? `address.code=='${l.endereco}'` : null, l.serial ? `serial.code=='${l.serial}'` : null].filter(Boolean).join(';');
    for (const c of ((await erp.estoque.linhasDoPedido({ q: filtro, max: 50 })) || [])) if (!candidatas.some(x => x.id === c.id)) candidatas.push(c);
    for (const c of candidatas) {
      if (falta <= 0) break;
      const n = Math.min(falta, Number(c.quantity) || 0);
      if (n <= 0) continue;
      const antesSku = await reservadoDoSku(l.sku);
      try { await erp.reservas.alocar(reservaId, c.id, n); } catch { /* confere abaixo */ }
      if ((await reservadoDoSku(l.sku)) - antesSku >= n) { falta -= n; alocadas += n; }
    }
    if (falta > 0) faltas.push(`${l.sku}${l.serial ? ` ${l.serial}` : ''}: ${falta}`);
  }

  let finalizada = false;
  if (!faltas.length && antes.reservaStatus === 'FINISHED') {
    await erp.reservas.finalizar(reservaId);
    finalizada = true;
    if (antes.romaneioStatus === 'PACKED' && ordem?.outgoingList?.id) {
      await erp.romaneio.embalar(ordem.outgoingList.id).catch(() => {});
    }
  }
  return { reservaId, alocadas, faltas, finalizada };
}

// ============================================================
// Cancelar (coluna Aprovado/Recusado) — desfaz tudo e exclui o pedido no Zen
// ============================================================
//   1. Cancela a ordem de separação (mesma sequência do Aprovado Parcial:
//      embala romaneio, reverte reserva, desaloca, desfaz a ordem)
//   2. Volta o pedido pra preparação
//   3. Exclui o pedido de venda (DELETE /sale/sale/{id}); se o Zen não deixar
//      com itens, exclui os itens primeiro
// Idempotente: pedido que já não existe no Zen conta como excluído.
export async function excluirPedidoVendaZen(pedido) {
  const saleId = pedido.zen_pedido_id;
  if (!saleId) return { excluido: false, semPedido: true };

  let venda;
  try {
    venda = await erp.pedidosVenda.porId(saleId);
  } catch (err) {
    if (/→ 404/.test(err.message)) return { excluido: true, jaNaoExistia: true };
    throw err;
  }
  if (!venda?.id) return { excluido: true, jaNaoExistia: true };

  const ordemCancelada = venda.pickingOrder?.id || null;
  if (ordemCancelada) {
    await cancelarOrdemSeparacao(saleId, ordemCancelada);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status === 'APPROVED') {
    await erp.pedidosVenda.desfazerAprovacao(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status === 'PREPARED') {
    await erp.pedidosVenda.desfazerPreparo(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }

  try {
    await erp.pedidosVenda.excluir(saleId);
  } catch (errExcluir) {
    // Tenta de novo sem os itens
    const itens = await erp.pedidosVenda.itens({ q: `sale.id==${saleId}`, max: 200 });
    for (const item of itens || []) await erp.pedidosVenda.excluirItem(item.id);
    try {
      await erp.pedidosVenda.excluir(saleId);
    } catch (err2) {
      throw new Error(`Desfiz a separação, mas o Zen não deixou excluir o pedido ${saleId} (status ${venda.status}): ${err2.message}`);
    }
  }
  return { excluido: true, ordemCancelada };
}

// ============================================================
// Peças mudaram no Pipefy -> acerta o pedido no Zen
// ============================================================
//   1. Compara os itens do card com os do pedido de venda; se já batem, não mexe
//   2. Desfaz a ordem de separação (mesma sequência do Aprovado Parcial)
//   3. Volta o pedido pra preparação, exclui os itens que saíram ou mudaram
//      de quantidade
//   4. criarPedidoVendaZen inclui os que faltam, prepara, aprova e gera a
//      nova ordem de separação
export async function atualizarItensPedidoZen(pedido) {
  const saleId = pedido.zen_pedido_id;
  if (!saleId) throw new Error('Pedido sem pedido de venda no Zen.');

  const desejados = new Map();
  for (const i of pedido.itens || []) {
    const cod = normCodigo(i.codigo);
    if (!cod || !(Number(i.quantidade) > 0) || desejados.has(cod)) continue;
    desejados.set(cod, i);
  }
  if (desejados.size === 0) throw new Error('O card ficou sem peças — nesse caso cancele o pedido.');

  let venda = await erp.pedidosVenda.porId(saleId);
  if (venda.status === 'CANCELED') throw new Error(`Pedido ${saleId} está cancelado no Zen.`);

  const itensAtuais = await erp.pedidosVenda.itens({ q: `sale.id==${saleId}`, max: 200 }) || [];
  const noZen = new Map(itensAtuais.map(i => [normCodigo(i.productPacking?.code), i]));
  const removidos = [], alterados = [], adicionados = [];
  for (const [cod, item] of noZen) {
    const quer = desejados.get(cod);
    if (!quer) removidos.push(cod);
    else if (Number(item.quantity) !== Number(quer.quantidade)) alterados.push(cod);
  }
  for (const cod of desejados.keys()) if (!noZen.has(cod)) adicionados.push(cod);

  if (!removidos.length && !alterados.length && !adicionados.length) {
    return { semAlteracao: true, ordemSeparacaoId: venda.pickingOrder?.id || null };
  }

  // Desfaz a separação e volta pra preparação
  if (venda.pickingOrder?.id) {
    await cancelarOrdemSeparacao(saleId, venda.pickingOrder.id);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status === 'APPROVED') {
    await erp.pedidosVenda.desfazerAprovacao(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status === 'PREPARED') {
    await erp.pedidosVenda.desfazerPreparo(saleId);
    venda = await erp.pedidosVenda.porId(saleId);
  }
  if (venda.status !== 'PREPARING') {
    throw new Error(`Pedido ${saleId} no Zen ficou com status ${venda.status} — não consegui voltar pra preparação.`);
  }

  // Tira os que saíram ou mudaram de quantidade (os de quantidade nova entram de novo abaixo)
  const itensPrep = await erp.pedidosVenda.itens({ q: `sale.id==${saleId}`, max: 200 }) || [];
  for (const item of itensPrep) {
    const cod = normCodigo(item.productPacking?.code);
    const quer = desejados.get(cod);
    if (!quer || Number(item.quantity) !== Number(quer.quantidade)) {
      await erp.pedidosVenda.excluirItem(item.id);
    }
  }

  const novo = await criarPedidoVendaZen({ ...pedido, zen_pedido_id: saleId, itens: [...desejados.values()] });
  return { zenPedidoId: saleId, ordemSeparacaoId: novo.ordemSeparacaoId, adicionados, removidos, alterados };
}

// ── Homologação Sankhya (21/12/2026) ──
// O NUNOTA fica em pedidos_orcamento.sankhya_nunota (coluna só usada na homologação; o zen_pedido_id copiado
// da produção é do Zen e não serve para o Sankhya). Se o card já tem pedido no Sankhya, não cria outro.
let colunaSankhyaOk = false;
async function criarPedidoOrcamentoSankhya(pedido, itens) {
  if (!colunaSankhyaOk) {
    await query(`ALTER TABLE pedidos_orcamento ADD COLUMN IF NOT EXISTS sankhya_nunota BIGINT`);
    colunaSankhyaOk = true;
  }
  const atual = (await query(`SELECT sankhya_nunota FROM pedidos_orcamento WHERE id = $1`, [pedido.id])).rows[0]?.sankhya_nunota;
  if (atual) {
    let cab = await lerCabecalhoPedido(atual).catch(() => null);
    if (cab && cab.STATUSNOTA !== 'L') {
      // Pedido já criado mas parado "A confirmar" (ex.: preço abaixo da tabela): ajusta a tabela e confirma de novo
      await ajustarPrecosTabela(itens.map(i => ({ codigoProduto: i.codigo, valorUnitario: Number(i.valor_unitario) || 0 })));
      const conf = await confirmarNotaSankhya(atual);
      cab = await lerCabecalhoPedido(atual).catch(() => cab);
      if (cab?.STATUSNOTA !== 'L') {
        const motivo = [].concat(conf?.avisos?.aviso || []).map(a => a?.$ || a).filter(Boolean).join(' ');
        throw Object.assign(new Error(`Sankhya: pedido ${atual} continua a confirmar${motivo ? ` — ${motivo}` : ''}`), { zenPedidoId: Number(atual) });
      }
    }
    if (cab) return { zenPedidoId: Number(atual), ordemSeparacaoId: Number(atual), itensIncluidos: 0, criadoAgora: false, sankhya: cab };
  }
  const r = await criarPedidoVendaSankhya({
    documento: pedido.cliente_cnpj,
    perfil: 'ORCAMENTO',
    observacao: [`ORÇAMENTO #${pedido.numero_pedido || pedido.id}`, montarObservacoes(pedido)].filter(Boolean).join('\n'),
    itens: itens.map(i => ({ codigoProduto: i.codigo, quantidade: i.quantidade, valorUnitario: Number(i.valor_unitario) || 0 })),
  });
  await query(`UPDATE pedidos_orcamento SET sankhya_nunota = $2 WHERE id = $1`, [pedido.id, r.nunota]);
  const motivoSankhya = [].concat(r.confirmacao?.avisos?.aviso || []).map(a => a?.$ || a).filter(Boolean).join(' ');
  const precos = (r.precosAjustados || []).map(p => `${p.codigoProduto}: R$ ${p.de} → R$ ${p.para}`).join(', ');
  if (!r.liberadoWms) throw Object.assign(new Error(`Sankhya: pedido ${r.nunota} criado, mas ${r.avisos.join('; ') || 'não ficou liberado'}${motivoSankhya ? ` — ${motivoSankhya}` : ''}`), { zenPedidoId: r.nunota });
  return { zenPedidoId: r.nunota, ordemSeparacaoId: r.nunota, itensIncluidos: itens.length, criadoAgora: true, sankhya: r.cabecalho, precosAjustados: precos || null };
}
