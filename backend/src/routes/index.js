import { statusPdm, executarPdm, configPdm, semZenPdm } from '../jobs/syncPdm.js';
import { cubagemVeiculos, salvarBau, cubagemProdutos, cubagemMedidas, cubagemNotas, cubagemItensNota, listarSimulacoes, verSimulacao, salvarSimulacao, excluirSimulacao } from '../controllers/frotasCubagemController.js';
﻿import { listarFornecedores, criarFornecedor, editarFornecedor, excluirFornecedor, fornecedoresPorMaterial, vincularFornecedor, desvincularFornecedor, fornecedorZen } from '../controllers/fornecedoresController.js';
import { resumoInicio, buscaInicio } from '../controllers/inicioController.js';
import { Router } from 'express';
import { verTratativa, anexoTratativa } from '../controllers/tratativaController.js';
import { acessoQuadro, verTelas, criarQuadro, editarQuadro, salvarNomesTelas, verConfigQuadro, salvarConfigQuadroDin, adicionarOpcaoQuadro,
  listarCards, criarCard, moverCard, encaminharCard, editarCamposCard, excluirCard, listarMovimentosQuadro, enviarFotoQuadro, verFotoQuadro, excluirFotoQuadro, arquivoNotaCardQuadro } from '../controllers/quadrosController.js';
import { autorizarUpload, registrarVisto, alertaBlob, verUsoBlob, salvarLimites, excluirArquivo, conferirNaVercel } from '../controllers/blobController.js';
import { listarBases, criarBase, listarRegistros, criarRegistro, editarRegistro, excluirBase, importarBasePipefy, editarBase, excluirRegistro, importarRegistros, listarLotes, desfazerImportacao } from '../controllers/basesController.js';
import bcrypt from 'bcryptjs';
import { login, me, trocarSenha, alterarSenha, esqueciSenha, validarTokenSenha, redefinirSenha } from '../controllers/authController.js';
import rateLimit from 'express-rate-limit';
import {
  listarMateriais, listarCategorias, detalharMaterial,
  criarMaterial, editarMaterial, atualizarEstoque
} from '../controllers/materiaisController.js';
import {
  criarRequisicao, listarRequisicoes, relatorioRequisicoes,
  detalharRequisicao, mudarStatus
} from '../controllers/requisicoesController.js';
import {
  listarUsuarios, criarUsuario, atualizarUsuario, excluirUsuario,
  listarDepartamentos, criarDepartamento, atualizarDepartamento,
  buscarUsuarios,
  listarPedidosSenha, resolverPedidoSenha,
} from '../controllers/usuariosController.js';
import {
  listarEntradas, registrarEntrada, excluirEntrada
} from '../controllers/entradasController.js';
import { calcularMRP, importarMovimentacoes } from '../controllers/mrpController.js';
import {
  listarProcessos, detalharProcesso, detalharItem, criarProcesso, adicionarCotacao,
  aprovarItem, cancelarItem, cancelarProcesso, excluirProcesso, historicoCompras, dashboardCompras,
  listarAcompanhamento, confirmarEntrega, editarQuantidadeItem
} from '../controllers/comprasController.js';
import {
  listarNecessidades, criarNecessidade, iniciarRevisao, editarNecessidade,
  aprovarNecessidade, recusarNecessidade, enviarOutroSistema, marcarComex, cancelarNecessidade,
  gerarRelatorio, listarRelatorios, detalharRelatorio
} from '../controllers/necessidadesPecasController.js';
import {
  listarPedidos, criarPedido, moverPedido, enviarFotoOrcamento, verFotoOrcamento, excluirFotoOrcamento, listarModelos, criarModelo, editarPedido, cancelarPedido, cancelarPedidoZen, excluirPedidoZenAdmin, listarPipesPipefy, sincronizarPipefy, importarEntradaPipefy, retirarRecusadas, adicionarPecas, alterarFormaPagamento, descontoZen, semCustoZen, finalizarSeparacaoZen, atualizarItensZen, voltarSeparacaoRota, estruturaOrcamento, editarCampos, renomearPedido, criarCardBoxer, clienteZen, listarMovimentos
} from '../controllers/pedidosOrcamentoController.js';
import {
  listarInventarios, previaInventario, criarInventario, detalharInventario, meuInventario,
  buscarItemInventario, contarItem, pedirRecontagem, historicoItem, finalizarInventario,
  cancelarInventario, indicadoresInventario,
  configPlanilha, marcarPlanilha, exportarPlanilha, marcarAjusteZen,
} from '../controllers/inventarioController.js';
import {
  acessoLojinha, configLojinha, buscarClienteLojinha, buscarProdutoLojinha, listarPedidosLojinha, criarPedidoLojinha, reenviarZenLojinha, reenviarPipefyLojinha, moverPedidoLojinha, editarCamposLojinha, enviarFotoLojinha, verFotoLojinha, excluirFotoLojinha, listarMovimentosLojinha, verConfigLojinha, salvarConfigLojinha, adicionarOpcaoLojinha, excluirPedidoLojinha, excluirSoZenLojinha, buscarPedidoLojaIntegrada,
  buscarPedidoZenLojinha, criarPedidoLojinhaFaturada,
} from '../controllers/lojinhaController.js';
import { acessoCif, listarPedidosCif, moverPedidoCif, editarCamposCif, renomearCif, verConfigCif, salvarConfigCif, adicionarOpcaoCif, importarEntradaGarantia, verTratativaCif, anexoTratativaCif, excluirPedidoCif, criarOrcamentoPerda } from '../controllers/logisticaCifController.js';
import { listarUsuariosAgenda, listarTarefas, verTarefa, criarTarefa, editarTarefa, redirecionarTarefa, comentarTarefa, anexarTarefa, baixarAnexoAgenda, excluirAnexoAgenda, excluirTarefa, listarCompromissos, criarCompromisso, editarCompromisso, excluirCompromisso } from '../controllers/agendaController.js';
import { listarNotificacoes, marcarLidas } from '../controllers/notificacoesController.js';
import { verLaudoCif, gerarLaudoCif, pdfLaudoCif, excluirLaudoCif } from '../controllers/laudoGarantiaController.js';
import {
  estadoImportacao as estadoImpRel, listarPipesPipefy as listarPipesPipefyRel, importarLote as importarLoteRel,
  listarPipes as listarPipesRel, executarRelatorio as executarRel, listarRelatorios as listarRel, verRelatorio as verRel,
  criarRelatorio as criarRel, salvarRelatorio as salvarRel, excluirRelatorio as excluirRel,
  listarFontesRelatorio as listarFontesRel,
} from '../controllers/relatoriosController.js';
import {
  opcoesIntegracao, listarChaves as listarChavesApi, criarChave as criarChaveApi, editarChave as editarChaveApi,
  excluirChave as excluirChaveApi, acessosDaChave,
} from '../controllers/apiPublicaController.js';
import { autenticar, exigirPerfil, exigirAdminOuSetor } from '../middlewares/auth.js';
import { testarConexaoSankhya, consultarSankhya, sankhyaPost, confirmarNotaSankhya, excluirNotasSankhya } from '../integrations/sankhyaGateway.js';
import { criarPedidoVendaSankhya, lerCabecalhoPedido, ajustarPrecosTabela } from '../integrations/sankhyaPedidoVenda.js';
import {
  lerPainel, editarPainel, eu as euPainel, listarMeta as metaPainel, salvarMeta as salvarMetaPainel,
  lerBlocos as blocosPainel, apagarBlocos as apagarBlocosPainel, gravarBlocos as gravarBlocosPainel,
  lerEstado as estadoPainel, salvarEstado as salvarEstadoPainel,
} from '../controllers/painelController.js';
import { gerarCodigoSso, trocarCodigoSso, notaFrotas } from '../controllers/ssoController.js';
import { acessoConstrutor, statusConstrutor, ligarConstrutor, listarRascunhos, verRascunho, criarRascunho, salvarRascunho, excluirRascunho, aprovarRascunho, telasParaCopiar, copiarTela } from '../controllers/construtorController.js';
import { relatorioUsoPipefy, chamadasPipefy } from '../integrations/usoPipefy.js';
import { verConfig as verConfigOrcamento, salvarConfig as salvarConfigOrcamento, adicionarOpcao as adicionarOpcaoOrcamento } from '../controllers/configOrcamentoController.js';
import { exigirLeituraOrcamentos } from '../middlewares/acessoOrcamentos.js';
import { arquivoNotaLojinha, arquivoNotaOrcamento } from '../controllers/notaArquivoController.js';
import { verEmailsFaturamento } from '../controllers/faturamentoOrcamento.js';
import { saidasMarketplace, reposicaoMarketplace, relatoriosMarketplace, relatorioMarketplace, gerarRelatorioMarketplace, sincronizarMarketplace } from '../controllers/marketplaceController.js';
import { verAcessoFrotas, salvarAcessoFrotas } from '../controllers/frotasUsuariosController.js';
import { verAcessoWms, salvarAcessoWms } from '../controllers/wmsUsuariosController.js';
import { passoMontar } from '../controllers/montarCrmController.js';
import { procurarPipes, iniciarCopia, passoCopia, verCopia, refazerEstrutura, consultaLivre } from '../controllers/copiaPipefyController.js';

