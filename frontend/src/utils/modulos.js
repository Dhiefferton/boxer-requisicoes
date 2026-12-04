// ============================================================
// utils/modulos.js — Armazém (WMS) e Frotas na tela inicial
// ============================================================
// WMS (/wms) e Frotas (/frotas) abrem DENTRO do Boxer Operações (04/12/2026: o WMS também).
// O coletor do WMS continua existindo como app separado para os celulares do armazém.
// Endereços: os de baixo, ou as variáveis do projeto na Vercel (VITE_WMS_URL, VITE_COLETOR_URL, VITE_FROTAS_URL).
// ============================================================
const limpo = (u) => String(u || '').trim().replace(/\/+$/, '');
export const ENDERECOS = {
  wms: limpo(import.meta.env.VITE_WMS_URL),
  coletor: limpo(import.meta.env.VITE_COLETOR_URL || 'https://boxer-wms-coletor.vercel.app'),
  frotas: limpo(import.meta.env.VITE_FROTAS_URL || 'https://boxer-frotas.vercel.app'),
};
// O painel e o coletor do WMS usam endereço com "#" (ex.: /#/pedidos); o Frotas, endereço normal
const COM_CERQUILHA = new Set(['wms', 'coletor']);
export const enderecoDe = (item) => {
  const base = ENDERECOS[item.base];
  if (!base) return null;
  if (item.caminho === '/') return `${base}/`;
  return COM_CERQUILHA.has(item.base) ? `${base}/#${item.caminho}` : `${base}${item.caminho}`;
};

