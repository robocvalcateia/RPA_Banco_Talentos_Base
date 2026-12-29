import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { Zip, ZipPassThrough, unzipSync } from 'fflate';
import { readDatabaseCollections } from './db.js';
import { openAllocatedMonthlyStore } from './allocated-monthly-store.js';
import { parseXlsxWorkbook } from './dtt-reconciliation.js';

const hourFields = ['worked', 'unbilled'];
const hourLabels = { worked: 'Horas trabalhadas', unbilled: 'Horas sem faturar' };
const documentTypes = { invoice: 'Nota fiscal', contract: 'Contrato', renewal: 'Renovação' };
const fileLimit = 10 * 1024 * 1024;
const spreadsheetLimit = 4 * 1024 * 1024;

function fail(message, statusCode = 422) {
  throw Object.assign(new Error(message), { statusCode });
}

function fold(value = '') {
  return String(value).trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function dateOnly(value = '') {
  const input = String(value).trim();
  const br = input.match(/^(\d{2})[/.](\d{2})[/.](\d{4})$/);
  const iso = br ? [br[3], br[2], br[1]].join('-') : input.match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0];
  if (!iso) return '';
  const date = new Date(iso + 'T00:00:00.000Z');
  return Number.isFinite(+date) && date.toISOString().startsWith(iso) ? iso : '';
}

function monthOnly(value, excelDate = false) {
  const input = String(value ?? '').trim();
  if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(input)) return input;
  const br = input.match(/^(0?[1-9]|1[0-2])[/-]([1-9]\d{3})$/);
  if (br) return br[2] + '-' + br[1].padStart(2, '0');
  if (excelDate && /^\d{4,5}(?:\.0+)?$/.test(input)) {
    return new Date(Date.UTC(1899, 11, 30) + Number(input) * 86400000).toISOString().slice(0, 7);
  }
  return dateOnly(input).slice(0, 7);
}

function monthBounds(month) {
  const [year, number] = month.split('-').map(Number);
  return [month + '-01', month + '-' + new Date(Date.UTC(year, number, 0)).getUTCDate()];
}

function overlaps(record, first, last, from = 'startDate', through = 'endDate') {
  const start = dateOnly(record[from]);
  const end = dateOnly(record[through]);
  return (!start || start <= last) && (!end || end >= first);
}

function hoursValue(value, field) {
  if (value === null || value === '') return null;
  const input = String(value ?? '').trim().replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(input) || !Number.isFinite(Number(input))) {
    fail(hourLabels[field] + ' deve ser um número maior ou igual a zero.');
  }
  return Number(input);
}

function editingActor(user) {
  return { userId: user.id, userName: user.name || user.email, at: new Date().toISOString() };
}

function recordKey(month, id) {
  return month + ':' + id;
}

function billingSnapshot(allocatedId, billingEntries, closures) {
  const entries = billingEntries.get(allocatedId) || [];
  const final = closures.get(allocatedId);
  return {
    total: entries.length || final
      ? Math.round(entries.reduce((sum, entry) => sum + entry.hours, 0) * 100) / 100
      : null,
    entries,
    finalizedAt: final?.finalizedAt || '',
    finalizedBy: final?.finalizedByName || '',
    confirmedWithMissingDays: Boolean(final?.confirmedWithMissingDays)
  };
}