const router = Router();

// ── Busca pública para autocomplete no login
router.get('/usuarios/buscar', buscarUsuarios);

// ── Autenticação
router.post('/auth/login',         login);
router.get('/auth/me',             autenticar, me);
router.patch('/auth/trocar-senha', autenticar, trocarSenha);
router.patch('/auth/alterar-senha', autenticar, alterarSenha);

// ── Login único (Operações → WMS / Frotas)
const limiteSso = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { erro: 'Muitas tentativas.' } });
router.post('/sso/codigo', autenticar, gerarCodigoSso);
router.post('/sso/trocar', limiteSso, trocarCodigoSso);
router.get('/frotas/nota', autenticar, notaFrotas);
// ── Frotas › Cubagem (10/12/2026): baú dos veículos, simulações e medidas do WMS
// ── PDM → Catálogo e WMS (10/12/2026, só admin)
router.get('/pdm/status', autenticar, statusPdm);
router.post('/pdm/sincronizar', autenticar, executarPdm);
router.put('/pdm/config', autenticar, configPdm);
router.get('/pdm/sem-zen', autenticar, semZenPdm);
router.get('/frotas/cubagem/veiculos', autenticar, cubagemVeiculos);
router.put('/frotas/cubagem/veiculos/:id/bau', autenticar, salvarBau);
router.get('/frotas/cubagem/produtos', autenticar, cubagemProdutos);
router.post('/frotas/cubagem/medidas', autenticar, cubagemMedidas);
router.get('/frotas/cubagem/notas', autenticar, cubagemNotas);
router.get('/frotas/cubagem/notas/:id/itens', autenticar, cubagemItensNota);
router.get('/frotas/cubagem/simulacoes', autenticar, listarSimulacoes);
router.get('/frotas/cubagem/simulacoes/:id', autenticar, verSimulacao);
router.post('/frotas/cubagem/simulacoes', autenticar, salvarSimulacao);
router.delete('/frotas/cubagem/simulacoes/:id', autenticar, excluirSimulacao);

