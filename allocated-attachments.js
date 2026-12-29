import { createHash } from 'node:crypto';
import { openAllocatedMonthlyStore } from './allocated-monthly-store.js';
import { filenameFrom, sendFile } from './allocated-monthly.js';

const fileLimit = 10 * 1024 * 1024;
const observationLimit = 1000;

function fail(message, statusCode = 422) {
  throw Object.assign(new Error(message), { statusCode });
}

function observationFrom(request) {
  let value;
  try {
    value = decodeURIComponent(request.headers['x-file-observation'] || '').trim();
  } catch {
    fail('Observação inválida.');
  }
  if (!value) fail('Informe uma observação para o documento.');
  if (value.length > observationLimit) fail('A observação pode ter até 1.000 caracteres.');
  return value;
}

function listedDocuments(record) {
  return [...(record?.documents ?? [])].reverse().map(({ contentId, ...document }) => document);
}

export async function handleAllocationDocuments(request, response, allocatedId, documentId, user, {
  sendJson, readRequestBodyBuffer, openStore = openAllocatedMonthlyStore
}) {
  const method = request.method;
  const store = await openStore();
  const key = 'documents:' + allocatedId;
  if (method === 'GET' && !documentId) {
    sendJson(response, 200, { documents: listedDocuments(await store.getRecord(key)) });
    return;
  }
  if (method === 'GET' && documentId) {
    const record = await store.getRecord(key);
    const document = record?.documents.find((item) => item.id === documentId);
    if (!document) fail('Documento não encontrado nesta alocação.', 404);
    const bytes = await store.getFile(document.contentId);
    if (!bytes) fail('O arquivo está indisponível.', 503);
    sendFile(response, document.name, 'application/octet-stream', bytes);
    return;
  }
  if (method !== 'POST' || documentId) fail('Operação de documentos inválida.', 405);

  const name = filenameFrom(request);
  const observation = observationFrom(request);
  const bytes = await readRequestBodyBuffer(request, fileLimit);
  if (!bytes.length) fail('Selecione um arquivo que tenha conteúdo.');
  const contentId = createHash('sha256').update(bytes).digest('hex');
  const id = createHash('sha256').update(JSON.stringify([contentId, name, observation])).digest('hex');
  const document = {
    id, contentId, name, observation, size: bytes.length,
    insertedAt: new Date().toISOString(), insertedBy: String(user.name || user.email || '')
  };
  await store.putFile(contentId, bytes);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const record = await store.getRecord(key) ?? { _id: key, allocationId: allocatedId, revision: 0, documents: [] };
    if (record.documents.some((item) => item.id === id)) {
      sendJson(response, 200, { documents: listedDocuments(record) });
      return;
    }
    const next = { ...record, revision: record.revision + 1, documents: [...record.documents, document] };
    if (await store.save(next, record.revision)) {
      sendJson(response, 201, { documents: listedDocuments(next) });
      return;
    }
  }
  fail('Os documentos foram atualizados em outra operação. Tente novamente.', 409);
}