export function monthlyContext(month, db, stored) {
  const [first, last] = monthBounds(month);
  const records = new Map(stored.filter((item) => item.month === month).map((item) => [item.allocationId, item]));
  const contracts = new Map(stored.filter((item) => item._id.startsWith('contracts:'))
    .map((item) => [item.allocationId, item]));
  const billingEntries = new Map();
  for (const entry of db.workHours) {
    if (dateOnly(entry.date).slice(0, 7) !== month) continue;
    if (!billingEntries.has(entry.allocatedId)) billingEntries.set(entry.allocatedId, []);
    billingEntries.get(entry.allocatedId).push(entry);
  }
  const closures = new Map(db.workHourClosures.filter((item) => item.monthYear === month && fold(item.status) === 'finalizado')
    .map((item) => [item.allocatedId, item]));
  const allocations = new Map(db.allocateds.map((item) => [item.id, item]));
  const clients = new Map(db.clients.map((client) => [client.id, client.customerName]));
  const rows = new Map();
  for (const id of new Set([...allocations.keys(), ...records.keys()])) {
    const allocation = allocations.get(id);
    const existing = records.get(id);
    const historicalEvidence = billingEntries.has(id) || closures.has(id);
    const inPeriod = allocation && overlaps(allocation, first, last)
      && (allocation.active || dateOnly(allocation.endDate) || dateOnly(allocation.startDate).startsWith(month));
    if (!inPeriod && !existing && !historicalEvidence) continue;
    const liveInfo = allocation && {
      id, code: allocation.code, consultant: allocation.consultant, client: clients.get(allocation.clientId) || '',
      startDate: dateOnly(allocation.startDate), endDate: dateOnly(allocation.endDate)
    };
    const info = existing?.snapshot?.info || liveInfo || existing?.info;
    if (!info) continue;
    const record = existing || {
      _id: recordKey(month, id), month, allocationId: id, revision: 0, info
    };
    const contractRecord = contracts.get(id) || { _id: recordKey('contracts', id), allocationId: id, revision: 0 };
    const billing = billingSnapshot(id, billingEntries, closures);
    const applicableContracts = (contractRecord.documents || []).filter((doc) =>
      overlaps(doc, info.startDate > first ? info.startDate : first, info.endDate && info.endDate < last ? info.endDate : last,
        'validFrom', 'validTo'));
    const fields = {
      worked: record.worked || (billing.total === null ? null : { value: billing.total, source: 'billing' }),
      unbilled: record.unbilled || null
    };
    const invoices = record.invoices || [];
    const pending = [];
    for (const field of hourFields) if (!fields[field]) pending.push(hourLabels[field]);
    if (!invoices.length && !record.noInvoiceReason) pending.push('Nota fiscal');
    if (!applicableContracts.length) pending.push('Contrato ou renovação vigente');
    rows.set(id, { info, record, contractRecord, billing, fields, invoices, applicableContracts, pending });
  }
  return rows;
}

function billDetails(billing) {
  const entries = billing.entries.map((entry) => ({
    id: entry.id, date: entry.date, hours: entry.hours, project: entry.project, activity: entry.activity,
    startTime: entry.startTime, endTime: entry.endTime, observation: entry.observation,
    registeredBy: entry.createdByName, registeredAt: entry.createdAt, updatedAt: entry.updatedAt
  })).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  return { ...billing, entries };
}

function view(row, detail = false) {
  const { record, fields, billing, contractRecord, applicableContracts, invoices, pending, info } = row;
  const { snapshot } = record;
  const values = snapshot?.fields || fields;
  const billingAtClose = snapshot?.billing;
  const { entries, ...summary } = billingAtClose || billing;
  return {
    ...info, revision: record.revision, archivedAt: snapshot?.by.at || '', archivedBy: snapshot?.by.userName || '',
    updatedBy: record.updatedBy, fields: values, observation: snapshot?.observation ?? record.observation ?? '',
    noInvoiceReason: snapshot?.noInvoiceReason ?? record.noInvoiceReason ?? '',
    invoices: snapshot?.invoices || invoices, contracts: snapshot?.contracts || applicableContracts,
    pending: snapshot ? [] : pending, billing: { ...summary, entryCount: entries.length },
    difference: values.worked?.source !== 'billing' && values.worked && billing.total !== null
      && values.worked.value !== billing.total ? billing.total : null,
    ...(detail ? {
      billingEntries: billingAtClose?.entries || billDetails(billing).entries,
      contractHistory: contractRecord.documents || []
    } : {})
  };
}