// ── Recuperação de senha por e-mail (público)
const limiteRecuperacao = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  message: { erro: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' } });
router.post('/auth/esqueci-senha',          limiteRecuperacao, esqueciSenha);
router.get('/auth/redefinir-senha/:token',  limiteRecuperacao, validarTokenSenha);
router.post('/auth/redefinir-senha',        limiteRecuperacao, redefinirSenha);

// ── Catálogo
router.get('/materiais',               autenticar, listarMateriais);
router.get('/materiais/:id',           autenticar, detalharMaterial);
router.get('/categorias',              autenticar, listarCategorias);
router.post('/materiais',              autenticar, exigirPerfil('admin'), criarMaterial);
router.patch('/materiais/:id',         autenticar, exigirPerfil('admin'), editarMaterial);
router.patch('/materiais/:id/estoque', autenticar, exigirPerfil('operador', 'admin'), atualizarEstoque);

// ── Requisições
router.post('/requisicoes',             autenticar, criarRequisicao);
router.get('/requisicoes/relatorio', autenticar, relatorioRequisicoes);
router.get('/requisicoes',              autenticar, listarRequisicoes);
router.get('/requisicoes/:id',          autenticar, detalharRequisicao);
router.patch('/requisicoes/:id/status', autenticar, exigirPerfil('operador', 'admin'), mudarStatus);

// ── Entradas de Estoque
router.get('/entradas',        autenticar, exigirPerfil('admin'), listarEntradas);
router.post('/entradas',       autenticar, exigirPerfil('admin'), registrarEntrada);
router.delete('/entradas/:id', autenticar, exigirPerfil('admin'), excluirEntrada);

// ── Admin — Usuários
router.get('/admin/pipefy-uso', autenticar, exigirPerfil('admin'), async (req, res, next) => {
  try { res.json(await relatorioUsoPipefy()); } catch (err) { next(err); }
});
// Chamadas uma a uma de um dia: ?dia=AAAA-MM-DD&origem=&tipo=&operacao=&erros=1&antes=<id>
router.get('/admin/pipefy-uso/chamadas', autenticar, exigirPerfil('admin'), async (req, res, next) => {
  try {
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.dia || '')) ? req.query.dia
      : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    res.json(await chamadasPipefy({ dia, origem: req.query.origem || null, tipo: req.query.tipo || null,
      operacao: req.query.operacao || null, nome: req.query.nome || null, erros: req.query.erros === '1', antes: req.query.antes || null }));
  } catch (err) { next(err); }
});
router.get('/admin/usuarios',        autenticar, exigirPerfil('admin'), listarUsuarios);
router.get('/admin/senha-pedidos',    autenticar, exigirPerfil('admin'), listarPedidosSenha);
router.post('/admin/senha-pedidos/:id/resolver', autenticar, exigirPerfil('admin'), resolverPedidoSenha);
router.post('/admin/usuarios',       autenticar, exigirPerfil('admin'), criarUsuario);
router.patch('/admin/usuarios/:id',  autenticar, exigirPerfil('admin'), atualizarUsuario);
router.delete('/admin/usuarios/:id', autenticar, exigirPerfil('admin'), excluirUsuario);
router.get('/admin/usuarios/:id/frotas', autenticar, exigirPerfil('admin'), verAcessoFrotas);
router.put('/admin/usuarios/:id/frotas', autenticar, exigirPerfil('admin'), salvarAcessoFrotas);
router.get('/admin/usuarios/:id/wms', autenticar, exigirPerfil('admin'), verAcessoWms);
router.put('/admin/usuarios/:id/wms', autenticar, exigirPerfil('admin'), salvarAcessoWms);
// Cópia única de um pipe do Pipefy (CRM BOXER SOLDAS): só leitura no Pipefy, guarda a foto no banco
router.get('/admin/pipefy-copia/pipes', autenticar, exigirPerfil('admin'), procurarPipes);
router.post('/admin/pipefy-copia/consulta', autenticar, exigirPerfil('admin'), consultaLivre);
router.post('/admin/pipefy-copia/iniciar', autenticar, exigirPerfil('admin'), iniciarCopia);
router.post('/admin/pipefy-copia/:id/passo', autenticar, exigirPerfil('admin'), passoCopia);
router.post('/admin/pipefy-copia/:id/montar', autenticar, exigirPerfil('admin'), passoMontar);
router.post('/admin/pipefy-copia/:id/estrutura', autenticar, exigirPerfil('admin'), refazerEstrutura);
router.get('/admin/pipefy-copia/:id', autenticar, exigirPerfil('admin'), verCopia);

// ── Admin — Departamentos
router.get('/admin/departamentos',       autenticar, listarDepartamentos);
router.post('/admin/departamentos',      autenticar, exigirPerfil('admin'), criarDepartamento);
router.patch('/admin/departamentos/:id', autenticar, exigirPerfil('admin'), atualizarDepartamento);

// ── MRP
router.get('/mrp',             autenticar, exigirPerfil('admin'), calcularMRP);
router.post('/mrp/importar',    autenticar, exigirPerfil('admin'), importarMovimentacoes);

router.get('/gerar-hash/:senha', async (req, res) => {
  const hash = await bcrypt.hash(req.params.senha, 10);
  res.json({ hash });
});


router.get('/fornecedores',      autenticar, exigirPerfil('admin'), listarFornecedores);
router.get('/fornecedores/zen',  autenticar, exigirPerfil('admin'), fornecedorZen);
router.post('/fornecedores',     autenticar, exigirPerfil('admin'), criarFornecedor);
router.patch('/fornecedores/:id',autenticar, exigirPerfil('admin'), editarFornecedor);
router.delete('/fornecedores/:id',autenticar, exigirPerfil('admin'), excluirFornecedor);