// tela = chave em utils/telas.js (quem pode abrir); base = qual endereço; caminho = página dentro dele
export const MODULOS = [
  {
    // 04/12/2026: o WMS abre DENTRO do Operações (rota /wms), igual ao Frotas. "perm" = permissão do WMS
    // (catálogo do wms-api): o menu mostra só o que a pessoa pode usar no WMS (depois de abrir o WMS uma vez).
    // "basico" = aparece enquanto o menu ainda não sabe as permissões do WMS da pessoa.
    // "secao" = telas do coletor ficam no fim, separadas por uma linha (dash em cima, coletor embaixo).
    chave: 'wms', nome: 'Armazém (WMS)', resumo: 'recebimento, endereços, separação, embarque',
    itens: [
      { chave: 'wms_painel', base: 'wms', caminho: '/', nome: 'Mapa de ruas', desc: 'Visão do armazém', icone: 'painel', perm: 'dash.mapa', basico: true },
      { chave: 'wms_pedidos', base: 'wms', caminho: '/pedidos', nome: 'Ordens de separação', desc: 'Fila de separação', icone: 'pedidos', perm: 'dash.pedidos', basico: true },
      { chave: 'wms_envios', base: 'wms', caminho: '/envios', nome: 'Envios', desc: 'Minutas por transportadora', icone: 'envios', perm: 'dash.envios' },
      { chave: 'wms_inventario', base: 'wms', caminho: '/divergencias', nome: 'Inventário', desc: 'Contagens e divergências', icone: 'inventario', perm: 'dash.divergencias' },
      { chave: 'wms_produtos', base: 'wms', caminho: '/produtos', nome: 'Produtos', desc: 'Cadastro do WMS', icone: 'produtos', perm: 'dash.produtos' },
      { chave: 'wms_unidades', base: 'wms', caminho: '/unidades', nome: 'Unidades', desc: 'Seriais e unidades', icone: 'unidades', perm: 'dash.unidades' },
      { chave: 'wms_entradas', base: 'wms', caminho: '/entradas-manuais', nome: 'Entradas manuais', desc: 'Entrada sem NF', icone: 'entradas', perm: 'dash.entradas_manuais' },
      { chave: 'wms_reposicao', base: 'wms', caminho: '/reposicao-kanban', nome: 'Reposição (Kanban)', desc: 'Picking e pulmão', icone: 'reposicao', perm: 'dash.reposicao_kanban', basico: true },
      { chave: 'wms_pulmao', base: 'wms', caminho: '/estoque-pulmao', nome: 'Estoque Pulmão', desc: 'Pallets no pulmão', icone: 'pulmao', perm: 'dash.estoque_pulmao' },
      { chave: 'wms_producao', base: 'wms', caminho: '/ordens-producao', nome: 'Ordens de produção', desc: 'Produção', icone: 'producao', perm: 'dash.ordens_producao' },
      { chave: 'wms_lote', base: 'wms', caminho: '/controle-lote', nome: 'Controle de lote', desc: 'Lotes e reconciliação', icone: 'lote', perm: 'dash.controle_lote' },
      { chave: 'wms_historico', base: 'wms', caminho: '/historico', nome: 'Histórico (jornada)', desc: 'Serial e pedido', icone: 'historico', perm: 'dash.historico', basico: true },
      { chave: 'wms_relatorios', base: 'wms', caminho: '/relatorios', nome: 'Relatórios do WMS', desc: 'Relatórios e Excel', icone: 'relatorios', perm: 'dash.relatorios' },
      { chave: 'wms_colaboradores', base: 'wms', caminho: '/colaboradores', nome: 'Colaboradores do WMS', desc: 'Usuários do WMS', icone: 'usuarios', perm: 'dash.colaboradores' },
      { chave: 'wms_perfis_fiscais', base: 'wms', caminho: '/perfis-fiscais-devolucao', nome: 'Perfis fiscais (Devolução)', desc: 'Devolução', icone: 'configuracoes', perm: 'dash.perfis_fiscais' },
      { chave: 'wms_perfis_separacao', base: 'wms', caminho: '/perfis-separacao', nome: 'Perfis de separação', desc: 'Separação', icone: 'configuracoes', perm: 'dash.perfis_separacao' },
      { chave: 'wms_carga_almox', base: 'wms', caminho: '/carga-almoxarifado', nome: 'Carga do almoxarifado (Zen)', desc: 'Almoxarifado', icone: 'configuracoes', perm: 'dash.carga_almoxarifado' },
      { chave: 'wms_acessos', base: 'wms', caminho: '/acessos', nome: 'Controle de acesso do WMS', desc: 'Perfis e permissões', icone: 'acessos', perm: 'dash.acessos' },
      { chave: 'wms_coletor', base: 'wms', caminho: '/coletor', nome: 'Menu do coletor', desc: 'Todas as telas do coletor', secao: 'Coletor', icone: 'coletor', basico: true },
      { chave: 'wms_col_recebimento', base: 'wms', caminho: '/coletor/nf-importacao', nome: 'Recebimento (NF)', desc: 'Entrada por nota', secao: 'Coletor', icone: 'entradas', perm: 'col.nf_importacao' },
      { chave: 'wms_col_devolucao', base: 'wms', caminho: '/coletor/nf-devolucao', nome: 'Devolução (NF)', desc: 'Nota de devolução', secao: 'Coletor', icone: 'devolucao', perm: 'col.nf_devolucao' },
      { chave: 'wms_col_almox_conferencia', base: 'wms', caminho: '/coletor/almox-conferencia', nome: 'Conferência Almoxarifado', desc: 'Almoxarifado vertical', secao: 'Coletor', icone: 'conferencia', perm: 'col.almox_conferencia', flag: 'almox_vertical_recebimento' },
      { chave: 'wms_col_almox_guardar', base: 'wms', caminho: '/coletor/almox-guardar', nome: 'Guardar no vertical (Almox)', desc: 'Almoxarifado vertical', secao: 'Coletor', icone: 'pulmao', perm: 'col.almox_guardar', flag: 'almox_vertical_recebimento' },
      { chave: 'wms_col_almox_reposicao', base: 'wms', caminho: '/coletor/almox-reposicao', nome: 'Reposição caixa bin (Almox)', desc: 'Almoxarifado vertical', secao: 'Coletor', icone: 'reposicao', perm: 'col.almox_reposicao', flag: 'almox_vertical_recebimento' },
      { chave: 'wms_separacao', base: 'wms', caminho: '/coletor/separacao-erp', nome: 'Separação', desc: 'Bipagem dos pedidos', secao: 'Coletor', icone: 'separacao', perm: 'col.separacao', basico: true },
      { chave: 'wms_col_baixa', base: 'wms', caminho: '/coletor/baixa-requisicao', nome: 'Baixa requisição', desc: 'Baixa de requisição', secao: 'Coletor', icone: 'baixa', perm: 'col.baixa_requisicao' },
      { chave: 'wms_col_transferencia', base: 'wms', caminho: '/coletor/transferencia-deposito', nome: 'Transferência de Depósito', desc: 'Entre depósitos', secao: 'Coletor', icone: 'transferencia', perm: 'col.transferencia' },
      { chave: 'wms_col_estoque_devolucao', base: 'wms', caminho: '/coletor/estoque-devolucao', nome: 'Estoque Devolução', desc: 'Posições de devolução', secao: 'Coletor', icone: 'devolucao', perm: 'col.estoque_devolucao' },
      { chave: 'wms_conferencia', base: 'wms', caminho: '/coletor/conferencia-erp', nome: 'Conferência de embarque', desc: 'Conferência dos volumes', secao: 'Coletor', icone: 'conferencia', perm: 'col.conferencia', basico: true },
      { chave: 'wms_col_picking', base: 'wms', caminho: '/coletor/picking', nome: 'Picking (repor)', desc: 'Reposição do picking', secao: 'Coletor', icone: 'reposicao', perm: 'col.picking' },
      { chave: 'wms_col_pulmao', base: 'wms', caminho: '/coletor/pulmao', nome: 'Estoque Pulmão → Vertical', desc: 'Guardar do pulmão', secao: 'Coletor', icone: 'pulmao', perm: 'col.pulmao' },
      { chave: 'wms_col_inventario', base: 'wms', caminho: '/coletor/inventario', nome: 'Contagem de inventário', desc: 'Contar no coletor', secao: 'Coletor', icone: 'inventario', perm: 'col.inventario' },
      { chave: 'wms_col_reimprimir', base: 'wms', caminho: '/coletor/reimprimir-etiquetas', nome: 'Reimprimir etiquetas', desc: 'Etiquetas', secao: 'Coletor', icone: 'etiqueta', perm: 'col.reimprimir' },
    ],
  },
  {
    chave: 'frotas', nome: 'Frotas', resumo: 'veículos, viagens, checklist, custos',
    itens: [
      { chave: 'frotas_painel', base: 'frotas', caminho: '/', nome: 'Painel da frota', desc: 'Visão geral', icone: 'painel' },
      { chave: 'frotas_agenda', base: 'frotas', caminho: '/agenda', nome: 'Agenda da frota', desc: 'Reservas e saídas', icone: 'agenda' },
      { chave: 'frotas_viagens', base: 'frotas', caminho: '/viagens', nome: 'Viagens', desc: 'Em andamento e feitas', icone: 'viagens' },
      { chave: 'frotas_operacoes', base: 'frotas', caminho: '/operacoes', nome: 'Centro de operações', desc: 'Frota em tempo real', icone: 'operacoes' },
      { chave: 'frotas_veiculos', base: 'frotas', caminho: '/veiculos', nome: 'Veículos', desc: 'Cadastro e situação', icone: 'frotas' },
      { chave: 'frotas_motoristas', base: 'frotas', caminho: '/motoristas', nome: 'Motoristas', desc: 'Cadastro de motoristas', icone: 'motoristas' },
      { chave: 'frotas_combustivel', base: 'frotas', caminho: '/combustivel', nome: 'Combustível', desc: 'Abastecimentos', icone: 'combustivel' },
      { chave: 'frotas_custo', base: 'frotas', caminho: '/custo-viagem', nome: 'Custo de viagem', desc: 'Frota × transportadora', icone: 'custo' },
      { chave: 'frotas_manutencao', base: 'frotas', caminho: '/manutencao', nome: 'Manutenção', desc: 'Revisões e consertos', icone: 'manutencao' },
      { chave: 'frotas_documentos', base: 'frotas', caminho: '/documentos', nome: 'Documentos', desc: 'Licenciamento e seguros', icone: 'documentos' },
      { chave: 'frotas_checklist', base: 'frotas', caminho: '/checklist', nome: 'Checklist', desc: 'Conferência do veículo', icone: 'checklist' },
      { chave: 'frotas_relatorios', base: 'frotas', caminho: '/relatorios', nome: 'Relatórios', desc: 'Relatórios da frota', icone: 'relatorios' },
      { chave: 'frotas_motorista', base: 'frotas', caminho: '/motorista', nome: 'Minha viagem', desc: 'Tela do motorista', icone: 'motorista' },
    ],
  },
];