async function loadMonth(month, store) {
  const [data, billing, stored] = await Promise.all([
    readDatabaseCollections(['allocateds', 'clients']), store.billing(month), store.list(month)
  ]);
  return monthlyContext(month, { ...data, ...billing }, stored);
}

function getRow(rows, id) {
  const row = rows.get(id);
  if (!row) fail('Alocação não encontrada nesta competência.', 404);
  return row;
}

function checkDraft(row, revision) {
  if (row.record.snapshot) fail('Esta competência já está arquivada para a alocação.', 409);
  if (row.record.revision !== revision) fail('O registro foi atualizado em outra tela. Atualize antes de gravar.', 409);
}

async function saveVersion(store, record, changes) {
  const saved = { ...record, ...changes, revision: record.revision + 1 };
  if (!await store.save(saved, record.revision)) fail('O registro foi atualizado em outra tela. Atualize antes de gravar.', 409);
}

async function saveFields(store, row, revision, fields, by, source) {
  checkDraft(row, revision);
  const changes = { info: row.info, updatedBy: by };
  for (const field of hourFields) {
    if (!Object.hasOwn(fields, field)) continue;
    const value = hoursValue(fields[field], field);
    changes[field] = value === null ? null : { value, source, ...by };
  }
  for (const name of ['observation', 'noInvoiceReason']) {
    if (Object.hasOwn(fields, name)) changes[name] = String(fields[name] ?? '').trim();
  }
  if (changes.noInvoiceReason && row.invoices.length) fail('A alocação já tem nota fiscal anexada.');
  if (Object.keys(changes).length === 2) fail('Informe horas ou observação para gravar.');
  await saveVersion(store, row.record, changes);
}

function parseCsv(buffer) {
  let content;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    content = new TextDecoder('windows-1252').decode(buffer);
  }
  const header = content.split(/\r?\n/, 1)[0];
  const delimiter = header.includes(';') ? ';' : header.includes('\t') ? '\t' : ',';
  const rows = [];
  let values = [];
  let value = '';
  let quoted = false;
  let rowNumber = 1;
  let line = 1;
  for (let i = 0; i <= content.length; i += 1) {
    const char = content[i];
    if (quoted && char === '"' && content[i + 1] === '"') {
      value += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && (char === delimiter || char === '\n' || char === undefined)) {
      values.push(value.trim());
      value = '';
      if (char !== delimiter) {
        if (values.some(Boolean)) rows.push({ values, rowNumber });
        values = [];
        rowNumber = line + 1;
      }
    } else if (char !== '\r' && char !== undefined) {
      value += char;
    }
    if (char === '\n') line += 1;
  }
  if (quoted) fail('O CSV contém um campo com aspas sem fechamento.');
  return [{ name: 'CSV', rows }];
}

const importHeaders = {
  code: ['codigo da alocacao', 'codigo', 'codigo alocacao', 'codigo do alocado', 'id da alocacao', 'id alocado'],
  month: ['competencia', 'mes', 'mes/ano'],
  worked: ['horas trabalhadas'],
  unbilled: ['horas sem faturar'],
  observation: ['observacao', 'observacoes']
};

function headerFields(values) {
  return Object.fromEntries(Object.entries(importHeaders).map(([key, labels]) =>
    [key, values.findIndex((label) => labels.includes(fold(label)))]));
}

