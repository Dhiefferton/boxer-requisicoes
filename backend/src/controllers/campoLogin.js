// ============================================================
// controllers/campoLogin.js — Campos de nome preenchidos pelo login (22/12/2026)
// ============================================================
// Pedido do Dhiefferton: os campos onde o colaborador colocava o próprio nome (Técnico, Entregue por,
// Responsável Validação, Quem fez o pacote?, Conferente, Lista de colaboradores, Responsável pelo caso,
// Quem solicitou?, Responsável) passam a ser preenchidos pelo sistema com quem está logado, travados.
//   • Padrão: todo campo com um desses nomes já é automático (auto_login vazio na configuração).
//   • Configurar → caixa "Preencher com quem está logado": desmarcar grava auto_login = false (desliga);
//     marcar em outro campo grava true (liga).
//   • Quando: ao sair da coluna do campo (quem moveu o card) e, nos campos do formulário inicial, ao criar
//     o card (quem criou). Campo que já tem valor não é trocado. Ninguém edita o campo pela tela.
// Valor gravado: o registro da database (campo conexão) ou a opção da lista que bate com o nome da
// pessoa; se nenhuma bater, o nome do login.
// ============================================================
import { query } from '../config/db.js';

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// Nomes de campo que são "quem fez" (comparados sem acento, sem "?" e sem "*")
const ROTULOS_PESSOA = /^(tecnico|entregue por|responsavel|responsavel validacao|responsavel pelo caso|quem fez o pacote|conferente|lista de colaboradores|quem solicitou)$/;
const TIPOS_OK = new Set(['texto', 'responsavel', 'lista', 'unica', 'conexao']);

/** O campo tem o nome de um campo "quem fez" (padrão automático)? */
export const rotuloDePessoa = (rotulo) => ROTULOS_PESSOA.test(norm(rotulo).replace(/[?*:]/g, '').trim());

/** Campo preenchido pelo login? auto_login true/false manda; vazio = padrão pelo nome do campo. */
export function campoAutoLogin(c) {
  if (!c || !TIPOS_OK.has(c.tipo) || c.pipefy_campo) return false;
  if (c.auto_login === true) return true;
  if (c.auto_login === false) return false;
  return rotuloDePessoa(c.rotulo);
}

const temValor = (v) => !!String(v ?? '').replace(/[\[\]"]/g, '').trim();

// Escolhe, numa lista de nomes, o que bate com a pessoa: igual; ou nome que começa pela opção
// ("Adilson" para "Adilson Souza"); ou opção que começa pelo nome da pessoa.
function escolherNome(opcoes, nome) {
  const n = norm(nome);
  if (!n) return null;
  const lista = (opcoes || []).map(o => [o, norm(o)]).filter(([, x]) => x);
  return (lista.find(([, x]) => x === n)
    || lista.find(([, x]) => n.startsWith(`${x} `))
    || lista.find(([, x]) => x.startsWith(`${n} `))
    || [])[0] || null;
}

const cacheBase = new Map();
async function nomesDaBase(baseId) {
  const c = cacheBase.get(baseId);
  if (c && Date.now() - c.em < 60000) return c.nomes;
  const nomes = (await query(`SELECT descricao FROM bx_base_registros WHERE base_id = $1 AND ativo`, [baseId]).catch(() => ({ rows: [] }))).rows.map(r => r.descricao);
  cacheBase.set(baseId, { em: Date.now(), nomes });
  return nomes;
}

/** Valor do campo para a pessoa logada */
async function valorDaPessoa(c, usuario) {
  const nome = String(usuario?.nome || '').trim();
  if (!nome) return null;
  if (c.tipo === 'lista' || c.tipo === 'unica') return escolherNome(Array.isArray(c.opcoes) ? c.opcoes : [], nome) || nome;
  const base = /^base:(\d+)$/.exec(String(c.lista || ''));
  if (c.tipo === 'conexao' && base) return escolherNome(await nomesDaBase(Number(base[1])), nome) || nome;
  return nome;
}

/**
 * Preenche os campos automáticos das colunas indicadas que ainda estão vazios.
 * @returns {Promise<Object|null>} só os campos preenchidos agora ({ id: valor }), ou null se nada mudou
 */
export async function preencherPeloLogin(campos, idCampo, colunas, valores, usuario) {
  const novos = {};
  for (const c of campos || []) {
    if (!colunas.includes(c.coluna) || !campoAutoLogin(c)) continue;
    const k = idCampo(c);
    if (temValor(valores?.[k])) continue;
    const v = await valorDaPessoa(c, usuario);
    if (v) novos[k] = v;
  }
  return Object.keys(novos).length ? novos : null;
}

/** Ids dos campos automáticos (travados): a tela não pode editar */
export const idsTravados = (campos, idCampo) => new Set((campos || []).filter(campoAutoLogin).map(idCampo));
