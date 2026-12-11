// ============================================================
// utils/telas.js — Telas que cada colaborador vê e mexe
// ============================================================
// No cadastro (Admin > Usuários > Editar) o admin escolhe, por tela:
//   (sem escolha) = padrão do perfil   'nenhum' = sem acesso
//   'ver' = só ver                      'editar' = ver e mexer
// Admin vê e mexe em tudo. O servidor também bloqueia (não é só o menu).
// Manter o catálogo igual a backend/src/middlewares/telas.js
// ============================================================
import { ORCAMENTOS_SOMENTE_LEITURA } from './acessoOrcamentos';
import { INVENTARIO_COLABORADORES, RECONTAGEM_EMAILS } from './acessoInventario';

const perfilEm = (u, ...p) => p.includes(u?.perfil);
const doSetor = (u, setor) => (u?.departamento_nome || '').trim().toLowerCase() === setor.toLowerCase();
const email = (u) => String(u?.email || '').trim().toLowerCase();

// legado: acesso que o perfil já tinha antes desta configuração
export const TELAS = [
  { chave: 'catalogo',   nome: 'Catálogo / Requisição', rotas: ['/catalogo', '/revisao'], legado: () => 'editar' },
  { chave: 'historico',  nome: 'Histórico',             rotas: ['/historico'],            legado: () => 'editar' },
  { chave: 'operador',   nome: 'Operador',              rotas: ['/operador'],             legado: u => perfilEm(u, 'operador', 'admin') ? 'editar' : 'nenhum' },
  { chave: 'inventario', nome: 'Inventário',            rotas: ['/inventario'],
    legado: u => (perfilEm(u, 'operador', 'admin') || INVENTARIO_COLABORADORES.includes(email(u))) ? 'editar' : 'nenhum' },
  { chave: 'entradas',   nome: 'Entradas',              rotas: ['/entradas'],             legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'estoque',    nome: 'Estoque',               rotas: ['/estoque'],              legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'admin',      nome: 'Admin',                 rotas: ['/admin'],                legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'mrp',        nome: 'MRP',                   rotas: ['/mrp'],                  legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'compras',    nome: 'Compras',               rotas: ['/compras'],              legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'necessidade_pecas', nome: 'Necessidade de Peças', rotas: ['/necessidade-pecas'],
    legado: u => (perfilEm(u, 'admin') || doSetor(u, 'Sac / Suporte')) ? 'editar' : 'nenhum' },
  { chave: 'integracoes', nome: 'Integrações (API)', rotas: ['/integracoes'],
    legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'relatorios', nome: 'Relatórios', rotas: ['/relatorios'],
    legado: u => perfilEm(u, 'operador', 'admin') ? 'editar' : 'nenhum' },
  { chave: 'lojinha',    nome: 'Lojinha Boxer',         rotas: ['/lojinha'],
    legado: u => (perfilEm(u, 'operador', 'admin') || doSetor(u, 'Sac / Suporte')) ? 'editar' : 'nenhum' },
  { chave: 'logistica_cif', nome: 'Garantia - Boxer Soldas', rotas: ['/logistica-cif'],
    legado: u => (perfilEm(u, 'operador', 'admin') || doSetor(u, 'Sac / Suporte')) ? 'editar' : 'nenhum' },
  { chave: 'armazenamento', nome: 'Armazenamento (vídeos)', rotas: ['/armazenamento'], legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'databases',  nome: 'Databases',             rotas: ['/databases'],            legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  { chave: 'telas',      nome: 'Telas (criar e renomear)', rotas: ['/construtor'],             legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  // Outros sistemas abertos pela tela inicial (cada um continua com o próprio acesso lá dentro)
  // Sem acesso por padrão: libera por pessoa em Admin › Usuários (admin sempre tem)
  // 10/12/2026: WMS liberado para todos, igual ao link antigo — quem decide o que cada um vê e mexe
  // são as permissões do próprio WMS (Controle de acesso do WMS). Precisa ter colaborador no WMS com o mesmo e-mail.
  { chave: 'wms',        nome: 'Armazém (WMS)',         rotas: ['/wms'],                        legado: () => 'editar', sempre: 'editar' },
  { chave: 'frotas',     nome: 'Frotas',                rotas: ['/frotas'],               legado: () => 'nenhum' },
  // Painel Logístico (mesma tela, mesmo login): "Só ver" = leitura; "Ver e mexer" = importa planilhas e grava metas
  { chave: 'painel',     nome: 'Painel Logístico',      rotas: ['/painel-logistico'],     legado: u => perfilEm(u, 'admin') ? 'editar' : 'nenhum' },
  // Agenda Boxer (11/12/2026): uso opcional, liberada para todos; cada um vê só o que é seu ou compartilhado com ele
  { chave: 'agenda',     nome: 'Agenda Boxer',          rotas: ['/agenda'],               legado: () => 'editar', sempre: 'editar' },
  { chave: 'orcamentos', nome: 'Orçamentos',            rotas: ['/pedidos-orcamento'],
    legado: u => perfilEm(u, 'operador', 'admin') ? 'editar' : ORCAMENTOS_SOMENTE_LEITURA.includes(email(u)) ? 'ver' : 'nenhum' },
];
export const NIVEIS = [
  { valor: 'nenhum', nome: 'Sem acesso' },
  { valor: 'ver',    nome: 'Só ver' },
  { valor: 'editar', nome: 'Ver e mexer' },
];
export const nomeNivel = (v) => NIVEIS.find(n => n.valor === v)?.nome || v;

/** 'editar' | 'ver' | 'nenhum' para o usuário logado (ou para um usuário da lista do Admin). */
export function nivelTela(usuario, chave) {
  // Telas criadas pelo admin (quadro_<id>): admin mexe; os outros só se liberado no cadastro
  if (/^quadro_\d+$/.test(String(chave || ''))) {
    if (!usuario) return 'nenhum';
    if (usuario.perfil === 'admin') return 'editar';
    const v = usuario.telas?.[chave];
    return ['ver', 'editar'].includes(v) ? v : 'nenhum';
  }
  const t = TELAS.find(x => x.chave === chave);
  if (!t || !usuario) return 'nenhum';
  if (usuario.perfil === 'admin') return 'editar';
  if (t.sempre) return t.sempre;
  const escolhido = usuario.telas?.[chave];
  if (['nenhum', 'ver', 'editar'].includes(escolhido)) return escolhido;
  return t.legado(usuario);
}
export const veTela = (usuario, chave) => nivelTela(usuario, chave) !== 'nenhum';
export const mexeTela = (usuario, chave) => nivelTela(usuario, chave) === 'editar';

/** Tela da rota atual (ex.: /inventario/12/contar → inventario). */
export function telaDaRota(caminho) {
  const p = String(caminho || '');
  const q = p.match(/^\/quadro\/(\d+)/);
  if (q) return `quadro_${q[1]}`;
  return TELAS.find(t => t.rotas.some(r => p === r || p.startsWith(r + '/')))?.chave || null;
}

// ── Botões liberados por colaborador (Admin > Usuários > Editar, embaixo de cada tela)
// Sem escolha = padrão (só o admin; recontagem/finalizar: o Alexsander). Admin sempre tem todos.
// Manter igual a BOTOES em backend/src/middlewares/telas.js
const recontador = (u) => RECONTAGEM_EMAILS.includes(email(u));
const avisoRetirada = (u) => email(u) === 'lawany.rosa@boxersoldas.com.br'; // e-mail de pronto p/ retirada: padrão a Lawany
const adminOuOperador = (u) => perfilEm(u, 'admin', 'operador'); // colunas "só admin": admin e operador movem
export const BOTOES = [
  { chave: 'cat_maquinas',      tela: 'catalogo',   nome: 'Ver e pedir itens da categoria Máquinas' },
  { chave: 'orc_novo_card',     tela: 'orcamentos', nome: 'Novo card' },
  { chave: 'orc_trazer_pipefy', tela: 'orcamentos', nome: 'Trazer do Pipefy' },
  { chave: 'orc_movimentacao',  tela: 'orcamentos', nome: 'Movimentação (relatório)' },
  { chave: 'orc_historico',     tela: 'orcamentos', nome: 'Histórico do card' },
  { chave: 'orc_campos',        tela: 'orcamentos', nome: 'Preencher os campos da fase atual' },
  { chave: 'orc_editar_fase',   tela: 'orcamentos', nome: 'Editar fases anteriores' },
  { chave: 'orc_mover',         tela: 'orcamentos', nome: 'Mover para qualquer coluna (arrastar e colunas restritas)', legado: adminOuOperador },
  { chave: 'orc_pecas_zen',     tela: 'orcamentos', nome: 'Atualizar peças no Zen' },
  { chave: 'orc_forma_pagamento', tela: 'orcamentos', nome: 'Alterar forma de pagamento no Zen (faturado)' },
  { chave: 'orc_aviso_retirada', tela: 'orcamentos', nome: 'Receber e-mail: equipamento pronto p/ retirada (Próprio nominal em Período de entrega)', legado: avisoRetirada },
  { chave: 'orc_configurar',    tela: 'orcamentos', nome: 'Configurar colunas e campos (engrenagem)' },
  { chave: 'loj_movimentacao',  tela: 'lojinha',    nome: 'Movimentação (relatório)' },
  { chave: 'loj_editar_fase',   tela: 'lojinha',    nome: 'Editar fases anteriores' },
  { chave: 'loj_mover_admin',   tela: 'lojinha',    nome: 'Mover para colunas restritas (admin e operador)', legado: adminOuOperador },
  { chave: 'loj_configurar',    tela: 'lojinha',    nome: 'Configurar colunas e campos (engrenagem)' },
  { chave: 'cif_trazer_pipefy', tela: 'logistica_cif', nome: 'Trazer do Pipefy' },
  { chave: 'cif_movimentacao',  tela: 'logistica_cif', nome: 'Movimentação (relatório)' },
  { chave: 'cif_editar_fase',   tela: 'logistica_cif', nome: 'Editar fases anteriores' },
  { chave: 'cif_mover_admin',   tela: 'logistica_cif', nome: 'Mover para colunas restritas (admin e operador)', legado: adminOuOperador },
  { chave: 'cif_orcamento_perda', tela: 'logistica_cif', nome: 'Criar orçamento (perda de garantia) — mesmo só vendo a tela', legado: () => true },
  { chave: 'cif_aviso_retirada', tela: 'logistica_cif', nome: 'Receber e-mail: equipamento pronto p/ retirada (Próprio nominal em Período de entrega)', legado: avisoRetirada },
  { chave: 'cif_excluir',       tela: 'logistica_cif', nome: 'Excluir card' },
  { chave: 'cif_configurar',    tela: 'logistica_cif', nome: 'Configurar colunas e campos (engrenagem)' },
  { chave: 'inv_recontagem',    tela: 'inventario', nome: 'Fazer a recontagem', legado: recontador },
  { chave: 'inv_finalizar',     tela: 'inventario', nome: 'Finalizar inventário e marcar ajuste no Zen', legado: recontador },
  { chave: 'inv_cancelar',      tela: 'inventario', nome: 'Cancelar inventário' },
  { chave: 'inv_marketplace',   tela: 'inventario', nome: 'Gerar relatório de reposição (Marketplace)' },
  { chave: 'nec_revisar',       tela: 'necessidade_pecas', nome: 'Revisar, aprovar, recusar e relatórios' },
  { chave: 'nec_comex',         tela: 'necessidade_pecas', nome: 'Acompanhamento Comex (marcar pedido ao fornecedor)' },
];
/** Padrão do botão (sem escolha no cadastro). */
export function botaoPadrao(usuario, chave) {
  if (usuario?.perfil === 'admin') return true;
  const b = BOTOES.find(x => x.chave === chave);
  return !!(b?.legado && b.legado(usuario));
}
/** O usuário tem o botão? Admin sempre; senão o escolhido no cadastro; sem escolha = padrão. */
export function temBotao(usuario, chave) {
  if (!usuario) return false;
  if (usuario.perfil === 'admin') return true;
  const escolhido = usuario.telas?._botoes?.[chave];
  if (typeof escolhido === 'boolean') return escolhido;
  return botaoPadrao(usuario, chave);
}
/** Botões de uma tela como objeto: podeNaTela(u, 'orcamentos') → { novo_card: true, mover: false, … } */
export function podeNaTela(usuario, tela) {
  return Object.fromEntries(BOTOES.filter(b => b.tela === tela).map(b => [b.chave.replace(/^[a-z]+_/, ''), temBotao(usuario, b.chave)]));
}

/** Telas do sistema + telas criadas pelo admin (para Admin > Usuários), com os nomes renomeados. */
export function telasComQuadros(quadros = [], nomes = {}) {
  return [
    ...TELAS.map(t => ({ ...t, nome: nomes?.[t.chave] || t.nome })),
    ...quadros.filter(q => q.ativo !== false).map(q => ({ chave: `quadro_${q.id}`, nome: q.nome, rotas: [`/quadro/${q.id}`],
      legado: u => (u?.perfil === 'admin' ? 'editar' : 'nenhum') })),
  ];
}