router.get('/materiais/:id/fornecedores',              autenticar, exigirPerfil('admin'), fornecedoresPorMaterial);
router.post('/materiais/:id/fornecedores',             autenticar, exigirPerfil('admin'), vincularFornecedor);
router.delete('/materiais/:id/fornecedores/:fornecedor_id', autenticar, exigirPerfil('admin'), desvincularFornecedor);

// ── Compras — Cards de compra, itens e cotações
router.get('/compras/processos',                       autenticar, exigirPerfil('admin'), listarProcessos);
router.post('/compras/processos',                      autenticar, exigirPerfil('admin'), criarProcesso);
router.get('/compras/processos/:id',                   autenticar, exigirPerfil('admin'), detalharProcesso);
router.post('/compras/processos/:id/cancelar',         autenticar, exigirPerfil('admin'), cancelarProcesso);
router.delete('/compras/processos/:id',                autenticar, exigirPerfil('admin'), excluirProcesso);
router.get('/compras/processos/:id/itens/:itemId',            autenticar, exigirPerfil('admin'), detalharItem);
router.patch('/compras/processos/:id/itens/:itemId',          autenticar, exigirPerfil('admin'), editarQuantidadeItem);
router.post('/compras/processos/:id/itens/:itemId/cotacoes',  autenticar, exigirPerfil('admin'), adicionarCotacao);
router.post('/compras/processos/:id/itens/:itemId/aprovar',   autenticar, exigirPerfil('admin'), aprovarItem);
router.post('/compras/processos/:id/itens/:itemId/cancelar',  autenticar, exigirPerfil('admin'), cancelarItem);
router.get('/compras/historico',                       autenticar, exigirPerfil('admin'), historicoCompras);
router.get('/compras/dashboard',                       autenticar, exigirPerfil('admin'), dashboardCompras);
router.get('/compras/acompanhamento',                  autenticar, exigirPerfil('admin'), listarAcompanhamento);
router.post('/compras/processos/:id/itens/:itemId/confirmar-entrega', autenticar, exigirPerfil('admin'), confirmarEntrega);

// ── Necessidade de Peças
// Solicitado: aberto a admin ou setor Sac / Suporte (criar, ver, cancelar)
// Relatórios da coluna Aprovado (antes das rotas com :id)
router.get('/necessidades-pecas/relatorios',       autenticar, exigirPerfil('admin'), listarRelatorios);
router.get('/necessidades-pecas/relatorios/:id',   autenticar, exigirPerfil('admin'), detalharRelatorio);
router.post('/necessidades-pecas/relatorios',      autenticar, exigirPerfil('admin'), gerarRelatorio);
router.get('/necessidades-pecas',                  autenticar, exigirAdminOuSetor('Sac / Suporte'), listarNecessidades);
router.post('/necessidades-pecas',                 autenticar, exigirAdminOuSetor('Sac / Suporte'), criarNecessidade);
router.post('/necessidades-pecas/:id/cancelar',     autenticar, exigirAdminOuSetor('Sac / Suporte'), cancelarNecessidade);

