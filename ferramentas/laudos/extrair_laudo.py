#!/usr/bin/env python3
"""Extrai os textos de um laudo técnico oficial (.odg ou .pdf).
Uso: python3 extrair_laudo.py ARQUIVO [ARQUIVO...]  -> JSON [{arquivo, numero, nome, defeito, causas}]"""
import json, re, subprocess, sys, unicodedata, zipfile, html

def texto_odg(caminho):
    with zipfile.ZipFile(caminho) as z:
        s = z.read('content.xml').decode('utf8')
    s = re.sub(r'<text:line-break/>', ' ', s)
    s = re.sub(r'<text:s(?: text:c="(\d+)")?/>', lambda m: ' ' * int(m.group(1) or 1), s)
    s = re.sub(r'<text:tab/>', ' ', s)
    s = re.sub(r'</text:p>|</draw:frame>', '\n', s)
    return html.unescape(re.sub(r'<[^>]+>', '', s))

def texto_pdf(caminho):
    return subprocess.run(['pdftotext', '-raw', caminho, '-'], capture_output=True, text=True).stdout

def sem_acento(t):
    return ''.join(c for c in unicodedata.normalize('NFD', t) if unicodedata.category(c) != 'Mn').lower()

# Rótulos fixos do modelo (tudo que não é o texto do técnico)
FIXOS = [r'relatar o problema apresentado pelo equipamento com informacoes sobre o atual estado de funcionamento',
         r'descrever a analise sobre:? circuitos afetados e outras informacoes relevantes\.?',
         r'telefone:?', r'e-?mail:?', r'analise tecnica do problema:?', r'analise tecnica', r'responsavel tecnico',
         r'informacoes sobre o funcionamento do equipamento:?', r'estou ciente das implicacoes.*', r'instrucao de', r'preenchimento',
         r'informacoes', r'sobre o defeito', r'constatado', r'causas do', r'defeito', r'obs:.*', r'_+', r'tekweld.*', r'rodovia.*',
         r'distrito.*', r'nova odessa.*', r'cep:.*', r'nome:.*', r'contatos:?', r'sac:.*', r'fixo:.*', r'rafael cavalheri',
         r'laudo tecnico.*', r'modelo:.*', r'estado fisico.*', r'dados do cliente', r'dados do equipamento', r'nome/razao social.*']

def limpar(linhas):
    out = []
    for l in linhas:
        l = re.sub(r'\s+', ' ', l).strip()
        if not l: continue
        if any(re.fullmatch(f, sem_acento(l)) for f in FIXOS): continue
        out.append(l)
    return re.sub(r'\s+', ' ', ' '.join(out)).strip()

def cm(v):
    m = re.match(r'([\d.]+)(cm|mm|in|pt)?', v or '')
    if not m: return None
    n = float(m.group(1)); u = m.group(2) or 'cm'
    return n * {'cm': 1, 'mm': 0.1, 'in': 2.54, 'pt': 2.54 / 72}[u]

def extrair_odg_posicao(caminho):
    """No .odg cada linha é uma caixa solta: monta os textos pela posição na página."""
    from xml.etree import ElementTree as ET
    SVG = '{urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0}'
    raiz = ET.fromstring(zipfile.ZipFile(caminho).read('content.xml'))
    caixas = []
    for el in raiz.iter():
        y, x = cm(el.get(SVG + 'y')), cm(el.get(SVG + 'x'))
        if y is None or x is None: continue
        t = re.sub(r'\s+', ' ', ' '.join(p.strip() for p in el.itertext())).strip()
        if t: caixas.append((y, x, t))
    caixas.sort()
    def y_de(padrao):
        for y, x, t in caixas:
            if re.search(padrao, sem_acento(t)): return y
        return None
    y_rel, y_desc = y_de(r'relatar o problema apresentado'), y_de(r'descrever a analise sobre')
    y_prob, y_resp = y_de(r'analise tecnica do problema'), y_de(r'responsavel tecnico$|^responsavel tecnico')
    if None in (y_rel, y_desc, y_prob): return None
    x_texto = min(x for y, x, t in caixas if re.search(r'relatar o problema', sem_acento(t))) - 0.3
    def juntar(ini, fim):
        return limpar([t for y, x, t in caixas if ini < y < fim and x >= x_texto])
    return juntar(y_rel + 0.1, y_prob), juntar(y_desc + 0.1, y_resp or 99)

def extrair(caminho):
    base = re.sub(r'\.(odg|pdf)$', '', caminho.rsplit('/', 1)[-1], flags=re.I)
    m = re.match(r'^\s*([\d][\d._]*)\s*-?\s*(.*)$', base)
    ident = {'arquivo': caminho.rsplit('/', 1)[-1], 'numero': m.group(1).strip(' ._') if m else '', 'nome': base.strip()}
    if caminho.lower().endswith('.odg'):
        r = extrair_odg_posicao(caminho)
        if r and r[0] and r[1]: return {**ident, 'defeito': r[0][:1000], 'causas': r[1][:1000]}
    t = texto_odg(caminho) if caminho.lower().endswith('.odg') else texto_pdf(caminho)
    linhas = t.split('\n')
    sa = [sem_acento(l) for l in linhas]
    def idx(padrao, depois=-1):
        for i, l in enumerate(sa):
            if i > depois and re.search(padrao, l): return i
        return -1
    i_def = idx(r'relatar o problema apresentado')
    i_cau = idx(r'descrever a analise sobre')
    defeito = causas = ''
    if i_def >= 0:
        fim = min([j for j in (idx(r'^\s*telefone', i_def), idx(r'^\s*e-?mail', i_def), idx(r'^\s*analise tecnica', i_def), i_cau) if j > i_def] or [len(linhas)])
        # pdf: o texto do técnico às vezes vem na mesma linha do rótulo
        primeira = re.sub(r'(?i).*?funcionamento\s*', '', linhas[i_def], count=1) if 'funcionamento' in sa[i_def] else ''
        defeito = limpar([primeira] + linhas[i_def + 1:fim])
    if i_cau >= 0:
        fim = min([j for j in (idx(r'analise tecnica do problema', i_cau), idx(r'estou ciente', i_cau), idx(r'responsavel tecnico', i_cau)) if j > i_cau] or [len(linhas)])
        primeira = re.sub(r'(?i).*?relevantes\.?\s*', '', linhas[i_cau], count=1) if 'relevantes' in sa[i_cau] else ''
        causas = limpar([primeira] + linhas[i_cau + 1:fim])
    return {**ident, 'defeito': defeito[:1000], 'causas': causas[:1000]}

if __name__ == '__main__':
    print(json.dumps([extrair(a) for a in sys.argv[1:]], ensure_ascii=False, indent=1))
