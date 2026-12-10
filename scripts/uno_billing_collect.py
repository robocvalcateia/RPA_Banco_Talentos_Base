"""Read-only UNO fiscal export. No browser session or stored cookies required."""
import csv
import hashlib
import io
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
import http.cookiejar
from datetime import date, timedelta, datetime
from decimal import Decimal
from html.parser import HTMLParser

BASE = 'https://prata.unoerp.com.br/Alcateiath/'
VALID_STATUS = {'impressa', 'nao impressa', 'reimpressa'}

def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKD', str(s)) if not unicodedata.combining(c)).lower().strip()

def cents(s):
    s = str(s).strip().replace('R$', '').replace('.', '').replace(',', '.').strip()
    if not re.fullmatch(r'-?\d+(?:\.\d{1,2})?', s):
        raise ValueError('Valor monetario fiscal invalido')
    return int(Decimal(s) * 100)

def decode(raw):
    try:
        return raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        return raw.decode('cp1252')

class Page(HTMLParser):
    def __init__(self, html):
        super().__init__(); self.tags = []; self.rows = []; self.row = None; self.cell = None
        self.feed(html)
    def handle_starttag(self, tag, attrs):
        a = dict(attrs); self.tags.append((tag, a))
        if tag == 'tr': self.row = []
        if tag in ('td', 'th') and self.row is not None: self.cell = []
    def handle_data(self, data):
        if self.cell is not None: self.cell.append(data)
    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self.cell is not None and self.row is not None:
            self.row.append(' '.join(''.join(self.cell).split())); self.cell = None
        if tag == 'tr' and self.row is not None:
            self.rows.append(self.row); self.row = None; self.cell = None
    def hidden(self):
        return {a['name']: a.get('value', '') for t,a in self.tags if t == 'input' and a.get('type') == 'hidden' and a.get('name')}

def parse_csv(raw, company, start, end):
    rows = list(csv.reader(io.StringIO(decode(raw)), delimiter=';', quoting=csv.QUOTE_NONE))
    if not rows or rows[0][:6] != ['Nr. Nota Fiscal','Serie','Cod Pedido','Cod Pedido Vendedor','Cod Cliente','Nome do Cliente.']:
        raise ValueError('Cabecalho do arquivo fiscal mudou')
    if len(rows[0]) < 11 or rows[0][10] != 'Valor Total': raise ValueError('Coluna de valor fiscal ausente')
    result = []; seen = set()
    for r in rows[1:]:
        if not any(x.strip() for x in r): continue
        if len(r) < 11: raise ValueError('Linha fiscal incompleta')
        if norm(r[6]) not in VALID_STATUS: raise ValueError('Nota cancelada ou situacao desconhecida na exportacao')
        issued = datetime.strptime(r[7].strip(), '%d/%m/%Y').date()
        if not start <= issued <= end: raise ValueError('Nota fora do periodo solicitado')
        nf, series, client = r[0].strip(), r[1].strip(), r[4].strip()
        if not nf or not client or not r[5].strip(): raise ValueError('Identificacao fiscal incompleta')
        key = (nf,series)
        if key in seen: raise ValueError('Nota duplicada no arquivo fiscal')
        seen.add(key)
        result.append(dict(company=company, invoice=nf, series=series, clientCode=client,
                           client=r[5].strip(), date=issued.isoformat(), grossCents=cents(r[10])))
    return result

def validate_list(html, invoices):
    screen = {}
    for r in Page(html).rows:
        if len(r) > 10 and re.fullmatch(r'\d+/\w+', r[1]) and norm(r[3]) in VALID_STATUS:
            nf, series = r[1].split('/', 1)
            key = (nf, series)
            if key in screen: raise ValueError('Nota duplicada na lista do Uno')
            screen[key] = (cents(r[9]), datetime.strptime(r[10], '%d/%m/%Y').date().isoformat())
    exported = {(x['invoice'],x['series']):(x['grossCents'],x['date']) for x in invoices}
    if screen != exported: raise ValueError('Lista do Uno e arquivo CSV divergem; envio bloqueado')
    return len(screen)

