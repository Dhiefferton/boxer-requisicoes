// ============================================================
// middlewares/auth.js — Verificação de Token JWT
// ============================================================
// Este middleware protege as rotas. Coloque-o antes de qualquer
// rota que exija login.
//
// Uso em rotas:
//   router.get('/materiais', autenticar, controller)
//   router.get('/admin/x', autenticar, exigirPerfil('admin'), controller)
// ============================================================

import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { aplicarTelas } from './telas.js';
import { homologacaoConfigurada, comHomologacao } from '../config/tenant.js';

// Homologação (Sankhya): o front manda "x-ambiente: homologacao". Vale só com a homologação ligada
// (HOMOLOGACAO_LIGADA=1 + DATABASE_URL_HOMOLOG) e para quem pode (por enquanto, admin). Login, telas
// e permissões continuam vindo da produção; o resto da requisição usa o banco de homologação.
export const podeHomologacao = (usuario) => homologacaoConfigurada() && usuario?.perfil === 'admin';
function seguirNoAmbiente(req, res, next) {
  const pediu = String(req.headers['x-ambiente'] || '').toLowerCase() === 'homologacao';
  if (pediu && podeHomologacao(req.usuario)) {
    res.set('x-ambiente', 'homologacao');
    return comHomologacao(() => next());
  }
  if (pediu) res.set('x-ambiente', 'producao'); // pediu mas não pode: segue na produção e o front volta
  return next();
}

// Verifica se o usuário está autenticado
export function autenticar(req, res, next) {
  // O token vem no header: Authorization: Bearer <token>
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      erro: 'Acesso negado. Faça login para continuar.'
    });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // Adiciona os dados do usuário na requisição para usar nos controllers
    req.usuario = {
      id:              payload.id,
      nome:            payload.nome,
      email:           payload.email,
      perfil:          payload.perfil,
      departamento_id: payload.departamento_id,
    };
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ erro: 'Sessão expirada. Faça login novamente.' });
    }
    return res.status(401).json({ erro: 'Token inválido.' });
  }
  // Telas liberadas no cadastro do colaborador (sem acesso / só ver / ver e mexer)
  return aplicarTelas(req, res, () => seguirNoAmbiente(req, res, next));
}

// Restringe uma rota a admin, OU a usuários de um(ns) setor(es) específico(s)
// (por nome do departamento, não por perfil). Admin sempre passa, de
// qualquer setor. Comparação sem diferenciar maiúsculas/minúsculas.
// Uso: exigirAdminOuSetor('Sac / Suporte')
export function exigirAdminOuSetor(...nomesSetor) {
  const nomesNormalizados = nomesSetor.map(n => n.trim().toLowerCase());
  return async (req, res, next) => {
    if (!req.usuario) return res.status(401).json({ erro: 'Não autenticado.' });
    if (req.usuario.perfil === 'admin' || req.liberadoTela) return next();

    try {
      if (!req.usuario.departamento_id) {
        return res.status(403).json({ erro: `Acesso restrito ao setor: ${nomesSetor.join(' ou ')}.` });
      }
      const result = await query(`SELECT nome FROM departamentos WHERE id = $1`, [req.usuario.departamento_id]);
      const nomeDepto = (result.rows[0]?.nome || '').trim().toLowerCase();
      if (!nomesNormalizados.includes(nomeDepto)) {
        return res.status(403).json({ erro: `Acesso restrito ao setor: ${nomesSetor.join(' ou ')}.` });
      }
      next();
    } catch (err) { next(err); }
  };
}

// Restringe uma rota a um ou mais perfis específicos
// Uso: exigirPerfil('admin') ou exigirPerfil('operador', 'admin')
export function exigirPerfil(...perfis) {
  return (req, res, next) => {
    if (!req.usuario) {
      return res.status(401).json({ erro: 'Não autenticado.' });
    }
    if (!perfis.includes(req.usuario.perfil) && !req.liberadoTela) {
      return res.status(403).json({
        erro: `Acesso restrito. Necessário perfil: ${perfis.join(' ou ')}.`
      });
    }
    next();
  };
}
