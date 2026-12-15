#!/usr/bin/env python3
"""Sincroniza a pasta LAUDO TÉCNICO OFICIAL com a database "Causa identificada" (id 20) do Boxer Operações.

Passo 1  python3 sincronizar_laudos.py novos LISTAGEM.json
         LISTAGEM.json = resultado do device_list_dir da pasta (não recursivo). Imprime o SQL (só leitura)
         que devolve os arquivos novos ou alterados desde a última sincronização.
Passo 2  python3 sincronizar_laudos.py gravar LISTAGEM.json ARQUIVO [ARQUIVO...]
         Lê os textos (extrair_laudo.py) e imprime o SQL que, num comando só:
           - atualiza a causa com o mesmo número (o arquivo oficial é a fonte do texto);
           - cria a causa quando o número ainda não existe (descrição = nome do arquivo);
           - guarda nome + data do arquivo em cif_laudo_config 'pasta_laudos' (para não reler).
Regra do arquivo oficial: na raiz da pasta, nome começando com número, .odg ou .pdf (ex.: "302 - Sensor ... .odg").
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from extrair_laudo import extrair

def oficiais(listagem):
    d = json.load(open(listagem, encoding='utf8'))
    if isinstance(d, list) and d and 'text' in d[0]: d = json.loads(d[0]['text'])  # saída bruta da ferramenta
    return {e['name']: int(e.get('mtimeMs') or 0) for e in d['entries']
            if e.get('type') == 'file' and '/' not in e['name'] and '\\' not in e['name']
            and re.match(r'^\s*\d', e['name']) and e['name'].lower().endswith(('.odg', '.pdf'))}

def literal(obj):
    t = json.dumps(obj, ensure_ascii=False)
    assert '$lj$' not in t
    return f"$lj${t}$lj$::jsonb"

def sql_novos(arqs):
    lista = [{'arquivo': a, 'mtime': m} for a, m in sorted(arqs.items())]
    return f"""SELECT x.arquivo FROM jsonb_to_recordset({literal(lista)}) AS x(arquivo text, mtime bigint)
LEFT JOIN cif_laudo_config c ON c.chave = 'pasta_laudos'
WHERE c.chave IS NOT NULL AND (c.valor->'arquivos'->>x.arquivo) IS DISTINCT FROM x.mtime::text
ORDER BY x.arquivo;"""

def sql_gravar(itens):
    return f"""WITH e AS (
  SELECT * FROM jsonb_to_recordset({literal(itens)}) AS x(arquivo text, numero text, nome text, defeito text, causas text, mtime bigint)
), m AS (
  SELECT e.*, c.ids FROM e LEFT JOIN LATERAL (
    SELECT array_agg(g.id ORDER BY g.id) AS ids FROM bx_base_registros g
     WHERE g.base_id = 20 AND e.numero <> '' AND rtrim(substring(trim(g.descricao) from '^([0-9][0-9._]*)'), '._') = e.numero) c ON true
), esc AS (
  SELECT m.*, CASE WHEN cardinality(m.ids) = 1 THEN m.ids[1]
                   WHEN cardinality(m.ids) > 1 THEN (SELECT g.id FROM bx_base_registros g WHERE g.id = ANY(m.ids)
                                                      AND lower(trim(g.descricao)) = lower(trim(m.nome)) LIMIT 1) END AS alvo
    FROM m
), upd AS (
  UPDATE bx_base_registros g
     SET dados = COALESCE(g.dados, '{{}}'::jsonb) || jsonb_build_object('cdefeito', esc.defeito, 'ccausas', esc.causas), atualizado_em = now()
    FROM esc WHERE g.id = esc.alvo AND esc.defeito <> '' AND esc.causas <> ''
  RETURNING g.id, g.descricao
), ins AS (
  INSERT INTO bx_base_registros (base_id, descricao, valor, ativo, criado_por_nome, dados)
  SELECT 20, esc.nome, 0, true, 'Laudos oficiais (automático)', jsonb_build_object('cdefeito', esc.defeito, 'ccausas', esc.causas)
    FROM esc WHERE esc.alvo IS NULL AND COALESCE(cardinality(esc.ids), 0) = 0 AND esc.numero <> '' AND esc.defeito <> '' AND esc.causas <> ''
  RETURNING id, descricao
), man AS (
  INSERT INTO cif_laudo_config (chave, valor)
  VALUES ('pasta_laudos', jsonb_build_object('arquivos', (SELECT jsonb_object_agg(arquivo, mtime::text) FROM e)))
  ON CONFLICT (chave) DO UPDATE
     SET valor = jsonb_set(COALESCE(cif_laudo_config.valor, '{{}}'::jsonb), '{{arquivos}}',
                           COALESCE(cif_laudo_config.valor->'arquivos', '{{}}'::jsonb) || EXCLUDED.valor->'arquivos'),
         atualizado_em = now()
  RETURNING 1
)
SELECT 'atualizado' AS acao, id, descricao FROM upd
UNION ALL SELECT 'criado', id, descricao FROM ins
UNION ALL SELECT 'vários registros com o número ' || numero || ' (não mexi)', NULL, nome FROM esc WHERE alvo IS NULL AND cardinality(ids) > 1
UNION ALL SELECT 'não consegui ler o texto', NULL, arquivo FROM esc WHERE defeito = '' OR causas = ''
UNION ALL SELECT 'marcados como lidos', (SELECT count(*) FROM e)::int, NULL FROM man;"""

if __name__ == '__main__':
    modo, listagem, *arquivos = sys.argv[1:]
    arqs = oficiais(listagem)
    if modo == 'novos':
        print(sql_novos(arqs))
    elif modo == 'gravar':
        itens = []
        for caminho in arquivos:
            nome = os.path.basename(caminho)
            r = extrair(caminho)
            itens.append({**r, 'arquivo': nome, 'mtime': arqs.get(nome, 0)})
        print(sql_gravar(itens))