// ── Pedidos de Orçamento (v1: só estrutura, admin only por enquanto)
router.get('/pedidos-orcamento',                autenticar, exigirLeituraOrcamentos, listarPedidos);
router.get('/pedidos-orcamento/movimentos',     autenticar, exigirPerfil('admin'), listarMovimentos);
router.get('/pedidos-orcamento/estrutura',      autenticar, exigirLeituraOrcamentos, estruturaOrcamento);
router.get('/pedidos-orcamento/:id/tratativa',  autenticar, exigirLeituraOrcamentos, verTratativa);
router.get('/pedidos-orcamento/:id/nf/:tipo',  autenticar, exigirLeituraOrcamentos, arquivoNotaOrcamento);
router.get('/pedidos-orcamento/:id/emails-faturamento', autenticar, exigirLeituraOrcamentos, verEmailsFaturamento);
router.get('/pedidos-orcamento/:id/tratativa/anexo', autenticar, exigirLeituraOrcamentos, anexoTratativa);
router.patch('/pedidos-orcamento/:id/campos',   autenticar, exigirPerfil('admin'), editarCampos);
router.patch('/pedidos-orcamento/:id/nome',     autenticar, exigirPerfil('operador', 'admin'), renomearPedido);
router.post('/pedidos-orcamento/novo-card',     autenticar, exigirPerfil('admin'), criarCardBoxer);
router.get('/pedidos-orcamento/cliente-zen',    autenticar, exigirPerfil('admin'), clienteZen);
router.post('/pedidos-orcamento',               autenticar, exigirPerfil('operador', 'admin'), criarPedido);
// Configuração da tela de Orçamentos (colunas e campos) — só admin altera
// Bases de registros (descrição + valor) — campo "Registro" do Orçamento e da Lojinha
router.get('/bases',                    autenticar, listarBases);
router.post('/bases',                   autenticar, exigirPerfil('admin'), criarBase);
router.post('/bases/importar-pipefy',   autenticar, exigirPerfil('admin'), importarBasePipefy); // só leitura no Pipefy
router.delete('/bases/:id',             autenticar, exigirPerfil('admin'), excluirBase);
router.get('/bases/:id/registros',      autenticar, listarRegistros);
router.post('/bases/:id/registros',     autenticar, criarRegistro);
router.patch('/bases/registros/:id',    autenticar, exigirPerfil('admin'), editarRegistro);
// Vídeos e arquivos grandes (Vercel Blob) e a tela Armazenamento
router.post('/blob/upload',             autenticar, autorizarUpload);   // autoriza o envio direto do navegador
router.post('/blob/visto/:id',          autenticar, registrarVisto);
router.get('/blob/alerta',              autenticar, alertaBlob);
router.get('/blob/uso',                 autenticar, exigirPerfil('admin'), verUsoBlob);
router.put('/blob/limites',             autenticar, exigirPerfil('admin'), salvarLimites);
router.delete('/blob/arquivos/:id',     autenticar, exigirPerfil('admin'), excluirArquivo);
router.post('/blob/conferir',           autenticar, exigirPerfil('admin'), conferirNaVercel);
// Tela Databases (admin ou tela "Databases" liberada no cadastro)
router.delete('/bases/registros/:id',   autenticar, exigirPerfil('admin'), excluirRegistro);
router.patch('/bases/:id',              autenticar, exigirPerfil('admin'), editarBase);
router.post('/bases/:id/importar',      autenticar, exigirPerfil('admin'), importarRegistros);
router.get('/bases/:id/lotes',          autenticar, exigirPerfil('admin'), listarLotes);
router.post('/bases/:id/desfazer',      autenticar, exigirPerfil('admin'), desfazerImportacao);
router.get('/pedidos-orcamento/config',         autenticar, exigirLeituraOrcamentos, verConfigOrcamento);
router.post('/pedidos-orcamento/config',        autenticar, exigirPerfil('admin'), salvarConfigOrcamento);
router.post('/pedidos-orcamento/config/campos/:id/opcoes', autenticar, exigirLeituraOrcamentos, adicionarOpcaoOrcamento);
// Modelos de máquina (lista do B-Requisições)
router.get('/pedidos-orcamento/modelos',        autenticar, exigirLeituraOrcamentos, listarModelos);
router.post('/pedidos-orcamento/modelos',       autenticar, exigirPerfil('operador', 'admin'), criarModelo);
// Fotos do card — ficam só no B-Requisições (não vão para o Pipefy)
router.get('/pedidos-orcamento/fotos/:fotoId',  autenticar, exigirLeituraOrcamentos, verFotoOrcamento);
router.delete('/pedidos-orcamento/fotos/:fotoId', autenticar, exigirPerfil('operador', 'admin'), excluirFotoOrcamento);
router.post('/pedidos-orcamento/:id/fotos',     autenticar, exigirPerfil('operador', 'admin'), enviarFotoOrcamento);
router.patch('/pedidos-orcamento/:id/mover',    autenticar, exigirPerfil('operador', 'admin'), moverPedido);
router.patch('/pedidos-orcamento/:id',          autenticar, exigirPerfil('operador', 'admin'), editarPedido);
router.post('/pedidos-orcamento/:id/cancelar',  autenticar, exigirPerfil('operador', 'admin'), cancelarPedido);
router.post('/pedidos-orcamento/:id/cancelar-zen', autenticar, exigirPerfil('operador', 'admin'), cancelarPedidoZen);
router.post('/pedidos-orcamento/:id/excluir-zen', autenticar, exigirPerfil('admin'), excluirPedidoZenAdmin);
router.post('/pedidos-orcamento/:id/retirar-recusadas', autenticar, exigirPerfil('operador', 'admin'), retirarRecusadas);
// Adicionar peças no Zen: liberado para todos os colaboradores (pedido do Dhiefferton, 27/11/2026)
router.post('/pedidos-orcamento/:id/adicionar-pecas', autenticar, adicionarPecas);
router.post('/pedidos-orcamento/:id/alterar-forma-pagamento', autenticar, alterarFormaPagamento);
// Desconto no Zen (fase Aguardando aprovação): liberado para todos (pedido do Dhiefferton, 08/12/2026)
router.post('/pedidos-orcamento/:id/desconto-zen', autenticar, descontoZen);
router.post('/pedidos-orcamento/:id/sem-custo-zen', autenticar, semCustoZen);
router.post('/pedidos-orcamento/:id/finalizar-separacao-zen', autenticar, finalizarSeparacaoZen);
router.post('/pedidos-orcamento/:id/atualizar-itens-zen', autenticar, exigirPerfil('admin'), atualizarItensZen);
router.post('/pedidos-orcamento/:id/voltar-separacao', autenticar, exigirPerfil('admin'), voltarSeparacaoRota);
router.get('/pedidos-orcamento/pipefy-pipes',   autenticar, exigirPerfil('admin'), listarPipesPipefy);
router.post('/pedidos-orcamento/sincronizar-pipefy', autenticar, exigirPerfil('operador', 'admin'), sincronizarPipefy);
router.post('/pedidos-orcamento/importar-entrada', autenticar, exigirPerfil('admin'), importarEntradaPipefy);

// Em andamento e Aprovado: só admin edita/decide
router.post('/necessidades-pecas/:id/iniciar-revisao', autenticar, exigirPerfil('admin'), iniciarRevisao);
router.patch('/necessidades-pecas/:id',             autenticar, exigirPerfil('admin'), editarNecessidade);
router.post('/necessidades-pecas/:id/aprovar',      autenticar, exigirPerfil('admin'), aprovarNecessidade);
router.post('/necessidades-pecas/:id/recusar',      autenticar, exigirPerfil('admin'), recusarNecessidade);
router.post('/necessidades-pecas/:id/enviar',       autenticar, exigirPerfil('admin'), enviarOutroSistema);
router.post('/necessidades-pecas/:id/comex',        autenticar, exigirPerfil('admin'), marcarComex);

