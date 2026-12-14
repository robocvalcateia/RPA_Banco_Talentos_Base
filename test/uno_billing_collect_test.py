import importlib.util
import unittest
import urllib.error
from datetime import date
from pathlib import Path
from unittest.mock import patch


script = Path(__file__).resolve().parents[1] / 'scripts' / 'uno_billing_collect.py'
spec = importlib.util.spec_from_file_location('uno_billing_collect', script)
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)


class FixtureUno(collector.Uno):
    def __init__(self, mismatch=False):
        super().__init__()
        self.mismatch = mismatch

    def login(self):
        return '<tr onclick="javascript:copiar(0);"><td>1 - Matriz</td></tr><tr onclick="javascript:copiar(1);"><td>4 - Filial</td></tr>'

    def request(self, path, fields=None):
        if path == 'sgd0024.do?method=listaEmpresa':
            return self.login().encode()
        if path == 'vdw0004.do?method=buscar':
            total = '101,00' if self.mismatch and self.company == '4' else '100,00'
            cells = ['', '100/1', '', 'Impressa', '', '', '', '', '', total, '14/12/2026']
            return ('<tr>' + ''.join('<td>' + cell + '</td>' for cell in cells) + '</tr>').encode()
        return {
            'sgd0024.do?method=buscarEmpresa': b'UCommerceManagerSession',
            'menu.jsp': b'vdw0004.do?method=prepListar',
            'vdw0004.do?method=prepListar': b'VDW0004Form',
            'vdw0004.do?method=exportar': b'<a href="/ListaNF_100.csv">CSV</a>',
            '/ListaNF_100.csv': (
                b'Nr. Nota Fiscal;Serie;Cod Pedido;Cod Pedido Vendedor;Cod Cliente;Nome do Cliente.;'
                b'Situacao;Emissao;CFOP;Ajuste;Valor Total\n'
                b'100;1;;;42;Cliente QA;Impressa;14/12/2026;;;100,00\n'
            )
        }[path]


class UnoBillingCollectTest(unittest.TestCase):
    start = date(2026, 11, 1)
    end = date(2026, 12, 14)

    def test_account_actions_block_collection_with_a_specific_diagnostic(self):
        account_pages = {
            'terms_review_required': b'<h1>Condi&ccedil;&otilde;es de <span>Uso</span> do Sistema</h1>',
            'account_setup_required': b'<title>UNO ERP - SGW0012 - Cadastro Inicial de Colaborador</title>',
        }
        for code, login_page in account_pages.items():
            with self.subTest(code=code):
                source = collector.Uno()
                initial = b'<input type="hidden" name="method" value="validarLogin">'
                with patch.dict(collector.os.environ, UNO_USERNAME='fixture', UNO_PASSWORD='fixture'), \
                        patch.object(source, 'request', side_effect=[initial, login_page]) as request:
                    with self.assertRaises(collector.CollectionError) as error:
                        source.collect(self.start, self.end)

                self.assertEqual(request.call_count, 2)
                self.assertEqual(collector.error_report(error.exception, source), {
                    'code': code, 'stage': 'login', 'company': None,
                })

    def test_confirms_invoice_list_and_csv_in_both_companies(self):
        report = FixtureUno().collect(self.start, self.end)
        self.assertEqual([part['company'] for part in report['companies']], ['1', '4'])
        self.assertTrue(all(part['screenVerified'] for part in report['companies']))
        self.assertEqual([row['grossCents'] for row in report['invoices']], [10_000, 10_000])

    def test_unequal_amount_stops_full_report_and_records_only_counts(self):
        source = FixtureUno(mismatch=True)
        with self.assertRaises(collector.CollectionError) as error:
            source.collect(self.start, self.end)
        self.assertEqual(collector.error_report(error.exception, source), {
            'code': 'reconciliation_mismatch', 'stage': 'reconcile', 'company': '4',
            'listCount': 1, 'exportCount': 1, 'absentFromExport': 0,
            'absentFromList': 0, 'differentDateOrAmount': 1,
        })

    def test_http_error_does_not_return_the_request_url_or_body(self):
        source = FixtureUno()
        source.stage = 'export'
        error = urllib.error.HTTPError('https://fixture.test/?private=secret', 403, 'private body', {}, None)
        self.assertEqual(collector.error_report(error, source), {
            'code': 'http_error', 'stage': 'export', 'company': None, 'httpStatus': 403
        })
