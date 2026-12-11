// Textos dos laudos técnicos oficiais (pasta LAUDO TÉCNICO OFICIAL), por id do registro da database "Causa identificada".
// Importados uma vez para as colunas da database; depois disso valem os textos editados na tela Databases.
export default {
 "1838": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o mesmo não acionava o relé de entrada.",
  "causas_defeito": "O relé por se tratar de um componente eletromecânico ocorreu o travamento aberto do mesmo, ocasionando assim o mau funcionamento do equipamento.",
  "laudo_origem": "1 - Relé travado"
 },
 "1839": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o mesmo não ligava.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha em um dos componentes do circuito fonte do equipamento, no qual é composto por: CI´s, Mosfet 3878, resistores e diodos.",
  "laudo_origem": "2 - Circuito fonte"
 },
 "1840": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado os capacitores estourados e relés danificados.",
  "causas_defeito": "O relé é um componente eletromecânico, nele houve um travamento interno mantendo seu contato sempre fechado, fazendo com que a máquina funcionasse em 127Volts mesmo quando energizada em 220Volts, com isso os capacitores recebem uma sobre carga ocasionando o estouro dos mesmos.",
  "laudo_origem": "3 - Capacitores estourados (relé travado)"
 },
 "1842": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não acionava o relé de entrada.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha no Transistor J3Y, que é responsável em mandar o sinal de acionamento do relé.",
  "laudo_origem": "5 - Falha no J3Y"
 },
 "1844": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato ou desconexões de cabos e conectores, no qual fazem parte da placa com circuitos de comando ou de potência da máquina.",
  "laudo_origem": "7 - Máquina não solda (mau contato de cabos e conectores)"
 },
 "1845": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado os IGBT´S em curto e circuito drive danificado.",
  "causas_defeito": "O circuito drive é uma das partes responsável pelo disparo para o sistema de potência (IGBT), onde apresentou uma falha em um de seus componentes e consequentemente veio a danificar o sistema de potência. Foi notado um alto acúmulo de limalha no interior do equipamento fazendo com que o sistema de disparo entrasse em curto.",
  "laudo_origem": "8 - Circuito drive e igbt danificados (acumulo de sujeira)"
 },
 "1846": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não liga.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da chave ON/OFF que é a peça responsável em ligar a máquina após ser alimentada na energia elétrica.",
  "laudo_origem": "9 - Máquina não liga (chave ON_OFF danificado)"
 },
 "1847": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado os IGBT´s em curto e circuito drive danificado.",
  "causas_defeito": "O circuito drive é uma das partes responsável pelo disparo para a parte de potência (IGBT), onde apresentou uma falha em um de seus componentes e consequentemente veio a danificar o sistema de potência. O sistema de potência (IGBT) em seu funcionamento trabalha com chaveamento, o seu sistema pode se tornar afetado por oscilações na rede elétrica.",
  "laudo_origem": "10 - Circuito drive e igbt danificados (oscilações na rede elétrica )"
 },
 "1848": {
  "defeito_constatado": "Nenhum problema identificado.",
  "causas_defeito": "Foi realizado uma limpeza geral, medições, teste em solda, teste em banco de carga e em nenhum dos processos foi identificado um problema com o equipamento.",
  "laudo_origem": "11 - Máquina sem defeito"
 },
 "1853": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a ponte retificadora se encontrava em curto.",
  "causas_defeito": "Esse defeito ocorreu devido a oscilações na rede elétrica.",
  "laudo_origem": "16 - Ponte retificadora em curto (oscilações na rede eletrica)"
 },
 "1859": {
  "defeito_constatado": "Ao analisar a máquina, foi constatado que a mesma não ligava.",
  "causas_defeito": "Esse defeito ocorreu devido o display digital entrou em curto, ocasionando o mau funcionamento da maquina",
  "laudo_origem": "22 - Display em curto maquina não liga"
 },
 "1860": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não fornecia tensão de saída.",
  "causas_defeito": "Esse defeito ocorreu devido a queima dos diodos de saída.",
  "laudo_origem": "23 - Sem tensão de saida (diodos queimados)"
 },
 "1861": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não ligava.",
  "causas_defeito": "Esse defeito ocorreu devido a solda fria no capacitor eletrolitico C28 (74uF 25Vdc).",
  "laudo_origem": "24 - Máquina não liga (CI TOP 244)"
 },
 "1864": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não ligava.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha no termistor XK do relé de entrada.",
  "laudo_origem": "27 - Falha no termistor  relé não aciona (máquina não liga)"
 },
 "1867": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não gerava uma corrente de saida suficiente para realizar o processo em solda.",
  "causas_defeito": "Esse defeito ocorreu devido a desregulagem do trimpot de corrente.",
  "laudo_origem": "30 - Corrente em solda baixa (regulagem de trimpot)"
 },
 "1873": {
  "defeito_constatado": "AO ANALISAR A MÁQUINA, FORAM CONSTATADOS CAPACITORES ESTOURADOS.",
  "causas_defeito": "ESSE DEFEITO OCORREU DEVIDO AO UM EXCESSO DE TENSÃO, OCASIONANDO O MAU FUNCIONAMENTO DA MÁQUINA.",
  "laudo_origem": "36 - Capacitor Estourados ocasionado por excesso de tensão."
 },
 "1877": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha dos componentes SMD que fazem parte da placa de controle principal, no qual fornece a liberação de tensão de pulso para a parte de potência.",
  "laudo_origem": "40 - Maquina não solda (placa de controle danificado)"
 },
 "1878": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado engate danificado.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato do cobre com a placa principal, ocasionando o mau funcionamento do equipamento.",
  "laudo_origem": "41 - Engate danificado (mau aperto de parafuso)"
 },
 "1879": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a mangueira de passagem de gás estava solto.",
  "causas_defeito": "Esse defeito ocorreu devido a falta de aperto porca/abraçadeira da mangueira de gás com a válvula solenoide.",
  "laudo_origem": "42 - Mangueira de passagem do gás solto"
 },
 "1883": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava.",
  "causas_defeito": "Esse defeito ocorreu devido aos capacitores principais em curto.",
  "laudo_origem": "47 - Máquina não solda - Capacitores em curto"
 },
 "1887": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que os capacitores da placa principal estavam danificados.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da ponte retificadora de entrada, injetando uma tensão alternada nos capacitores principais ocasionando o estouro.",
  "laudo_origem": "51 - Capacitores estourados (ponte retificadora)"
 },
 "1888": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o display estava desregulado.",
  "causas_defeito": "Esse defeito ocorreu devido a uma solda fria em um dos componentes. A solda fria pode acontecer em qualquer ponto/componente soldado a ela, como placa de controle, trafo, ci´s, resistores, etc... Nesse processo é realizado a resoldagem do componente que apresentou a solda fria.",
  "laudo_origem": "52 - Display desregulado (solda fria)"
 },
 "1896": {
  "defeito_constatado": "AO ANALISAR A MAQUINA FOI CONSTATADO FALHA NOS SEGMENTOS DO DISPLAY.",
  "causas_defeito": "ESSE DEFEITO OCORREU DEVIDO A UMA SOLDA FRIA EM UM DOS COMPONENTES. A SOLDA FRIA PODE ACONTECER EM QUALQUER PONTO/COMPONENTE SOLDADO A ELA,COMOPLACA DE CONTROLE, TRAFO, CI´S, RESISTORES, ETC... NESSE PROCESSO É REALIZADO A RESOLDAGEM DO COMPONENTE QUE APRESENTOU A SOLDA FRIA.",
  "laudo_origem": "60 - Problema no Display (falha de segmento)- Solda fria"
 },
 "1897": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que os relés de entrada não acionavam.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha no opto acoplador PC817, componente no qual recebe a informação de chegada de energia para a máquina. A falha do PC817 impede que o equipamento ligue normalmente.",
  "laudo_origem": "61 - Relé não aciona (falha do optoacoplador)"
 },
 "1898": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o ventilador não funcionava.",
  "causas_defeito": "Esse defeito ocorreu devido ao ventilador estar em curto.",
  "laudo_origem": "62 - Ventilador em curto"
 },
 "1907": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o plug do cabo de alimentação se encontrava danificado.",
  "causas_defeito": "Para a utilização do equipamento sempre verifique as condições de uso da tomada a ser ligada, pois estando em má condição de uso pode ocorrer que danifique o plug macho da máquina. Ligar o equipamento em uma tomada de 20 ampéres, não utilizar adaptadores.",
  "laudo_origem": "71 - Plug da tomada danificado"
 },
 "1915": {
  "defeito_constatado": "Ao analisar a máscara, foi constatado que não escurece no momento da solda.",
  "causas_defeito": "Causa não identificada. Foi ralizado a troca da retina por uma nova.",
  "laudo_origem": "79 - Máscara não escurece"
 },
 "1920": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não variava o display com o pedal.",
  "causas_defeito": "Esse defeito ocorreu devido á perda de referência do potenciômetro deslizante localizado no interior do pedal ocasionando a falta de variação correta do display da máquina.",
  "laudo_origem": "83 - Display não varia ( potenciometro deslizante danificado)"
 },
 "1921": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que ao acionar o gatilho da tocha o motor tracionador e a valvula solenoide não atuavam.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato do gatilho da tocha.",
  "laudo_origem": "84 - Gatilho da tocha com mau contato"
 },
 "1924": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que soldava somente no máximo, sem regulagem de corrente em solda",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha em um dos componentes SMD que fazem parte da placa de controle principal, no qual fornece a liberação de tensão de pulso para a parte de potência.",
  "laudo_origem": "87 - Corrente no maximo sem regulagem"
 },
 "1935": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a válvula solenoide estava travada.",
  "causas_defeito": "Esse defeito ocorreu devido ao acumulo de sujeira no interior da válvula solenoide.",
  "laudo_origem": "93 - Valvula solenoide travada (acumulo de sujeira)"
 },
 "1936": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o motor tracionador não funcionava.",
  "causas_defeito": "Esse defeito ocorreu devido a um curto na bobina do motor tracionador. Neste caso, foi realizado a troca do motor tracionador por completo.",
  "laudo_origem": "94 - Motor tracionar não funciona"
 },
 "1939": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não liga.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato ou desconexões de cabos e conectores, no qual estão relacionados a alimentação da máquina.",
  "laudo_origem": "97 - Máquina não liga (mau contato de cabos e conectores)"
 },
 "1941": {
  "defeito_constatado": "Ao analisar a maquina foi constatado que o motor tracionador não funcionava.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato de cabos e conectores.",
  "laudo_origem": "99 - Motor tracionador não funciona (meu contato de cabos e conectores)"
 },
 "1942": {
  "defeito_constatado": "Ao analisar a maquina foi constatado que a válvula solenoide não funcionava corretamente.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da placa de potenciômetro/controle.",
  "laudo_origem": "100 - Valvula não aciona, placa potenciometro"
 },
 "1944": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não efetuava o precosse de corte.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento do indutor de saida.",
  "laudo_origem": "102 - Máquina não corta (indutor danificado)"
 },
 "1948": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não acionava a válvula solenoide.",
  "causas_defeito": "Esse defeito ocorreu devido ao diodo zener (D46) estar danificado, ocasionando o mau funcionamento do equipamento.",
  "laudo_origem": "106 - Válvula solenoide não aciona (Diodo zener)"
 },
 "1951": {
  "defeito_constatado": "Ao analisar a máquina foi constatado que o engate macho não fixava corretamente no engate fêmea.",
  "causas_defeito": "Foi realizada a troca do engate fêmea.",
  "laudo_origem": "108 - Engate macho não fixa."
 },
 "1953": {
  "defeito_constatado": "AO ANALISAR O PEDAL FOI POSSIVEL IDENTIFICAR QUE NÃO VARIAVA A CORRENTE NO DISPLAY EM SOLDA.",
  "causas_defeito": "ESSE DEFEITO OCORREU NO POTENCIOMETRO DESLIZANTE, FOI FEITO A SUBSTITUIÇAO DO MESMO.",
  "laudo_origem": "111 - Pedal alutig não funciona (potenciometro deslizante)"
 },
 "1954": {
  "defeito_constatado": "Com a tocha IPT40 conectado ao equipamento Hardcut52 não efetuava o processo de corte.",
  "causas_defeito": "Esse defeito ocorreu devido ao rompimento do cabo de acionamento da tocha IPT40.",
  "laudo_origem": "112 - Cabo rompido Tocha IPT Hardcut 52"
 },
 "1956": {
  "defeito_constatado": "Ao analisar a máquina foi constatado que o mesmo não variava o display (defeito intermitente).",
  "causas_defeito": "Esse defeito ocorreu devido ao potenciômetro estar danificado(foi substituído).",
  "laudo_origem": "114-Display não varia - Problema de potenciometro"
 },
 "1958": {
  "defeito_constatado": "Ao analisar a máquina foi constatado que a mesma não funcionava em nenhum dos processos em solda.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha do CI – CD40106BE da placa de controle AC/DC.",
  "laudo_origem": "116- Nao solda em nenhum processo, placa AC_DC"
 },
 "1962": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não acionava a alta frequência.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha na placa display do equipamento.",
  "laudo_origem": "120 - Alta frequencia TIGON220 (placa display danificado)"
 },
 "1963": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o painel estava avariado.",
  "causas_defeito": "Foi realizado a troca do painel.",
  "laudo_origem": "121 - Painel quebrado"
 },
 "1966": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não abria o arco piloto.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato ou desconexão de cabos e conectores, no qual fazem parte da placa com circuitos de comando ou de potência da máquina.",
  "laudo_origem": "123 - Máquina não abre arco piloto (mau contato de cabos e conectores)"
 },
 "1969": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o display estava desregulado.",
  "causas_defeito": "Esse defeito ocorreu devido ao um dos CI´s que compõe a placa display estava em curto, ocasionando o mau funcionamento do display.",
  "laudo_origem": "126 - Display desregulado (placa display)"
 },
 "1971": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não ligava.",
  "causas_defeito": "Esse defeito ocorreu devido ao um rompimento do cabo de alimentação, por essa razão foi realizado a troca do cabo de alimentação.",
  "laudo_origem": "128 - Cabo de alimentação rompido"
 },
 "1973": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o display não variava.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento do potênciometro.",
  "laudo_origem": "130 - Potenciometro em curto ou quebrado"
 },
 "1974": {
  "defeito_constatado": "Ao analisar a máquina foi constatado que o mesmo não cortava.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha em um dos componentes SMD que fazem parte da placa de controle principal. No qual fornece a liberao de tenso de pulso para a parte de potncial",
  "laudo_origem": "131 - Máquina não corta - Placa de controle danificado"
 },
 "1975": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a luz de temperatura estava acesa.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha em um dos transformadores presentes na placa de controle superior da máquina.",
  "laudo_origem": "132 - Luz de temperatura acesa (Alutig 200Ac_Dc)"
 },
 "1978": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o cabo de energia de entrada se encontrava com defeito.",
  "causas_defeito": "Foi realizado a regularização do cabo de energia de entrada.",
  "laudo_origem": "135 - Cabo de tomada com defeito"
 },
 "1980": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que esta em seu funcionamento normal, porém um dos fios do conector da tocha estava solto.",
  "causas_defeito": "Esse defeito ocorreu devido a solda se romper na conexão do botão.",
  "laudo_origem": "137 - Fio do conector da tocha solto"
 },
 "1985": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não ligava.",
  "causas_defeito": "Esse defeito ocorreu devido a solda fria no capacitor eletrolitico C28 (74uF 25Vdc).",
  "laudo_origem": "200 - Máquina não liga (C28)"
 },
 "1987": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não estava realizando a abertura do plasma corretamente.",
  "causas_defeito": "Esse defeito ocorreu devido ao corpo da tocha estar danificado internamente.",
  "laudo_origem": "144 - Corpo da tocha quebrado"
 },
 "1988": {
  "defeito_constatado": "Ao analisar a máquina foi constatado que os segmentos do display estavam danificados.",
  "causas_defeito": "Esse defeito ocorreu devido á uma falha no CI que controla os segmentos do display.",
  "laudo_origem": "145- Segmentos do display falhados"
 },
 "1990": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava.",
  "causas_defeito": "Esse defeito ocorreu devido a tocha estar em curto, ou seja, fechando curto entre o botão de acionamento com a parte de potencia da tocha.",
  "laudo_origem": "147 - Máquina não solda (placa de controle danificado pela tocha)"
 },
 "1992": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a válvula solenoide está acionado diretamente.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha nos componentes da placa display.",
  "laudo_origem": "149 - Placa Display Tigon 220 (valvula acionado direto)"
 },
 "1997": {
  "defeito_constatado": "Ao analisar a maquina, foi constatado ruído anormal no equipamento.",
  "causas_defeito": "Esse defeito ocorreu devido ao ventilador com defeito.",
  "laudo_origem": "153- Ventilador com barulho"
 },
 "2001": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava aluminio.",
  "causas_defeito": "Esse defeito ocorreu devido a um curto na placa de potência inferior, responsável por fornecer a corrente AC.",
  "laudo_origem": "157 - Não solda aluminio (placa de potencia inferior danificada)"
 },
 "2003": {
  "defeito_constatado": "Ao analisar a máquina foi constatado que estava com barulho interno.",
  "causas_defeito": "Esse defeito ocorreu devido ao ventilador se encontrar quebrado dentro da máquina.",
  "laudo_origem": "159- Ventilador quebrado"
 },
 "2005": {
  "defeito_constatado": "Ao analisar a tocha foi identificado uma resistência ôhmica irregular na extenção da tocha.",
  "causas_defeito": "Esse defeito ocorreu devido crimpagem irregular interna da tocha.",
  "laudo_origem": "191 - Crimpagem irregular da tocha"
 },
 "2006": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o display estava desregulado.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato de cabos e conectores da placa principal.",
  "laudo_origem": "161 - Display desregulado (mau contato de cabos e conectores)"
 },
 "2017": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o ventilador não funciona.",
  "causas_defeito": "Esse defeito ocorreu devido a obstrução das hélices do ventilador .",
  "laudo_origem": "171 - Ventilador Travado"
 },
 "2018": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não acionava a alta frequência.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento do centelhador.",
  "laudo_origem": "172 - Não funciona a alta frequencia (problema no centelhador)"
 },
 "2029": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o ventilador não funciona.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato de cabos e conectores.",
  "laudo_origem": "180 - Ventilador não liga ( mau contato de cabos e conectores)"
 },
 "2030": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o led não acendia no display.",
  "causas_defeito": "Esse defeito ocorreu devido ao led estar queimado.",
  "laudo_origem": "181 - Led de indicação queimado"
 },
 "2035": {
  "defeito_constatado": "Ao analisar a maquina, foi constatado que o mesmo não efetuava o processo em corte.",
  "causas_defeito": "Esse defeito ocorreu devido, consumíveis incompatíveis/danificados.",
  "laudo_origem": "186 - Máquina não corta - consumíveis incompatíveis"
 },
 "2038": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que ao conectar o pedal o sistema de alta frequência ficava atuado direto.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da chave fim de curso micro localizado no interior do pedal.",
  "laudo_origem": "189 - Problema pedal chave fim de curso"
 },
 "2039": {
  "defeito_constatado": "Ao analisar a tocha foi constatado que a mesma não estava realizando a abertura do plasma corretamente.",
  "causas_defeito": "Esse defeito ocorreu devido ao corpo da tocha estar danificado internamente.",
  "laudo_origem": "188 - Corpo da tocha quebrado (laudo somente da tocha)"
 },
 "2040": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado um derretimento onde é fixado o engate positivo.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato de fixação do cabo do engate macho de inversão de polaridade.",
  "laudo_origem": "190 - Frontal derretido fixação cabo inversão de polaridade com mau contato"
 },
 "2041": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado uma instabilidade no momento da solda MIG/MAG.",
  "causas_defeito": "Esse defeito ocorreu devido bloco de fixação do pescoço e o cabo de corrente não estarem devidamente apertados.",
  "laudo_origem": "192 - Tocha MB15 bloco de fixação solto"
 },
 "2042": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que ao soldar acionava a luz de temperatura.",
  "causas_defeito": "Esse defeito ocorreu devido a uma fuga de tensão do transformador principal para o sinal de saida positiva.",
  "laudo_origem": "193 - Luz de temperatura acesa (fuga de tensão do transformador principal)"
 },
 "2046": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que no momento do corte não atingia sua corrente real para o processo.",
  "causas_defeito": "Esse defeito ocorreu devido a desregulagem da placa de controle principal.",
  "laudo_origem": "194 - Corrente baixa no corte (harcut)"
 },
 "2047": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não solda AC.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da placa de potênciometro.",
  "laudo_origem": "195 - Não solda AC (placa de potenciometro)"
 },
 "2048": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava.",
  "causas_defeito": "Esse defeito ocorreu devido aos cabos dos acessórios soltos internamente.",
  "laudo_origem": "196 - Máquina não solda (problema nos acessorios)"
 },
 "2050": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado um problema intermitente no seu circuito fonte.",
  "causas_defeito": "Causa não identificada. Foi realizado o reparo do circuito.",
  "laudo_origem": "198 - Regularização circuito fonte (DURAMAX 285)"
 },
 "2051": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que com uma pequena variação de tensão a maquina desligava.",
  "causas_defeito": "Foi realizado uma aferição para que o equipamento funcionasse com uma margem maior de variação de tensão.",
  "laudo_origem": "199 - Afericação no equipamento (flama 201)"
 },
 "2052": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não obtinha regulagem no processo de solda MIG/MAG.",
  "causas_defeito": "Esse defeito ocorreu devido a uma falha em um dos componentes SMD que fazem parte da placa de controle principal. Foi ralizado a troca da placa de controle principal.",
  "laudo_origem": "201 - Sem regulagem (placa de controle)"
 },
 "2053": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que os pinos da tocha de corte estavam quebrados dento do euro conector da máquina.",
  "causas_defeito": "feito a troca dos pinos.",
  "laudo_origem": "202 - Pinos da tocha quebrado"
 },
 "2054": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a valvula solenoide estava travado.",
  "causas_defeito": "Esse defeito ocorreu devido ao acumulo de agua e óleo que saturou o elemento filtrante do regulador de pressão passando toda essa impureza para a valvula solenoide ocasionando o travamento.",
  "laudo_origem": "203 - Válvula travada (acumulo de óleo)"
 },
 "2055": {
  "defeito_constatado": "Ao analisar a tocha foi constatado vazamento de gás que se originou através de furos encontrados na mangueira da passagem de gás da tocha.",
  "causas_defeito": "Não identificado.",
  "laudo_origem": "204 - Tocha com vazamento de gás (mangueira furada)"
 },
 "2056": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado falha no desligamento do arco piloto, assim danificando os consumiveis.",
  "causas_defeito": "Esse defeito ocorreu na placa de abertura de arco piloto.",
  "laudo_origem": "205- Placa de acionamento do arco piloto queimada. (hard 82)"
 },
 "2057": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o prensa cabo estava solto.",
  "causas_defeito": "Não identificado. Foi realizado o reaperto e fixação do prensa cabo.",
  "laudo_origem": "205 - Prensa cabo solto"
 },
 "2058": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não realizava o processo de corte.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da placa de controle principal.",
  "laudo_origem": "206 - Não efetua o processo de corte (placa de controle principal)"
 },
 "2059": {
  "defeito_constatado": "Ao analisar a tocha foi identificado que o cabo de acionamento do gatilho estava rompido.",
  "causas_defeito": "Não identificado.",
  "laudo_origem": "207 - Cabo do gatilho da tocha rompido"
 },
 "2061": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado um mau funcionamento na parte de controle.",
  "causas_defeito": "Esse defeito ocorreu devido ao alto indice de poeira encontrada no interior do equipamento. Neste caso foi realizado uma limpeza geral e a revisão de todos os cabos e conectores do equipamento.",
  "laudo_origem": "209 - Sem regulagem parte de controle (acumulo de sujeira)."
 },
 "2065": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o ventilador não funcionava.",
  "causas_defeito": "Não identificado. Foi realizado a troca do ventilador.",
  "laudo_origem": "212 - Ventilador não funciona (realizado a troca do ventilador)"
 },
 "2066": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o pino de acionamento do gatilho do euro conector femea estava danificado.",
  "causas_defeito": "Não identificado. Foi realizado a troca do euro conector femea.",
  "laudo_origem": "213 - Euro conector femea danificado"
 },
 "2068": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que no processo de solda TIG em baixa corrente, o arco de solda era interrompido constantemente.",
  "causas_defeito": "Foi realizado uma aferição no equipamento para sanar esse problema no processo de solda TIG.",
  "laudo_origem": "215 - Aferição (remoção do antistick)"
 },
 "2070": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que os acessórios não se encaixavam no equipamento.",
  "causas_defeito": "Não identificado. Foi realizado a troca dos engates femea.",
  "laudo_origem": "216 - Acessórios não se encaixam no equipamento"
 },
 "2071": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que ao energizar, a maquina não ligava.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da placa de entrada de energia. Foi localizado a falha e corrigido.",
  "laudo_origem": "217 - Máquina não liga sobre tensão (HARDMIG 450)"
 },
 "2074": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não havia tensão em vazio.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento do transformador toroidal de alta frequência.",
  "laudo_origem": "218 - Sem tensão em vazio (transformador principal danificado)"
 },
 "2076": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que ao acionar o gatilho da tocha não atuava a alta frequencia impossibilitando a abertura do arco.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento da placa de potenciometro onde é ligado o sinal do gatilho da tocha.",
  "laudo_origem": "219 - Alta frequencia não atua (placa potenciometro)"
 },
 "2081": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a frontal estava derretida no ponto de fixação do engate femea.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato de fixação do engate femea com o engate macho da inversão de polaridade.",
  "laudo_origem": "214 - Mau contato de conexão engate (frontal derretida)"
 },
 "2085": {
  "defeito_constatado": "Ao analisar a maquina foi constatado que não atuava a alta frequência.",
  "causas_defeito": "Esse defeito ocorreu no flyback, responsável por acionar a alta frequência.",
  "laudo_origem": "225- Alta frequência não atua (FLYBACK)"
 },
 "2109": {
  "defeito_constatado": "placa danificada(componentes quebrados)",
  "causas_defeito": "Esse defeito ocorreu devido a algum tipo de impacto(feito a troca da mesma)",
  "laudo_origem": "220-placa filtragem de saida"
 },
 "2111": {
  "defeito_constatado": "mangueira interna furada/estourada",
  "causas_defeito": "troca da mangueira",
  "laudo_origem": "221-magueira estourada internamente"
 },
 "2113": {
  "defeito_constatado": "fios da tocha em curto.",
  "causas_defeito": "feito o reparo na tocha.",
  "laudo_origem": "227-alta frequência acionado direto (gatilho tocha em curto)"
 },
 "2114": {
  "defeito_constatado": "placa display do cabeçote em curto.",
  "causas_defeito": "feito a substituição da placa display do cabeçote.",
  "laudo_origem": "229- display do cabeçote (danificado)"
 },
 "2116": {
  "defeito_constatado": "Ao analisar a máscara, foi constatado que a peça de suporte da carneira estava quebrado.",
  "causas_defeito": "Foi realizado a troca da peça por uma nova.",
  "laudo_origem": "79_02 - Máscara carneira quebrada"
 },
 "2117": {
  "defeito_constatado": "feitos os testes no regulador de pressão , e nenhum defeito foi apresentado.",
  "causas_defeito": "realizado testes de vazamento e precisão dos relógios de pressão, e não apresentou defeitos.",
  "laudo_origem": "231- regulador de pressão sem defeito"
 },
 "2118": {
  "defeito_constatado": "acumulo de limalha no interior do equipamento, causou o estouro das placas internas",
  "causas_defeito": "feito a substituição da placa.",
  "laudo_origem": "232- acumulo de limalha"
 },
 "2119": {
  "defeito_constatado": "defeito intermitente no tracionador de arame.",
  "causas_defeito": "feito a substituição da placa de controle.",
  "laudo_origem": "233 - tracionador defeito intermitente"
 },
 "2120": {
  "defeito_constatado": "Tracionador de arame travado.",
  "causas_defeito": "feito a substituição do motor tracionador.",
  "laudo_origem": "234 - Motor tracionador travado"
 },
 "2121": {
  "defeito_constatado": "Abertura de arco piloto alterada.",
  "causas_defeito": "feito a regulagem de abertura de arco piloto e de corrente de corte.",
  "laudo_origem": "235 - corrente de arco piloto alta"
 },
 "2122": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o filtro do regulador de pressão estava obstruído com sujeira/óleo",
  "causas_defeito": "Devido a muita sujeira no filtro o mesmo foi substituído, (verificar a linha de ar que alimenta o equipamento)",
  "laudo_origem": "236 - filtro do regulador com sujeira-óleo"
 },
 "2123": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado curto entre o motor tracionador e a carcaça.",
  "causas_defeito": "Feito o isolamento do motor tracionador.",
  "laudo_origem": "237 - curto entre o motor tracionador e a carcaça"
 },
 "2124": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o mesmo estava com pós ar de resfriamento com pouco tempo.",
  "causas_defeito": "Feito ajuste para resfriar corretamente os consumíveis.",
  "laudo_origem": "238 - ajuste pós ar (hardcut)"
 },
 "2126": {
  "defeito_constatado": "Ao analisar a tocha foi constatado vazamento de gás que se originou através de furos encontrados na mangueira da passagem de água da tocha.",
  "causas_defeito": "Não identificado.",
  "laudo_origem": "240 - Tocha com vazamento de água (mangueira furada)"
 },
 "2127": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que a válvula solenoide estava travada.",
  "causas_defeito": "Esse defeito ocorreu devido a válvula solenoide estar com defeito.",
  "laudo_origem": "95 - Valvula solenoide com defeito"
 },
 "2131": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que ao acionar o gatilho da tocha o motor tracionador e a valvula solenoide não atuavam.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato do gatilho da tocha.",
  "laudo_origem": "84 - Gatilho da tocha com mau contato"
 },
 "2138": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o ventilador não funciona.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato de cabos e conectores.",
  "laudo_origem": "180 - Ventilador não liga ( mau contato de cabos e conectores)"
 },
 "2139": {
  "defeito_constatado": "Tracionador de arame travado, roldana engripada no eixo",
  "causas_defeito": "troca das roldanas",
  "laudo_origem": "241 - Motor tracionador travado (roldana)"
 },
 "2140": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado engate danificado.",
  "causas_defeito": "Esse defeito ocorreu devido ao engate olhal estar folgado, ocasionando aquecimento no cabo",
  "laudo_origem": "242 - Engate olhal danificado (mau aperto de parafuso)"
 },
 "2141": {
  "defeito_constatado": "Tracionador de arame travado.",
  "causas_defeito": "motor travado por sujeira no interior do motor.",
  "laudo_origem": "243 - Motor tracionador travado"
 },
 "2143": {
  "defeito_constatado": "Tracionador de arame travado.",
  "causas_defeito": "motor travado por sujeira no interior do motor.",
  "laudo_origem": "243 - Motor tracionador travado"
 },
 "2144": {
  "defeito_constatado": "acumulo de limalha no interior do equipamento, causou o estouro das placas internas",
  "causas_defeito": "feito a substituição da placa.",
  "laudo_origem": "232- acumulo de limalha"
 },
 "2151": {
  "defeito_constatado": "Tracionador de arame travado.",
  "causas_defeito": "motor travado por sujeira no interior do motor.",
  "laudo_origem": "244 - Placa display Tigon 225p com defeito (escurecido)"
 },
 "2153": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não atingia potencia total no display",
  "causas_defeito": "Esse defeito ocorreu devido má conexão da placa de controle.",
  "laudo_origem": "245 - display não atinge potencia total"
 },
 "2163": {
  "defeito_constatado": "A Máquina não ligava.",
  "causas_defeito": "Ao analisarmos a parte interna da máquina foi constatado curto circuito nos cabos de alimentação.",
  "laudo_origem": "248 - Cabo de alimentação com curto circuito interno"
 },
 "2164": {
  "defeito_constatado": "Máquina com vazamento de liquido interno e barulho irregular do ventilador.",
  "causas_defeito": "Ao analisarmos a parte interna da máquina foi constatado que os conectores que fazem a ligação da mangueira com o reservatório estavam danificados, ocasionando o vazamento, O ventilador da máquina se encontrava solto.",
  "laudo_origem": "249 - RT100 Reservatório quebrado"
 },
 "2179": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau contato ou desconexões de cabos e conectores, no qual fazem parte da placa com circuitos de comando ou de potência da máquina.",
  "laudo_origem": "7 - Máquina não solda (mau contato de cabos e conectores)"
 },
 "2185": {
  "defeito_constatado": "Ao analisar a máscara, foi constatado que não escurece no momento da solda.",
  "causas_defeito": "Isso ocorreu devido a bateria estar fraca. Foi ralizado a troca da bateria por uma nova.",
  "laudo_origem": "79_1 - Máscara não escurece (bateria fraca)"
 },
 "2206": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado os IGBTs em curto.",
  "causas_defeito": "O sistema de potência (IGBT), em seu funcionamento, trabalha com chaveamento e pode ser afetado por oscilações na rede elétrica, surtos de tensão ou falhas internas dos circuitos de acionamento e alimentação.",
  "laudo_origem": "10.1- Circuito drive e igbt e circuito fonte danificados (oscilações na rede elétrica )"
 },
 "2208": {
  "defeito_constatado": "Ao analisar a máscara, foi constatado que a peça de suporte da carneira estava quebrado.",
  "causas_defeito": "Foi realizado a troca da peça por uma nova.",
  "laudo_origem": "79_02 - Máscara carneira quebrada"
 },
 "2028": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não soldava, devido a falta de tensão de saída.",
  "causas_defeito": "O cobre que liga a placa ao engate positivo de saída estava em contato com o transformador. Ocasionando o mau funcionamento da máquina.",
  "laudo_origem": "179 - Máquina não solda (cobre em contato com o transformador)"
 },
 "2063": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o motor tracionador de arame estava funcionando no sentido contrário.",
  "causas_defeito": "Foi realizado a regularização da ligação do motor tracionador na placa de controle principal.",
  "laudo_origem": "210 - Motor tracionador sentido contrário"
 },
 "2087": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que os capacitores principais estavam estourados.",
  "causas_defeito": "O equipamento modelo TOUCH 145 127Volts é constituido com dois capacitores eletrolíticos ligados em série com uma capacitância de 2200uF (micro-Farads) e com uma tensão de 200Vdc. Ao energizar o equipamento com uma tensão alternada de entrada de 127Volts essa tensão passa por uma ponte retificadora que retifica essa tensão alternada para uma tensão continua de 370Vdc. Com os capacitores ligados em série cada capacitor vai receber uma tensão de 185Vdc que esta dentro da capacidade de cada capacitor. Se o equipamento for energizado com uma tensão incompátivel, ou seja, em 220Volts ou até mesmo oscilações da rede ultrapassar os 10% em relação a 127Volts irá acarretar uma sobrecarga nos capacitores ocasionando o estouro.",
  "laudo_origem": "211 - Capacitores estourados TOUCH 145 127V"
 },
 "2115": {
  "defeito_constatado": "Porca do eixo carretel quebrada .",
  "causas_defeito": "Trava da porca do eixo carretel quebradas.",
  "laudo_origem": "300- Porca eixo carretel quebrada"
 },
 "1994": {
  "defeito_constatado": "Ao analisar a máscara, n enhum problema identificado.",
  "causas_defeito": "Foi realizado uma limpeza geral, teste em solda.",
  "laudo_origem": "79.03 - Máscara sem defeito"
 },
 "2072": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o motor tracionador acionava direto.",
  "causas_defeito": "Esse defeito ocorreu devido a placa de controle Neste caso, foi realizado a troca da placa.",
  "laudo_origem": "999 - Motor tracionar aciona direto"
 },
 "1851": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que não estava funcionando corretamente em 127V.",
  "causas_defeito": "Esse defeito ocorreu devido ao mau funcionamento do rele e resistores presentes na placa de reconhecimento de tensão.",
  "laudo_origem": "56454-Não aciona 127v"
 },
 "2031": {
  "defeito_constatado": "Ao analisar o equipamento foi constatado que o mesmo travava na solda.",
  "causas_defeito": "Esse defeito ocorreu devido a falta de atualização do SOFTWARE. Foi Feita a atualização do SOFTWARE. .",
  "laudo_origem": "301- Atualização do software"
 }
};