// Inventário — admin, operador e colaboradores liberados (contagem, igual ao operador)
// Manter igual a frontend/src/utils/acessoInventario.js
const INVENTARIO_COLABORADORES = [
  'caua.pedroso@boxer.com.br',
  'alexsander.lucas@boxer.com.br',
];
function acessoInventario(req, res, next) {
  const email = String(req.usuario?.email || '').trim().toLowerCase();
  if (req.liberadoTela || ['admin', 'operador'].includes(req.usuario?.perfil) || INVENTARIO_COLABORADORES.includes(email)) return next();
  return res.status(403).json({ erro: 'Acesso restrito à tela de Inventário.' });
}
const inv = [autenticar, acessoInventario];
router.get('/inventarios',                         ...inv, listarInventarios);
router.get('/inventarios/indicadores',             ...inv, indicadoresInventario);
router.get('/inventarios/planilha/config',         ...inv, configPlanilha);
router.post('/inventarios/previa',                 ...inv, previaInventario);
router.post('/inventarios',                        ...inv, criarInventario);
router.get('/inventarios/:id',                     ...inv, detalharInventario);
router.get('/inventarios/:id/meu',                 ...inv, meuInventario);
router.get('/inventarios/:id/buscar',              ...inv, buscarItemInventario);
router.post('/inventarios/:id/itens/:itemId/contar', ...inv, contarItem);
router.get('/inventarios/:id/itens/:itemId/historico', ...inv, historicoItem);
router.post('/inventarios/:id/recontar',           ...inv, pedirRecontagem);
router.post('/inventarios/:id/finalizar',          ...inv, finalizarInventario);
router.post('/inventarios/:id/planilha',           ...inv, marcarPlanilha);
router.post('/inventarios/:id/planilha/exportar',  ...inv, exportarPlanilha);
router.post('/inventarios/:id/itens/:itemId/ajuste-zen', ...inv, marcarAjusteZen);   // admin ou Alexsander (checado no controller)
router.post('/inventarios/:id/cancelar',           autenticar, exigirPerfil('admin'), cancelarInventario);

// Marketplace — saídas (dia/mês/ano) e reposição semanal, na tela do Inventário
router.get('/marketplace/saidas',                  ...inv, saidasMarketplace);
router.get('/marketplace/reposicao',               ...inv, reposicaoMarketplace);
router.get('/marketplace/relatorios',              ...inv, relatoriosMarketplace);
router.get('/marketplace/relatorios/:id',          ...inv, relatorioMarketplace);
router.post('/marketplace/relatorios/gerar',       autenticar, exigirPerfil('admin'), gerarRelatorioMarketplace);
router.post('/marketplace/sincronizar',            autenticar, exigirPerfil('admin'), sincronizarMarketplace);

// ── Lojinha Boxer (admin, operador e SAC / Suporte)
const loja = [autenticar, acessoLojinha];
router.get('/lojinha/config',   ...loja, configLojinha);
router.get('/lojinha/cliente',  ...loja, buscarClienteLojinha);
router.get('/lojinha/produto',  ...loja, buscarProdutoLojinha);
router.get('/lojinha/loja-integrada/:numero', ...loja, buscarPedidoLojaIntegrada);
router.get('/lojinha/zen-pedido/:numero', ...loja, buscarPedidoZenLojinha);
router.get('/lojinha/pedidos/:id/nf/:tipo', ...loja, arquivoNotaLojinha);
router.post('/lojinha/pedidos/zen', ...loja, criarPedidoLojinhaFaturada);
router.get('/lojinha/pedidos',  ...loja, listarPedidosLojinha);
router.post('/lojinha/pedidos', ...loja, criarPedidoLojinha);
router.post('/lojinha/pedidos/:id/zen', ...loja, reenviarZenLojinha);
router.post('/lojinha/pedidos/:id/pipefy', ...loja, reenviarPipefyLojinha);
router.post('/lojinha/pedidos/:id/mover',  ...loja, moverPedidoLojinha);
router.post('/lojinha/pedidos/:id/campos', ...loja, editarCamposLojinha);
router.post('/lojinha/pedidos/:id/fotos',  ...loja, enviarFotoLojinha);
router.get('/lojinha/fotos/:fotoId',       ...loja, verFotoLojinha);
router.delete('/lojinha/fotos/:fotoId',    ...loja, excluirFotoLojinha);
router.get('/lojinha/movimentos',          ...loja, listarMovimentosLojinha);
router.get('/lojinha/quadro-config',        ...loja, verConfigLojinha);
router.post('/lojinha/quadro-config',       ...loja, exigirPerfil('admin'), salvarConfigLojinha);
router.post('/lojinha/quadro-config/campos/:id/opcoes', ...loja, adicionarOpcaoLojinha);
router.delete('/lojinha/pedidos/:id', ...loja, excluirPedidoLojinha);
router.post('/lojinha/pedidos/:id/excluir-zen', ...loja, excluirSoZenLojinha);

