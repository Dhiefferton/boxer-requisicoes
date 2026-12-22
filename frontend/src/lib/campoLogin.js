// ============================================================
// lib/campoLogin.js — Campos de nome preenchidos pelo login (22/12/2026)
// ============================================================
// Mesma regra do servidor (backend/src/controllers/campoLogin.js): campos "quem fez" (Técnico, Entregue por,
// Responsável Validação, Quem fez o pacote?, Conferente, Lista de colaboradores, Responsável pelo caso,
// Quem solicitou?, Responsável) são automáticos por padrão; Configurar liga/desliga cada campo
// (auto_login true/false). O sistema grava o nome de quem está logado ao sair da coluna (ou ao criar o
// card, no formulário inicial) e ninguém edita o campo.
// ============================================================
const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const ROTULOS_PESSOA = /^(tecnico|entregue por|responsavel|responsavel validacao|responsavel pelo caso|quem fez o pacote|conferente|lista de colaboradores|quem solicitou)$/;
export const TIPOS_AUTO_LOGIN = new Set(['texto', 'responsavel', 'lista', 'unica', 'conexao']);

export const rotuloDePessoa = (rotulo) => ROTULOS_PESSOA.test(norm(rotulo).replace(/[?*:]/g, '').trim());

/** Campo da configuração (tipo do Configurar) preenchido pelo login? */
export function campoAutoLogin(c) {
  if (!c || !TIPOS_AUTO_LOGIN.has(c.tipo) || c.pipefy_campo) return false;
  if (c.auto_login === true) return true;
  if (c.auto_login === false) return false;
  return rotuloDePessoa(c.rotulo);
}
