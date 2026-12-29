import { randomUUID } from 'node:crypto';
import './public/crm-core.js';

const crm = globalThis.AlcateiaCrmCore;

export function crmError(message, statusCode = 422) {
  return Object.assign(new Error(message), { statusCode });
}

export function crmText(value, limit = 240) {
  const text = String(value ?? '').trim();
  if (text.length > limit) throw crmError('Um dos campos excede o tamanho permitido.');
  return text;
}

export function crmUrl(value, contact = false) {
  const text = crmText(value, 2048);
  if (!text) return '';
  try {
    const url = new URL(text);
    if (!url.username && !url.password &&
        (['https:', 'http:'].includes(url.protocol) || (contact && ['mailto:', 'tel:'].includes(url.protocol)))) return url.href;
  } catch {}
  return '';
}

function requireUrl(value, contact = false) {
  const url = crmUrl(value, contact);
  if (String(value ?? '').trim() && !url) throw crmError('Informe um endereço de contato válido.');
  return url;
}

function crmDate(value, label, { required = false, max = '' } = {}) {
  const date = crmText(value, 10);
  if (!date && !required) return '';
  const time = Date.parse(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== date || (max && date > max)) {
    throw crmError('Confira a data em ' + label + '.');
  }
  return date;
}

function amountValue(value, label, max) {
  if (value === '' || value == null) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > max) throw crmError('Confira o campo ' + label + '.');
  return number;
}

function dateRange(start, end) {
  if (start && end && start > end) throw crmError('A data final deve ser igual ou posterior à data inicial.');
}

export function newCrmAccount(fields, owner) {
  return {
    id: randomUUID(), name: '', headquarters: '', city: '', uf: '', sector: '', size: '', publishedScale: '',
    offer: '', area: '', approach: '', relationship: '', evidence: '', diagnosticQuestion: '', notes: '',
    source: '', sourceUrl: '', owner, priority: 'B', scores: [], activePartner: false,
    stage: 'Mapeada', amount: null, probability: null, expectedClose: '', firstContact: '', lastContact: '',
    nextAction: '', due: '', contacts: [], history: [], kit: null, ...fields
  };
}

export function crmContactMatch(contact, incoming) {
  const profile = (link) => {
    const url = crmUrl(link);
    if (!url) return '';
    const { hostname, pathname } = new URL(url);
    return hostname.replace(/^[^.]+\.linkedin\.com$/i, 'linkedin.com') + pathname.toLowerCase().replace(/\/+$/, '');
  };
  const currentProfiles = [profile(contact.linkedin), profile(contact.importLinkedin)].filter(Boolean);
  const incomingProfile = profile(incoming.linkedin);
  if (currentProfiles.length && incomingProfile) return currentProfiles.includes(incomingProfile);
  return [contact.name, contact.importName].some((name) => name && crm.normalize(name) === crm.normalize(incoming.name));
}

function historyEvent(account, actor, type, text, date = crm.today(), stage = '') {
  account.history.push({
    id: randomUUID(), date, type, text, ...(stage ? { stage } : {}),
    actor: actor.name || actor.email || 'Equipe Alcateia', createdAt: new Date().toISOString()
  });
}

