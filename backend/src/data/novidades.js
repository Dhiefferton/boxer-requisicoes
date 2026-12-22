// ============================================================
// data/novidades.js — Novidades do sistema (sino do topo)
// ============================================================
// REGRA (Dhiefferton, 11/12/2026): toda alteração entra aqui com o que mudou e como usar.
// Tela nova: tipo 'tela_nova' → faixa "Novo" no menu + cartão no Início por 7 dias (contados a
// partir de quando a novidade chegou ao banco, ou seja, do deploy) e mensagem de boas-vindas
// na primeira vez que a pessoa abre a tela.
// Campos: chave (única, nunca mudar), tipo ('novidade' | 'tela_nova'), titulo, texto (o que mudou), como_usar,
// link, itens (boas-vindas) e tela: quem NÃO tem acesso à tela não recebe a novidade (11/12/2026). Use a chave
// de utils/telas.js (orcamentos, logistica_cif, quadro_3…) ou a tela do módulo (wms_pedidos, frotas_cubagem…:
// no WMS vale a permissão do próprio WMS). tela: null = mudança geral, vai para todos (usar só nesse caso).
// ============================================================
export const NOVIDADES = [
  {
    chave: '2026-12-22-campos-nome-pelo-login',
    tipo: 'novidade',
    tela: null,
    titulo: 'Campos de nome preenchidos pelo login',
    texto: 'Os campos em que cada um colocava o próprio nome agora são preenchidos pelo sistema com quem está logado, e ficam travados (🔒): Técnico, Entregue por, Responsável Validação, Quem fez o pacote?, Conferente, Lista de colaboradores, Responsável pelo caso, Quem solicitou? e Responsável. Vale em Orçamentos, Lojinha, Logística CIF, SAC, Agenda, CRM e Devoluções. O nome é gravado quando a pessoa tira o card da coluna do campo (no formulário inicial, quando cria o card). Campo que já tinha nome continua com ele.',
    como_usar: 'Não precisa fazer nada: mova o card normalmente e o seu nome entra no campo. Admin: em Configurar › campo, a caixa "Preencher com quem está logado" liga ou desliga isso em cada campo.',
    link: null,
  },
  {
    chave: '2026-12-18-devolucoes-notas-wms',
    tipo: 'novidade',
    tela: 'quadro_5',
    titulo: 'Devoluções: as notas da Devolução (NF) entram sozinhas',
    texto: 'A tela Devoluções puxa sozinha as máquinas das notas de devolução já recebidas no Armazém com a tag "Estoque devolução": cada máquina (serial) vira um card na coluna Entrada, com a NF, o cliente, o serial em destaque, o código e a descrição da máquina, as peças da nota e a data de entrada. O card não muda de coluna sozinho.',
    como_usar: 'No recebimento da Devolução (NF), escolha a tag da nota: "Direto para Estoque" ou "Estoque devolução". Só as de Estoque devolução vêm para a tela Devoluções, um card por máquina.',
    link: '/quadro/5',
  },
  {
    chave: '2026-12-18-orcamento-sem-custo-baixa',
    tipo: 'novidade',
    tela: 'orcamentos',
    titulo: 'Orçamento sem custo vira baixa de estoque no Zen',
    texto: 'Quando o campo "Orçamento sem custo?" está como Sim, o card ganha a etiqueta verde "Orçamento sem custo" e o botão "Sem custo: trocar para baixa de estoque". O botão troca o pedido de venda no Zen para Baixa de Estoque (CFOP 5.927), coloca a observação do card na observação do pedido e finaliza de novo: ordem de separação nova, as mesmas peças alocadas e a nota nova já como baixa.',
    como_usar: 'Pedidos de Orçamento › abra o card › marque "Orçamento sem custo?" = Sim, preencha a Observação e salve › clique em "Sem custo: trocar para baixa de estoque" (lado direito). Todos podem usar. A nota precisa estar ainda em preparação no Zen.',
    link: '/pedidos-orcamento',
  },
  {
    chave: '2026-12-17-sankhya-testar-conexao',
    tipo: 'novidade',
    tela: 'telas',
    titulo: 'Homologação: botão "Testar conexão Sankhya"',
    texto: 'O sistema já fala com a API do Sankhya (Gateway). Na faixa laranja da homologação tem o botão "Testar conexão Sankhya": ele pega o token e só LÊ as empresas e os locais de estoque do Sankhya, sem gravar nada, e mostra o resultado de cada etapa.',
    como_usar: 'Entre na homologação (Sankhya) › "Testar conexão Sankhya". Verde = conectado; vermelho mostra o motivo (chave, token ou permissão). As chaves ficam na Vercel: SANKHYA_BASE_URL, SANKHYA_CLIENT_ID, SANKHYA_CLIENT_SECRET e SANKHYA_X_TOKEN.',
    link: null,
  },
  {
    chave: '2026-12-15-orcamentos-filtro-aprovacao',
    tipo: 'novidade',
    tela: 'orcamentos',
    titulo: 'Filtro de aprovação nos Pedidos de Orçamento',
    texto: 'Ao lado da busca agora tem um filtro para ver só os orçamentos Aprovados, Aprovados parcialmente, Recusados ou ainda Sem aprovação.',
    como_usar: 'Pedidos de Orçamento › escolha a opção na caixa "Todas as aprovações". Dá para usar junto com a busca. Volte para "Todas as aprovações" para ver tudo.',
    link: '/pedidos-orcamento',
  },
  {
    chave: '2026-12-15-laudos-automaticos',
    tipo: 'novidade',
    tela: 'logistica_cif',
    titulo: 'Laudos novos entram sozinhos na Garantia',
    texto: 'Todo laudo salvo na pasta LAUDO TÉCNICO OFICIAL (nome começando com o número, em .odg ou .pdf) passa a entrar sozinho na database "Causa identificada", uma vez por dia útil: cria a causa nova ou atualiza o texto da que já existe. Já entrou o 302 - Sensor de Efeito Hall em curto (E18).',
    como_usar: 'Salve o laudo na pasta como sempre, com o número na frente do nome (ex.: "303 - ...odg"). No dia seguinte a causa aparece para escolher no card, e o PDF do laudo já sai com o texto.',
    link: null,
  },
  {
    chave: '2026-12-14-homologacao-sankhya',
    tipo: 'novidade',
    tela: 'telas',
    titulo: 'Homologação do Sankhya (banco de teste)',
    texto: 'O sistema (Operações e Armazém/WMS) ganhou um ambiente de homologação: uma cópia dos dados reais, sem fotos e vídeos, no mesmo banco, para testar a integração com o Sankhya sem mexer na produção. Na homologação o Zen fica bloqueado. Vem desligado.',
    como_usar: 'Quando o módulo for ligado (HOMOLOGACAO_LIGADA=1 na Vercel), aparece para o administrador o botão "Entrar na homologação (Sankhya)" no topo das telas. Dentro dela, a faixa laranja avisa que é o banco de teste; "Voltar para a produção" sai.',
    link: null,
  },
  {
    chave: '2026-12-11-agenda-boxer',
    tipo: 'tela_nova',
    tela: 'agenda',
    titulo: 'Agenda Boxer',
    texto: 'Esta tela foi criada para você criar e compartilhar tarefas com os colaboradores, além de marcar compromissos e reuniões.',
    como_usar: 'Menu › Agenda Boxer. Em Tarefas, clique em "Nova tarefa", escolha o responsável e, se quiser, compartilhe com mais pessoas. Em Agenda, clique em "Compromisso" para marcar uma reunião e convidar participantes.',
    link: '/agenda',
    itens: [
      'Cada pessoa vê somente o que cria e o que é compartilhado com ela.',
      'Você pode redirecionar uma tarefa para qualquer pessoa com login no sistema.',
      'O uso é opcional.',
    ],
  },
  {
    chave: '2026-12-11-novidades-sino',
    tipo: 'novidade',
    tela: null,
    titulo: 'Novidades e avisos no sino',
    texto: 'O sino no topo (e no menu do celular) mostra o que mudou no sistema e os avisos da Agenda Boxer: tarefa recebida, redirecionada, comentada e convites para reunião.',
    como_usar: 'Clique no sino para ver. O número vermelho mostra quantas você ainda não leu; clique na novidade para abrir a tela.',
    link: null,
  },
  {
    chave: '2026-12-11-novidades-por-tela',
    tipo: 'novidade',
    tela: null,
    titulo: 'Novidades só das telas que você usa',
    texto: 'O sino mostra a novidade de uma tela só para quem tem acesso a ela. No Armazém (WMS) vale a permissão de cada tela do próprio WMS.',
    como_usar: 'Nada muda para você: as novidades que aparecem no sino já são das telas liberadas no seu cadastro.',
    link: null,
  },
];