// Abre o WMS / coletor / Frotas em outra aba JÁ LOGADO (login único): pede um código de uso único ao servidor
// e manda junto no endereço (?sso= para o WMS, ?sso_th= para o Frotas). Se não der, abre normal (tela de login deles).
export async function abrirComLogin(item, url) {
  const janela = window.open('', '_blank');
  if (!janela) { window.location.href = url; return; }
  let destino = url;
  try {
    const { default: api } = await import('../services/api');
    const { data } = await api.post('/sso/codigo', { destino: item.base }, { timeout: 15000 });
    const u = new URL(url);
    if (data?.codigo) u.searchParams.set('sso', data.codigo);
    if (data?.token_hash) u.searchParams.set('sso_th', data.token_hash);
    destino = u.toString();
  } catch { /* abre sem login único */ }
  janela.location.href = destino;
}

// Endereço interno (rota) de um item de módulo: /wms/... ou /frotas/...
export const rotaDe = (item) => `/${item.base}${item.caminho === '/' ? '' : item.caminho}`;

// Permissões do WMS da pessoa (guardadas pelo login do WMS neste navegador). null = ainda não sabe.
export function permissoesWms() {
  try {
    const c = JSON.parse(localStorage.getItem('wms_colaborador') || 'null');
    return Array.isArray(c?.permissoes) ? c.permissoes : null;
  } catch { return null; }
}
// Função (flag) do WMS ligada para a pessoa? (Controle de acesso › Funções do WMS)
export function flagWms(chave) {
  try { return JSON.parse(localStorage.getItem('wms_colaborador') || 'null')?.flags?.[chave] === true; } catch { return false; }
}
// O item do WMS entra no menu? (sem informação: só os básicos)
export function itemWmsVisivel(item, perms) {
  if (!perms) return !!item.basico;
  if (item.flag && !flagWms(item.flag)) return false; // tela que só aparece com a função ligada no WMS
  if (!item.perm) return true;
  return perms.includes('*') || perms.includes(item.perm);
}