function editAccount(db, account, values, actor) {
  const name = crmText(values.name, 160);
  if (!name) throw crmError('Informe a empresa.');
  if (db.accounts.some((row) => row.id !== account.id && crm.normalize(row.name) === crm.normalize(name))) {
    throw crmError('Já existe uma conta com esse nome.', 409);
  }
  const rawScores = Array.isArray(values.scores) ? values.scores : [];
  const hasScores = rawScores.some((value) => value !== '' && value != null);
  if (hasScores && (rawScores.length !== crm.scoreCriteria.length || rawScores.some((value) => value === '' || value == null))) {
    throw crmError('Preencha os cinco critérios da avaliação comercial ou deixe todos em branco.');
  }
  const scores = hasScores ? rawScores.map((value, index) => {
    const [label, max] = crm.scoreCriteria[index];
    const number = amountValue(value, label, max);
    if (!Number.isInteger(number)) throw crmError('Use pontos inteiros em ' + label + '.');
    return number;
  }) : [];
  const priority = crm.priorityFor(scores, ['A', 'B', 'C'].includes(values.priority) ? values.priority : 'B');
  const uf = crmText(values.uf, 2).toUpperCase();
  if (uf && !/^[A-Z]{2}$/.test(uf)) throw crmError('Informe a sigla da UF.');
  const from = account.priority;
  const creating = !db.accounts.includes(account);
  for (const [field, limit] of [
    ['headquarters', 240], ['city', 120], ['sector', 160], ['size', 100], ['publishedScale', 400],
    ['offer', 300], ['area', 160], ['owner', 160], ['relationship', 500], ['approach', 5000],
    ['evidence', 5000], ['diagnosticQuestion', 2500], ['notes', 6000], ['source', 1000]
  ]) account[field] = crmText(values[field], limit);
  Object.assign(account, {
    name, uf, scores, priority, activePartner: values.activePartner === true,
    sourceUrl: requireUrl(values.sourceUrl)
  });
  const message = creating ? 'Conta incluída.' : from !== priority ? 'Prioridade alterada de ' + from + ' para ' + priority + '.' : 'Cadastro atualizado.';
  historyEvent(account, actor, 'Cadastro', message);
  if (creating) db.accounts.push(account);
}

function editPipeline(account, values, actor) {
  const today = crm.today();
  const previousStage = account.stage;
  const stage = values.stage;
  const category = values.category;
  if (!crm.stages.includes(stage) || !crm.activityTypes.includes(category)) throw crmError('Selecione a etapa e o tipo da atividade.');
  const date = crmDate(values.date, 'data da atividade', { required: true, max: today });
  const note = crmText(values.note, 6000);
  const moved = previousStage !== stage;
  if ((moved || category !== 'Nota') && !note) throw crmError('Registre o que aconteceu nesta atividade.');
  const nextAction = stage === 'Perdida' ? '' : crmText(values.nextAction, 4000);
  const due = stage === 'Perdida' ? '' : crmDate(values.due, 'data de retorno');
  if (due && !nextAction) throw crmError('Descreva a próxima ação para agendar o retorno.');
  let firstContact = crmDate(values.firstContact, 'primeiro contato', { max: today });
  let lastContact = crmDate(values.lastContact, 'último contato', { max: today });
  dateRange(firstContact, lastContact);
  if (['Contato', 'Reunião'].includes(category) || (moved && ['Abordagem', 'Conversa'].includes(stage))) {
    if (!firstContact || date < firstContact) firstContact = date;
    if (!lastContact || date > lastContact) lastContact = date;
  }
  Object.assign(account, {
    stage, nextAction, due, firstContact, lastContact, owner: crmText(values.owner, 160),
    amount: amountValue(values.amount, 'valor da oportunidade', 999999999999),
    probability: amountValue(values.probability, 'probabilidade', 100),
    expectedClose: crmDate(values.expectedClose, 'previsão de fechamento')
  });
  const text = [
    moved ? 'Etapa anterior: ' + previousStage + '.' : '',
    note || 'Acompanhamento atualizado.',
    nextAction ? 'Próxima ação: ' + nextAction : ''
  ].filter(Boolean).join('\n');
  historyEvent(account, actor, moved ? stage : category, text, date, moved && stage !== 'Mapeada' ? stage : '');
}

function saveContact(account, values, actor) {
  const name = crmText(values.name, 180);
  const role = crmText(values.role, 240);
  if (!name || !role) throw crmError('Informe o nome e o cargo do contato.');
  const contact = values.id ? account.contacts.find((item) => item.id === values.id) : null;
  if (values.id && !contact) throw crmError('Contato não encontrado.', 404);
  const incoming = {
    name, role, linkedin: requireUrl(values.linkedin), email: crmText(values.email, 254),
    channelUrl: requireUrl(values.channelUrl, true), sourceUrl: requireUrl(values.sourceUrl),
    phone: crmText(values.phone, 100), level: crmText(values.level, 120), area: crmText(values.area, 160),
    service: crmText(values.service, 240), message: crmText(values.message, 12000),
    approach: crmText(values.approach, 5000), channel: crmText(values.channel, 3000),
    channelType: crmText(values.channelType, 240), source: crmText(values.source, 1000)
  };
  if (incoming.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(incoming.email)) {
    throw crmError('Informe um e-mail profissional válido.');
  }
  if (account.contacts.some((item) => item !== contact && crmContactMatch(item, incoming))) {
    throw crmError('Esse contato já está cadastrado nesta empresa.', 409);
  }
  if (contact) Object.assign(contact, incoming);
  else account.contacts.push({ id: randomUUID(), ...incoming });
  historyEvent(account, actor, 'Cadastro', (contact ? 'Contato atualizado: ' : 'Contato incluído: ') + name + '.');
}

