// ============================================================
// controllers/wmsUsuariosController.js — Acesso ao Armazém (WMS) pelo Admin do Boxer Operações
// ============================================================
// Igual ao Frotas (04/12/2026): o WMS abre dentro do Operações e a pessoa entra só pelo login daqui.
// O perfil de cada pessoa no WMS (os perfis do Controle de acesso do WMS) é escolhido em
// Admin › Usuários › Editar. Grava no WMS pela API dele (boxer-wms-api /operacoes/usuario),
// achando o colaborador pelo e-mail (ou pelo vínculo de e-mails do login único). Sem colaborador,
// o WMS cria um (senha aleatória que ninguém usa).
// Variáveis: BOXER_WMS_API_URL e FROTAS_API_SECRET (as mesmas já usadas com o WMS).
// ============================================================
import { query } from '../config/db.js';
import { emailNoDestino } from './ssoController.js';

function wms() {
  const base = String(process.env.BOXER_WMS_API_URL || '').replace(/\/+$/, '');
  const segredo = process.env.FROTAS_API_SECRET;
  if (!base || !segredo) return null;
  return { base, h: { Authorization: `Bearer ${segredo}`, 'Content-Type': 'application/json' } };
}
async function usuarioOperacoes(id) {
  return (await query(`SELECT id, nome, email FROM usuarios WHERE id = $1`, [parseInt(id) || 0])).rows[0] || null;
}
async function chamar(w, caminho, opcoes = {}) {
  const r = await fetch(`${w.base}${caminho}`, { ...opcoes, headers: w.h });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j?.erro || `O WMS respondeu ${r.status}.`); e.status = r.status; throw e; }
  return j;
}

// GET /admin/usuarios/:id/wms
export async function verAcessoWms(req, res, next) {
  try {
    const w = wms();
    if (!w) return res.json({ configurado: false });
    const u = await usuarioOperacoes(req.params.id);
    if (!u) return res.status(404).json({ erro: 'Usuário não encontrado.' });
    if (!u.email) return res.json({ configurado: true, email: null, colaborador: null, perfis: [] });
    const email = await emailNoDestino(String(u.email).trim().toLowerCase(), 'wms');
    try {
      const j = await chamar(w, `/operacoes/usuario?email=${encodeURIComponent(email)}`);
      res.json({ configurado: true, email, colaborador: j.colaborador || null, perfis: j.perfis || [] });
    } catch (e) {
      res.json({ configurado: false, erro: e.status === 404 ? 'O WMS ainda não tem a atualização do acesso pelo Operações (patch do WMS).' : e.message });
    }
  } catch (err) { next(err); }
}

// PUT /admin/usuarios/:id/wms { perfil: 'nenhum' | chave do perfil do WMS }
export async function salvarAcessoWms(req, res, next) {
  try {
    const w = wms();
    if (!w) return res.status(400).json({ erro: 'O WMS ainda não está ligado neste servidor.' });
    const u = await usuarioOperacoes(req.params.id);
    if (!u) return res.status(404).json({ erro: 'Usuário não encontrado.' });
    if (!u.email) return res.status(400).json({ erro: 'Cadastre o e-mail do usuário antes de liberar o WMS.' });
    const perfil = String(req.body?.perfil || '').trim();
    if (!perfil) return res.status(400).json({ erro: 'Escolha o perfil do WMS.' });
    const email = await emailNoDestino(String(u.email).trim().toLowerCase(), 'wms');
    try {
      const j = await chamar(w, '/operacoes/usuario', { method: 'PUT', body: JSON.stringify({ email, nome: u.nome, perfil, ator: req.usuario?.nome }) });
      res.json({ colaborador: j.colaborador || null });
    } catch (e) {
      res.status(e.status && e.status < 500 ? e.status : 502).json({ erro: e.message });
    }
  } catch (err) { next(err); }
}