export function importPreview(bytes, filename, month, rows) {
  const xlsx = /\.xlsx$/i.test(filename);
  let sheets;
  try {
    if (!xlsx && !/\.csv$/i.test(filename)) fail('Use uma planilha XLSX ou CSV.');
    sheets = xlsx ? parseXlsxWorkbook(bytes, { maxUncompressedBytes: 16 * 1024 * 1024 }) : parseCsv(bytes);
  } catch (error) {
    fail(error.statusCode ? error.message : 'Não foi possível ler a planilha. Confira o arquivo e tente novamente.');
  }
  const preview = [];
  const byCode = new Map();
  for (const row of rows.values()) {
    const code = fold(row.info.code);
    if (code) byCode.set(code, [...(byCode.get(code) || []), row]);
  }
  for (const sheet of sheets) {
    const index = sheet.rows.findIndex(({ values }) => {
      const headers = headerFields(values);
      return headers.code >= 0 && headers.month >= 0 && (headers.worked >= 0 || headers.unbilled >= 0);
    });
    if (index < 0) continue;
    const headers = headerFields(sheet.rows[index].values);
    for (const { rowNumber, values } of sheet.rows.slice(index + 1)) {
      const code = values[headers.code] || '';
      const monthValue = values[headers.month];
      const raw = Object.fromEntries([...hourFields, 'observation']
        .map((field) => [field, values[headers[field]] || '']).filter(([, value]) => value !== ''));
      if (!Object.keys(raw).length) continue;
      const result = { sheet: sheet.name, rowNumber, code, fields: raw };
      preview.push(result);
      try {
        if (!code) fail('Informe o código da alocação.');
        if (monthOnly(monthValue, xlsx) !== month) fail('A competência da linha deve ser a mesma selecionada na tela.');
        const matched = rows.has(code) ? [rows.get(code)] : byCode.get(fold(code)) || [];
        if (matched.length > 1) fail('Código repetido. Informe o ID da alocação.');
        if (!matched.length) fail('Alocação não encontrada nesta competência.');
        const row = matched[0];
        Object.assign(result, { id: row.info.id, consultant: row.info.consultant, revision: row.record.revision });
        checkDraft(row, result.revision);
        result.fields = Object.fromEntries(Object.entries(raw)
          .map(([field, value]) => [field, field === 'observation' ? value : hoursValue(value, field)]));
      } catch (error) {
        if (!error.statusCode) throw error;
        result.error = error.message;
      }
    }
  }
  if (!preview.length) fail('Use as colunas Código da alocação, Competência, Horas trabalhadas e Horas sem faturar e inclua ao menos uma linha.');
  const counts = new Map();
  for (const item of preview) if (item.id && Object.keys(item.fields).length) {
    counts.set(item.id, (counts.get(item.id) || 0) + 1);
  }
  for (const item of preview) {
    if (counts.get(item.id) > 1) item.error = 'A alocação aparece mais de uma vez. Deixe uma única linha por competência.';
  }
  return preview;
}

function fileType(documentName, bytes, type) {
  if (/\.pdf$/i.test(documentName) && bytes.subarray(0, 1024).includes(Buffer.from('%PDF-'))) return 'application/pdf';
  if (type === 'invoice' && /\.xml$/i.test(documentName) && /^\s*(?:<\?xml[^>]+>\s*)?<[A-Za-z_]/.test(bytes.toString('utf8', 0, 2048))) {
    return 'application/xml';
  }
  if (type !== 'invoice' && /\.docx$/i.test(documentName)) {
    try {
      let word = false;
      unzipSync(bytes, { filter({ name }) { if (name === 'word/document.xml') word = true; return false; } });
      if (word) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } catch {
      // The validation below reports malformed file formats.
    }
  }
  fail(type === 'invoice' ? 'Para notas fiscais, use um arquivo PDF ou XML válido.' : 'Para contratos e renovações, use um arquivo PDF ou DOCX válido.');
}

