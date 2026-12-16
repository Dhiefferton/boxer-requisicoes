// ============================================================
// erp/index.js — Camada única do ERP (16/12/2026, etapa E1b da homologação Sankhya)
// ============================================================
// Todas as chamadas ao ERP passam por aqui, separadas por assunto, com nomes de negócio.
// Quem escolhe o ERP é o ambiente da requisição (config/tenant.js):
//   - produção    → ZenERP (adaptador erp/zen.js)
//   - homologação → Sankhya quando existir; até lá, bloqueado com aviso claro
// Migração aos poucos, um assunto por vez, sem mudar o comportamento da produção.
// Assuntos: notasEntrada, cadastros, estoque, notasSaida, romaneio, pedidosVenda, ordensSeparacao, reservas
// (todas as chamadas ao Zen do Operações passam por aqui desde 16/12/2026).
// ============================================================
import { emHomologacao } from '../config/tenant.js';
import * as zen from './zen.js';

export class ErroErpHomologacao extends Error {
  constructor() {
    super('Homologação: o ERP de teste (Sankhya) ainda não está ligado - o Zen fica bloqueado aqui.');
    this.status = 409;
    this.homologacao = true;
  }
}

// Adaptador do ambiente atual. Quando o Sankhya existir: return sankhya.
function adaptador() {
  if (emHomologacao()) throw new ErroErpHomologacao();
  return zen;
}

// Cada assunto repassa ao adaptador na hora da chamada (o ambiente é o da requisição em andamento)
const assunto = (nome) => new Proxy({}, {
  get: (_, funcao) => async (...args) => adaptador()[nome][funcao](...args),
});

export const notasEntrada = assunto('notasEntrada');
export const cadastros = assunto('cadastros');
export const estoque = assunto('estoque');
export const notasSaida = assunto('notasSaida');
export const romaneio = assunto('romaneio');
export const pedidosVenda = assunto('pedidosVenda');
export const ordensSeparacao = assunto('ordensSeparacao');
export const reservas = assunto('reservas');
export const diagnostico = assunto('diagnostico');
