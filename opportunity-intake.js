import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { compileIntakeRequirements, compareIntakeCurriculum, INTAKE_MATCH_VERSION } from './intake-matching.js';
import { applySeniority } from './intake-seniority.js';
import { normalizePlace, locationEligibility, normalizeWorkModel } from './intake-location.js';
import { INTERNAL_NOTIFICATION_EMAILS, INTERNAL_NOTIFICATION_RECIPIENTS } from './internal-notifications.js';
export const INTAKE_SENDER = 'poolterceiros@deloitte.com';
export const DTT_REVIEWER_EMAILS = INTERNAL_NOTIFICATION_EMAILS;
const DTT_INBOX_INTERVAL_MS = 15 * 60 * 1000;
const DTT_REMINDER_INTERVAL_MS = 6 * 60 * 60 * 1000;
import { normalizeSelectedCandidate, normalizeCandidateMovement } from './db.js';

const runtimeScope = { collections: ['intakeRuntime'], skipSearchResults: true };

const norm = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (message, statusCode = 422) => { throw Object.assign(new Error(message), { statusCode }); };
export const INTAKE_FIELDS = ['requestId', 'profile', 'seniority', 'quantity', 'workModel', 'city', 'state', 'start', 'duration', 'language', 'minimumYears', 'coreSkill', 'mandatorySkills', 'requirements', 'desirable', 'instructions', 'model', 'contractType', 'observation'];
export const requestIdFromSubject = subject => String(subject || '').match(/\bvaga\s*[:#-]?\s*(\d+)\b/i)?.[1] || '';
export const requestLabelFromSubject = subject => String(subject || '').match(/\bvaga\s*[:#-]?\s*(\d+\b[^\r\n]*)/i)?.[1]?.trim() || '';
const requestNumber = value => String(value || '').match(/^\s*(\d+)\b/)?.[1] || '';
export function normalizeStart(value) {
  const text = String(value || '').trim();
  let match = text.match(/^(\d{1,2})[/-](\d{4})$/);
  if (match && Number(match[1]) >= 1 && Number(match[1]) <= 12) return `${match[1].padStart(2, '0')}/${match[2]}`;
  match = text.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (match && Number(match[2]) >= 1 && Number(match[2]) <= 12) return `${match[2]}/${match[1]}`;
  match = text.match(/^\d{1,2}\/(\d{1,2})\/(\d{4})$/);
  if (match && Number(match[1]) >= 1 && Number(match[1]) <= 12) return `${match[1].padStart(2, '0')}/${match[2]}`;
  return text;
}

export function extractIntake(email) {
  const body = String(email.body || '').trim();
  const lines = body.split(/\r?\n/).map(line => line.trim());
  const field = label => lines.find(line => label.test(norm(line.split(':')[0])))?.split(':').slice(1).join(':').trim() || '';
  const section = (start, end) => {
    const a = lines.findIndex(line => start.test(norm(line)));
    if (a < 0) return '';
    const b = lines.findIndex((line, i) => i > a && end?.test(norm(line)));
    return [lines[a].split(':').slice(1).join(':'), ...lines.slice(a + 1, b < 0 ? undefined : b)].join('\n').trim();
  };
  const profile = String(email.subject || '').match(/\bvaga\s*[:#-]?\s*\d+\s*[-–—]\s*(.+)/i)?.[1]?.trim() || field(/^vaga$|^perfil$/) || '';
  const requirements = section(/^conhecimentos? tecnicos? requeridos?/, /^conhecimentos? tecnicos? desejave(?:l|is)|^atenciosamente|^importante recebermos|^- importante recebermos/);
  const requestId = requestLabelFromSubject(email.subject);
  const fields = {
    requestId, profile, seniority: field(/^senioridade$/), quantity: field(/^quantidade$/).match(/\d+/)?.[0] || '',
    workModel: ({ presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido' })[norm(field(/^modelo de trabalho$/))] || field(/^modelo de trabalho$/),
    city: field(/^local da vaga \(cidade\)$|^cidade$/), state: field(/^local da vaga \(estado\)$|^estado$/),
    start: field(/^inicio$/), duration: field(/^prazo$|^duracao$/),
    language: field(/^idioma$/), minimumYears: requirements.match(/m[ií]nimo\s*(?:de\s*)?(\d+)\s*anos/i)?.[1] || '',
    coreSkill: profile,
    mandatorySkills: requirements.match(/subm[oó]dulos\s+([^\n.]+)/i)?.[1] || '',
    requirements, desirable: [section(/^conhecimentos? tecnicos? desejave(?:l|is)/), ...lines.filter(line => /diferencial/i.test(line) && /agile/i.test(line))].filter(Boolean).join('\n'),
    instructions: lines.filter(line => /logos|identifique a consultoria|resumo da entrevista/i.test(line)).join('\n'),
    model: '', contractType: '', observation: ''
  };
  const seniorityAssessment = applySeniority(fields, null, null, Boolean(fields.seniority));
  return { ...cleanIntakeFields(fields), seniorityAssessment };
}

export function cleanIntakeFields(input = {}, referenceDate = new Date().toISOString()) {
  const fields = Object.fromEntries(INTAKE_FIELDS.map(key => [key, String(input[key] ?? '').trim().slice(0, 20000)]));
  const originalModel = fields.workModel;
  fields.workModel = normalizeWorkModel(originalModel);
  if (originalModel && originalModel !== fields.workModel) {
    const note = `Modelo de trabalho no e-mail: ${originalModel}`;
    if (!fields.observation.includes(note)) fields.observation = [fields.observation, note].filter(Boolean).join('\n');
  }
  Object.assign(fields, normalizePlace(fields.city, fields.state));
  if (/^imediat[oa]$/i.test(fields.start)) {
    const original = fields.start;
    const date = new Date(referenceDate);
    if (!Number.isNaN(date.getTime())) {
      fields.start = new Intl.DateTimeFormat('pt-BR',{month:'2-digit',year:'numeric',timeZone:'America/Fortaleza'}).format(date);
      const note = 'Início no e-mail: ' + original + '. Mês de referência do recebimento: ' + fields.start + '; confirmar disponibilidade.';
      if (!fields.observation.includes(note)) fields.observation = [fields.observation,note].filter(Boolean).join('\n');
    }
  }
  fields.start = normalizeStart(fields.start);
  return fields;
}

export function intakeWarnings(f) {
  const labels = { profile: 'Nome da vaga não informado', coreSkill: 'Skill da vaga não informada' };
  const warnings = Object.entries(labels).filter(([key]) => !f[key]).map(([, text]) => text);
  if (/^[A-Z]{2}$/i.test(f.city)) warnings.push('Cidade abreviada: confirmar o município (não presumir a cidade).');
  if (/\bFA-(GL|AR|AP|AA)\b/i.test(f.mandatorySkills + '\n' + f.requirements)) warnings.push('Nomenclatura FA-GL/AR/AP/AA preservada. Confirme se corresponde a FI-GL/AR/AP/AA antes de avaliar a aderência.');
  if (f.start && !/^(0[1-9]|1[0-2])\/\d{4}$/.test(f.start)) warnings.push('Início inválido: informar MM/AAAA.');
  return warnings;
}

function intakeJobDescription(f) {
  return `${f.requirements}\n\nDesejáveis:\n${f.desirable}\n\nLocal: ${norm(f.workModel) === 'remoto' ? 'Remoto — sem restrição de cidade/estado' : [f.city, f.state].filter(Boolean).join('/')}\nSenioridade: ${f.seniority || 'A confirmar'}\nIdioma: ${f.language}\nInício: ${f.start}\nDuração: ${f.duration}`;
}

function intakeObservation(f) {
  return `${f.instructions}\n${f.observation}`.trim();
}

const INTAKE_FIELD_LABELS = {
  requestId: 'Identificação', profile: 'Nome da vaga', seniority: 'Senioridade', quantity: 'Quantidade',
  workModel: 'Modelo de trabalho', city: 'Cidade', state: 'Estado', start: 'Início', duration: 'Duração',
  language: 'Idioma', minimumYears: 'Experiência mínima', coreSkill: 'Skill da vaga', mandatorySkills: 'Skills obrigatórias',
  requirements: 'Requisitos', desirable: 'Diferenciais', instructions: 'Orientações', model: 'Modelo da oportunidade',
  contractType: 'Tipo de contratação', observation: 'Observações'
};

function mergeNewIntakeInformation(current, incoming) {
  const next = { ...current }, changes = [];
  for (const key of INTAKE_FIELDS) {
    const value = String(incoming[key] ?? '').trim();
    if (key === 'coreSkill' && value === String(incoming.profile || '').trim() && String(current.coreSkill || '').trim()) continue;
    if (!value || value === String(current[key] ?? '').trim()) continue;
    changes.push({ field: key, label: INTAKE_FIELD_LABELS[key] || key, before: String(current[key] ?? ''), after: value });
    next[key] = value;
  }
  return { fields: cleanIntakeFields(next), changes };
}

function updateOpportunityFromIntake(opportunity, fields, updatedAt) {
  Object.assign(opportunity, {
    opportunity: fields.profile,
    clientOpportunityCode: requestNumber(fields.requestId),
    model: fields.model || 'Alocação',
    contractType: fields.contractType,
    workModel: fields.workModel,
    quantity: fields.quantity ? Number(fields.quantity) : 0,
    jobDescription: intakeJobDescription(fields),
    observation: intakeObservation(fields),
    intakeDetails: fields,
    updatedAt
  });
}

export function matchIntakeCandidates(curriculums, f) {
  const plan = compileIntakeRequirements(f), seen = new Set();
  return curriculums.flatMap(cv => {
    const id = String(cv.id_controle || cv.id || '');
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const result = compareIntakeCurriculum(cv, f, plan);
    if (!result) return [];
    const blocked = !result.location.allowed || [cv.blackflag, cv.blacklist].some(v => v === true || ['true', 'sim', '1'].includes(String(v).toLowerCase()));
    return [{ id, name: cv.nome || cv.name || id, ...result, blocked }];
  }).sort((a, b) => Number(b.location.allowed) - Number(a.location.allowed) || b.rankingScore - a.rankingScore || a.name.localeCompare(b.name, 'pt-BR'));
}

function dttClient(db) {
  const exact = db.clients.filter(c => ['dtt', 'deloitte'].includes(norm(c.customerName || c.name)));
  const matches = exact.length ? exact : db.clients.filter(c => /\bdtt\b|deloitte/.test(norm(c.customerName || c.name)) && !/demo|demonstracao/.test(norm(c.customerName || c.name)));
  if (matches.length !== 1) fail('É necessário identificar um único cliente DTT na base local.');
  return matches[0];
}
const fingerprint = email => hash(norm(email.body).replace(/\s+/g, ' '));
const emailKey = email => hash(`${norm(email.mailbox)}|${norm(email.messageId) || `${norm(email.sender)}|${fingerprint(email)}`}`);
function duplicateOpportunity(db, draft, fields) {
  return db.opportunities.find(o => o.clientId === draft.clientId && (
    (fields.requestId && requestNumber(o.clientOpportunityCode) === requestNumber(fields.requestId)) ||
    ((!fields.requestId || !o.clientOpportunityCode || requestNumber(fields.requestId) === requestNumber(o.clientOpportunityCode)) &&
      ((draft.emailKey && o.intakeSource?.emailKey === draft.emailKey) || (draft.bodyHash && o.intakeSource?.bodyHash === draft.bodyHash)))
  ));
}

// One serialized read/modify/atomic replace, so opportunity, links and audit commit together.
export function createIntakeStore(file, { baseUrl = 'http://127.0.0.1:3010', adapter, simulated = true } = {}) {
  const origin = new URL(baseUrl);
  if (simulated ? origin.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(origin.hostname) : origin.protocol !== 'https:' || !adapter) fail('Use endereço LOCAL para simulação; produção exige HTTPS e armazenamento transacional.');
  if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') fail('Endereço base inválido.');
  const read = (id) => adapter ? (id && adapter.readDraft ? adapter.readDraft(id) : adapter.read()) : fs.readFile(file, 'utf8').then(JSON.parse);
  const reviewLink = id => `${origin.origin}/?view=opportunityIntake&request=${encodeURIComponent(id)}`;
  let queue = Promise.resolve();
  const transaction = (operation, scope) => {
    if (adapter) return adapter.transaction(operation, scope);
    const run = queue.then(async () => {
      const db = JSON.parse(await fs.readFile(file, 'utf8'));
      db.opportunityIntakes ||= [];
      db.selectedCandidates ||= [];
      db.candidateMovements ||= [];
      const result = await operation(db);
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await fs.writeFile(temporary, JSON.stringify(db, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
        await fs.rename(temporary, file);
      } finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
      return result;
    });
    queue = run.catch(() => {});
    return run;
  };
  const find = (db, id) => {
    const draft = db.opportunityIntakes.find(d => d.id === id) || fail('Solicitação não encontrada.', 404);
    // Legacy drafts must follow the same normalization as newly received emails.
    draft.fields = cleanIntakeFields(draft.fields, draft.createdAt);
    return draft;
  };
  const prepareSearch = async (db, draft, prepared) => {
    if(adapter?.searchCandidates && !prepared) fail('Pesquisa deve ser preparada antes da transação.',409);
    const search = prepared || {candidates:matchIntakeCandidates(db.curriculums || [], draft.fields),totalEvaluated:(db.curriculums || []).length};
    const {candidates} = search;
    const valid = new Set(candidates.filter(c => !c.blocked).map(c => c.id));
    const removedIds = (draft.selectedIds || []).filter(id => !valid.has(id));
    draft.selectedIds = (draft.selectedIds || []).filter(id => valid.has(id));
    draft.search = { version: INTAKE_MATCH_VERSION, candidates, totalEvaluated: search.totalEvaluated, searchedAt: new Date().toISOString(), fieldsHash: hash(JSON.stringify(draft.fields)) };
    return removedIds;
  };
  const view = (db, draft) => ({
    draft: { ...draft, search: draft.search ? { searchedAt: draft.search.searchedAt, totalEvaluated: draft.search.totalEvaluated } : null },
    candidates: (draft.search?.candidates || []).map(candidate => {
      const cv = (db.curriculums || []).find(c => String(c.id_controle || c.id) === candidate.id);
      const location = locationEligibility(cv || {}, draft.fields);
      const blocked = !cv || !location.allowed || [cv.blackflag, cv.blacklist].some(v => v === true || ['true', 'sim', '1'].includes(String(v).toLowerCase()));
      return { ...candidate, location, blocked, contact: { telefone: cv?.telefone || '' } };
    }), warnings: intakeWarnings(draft.fields),
    totalEvaluated: draft.search?.totalEvaluated || 0,
    searchReady: draft.search?.version === INTAKE_MATCH_VERSION,
    searchOutdated: Boolean(draft.search && draft.search.fieldsHash !== hash(JSON.stringify(draft.fields))),
    duplicateOpportunity: draft.status === 'pending' ? duplicateOpportunity(db, draft, draft.fields) || null : null,
    reviewLink: reviewLink(draft.id)
  });
  return {
    activate(now, user) {
      return transaction(db => {
        dttClient(db);
        for(const address of ['gerson@alcateiaconsulting.com.br','bruno@alcateiaconsulting.com.br']) if(!(db.users || []).some(u=>norm(u.email)===address && u.active!==false))fail('Revisor não cadastrado ou inativo: '+address);
        db.intakeRuntime ||= [];
        let runtime=db.intakeRuntime.find(r=>r.id==='hourly');
        if(!runtime){runtime={id:'hourly',checkpoint:now,activatedAt:now};db.intakeRuntime.push(runtime);}
        Object.assign(runtime,{enabled:true,activatedBy:user.id});return runtime;
      }, { collections: ['clients', 'users', 'intakeRuntime'], skipSearchResults: true });
    },
    schedulerStatus() { return adapter?.readRuntime ? adapter.readRuntime() : read().then(db => (db.intakeRuntime || []).find(r => r.id === 'hourly') || null); },
    scheduleCycle(user, lookbackDays=45, force=false) {
      return transaction(db => {
        const runtime=(db.intakeRuntime || []).find(r=>r.id==='hourly');
        if(!runtime?.enabled) fail('A rotina DTT ainda não foi ativada.',409);
        if(!force && runtime.status==='running' && runtime.leaseUntil && Date.parse(runtime.leaseUntil)>Date.now()) fail('A rotina DTT já está em execução.',409);
        runtime.status='manual_scheduled';
        runtime.leaseUntil=null;
        runtime.manualRequestedAt=new Date().toISOString();
        runtime.manualRequestedBy=user.id;
        const rewindTo=new Date(Date.now()-Math.max(1,Math.min(90,Number(lookbackDays)||45))*86400000).toISOString();
        runtime.checkpoint=rewindTo;
        runtime.activatedAt=rewindTo;
        delete runtime.lastStartedAt;
        return runtime;
      }, runtimeScope);
    },
    retryFailedCycle() {
      return transaction(db => {
        const runtime=(db.intakeRuntime || []).find(r=>r.id==='hourly');
        if(!runtime?.enabled || runtime.status!=='error') fail('Somente uma execução encerrada com erro pode ser retomada.',409);
        runtime.status='retry_scheduled';runtime.leaseUntil=null;delete runtime.lastStartedAt;
        return runtime;
      }, runtimeScope);
    },
    claimCycle(now, owner, startAt) {
      return transaction(db => {
        db.intakeRuntime ||= [];
        let runtime = db.intakeRuntime.find(r => r.id === 'hourly');
        if (!runtime) { runtime = { id: 'hourly', checkpoint: startAt || now, activatedAt: now }; db.intakeRuntime.push(runtime); }
        if ((runtime.leaseUntil && Date.parse(runtime.leaseUntil) > Date.parse(now)) || (runtime.lastStartedAt && Date.parse(now) - Date.parse(runtime.lastStartedAt) < DTT_INBOX_INTERVAL_MS)) return null;
        Object.assign(runtime, { owner, lastStartedAt: now, leaseUntil: new Date(Date.parse(now) + 10 * 60000).toISOString(), status: 'running' });
        return { ...runtime };
      }, runtimeScope);
    },
    finishCycle(owner, now, checkpoint, error = '') {
      return transaction(db => {
        const runtime = (db.intakeRuntime || []).find(r => r.id === 'hourly' && r.owner === owner);
        if (!runtime) return;
        if (checkpoint) runtime.checkpoint = checkpoint;
        Object.assign(runtime, { status: error ? 'error' : 'finished', lastFinishedAt: now, error, leaseUntil: now });
      }, runtimeScope);
    },
    claimReminder(draftId, to, now, owner, refreshRevision, manualReason = '') {
      return transaction(db => {
        const draft = find(db, draftId);
        if (draft.status !== 'pending' || duplicateOpportunity(db, draft, draft.fields)) return null;
        if (!DTT_REVIEWER_EMAILS.includes(to)) fail('Destinatário fora da revisão.');
        db.intakeNotifications ||= [];
        const prior = db.intakeNotifications.filter(n => n.draftId === draftId && n.to === to && n.attempt).sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (manualReason) {
          if (db.intakeNotifications.some(n => n.draftId === draftId && n.to === to && n.manualReason === manualReason)) return null;
          if (prior?.status === 'sending' && Date.parse(now)-Date.parse(prior.createdAt)<DTT_REMINDER_INTERVAL_MS) return null;
        } else if (refreshRevision !== undefined) {
          if (draft.revision !== refreshRevision || !draft.audit.some(a => a.action === 'search_refreshed' && a.revision === refreshRevision)) fail('Revisão alterada ou sem pesquisa atualizada.',409);
          if (db.intakeNotifications.some(n => n.draftId === draftId && n.to === to && n.refreshRevision === refreshRevision)) return null;
          if (prior?.status === 'sending' && Date.parse(now)-Date.parse(prior.createdAt)<DTT_REMINDER_INTERVAL_MS) return null;
        } else if (prior && Date.parse(now) - Date.parse(prior.createdAt) < DTT_REMINDER_INTERVAL_MS) return null;
        const entry = { id: randomUUID(), draftId, to, owner, refreshRevision, manualReason, type: 'dtt_opportunity_review', attempt: true, status: 'sending', createdAt: now, sentAt: null, link: reviewLink(draftId), opportunityName: draft.fields.requestId || draft.fields.profile, opportunityCode: requestNumber(draft.fields.requestId), simulated };
        db.intakeNotifications.push(entry);
        return { ...entry, subject: `Alcateia | Revisão pendente DTT: ${entry.opportunityName}`, text: `Uma oportunidade DTT aguarda confirmação do Gerson ou do Bruno:\n${entry.opportunityName}\n\nConfira os dados e os candidatos já pesquisados:\n${entry.link}\n\nO acesso exige login. Os avisos são enviados a Gerson, Bruno, Emerson Viana e Luiz Cesar a cada 6 horas e encerrados imediatamente quando Gerson ou Bruno confirmar e salvar a oportunidade, ou quando a solicitação for cancelada.` };
      }, { draftId, collections: ['opportunityIntakes', 'opportunities', 'intakeNotifications'], skipSearchResults: true });
    },
    finishReminder(id, owner, status, now, error = '') {
      return transaction(db => {
        const entry = (db.intakeNotifications || []).find(n => n.id === id && n.owner === owner);
        if (!entry) fail('Tentativa de envio não encontrada.');
        Object.assign(entry, { status, sentAt: status === 'sent' ? now : null, finishedAt: now, error });
        return entry;
      }, { collections: ['intakeNotifications'], notificationFilter: { id }, skipSearchResults: true });
    },
    claimUpdateNotifications(owner, now) {
      return transaction(db => {
        const rows = (db.intakeNotifications || []).filter(entry => entry.type === 'dtt_opportunity_updated' && ['queued', 'failed'].includes(entry.status)).slice(0, 20);
        for (const entry of rows) Object.assign(entry, { status: 'sending', owner, lastAttemptAt: now });
        return rows.map(entry => ({ ...entry }));
      }, { collections: ['intakeNotifications'], notificationFilter: { type: 'dtt_opportunity_updated', status: { $in: ['queued', 'failed'] } }, skipSearchResults: true });
    },
    upgradePending() {
      return transaction(async db => {
        let updated = 0;
        for (const draft of db.opportunityIntakes.filter(d => d.status === 'pending' && (d.search?.version !== INTAKE_MATCH_VERSION || !d.subjectLabelVersion))) {
          const before = draft.fields;
          draft.fields = cleanIntakeFields(before);
          draft.fields.requestId = requestLabelFromSubject(draft.email.subject);
          draft.subjectLabelVersion = 1;
          draft.seniorityAssessment = applySeniority(draft.fields, draft.seniorityAssessment, before);
          draft.email.sender = INTAKE_SENDER;
          const removedIds = await prepareSearch(db, draft);
          draft.revision++;
          draft.audit.push({ action: 'matching_rules_updated', version: INTAKE_MATCH_VERSION, at: new Date().toISOString(), removedIds });
          updated++;
        }
        return { updated, version: INTAKE_MATCH_VERSION };
      });
    },
    changePassword(userId, previousHash, newHash) {
      return transaction(db => {
        const user = (db.users || []).find(u => u.id === userId && u.active !== false);
        if (!user || user.passwordHash !== previousHash) fail('A senha foi alterada em outra sessão. Entre novamente.', 409);
        user.passwordHash = newHash;
        user.mustChangePassword = false;
        user.passwordChangedAt = new Date().toISOString();
        return { ok: true };
      });
    },
    async list() { await queue; const db = adapter?.readSummary ? await adapter.readSummary() : await read(); return (db.opportunityIntakes || []).map(({ search, ...draft }) => ({ ...draft, searchReady: !!search, reviewLink: reviewLink(draft.id) })); },
    async pendingReminderIds() {
      await queue;
      const drafts = adapter?.readPendingReminders
        ? await adapter.readPendingReminders()
        : (await read()).opportunityIntakes || [];
      return drafts.filter(draft => draft.status === 'pending' && draft.receivedAt).map(draft => draft.id);
    },
    async reminderDraft(id) {
      await queue;
      if (adapter?.readReminderDraft) return adapter.readReminderDraft(id);
      return (await read()).opportunityIntakes?.find(draft => draft.id === id);
    },
    async get(id) { await queue; const db = await read(id); db.opportunityIntakes ||= []; return view(db, find(db, id)); },
    async notifications() { await queue; const db = await read(); return db.intakeNotifications || []; },
    async receive(email, user) {
      if (!String(email.subject || '').trim()) fail('O recebimento exige assunto no padrão SOLICITAÇÃO DE COTAÇÃO -.');
      const result = await this.create(email, user);
      const searchFieldsHash=hash(JSON.stringify(result.draft.fields));
      const recoveredSearch=adapter?.searchCandidates && result.draft.status==='pending' && !result.draft.search
        ? await adapter.searchCandidates(result.draft.fields) : undefined;
      return transaction(async db => {
        const draft = find(db, result.draft.id);
        db.intakeNotifications ||= [];
        // Resends never overwrite another review or generate another invitation.
        if (draft.status === 'pending' && !draft.search) {
          if(recoveredSearch && hash(JSON.stringify(draft.fields))!==searchFieldsHash) fail('Solicitação alterada durante a pesquisa; tente novamente.',409);
          await prepareSearch(db, draft, recoveredSearch);
        }
        if (draft.status === 'pending' && !draft.receivedAt) {
          const recipients = INTERNAL_NOTIFICATION_RECIPIENTS;
          draft.receivedAt = new Date().toISOString();
          draft.reviewRecipients = recipients;
          draft.audit.push({ action: 'received_and_searched', at: draft.receivedAt, userId: user.id, candidateCount: draft.search.candidates.length, simulated });
          for (const recipient of recipients) {
            if (db.intakeNotifications.some(n => n.draftId === draft.id && n.to === recipient.email)) continue;
            db.intakeNotifications.push({
              id: randomUUID(), draftId: draft.id, to: recipient.email, recipientName: recipient.name,
              subject: `Alcateia | DTT — revisão de oportunidade: ${draft.fields.profile || 'Perfil a conferir'}`,
              text: `Olá, ${recipient.name}.\n\nUma solicitação DTT está disponível para revisão: ${draft.fields.profile || 'Perfil a conferir'}.\nA pesquisa no banco de talentos foi concluída: ${draft.search.candidates.length} profissionais com evidências relacionadas, sujeitos à conferência.\n\nAcesse os dados da oportunidade e marque os profissionais que deseja selecionar:\n${reviewLink(draft.id)}\n\nA oportunidade só será cadastrada após Confirmar. O acesso exige login no sistema.\n\nPRÉVIA LOCAL — mensagem não enviada.`,
              link: reviewLink(draft.id), status: simulated ? 'simulated' : 'queued', simulated, createdAt: draft.receivedAt, sentAt: null
            });
          }
          if(!simulated) for(const n of db.intakeNotifications.filter(n=>n.draftId===draft.id)) n.text=n.text.replace('\n\nPRÉVIA LOCAL — mensagem não enviada.','');
        }
        return { ...view(db, draft), duplicate: result.duplicate, changed: result.changed || false, updateChanges: result.updateChanges || [], notifications: db.intakeNotifications.filter(n => n.draftId === draft.id), simulated };
      }, { draftId: result.draft.id, collections: ['opportunityIntakes', 'opportunities', 'intakeNotifications'] });
    },
    async create(email, user) {
      const extracted=extractIntake(email), fields=cleanIntakeFields(extracted);
      const key=emailKey(email), bodyHash=fingerprint(email);
      const matchesEmail = (draft, clientId) => draft.clientId === clientId && (
        (email.messageId && draft.emailKey === key) ||
        (fields.requestId && requestNumber(draft.fields.requestId) === requestNumber(fields.requestId)) ||
        ((!fields.requestId || !draft.fields.requestId) && (draft.emailKey === key || draft.bodyHash === bodyHash))
      );
      let prepared;
      let searchDraftId;
      if (adapter?.searchCandidates) {
        const snapshot = adapter.readForReceipt ? await adapter.readForReceipt() : await read();
        const { id: clientId } = dttClient(snapshot);
        const existing = (snapshot.opportunityIntakes || []).find(draft => matchesEmail(draft, clientId));
        searchDraftId = existing?.id || '';
        // Search before starting the Mongo transaction; deduplication is checked again inside.
        if (!existing && !duplicateOpportunity(snapshot, {clientId,emailKey:key,bodyHash}, fields)) prepared = await adapter.searchCandidates(fields);
      }
      return transaction(async db => {
        if (norm(email.mailbox) !== 'gerson@alcateiaconsulting.com.br' || !/^pool[^@]*@deloitte\.com(?:\.br)?$/i.test(String(email.sender || '').trim())) fail('Caixa ou remetente fora da regra DTT.');
        if (email.subject && !/solicitacao de cotacao[\s\S]*\bvaga\b/i.test(norm(email.subject))) fail('Assunto fora da regra de solicitação de cotação com identificação da vaga.');
        if (!String(email.body || '').trim() || String(email.body).length > 100000) fail('Informe o corpo do e-mail (até 100 mil caracteres).');
        const client = dttClient(db);
        const existing = db.opportunityIntakes.find(draft => matchesEmail(draft, client.id));
        if (existing) {
          const contentChanged = existing.bodyHash !== bodyHash;
          if (!contentChanged || existing.status !== 'confirmed') return { draft: existing, duplicate: true, changed: contentChanged, warnings: intakeWarnings(existing.fields) };
          const merged = mergeNewIntakeInformation(existing.fields, fields);
          if (!merged.changes.length) return { draft: existing, duplicate: true, changed: false, updateChanges: [], warnings: intakeWarnings(existing.fields) };
          const opportunity = db.opportunities.find(item => item.id === existing.opportunityId) || fail('A oportunidade vinculada à solicitação DTT não foi encontrada.', 409);
          const updatedAt = new Date().toISOString();
          existing.fields = merged.fields;
          existing.emailKey = key;
          existing.bodyHash = bodyHash;
          existing.email = { mailbox: email.mailbox, sender: String(email.sender || INTAKE_SENDER), subject: String(email.subject || ''), messageId: String(email.messageId || ''), body: email.body };
          existing.revision++;
          existing.updatedAt = updatedAt;
          existing.audit.push({ action: 'existing_opportunity_updated_from_email', userId: user.id, at: updatedAt, opportunityId: opportunity.id, changes: merged.changes });
          updateOpportunityFromIntake(opportunity, merged.fields, updatedAt);
          db.intakeNotifications ||= [];
          const changeText = merged.changes.map(change => `- ${change.label}: ${change.before || '(vazio)'} → ${change.after}`).join('\n');
          for (const address of DTT_REVIEWER_EMAILS) {
            const noticeKey = hash(`${existing.id}|${bodyHash}|${address}`);
            if (db.intakeNotifications.some(entry => entry.noticeKey === noticeKey)) continue;
            db.intakeNotifications.push({
              id: randomUUID(), noticeKey, draftId: existing.id, opportunityId: opportunity.id, to: address,
              type: 'dtt_opportunity_updated', status: simulated ? 'simulated' : 'queued', simulated, createdAt: updatedAt, sentAt: null,
              subject: `Alcateia | Oportunidade DTT atualizada: ${existing.fields.requestId || existing.fields.profile}`,
              text: `A oportunidade DTT existente recebeu novas informações e foi atualizada sem duplicação.\n\nVaga: ${existing.fields.requestId || existing.fields.profile}\nCliente: DTT\n\nAlterações:\n${changeText}\n\nAcesse a oportunidade:\n${reviewLink(existing.id)}`,
              link: reviewLink(existing.id), changes: merged.changes
            });
          }
          return { draft: existing, duplicate: true, changed: true, updateChanges: merged.changes, warnings: intakeWarnings(existing.fields) };
        }
        const draft = { id: randomUUID(), clientId: client.id, clientName: client.customerName || client.name, emailKey: key, bodyHash, email: { mailbox: email.mailbox, sender: String(email.sender || INTAKE_SENDER), subject: String(email.subject || ''), messageId: String(email.messageId || ''), body: email.body }, fields, seniorityAssessment: extracted.seniorityAssessment, status: 'pending', subjectLabelVersion: 1, revision: 1, selectedIds: [], createdAt: new Date().toISOString(), createdBy: user.id, audit: [] };
        const duplicate = duplicateOpportunity(db, draft, fields);
        if (duplicate) { draft.status = 'duplicate'; draft.opportunityId = duplicate.id; }
        if (draft.status === 'pending') await prepareSearch(db, draft, prepared);
        db.opportunityIntakes.push(draft);
        return { draft, duplicate: !!duplicate, warnings: intakeWarnings(fields) };
      }, { collections: ['clients', 'opportunities', 'opportunityIntakes', 'intakeNotifications'], searchDraftId });
    },
    async refreshSearch(id, revision, user, historicalSearch) {
      await queue;
      const snapshot = await read(id), before = find(snapshot, id);
      if (before.status !== 'pending' || before.revision !== Number(revision)) fail('Solicitação alterada ou encerrada. Atualize antes de pesquisar.',409);
      const fields = cleanIntakeFields(before.fields, before.receivedAt || before.createdAt);
      // Stream CVs before opening the short write transaction.
      const prepared = historicalSearch || (adapter?.searchCandidates ? await adapter.searchCandidates(fields) : undefined);
      return transaction(async db => {
        const draft = find(db,id);
        if (draft.status !== 'pending' || draft.revision !== Number(revision)) fail('Solicitação alterada durante a pesquisa. Atualize antes de tentar novamente.',409);
        draft.fields = fields;
        const removedIds = await prepareSearch(db,draft,prepared);
        draft.revision++;
        draft.updatedAt = new Date().toISOString();
        draft.audit.push({action:'search_refreshed',revision:draft.revision,userId:user.id,at:draft.updatedAt,version:INTAKE_MATCH_VERSION,removedIds});
        return {...view(db,draft),removedIds};
      }, {draftId:id});
    },
    review(id, fields, revision, user) {
      return transaction(db => {
        const draft = find(db, id);
        if (!['pending', 'confirmed'].includes(draft.status)) fail('Solicitação cancelada ou duplicada; não é possível editar.', 409);
        if (Number(revision) !== draft.revision) fail('A solicitação mudou em outra tela. Reabra antes de salvar.', 409);
        const previousFields = draft.fields;
        draft.fields = cleanIntakeFields(fields);
        draft.seniorityAssessment = applySeniority(draft.fields, draft.seniorityAssessment, previousFields);
        if (draft.fields.model && !['Alocação','Hunting','Projeto','Consultoria'].includes(draft.fields.model)) fail('Modelo da oportunidade inválido.');
        if (!['Presencial','Remoto','Híbrido',''].includes(draft.fields.workModel)) fail('Modelo de trabalho inválido.');
        if (draft.fields.quantity && (!Number.isInteger(Number(draft.fields.quantity)) || Number(draft.fields.quantity)<1)) fail('Quantidade deve ser um número inteiro maior que zero.');
        if (draft.fields.start && !/^(0[1-9]|1[0-2])\/\d{4}$/.test(draft.fields.start)) fail('Início deve estar no formato MM/AAAA, com mês válido.');
        if (draft.fields.requestId && !/^\d+\b[^\r\n]*$/.test(draft.fields.requestId)) fail('A identificação deve iniciar pela numeração da vaga, seguida do título.');
        draft.revision++;
        draft.updatedAt = new Date().toISOString();
        if (draft.status === 'confirmed') {
          const opportunity = db.opportunities.find(item => item.id === draft.opportunityId) || fail('A oportunidade vinculada não foi encontrada.', 409);
          updateOpportunityFromIntake(opportunity, draft.fields, draft.updatedAt);
          draft.audit.push({ action: 'confirmed_opportunity_corrected', userId: user.id, at: draft.updatedAt, opportunityId: opportunity.id });
        } else {
          draft.audit.push({ action: 'review', userId: user.id, at: draft.updatedAt });
        }
        return { ...view(db, draft), removedIds: [] };
      }, {draftId:id});
    },
    select(id, revision, selectedIds, user) {
      return transaction(db => {
        const draft = find(db, id);
        if (draft.status !== 'pending' || Number(revision) !== draft.revision) fail('A solicitação foi alterada ou encerrada por outro revisor. Clique em Atualizar solicitação.', 409);
        if (!draft.search) fail('A pesquisa inicial ainda não está disponível.', 409);
        if (!Array.isArray(selectedIds)) fail('Lista de selecionados inválida.');
        const ids = [...new Set(selectedIds.map(String))];
        if (ids.some(id => !draft.search.candidates.some(c => c.id === id))) fail('Seleção inválida ou profissional impedido.');
        for (const id of ids) {
          if ((draft.selectedIds || []).includes(id)) continue; // Existing choices can be removed even if another one is now ineligible.
          const cv = db.curriculums.find(c => String(c.id_controle || c.id) === id);
          if (!cv || !locationEligibility(cv, draft.fields).allowed) fail('Localização fora do limite de 100 km ou a confirmar.');
          if ([cv.blackflag, cv.blacklist].some(v => v === true || ['true', 'sim', '1'].includes(String(v).toLowerCase()))) fail('Profissional impedido no banco.');
        }
        draft.selectedIds = ids;
        draft.revision++;
        draft.updatedAt = new Date().toISOString();
        draft.audit.push({ action: 'selection', userId: user.id, userName: user.name, at: draft.updatedAt, selectedIds: ids });
        return { draft: view(db, draft).draft };
      }, {draftId:id});
    },
    confirm(id, revision, selectedIds, user, acknowledged) {
      return transaction(db => {
        const draft = find(db, id);
        if (draft.status === 'confirmed') return { draft, opportunity: db.opportunities.find(o => o.id === draft.opportunityId), repeated: true };
        if (draft.status !== 'pending') fail('Solicitação cancelada ou duplicada; confirmação bloqueada.', 409);
        if (Number(revision) !== draft.revision) fail('Dados alterados. Atualize a solicitação antes de confirmar.', 409);
        const f = draft.fields;
        if (!f.profile || !f.coreSkill) fail('Preencha o nome da vaga e a skill da vaga.');
        if (f.quantity && (!Number.isInteger(Number(f.quantity)) || Number(f.quantity) < 1)) fail('Quando informada, a quantidade deve ser um número inteiro maior que zero.');
        if (!['Presencial', 'Remoto', 'Híbrido', ''].includes(f.workModel)) fail('Modelo de trabalho inválido.');
        if (f.model && !['Alocação', 'Hunting', 'Projeto', 'Consultoria'].includes(f.model)) fail('Modelo da oportunidade inválido.');
        if (f.start && !/^(0[1-9]|1[0-2])\/\d{4}$/.test(f.start)) fail('Início deve estar no formato MM/AAAA.');
        if (!db.clients.some(c => c.id === draft.clientId)) fail('Cliente DTT não encontrado.');
        if (duplicateOpportunity(db, draft, f)) fail('Já existe oportunidade para esta solicitação DTT. Nenhum vínculo foi criado.', 409);
        if (!Array.isArray(selectedIds)) fail('Lista de selecionados inválida.');
        const ids = [...new Set(selectedIds.map(String))];
        const matches = draft.search?.candidates || [];
        const selected = ids.map(id => matches.find(c => c.id === id) || fail('Um selecionado não corresponde à busca atual. Atualize a revisão.'));
        for (const id of ids) {
          const cv = db.curriculums.find(c => String(c.id_controle || c.id) === id);
          if (!cv || !locationEligibility(cv, f).allowed) fail('Selecionado fora do limite de 100 km ou com localização a confirmar.');
          if ([cv.blackflag, cv.blacklist].some(v => v === true || ['true', 'sim', '1'].includes(String(v).toLowerCase()))) fail('Profissional impedido no banco.');
        }
        const now = new Date().toISOString();
        const opportunity = { id: `opp_${randomUUID()}`, clientId: draft.clientId, opportunity: f.profile, opportunityCode: String(Math.max(0, ...db.opportunities.map(o => Number(o.opportunityCode) || 0)) + 1), clientOpportunityCode: requestNumber(f.requestId), status: 'Open', openingDate: now.slice(0, 10), monthYear: now.slice(0, 7), closingDate: '', model: f.model || 'Alocação', contractType: f.contractType, workModel: f.workModel, owner: user.name || '', quantity: f.quantity ? Number(f.quantity) : 0, closedQuantity: 0, contractValue: 0, jobDescription: intakeJobDescription(f), observation: intakeObservation(f), intakeDetails: f, intakeSource: { draftId: draft.id, emailKey: draft.emailKey, bodyHash: draft.bodyHash }, createdAt: now };
        const links = selected.map(c => normalizeSelectedCandidate({ id: `sel_${randomUUID()}`, name: c.name, curriculumId: c.id, opportunityId: opportunity.id, source: 'Banco de Talentos', origin: simulated ? 'Solicitação DTT / teste LOCAL' : 'Solicitação DTT', score: c.score, observation: c.pending.join('\n'), createdAt: now, notifications: [] }));
        db.opportunities.push(opportunity);
        db.selectedCandidates.push(...links);
        db.candidateMovements.push(...links.map(c => normalizeCandidateMovement({ candidateId: c.id, curriculumId: c.curriculumId, candidateName: c.name, opportunityId: opportunity.id, opportunityCode: opportunity.opportunityCode, opportunityName: opportunity.opportunity, action: 'Selecionado para oportunidade', observation: simulated ? 'Confirmação da solicitação DTT no LOCAL. Nenhum e-mail enviado.' : 'Confirmação da solicitação DTT. Lembretes encerrados.', userId: user.id, userName: user.name, userEmail: user.email, date: now })));
        Object.assign(draft, { status: 'confirmed', opportunityId: opportunity.id, selectedIds: ids, confirmedAt: now, confirmedBy: user.id, confirmedByName: user.name, revision: draft.revision + 1 });
        draft.audit.push({ action: 'confirmed', userId: user.id, at: now, selectedIds: ids, warningsAcknowledged: acknowledged === true });
        return { draft, opportunity, selectedCount: links.length, emailsSent: 0 };
      }, {draftId:id});
    },
    cancel(id, revision, user) {
      return transaction(db => {
        const draft = find(db, id);
        if (draft.status === 'cancelled') return draft;
        if (draft.status !== 'pending' || Number(revision) !== draft.revision) fail('Solicitação alterada ou já encerrada.', 409);
        draft.status = 'cancelled';
        draft.cancelledAt = new Date().toISOString();
        draft.cancelledByName = user.name;
        draft.revision++;
        draft.audit.push({ action: 'cancelled', userId: user.id, at: new Date().toISOString() });
        return draft;
      }, {draftId:id});
    }
  };
}
