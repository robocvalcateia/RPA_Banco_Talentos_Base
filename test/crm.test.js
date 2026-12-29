import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { readCrmWorkbook } from '../crm-import.js';
import { startIntakeQa } from '../test-support/intake-http-fixture.js';

function workbookFixture() {
  const xml = (row, entries) => '<row r="' + row + '">' + entries.map(([column, value]) =>
    '<c r="' + column + row + '" t="inlineStr"><is><t>' + value + '</t></is></c>').join('') + '</row>';
  const companies = xml(8, [['B', 'Empresa'], ['C', 'Sede'], ['D', 'Setor']])
    + xml(9, [['B', 'Empresa de Exemplo'], ['C', 'São Paulo / SP'], ['D', 'Serviços']]);
  const contacts = xml(8, [['B', 'Empresa'], ['C', 'Profissional'], ['D', 'Cargo'], ['E', 'LinkedIn'],
    ['F', 'Mensagem LinkedIn'], ['G', 'Contato fora do LinkedIn'], ['H', 'Tipo de contato']])
    + xml(9, [['B', 'Empresa de Exemplo'], ['C', 'Contato QA'], ['D', 'Gerente de TI'], ['E', 'Abrir LinkedIn'],
      ['F', 'Olá, sou o Cesar da Alcateia.'], ['G', 'Portal de fornecedores'], ['H', 'Empresa · Cadastro de fornecedores']]);
  const relStart = '<Relationships>';
  const root = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="Empresas" r:id="rId1"/><sheet name="Contatos" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relStart + '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/>'
      + '<Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData>' + companies + '</sheetData></worksheet>',
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData>' + contacts + '</sheetData>'
      + '<hyperlinks><hyperlink ref="E9" r:id="rId1"/></hyperlinks></worksheet>',
    'xl/worksheets/_rels/sheet2.xml.rels': relStart
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" '
      + 'Target="https://www.linkedin.com/in/perfil-de-exemplo/" TargetMode="External"/></Relationships>'
  };
  return zipSync(Object.fromEntries(Object.entries(root).map(([key, value]) => [key, strToU8(value)])));
}

test('importação vincula Contatos a Empresas, preservando a mensagem e o hyperlink', () => {
  const preview = readCrmWorkbook(workbookFixture());
  assert.deepEqual(preview.issues, []);
  assert.equal(preview.companies.length, 1);
  assert.equal(preview.companies[0].uf, 'SP');
  const contact = preview.companies[0].contacts[0];
  assert.equal(contact.linkedin, 'https://www.linkedin.com/in/perfil-de-exemplo/');
  assert.equal(contact.message, 'Olá, sou o Cesar da Alcateia.');
  assert.equal(contact.channel, 'Portal de fornecedores');
  assert.equal(contact.email, '');
});

test('CRM em Deals importa uma vez e registra estágio, retorno, kit e boletim com acesso autenticado', async (t) => {
  const qa = await startIntakeQa({ intakeOnly: false });
  t.after(() => qa.stop());
  const token = await qa.login('gerson@alcateiaconsulting.com.br');
  const consultant = await qa.login('consultor@example.test');
  assert.equal((await qa.request('/api/crm', { token: consultant })).status, 403);
  const read = () => qa.request('/api/crm', { token });
  const write = (revision, action, accountId, values) => qa.request('/api/crm/actions', {
    token, method: 'POST', body: { revision, action, accountId, values }
  });
  async function upload(params = '') {
    const response = await fetch(qa.base + '/api/crm/import?owner=Cesar' + params, {
      method: 'POST', body: workbookFixture(),
      headers: { Authorization: 'Bearer ' + token, 'X-File-Name': 'Contatos-Cesar.xlsx' }
    });
    return { status: response.status, body: await response.json() };
  }
  const preview = await upload();
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.createdCompanies, 1);
  assert.equal(preview.body.createdContacts, 1);
  assert.equal((await read()).body.accounts.length, 0);
  const imported = await upload('&apply=1&revision=0');
  assert.equal(imported.status, 200, JSON.stringify(imported.body));
  const { portfolio } = imported.body;
  const [account] = portfolio.accounts;
  assert.equal(account.stage, 'Mapeada');
  assert.equal(account.owner, 'Cesar');
  assert.equal(account.contacts.length, 1);
  assert.equal(account.history.length, 0);
  const repeated = await upload('&apply=1&revision=' + portfolio.revision);
  assert.equal(repeated.body.createdCompanies, 0);
  assert.equal(repeated.body.createdContacts, 0);
  assert.equal(repeated.body.existingContacts, 1);
  assert.equal(repeated.body.portfolio.revision, portfolio.revision);

  const today = globalThis.AlcateiaCrmCore.today();
  const values = { stage: 'Proposta', category: 'Nota', date: today, owner: 'Cesar', amount: 300000,
    probability: 40, nextAction: 'Revisar proposta', due: today };
  assert.equal((await write(portfolio.revision, 'pipeline', account.id, values)).status, 422);
  const pipeline = await write(portfolio.revision, 'pipeline', account.id, { ...values, note: 'Proposta apresentada.' });
  assert.equal(pipeline.status, 200, JSON.stringify(pipeline.body));
  const current = pipeline.body.portfolio.accounts[0];
  assert.equal(current.history[0].type, 'Proposta');
  assert.equal(globalThis.AlcateiaCrmCore.summarize([current]).forecast, 120000);
  assert.equal(globalThis.AlcateiaCrmCore.goalCount([current], 'Conversa', '', today), 0);
  assert.equal(globalThis.AlcateiaCrmCore.goalCount([current], 'Proposta', '', today), 1);
  assert.equal((await write(portfolio.revision, 'pipeline', account.id, { ...values, note: 'Repetida.' })).status, 409);

  const bulletin = await write(pipeline.body.portfolio.revision, 'bulletin', '', {
    date: today, title: 'Empresas do setor de serviços', accountIds: [account.id]
  });
  assert.equal(bulletin.status, 200, JSON.stringify(bulletin.body));
  assert.deepEqual(bulletin.body.portfolio.bulletins[0].accountIds, [account.id]);

  const kit = await fetch(qa.base + '/api/crm/accounts/' + account.id + '/kit-files', {
    method: 'POST', body: '%PDF-1.7\nKit comercial de teste',
    headers: {
      Authorization: 'Bearer ' + token, 'X-File-Name': encodeURIComponent('Apresentação QA.pdf'),
      'X-CRM-File-Kind': 'pdf', 'X-CRM-Revision': String(bulletin.body.portfolio.revision)
    }
  });
  assert.equal(kit.status, 201);
  const file = (await kit.json()).portfolio.accounts[0].kit.files[0];
  const url = qa.base + '/api/crm/accounts/' + account.id + '/kit-files/' + file.id;
  const download = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  assert.equal(download.status, 200);
  assert.match(download.headers.get('content-disposition'), /Apresenta%C3%A7%C3%A3o%20QA.pdf/);
  assert.equal(await download.text(), '%PDF-1.7\nKit comercial de teste');
  assert.equal((await fetch(url, { headers: { Authorization: 'Bearer ' + consultant } })).status, 403);
});