// ── Logística CIF (Enviar) — continuação da Lojinha (pedido Finalizado entra aqui)
// Telas criadas pelo admin (quadros de cards) e nomes das telas
router.get('/inicio/resumo',                  autenticar, resumoInicio);
router.get('/inicio/busca',                   autenticar, buscaInicio);
// Construtor de telas (beta): só o dono até ser ligado para todos
const ctr = [autenticar, acessoConstrutor];
router.get('/construtor/status',                 autenticar, statusConstrutor);
router.post('/construtor/ligar',                 autenticar, ligarConstrutor);
router.get('/construtor/rascunhos',              ...ctr, listarRascunhos);
router.post('/construtor/rascunhos',             ...ctr, criarRascunho);
router.get('/construtor/rascunhos/:id',          ...ctr, verRascunho);
router.put('/construtor/rascunhos/:id',          ...ctr, salvarRascunho);
router.delete('/construtor/rascunhos/:id',       ...ctr, excluirRascunho);
router.post('/construtor/rascunhos/:id/aprovar', ...ctr, aprovarRascunho);
router.get('/construtor/telas',                  ...ctr, telasParaCopiar);
router.get('/construtor/telas/:qid',             ...ctr, copiarTela);
router.get('/telas',                          autenticar, verTelas);
router.post('/telas/quadros',                 autenticar, exigirPerfil('admin'), criarQuadro);
router.patch('/telas/quadros/:id',            autenticar, exigirPerfil('admin'), editarQuadro);
router.put('/telas/nomes',                    autenticar, exigirPerfil('admin'), salvarNomesTelas);
const qd = [autenticar, acessoQuadro];
router.get('/quadros/:qid/cards',             ...qd, listarCards);
router.post('/quadros/:qid/cards',            ...qd, criarCard);
router.post('/quadros/:qid/cards/:id/mover',  ...qd, moverCard);
router.post('/quadros/:qid/cards/:id/encaminhar', ...qd, encaminharCard);
router.post('/quadros/:qid/cards/:id/campos', ...qd, editarCamposCard);
router.delete('/quadros/:qid/cards/:id',      ...qd, excluirCard);
router.post('/quadros/:qid/cards/:id/fotos',  ...qd, enviarFotoQuadro);
router.get('/quadros/:qid/fotos/:fotoId',     ...qd, verFotoQuadro);
router.delete('/quadros/:qid/fotos/:fotoId',  ...qd, excluirFotoQuadro);
router.get('/quadros/:qid/movimentos',        ...qd, listarMovimentosQuadro);
router.get('/quadros/:qid/cards/:id/nf/:tipo', ...qd, arquivoNotaCardQuadro);
router.get('/quadros/:qid/config',            ...qd, verConfigQuadro);
router.post('/quadros/:qid/config',           ...qd, exigirPerfil('admin'), salvarConfigQuadroDin);
router.post('/quadros/:qid/config/campos/:id/opcoes', ...qd, adicionarOpcaoQuadro);

const cif = [autenticar, acessoCif];
// Agenda Boxer (tarefas e compromissos) — todos com login; cada um vê só o que é seu ou compartilhado com ele
router.get('/agenda/usuarios',                 autenticar, listarUsuariosAgenda);
router.get('/agenda/tarefas',                  autenticar, listarTarefas);
router.post('/agenda/tarefas',                 autenticar, criarTarefa);
router.get('/agenda/tarefas/:id',              autenticar, verTarefa);
router.patch('/agenda/tarefas/:id',            autenticar, editarTarefa);
router.delete('/agenda/tarefas/:id',           autenticar, excluirTarefa);
router.post('/agenda/tarefas/:id/redirecionar', autenticar, redirecionarTarefa);
router.post('/agenda/tarefas/:id/comentarios', autenticar, comentarTarefa);
router.post('/agenda/tarefas/:id/anexos',      autenticar, anexarTarefa);
router.get('/agenda/anexos/:id',               autenticar, baixarAnexoAgenda);
router.delete('/agenda/anexos/:id',            autenticar, excluirAnexoAgenda);
router.get('/agenda/compromissos',             autenticar, listarCompromissos);
router.post('/agenda/compromissos',            autenticar, criarCompromisso);
router.patch('/agenda/compromissos/:id',       autenticar, editarCompromisso);
router.delete('/agenda/compromissos/:id',      autenticar, excluirCompromisso);
// Sino: novidades do sistema e avisos pessoais
router.get('/notificacoes',                    autenticar, listarNotificacoes);
router.post('/notificacoes/lidas',             autenticar, marcarLidas);

router.get('/logistica-cif/pedidos',              ...cif, listarPedidosCif);
router.post('/logistica-cif/importar-entrada',      ...cif, exigirPerfil('admin'), importarEntradaGarantia); // "Trazer do Pipefy" (só lê o Pipefy)
router.get('/logistica-cif/pedidos/:id/nf/:tipo', ...cif, arquivoNotaLojinha);
router.post('/logistica-cif/pedidos/:id/mover',   ...cif, moverPedidoCif);
router.post('/logistica-cif/pedidos/:id/campos',  ...cif, editarCamposCif);
router.post('/logistica-cif/pedidos/:id/nome',    ...cif, renomearCif);
router.delete('/logistica-cif/pedidos/:id',        ...cif, excluirPedidoCif);
router.post('/logistica-cif/pedidos/:id/orcamento-perda', ...cif, criarOrcamentoPerda);
router.get('/logistica-cif/pedidos/:id/laudo',   ...cif, verLaudoCif);   // laudo técnico (Em Manutenção): prévia + versões
router.post('/logistica-cif/pedidos/:id/laudo',  ...cif, gerarLaudoCif);
router.get('/logistica-cif/laudos/:laudoId/pdf', ...cif, pdfLaudoCif);
router.delete('/logistica-cif/laudos/:laudoId', ...cif, excluirLaudoCif);
router.get('/logistica-cif/pedidos/:id/tratativa', ...cif, verTratativaCif);
router.get('/logistica-cif/pedidos/:id/tratativa/anexo', ...cif, anexoTratativaCif);
router.post('/logistica-cif/pedidos/:id/fotos',   ...cif, enviarFotoLojinha);
router.get('/logistica-cif/fotos/:fotoId',        ...cif, verFotoLojinha);
router.delete('/logistica-cif/fotos/:fotoId',     ...cif, excluirFotoLojinha);
router.get('/logistica-cif/movimentos',           ...cif, listarMovimentosLojinha);
router.get('/logistica-cif/quadro-config',        ...cif, verConfigCif);
router.get('/logistica-cif/lojinha-config',       ...cif, verConfigLojinha);   // campos da Lojinha, só para mostrar no card
router.post('/logistica-cif/quadro-config',       ...cif, exigirPerfil('admin'), salvarConfigCif);
router.post('/logistica-cif/quadro-config/campos/:id/opcoes', ...cif, adicionarOpcaoCif);

