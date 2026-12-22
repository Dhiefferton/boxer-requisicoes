// ============================================================
// lib/textoErp.js — na HOMOLOGAÇÃO todo texto da tela que fala "Zen"/"ZenERP" passa a dizer "Sankhya"
// (22/12/2026, pedido do Dhiefferton: "trocar todas as mensagens e escrita que tem zen para Sankhya").
// ============================================================
// Vale para Operações e para as telas do WMS dentro dele (painel e coletor): textos, dicas (title),
// placeholders, avisos do navegador (alert/confirm/prompt) e mensagens de erro que vêm do servidor.
// Produção não muda nada. Um trecho que deve continuar falando do Zen leva o atributo data-texto-original.
// ============================================================
import { emHomologacao } from './ambiente';

const PADRAO = /\bZen(?:\s?ERP)?\b/g;
const trocar = (t) => (typeof t === 'string' && t.includes('Zen') ? t.replace(PADRAO, 'Sankhya') : t);
const ATRIBUTOS = ['title', 'placeholder', 'aria-label'];

function pular(no) {
  const el = no.nodeType === 1 ? no : no.parentElement;
  return !el || !!el.closest('[data-texto-original], script, style, textarea, [contenteditable="true"]');
}

function trocarNo(no) {
  if (no.nodeType === 3) {
    if (!pular(no)) { const novo = trocar(no.nodeValue); if (novo !== no.nodeValue) no.nodeValue = novo; }
    return;
  }
  if (no.nodeType !== 1 || pular(no)) return;
  for (const a of ATRIBUTOS) {
    const v = no.getAttribute(a);
    if (v && v.includes('Zen')) no.setAttribute(a, trocar(v));
  }
  const andar = document.createTreeWalker(no, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let atual = andar.nextNode();
  while (atual) { trocarNo1(atual); atual = andar.nextNode(); }
}
function trocarNo1(no) {
  if (no.nodeType === 3) {
    if (!pular(no)) { const novo = trocar(no.nodeValue); if (novo !== no.nodeValue) no.nodeValue = novo; }
  } else if (no.nodeType === 1 && !pular(no)) {
    for (const a of ATRIBUTOS) { const v = no.getAttribute(a); if (v && v.includes('Zen')) no.setAttribute(a, trocar(v)); }
  }
}

export function ligarTextoSankhya() {
  if (!emHomologacao() || typeof window === 'undefined') return;
  const { alert, confirm, prompt } = window;
  window.alert = (m) => alert.call(window, trocar(m));
  window.confirm = (m) => confirm.call(window, trocar(m));
  window.prompt = (m, d) => prompt.call(window, trocar(m), d);
  const iniciar = () => {
    trocarNo(document.body);
    new MutationObserver((mudancas) => {
      for (const m of mudancas) {
        if (m.type === 'characterData') trocarNo1(m.target);
        else if (m.type === 'attributes') trocarNo1(m.target);
        else m.addedNodes.forEach(trocarNo);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATRIBUTOS });
  };
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
}
