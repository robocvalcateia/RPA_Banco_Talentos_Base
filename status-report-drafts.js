import { createHash } from 'node:crypto';

const draftProperty = 'String {e989632d-2508-4274-b254-97e2177b8398} Name AlcateiaStatusReportBatch';
const subject = 'Status Consultores Alcateia';
const graph = 'https://graph.microsoft.com/v1.0';
const draftsInProgress = new Map();
export const statusReportDraftRequestLimit = 16 * 1024 * 1024;

function draftError(message, statusCode = 422) {
  return Object.assign(new Error(message), { statusCode });
}

export function statusReportDraftPlan(db, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw draftError('Selecione um mês/ano válido.');
  const allocations = new Map(db.allocateds.map((row) => [row.id, row]));
  const clients = new Map(db.clients.map((row) => [row.id, row.customerName]));
  const groups = new Map();
  const missing = [];
  for (const report of db.statusReports) {
    if (report.referenceMonth !== month
      || (!report.consultantSubmittedAt && String(report.deliveryStatus || '').toLowerCase() !== 'salvo')) continue;
    const allocated = allocations.get(report.allocatedId);
    const clientId = report.clientId || allocated?.clientId;
    const managerEmail = String(allocated?.managerEmail || '').trim().toLowerCase();
    if (!allocated || allocated.clientId !== clientId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(managerEmail)) {
      missing.push(report.consultantName || 'Consultor');
      continue;
    }

    const key = JSON.stringify([managerEmail, clientId]);
    const group = groups.get(key) || {
      managerEmail,
      managerName: String(allocated.manager || report.managerName || '').trim() || 'Gestor(a)',
      clientName: clients.get(clientId) || report.clientName,
      clientId,
      reports: []
    };
    group.reports.push({
      id: report.id,
      name: report.consultantName,
      revision: report.updatedAt || report.consultantSubmittedAt || report.reportDate
    });
    groups.set(key, group);
  }

  const batches = [...groups.values()].map((group) => {
    group.reports.sort((a, b) => a.id.localeCompare(b.id));
    const id = createHash('sha256').update(JSON.stringify([month, group])).digest('hex');
    return { ...group, id, month };
  });
  return { groups: batches, missing };
}

function draftAttachments(group, files) {
  if (!Array.isArray(files)) throw draftError('Envie um PDF para cada status report do gestor.');
  const reports = new Map(files.map((item) => [item?.reportId, item?.contentBytes]));
  if (reports.size !== group.reports.length || reports.size !== files.length) {
    throw draftError('Envie um PDF para cada status report do gestor.');
  }

  return group.reports.map((report, index) => {
    const contentBytes = reports.get(report.id);
    if (typeof contentBytes !== 'string' || !/^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(contentBytes)
      || Buffer.byteLength(contentBytes, 'base64') >= 3 * 1024 * 1024) {
      throw draftError('O anexo deve ser um PDF com menos de 3 MB.');
    }
    const safeName = String(report.name || 'Consultor').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 85);
    return {
      '@odata.type': '#microsoft.graph.fileAttachment',
      contentType: 'application/pdf',
      name: [index + 1, 'Status', safeName, group.month].join('_') + '.pdf',
      contentBytes
    };
  });
}

async function graphJson(fetcher, accessToken, url, method = 'GET', payload = null) {
  let response;
  try {
    response = await fetcher(url, {
      method,
      headers: { authorization: 'Bearer ' + accessToken, 'content-type': 'application/json' },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(25000)
    });
  } catch {
    throw draftError('O Outlook não respondeu. Tente novamente para completar o rascunho.', 502);
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw draftError('O Microsoft 365 não autorizou o acesso aos rascunhos desta caixa postal.', 502);
    }
    throw draftError('O Outlook retornou erro ' + response.status + '. Tente novamente para completar o rascunho.', 502);
  }
  return response.json();
}

export async function checkStatusReportDraftMailbox(accessToken, mailbox, fetcher = fetch) {
  const mailboxPath = graph + '/users/' + encodeURIComponent(mailbox);
  await graphJson(fetcher, accessToken, mailboxPath + '/mailFolders/drafts?$select=id');
}

export async function createStatusReportOutlookDraft({ accessToken, mailbox, group, files, fetcher = fetch }) {
  const attachments = draftAttachments(group, files);
  const lockKey = mailbox + '|' + group.id;
  if (draftsInProgress.has(lockKey)) return draftsInProgress.get(lockKey);

  const operation = (async () => {
    const mailboxPath = graph + '/users/' + encodeURIComponent(mailbox);
    const draftsPath = mailboxPath + '/mailFolders/drafts/messages';
    const search = new URLSearchParams({
      '$filter': "singleValueExtendedProperties/Any(ep: ep/id eq '" + draftProperty + "' and ep/value eq '" + group.id + "')",
      '$select': 'id,webLink',
      '$top': '1'
    });
    const found = await graphJson(fetcher, accessToken, draftsPath + '?' + search);
    const existing = found.value?.[0];
    const reportBody = 'Prezado ' + group.managerName
      + ',\n\nEstamos enviando o(s) status reports do(s) consultores para sua validação de entendimento e momento do profissional na '
      + group.clientName + '.';
    const draft = existing || await graphJson(fetcher, accessToken, draftsPath, 'POST', {
      subject,
      body: { contentType: 'Text', content: reportBody },
      toRecipients: [{ emailAddress: { name: group.managerName, address: group.managerEmail } }],
      singleValueExtendedProperties: [{ id: draftProperty, value: group.id }]
    });
    if (!draft.id) throw draftError('O Outlook não retornou a identificação do rascunho.', 502);
    const attachmentPath = mailboxPath + '/messages/' + encodeURIComponent(draft.id) + '/attachments';
    const attached = new Set();
    if (existing) {
      let next = attachmentPath + '?$select=name&$top=100';
      const visited = new Set();
      while (next && !visited.has(next) && new URL(next).origin === 'https://graph.microsoft.com') {
        visited.add(next);
        const page = await graphJson(fetcher, accessToken, next);
        for (const item of page.value || []) attached.add(item.name);
        next = page['@odata.nextLink'];
      }
    }
    for (const attachment of attachments) {
      if (!attached.has(attachment.name)) await graphJson(fetcher, accessToken, attachmentPath, 'POST', attachment);
    }
    return { id: draft.id, webLink: draft.webLink || '', attachmentCount: attachments.length };
  })();

  draftsInProgress.set(lockKey, operation);
  try {
    return await operation;
  } finally {
    draftsInProgress.delete(lockKey);
  }
}