function safeFileName(value, fallback = 'arquivo') {
  const clean = String(value ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f/\\:"*?<>|]/g, '_').trim();
  return Array.from(clean).slice(-160).join('').replace(/^\.+/, '') || fallback;
}

function attachmentHeaders(filename, contentType) {
  return {
    'Content-Type': contentType,
    'Content-Disposition': 'attachment; filename="' + safeFileName(filename).replace(/[^\x20-\x7e;]/g, '_').replaceAll(';', '_')
      + '"; filename*=UTF-8\x27\x27' + encodeURIComponent(filename).replace(/['()]/g, (char) => '%' + char.charCodeAt(0).toString(16)),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  };
}

export function filenameFrom(request) {
  try {
    return safeFileName(decodeURIComponent(request.headers['x-file-name'] || ''));
  } catch {
    fail('Nome de arquivo inválido.');
  }
}

async function uploadDocument(store, row, type, route, bytes, name, by) {
  if (!Object.hasOwn(documentTypes, type)) fail('Tipo de documento inválido.');
  if (type === 'invoice' && row.record.snapshot) fail('A competência já está arquivada.', 409);
  const mime = fileType(name, bytes, type);
  const validFrom = dateOnly(route.searchParams.get('from'));
  const validTo = dateOnly(route.searchParams.get('to'));
  if (type !== 'invoice' && (!validFrom || (route.searchParams.get('to') && !validTo) || (validTo && validTo < validFrom))) {
    fail('Informe o início da vigência. Quando houver término, indique uma data igual ou posterior ao início.');
  }
  const id = createHash('sha256').update(bytes).digest('hex');
  const document = { id, name, mime, type, size: bytes.length, ...by };
  const record = type === 'invoice' ? row.record : row.contractRecord;
  const list = type === 'invoice' ? row.invoices : record.documents || [];
  const previous = list.find((item) => item.id === id && item.type === type);
  if (type !== 'invoice') Object.assign(document, { validFrom, validTo });
  if (previous && previous.validFrom === document.validFrom && previous.validTo === document.validTo) return previous;
  await store.putFile(id, bytes);
  const documents = [...list.filter((item) => item !== previous), document];
  await saveVersion(store, record, type === 'invoice' ? { invoices: documents, noInvoiceReason: '', updatedBy: by } : { documents });
  return document;
}

async function deleteDocument(store, row, type, id, by) {
  if (!Object.hasOwn(documentTypes, type)) fail('Tipo de documento inválido.');
  if (type === 'invoice' && row.record.snapshot) fail('A competência já está arquivada.', 409);
  const record = type === 'invoice' ? row.record : row.contractRecord;
  const list = type === 'invoice' ? row.invoices : record.documents || [];
  const documents = list.filter((item) => item.id !== id || item.type !== type);
  if (documents.length === list.length) return;
  await saveVersion(store, record, type === 'invoice' ? { invoices: documents, updatedBy: by } : { documents });
}

async function archiveRow(store, row, revision, by) {
  if (row.record.snapshot) return;
  checkDraft(row, revision);
  if (row.pending.length) fail('Pendências: ' + row.pending.join(', ') + '.');
  await saveVersion(store, row.record, {
    snapshot: {
      info: row.info, fields: row.fields, billing: billDetails(row.billing), by,
      observation: row.record.observation || '', noInvoiceReason: row.record.noInvoiceReason || '',
      invoices: row.invoices, contracts: row.applicableContracts
    }
  });
}

async function saveBatch(items, rows, action) {
  if (!Array.isArray(items) || !items.length) fail('Selecione ao menos uma alocação.');
  const unique = new Set();
  const results = [];
  for (const item of items) {
    if (!item?.id || unique.has(item.id)) fail('Envie uma lista com uma linha por alocação.');
    unique.add(item.id);
  }
  for (const item of items) {
    try {
      await action(getRow(rows, item.id), item);
      results.push({ id: item.id, ok: true });
    } catch (error) {
      if (!error.statusCode) console.error('Falha no fechamento mensal:', error.message);
      results.push({ id: item.id, error: error.statusCode ? error.message : 'Falha ao gravar. Atualize a competência e confira o resultado.' });
    }
  }
  return results;
}

function csv(rows) {
  const cell = (value) => {
    const text = String(value ?? '');
    const safe = /^[\t\r\n ]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return Buffer.from('\uFEFF' + rows.map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n');
}

export function sendFile(response, filename, mime, bytes) {
  response.writeHead(200, { ...attachmentHeaders(filename, mime), 'Content-Length': bytes.length });
  response.end(bytes);
}

async function sendMonthlyZip(response, store, month, rows) {
  const archived = [...rows.values()].filter((row) => row.record.snapshot).map((row) => row.record.snapshot);
  if (!archived.length) fail('Arquive ao menos uma alocação para baixar o ZIP.');
  const files = [];
  const summary = [[
    'Competência', 'Código', 'ID da alocação', 'Consultor', 'Cliente', 'Horas trabalhadas', 'Origem', 'Registrado por', 'Data do registro',
    'Horas sem faturar', 'Origem', 'Registrado por', 'Data do registro', 'Observação', 'Motivo sem NF', 'Arquivado por', 'Arquivado em'
  ]];
  const billing = [['ID da alocação', 'Data', 'Horas', 'Projeto', 'Atividade', 'Início', 'Fim', 'Observação', 'Registrado por', 'Registrado em', 'Atualizado em']];
  const documents = [['ID da alocação', 'Tipo', 'Arquivo no ZIP', 'Início da vigência', 'Fim da vigência', 'Anexado por', 'Anexado em']];
  const hours = (value) => [String(value.value).replace('.', ','), { billing: 'Billing', manual: 'Manual', import: 'Planilha' }[value.source], value.userName, value.at];
  for (const record of archived) {
    const { info, fields } = record;
    summary.push([month, info.code, info.id, info.consultant, info.client,
      ...hours(fields.worked), ...hours(fields.unbilled), record.observation, record.noInvoiceReason, record.by.userName, record.by.at]);
    for (const entry of record.billing.entries) billing.push([info.id, entry.date, String(entry.hours).replace('.', ','), entry.project,
      entry.activity, entry.startTime, entry.endTime, entry.observation, entry.registeredBy, entry.registeredAt, entry.updatedAt]);
    const folder = safeFileName(info.code || info.consultant, 'alocacao') + '-'
      + createHash('sha256').update(info.id).digest('hex').slice(0, 12);
    for (const doc of [...record.invoices, ...record.contracts]) {
      const name = folder + '/' + (doc.type === 'invoice' ? 'notas' : 'contratos') + '/' + (files.length + 1) + '-' + doc.name;
      files.push({ name, id: doc.id, size: doc.size });
      documents.push([info.id, documentTypes[doc.type], name, doc.validFrom, doc.validTo, doc.userName, doc.at]);
    }
  }
  files.unshift(
    { name: 'fechamento.csv', bytes: csv(summary) },
    { name: 'lancamentos-billing.csv', bytes: csv(billing) },
    { name: 'documentos.csv', bytes: csv(documents) }
  );
  if (files.length >= 65535 || files.reduce((sum, item) => sum + (item.size || item.bytes.length) + 1024, 0) >= 0xffffffff) {
    fail('O mês ultrapassa a capacidade de um único arquivo ZIP.', 413);
  }

  response.writeHead(200, attachmentHeaders('fechamento-' + month + '.zip', 'application/zip'));
  let canWrite = true;
  const zip = new Zip((error, chunk, final) => {
    if (error) throw error;
    if (final) response.end(chunk);
    else canWrite = response.write(chunk);
  });
  const abortDrain = new AbortController();
  response.once('close', () => abortDrain.abort());
  try {
    for (const file of files) {
      if (response.destroyed) return;
      const bytes = file.bytes || await store.getFile(file.id);
      if (!bytes) throw new Error('Original arquivado indisponível: ' + file.id);
      const entry = new ZipPassThrough(file.name);
      zip.add(entry);
      entry.push(bytes, true);
      if (!canWrite) await once(response, 'drain', { signal: abortDrain.signal });
    }
    zip.end();
  } catch (error) {
    if (!response.destroyed) {
      console.error('Falha ao exportar o fechamento mensal:', error.message);
      response.destroy();
    }
  }
}

export async function handleAllocatedMonthly(request, response, route, user, { sendJson, readJsonBody, readRequestBodyBuffer }) {
  const pathname = route.pathname.replace(/\/$/, '');
  const method = request.method;
  const month = monthOnly(route.searchParams.get('month'));
  if (!month) fail('Selecione uma competência no formato AAAA-MM.');
  const store = await openAllocatedMonthlyStore();
  const rows = await loadMonth(month, store);
  const allocationId = route.searchParams.get('allocation');
  const action = pathname.slice('/api/allocated-monthly'.length);
  if (method === 'GET' && action === '') {
    sendJson(response, 200, allocationId ? view(getRow(rows, allocationId), true) : {
      month, rows: [...rows.values()].sort((a, b) => a.info.consultant.localeCompare(b.info.consultant, 'pt-BR')).map((row) => view(row))
    });
    return;
  }
  if (method === 'GET' && action === '/template') {
    const entries = [...rows.values()].filter(({ record }) => !record.snapshot);
    const codes = new Map();
    for (const { info } of rows.values()) {
      const code = fold(info.code);
      codes.set(code, (codes.get(code) || 0) + 1);
    }
    const model = entries.map(({ info }) => [info.code && codes.get(fold(info.code)) === 1 ? info.code : info.id, month, '', '', '', info.consultant, info.client]);
    sendFile(response, 'modelo-horas-' + month + '.csv', 'text/csv; charset=utf-8', csv([
      ['Código da alocação', 'Competência', 'Horas trabalhadas', 'Horas sem faturar', 'Observação', 'Consultor', 'Cliente'], ...model
    ]));
    return;
  }
  if (method === 'GET' && action === '/zip') return sendMonthlyZip(response, store, month, rows);
  if (action === '/document') {
    const row = getRow(rows, allocationId);
    const type = route.searchParams.get('type');
    const id = route.searchParams.get('id');
    if (method === 'GET') {
      const docs = [...row.invoices, ...(row.contractRecord.documents || []), ...(row.record.snapshot?.contracts || [])];
      const document = docs.find((item) => item.id === id && item.type === type);
      if (!document) fail('Documento não encontrado nesta alocação.', 404);
      const bytes = await store.getFile(document.id);
      if (!bytes) fail('O original deste documento está indisponível.', 503);
      sendFile(response, document.name, document.mime, bytes);
      return;
    }
    const by = editingActor(user);
    if (method === 'POST') {
      const bytes = await readRequestBodyBuffer(request, fileLimit);
      const document = await uploadDocument(store, row, type, route, bytes, filenameFrom(request), by);
      sendJson(response, 200, document);
      return;
    }
    if (method === 'DELETE') {
      await deleteDocument(store, row, type, id, by);
      sendJson(response, 200, { ok: true });
      return;
    }
  }
  if (method === 'POST' && action === '/preview') {
    const bytes = await readRequestBodyBuffer(request, spreadsheetLimit);
    sendJson(response, 200, { rows: importPreview(bytes, filenameFrom(request), month, rows) });
    return;
  }
  const by = editingActor(user);
  if (method === 'PATCH' && action === '') {
    const row = getRow(rows, allocationId);
    const payload = await readJsonBody(request, 128 * 1024);
    await saveFields(store, row, payload.revision, payload, by, 'manual');
    sendJson(response, 200, { ok: true });
    return;
  }
  if (method === 'POST' && (action === '/import' || action === '/archive')) {
    const { items } = await readJsonBody(request, 1024 * 1024);
    const results = await saveBatch(items, rows, (row, item) => action === '/archive'
      ? archiveRow(store, row, item.revision, by)
      : saveFields(store, row, item.revision, item.fields, by, 'import'));
    sendJson(response, 200, { results });
    return;
  }
  fail('Rota de fechamento mensal não encontrada.', 404);
}
