// ============================================================
// utils/notificacoes.jsx — Sino (novidades + avisos), destaque de tela nova e boas-vindas
// ============================================================
// REGRA (11/12/2026): tela nova = faixa "Novo" no menu + cartão no Início por 7 dias e mensagem de
// boas-vindas na 1ª abertura; toda alteração = novidade no sino (backend/src/data/novidades.js).
// Um só pedido ao servidor para todos os componentes (cache + evento), atualizado a cada 2 min.
// ============================================================
import { useCallback, useEffect, useState } from 'react';
import { notificacoesService } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { veTela } from './telas';
import { MODULOS, permissoesWms, itemWmsVisivel, rotaDe } from './modulos';

// Tela de uma novidade: chave do sistema (orcamentos, logistica_cif, quadro_3…) ou uma tela do WMS/Frotas
// (wms_pedidos, frotas_cubagem…). Quem não tem acesso à tela não recebe a novidade.
const itemDoModulo = (chave) => {
  for (const m of MODULOS) { const i = m.itens.find(x => x.chave === chave); if (i) return { modulo: m, item: i }; }
  return null;
};
export function podeVerTelaDaNovidade(usuario, tela) {
  if (!tela) return true; // novidade geral do sistema (vale para todos)
  const mi = itemDoModulo(tela);
  if (!mi) return veTela(usuario, tela);
  if (!veTela(usuario, mi.modulo.chave)) return false;
  return mi.modulo.chave !== 'wms' || itemWmsVisivel(mi.item, permissoesWms());
}
/** Rota de uma tela de módulo (WMS/Frotas) para casar com a tela aberta. */
export function rotaDaTelaModulo(tela) {
  const mi = itemDoModulo(tela);
  return mi ? rotaDe(mi.item) : null;
}

let cache = null;
let lendo = null;
let ultima = 0;
const ouvintes = new Set();
const avisar = () => ouvintes.forEach(f => f(cache));

export function recarregarNotificacoes(forcar = false) {
  if (lendo) return lendo;
  if (!forcar && cache && Date.now() - ultima < 60000) return Promise.resolve(cache);
  lendo = notificacoesService.listar()
    .then(r => { cache = r.data; ultima = Date.now(); avisar(); return cache; })
    .catch(() => cache)
    .finally(() => { lendo = null; });
  return lendo;
}

export async function marcarLidas(ids) {
  if (!ids || (Array.isArray(ids) && !ids.length)) return;
  if (cache) {
    cache = { ...cache, notificacoes: cache.notificacoes.map(n => (ids === 'todas' || ids.includes(n.id) ? { ...n, lida: true } : n)) };
    avisar();
  }
  await notificacoesService.lidas(ids).catch(() => {});
}

/** { notificacoes, destaques, naoLidas, recarregar } — só o que a pessoa pode ver (novidade de tela sem acesso não aparece). */
export function useNotificacoes() {
  const { usuario } = useAuth();
  const [dados, setDados] = useState(cache);
  useEffect(() => {
    if (!usuario) return undefined;
    ouvintes.add(setDados);
    recarregarNotificacoes();
    const t = setInterval(() => { if (!document.hidden) recarregarNotificacoes(true); }, 120000);
    return () => { ouvintes.delete(setDados); clearInterval(t); };
  }, [usuario]);
  const pode = useCallback((n) => !n.novidade || podeVerTelaDaNovidade(usuario, n.tela), [usuario]);
  const notificacoes = (dados?.notificacoes || []).filter(pode);
  const destaques = (dados?.destaques || []).filter(d => podeVerTelaDaNovidade(usuario, d.tela));
  return { notificacoes, destaques, naoLidas: notificacoes.filter(n => !n.lida).length, recarregar: () => recarregarNotificacoes(true) };
}

export const emDestaque = (destaques, tela) => (destaques || []).some(d => d.tela === tela);
