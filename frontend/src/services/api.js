// ============================================================
// services/api.js — Cliente HTTP centralizado
// ============================================================
import axios from 'axios';
import { cabecalhoAmbiente, conferirRespostaAmbiente } from '../lib/ambiente';

export const baseURL = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api`
  : '/api';

const api = axios.create({
  baseURL,
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('boxer_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // homologação (Sankhya). 21/12/2026: o código do login único (SSO) é sempre da produção — o WMS troca
  // o código no servidor do Operações sem o cabeçalho, então ele não pode ficar no banco de teste.
  if (!config.semAmbiente) Object.assign(config.headers, cabecalhoAmbiente());
  return config;
});

api.interceptors.response.use(
  (response) => { conferirRespostaAmbiente(response.headers?.['x-ambiente']); return response; },
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('boxer_token');
      localStorage.removeItem('boxer_usuario');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// Agenda Boxer (tarefas e compromissos)
export const agendaService = {
  usuarios:        ()             => api.get('/agenda/usuarios'),
  tarefas:         (filtro)       => api.get('/agenda/tarefas', { params: { filtro }, timeout: 20000 }),
  tarefa:          (id)           => api.get(`/agenda/tarefas/${id}`),
  criarTarefa:     (dados)        => api.post('/agenda/tarefas', dados),
  editarTarefa:    (id, dados)    => api.patch(`/agenda/tarefas/${id}`, dados),
  excluirTarefa:   (id)           => api.delete(`/agenda/tarefas/${id}`),
  redirecionar:    (id, usuario_id, recado) => api.post(`/agenda/tarefas/${id}/redirecionar`, { usuario_id, recado }),
  comentar:        (id, texto)    => api.post(`/agenda/tarefas/${id}/comentarios`, { texto }),
  anexar:          (id, nome, arquivo) => api.post(`/agenda/tarefas/${id}/anexos`, { nome, arquivo }, { timeout: 60000 }),
  baixarAnexo:     (id)           => api.get(`/agenda/anexos/${id}`, { responseType: 'blob', timeout: 60000 }),
  excluirAnexo:    (id)           => api.delete(`/agenda/anexos/${id}`),
  compromissos:    (de, ate)      => api.get('/agenda/compromissos', { params: { de, ate }, timeout: 20000 }),
  criarCompromisso: (dados)       => api.post('/agenda/compromissos', dados),
  editarCompromisso: (id, dados)  => api.patch(`/agenda/compromissos/${id}`, dados),
  excluirCompromisso: (id)        => api.delete(`/agenda/compromissos/${id}`),
};

// Sino: novidades do sistema e avisos pessoais
export const notificacoesService = {
  listar:  ()    => api.get('/notificacoes', { timeout: 20000 }),
  lidas:   (ids) => api.post('/notificacoes/lidas', { ids }),
};

export const authService = {
  login:       (email, senha)              => api.post('/auth/login', { email, senha }),
  me:          ()                          => api.get('/auth/me'),
  trocarSenha: (senha_nova)                => api.patch('/auth/trocar-senha', { senha_nova }),
  alterarSenha: (senha_atual, senha_nova)  => api.patch('/auth/alterar-senha', { senha_atual, senha_nova }),
  esqueciSenha:   (email)                  => api.post('/auth/esqueci-senha', { email }),
  validarReset:   (token)                  => api.get(`/auth/redefinir-senha/${encodeURIComponent(token)}`),
  redefinirSenha: (token, senha_nova)      => api.post('/auth/redefinir-senha', { token, senha_nova }),
};

export const materiaisService = {
  listar:          (params) => api.get('/materiais', { params }),
  detalhar:        (id)     => api.get(`/materiais/${id}`),
  categorias:      ()       => api.get('/categorias'),
  atualizarEstoque:(id, d)  => api.patch(`/materiais/${id}/estoque`, d),
};

export const necessidadesPecasService = {
  listar:         ()                => api.get('/necessidades-pecas'),
  criar:          (codigo, quantidade) => api.post('/necessidades-pecas', { codigo, quantidade }),
  iniciarRevisao: (id)               => api.post(`/necessidades-pecas/${id}/iniciar-revisao`),
  editar:         (id, dados)        => api.patch(`/necessidades-pecas/${id}`, dados),
  aprovar:        (id, quantidade)   => api.post(`/necessidades-pecas/${id}/aprovar`, { quantidade }),
  recusar:        (id, motivo)       => api.post(`/necessidades-pecas/${id}/recusar`, { motivo }),
  comex:          (id, solicitado, obs) => api.post(`/necessidades-pecas/${id}/comex`, { solicitado, obs }),
  enviar:         (id)               => api.post(`/necessidades-pecas/${id}/enviar`),
  cancelar:       (id)               => api.post(`/necessidades-pecas/${id}/cancelar`),
  gerarRelatorio:   ()               => api.post('/necessidades-pecas/relatorios'),
  listarRelatorios: ()               => api.get('/necessidades-pecas/relatorios'),
  detalharRelatorio:(id)             => api.get(`/necessidades-pecas/relatorios/${id}`),
};

export const pedidosOrcamentoService = {
  imagem:      (url)               => api.get(url, { responseType: 'blob', timeout: 30000 }),
  enviarFoto:  (id, dados)         => api.post(`/pedidos-orcamento/${id}/fotos`, dados, { timeout: 60000 }),
  excluirFoto: (fotoId)            => api.delete(`/pedidos-orcamento/fotos/${fotoId}`),
  modelos:     ()                  => api.get('/pedidos-orcamento/modelos', { timeout: 60000 }),
  config:      ()                  => api.get('/pedidos-orcamento/config', { timeout: 30000 }),
  salvarConfig: (dados)            => api.post('/pedidos-orcamento/config', dados, { timeout: 60000 }),
  criarOpcao:  (campoId, opcao)    => api.post(`/pedidos-orcamento/config/campos/${campoId}/opcoes`, { opcao }),
  criarModelo: (nome)              => api.post('/pedidos-orcamento/modelos', { nome }),
  listar:   (params)            => api.get('/pedidos-orcamento', params ? { params } : undefined),
  criar:    (referencia, observacoes) => api.post('/pedidos-orcamento', { referencia, observacoes }),
  mover:    (id, status)         => api.patch(`/pedidos-orcamento/${id}/mover`, { status }, { timeout: 90000 }),
  editar:   (id, dados)          => api.patch(`/pedidos-orcamento/${id}`, dados),
  cancelar: (id)                 => api.post(`/pedidos-orcamento/${id}/cancelar`),
  cancelarZen: (id)              => api.post(`/pedidos-orcamento/${id}/cancelar-zen`),
  excluirZen: (id)               => api.post(`/pedidos-orcamento/${id}/excluir-zen`, {}, { timeout: 120000 }),
  retirarRecusadas: (id)         => api.post(`/pedidos-orcamento/${id}/retirar-recusadas`),
  adicionarPecas:   (id)         => api.post(`/pedidos-orcamento/${id}/adicionar-pecas`, {}, { timeout: 120000 }),
  alterarFormaPagamento: (id)    => api.post(`/pedidos-orcamento/${id}/alterar-forma-pagamento`, {}, { timeout: 120000 }),
  descontoZen:           (id, valor) => api.post(`/pedidos-orcamento/${id}/desconto-zen`, { valor }, { timeout: 120000 }),
  semCustoZen:           (id) => api.post(`/pedidos-orcamento/${id}/sem-custo-zen`, {}, { timeout: 180000 }),
  finalizarSeparacaoZen: (id)    => api.post(`/pedidos-orcamento/${id}/finalizar-separacao-zen`, {}, { timeout: 120000 }),
  atualizarItensZen: (id)        => api.post(`/pedidos-orcamento/${id}/atualizar-itens-zen`, {}, { timeout: 120000 }),
  sincronizarPipefy: ()          => api.post('/pedidos-orcamento/sincronizar-pipefy', {}, { timeout: 120000 }),
  importarEntrada:  ()           => api.post('/pedidos-orcamento/importar-entrada', {}, { timeout: 120000 }),
  movimentos: (params)           => api.get('/pedidos-orcamento/movimentos', { params, timeout: 30000 }),
  estrutura: ()                  => api.get('/pedidos-orcamento/estrutura', { timeout: 30000 }),
  editarCampos: (id, campos)     => api.patch(`/pedidos-orcamento/${id}/campos`, { campos }),
  renomear: (id, nome)           => api.patch(`/pedidos-orcamento/${id}/nome`, { nome }),
  novoCard: (campos)             => api.post('/pedidos-orcamento/novo-card', { campos }),
  clienteZen: (documento)        => api.get('/pedidos-orcamento/cliente-zen', { params: { documento }, timeout: 30000 }),
};

export const inventarioService = {
  listar:       (local)             => api.get('/inventarios', { params: { local } }),
  indicadores:  (meses, local)      => api.get('/inventarios/indicadores', { params: { meses, local }, timeout: 30000 }),
  previa:       (filtros)           => api.post('/inventarios/previa', filtros, { timeout: 120000 }),
  criar:        (filtros)           => api.post('/inventarios', filtros, { timeout: 120000 }),
  detalhar:     (id)                => api.get(`/inventarios/${id}`, { timeout: 30000 }),
  meu:          (id, modo)          => api.get(`/inventarios/${id}/meu`, { params: { modo }, timeout: 20000 }),
  buscar:       (id, texto, modo)   => api.get(`/inventarios/${id}/buscar`, { params: { texto, modo }, timeout: 30000 }),
  contar:       (id, itemId, dados) => api.post(`/inventarios/${id}/itens/${itemId}/contar`, dados, { timeout: 30000 }),
  historico:    (id, itemId)        => api.get(`/inventarios/${id}/itens/${itemId}/historico`),
  recontar:     (id, itens)         => api.post(`/inventarios/${id}/recontar`, { itens }),
  finalizar:    (id)                => api.post(`/inventarios/${id}/finalizar`),
  cancelar:     (id)                => api.post(`/inventarios/${id}/cancelar`),
  planilhaConfig: ()                => api.get('/inventarios/planilha/config'),
  marcarPlanilha: (id)              => api.post(`/inventarios/${id}/planilha`),
  exportarPlanilha: (id)            => api.post(`/inventarios/${id}/planilha/exportar`, {}, { timeout: 60000 }),
  ajusteZen:    (id, itemId, ajustado) => api.post(`/inventarios/${id}/itens/${itemId}/ajuste-zen`, { ajustado }),
};

export const marketplaceService = {
  saidas:        (params)          => api.get('/marketplace/saidas', { params, timeout: 60000 }),
  reposicao:     (params)          => api.get('/marketplace/reposicao', { params, timeout: 60000 }),
  relatorios:    ()                => api.get('/marketplace/relatorios'),
  relatorio:     (id)              => api.get(`/marketplace/relatorios/${id}`),
  gerarRelatorio: ()               => api.post('/marketplace/relatorios/gerar', null, { timeout: 90000 }),
};


// Bases de registros (descrição + valor) — campo "Registro"
export const basesService = {
  listar:         ()               => api.get('/bases'),
  criar:          (nome, comValor = true) => api.post('/bases', { nome, com_valor: comValor }),
  excluir:        (baseId)         => api.delete(`/bases/${baseId}`),
  registros:      (baseId, params) => api.get(`/bases/${baseId}/registros`, params ? { params } : undefined),
  criarRegistro:  (baseId, dados)  => api.post(`/bases/${baseId}/registros`, dados),
  editarRegistro: (id, dados)      => api.patch(`/bases/registros/${id}`, dados),
  editarBase:     (baseId, dados)  => api.patch(`/bases/${baseId}`, dados),
  excluirRegistro: (id)            => api.delete(`/bases/registros/${id}`),
  importar:       (baseId, linhas) => api.post(`/bases/${baseId}/importar`, { linhas }, { timeout: 120000 }),
  lotes:          (baseId)         => api.get(`/bases/${baseId}/lotes`),
  desfazer:       (baseId, corpo)  => api.post(`/bases/${baseId}/desfazer`, corpo, { timeout: 60000 }),
  importarPipefy: (cursor, baseId) => api.post('/bases/importar-pipefy', { cursor, base_id: baseId }, { timeout: 120000 }),
};

export const lojinhaService = {
  config:  ()          => api.get('/lojinha/config'),
  cliente: (documento) => api.get('/lojinha/cliente', { params: { documento }, timeout: 30000 }),
  produto: (sku)       => api.get('/lojinha/produto', { params: { sku } }),
  lojaIntegrada: (numero) => api.get(`/lojinha/loja-integrada/${encodeURIComponent(numero)}`, { timeout: 60000 }),
  zenPedido: (numero)  => api.get(`/lojinha/zen-pedido/${encodeURIComponent(numero)}`, { timeout: 60000 }),
  criarFaturada: (dados) => api.post('/lojinha/pedidos/zen', dados, { timeout: 120000 }),
  pedidos: ()          => api.get('/lojinha/pedidos'),
  criar:   (dados)     => api.post('/lojinha/pedidos', dados, { timeout: 120000 }),
  reenviarZen: (id, transacao) => api.post(`/lojinha/pedidos/${id}/zen`, transacao !== undefined ? { transacao } : {}, { timeout: 120000 }),
  reenviarPipefy: (id) => api.post(`/lojinha/pedidos/${id}/pipefy`, {}, { timeout: 120000 }),
  mover:   (id, status) => api.post(`/lojinha/pedidos/${id}/mover`, { status }),
  quadroConfig:       ()      => api.get('/lojinha/quadro-config', { timeout: 30000 }),
  salvarQuadroConfig: (dados) => api.post('/lojinha/quadro-config', dados, { timeout: 60000 }),
  criarOpcao:         (campoId, opcao) => api.post(`/lojinha/quadro-config/campos/${campoId}/opcoes`, { opcao }),
  editarCampos: (id, campos)  => api.post(`/lojinha/pedidos/${id}/campos`, { campos }),
  imagem:      (url)          => api.get(url, { responseType: 'blob', timeout: 30000 }),
  enviarFoto:  (id, dados)    => api.post(`/lojinha/pedidos/${id}/fotos`, dados, { timeout: 60000 }),
  excluirFoto: (fotoId)       => api.delete(`/lojinha/fotos/${fotoId}`),
  movimentos:  (params)       => api.get('/lojinha/movimentos', { params, timeout: 30000 }),
  excluir: (id)        => api.delete(`/lojinha/pedidos/${id}`, { timeout: 120000 }),
  excluirNoZen: (id)   => api.post(`/lojinha/pedidos/${id}/excluir-zen`, {}, { timeout: 120000 }),
};

// Logística CIF (Enviar) — continuação da Lojinha
export const cifService = {
  pedidos:     ()             => api.get('/logistica-cif/pedidos'),
  importarEntrada: ()         => api.post('/logistica-cif/importar-entrada', {}, { timeout: 120000 }), // "Trazer do Pipefy" (Garantia)
  mover:       (id, status)   => api.post(`/logistica-cif/pedidos/${id}/mover`, { status }),
  excluir:     (id)           => api.delete(`/logistica-cif/pedidos/${id}`),
  orcamentoPerda: (id)        => api.post(`/logistica-cif/pedidos/${id}/orcamento-perda`, {}, { timeout: 60000 }),
  laudo:       (id)           => api.get(`/logistica-cif/pedidos/${id}/laudo`, { timeout: 30000 }),        // laudo técnico (Em Manutenção)
  gerarLaudo:  (id, contato)  => api.post(`/logistica-cif/pedidos/${id}/laudo`, contato || {}, { timeout: 60000 }),
  laudoPdf:    (laudoId)      => api.get(`/logistica-cif/laudos/${laudoId}/pdf`, { responseType: 'blob', timeout: 60000 }),
  excluirLaudo: (laudoId)     => api.delete(`/logistica-cif/laudos/${laudoId}`),
  editarCampos: (id, campos)  => api.post(`/logistica-cif/pedidos/${id}/campos`, { campos }),
  renomear:     (id, nome)    => api.post(`/logistica-cif/pedidos/${id}/nome`, { nome }),
  quadroConfig:       ()      => api.get('/logistica-cif/quadro-config', { timeout: 30000 }),
  lojinhaConfig:      ()      => api.get('/logistica-cif/lojinha-config', { timeout: 30000 }), // campos da Lojinha (só consulta)
  salvarQuadroConfig: (dados) => api.post('/logistica-cif/quadro-config', dados, { timeout: 60000 }),
  criarOpcao:  (campoId, opcao) => api.post(`/logistica-cif/quadro-config/campos/${campoId}/opcoes`, { opcao }),
  imagem:      (url)          => api.get(url, { responseType: 'blob', timeout: 30000 }),
  enviarFoto:  (id, dados)    => api.post(`/logistica-cif/pedidos/${id}/fotos`, dados, { timeout: 60000 }),
  excluirFoto: (fotoId)       => api.delete(`/logistica-cif/fotos/${fotoId}`),
  movimentos:  (params)       => api.get('/logistica-cif/movimentos', { params, timeout: 30000 }),
};

// Vídeos e arquivos grandes (Vercel Blob) — tela Armazenamento
export const blobService = {
  uso:      ()            => api.get('/blob/uso', { timeout: 30000 }),
  alerta:   ()            => api.get('/blob/alerta'),
  limites:  (dados)       => api.put('/blob/limites', dados),
  excluir:  (id)          => api.delete(`/blob/arquivos/${id}`),
  conferir: ()            => api.post('/blob/conferir', {}, { timeout: 60000 }),
  visto:    (id, quadro)  => api.post(`/blob/visto/${id}`, { quadro }).catch(() => {}),
};

export const requisicoesService = {
  criar:       (dados)           => api.post('/requisicoes', dados),
  listar:      (params)          => api.get('/requisicoes', { params }),
  detalhar:    (id)              => api.get(`/requisicoes/${id}`),
  relatorio:    () => api.get('/requisicoes/relatorio'),
  mudarStatus: (id, status, obs) => api.patch(`/requisicoes/${id}/status`, { status, observacao: obs }),
};

export const adminService = {
  listarUsuarios:   ()       => api.get('/admin/usuarios'),
  criarUsuario:     (dados)  => api.post('/admin/usuarios', dados),
  atualizarUsuario: (id, d)  => api.patch(`/admin/usuarios/${id}`, d),
  excluirUsuario:   (id)     => api.delete(`/admin/usuarios/${id}`),
  acessoFrotas:     (id)     => api.get(`/admin/usuarios/${id}/frotas`, { timeout: 30000 }),
  salvarAcessoFrotas: (id, d) => api.put(`/admin/usuarios/${id}/frotas`, d, { timeout: 30000 }),
  acessoWms:        (id)     => api.get(`/admin/usuarios/${id}/wms`, { timeout: 30000 }),
  salvarAcessoWms:  (id, d) => api.put(`/admin/usuarios/${id}/wms`, d, { timeout: 30000 }),
  departamentos:    ()       => api.get('/admin/departamentos'),
  pedidosSenha:     ()       => api.get('/admin/senha-pedidos'),
  resolverPedidoSenha: (id, descartar = false) => api.post(`/admin/senha-pedidos/${id}/resolver`, { descartar }),
  pipefyUso:        ()       => api.get('/admin/pipefy-uso'),
  pipefyChamadas:   (params) => api.get('/admin/pipefy-uso/chamadas', { params, timeout: 30000 }),
};

export const materialFornecedoresService = {
  listar:     (materialId) => api.get('/materiais/'+materialId+'/fornecedores'),
  vincular:   (materialId, d) => api.post('/materiais/'+materialId+'/fornecedores', d),
  desvincular:(materialId, fornecedorId) => api.delete('/materiais/'+materialId+'/fornecedores/'+fornecedorId),
};

export const fornecedoresService = {
  listar:  () => api.get('/fornecedores'),
  criar:   (d) => api.post('/fornecedores', d),
  editar:  (id, d) => api.patch('/fornecedores/'+id, d),
  excluir: (id) => api.delete('/fornecedores/'+id),
  zen:     (documento) => api.get('/fornecedores/zen', { params: { documento }, timeout: 30000 }),
};

export const comprasService = {
  listarProcessos:  ()                      => api.get('/compras/processos'),
  detalharProcesso: (id)                    => api.get(`/compras/processos/${id}`),
  criarProcesso:    (itens)                 => api.post('/compras/processos', { itens }),
  cancelarProcesso: (id)                    => api.post(`/compras/processos/${id}/cancelar`),
  excluirProcesso:  (id)                    => api.delete(`/compras/processos/${id}`),
  detalharItem:     (processoId, itemId)    => api.get(`/compras/processos/${processoId}/itens/${itemId}`),
  editarQuantidade: (processoId, itemId, quantidade) =>
    api.patch(`/compras/processos/${processoId}/itens/${itemId}`, { quantidade_necessaria: quantidade }),
  adicionarCotacao: (processoId, itemId, d) => api.post(`/compras/processos/${processoId}/itens/${itemId}/cotacoes`, d),
  aprovarItem:      (processoId, itemId, cotacaoId) => api.post(`/compras/processos/${processoId}/itens/${itemId}/aprovar`, { cotacao_id: cotacaoId }),
  cancelarItem:     (processoId, itemId)    => api.post(`/compras/processos/${processoId}/itens/${itemId}/cancelar`),
  historico:        (params)                => api.get('/compras/historico', { params }),
  dashboard:        (params)                => api.get('/compras/dashboard', { params }),
  acompanhamento:   ()                      => api.get('/compras/acompanhamento'),
  confirmarEntrega: (processoId, itemId, numeroNotaFiscal) =>
    api.post(`/compras/processos/${processoId}/itens/${itemId}/confirmar-entrega`, { numero_nota_fiscal: numeroNotaFiscal }),
};

export default api;

// Tratativa do SAC (Pipefy, só leitura) no Formulário inicial do card de Orçamento
export const tratativaService = {
  ver:   (id, atualizar = false) => api.get(`/pedidos-orcamento/${id}/tratativa`, { params: atualizar ? { atualizar: 1 } : {}, timeout: 60000 }),
  anexo: (id, caminho)           => api.get(`/pedidos-orcamento/${id}/tratativa/anexo`, { params: { caminho }, timeout: 30000 }),
  // Garantia (Logística CIF): mesma tratativa do SAC
  verCif:   (id, atualizar = false) => api.get(`/logistica-cif/pedidos/${id}/tratativa`, { params: atualizar ? { atualizar: 1 } : {}, timeout: 60000 }),
  anexoCif: (id, caminho)           => api.get(`/logistica-cif/pedidos/${id}/tratativa/anexo`, { params: { caminho }, timeout: 30000 }),
  // Foto guardada no banco (tratativa do SAC do Boxer): baixa a imagem
  arquivo:    (id, caminho) => api.get(`/pedidos-orcamento/${id}/tratativa/anexo`, { params: { caminho, baixar: 1 }, responseType: 'blob', timeout: 60000 }),
  arquivoCif: (id, caminho) => api.get(`/logistica-cif/pedidos/${id}/tratativa/anexo`, { params: { caminho, baixar: 1 }, responseType: 'blob', timeout: 60000 }),
};

// Telas criadas pelo admin (quadros de cards) e nomes das telas renomeadas
// Construtor de telas (beta)
export const construtorService = {
  status:       ()            => api.get('/construtor/status'),
  ligar:        (ligado)      => api.post('/construtor/ligar', { ligado }),
  rascunhos:    ()            => api.get('/construtor/rascunhos'),
  ver:          (id)          => api.get(`/construtor/rascunhos/${id}`),
  criar:        (dados)       => api.post('/construtor/rascunhos', dados),
  salvar:       (id, dados)   => api.put(`/construtor/rascunhos/${id}`, dados),
  excluir:      (id)          => api.delete(`/construtor/rascunhos/${id}`),
  aprovar:      (id)          => api.post(`/construtor/rascunhos/${id}/aprovar`, {}, { timeout: 60000 }),
  telas:        ()            => api.get('/construtor/telas'),
  copiarTela:   (qid)         => api.get(`/construtor/telas/${qid}`),
};
export const telasService = {
  ver:          ()           => api.get('/telas'),
  criarQuadro:  (nome)       => api.post('/telas/quadros', { nome }),
  editarQuadro: (id, dados)  => api.patch(`/telas/quadros/${id}`, dados),
  salvarNomes:  (nomes)      => api.put('/telas/nomes', { nomes }),
};
/** Serviço de um quadro criado pelo admin (mesmo formato dos serviços da Lojinha/CIF). */
export const quadroService = (qid) => ({
  cards:        ()              => api.get(`/quadros/${qid}/cards`, { timeout: 25000 }),
  criar:        (dados)         => api.post(`/quadros/${qid}/cards`, dados),
  mover:        (id, status)    => api.post(`/quadros/${qid}/cards/${id}/mover`, { status }),
  encaminhar:   (id)            => api.post(`/quadros/${qid}/cards/${id}/encaminhar`, {}, { timeout: 60000 }),
  editarCampos: (id, campos, titulo) => api.post(`/quadros/${qid}/cards/${id}/campos`, { campos, titulo }),
  excluir:      (id)            => api.delete(`/quadros/${qid}/cards/${id}`),
  config:       ()              => api.get(`/quadros/${qid}/config`, { timeout: 30000 }),
  salvarConfig: (dados)         => api.post(`/quadros/${qid}/config`, dados, { timeout: 60000 }),
  criarOpcao:   (campoId, opcao) => api.post(`/quadros/${qid}/config/campos/${campoId}/opcoes`, { opcao }),
  imagem:       (url)           => api.get(url, { responseType: 'blob', timeout: 30000 }),
  enviarFoto:   (id, dados)     => api.post(`/quadros/${qid}/cards/${id}/fotos`, dados, { timeout: 60000 }),
  excluirFoto:  (fotoId)        => api.delete(`/quadros/${qid}/fotos/${fotoId}`),
  movimentos:   (params)        => api.get(`/quadros/${qid}/movimentos`, { params, timeout: 30000 }),
});

export const relatoriosService = {
  lista:       ()            => api.get('/relatorios'),
  ver:         (id)          => api.get(`/relatorios/${id}`),
  criar:       (dados)       => api.post('/relatorios', dados),
  salvar:      (id, dados)   => api.patch(`/relatorios/${id}`, dados),
  excluir:     (id)          => api.delete(`/relatorios/${id}`),
  pipes:       ()            => api.get('/relatorios/pipes'),
  fontes:      ()            => api.get('/relatorios/fontes'),
  executar:    (config, pagina = 1, todos = false) => api.post('/relatorios/executar', { config, pagina, todos }, { timeout: 120000 }),
  importacao:  ()            => api.get('/relatorios/importacao'),
  lerPipes:    ()            => api.post('/relatorios/importacao/pipes', {}, { timeout: 60000 }),
  importarLote: (pipe_id, recomecar = false) => api.post('/relatorios/importacao/lote', { pipe_id, recomecar }, { timeout: 120000 }),
};

export const integracoesService = {
  opcoes:  ()          => api.get('/integracoes/opcoes'),
  chaves:  ()          => api.get('/integracoes/chaves'),
  criar:   (dados)     => api.post('/integracoes/chaves', dados),
  editar:  (id, dados) => api.patch(`/integracoes/chaves/${id}`, dados),
  excluir: (id)        => api.delete(`/integracoes/chaves/${id}`),
  acessos: (id)        => api.get(`/integracoes/chaves/${id}/acessos`),
};
