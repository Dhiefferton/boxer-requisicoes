// ============================================================
// lib/ambiente.js — Produção (padrão) ou Homologação (Sankhya)
// ============================================================
// Na homologação toda chamada à API (Operações e WMS) leva "x-ambiente: homologacao" e o servidor usa
// o banco de teste (schema homolog), com o Zen bloqueado. Só vale para admin e com o módulo ligado
// na Vercel (HOMOLOGACAO_LIGADA=1); se o servidor responder "producao", o navegador volta sozinho.
// ============================================================
const CHAVE = 'boxer_ambiente';

export function emHomologacao() {
  try { return localStorage.getItem(CHAVE) === 'homologacao'; } catch { return false; }
}

/** Cabeçalho para mandar em toda chamada (vazio na produção). */
export function cabecalhoAmbiente() {
  return emHomologacao() ? { 'x-ambiente': 'homologacao' } : {};
}

/** Troca o ambiente e recarrega a tela (tudo passa a vir do outro banco). */
export function trocarAmbiente(homologacao) {
  try {
    if (homologacao) localStorage.setItem(CHAVE, 'homologacao');
    else localStorage.removeItem(CHAVE);
  } catch { /* sem localStorage: fica na produção */ }
  window.location.reload();
}

/** O servidor respondeu em produção mas o navegador achava que estava na homologação (módulo desligado
 *  ou usuário sem permissão): volta para a produção. */
export function conferirRespostaAmbiente(valorCabecalho) {
  if (emHomologacao() && String(valorCabecalho || '').toLowerCase() === 'producao') trocarAmbiente(false);
}
