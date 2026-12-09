import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { promises as fs } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { importPreview, monthlyContext } from '../allocated-monthly.js';
import { openAllocatedMonthlyStore } from '../allocated-monthly-store.js';

const month = '2026-11';
const allocations = [
  { id: 'a1', code: '101', consultant: 'Ana', active: true, clientId: 'client', startDate: '2026-08-01' },
  { id: 'a2', code: '102', consultant: 'Ana', active: false, clientId: 'client', startDate: '2026-09-10', endDate: '2026-11-03' },
  { id: 'a3', code: '103', consultant: 'Beatriz', active: true, clientId: 'client', startDate: '2026-12-01' }
];
const db = {
  allocateds: allocations,
  clients: [{ id: 'client', customerName: 'Cliente QA' }],
  workHours: [
    { allocatedId: 'a1', date: '2026-11-05', hours: 7.5 },
    { allocatedId: 'a1', date: '2026-11-06', hours: 4.25 },
    { allocatedId: 'a1', date: '2026-10-31', hours: 8 }
  ],
  workHourClosures: []
};

test('competência inclui alocação encerrada no mês e valida vigência e fontes de horas por alocação', () => {
  const rows = monthlyContext(month, db, [{
    _id: month + ':a1', month, allocationId: 'a1', revision: 1, worked: { value: 0, source: 'manual' }
  }, {
    _id: 'contracts:a1', allocationId: 'a1', revision: 1, documents: [
      { id: 'base', validFrom: '2026-08-01', validTo: '2026-10-31' },
      { id: 'renewal', validFrom: '2026-11-01' },
      { id: 'later', validFrom: '2026-12-01' }
    ]
  }]);
  assert.deepEqual([...rows.keys()], ['a1', 'a2']);
  const first = rows.get('a1');
  assert.equal(first.info.client, 'Cliente QA');
  assert.equal(first.billing.total, 11.75);
  assert.deepEqual(first.fields.worked, { value: 0, source: 'manual' });
  assert.equal(first.fields.unbilled, null);
  assert.deepEqual(first.applicableContracts.map((doc) => doc.id), ['renewal']);
  assert.deepEqual(first.pending, ['Horas sem faturar', 'Nota fiscal']);
  assert.deepEqual(rows.get('a2').fields, { worked: null, unbilled: null });
});

test('CSV protege competência e separa omissão, zero informado e duplicidade', () => {
  const rows = monthlyContext(month, db, []);
  const file = Buffer.from([
    'Código da alocação;Competência;Horas trabalhadas;Horas sem faturar;Observação',
    '101;2026-11;;0;"Conferido; com ressalva"',
    '102;2026-10;4;;',
    '103;2026-11;;;;',
    '102;2026-11;12,5;;',
    '102;2026-11;0;;'
  ].join('\r\n'));
  const result = importPreview(file, 'horas.csv', month, rows);
  assert.equal(result.length, 4);
  assert.deepEqual(result[0].fields, { unbilled: 0, observation: 'Conferido; com ressalva' });
  assert.equal(result[0].error, undefined);
  assert.match(result[1].error, /competência/i);
  assert.match(result[2].error, /mais de uma vez/);
  assert.match(result[3].error, /mais de uma vez/);
});

test('XLSX importa data do Excel, célula vazia e zero numa aba com caminho absoluto', () => {
  const archive = zipSync(Object.fromEntries(Object.entries({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Horas" r:id="sheet1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="sheet1" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1">'
      + '<c r="A1" t="inlineStr"><is><t>Código da alocação</t></is></c>'
      + '<c r="B1" t="inlineStr"><is><t>Competência</t></is></c>'
      + '<c r="C1" t="inlineStr"><is><t>Horas trabalhadas</t></is></c>'
      + '<c r="D1" t="inlineStr"><is><t>Horas sem faturar</t></is></c>'
      + '</row><row r="2"><c r="A2"><v>102</v></c><c r="B2"><v>'
      + ((Date.UTC(2026, 10, 1) - Date.UTC(1899, 11, 30)) / 86400000)
      + '</v></c><c r="C2"><v>0</v></c><c r="D2"/></row></sheetData></worksheet>'
  }).map(([name, xml]) => [name, strToU8(xml)])));
  const [result] = importPreview(archive, 'horas.xlsx', month, monthlyContext(month, db, []));
  assert.equal(result.id, 'a2');
  assert.deepEqual(result.fields, { worked: 0 });
});

test('armazenamento local protege revisão concorrente e mantém os bytes originais em arquivo separado', async (t) => {
  const root = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(root, 'alcateia-monthly-test-'));
  t.after(async () => {
    if (path.dirname(await fs.realpath(directory)) === root) await fs.rm(directory, { force: true, recursive: true });
  });
  const open = () => openAllocatedMonthlyStore({ mongoStorage: async () => null, directory });
  const store = await open();
  const record = { _id: month + ':a1', month, allocationId: 'a1', revision: 1 };
  const winners = await Promise.all([store.save({ ...record, observation: 'A' }, 0), store.save({ ...record, observation: 'B' }, 0)]);
  assert.equal(winners.filter(Boolean).length, 1);
  let [saved] = await (await open()).list(month);
  assert.equal(saved.observation, 'A');
  assert.equal(await store.save({ ...saved, revision: 2, observation: 'C' }, 1), true);
  [saved] = await (await open()).list(month);
  assert.equal(saved.observation, 'C');
  const original = Buffer.from([0, 1, 2, 130, 255]);
  await store.putFile('arquivo-qa', original);
  assert.deepEqual(await (await open()).getFile('arquivo-qa'), original);
  assert.equal(saved.bytes, undefined);
});
