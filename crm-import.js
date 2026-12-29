import { randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { parseXlsxWorkbook } from './dtt-reconciliation.js';
import { crmContactMatch, crmError, crmText, crmUrl, newCrmAccount } from './crm-records.js';

const crm = globalThis.AlcateiaCrmCore;

function decodeAttribute(value) {
  const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (match, entity) => {
    if (Object.hasOwn(named, entity)) return named[entity];
    const code = entity.startsWith('#x') ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

function tags(xml, name) {
  return [...xml.matchAll(new RegExp('<' + name + '\\b[^>]*>', 'g'))].map(([tag]) =>
    Object.fromEntries([...tag.matchAll(/([:\w.-]+)="([^"]*)"/g)]
      .map(([, key, value]) => [key, decodeAttribute(value)])));
}

function cellAddress(column, row) {
  if (column == null) return '';
  let number = column + 1;
  let letters = '';
  while (number > 0) {
    number -= 1;
    letters = String.fromCharCode(65 + number % 26) + letters;
    number = Math.floor(number / 26);
  }
  return letters + row;
}

function workbookHyperlinks(bytes) {
  // The existing workbook reader bounds the full expansion before reading this metadata.
  const files = unzipSync(new Uint8Array(bytes), {
    filter: ({ name }) => name.startsWith('xl/') && /\.xml(?:\.rels)?$/.test(name)
      && !['xl/sharedStrings.xml', 'xl/styles.xml'].includes(name)
  });
  const read = (path) => files[path] ? strFromU8(files[path]) : '';
  const sheetPaths = new Map(tags(read('xl/_rels/workbook.xml.rels'), 'Relationship').map(({ Id, Target }) => [Id, Target]));
  const result = new Map();
  for (const sheet of tags(read('xl/workbook.xml'), 'sheet')) {
    const target = sheetPaths.get(sheet['r:id']);
    if (!target) continue;
    const file = posix.normalize(target.startsWith('/') ? target.slice(1) : posix.join('xl', target));
    const relationshipFile = posix.join(posix.dirname(file), '_rels', posix.basename(file) + '.rels');
    const external = new Map(tags(read(relationshipFile), 'Relationship')
      .filter(({ Type, TargetMode }) => Type?.endsWith('/hyperlink') && TargetMode === 'External')
      .map(({ Id, Target }) => [Id, Target]));
    const links = new Map(tags(read(file), 'hyperlink').filter((tag) => external.has(tag['r:id']))
      .map(({ ref, 'r:id': id }) => [ref, external.get(id)]));
    result.set(sheet.name, links);
  }
  return result;
}

function worksheet(sheets, hyperlinks, name, required) {
  const sheet = sheets.find((item) => crm.normalize(item.name) === crm.normalize(name));
  const header = sheet?.rows.find(({ values }) => required.every((field) => values.some((value) => crm.normalize(value) === crm.normalize(field))));
  if (!header) throw crmError('Não encontrei o cabeçalho esperado na aba ' + name + '.');
  const columns = new Map();
  header.values.forEach((value, index) => {
    if (value) columns.set(crm.normalize(value), index);
  });
  return {
    data: sheet.rows.filter((row) => row.rowNumber > header.rowNumber),
    cell(row, field) {
      return row.values[columns.get(crm.normalize(field))] ?? '';
    },
    url(row, field, contact = false) {
      const index = columns.get(crm.normalize(field));
      const link = hyperlinks.get(sheet.name)?.get(cellAddress(index, row.rowNumber));
      return crmUrl(link ?? row.values[index], contact);
    }
  };
}

function location(headquarters) {
  const match = headquarters.match(/^(.+?)\s*(?:\/| - |,\s*)\s*([A-Z]{2})$/);
  return match ? { city: match[1].trim(), uf: match[2] } : { city: headquarters, uf: '' };
}

export function readCrmWorkbook(bytes) {
  let sheets;
  let hyperlinks;
  try {
    sheets = parseXlsxWorkbook(bytes, { maxUncompressedBytes: 20 * 1024 * 1024 });
    hyperlinks = workbookHyperlinks(bytes);
  } catch (error) {
    throw crmError('Não foi possível ler o XLSX. ' + error.message);
  }
  const companies = worksheet(sheets, hyperlinks, 'Empresas', ['Empresa']);
  const people = worksheet(sheets, hyperlinks, 'Contatos', ['Empresa', 'Profissional']);
  const issues = [];
  const byCompany = new Map();

  for (const row of companies.data) {
    const read = (field) => companies.cell(row, field);
    const name = crmText(read('Empresa'), 160);
    if (!name) continue;
    const key = crm.normalize(name);
    if (byCompany.has(key)) {
      issues.push('Empresas, linha ' + row.rowNumber + ': empresa repetida.');
      continue;
    }
    const headquarters = crmText(read('Sede'));
    byCompany.set(key, {
      name, importName: name, headquarters, ...location(headquarters),
      sector: crmText(read('Setor'), 160), size: crmText(read('Porte'), 100),
      publishedScale: crmText(read('Escala publicada'), 400),
      offer: crmText(read('Serviço sugerido'), 300), approach: crmText(read('Abordagem sugerida'), 5000),
      source: crmText(read('Fonte da empresa'), 1000), sourceUrl: companies.url(row, 'Fonte da empresa'),
      contacts: []
    });
  }

  for (const row of people.data) {
    const read = (field) => people.cell(row, field);
    const name = crmText(read('Profissional'), 180);
    const company = crm.normalize(read('Empresa'));
    if (!name && !company) continue;
    const record = byCompany.get(company);
    if (!record || !name) {
      issues.push('Contatos, linha ' + row.rowNumber + ': profissional ou empresa correspondente ausente.');
      continue;
    }
    const linkedin = people.url(row, 'LinkedIn');
    const channel = crmText(read('Contato fora do LinkedIn'), 3000);
    const channelType = crmText(read('Tipo de contato'));
    const channelUrl = people.url(row, 'Contato fora do LinkedIn', true);
    const directEmail = /^direto\b/i.test(channelType)
      ? channel.match(/[\w.!#$%&'*+/=?^_`{|}~-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] || ''
      : '';
    const incoming = {
      name, importName: name, linkedin, importLinkedin: linkedin,
      role: crmText(read('Cargo'), 240), level: crmText(read('Nível'), 120), area: crmText(read('Área'), 160),
      service: crmText(read('Serviço sugerido'), 240), message: crmText(read('Mensagem LinkedIn'), 12000),
      approach: crmText(read('Abordagem sugerida'), 5000), channel, channelType, channelUrl,
      source: crmText(read('Fonte do contato'), 1000), sourceUrl: people.url(row, 'Fonte do contato'),
      email: directEmail, phone: ''
    };
    if (record.contacts.some((contact) => crmContactMatch(contact, incoming))) {
      issues.push('Contatos, linha ' + row.rowNumber + ': contato repetido para a empresa.');
      continue;
    }
    record.contacts.push(incoming);
  }

  if (!byCompany.size) throw crmError('Nenhuma empresa foi encontrada na planilha.');
  return { companies: [...byCompany.values()], issues };
}

export function mergeCrmWorkbook(portfolio, workbook, owner) {
  const report = {
    companies: workbook.companies.length,
    contacts: workbook.companies.reduce((sum, row) => sum + row.contacts.length, 0),
    createdCompanies: 0, createdContacts: 0, existingCompanies: 0, existingContacts: 0,
    issues: workbook.issues
  };
  const companies = new Map();
  for (const account of portfolio.accounts) {
    companies.set(crm.normalize(account.name), account);
    if (account.importName) companies.set(crm.normalize(account.importName), account);
  }
  for (const { contacts, ...fields } of workbook.companies) {
    const key = crm.normalize(fields.name);
    let account = companies.get(key);
    if (!account) {
      account = newCrmAccount(fields, owner);
      companies.set(key, account);
      portfolio.accounts.push(account);
      report.createdCompanies += 1;
    } else {
      report.existingCompanies += 1;
    }
    for (const contact of contacts) {
      if (account.contacts.some((entry) => crmContactMatch(entry, contact))) report.existingContacts += 1;
      else {
        account.contacts.push({ id: randomUUID(), ...contact });
        report.createdContacts += 1;
      }
    }
  }
  return report;
}