function saveKit(account, values, actor) {
  const status = values.status;
  const feedback = crmText(values.feedback, 5000);
  if (!crm.kitStatuses.includes(status)) throw crmError('Selecione a situação do kit.');
  if (status === 'Ajustar' && !feedback) throw crmError('Descreva o ajuste solicitado.');
  account.kit = {
    title: crmText(values.title, 160) || 'Kit comercial',
    status, feedback, brief: crmText(values.brief, 6000), questions: crmText(values.questions, 6000),
    link: requireUrl(values.link), files: account.kit?.files ?? []
  };
  historyEvent(account, actor, 'Revisão de material', status + (feedback ? '. ' + feedback : '.'));
}

export function addCrmKitFile(account, file, actor) {
  account.kit ??= { title: 'Kit comercial', status: 'Em validação', feedback: '', brief: '', questions: '', link: '', files: [] };
  account.kit.files.unshift(file);
  account.kit.status = 'Em validação';
  historyEvent(account, actor, 'Material anexado', file.name);
}

function saveBulletin(db, values, actor) {
  const title = crmText(values.title, 220);
  const date = crmDate(values.date, 'data do boletim', { required: true, max: crm.today() });
  if (!title) throw crmError('Informe o título do boletim.');
  const accountIds = [...new Set(Array.isArray(values.accountIds) ? values.accountIds : [])];
  const validAccounts = new Set(db.accounts.map((account) => account.id));
  if (!accountIds.length || accountIds.some((id) => !validAccounts.has(id))) throw crmError('Selecione as contas do boletim.');
  const previous = values.id ? db.bulletins.find((item) => item.id === values.id) : null;
  if (values.id && !previous) throw crmError('Boletim não encontrado.', 404);
  const record = {
    title, date, accountIds, url: requireUrl(values.url), summary: crmText(values.summary, 6000),
    author: actor.name || actor.email || 'Equipe Alcateia'
  };
  if (previous) Object.assign(previous, record);
  else db.bulletins.push({ id: randomUUID(), ...record });
}

function saveSettings(db, values) {
  const start = crmDate(values.start, 'início do ciclo');
  const end = crmDate(values.end, 'fim do ciclo');
  dateRange(start, end);
  const goals = {};
  for (const [key, label] of crm.goalMetrics) {
    const target = amountValue(values.goals?.[key], label, 100000);
    if (target === null) continue;
    if (!Number.isInteger(target)) throw crmError('Informe uma quantidade inteira para ' + label + '.');
    goals[key] = target;
  }
  db.settings = { name: crmText(values.name, 180), start, end, goals };
}

export function applyCrmAction(db, payload, actor) {
  const { action, values, accountId } = payload;
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw crmError('Dados do formulário inválidos.');
  if (action === 'bulletin') return saveBulletin(db, values, actor);
  if (action === 'settings') return saveSettings(db, values);
  const account = db.accounts.find((item) => item.id === accountId);
  if (action === 'account' && !accountId) {
    const created = newCrmAccount({}, actor.name || '');
    editAccount(db, created, values, actor);
    return created.id;
  }
  if (!account) throw crmError('Conta não encontrada.', 404);
  if (action === 'account') editAccount(db, account, values, actor);
  else if (action === 'pipeline') editPipeline(account, values, actor);
  else if (action === 'contact') saveContact(account, values, actor);
  else if (action === 'kit') saveKit(account, values, actor);
  else throw crmError('Operação do CRM inválida.', 400);
  return account.id;
}
