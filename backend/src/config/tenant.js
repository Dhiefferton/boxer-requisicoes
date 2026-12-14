// ============================================================
// config/tenant.js — Ambiente da requisição: produção (padrão) ou homologação (Sankhya)
// ============================================================
// A homologação usa o MESMO banco, num schema separado (homolog), com um usuário de banco que só
// enxerga esse schema (DATABASE_URL_HOMOLOG). O ambiente vale para a requisição inteira (AsyncLocalStorage):
// tudo que roda dentro dela usa o pool da homologação e o Zen fica bloqueado.
// Desligado por padrão: só funciona com HOMOLOGACAO_LIGADA=1 e DATABASE_URL_HOMOLOG na Vercel.
// ============================================================
import { AsyncLocalStorage } from 'node:async_hooks';

export const armazemTenant = new AsyncLocalStorage();
export const tenantAtual = () => armazemTenant.getStore()?.tenant || 'producao';
export const emHomologacao = () => tenantAtual() === 'homologacao';
export const homologacaoConfigurada = () => process.env.HOMOLOGACAO_LIGADA === '1' && !!process.env.DATABASE_URL_HOMOLOG;
/** Roda fn() no ambiente de homologação (tudo o que ela chamar usa o banco de homologação). */
export const comHomologacao = (fn) => armazemTenant.run({ tenant: 'homologacao' }, fn);

// Zen bloqueado na homologação: qualquer chamada ao ZenERP feita dentro de uma requisição de
// homologação falha na hora (o teste nunca mexe no Zen de verdade).
const ehZen = (url) => /zenerp/i.test(String(url || '')) || (process.env.ZEN_BASE_URL && String(url || '').startsWith(process.env.ZEN_BASE_URL));
if (!globalThis.__fetchTenant && typeof globalThis.fetch === 'function') {
  const original = globalThis.fetch;
  globalThis.fetch = (entrada, ...resto) => {
    if (emHomologacao() && ehZen(typeof entrada === 'string' ? entrada : entrada?.url)) {
      return Promise.reject(new Error('ZenERP bloqueado na homologação (o ERP de teste é o Sankhya).'));
    }
    return original(entrada, ...resto);
  };
  globalThis.__fetchTenant = true;
}
