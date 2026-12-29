import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { addCrmKitFile, applyCrmAction, crmError, crmText } from './crm-records.js';
import { mergeCrmWorkbook, readCrmWorkbook } from './crm-import.js';
import { openCrmStore } from './crm-store.js';

const crm = globalThis.AlcateiaCrmCore;
const fileLimit = 10 * 1024 * 1024;
const workbookLimit = 5 * 1024 * 1024;

function isImportAdmin(user) {
  return crm.normalize(user.role) === 'admin';
}

function checkRevision(data, value) {
  if (value === '' || value == null || Number(value) !== data.revision) {
    throw crmError('A carteira mudou. Atualize o CRM e revise antes de gravar.', 409);
  }
}

async function saveCrm(store, data) {
  const revision = data.revision;
  data.revision += 1;
  if (!await store.save(data, revision)) throw crmError('A carteira mudou. Atualize o CRM e revise antes de gravar.', 409);
}

function requestFileName(request) {
  try {
    return crmText(path.posix.basename(decodeURIComponent(request.headers['x-file-name'] ?? '').replace(/\\/g, '/')), 240);
  } catch {
    throw crmError('O nome do arquivo é inválido.');
  }
}

function visibleCrm(data, user) {
  return { ...data, canImport: isImportAdmin(user) };
}

export async function handleCrm(request, response, route, user, { sendJson, readJsonBody, readRequestBodyBuffer }) {
  const { pathname, searchParams } = route;
  const store = await openCrmStore();
  const data = await store.read();
  const reply = (status, body) => {
    response.setHeader('Cache-Control', 'no-store');
    sendJson(response, status, body);
  };
  if (request.method === 'GET' && pathname === '/api/crm') {
    reply(200, visibleCrm(data, user));
    return;
  }
  if (request.method === 'POST' && pathname === '/api/crm/actions') {
    const payload = await readJsonBody(request, 256 * 1024);
    if (!payload || typeof payload !== 'object') throw crmError('Dados do formulário inválidos.');
    checkRevision(data, payload.revision);
    const accountId = applyCrmAction(data, payload, user);
    await saveCrm(store, data);
    reply(200, { portfolio: visibleCrm(data, user), accountId });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/crm/import') {
    if (!isImportAdmin(user)) throw crmError('Apenas administradores podem importar a base comercial.', 403);
    const apply = searchParams.get('apply') === '1';
    if (apply) checkRevision(data, searchParams.get('revision'));
    const filename = requestFileName(request);
    if (!/\.xlsx$/i.test(filename)) throw crmError('Selecione uma planilha XLSX.');
    const owner = crmText(searchParams.get('owner') || user.name, 160);
    const workbook = readCrmWorkbook(await readRequestBodyBuffer(request, workbookLimit));
    const report = mergeCrmWorkbook(data, workbook, owner);
    if (!apply) {
      reply(200, { revision: data.revision, ...report });
      return;
    }
    if (report.issues.length) throw crmError('Corrija as pendências mostradas na prévia antes de carregar a planilha.');
    if (report.createdCompanies || report.createdContacts) {
      data.imports.unshift({
        id: randomUUID(), filename, owner, createdAt: new Date().toISOString(),
        actor: user.name || user.email, ...report
      });
      await saveCrm(store, data);
    }
    reply(200, { ...report, portfolio: visibleCrm(data, user) });
    return;
  }

  const match = pathname.match(/^\/api\/crm\/accounts\/([a-f0-9-]+)\/kit-files(?:\/([a-f0-9-]+))?$/i);
  if (!match) throw crmError('Operação do CRM não encontrada.', 404);
  const [, accountId, fileId] = match;
  const account = data.accounts.find((item) => item.id === accountId);
  if (!account) throw crmError('Conta não encontrada.', 404);
  if (request.method === 'POST' && !fileId) {
    checkRevision(data, request.headers['x-crm-revision']);
    const kind = request.headers['x-crm-file-kind'];
    const type = Object.hasOwn(crm.kitTypes, kind) ? crm.kitTypes[kind] : null;
    const name = requestFileName(request);
    if (!type || !name.toLowerCase().endsWith(type.extension)) throw crmError('Selecione um arquivo do tipo indicado.');
    const bytes = await readRequestBodyBuffer(request, fileLimit);
    const signature = type.extension === '.pdf' ? '%PDF-' : 'PK';
    if (!bytes.length || bytes.subarray(0, signature.length).toString('ascii') !== signature) {
      throw crmError('O conteúdo do arquivo não corresponde ao tipo indicado.');
    }
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (account.kit?.files.some((file) => file.kind === kind && file.name === name && file.digest === digest)) {
      reply(200, { portfolio: visibleCrm(data, user), accountId });
      return;
    }
    const file = { id: randomUUID(), name, kind, size: bytes.length, digest, insertedAt: new Date().toISOString() };
    await store.putFile(file.id, bytes);
    addCrmKitFile(account, file, user);
    try {
      await saveCrm(store, data);
    } catch (error) {
      if (error.statusCode === 409) await store.deleteFile(file.id).catch(() => {});
      throw error;
    }
    reply(201, { portfolio: visibleCrm(data, user), accountId });
    return;
  }
  if (request.method === 'GET' && fileId) {
    const file = account.kit?.files.find((item) => item.id === fileId);
    const bytes = file ? await store.getFile(file.id) : null;
    if (!bytes) throw crmError('Arquivo não encontrado.', 404);
    response.writeHead(200, {
      'Content-Type': crm.kitTypes[file.kind].mime,
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/['()]/g, (char) => '%' + char.charCodeAt(0).toString(16)),
      'Content-Length': bytes.byteLength,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(bytes);
    return;
  }
  throw crmError('Operação do CRM não encontrada.', 404);
}
