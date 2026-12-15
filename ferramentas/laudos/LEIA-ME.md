# Laudos oficiais → database "Causa identificada" (automático)

A pasta **Suporte › Assistência Técnica › LAUDO TÉCNICO OFICIAL** é a fonte dos textos do laudo técnico da Garantia.
Uma tarefa agendada do Claude (dias úteis, no computador do Dhiefferton) confere a pasta e, para cada laudo novo
ou alterado (arquivo na raiz, nome começando com número, `.odg` ou `.pdf`, ex.: `302 - Sensor de Efeito Hall em curto (E18).odg`):

- lê "Defeito constatado" e "Causas do defeito" (`extrair_laudo.py`);
- atualiza a causa com o mesmo número na database 20 (colunas `cdefeito` / `ccausas`) ou cria a causa
  (descrição = nome do arquivo) quando o número ainda não existe;
- guarda nome + data do arquivo em `cif_laudo_config` (`pasta_laudos`) para não reler.

Se houver mais de uma causa com o mesmo número e nenhuma com o nome igual ao do arquivo, nada é alterado (aparece no relatório).

Manual: `python3 sincronizar_laudos.py novos LISTAGEM.json` (SQL só leitura com os arquivos novos) e
`python3 sincronizar_laudos.py gravar LISTAGEM.json ARQUIVOS...` (SQL que grava). Precisa de `pdftotext` (poppler) para PDF.