class Uno:
    def __init__(self):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    def request(self, path, fields=None):
        url = urllib.parse.urljoin(BASE, path)
        if urllib.parse.urlparse(url).hostname != 'prata.unoerp.com.br': raise ValueError('Destino de exportacao inesperado')
        data = None if fields is None else urllib.parse.urlencode(fields, doseq=True).encode()
        req = urllib.request.Request(url, data, headers={'User-Agent':'Alcateia-Fiscal-ReadOnly/1.0'})
        with self.op.open(req, timeout=90) as r:
            raw = r.read()
        html = decode(raw)
        if re.search(r'(login utilizado em outra|acesso negado|sess.o expirad)', html, re.I):
            raise ValueError('Sessao do Uno indisponivel ou utilizada em outra estacao')
        return raw
    def login(self):
        initial = decode(self.request(BASE))
        f = Page(initial).hidden()
        f.update(login=os.environ['UNO_USERNAME'], senha=os.environ['UNO_PASSWORD'])
        html = decode(self.request('sgw0001.do?method=validarLogin', f))
        if 'SGD0024Form' not in html: raise ValueError('Autenticacao automatica no Uno falhou')
        return html
    def collect(self, start, end):
        company_list = self.login(); invoices = []; evidence = []
        for code, label in [('1','Matriz'), ('4','Filial Alphaville')]:
            if evidence: company_list = decode(self.request('sgd0024.do?method=listaEmpresa'))
            matches = []
            for index, inner in re.findall(r'<tr[^>]*onclick="javascript:copiar\((\d+)\);"[^>]*>(.*?)</tr>', company_list, re.I | re.S):
                identity = re.search(r'<td[^>]*>\s*(\d+)\s*-\s*([^<]+)', inner, re.I)
                if identity: matches.append((index, *identity.groups()))
            matching = [x for x in matches if x[1] == code]
            if len(matching) != 1: raise ValueError('Empresa esperada nao encontrada na selecao do Uno')
            f = Page(company_list).hidden(); f['indexEmpresa'] = matching[0][0]
            home = decode(self.request('sgd0024.do?method=buscarEmpresa', f))
            if 'UCommerceManagerSession' not in home: raise ValueError('Selecao da empresa nao confirmada')
            menu = decode(self.request('menu.jsp'))
            if 'vdw0004.do?method=prepListar' not in menu: raise ValueError('Relatorio fiscal indisponivel no menu')
            form = decode(self.request('vdw0004.do?method=prepListar'))
            if 'VDW0004Form' not in form: raise ValueError('Formulario fiscal nao abriu')
            filters = Page(form).hidden()
            filters.update({k:'' for k in ['nrNotaFiscal','codSerie','codCliente','CCusto','nop','cfop','codVendedor','codRevenda','codPedidoPDA','codPedido']})
            filters.update(dataIni=start.strftime('%d/%m/%Y'),dataFim=end.strftime('%d/%m/%Y'),situacao=['80','70','85'])
            listing = decode(self.request('vdw0004.do?method=buscar', filters))
            download_page = Page(decode(self.request('vdw0004.do?method=exportar')))
            links = [a['href'] for t,a in download_page.tags if t == 'a' and re.search(r'/ListaNF_\d+\.csv$', a.get('href',''))]
            if len(links) != 1: raise ValueError('Arquivo CSV fiscal nao foi gerado')
            raw = self.request(links[0])
            rows = parse_csv(raw, code, start, end)
            count = validate_list(listing, rows)
            invoices += rows
            evidence.append(dict(company=code, name=label, count=count, grossCents=sum(x['grossCents'] for x in rows),
                                 sha256=hashlib.sha256(raw).hexdigest(), screenVerified=True))
        if not invoices: raise ValueError('Nenhuma nota nas duas empresas; requer conferencia antes do envio')
        return dict(schemaVersion=1, asOf=end.isoformat(), fromDate=start.isoformat(), source='UNO VDW0004',
                    cancelledExcluded=True, companies=evidence, invoices=invoices)

if __name__ == '__main__':
    try:
        end = date.fromisoformat(os.environ['UNO_REPORT_DATE'])
        previous = end.replace(day=1) - timedelta(days=1)
        print(json.dumps(Uno().collect(previous.replace(day=1), end), ensure_ascii=False))
    except Exception as exc:
        print('UNO_COLETA_FALHOU: ' + (str(exc) if isinstance(exc, ValueError) else type(exc).__name__), file=sys.stderr)
        sys.exit(1)