// ── Integrações: chaves da API pública (só admin)
// Sankhya (E2): teste de conexão — só admin, só leitura (autentica e lê empresas e locais de estoque)
// 21/12/2026: consulta de LEITURA no Sankhya (admin) para montar as integrações (pedidos -> WMS etc.)
// ?tipo=rest&caminho=/v1/vendas/pedidos&page=0   |   ?tipo=entidade&entidade=CabecalhoNota&criterio=...&campos=NUNOTA,CODTIPOPER&pagina=0
router.get('/sankhya/consultar', autenticar, exigirPerfil('admin'), async (req, res) => {
  const { tipo, caminho, entidade, criterio, campos, pagina, ...params } = req.query;
  try {
    const dados = await consultarSankhya({ tipo, caminho, params, entidade, criterio,
      campos: String(campos || '').split(',').map(s => s.trim()).filter(Boolean), pagina: Number(pagina) || 0 });
    res.json({ ok: true, dados });
  } catch (e) { res.status(400).json({ ok: false, erro: e.message }); }
});

// 21/12/2026: pedido de venda no Sankhya até ficar liberado para o WMS (admin; base de produção do Sankhya!)
// { acao: 'criarPedido', ...dados de criarPedidoVendaSankhya } | { acao: 'incluirBruto', corpo } | { acao: 'confirmar', nunota }
// | { acao: 'ler', nunota } | { acao: 'excluir', nunota }
router.post('/sankhya/pedido-venda', autenticar, exigirPerfil('admin'), async (req, res) => {
  const { acao, nunota, corpo, ...dados } = req.body || {};
  try {
    let r;
    if (acao === 'criarPedido') r = await criarPedidoVendaSankhya(dados);
    else if (acao === 'incluirBruto') r = await sankhyaPost('/v1/vendas/pedidos', corpo || {});
    else if (acao === 'confirmar') r = await confirmarNotaSankhya(nunota);
    else if (acao === 'ajustarPrecos') r = await ajustarPrecosTabela(dados.itens || []);
    else if (acao === 'ler') r = await lerCabecalhoPedido(nunota);
    else if (acao === 'excluir') r = await excluirNotasSankhya(nunota);
    else return res.status(400).json({ ok: false, erro: 'acao inválida' });
    console.log(`[Sankhya] pedido-venda ${acao} por ${req.usuario?.nome}:`, JSON.stringify(r).slice(0, 300));
    res.json({ ok: true, dados: r });
  } catch (e) { res.status(400).json({ ok: false, erro: e.message, corpo: e.corpo || e.resposta || null }); }
});

router.get('/sankhya/testar', autenticar, exigirPerfil('admin'), async (req, res, next) => {
  try { res.json(await testarConexaoSankhya()); } catch (err) { next(err); }
});

const soAdminReal = (req, res, next) => (req.usuario?.perfil === 'admin' ? next() : res.status(403).json({ erro: 'Só o administrador gerencia as chaves da API.' }));
const apiAdmin = [autenticar, soAdminReal];
router.get('/integracoes/opcoes',            ...apiAdmin, opcoesIntegracao);
router.get('/integracoes/chaves',            ...apiAdmin, listarChavesApi);
router.post('/integracoes/chaves',           ...apiAdmin, criarChaveApi);
router.patch('/integracoes/chaves/:id',      ...apiAdmin, editarChaveApi);
router.delete('/integracoes/chaves/:id',     ...apiAdmin, excluirChaveApi);
router.get('/integracoes/chaves/:id/acessos', ...apiAdmin, acessosDaChave);

// ── Relatórios (histórico do Pipefy dentro do sistema)
const relBase = [autenticar, exigirPerfil('operador', 'admin')];
const relAdmin = [autenticar, exigirPerfil('admin')];
router.get('/relatorios/importacao',               ...relBase,  estadoImpRel);
router.post('/relatorios/importacao/pipes',        ...relAdmin, listarPipesPipefyRel);
router.post('/relatorios/importacao/lote',         ...relAdmin, importarLoteRel);
router.get('/relatorios/pipes',                    ...relBase,  listarPipesRel);

// ── Painel Logístico (frontend/public/painel) — mesmo login; tela "painel"
router.get('/painel/eu',               autenticar, euPainel);
router.get('/painel/meta',             autenticar, lerPainel, metaPainel);
router.put('/painel/meta',             autenticar, editarPainel, salvarMetaPainel);
router.get('/painel/blocos/:ds',       autenticar, lerPainel, blocosPainel);
router.delete('/painel/blocos/:ds',    autenticar, editarPainel, apagarBlocosPainel);
router.post('/painel/blocos',          autenticar, editarPainel, gravarBlocosPainel);
router.get('/painel/estado',           autenticar, lerPainel, estadoPainel);
router.put('/painel/estado',           autenticar, editarPainel, salvarEstadoPainel);
router.get('/relatorios/fontes',                   ...relBase,  listarFontesRel);
router.post('/relatorios/executar',                ...relBase,  executarRel);
router.get('/relatorios',                          ...relBase,  listarRel);
router.get('/relatorios/:id',                      ...relBase,  verRel);
router.post('/relatorios',                         ...relBase,  criarRel);
router.patch('/relatorios/:id',                    ...relBase,  salvarRel);
router.delete('/relatorios/:id',                   ...relBase,  excluirRel);

// Recebimento/Importação: tela retirada em 07/12/2026 (recebimento agora no WMS). As tabelas rec_imp_*
// continuam para a planilha (/api/planilhas/recebimento-pecas) e a foto do catálogo segue em /integracoes/wms.

export default router;
