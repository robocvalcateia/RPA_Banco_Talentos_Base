import { startUnoBillingScheduler, runUnoBilling, unoBillingStatus } from './uno-billing-daily.js';
import { writeEmailLog, readEmailLogs, readCandidateFitLogs, lifecycleLog, legacyEmailLogs, queryEmailLogs, receivedMessageLog } from './email-logs.js';
import http from 'node:http';
import { handleAllocatedMonthly } from './allocated-monthly.js';
import { handleCrm } from './crm-api.js';
import { handleAllocationDocuments } from './allocated-attachments.js';
import {
  allocationEditPricing, allocationUserFields, captureAllocationFinance, captureTimesheetPeriodFinances,
  allocatedRateHealth, dispatchAllocationRateNotices, omitFinancialSnapshot, saveAllocatedRatePeriod, startAllocatedRateScheduler
} from './allocated-rates.js';
import { createIntakeStore, matchIntakeCandidates } from './opportunity-intake.js';
import { createMongoIntakeAdapter } from './intake-mongo.js';
import { createHourlyIntake, DTT_MAILBOX, DTT_INBOX_INTERVAL_MS, DTT_REMINDER_INTERVAL_MS } from './intake-hourly.js';
import { createIntakeTalentReader } from './intake-talent.js';
import {
  INTERNAL_NOTIFICATION_EMAILS,
  INTERNAL_NOTIFICATION_GREETING,
  INTERNAL_NOTIFICATION_RECIPIENTS,
  INTERNAL_NOTIFICATION_TO
} from './internal-notifications.js';
import {
  createEmailProcessingRuntimeStore,
  createEmailProcessingScheduler,
  summarizeEmailProcessingCycle
} from './email-processing-runtime.js';
import { DATA_FILE, mutateAllocatedRecord } from './db.js';
const productionIntake = process.env.LOCAL_INTAKE_MODE !== 'true' && Boolean(process.env.MONGODB_URL || process.env.MONGODB_URI);
const intakeAdapter = productionIntake ? createMongoIntakeAdapter(createIntakeTalentReader()) : undefined;
const intakeStore = createIntakeStore(DATA_FILE, productionIntake ? {adapter:intakeAdapter,simulated:false,baseUrl:process.env.APP_BASE_URL || process.env.RENDER_EXTERNAL_URL || 'https://rpa-banco-talentos-5v5r.onrender.com'} : {});
const dttHourly = createHourlyIntake({ store:intakeStore, getToken:getGraphAccessTokenForDiagnostics, send:async message=>{
  const smtp=getSmtpConfigFromEnv(); if(!smtp.host || !smtp.user || !smtp.password || !smtp.from)throw Error('SMTP não configurado.');
  await sendMail({...smtp,...message});
},log:writeEmailLog,simulated:!productionIntake });
async function runDttHourlyIfEnabled() {
  if (!productionIntake || !(await intakeStore.schedulerStatus())?.enabled) return;
  const result = await dttHourly.run();
  if (!result.skipped) {
    console.log(`[dtt-hourly] Ciclo concluido, recebidas=${result.received}, avisos=${result.sent}, erros=${result.errors.length}.`);
  }
  return result;
}

async function notifyDttOpportunityCreated(result, user) {
  if (!productionIntake || !result?.opportunity || result.repeated) return [];
  const smtp = getSmtpConfigFromEnv();
  const opportunity = result.opportunity;
  const label = [opportunity.clientOpportunityCode, opportunity.opportunity].filter(Boolean).join(' - ');
  const systemUrl = `${getPublicBaseUrl()}/?view=opportunities`;
  const recipients = INTERNAL_NOTIFICATION_RECIPIENTS;
  const notifications = [];

  for (const recipient of recipients) {
    const notification = {
      id: `dtt-created:${result.draft?.id || opportunity.id}:${recipient.email}`,
      provider: 'SMTP',
      source: 'dtt_opportunity_created',
      type: 'dtt_opportunity_created',
      to: recipient.email,
      opportunityId: opportunity.id,
      opportunityCode: opportunity.opportunityCode,
      clientOpportunityCode: opportunity.clientOpportunityCode,
      status: 'sending',
      createdAt: toISODate(),
      sentAt: '',
      error: ''
    };
    try {
      await sendMail({
        ...smtp,
        to: recipient.email,
        subject: `Alcateia | Oportunidade DTT criada: ${label}`,
        text: [
          `Olá, ${recipient.name}.`,
          '',
          `A oportunidade DTT ${label} foi criada no sistema.`,
          `Código interno: ${opportunity.opportunityCode}.`,
          `Candidatos vinculados na confirmação: ${Number(result.selectedCount || 0)}.`,
          `Confirmada por: ${user?.name || 'usuário do sistema'}.`,
          '',
          `Acesse: ${systemUrl}`
        ].join('\n')
      });
      notification.status = 'sent';
      notification.sentAt = toISODate();
    } catch (error) {
      notification.status = 'failed';
      notification.error = String(error?.message || error);
    }
    try { await writeEmailLog(notification); } catch {}
    notifications.push(notification);
  }
  return notifications;
}

function normalizeOpportunityOwner(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function opportunityOwnerUser(db, owner) {
  const ownerKey = normalizeOpportunityOwner(owner);
  if (!ownerKey) return null;
  return (db.users || []).find((user) => normalizeOpportunityOwner(user.name) === ownerKey) || null;
}

async function notifyOpportunityResponsibilityTransfer({ opportunity, client, previousOwnerName, previousUser, currentUser, transferredAt }) {
  const smtp = getSmtpConfigFromEnv();
  const recipients = INTERNAL_NOTIFICATION_RECIPIENTS;
  const uniqueEmails = new Set();
  const notifications = [];
  const opportunityLabel = [opportunity.opportunityCode, opportunity.opportunity].filter(Boolean).join(' - ');
  const systemUrl = `${getPublicBaseUrl()}/?view=opportunities`;

  for (const recipient of recipients) {
    const email = String(recipient.email || '').trim().toLowerCase();
    const notification = {
      id: `opportunity-transfer:${opportunity.id}:${transferredAt}:${email}`,
      provider: 'SMTP',
      source: 'opportunity_responsibility_transfer',
      type: 'opportunity_responsibility_transfer',
      to: email,
      opportunityId: opportunity.id,
      opportunityName: opportunity.opportunity,
      opportunityCode: opportunity.opportunityCode,
      previousOwner: previousOwnerName || previousUser?.name || '',
      currentOwner: currentUser?.name || '',
      status: 'sending',
      createdAt: transferredAt,
      sentAt: '',
      error: ''
    };

    if (uniqueEmails.has(email)) {
      notification.status = 'duplicate_recipient';
      notification.error = 'Destinatário já contemplado no mesmo aviso.';
    } else if (!isSmtpAccountConfigured(smtp)) {
      notification.status = 'smtp_not_configured';
      notification.error = 'SMTP não configurado.';
    } else {
      uniqueEmails.add(email);
      try {
        await sendMail({
          ...smtp,
          to: email,
          subject: `[Alcateia] Transferência de responsabilidade: ${opportunityLabel}`,
          text: [
            `Olá, ${recipient.name}.`,
            '',
            `A responsabilidade pela oportunidade ${opportunityLabel} foi transferida.`,
            `Empresa: ${client?.customerName || 'Não informada'}.`,
            `Responsável anterior: ${previousOwnerName || previousUser?.name || 'Não informado'}.`,
            `Novo responsável: ${currentUser?.name || 'Não informado'}.`,
            `Data da transferência: ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short' }).format(new Date(transferredAt))}.`,
            `Transferência realizada por: ${currentUser?.name || currentUser?.email || 'usuário do sistema'}.`,
            '',
            `Acesse: ${systemUrl}`
          ].join('\n')
        });
        notification.status = 'sent';
        notification.sentAt = toISODate();
      } catch (error) {
        notification.status = 'failed';
        notification.error = String(error?.message || error);
      }
    }

    try { await writeEmailLog(notification); } catch {}
    notifications.push({ ...notification, sent: notification.status === 'sent' });
  }
  return notifications;
}
import { summarizeCandidateEmails, summarizeSentMessages } from './email-diagnostics.js';
import { CvSearchJobs, uniqueApproved, recommendedCandidates, APPROVED_TARGET } from './cv-search-jobs.js';
const cvSearchJobs = new CvSearchJobs();
import { coreKeyword, screeningStats, interpretVacancy } from './candidate-screening.js';
import { notifyNewCurriculumFits, opportunityFitFilter, recentCurriculumIds, reviewHistoricalFit } from './candidate-fit-alerts.js';
import { promises as fs } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import {
  dttReconciliationInternals,
  reconcileDttSpreadsheet,
  reconciliationSummary
} from './dtt-reconciliation.js';
import {
  calculateIndicators,
  BRAZIL_UFS,
  CANDIDATE_ADERENCIA_OPTIONS,
  CANDIDATE_STAGES,
  createId,
  enrichAllocated,
  enrichCandidate,
  enrichCandidatePool,
  enrichCvFilter,
  enrichRateCard,
  enrichStatusReportMessage,
  enrichStatusReport,
  enrichSelectedCandidate,
  monthYearFromDate,
  moveCandidateStage,
  hashPassword,
  normalizeCandidate,
  normalizeClient,
  normalizeContactClient,
  normalizeCurriculum,
  normalizeCurriculumObservation,
  normalizeCandidateMovement,
  normalizeFormRequestObservation,
  normalizeRecordObservation,
  normalizeCvFilter,
  normalizeCvSearchResult,
  normalizeSelectedCandidate,
  normalizeOpportunityModel,
  normalizeOpportunityStatus,
  normalizeAderencia,
  normalizeAllocated,
  normalizeBusinessCalendarEntry,
  normalizeCandidatePool,
  normalizeFaturamento,
  recalculateFaturamentoAccumulatedRealized,
  normalizeRateCard,
  normalizeStatusReportMessage,
  normalizeStatusReport,
  normalizeWorkHourClosure,
  normalizeWorkHourEntry,
  normalizeTimesheetProject,
  normalizeTimesheetPeriod,
  normalizeWorkHourAudit,
  normalizeStage,
  CANDIDATE_POOL_PROFILES,
  CANDIDATE_POOL_STATUSES,
  CANDIDATE_POOL_SKILL_FIELDS,
  OPPORTUNITY_CONTRACT_TYPES,
  OPPORTUNITY_MODELS,
  OPPORTUNITY_STATUSES,
  OPPORTUNITY_WORK_MODELS,
  MONGO_APP_COLLECTIONS,
  readDatabase,
  readDatabaseCollections,
  readLocalDatabase,
  sanitizeUser,
  syncCandidatesWithOpportunityClosures,
  fillMissingFinalOpportunityClosingDates,
  toISODate,
  verifyPassword,
  writeDatabase,
  writeDatabaseCollections,
  writeDatabaseDocument,
  deleteDatabaseDocument,
  writeUserRecord,
  writeMongoAppDatabase
} from './db.js';
import {
  extractApinfoCandidateEmails,
  extractApinfoCandidateText,
  extractEmailsFromText,
  evaluateCandidateTextForFilter,
  evaluateInternalCandidateForFilter,
  searchApinfoAndLinkedinCandidates,
  sortCandidateRowsByFreshnessAndScore
} from './apinfo.js';
import { getSmtpConfigFromEnv, sendMail } from './smtp.js';
import {
  buildDttZip,
  generateCurriculumContent,
  renderCurriculumDocuments
} from './dtt.js';
import {
  buildAllocatedDocumentsZip,
  renderAllocatedDocuments
} from './allocated-documents.js';
import { repairUnicodeText, sanitizeUnicodeValue } from './text-utils.js';
import { curriculumCatalogEntry, pageCurriculums, workspaceBootstrapScope } from './workspace-bootstrap.js';
import {
  checkStatusReportDraftMailbox,
  createStatusReportOutlookDraft,
  statusReportDraftPlan,
  statusReportDraftRequestLimit
} from './status-report-drafts.js';
import { isStatusReportMonth, pendingStatusReports } from './status-report-pending.js';
import {
  CURRICULUM_BOOTSTRAP_PROJECTION,
  createCurriculumInMongo,
  deleteCurriculumFromMongo,
  getCurriculumCatalogFromMongo,
  getCurriculumsFromMongo,
  getCurriculumFromMongo,
  getOriginalCurriculumFileFromMongo,
  getMongoTalentStats,
  isMongoTalentosConfigured,
  listMongoCurriculumDates,
  renameLegacyCurriculumsCollection,
  searchCurriculumsFromMongo,
  syncLegacyCandidatesIntoCurriculums,
  updateCurriculumInMongo,
  upsertSelectedCandidatesIntoMongo
} from './mongo_talentos.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');
const LEGACY_PROCESSOR_DIR = path.join(__dirname, 'legacy_banco_talentos');
const CURRICULUM_TEMPLATE_DIR = path.join(__dirname, 'assets', 'templates', 'dtt');
const ALLOCATED_TEMPLATE_DIR = path.join(__dirname, 'assets', 'templates', 'allocateds');
const APP_VERSION = '20261231-status-report-pendencias';
const ALCATEIA_EMAIL_DOMAIN = 'alcateiaconsulting.com.br';
const PRODUCTION_RENDER_SERVICE = 'rpa-banco-talentos-5v5r';
const PRODUCTION_RENDER_HOST = 'rpa-banco-talentos-5v5r.onrender.com';

async function loadLocalEnv() {
  try {
    const content = await fs.readFile(path.join(__dirname, '.env'), 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const [key, ...valueParts] = trimmed.split('=');
      if (!process.env[key]) {
        process.env[key] = valueParts.join('=').trim();
      }
    }
  } catch {
    // Local environment file is optional.
  }
}

await loadLocalEnv();
function getSeedUsersFromEnv() {
  const users = [];

  for (let index = 1; index <= 20; index += 1) {
    const suffix = String(index).padStart(2, '0');

    const name = process.env[`APP_USER_${suffix}_NAME`] || '';
    const email = process.env[`APP_USER_${suffix}_EMAIL`] || '';
    const password = process.env[`APP_USER_${suffix}_PASSWORD`] || '';
    const role = process.env[`APP_USER_${suffix}_ROLE`] || 'Admin';

    if (!email || !password) continue;

    users.push({
      name: name || email.split('@')[0],
      email: email.trim().toLowerCase(),
      password,
      role
    });
  }

  return users;
}

async function seedUsersFromEnv() {
  if (process.env.SEED_USERS_FROM_ENV !== 'true') return;

  const seedUsers = getSeedUsersFromEnv();
  if (!seedUsers.length) return;

  const db = await readDatabase();

  const resetPasswords = shouldResetEnvUserPasswords(process.env);
  const forceChangePassword = process.env.SEED_USERS_FORCE_CHANGE !== 'false';

  let changed = false;

  for (const seedUser of seedUsers) {
    const existingUser = db.users.find(
      (user) => String(user.email || '').toLowerCase() === seedUser.email
    );

    if (existingUser) {
      existingUser.name = seedUser.name;
      existingUser.role = seedUser.role || existingUser.role || 'Admin';
      existingUser.active = existingUser.active !== false;
      existingUser.updatedAt = toISODate();

      if (resetPasswords) {
        existingUser.passwordHash = hashPassword(seedUser.password);
        existingUser.mustChangePassword = forceChangePassword;
      }

      changed = true;
      continue;
    }

    db.users.push({
      id: createId('user', seedUser.name || seedUser.email),
      name: seedUser.name,
      email: seedUser.email,
      role: seedUser.role || 'Admin',
      active: true,
      passwordHash: hashPassword(seedUser.password),
      mustChangePassword: forceChangePassword,
      createdAt: toISODate()
    });

    changed = true;
  }

  if (changed) {
    await writeDatabase(db);
    console.log(`[seed-users] ${seedUsers.length} usuario(s) verificados a partir do .env`);
  }
}

await seedUsersFromEnv();

async function syncAllocatedConsultantUsersOnStartup() {
  const db = await readDatabaseCollections(['allocateds', 'users']);
  const activeAllocateds = db.allocateds.filter((allocated) => allocated.active === true && allocated.consultantEmail);
  const before = JSON.stringify(db.users);

  for (const allocated of activeAllocateds) {
    syncAllocatedConsultantUser(db, allocated);
  }
  for (const user of db.users) syncConsultantAllocationAccess(db, user);

  if (JSON.stringify(db.users) !== before) {
    await writeDatabaseCollections(db, ['users']);
    console.log(`[sync-allocated-users] ${activeAllocateds.length} alocado(s) ativo(s) verificados para usuarios consultores`);
  }
}

export function shouldResetEnvUserPasswords(env = process.env) {
  return env.RESET_ENV_USER_PASSWORDS === 'true'
    && env.ALLOW_ENV_USER_PASSWORD_RESET === 'CONFIRMO_RESETAR_SENHAS';
}

const PORT = Number(process.env.PORT || 3000);
const sessions = new Map();
const dttReconciliationBatches = new Map();
const emailProcessing = {
  running: false,
  jobId: '',
  status: 'idle',
  startedAt: '',
  finishedAt: '',
  resultado: null,
  erro: '',
  logs: ''
};
let emailProcessingRuntimeStore = null;
let emailProcessingScheduler = null;
let candidateFitAlertWork = Promise.resolve();
const candidateFitReconciliation = {
  running: false,
  jobId: '',
  status: 'idle',
  since: '',
  startedAt: '',
  finishedAt: '',
  result: null,
  error: ''
};
const APP_TIME_ZONE = process.env.APP_TIME_ZONE || 'America/Sao_Paulo';
const EMAIL_INBOX_PROCESSING_INTERVAL_MS = Math.max(
  1,
  Number(process.env.EMAIL_INBOX_INTERVAL_HOURS || 6)
) * 60 * 60 * 1000;
const EMAIL_INBOX_PROCESSING_POLL_MS = Math.max(
  10000,
  Number(process.env.EMAIL_INBOX_POLL_SECONDS || 60) * 1000
);
const EMAIL_PROCESSING_MAX_RUNTIME_MS = Math.max(
  5 * 60 * 1000,
  Number(process.env.EMAIL_PROCESSING_MAX_RUNTIME_MINUTES || 45) * 60 * 1000
);
const EMAIL_PROCESSING_FAILURE_RETRY_MS = Math.max(
  5 * 60 * 1000,
  Number(process.env.EMAIL_PROCESSING_FAILURE_RETRY_MINUTES || 15) * 60 * 1000
);

function formatDateTimeBR(date = new Date()) {
  return date.toLocaleString('pt-BR', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf'
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

function sendError(response, statusCode, message) {
  sendJson(response, statusCode, { error: message });
}

function getPublicBaseUrl() {
  const configured = String(process.env.APP_BASE_URL || process.env.PUBLIC_BASE_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  return 'https://rpa-banco-talentos-5v5r.onrender.com';
}

async function triggerNewCurriculumFitAlert(curriculum) {
  if (!curriculum) return { status: 'missing_curriculum', sent: false, matches: [] };
  const db = await readDatabase();
  const smtp = getSmtpConfigFromEnv();
  if (!smtp.host || !smtp.user || !smtp.password || !smtp.from) {
    return { status: 'smtp_not_configured', sent: false, matches: [] };
  }
  return notifyNewCurriculumFits({
    curriculum,
    opportunities: db.opportunities || [],
    baseUrl: getPublicBaseUrl(),
    readLogs: () => readEmailLogs(),
    writeLog: entry => writeEmailLog(entry),
    send: message => sendMail({ ...smtp, ...message })
  });
}

function triggerNewCurriculumFitAlerts(curriculumIds = [], readCurriculum = getCurriculumFromMongo) {
  const next = candidateFitAlertWork.then(() => processNewCurriculumFitAlerts(curriculumIds, readCurriculum));
  candidateFitAlertWork = next.catch(() => {});
  return next;
}

async function processNewCurriculumFitAlerts(curriculumIds, readCurriculum) {
  const uniqueIds = [...new Set(curriculumIds.map(value => String(value || '').trim()).filter(Boolean))];
  if (!uniqueIds.length) return [];
  const smtp = getSmtpConfigFromEnv();
  if (!smtp.host || !smtp.user || !smtp.password || !smtp.from) {
    return uniqueIds.map(identifier => ({ identifier, status: 'smtp_not_configured', sent: false, matches: [] }));
  }
  const [{ opportunities }, emailLogs] = await Promise.all([
    readDatabaseCollections(['opportunities']),
    readCandidateFitLogs()
  ]);
  const results = [];
  for (const identifier of uniqueIds) {
    const curriculum = await readCurriculum(identifier).catch(() => null);
    if (!curriculum) {
      results.push({ identifier, status: 'not_found', sent: false, matches: [] });
      continue;
    }
    const result = await notifyNewCurriculumFits({
      curriculum,
      opportunities,
      baseUrl: getPublicBaseUrl(),
      readLogs: async () => emailLogs,
      writeLog: async entry => {
        await writeEmailLog(entry);
        emailLogs.push(entry);
      },
      send: message => sendMail({ ...smtp, ...message })
    });
    results.push({ identifier, ...result });
  }
  return results;
}

function startCandidateFitReconciliation(since, historicalReview = false) {
  if (candidateFitReconciliation.running) return null;
  const jobId = randomBytes(12).toString('hex');
  Object.assign(candidateFitReconciliation, {
    running: true,
    jobId,
    status: 'running',
    since,
    startedAt: toISODate(),
    finishedAt: '',
    result: null,
    error: ''
  });
  setImmediate(async () => {
    try {
      if (historicalReview) {
        const db = await readDatabase();
        const fullCache = new Map();
        const fullCv = async id => {
          const key = String(id || '');
          if (!fullCache.has(key)) {
            if (fullCache.size >= 10) fullCache.delete(fullCache.keys().next().value);
            fullCache.set(key, await getCurriculumFromMongo(key));
          }
          return fullCache.get(key);
        };
        const rows = [];
        const logs = (await readEmailLogs()).filter(log => log.type === 'candidate_opportunity_fit' && log.status === 'sent');
        for (const log of logs) {
          const cv = await fullCv(log.candidateId);
          const opportunity = db.opportunities.find(item => String(item.id) === String(log.opportunityId));
          const fitReview = reviewHistoricalFit(log, cv, opportunity);
          await writeEmailLog({ ...log, fitReview });
          rows.push({ id: log.id, candidateId: log.candidateId, candidateName: log.candidateName, opportunityId: log.opportunityId, opportunityName: log.opportunityName, ...fitReview });
        }
        let savedResultsReviewed = 0;
        for (const filter of db.cvFilters || []) {
          if (!filter.searchResults?.length) continue;
          const updatedSearchResults = [];
          for (const row of filter.searchResults) {
            if (!['approved', 'review'].includes(row.classification)) { updatedSearchResults.push(row); continue; }
            const cv = row.curriculumId ? await fullCv(row.curriculumId) : null;
            savedResultsReviewed++;
            const revised = cv ? evaluateInternalCandidateForFilter(cv, filter).row : null;
            updatedSearchResults.push({ ...row, ...(revised || { classification: 'review', pendingChecks: ['Currículo completo necessário para comprovar a experiência principal.'] }),
              fitReview: { reviewedAt: toISODate(), previousClassification: row.classification, previousScore: row.score, version: 'automatic-fit-alert-v4' } });
          }
          filter.searchResults = updatedSearchResults;
          await writeDatabaseDocument('cvFilters', filter);
        }
        const drafts = { updated: 0 };
        for (const draft of (await intakeStore.list()).filter(item => item.status === 'pending')) {
          const current = await intakeStore.get(draft.id);
          const cvs = [];
          for (const candidate of current.candidates || []) {
            const cv = await fullCv(candidate.id);
            if (cv) cvs.push(cv);
          }
          const prepared = { candidates: matchIntakeCandidates(cvs, draft.fields), totalEvaluated: cvs.length };
          await intakeStore.refreshSearch(draft.id, draft.revision, { id: 'historical-fit-review' }, prepared);
          drafts.updated++;
        }
        candidateFitReconciliation.result = { mode: 'historical_review', evaluated: rows.length,
          confirmed: rows.filter(row => row.status === 'confirmed').length,
          withdrawn: rows.filter(row => row.status === 'withdrawn').length,
          unverifiable: rows.filter(row => row.status === 'unverifiable').length,
          savedResultsReviewed, drafts, sent: 0, results: rows };
        candidateFitReconciliation.status = 'finished';
        return;
      }
      const dates = await listMongoCurriculumDates();
      const identifiers = recentCurriculumIds(dates, since);
      const mongoIds = new Map(dates.map((curriculum) => [curriculum.id_controle, curriculum.mongoId]));
      const results = await triggerNewCurriculumFitAlerts(identifiers, (id) => {
        const mongoId = mongoIds.get(id);
        const lookup = /^[a-f0-9]{24}$/i.test(mongoId) ? `mongo_${mongoId}` : id;
        return getCurriculumFromMongo(lookup, { projection: CURRICULUM_BOOTSTRAP_PROJECTION });
      });
      candidateFitReconciliation.result = {
        since,
        evaluated: identifiers.length,
        sent: results.filter(item => item.sent).length,
        noMatch: results.filter(item => item.status === 'no_match').length,
        alreadySent: results.filter(item => item.status === 'already_sent').length,
        failed: results.filter(item => item.status === 'failed' || item.status === 'not_found').length,
        results
      };
      candidateFitReconciliation.status = 'finished';
    } catch (error) {
      candidateFitReconciliation.status = 'error';
      candidateFitReconciliation.error = String(error?.message || error);
    } finally {
      candidateFitReconciliation.running = false;
      candidateFitReconciliation.finishedAt = toISODate();
    }
  });
  return jobId;
}

function buildFormRequestUrl(requestItem) {
  const url = new URL(getPublicBaseUrl());
  url.searchParams.set('view', 'forms');
  url.searchParams.set('panel', 'requests');
  if (requestItem?.id) {
    url.searchParams.set('requestId', requestItem.id);
  }
  return url.toString();
}

function buildStatusReportUrl(report) {
  const url = new URL(getPublicBaseUrl());
  url.searchParams.set('view', 'statusReports');
  url.searchParams.set('panel', 'consultant');
  if (report?.id) {
    url.searchParams.set('reportId', report.id);
  } else if (report?.allocatedId && report?.referenceMonth) {
    url.searchParams.set('allocatedId', report.allocatedId);
    url.searchParams.set('month', report.referenceMonth);
  }
  return url.toString();
}

function isSmtpAccountConfigured(config) {
  return Boolean(config?.host && config?.port && config?.user && config?.password && config?.from);
}

function smtpSafeConfig(config) {
  return {
    host: config.host || '',
    port: config.port || '',
    secure: Boolean(config.secure),
    user: config.user || '',
    from: config.from || '',
    testTo: config.testTo || '',
    passwordConfigured: Boolean(config.password),
    configured: isSmtpAccountConfigured(config)
  };
}

const USER_ROLES = ['Admin', 'Gestão'];

function normalizeUserRole(role) {
  const value = String(role || '').trim();
  const roles = USER_ROLES.includes('Consultor') ? USER_ROLES : [...USER_ROLES, 'Consultor'];
  const match = roles.find((item) => item.toLowerCase() === value.toLowerCase());
  return match || 'Gestão';
}

function canUseExternalUserEmail(role) {
  return normalizeUserRole(role) === 'Consultor';
}

export function isAlcateiaSenderEmail(email) {
  return String(email || '').trim().toLowerCase().endsWith(`@${ALCATEIA_EMAIL_DOMAIN}`);
}

function normalizeEmailSignature(value = '') {
  return repairEncodingArtifacts(value).trim();
}

function isAdminUser(user) {
  return String(user?.role || '').trim().toLowerCase() === 'admin';
}

function requireAdmin(response, user, message = 'Apenas administradores podem executar esta ação.') {
  if (isAdminUser(user)) return false;
  sendError(response, 403, message);
  return true;
}

function isConsultantUser(user) {
  return String(user?.role || '').trim().toLowerCase() === 'consultor';
}

function consultantCanAccessApi(pathname, method = '') {
  if (pathname === '/api/bootstrap') return method === 'GET';
  if (pathname === '/api/logout') return method === 'POST';
  if (pathname === '/api/change-password') return method === 'POST';
  if (pathname === '/api/work-hours') return method === 'POST';
  if (/^\/api\/work-hours\/[^/]+$/.test(pathname)) return method === 'PATCH';
  if (/^\/api\/status-reports(\/[^/]+)?$/.test(pathname)) {
    return ['GET', 'POST', 'PATCH'].includes(String(method || '').toUpperCase());
  }
  return false;
}

function visibleFormRequestsForUser(formRequests = [], user = {}) {
  if (isAdminUser(user)) return formRequests;
  const userId = String(user.id || '');
  const userEmail = String(user.email || '').toLowerCase();
  return formRequests.filter((requestItem) => {
    const requesterId = String(requestItem.requesterId || '');
    const requesterEmail = String(requestItem.requesterEmail || '').toLowerCase();
    const approverEmail = String(requestItem.currentApproverEmail || '').toLowerCase();
    return requesterId === userId || requesterEmail === userEmail || approverEmail === userEmail;
  });
}

function visibleFormRequestObservationsForUser(observations = [], visibleRequests = []) {
  const visibleRequestIds = new Set(visibleRequests.map((requestItem) => String(requestItem.id || '')));
  return observations.filter((observation) => visibleRequestIds.has(String(observation.requestId || '')));
}

function formRequestHistoryObservations(requestItem = {}) {
  return (Array.isArray(requestItem.history) ? requestItem.history : [])
    .filter((entry) => String(entry.observation || '').trim())
    .map((entry) => normalizeFormRequestObservation({
      id: entry.id || createId('form_req_obs', `${requestItem.id}-${entry.userId || entry.userName}-${entry.date || entry.createdAt}`),
      requestId: requestItem.id,
      observation: entry.observation,
      date: entry.date || entry.createdAt || requestItem.createdAt,
      userId: entry.userId,
      userName: entry.userName,
      userEmail: entry.userEmail,
      action: entry.status,
      createdAt: entry.createdAt || entry.date || requestItem.createdAt
    }));
}

function formRequestObservationKey(observation = {}) {
  return [
    observation.requestId || '',
    observation.date || observation.createdAt || '',
    observation.userId || observation.userEmail || observation.userName || '',
    observation.action || '',
    observation.observation || ''
  ].map((part) => String(part).trim()).join('|');
}

function mergedFormRequestObservations(formRequests = [], storedObservations = []) {
  const merged = new Map();
  for (const observation of storedObservations || []) {
    const normalized = normalizeFormRequestObservation(observation);
    if (normalized.requestId && normalized.observation) {
      merged.set(formRequestObservationKey(normalized), normalized);
    }
  }
  for (const requestItem of formRequests || []) {
    for (const observation of formRequestHistoryObservations(requestItem)) {
      const key = formRequestObservationKey(observation);
      if (!merged.has(key)) {
        merged.set(key, observation);
      }
    }
  }
  return Array.from(merged.values()).sort((left, right) => String(left.date || '').localeCompare(String(right.date || '')));
}

function addFormRequestObservation(db, requestItem, user, text, action = '') {
  const observationText = repairEncodingArtifacts(text || '').trim();
  if (!observationText || !requestItem?.id) return null;
  db.formRequestObservations = Array.isArray(db.formRequestObservations) ? db.formRequestObservations : [];
  const observation = normalizeFormRequestObservation({
    requestId: requestItem.id,
    observation: observationText,
    date: toISODate(),
    userId: user?.id || '',
    userName: user?.name || '',
    userEmail: user?.email || '',
    action
  });
  db.formRequestObservations.push(observation);
  return observation;
}

const FORM_FIELD_TYPES = ['texto', 'numero', 'data', 'email', 'textarea', 'lista', 'arquivo', 'moeda'];
const REQUESTER_WORKFLOW_ASSIGNEE = '__requester__';
const FORM_REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000;
const STATUS_REPORT_REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000;

function repairEncodingArtifacts(value) {
  return repairUnicodeText(value);
}

function simplifyFormText(value) {
  return repairEncodingArtifacts(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function comparableAllocatedCode(value) {
  return simplifyFormText(value).replace(/[^a-z0-9]+/g, '').trim();
}

export function findAllocatedByCode(allocateds = [], code = '', exceptId = '') {
  const targetCode = comparableAllocatedCode(code);
  if (!targetCode) return null;
  const ignoredId = String(exceptId || '').trim();
  return (allocateds || []).find((allocated) => (
    String(allocated?.id || '').trim() !== ignoredId
    && comparableAllocatedCode(allocated?.code) === targetCode
  )) || null;
}

export function duplicatedAllocatedCodeGroups(allocateds = []) {
  const groups = new Map();
  for (const allocated of allocateds || []) {
    const code = comparableAllocatedCode(allocated?.code);
    if (!code) continue;
    if (!groups.has(code)) groups.set(code, []);
    groups.get(code).push(allocated);
  }
  return [...groups.entries()]
    .filter(([, items]) => items.length > 1)
    .map(([code, items]) => ({ code, items }));
}

function validateAllocatedUniqueCode(response, allocateds, allocated, exceptId = '') {
  const duplicate = findAllocatedByCode(allocateds, allocated?.code, exceptId);
  if (!duplicate) return false;
  sendError(
    response,
    409,
    `Ja existe alocado com o codigo ${allocated.code}: ${duplicate.consultant || duplicate.id || '-'}`
  );
  return true;
}

function uniqueAllocatedCode(allocateds = [], baseCode = '', exceptId = '') {
  const originalCode = String(baseCode || 'ALOCADO').trim() || 'ALOCADO';
  if (!findAllocatedByCode(allocateds, originalCode, exceptId)) return originalCode;

  for (let index = 2; index < 1000; index += 1) {
    const suffix = `-${index}`;
    const candidate = `${originalCode.slice(0, Math.max(1, 24 - suffix.length))}${suffix}`;
    if (!findAllocatedByCode(allocateds, candidate, exceptId)) return candidate;
  }

  return `${originalCode.slice(0, 18)}-${Date.now().toString(36).slice(-5)}`;
}

function formFieldListOptions(value) {
  const match = repairEncodingArtifacts(value).match(/lista de valores\s*-\s*([^)]+)/i);
  return match
    ? match[1].split(',').map((option) => option.trim()).filter(Boolean)
    : [];
}

function smartFormFieldType(label, explicitType = '') {
  const normalizedType = simplifyFormText(explicitType).trim();
  if (FORM_FIELD_TYPES.includes(normalizedType)) return normalizedType;

  const normalizedLabel = simplifyFormText(label);
  if (normalizedLabel.includes('lista de valores')) return 'lista';
  if (/\bdata\b/.test(normalizedLabel)) return 'data';
  if (normalizedLabel.includes('r$') || normalizedLabel.includes('valor')) return 'moeda';
  if (normalizedLabel.includes('arquivo') || normalizedLabel.includes('anexo') || normalizedLabel.includes('upload')) return 'arquivo';
  if (normalizedLabel.includes('observacao')) return 'textarea';
  return 'texto';
}

function cleanSmartFormFieldLabel(label, type) {
  let clean = repairEncodingArtifacts(label)
    .replace(/\s*\((?:lista de valores\s*-[^)]+|data|r\$[^)]*)\)/gi, '')
    .replace(/\s+se campo outro.*$/i, '')
    .trim();

  if (type === 'arquivo' && simplifyFormText(clean) === 'campo de postagem de arquivo') {
    clean = 'Arquivo';
  }
  return clean || repairEncodingArtifacts(label).trim();
}

function normalizeWorkflowAction(action) {
  const value = simplifyFormText(action).trim();
  if (value.includes('ajuste') || value.includes('corrigir') || value.includes('correcao')) return 'Ajuste';
  if (value.includes('process')) return 'Processado';
  if (value.includes('final')) return 'Finalizado';
  return 'Aprovar';
}

function normalizeWorkflowSlaDays(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function calculateWorkflowDueAt(startDate, slaDays) {
  const days = normalizeWorkflowSlaDays(slaDays);
  if (!days) return '';
  const date = new Date(startDate || toISODate());
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

function workflowStepStatus(step) {
  const action = normalizeWorkflowAction(step?.action);
  if (action === 'Ajuste') return 'Pendente ajuste';
  if (action === 'Processado') return 'Em processamento';
  if (action === 'Finalizado') return 'Pendente finalização';
  return 'Pendente aprovação';
}

function resolveWorkflowApproverEmail(step, requestItem) {
  const action = normalizeWorkflowAction(step?.action);
  const approverEmail = String(step?.approverEmail || '').trim();
  if (approverEmail === REQUESTER_WORKFLOW_ASSIGNEE || action === 'Ajuste') {
    return String(requestItem.requesterEmail || '').trim();
  }
  return approverEmail;
}

function assignFormRequestStep(requestItem, definition, stepIndex) {
  const step = definition.workflowSteps?.[stepIndex];
  if (!step) {
    requestItem.currentStepIndex = -1;
    requestItem.currentApproverEmail = '';
    requestItem.currentAction = '';
    requestItem.currentStepName = '';
    requestItem.currentSlaDays = 0;
    requestItem.currentStepStartedAt = '';
    requestItem.currentDueAt = '';
    requestItem.status = 'Aprovada';
    return;
  }

  const now = toISODate();
  requestItem.currentStepIndex = stepIndex;
  requestItem.currentApproverEmail = resolveWorkflowApproverEmail(step, requestItem);
  requestItem.currentAction = normalizeWorkflowAction(step.action);
  requestItem.currentStepName = step.name || '';
  requestItem.currentSlaDays = normalizeWorkflowSlaDays(step.slaDays);
  requestItem.currentStepStartedAt = now;
  requestItem.currentDueAt = calculateWorkflowDueAt(now, step.slaDays);
  requestItem.status = workflowStepStatus(step);
}

function assignFormRequestProcessing(requestItem, user, payload = {}) {
  const now = toISODate();
  requestItem.status = 'Em processamento';
  requestItem.currentApproverEmail = String(user?.email || requestItem.currentApproverEmail || '').trim();
  requestItem.currentAction = 'Finalizar';
  requestItem.currentStepName = 'Processamento';
  requestItem.processingResponsibleId = String(user?.id || '').trim();
  requestItem.processingResponsibleName = String(user?.name || '').trim();
  requestItem.processingStartedAt = now;
  requestItem.expectedPaymentDate = String(payload.expectedPaymentDate || '').trim();
  requestItem.processingObservation = repairEncodingArtifacts(payload.observation || '').trim();
  requestItem.currentStepStartedAt = now;
  requestItem.currentDueAt = calculateWorkflowDueAt(now, requestItem.currentSlaDays);
  requestItem.reminderLastSentDate = '';
  requestItem.reminderLastSentAt = '';
}

function finalizeFormRequest(requestItem, user, payload = {}) {
  const now = toISODate();
  requestItem.status = 'Finalizado';
  requestItem.currentApproverEmail = '';
  requestItem.currentAction = '';
  requestItem.currentStepName = '';
  requestItem.currentSlaDays = 0;
  requestItem.currentStepStartedAt = '';
  requestItem.currentDueAt = '';
  requestItem.finalizedById = String(user?.id || '').trim();
  requestItem.finalizedByName = String(user?.name || '').trim();
  requestItem.finalizedAt = now;
  requestItem.finalObservation = repairEncodingArtifacts(payload.observation || '').trim();
  requestItem.reminderLastSentDate = '';
  requestItem.reminderLastSentAt = '';
}

function normalizeFormFieldsPayload(fields) {
  if (Array.isArray(fields)) {
    return fields.map((field) => {
      const smartType = smartFormFieldType(field?.label, field?.type);
      return {
        id: field?.id || createId('form_field', field?.label),
        label: cleanSmartFormFieldLabel(field?.label, smartType),
        type: smartType,
        required: Boolean(field?.required),
        options: Array.isArray(field?.options) ? field.options.map((option) => repairEncodingArtifacts(option).trim()).filter(Boolean) : formFieldListOptions(field?.label),
        otherObservation: Boolean(field?.otherObservation) || simplifyFormText(field?.label).includes('campo outro')
      };
    }).filter((field) => field.label);
  }

  return String(fields || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, type = '', required = '', options = '', otherObservation = ''] = line.split('|').map((part) => part.trim());
      const smartType = smartFormFieldType(label, type);
      return {
        id: createId('form_field', label),
        label: cleanSmartFormFieldLabel(label, smartType),
        type: smartType,
        required: ['sim', 'true', '1', 'obrigatorio', 'obrigatório'].includes(required.toLowerCase()),
        options: (options || formFieldListOptions(label).join(',')).split(',').map((option) => repairEncodingArtifacts(option).trim()).filter(Boolean),
        otherObservation: ['sim', 'true', '1'].includes(otherObservation.toLowerCase()) || simplifyFormText(label).includes('campo outro')
      };
    });
}

function normalizeWorkflowStepsPayload(steps) {
  return String(steps || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const cleanLine = repairEncodingArtifacts(line);
      const [name, action = 'Aprovar', approverEmail = '', slaDays = ''] = cleanLine.split('|').map((part) => part.trim());
      const emailMatch = cleanLine.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      const inferredEmail = approverEmail || emailMatch?.[0] || '';
      const inferredName = name.includes(':') && emailMatch ? name.split(':')[0].trim() : name;
      return {
        id: createId('workflow_step', `${index + 1}-${inferredName}`),
        name: inferredName,
        action: normalizeWorkflowAction(action),
        approverEmail: inferredEmail,
        slaDays: normalizeWorkflowSlaDays(slaDays),
        order: index + 1
      };
    });
}

function formDefinitionLabel(definition) {
  return `${definition.title || 'Formulário'} (${definition.workflowSteps?.length || 0} etapa(s))`;
}

function normalizeFormDefinitionPayload(payload, existing = {}) {
  const fields = normalizeFormFieldsPayload(payload.fieldsText ?? payload.fields ?? existing.fieldsText);
  const workflowSteps = normalizeWorkflowStepsPayload(payload.workflowText ?? payload.workflowSteps ?? existing.workflowText);
  return {
    ...existing,
    id: existing.id || createId('form_definition', payload.title),
    title: repairEncodingArtifacts(payload.title ?? existing.title ?? '').trim(),
    description: repairEncodingArtifacts(payload.description ?? existing.description ?? '').trim(),
    fields,
    workflowSteps,
    fieldsText: repairEncodingArtifacts(payload.fieldsText ?? existing.fieldsText ?? '').trim(),
    workflowText: repairEncodingArtifacts(payload.workflowText ?? existing.workflowText ?? '').trim(),
    active: payload.active === undefined ? existing.active !== false : Boolean(payload.active),
    createdAt: existing.createdAt || toISODate(),
    updatedAt: toISODate()
  };
}

function normalizeFormRequestFieldValue(field, rawValue) {
  if (field.type === 'arquivo' && String(rawValue || '') === '[object Object]') {
    return '[invalid-file-object]';
  }
  if (field.type === 'arquivo' && rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)) {
    return {
      name: repairEncodingArtifacts(rawValue.name || '').trim(),
      type: repairEncodingArtifacts(rawValue.type || '').trim(),
      size: Number(rawValue.size || 0),
      dataUrl: String(rawValue.dataUrl || '').trim(),
      url: String(rawValue.url || '').trim(),
      uploadedAt: repairEncodingArtifacts(rawValue.uploadedAt || toISODate()).trim()
    };
  }
  return repairEncodingArtifacts(rawValue ?? '').trim();
}

function isInvalidFormRequestFileValue(value) {
  return value === '[invalid-file-object]'
    || (value && typeof value === 'object' && !String(value.dataUrl || value.url || '').trim());
}

function normalizeFormRequestPayload(payload, definition, user) {
  const values = {};
  for (const field of definition.fields || []) {
    values[field.id] = normalizeFormRequestFieldValue(field, payload.values?.[field.id]);
    const otherKey = `${field.id}_other`;
    if (payload.values?.[otherKey]) {
      values[otherKey] = repairEncodingArtifacts(payload.values[otherKey]).trim();
    }
  }
  const firstStep = definition.workflowSteps?.[0];
  const requestItem = {
    id: createId('form_request', `${definition.id}-${Date.now()}`),
    formDefinitionId: definition.id,
    formTitle: definition.title,
    requesterId: user.id,
    requesterName: user.name,
    requesterEmail: user.email,
    values,
    status: firstStep ? workflowStepStatus(firstStep) : 'Aprovada',
    currentStepIndex: -1,
    currentApproverEmail: '',
    currentAction: '',
    currentStepName: '',
    currentSlaDays: 0,
    currentStepStartedAt: '',
    currentDueAt: '',
    history: [{
      status: firstStep ? 'Criada' : 'Aprovada',
      userId: user.id,
      userName: user.name,
      date: toISODate(),
      observation: firstStep ? 'Requisição enviada para aprovação.' : 'Requisição criada sem etapas de aprovação.'
    }],
    createdAt: toISODate(),
    updatedAt: toISODate()
  };
  if (firstStep) {
    assignFormRequestStep(requestItem, definition, 0);
  }
  return requestItem;
}

async function notifyFormRequest(requestItem, definition, action) {
  const config = getSmtpConfigFromEnv();
  if (!isSmtpAccountConfigured(config)) return { sent: false, reason: 'SMTP não configurado.' };

  const to = INTERNAL_NOTIFICATION_TO;

  const requestUrl = buildFormRequestUrl(requestItem);
  const workflowActionLabel = resolveFormRequestNotificationAction(requestItem, definition, action);
  const subject = `[Alcateia] ${workflowActionLabel}: ${requestItem.formTitle}`;
  const text = [
    `Formulário: ${formDefinitionLabel(definition)}`,
    `Requisitante: ${requestItem.requesterName} <${requestItem.requesterEmail}>`,
    `Responsável atual: ${requestItem.currentApproverEmail || '-'}`,
    `Status: ${requestItem.status}`,
    `Link para consulta/aprovacao: ${requestUrl}`,
    `Acao: ${workflowActionLabel}`,
    '',
    'Acesse o sistema para acompanhar ou aprovar a requisição.'
  ].join('\n');

  await sendMail({ ...config, to, subject, text });
  return { sent: true, to };
}

function resolveFormRequestNotificationAction(requestItem, definition, fallback = '') {
  const currentAction = String(requestItem?.currentAction || '').trim();
  if (currentAction) return normalizeWorkflowAction(currentAction);

  const stepIndex = Number(requestItem?.currentStepIndex ?? 0);
  const currentStepAction = definition?.workflowSteps?.[stepIndex]?.action;
  if (currentStepAction) return normalizeWorkflowAction(currentStepAction);

  const fallbackText = repairEncodingArtifacts(fallback).trim();
  if (/nova requisi/i.test(simplifyFormText(fallbackText))) {
    return normalizeWorkflowAction(definition?.workflowSteps?.[0]?.action);
  }
  return fallbackText || repairEncodingArtifacts(requestItem?.status || 'Atualizacao').trim();
}

function formRequestDueLabel(requestItem) {
  if (!requestItem.currentDueAt) return 'Sem SLA definido';
  const due = new Date(requestItem.currentDueAt);
  const overdue = Number.isFinite(due.getTime()) && due.getTime() < Date.now();
  return `${due.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}${overdue ? ' (vencida)' : ''}`;
}

async function sendDailyFormRequestReminders({ force = false } = {}) {
  const config = getSmtpConfigFromEnv();
  if (!isSmtpAccountConfigured(config)) {
    return { sent: 0, skipped: true, reason: 'SMTP nao configurado.' };
  }

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const db = await readDatabaseCollections(['formDefinitions', 'formRequests']);
  const pendingRequests = (db.formRequests || []).filter((requestItem) => {
    const status = String(requestItem.status || '').toLowerCase();
    const isOpen = status.includes('pendente') || status === 'em processamento';
    if (!isOpen) return false;
    if (!requestItem.currentApproverEmail) return false;
    return force || requestItem.reminderLastSentDate !== today;
  });

  let sent = 0;
  if (pendingRequests.length) {
    const lines = pendingRequests.map((requestItem, index) => {
      const definition = db.formDefinitions.find((item) => item.id === requestItem.formDefinitionId);
      const url = buildFormRequestUrl(requestItem);
      return [
        `${index + 1}. ${requestItem.formTitle || definition?.title || 'Formulario'}`,
        `   Solicitante: ${requestItem.requesterName || '-'} <${requestItem.requesterEmail || '-'}>`,
        `   Status: ${requestItem.status || '-'}`,
        `   Etapa: ${requestItem.currentStepName || '-'}`,
        `   Responsável atual: ${requestItem.currentApproverEmail || '-'}`,
        `   SLA: ${requestItem.currentSlaDays || 0} dia(s)`,
        `   Vencimento: ${formRequestDueLabel(requestItem)}`,
        `   Link: ${url}`
      ].join('\n');
    });

    await sendMail({
      ...config,
      to: INTERNAL_NOTIFICATION_TO,
      subject: `[Alcateia] ${pendingRequests.length} requisicao(oes) em aberto`,
      text: [
        INTERNAL_NOTIFICATION_GREETING,
        '',
        'Existem requisicoes em aberto aguardando acao.',
        '',
        ...lines,
        '',
        'Acesse o sistema para aprovar, reprovar, ajustar ou finalizar as requisicoes em aberto.'
      ].join('\n')
    });
    sent += 1;
    for (const requestItem of pendingRequests) {
      requestItem.reminderLastSentDate = today;
      requestItem.reminderLastSentAt = toISODate();
    }
  }

  if (sent) {
    await writeDatabaseCollections(db, ['formRequests']);
  }

  return { sent, requests: pendingRequests.length };
}

function msUntilNextFormReminderRun() {
  const hour = Math.min(23, Math.max(0, Number(process.env.FORM_REMINDER_HOUR || 8)));
  const now = new Date();
  const next = new Date(now);
  next.setHours(hour, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

function startFormRequestReminderJob() {
  if (String(process.env.FORM_REMINDER_ENABLED || '').toLowerCase() !== 'true') return;
  const run = async () => {
    try {
      const result = await sendDailyFormRequestReminders();
      if (result.sent) {
        console.log(`Lembretes de requisicoes enviados: ${result.sent}`);
      }
    } catch (error) {
      console.error('Falha ao enviar lembretes de requisicoes:', error.message);
    }
  };
  setTimeout(() => {
    run();
    setInterval(run, FORM_REMINDER_INTERVAL_MS);
  }, msUntilNextFormReminderRun());
}

function monthKeyForAppDate(date = new Date()) {
  return date.toLocaleDateString('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit'
  }).slice(0, 7);
}

function dayOfMonthForAppDate(date = new Date()) {
  return Number(date.toLocaleDateString('en-CA', {
    timeZone: APP_TIME_ZONE,
    day: '2-digit'
  }));
}

function todayKeyForAppDate(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: APP_TIME_ZONE });
}

function monthLabelFromKey(monthKey = '') {
  const [year, month] = String(monthKey || '').split('-').map(Number);
  if (!year || !month) return String(monthKey || '').trim();
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('pt-BR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric'
  });
}

function activeAllocatedsForStatusReportCycle(db) {
  return (db.allocateds || [])
    .filter((allocated) => allocated.active === true)
    .filter((allocated) => String(allocated.consultantEmail || '').trim())
    .filter((allocated) => db.clients.some((client) => client.id === allocated.clientId));
}

function latestStatusReportForAllocated(db, allocatedId, currentMonth) {
  return (db.statusReports || [])
    .filter((report) => report.allocatedId === allocatedId && report.referenceMonth !== currentMonth)
    .slice()
    .sort((first, second) => String(second.referenceMonth || second.reportDate || '').localeCompare(String(first.referenceMonth || first.reportDate || '')))
    .at(0) || null;
}

function buildMonthlyStatusReport(db, allocated, monthKey) {
  const client = db.clients.find((item) => item.id === allocated.clientId);
  const previous = latestStatusReportForAllocated(db, allocated.id, monthKey) || {};
  return normalizeStatusReport({
    id: createId('status_report', `${allocated.id}-${monthKey}`),
    clientId: client.id,
    allocatedId: allocated.id,
    referenceMonth: monthKey,
    period: monthLabelFromKey(monthKey),
    clientName: client.customerName,
    consultantName: allocated.consultant,
    consultantEmail: allocated.consultantEmail,
    managerName: allocated.manager,
    managerEmail: allocated.managerEmail,
    alcateiaOwner: previous.alcateiaOwner || 'Gerson',
    reportDate: `${monthKey}-01`,
    statusLight: '',
    executiveSummary: '',
    tasks: '',
    nextSteps: '',
    attentionPoints: '',
    risks: '',
    recommendedActions: '',
    governanceNote: '',
    deliveryStatus: 'Aberto',
    createdAt: toISODate(),
    updatedAt: toISODate()
  });
}

function initialConsultantPassword() {
  return process.env.CONSULTANT_INITIAL_PASSWORD || 'Alcateia123';
}

function ensureStatusReportEmailLink(text = '', url = '') {
  const body = String(text || '').trimEnd();
  const link = String(url || '').trim();
  if (!link || body.includes(link)) return body;
  return `${body}\n\nLink de acesso: ${link}`;
}

function ensureStatusReportAccessInstructions(text = '', context = {}) {
  let body = ensureStatusReportEmailLink(text, context.url);
  const accessLines = [];
  const user = String(context.userEmail || '').trim().toLowerCase();
  const password = String(context.initialPassword || '').trim();
  if (user && !body.toLowerCase().includes(user)) accessLines.push(`Usuario inicial: ${user}`);
  if (password && !body.includes(password)) accessLines.push(`Senha inicial: ${password}`);
  if (!/primeiro acesso/i.test(body)) accessLines.push('No primeiro acesso, troque a senha para continuar.');
  return accessLines.length ? `${body}\n\n${accessLines.join('\n')}` : body;
}

function statusReportMessageForClient(db, clientId = '') {
  const activeMessages = (db.statusReportMessages || []).filter((message) => message.active !== false);
  return activeMessages.find((message) => message.clientId && message.clientId === clientId)
    || activeMessages.find((message) => !message.clientId)
    || null;
}

function applyStatusReportMessageTemplate(value = '', context = {}) {
  return String(value || '')
    .replace(/\{\{\s*consultor\s*\}\}/gi, context.consultantName || '')
    .replace(/\{\{\s*cliente\s*\}\}/gi, context.clientName || '')
    .replace(/\{\{\s*periodo\s*\}\}/gi, context.monthLabel || '')
    .replace(/\{\{\s*usuario\s*\}\}/gi, context.userEmail || '')
    .replace(/\{\{\s*senha\s*\}\}/gi, context.initialPassword || '')
    .replace(/\{\{\s*link\s*\}\}/gi, context.url || '');
}

function buildStatusReportConsultantMessage({ report, allocated, db, type = 'invite' }) {
  const to = String(allocated.consultantEmail || report.consultantEmail || '').trim().toLowerCase();
  if (!to) return { sent: false, reason: 'E-mail do consultor nao informado.' };

  const url = buildStatusReportUrl(report);
  const consultantName = allocated.consultant || report.consultantName || 'consultor';
  const monthLabel = report.period || monthLabelFromKey(report.referenceMonth);
  const clientName = report.clientName || '-';
  const customMessage = statusReportMessageForClient(db, allocated.clientId);
  const context = {
    consultantName,
    clientName,
    monthLabel,
    url,
    userEmail: to,
    initialPassword: initialConsultantPassword()
  };
  const subject = customMessage?.subject
    ? applyStatusReportMessageTemplate(customMessage.subject, context)
    : type === 'reminder'
    ? `[Alcateia] Lembrete Status Report ${monthLabel}: ${consultantName}`
    : `[Alcateia] Atualizacao mensal do Status Report ${monthLabel}: ${consultantName}`;
  const text = customMessage?.body
    ? ensureStatusReportAccessInstructions(applyStatusReportMessageTemplate(customMessage.body, context), context)
    : [
      `Consultor: ${consultantName}`,
      `Cliente: ${clientName}`,
      `Periodo: ${monthLabel}`,
      `Status: ${report.deliveryStatus || 'Aberto'}`,
      `Link de acesso: ${url}`,
      `Usuario inicial: ${to}`,
      `Senha inicial: ${context.initialPassword}`,
      '',
      'No primeiro acesso, troque a senha para continuar.',
      'Atualize o Status Report do mes a partir do campo Farol e salve as informacoes para concluir a entrega.',
      'Seu acesso deve ser usado apenas neste modulo.'
    ].join('\n');

  return { to, subject, text };
}

async function sendStatusReportConsultantEmail(args) {
  const config = getSmtpConfigFromEnv();
  if (!isSmtpAccountConfigured(config)) return { sent: false, reason: 'SMTP nao configurado.' };
  const message = buildStatusReportConsultantMessage(args);
  if (!message.to) return message;
  const { to, subject, text } = message;
  await sendMail({ ...config, to, subject, text });
  return { sent: true, to };
}

const pendingStatusReportEmailsInFlight = new Set();

async function notifyPendingStatusReport(row, month, channel, smtp) {
  const { allocatedId, consultantName, clientName, reportId, email, phone } = row;
  const result = { allocatedId, consultantName, clientName };
  const period = monthLabelFromKey(month);
  const link = buildStatusReportUrl({ id: reportId, allocatedId, referenceMonth: month });
  const allocationLabel = clientName ? ` da sua alocação em ${clientName}` : '';
  const text = `Olá, ${consultantName}.\n\nSeu Status Report de ${period}${allocationLabel} está pendente. Por favor, acesse o link para preencher e salvar o relatório.\n\n${link}\n\nEquipe Alcateia`;

  if (channel === 'whatsapp') {
    return phone
      ? { ...result, status: 'ready', url: `https://wa.me/${phone}?text=${encodeURIComponent(text)}` }
      : { ...result, status: 'unavailable', detail: 'Celular com DDD ausente ou inválido.' };
  }

  if (!email) return { ...result, status: 'unavailable', detail: 'E-mail ausente ou inválido.' };
  const key = `${month}|${allocatedId}`;
  if (pendingStatusReportEmailsInFlight.has(key)) {
    return { ...result, status: 'unavailable', detail: 'Já há um envio em andamento para este relatório.' };
  }
  pendingStatusReportEmailsInFlight.add(key);
  try {
    await sendMail({ ...smtp, to: email, subject: `Alcateia | Status Report pendente de ${period}`, text });
    return { ...result, status: 'sent' };
  } catch {
    return { ...result, status: 'failed', detail: 'O servidor de e-mail não confirmou o envio.' };
  } finally {
    pendingStatusReportEmailsInFlight.delete(key);
  }
}

function statusReportCycleTargetMatches(allocated, targets = {}) {
  const targetAllocatedIds = new Set((targets.allocatedIds || []).map((item) => String(item || '').trim()).filter(Boolean));
  const targetEmails = new Set((targets.emails || []).map((item) => String(item || '').trim().toLowerCase()).filter(Boolean));
  if (!targetAllocatedIds.size && !targetEmails.size) return true;
  return targetAllocatedIds.has(String(allocated.id || '').trim())
    || targetEmails.has(String(allocated.consultantEmail || '').trim().toLowerCase());
}

function statusReportPendingAfterEmail(report = {}) {
  const deliveryStatus = String(report.deliveryStatus || '').trim().toLowerCase();
  return Boolean(report.monthlyEmailSentAt)
    && !report.consultantSubmittedAt
    && deliveryStatus !== 'salvo';
}

function statusReportCanReceiveDailyFollowup(report = {}, todayKey = '') {
  return statusReportPendingAfterEmail(report)
    && report.monthlyEmailLastReminderDate !== todayKey;
}

async function runMonthlyStatusReportCycle({
  forceInvite = false,
  forceReminder = false,
  date = new Date(),
  allocatedIds = [],
  emails = []
} = {}) {
  const monthKey = monthKeyForAppDate(date);
  const todayKey = todayKeyForAppDate(date);
  const shouldInvite = forceInvite || dayOfMonthForAppDate(date) === 1;
  const db = await readDatabaseCollections(['clients', 'allocateds', 'statusReports', 'statusReportMessages']);
  const activeAllocateds = activeAllocatedsForStatusReportCycle(db)
    .filter((allocated) => statusReportCycleTargetMatches(allocated, { allocatedIds, emails }));
  let created = 0;
  let invitesSent = 0;
  let remindersSent = 0;
  const deliveryRows = [];
  const deliveryRowIds = new Set();
  const createdReports = [];

  for (const allocated of activeAllocateds) {
    let report = db.statusReports.find((item) => item.allocatedId === allocated.id && item.referenceMonth === monthKey);
    let sentInviteThisRun = false;
    if (!report) {
      if (!shouldInvite) continue;
      report = buildMonthlyStatusReport(db, allocated, monthKey);
      db.statusReports.push(report);
      createdReports.push(report);
      created += 1;
    }
  }

  if (createdReports.length) {
    await writeDatabaseCollections(db, ['statusReports']);
  }

  for (const allocated of activeAllocateds) {
    const report = db.statusReports.find((item) => item.allocatedId === allocated.id && item.referenceMonth === monthKey);
    if (!report) continue;
    let sentInviteThisRun = false;
    if (shouldInvite && !report.monthlyEmailSentAt && !report.consultantSubmittedAt) {
      const notification = await sendStatusReportConsultantEmail({ report, allocated, db, type: 'invite' });
      report.monthlyEmailNotification = notification;
      if (notification.sent) {
        report.monthlyEmailSentAt = toISODate();
        report.monthlyEmailLastReminderDate = todayKey;
        sentInviteThisRun = true;
        invitesSent += 1;
      }
      report.updatedAt = toISODate();
    }

    const canRemind = !sentInviteThisRun
      && statusReportPendingAfterEmail(report)
      && (forceReminder || statusReportCanReceiveDailyFollowup(report, todayKey));
    if (canRemind) {
      const notification = await sendStatusReportConsultantEmail({ report, allocated, db, type: 'reminder' });
      if (notification.sent) {
        report.monthlyEmailLastReminderDate = todayKey;
        report.monthlyEmailLastReminderAt = toISODate();
        remindersSent += 1;
      }
      report.monthlyEmailNotification = notification;
      report.updatedAt = toISODate();
    }

    if (!deliveryRowIds.has(report.id)) {
      deliveryRows.push(enrichStatusReport(report, db));
      deliveryRowIds.add(report.id);
    }
  }

  const activeAllocatedById = new Map(activeAllocateds.map((allocated) => [allocated.id, allocated]));
  for (const report of db.statusReports || []) {
    if (deliveryRowIds.has(report.id)) continue;
    const allocated = activeAllocatedById.get(report.allocatedId);
    if (!allocated || !statusReportCycleTargetMatches(allocated, { allocatedIds, emails })) continue;
    const canRemind = statusReportPendingAfterEmail(report)
      && (forceReminder || statusReportCanReceiveDailyFollowup(report, todayKey));
    if (!canRemind) continue;

    const notification = await sendStatusReportConsultantEmail({ report, allocated, db, type: 'reminder' });
    if (notification.sent) {
      report.monthlyEmailLastReminderDate = todayKey;
      report.monthlyEmailLastReminderAt = toISODate();
      remindersSent += 1;
    }
    report.monthlyEmailNotification = notification;
    report.updatedAt = toISODate();
    deliveryRows.push(enrichStatusReport(report, db));
    deliveryRowIds.add(report.id);
  }

  if (created || invitesSent || remindersSent) {
    await writeDatabaseCollections(db, ['statusReports']);
  }

  return {
    monthKey,
    activeAllocateds: activeAllocateds.length,
    created,
    invitesSent,
    remindersSent,
    reports: deliveryRows
  };
}

function msUntilNextStatusReportRun() {
  const hour = Math.min(23, Math.max(0, Number(process.env.STATUS_REPORT_REMINDER_HOUR || 8)));
  const now = new Date();
  const next = new Date(now);
  next.setHours(hour, 10, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

function startStatusReportReminderJob() {
  const enabled = String(process.env.STATUS_REPORT_REMINDER_ENABLED || (isProductionRuntime() ? 'true' : 'false')).toLowerCase();
  if (enabled !== 'true') return;
  const run = async () => {
    try {
      const result = await runMonthlyStatusReportCycle();
      if (result.invitesSent || result.remindersSent) {
        console.log(`Status Report mensal: ${result.invitesSent} convite(s), ${result.remindersSent} lembrete(s).`);
      }
    } catch (error) {
      console.error('Falha no ciclo mensal de status report:', error.message);
    }
  };
  setTimeout(() => {
    run();
    setInterval(run, STATUS_REPORT_REMINDER_INTERVAL_MS);
  }, msUntilNextStatusReportRun());
}

async function withTimeout(promise, timeoutMs, message) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeDateOnly(value = '') {
  const raw = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

function normalizeMonthYear(value = '') {
  const raw = String(value || '').trim();
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  const date = normalizeDateOnly(raw);
  return date ? date.slice(0, 7) : '';
}

function dateFromISODate(dateValue) {
  const date = normalizeDateOnly(dateValue);
  if (!date) return null;
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function addUtcDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function isoFromUtcDate(date) {
  return date.toISOString().slice(0, 10);
}

function easterSundayUtc(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function brazilNationalHolidays(year) {
  const easter = easterSundayUtc(year);
  return new Set([
    `${year}-01-01`,
    `${year}-04-21`,
    `${year}-05-01`,
    `${year}-09-07`,
    `${year}-10-12`,
    `${year}-11-02`,
    `${year}-11-15`,
    `${year}-11-20`,
    `${year}-12-25`,
    isoFromUtcDate(addUtcDays(easter, -48)),
    isoFromUtcDate(addUtcDays(easter, -47)),
    isoFromUtcDate(addUtcDays(easter, -2)),
    isoFromUtcDate(addUtcDays(easter, 60))
  ]);
}

function minutesFromTime(value) {
  const match = String(value || '').trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function businessCalendarEntryApplies(entry, dateValue, clientId = '') {
  if (String(entry.date || '') !== dateValue) return false;
  const entryClientId = String(entry.clientId || '').trim();
  return !entryClientId || entryClientId === clientId;
}

function customCalendarFullDayReason(dateValue, businessCalendar = [], clientId = '') {
  const entry = businessCalendar.find((item) => (
    businessCalendarEntryApplies(item, dateValue, clientId)
    && item.allDay === true
  ));
  return entry?.reason || '';
}

function validateBusinessCalendarEntry(response, entry, db) {
  if (!entry.date || !dateFromISODate(entry.date)) {
    sendError(response, 422, 'Informe uma data valida para o calendario.');
    return true;
  }
  if (entry.clientId && !db.clients.some((client) => client.id === entry.clientId)) {
    sendError(response, 422, 'Selecione um cliente valido ou todos.');
    return true;
  }
  if (!entry.reason) {
    sendError(response, 422, 'Informe o motivo.');
    return true;
  }
  if (!entry.allDay) {
    const start = minutesFromTime(entry.startTime);
    const end = minutesFromTime(entry.endTime);
    if (start === null || end === null || end <= start) {
      sendError(response, 422, 'Informe hora inicial e final validas, com final maior que inicial.');
      return true;
    }
  }
  return false;
}

function isBusinessCalendarCollectionPath(pathname) {
  return /^\/api\/(?:business-calendar|businessCalendar)\/?$/.test(pathname);
}

function businessCalendarItemIdFromPath(pathname) {
  const match = pathname.match(/^\/api\/(?:business-calendar|businessCalendar)\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : '';
}

function workHourNonBusinessReason(dateValue, businessCalendar = [], clientId = '') {
  const date = dateFromISODate(dateValue);
  if (!date) return 'data invalida';
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return 'final de semana';
  const year = date.getUTCFullYear();
  if (brazilNationalHolidays(year).has(isoFromUtcDate(date))) return 'feriado';
  const customReason = customCalendarFullDayReason(dateValue, businessCalendar, clientId);
  if (customReason) return customReason;
  return '';
}

function businessDaysForMonth(monthYear, businessCalendar = [], clientId = '') {
  const month = normalizeMonthYear(monthYear);
  if (!month) return [];
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1, 1));
  const days = [];
  while (date.getUTCFullYear() === year && date.getUTCMonth() === monthNumber - 1) {
    const iso = isoFromUtcDate(date);
    if (!workHourNonBusinessReason(iso, businessCalendar, clientId)) days.push(iso);
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return days;
}

function activeAllocatedsForUser(allocateds = [], user = {}) {
  const email = String(user.email || '').trim().toLowerCase();
  const name = simplifyFormText(user.name || '');
  return allocateds.filter((allocated) => {
    if (allocated.active !== true) return false;
    const allocatedEmail = String(allocated.consultantEmail || '').trim().toLowerCase();
    if (email && allocatedEmail) return allocatedEmail === email;
    return name && simplifyFormText(allocated.consultant || '') === name;
  });
}

function canUserAccessAllocated(user, allocated) {
  if (isAdminUser(user)) return true;
  return activeAllocatedsForUser([allocated], user).length > 0;
}

function syncAllocatedConsultantUser(db, allocated) {
  const email = String(allocated?.consultantEmail || '').trim().toLowerCase();
  if (!email) return null;
  db.users = Array.isArray(db.users) ? db.users : [];
  db.allocateds = Array.isArray(db.allocateds) ? db.allocateds : [];
  let user = db.users.find((item) => String(item.email || '').trim().toLowerCase() === email);
  if (user) {
    syncConsultantAllocationAccess(db, user);
    return user;
  }
  const timestamp = toISODate();
  if (!activeAllocatedsForUser(db.allocateds, { email }).length) return null;
  user = {
    id: createId('user', allocated.consultant || email),
    name: allocated.consultant || email,
    email,
    role: 'Consultor',
    passwordHash: hashPassword('Alcateia123'),
    mustChangePassword: true,
    active: true,
    createdAt: timestamp,
    updatedAt: timestamp
  };
  db.users.push(user);
  return user;
}

function syncConsultantAllocationAccess(db, user) {
  if (!isConsultantUser(user)) return;
  const allocated = activeAllocatedsForUser(db.allocateds, user).length > 0;
  if (!allocated && user.active !== false) {
    user.active = false;
    user.inactiveByAllocation = true;
    user.updatedAt = toISODate();
  } else if (allocated && user.inactiveByAllocation === true) {
    user.active = true;
    delete user.inactiveByAllocation;
    user.updatedAt = toISODate();
  }
}

function syncAllocatedConsultantUserAfterChange(db, allocated) {
  syncAllocatedConsultantUser(db, allocated);
  for (const user of db.users) syncConsultantAllocationAccess(db, user);
}

async function canAccessWithUserAccount(user) {
  if (user.active !== true) return false;
  if (!isConsultantUser(user)) return true;
  const db = await readDatabaseCollections(['allocateds']);
  return activeAllocatedsForUser(db.allocateds, user).length > 0;
}

function appendCandidateMovement(db, candidate, action, user = {}, observation = '') {
  if (!candidate) return null;
  db.candidateMovements = Array.isArray(db.candidateMovements) ? db.candidateMovements : [];
  const opportunity = db.opportunities?.find((item) => item.id === candidate.opportunityId);
  const movement = normalizeCandidateMovement({
    candidateId: candidate.id,
    curriculumId: candidate.curriculumId || candidate.curriculumControlId || '',
    candidateName: candidate.name || '',
    opportunityId: candidate.opportunityId || '',
    opportunityCode: candidate.opportunityCode || opportunity?.opportunityCode || '',
    opportunityName: candidate.opportunityName || opportunity?.opportunity || '',
    action,
    stage: candidate.stage || candidate.status || '',
    observation,
    userId: user.id || '',
    userName: user.name || '',
    userEmail: user.email || '',
    date: toISODate(),
    createdAt: toISODate()
  });
  db.candidateMovements.push(movement);
  return movement;
}

function visibleWorkHoursForUser(workHours = [], allocateds = [], user = {}) {
  if (isAdminUser(user)) return workHours;
  const visibleAllocatedIds = new Set(activeAllocatedsForUser(allocateds, user).map((allocated) => allocated.id));
  return workHours.filter((entry) => visibleAllocatedIds.has(entry.allocatedId));
}

function visibleWorkHourClosuresForUser(workHourClosures = [], allocateds = [], user = {}) {
  if (isAdminUser(user)) return workHourClosures;
  const visibleAllocatedIds = new Set(activeAllocatedsForUser(allocateds, user).map((allocated) => allocated.id));
  return workHourClosures.filter((closure) => visibleAllocatedIds.has(closure.allocatedId));
}

function visibleStatusReportsForUser(statusReports = [], allocateds = [], user = {}) {
  if (isAdminUser(user)) return statusReports;
  const visibleAllocatedIds = new Set(activeAllocatedsForUser(allocateds, user).map((allocated) => allocated.id));
  const userEmail = String(user.email || '').trim().toLowerCase();
  return statusReports.filter((report) => (
    visibleAllocatedIds.has(report.allocatedId)
    || String(report.consultantEmail || '').trim().toLowerCase() === userEmail
    || String(report.createdByEmail || '').trim().toLowerCase() === userEmail
  ));
}

function canUserAccessStatusReport(user, report, allocated) {
  if (isAdminUser(user)) return true;
  const userEmail = String(user?.email || '').trim().toLowerCase();
  if (userEmail && String(report?.consultantEmail || '').trim().toLowerCase() === userEmail) return true;
  if (userEmail && String(report?.createdByEmail || '').trim().toLowerCase() === userEmail) return true;
  return allocated ? canUserAccessAllocated(user, allocated) : false;
}

const CONSULTANT_STATUS_REPORT_REQUIRED_FIELDS = [
  ['statusLight', 'Farol'],
  ['executiveSummary', 'Resumo executivo'],
  ['tasks', 'Tarefas realizadas'],
  ['nextSteps', 'Próximas atividades'],
  ['attentionPoints', 'Pontos de atenção'],
  ['risks', 'Riscos'],
  ['recommendedActions', 'Ações recomendadas'],
  ['governanceNote', 'Nota de governança']
];

function missingConsultantStatusReportFields(report = {}) {
  return CONSULTANT_STATUS_REPORT_REQUIRED_FIELDS
    .filter(([fieldName]) => !String(report[fieldName] || '').trim())
    .map(([, label]) => label);
}

function buildWorkHourEntryFromPayload(payload, allocated, user, existing = {}) {
  const date = normalizeDateOnly(payload.date ?? payload.data);
  return normalizeWorkHourEntry({
    ...existing,
    ...payload,
    id: existing.id || payload.id || createId('work_hour', `${allocated.id}-${date}`),
    allocatedId: allocated.id,
    consultantName: allocated.consultant,
    consultantEmail: allocated.consultantEmail,
    date,
    clientId: allocated.clientId,
    createdById: existing.createdById || user.id,
    createdByName: existing.createdByName || user.name,
    createdByEmail: existing.createdByEmail || user.email,
    createdAt: existing.createdAt || toISODate(),
    updatedAt: toISODate()
  });
}

function timeToMinutes(value = '') {
  const match = String(value).match(/^(\d{2}):(\d{2})$/);
  if (!match) return NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

function effectiveTimesheetPeriod(periods = [], clientId = '', monthYear = '') {
  return periods.find((period) => period.clientId === clientId && period.monthYear === monthYear)
    || periods.find((period) => !period.clientId && period.monthYear === monthYear)
    || null;
}

function validateWorkHourEntry(response, entry, db = {}, existingId = '', user = {}) {
  if (!entry.allocatedId) {
    sendError(response, 422, 'Informe o consultor alocado.');
    return true;
  }
  if (!entry.date) {
    sendError(response, 422, 'Informe a data.');
    return true;
  }
  const client = db.clients?.find((item) => item.id === entry.clientId);
  if (!client?.usesTimesheet) {
    sendError(response, 422, 'O cliente não está habilitado para usar o Timesheet.');
    return true;
  }
  if (!['simplified', 'detailed'].includes(client.timesheetMode)) {
    sendError(response, 422, 'Defina a modalidade do Timesheet no cadastro do cliente.');
    return true;
  }
  if (entry.mode !== client.timesheetMode) {
    sendError(response, 422, `Este cliente utiliza apontamento ${client.timesheetMode === 'detailed' ? 'detalhado' : 'simplificado'}.`);
    return true;
  }
  const project = db.timesheetProjects?.find((item) => item.id === entry.projectId && item.clientId === entry.clientId && item.active);
  if (!project) {
    sendError(response, 422, 'Selecione um projeto ativo do cliente.');
    return true;
  }
  entry.project = project.name;
  const period = effectiveTimesheetPeriod(db.timesheetPeriods, entry.clientId, entry.date.slice(0, 7));
  if (!period || period.status !== 'OPEN') {
    sendError(response, 422, 'O mês/ano está fechado para lançamentos.');
    return true;
  }
  if (!isAdminUser(user) && period.finalDeadline && new Date().toISOString().slice(0, 10) > period.finalDeadline) {
    sendError(response, 422, `O prazo de lançamento terminou em ${period.finalDeadline}.`);
    return true;
  }
  if (entry.mode === 'detailed') {
    const start = timeToMinutes(entry.startTime);
    const end = timeToMinutes(entry.endTime);
    if (!entry.activity || !Number.isFinite(start) || !Number.isFinite(end) || start % 15 || end % 15 || end <= start) {
      sendError(response, 422, 'Na entrada detalhada, informe atividade e horários válidos em intervalos de 15 minutos.');
      return true;
    }
    entry.hours = (end - start) / 60;
    const overlaps = (db.workHours || []).some((item) => item.id !== existingId && item.allocatedId === entry.allocatedId
      && item.date === entry.date && item.mode === 'detailed'
      && timeToMinutes(item.startTime) < end && timeToMinutes(item.endTime) > start);
    if (overlaps) {
      sendError(response, 422, 'O horário informado se sobrepõe a outro lançamento do dia.');
      return true;
    }
  }
  if (!Number.isFinite(entry.hours) || entry.hours < 0.25 || entry.hours > 24 || !Number.isInteger(entry.hours * 4)) {
    sendError(response, 422, 'As horas devem ser informadas em intervalos de 15 minutos, entre 0H15 e 24h.');
    return true;
  }
  const dayTotal = (db.workHours || []).filter((item) => item.id !== existingId && item.allocatedId === entry.allocatedId && item.date === entry.date)
    .reduce((total, item) => total + Number(item.hours || 0), 0) + Number(entry.hours);
  if (dayTotal > 24) {
    sendError(response, 422, 'O total de lançamentos do consultor não pode ultrapassar 24 horas no dia.');
    return true;
  }
  const nonBusinessReason = workHourNonBusinessReason(entry.date, db.businessCalendar || [], entry.clientId);
  if (nonBusinessReason && !entry.observation) {
    sendError(response, 422, `Informe a observacao: apontamento em ${nonBusinessReason}.`);
    return true;
  }
  return false;
}

async function notifyAdminsAboutWorkHourClosure(closure, allocated, db) {
  const config = getSmtpConfigFromEnv();
  if (!isSmtpAccountConfigured(config)) {
    return { sent: false, reason: 'SMTP nao configurado.' };
  }

  const client = db.clients.find((item) => item.id === allocated.clientId);
  const to = INTERNAL_NOTIFICATION_TO;
  await sendMail({
    ...config,
    to,
    subject: `[Alcateia] Periodo mensal finalizado: ${allocated.consultant}`,
    text: [
      `Consultor: ${allocated.consultant}`,
      `Email: ${allocated.consultantEmail || '-'}`,
      `Cliente: ${client?.customerName || '-'}`,
      `Mes: ${closure.monthYear}`,
      `Dias uteis sem apontamento: ${closure.missingBusinessDays.length ? closure.missingBusinessDays.join(', ') : 'Nenhum'}`,
      `Confirmado com dias em branco: ${closure.confirmedWithMissingDays ? 'Sim' : 'Nao'}`,
      '',
      'Acesse o sistema para consultar os apontamentos de horas trabalhadas.'
    ].join('\n')
  });
  return { sent: true, to };
}

function getApinfoCredentials() {
  const user = process.env.APINFO_USER || process.env.APINFO_CNPJ || '';
  const password = process.env.APINFO_PASSWORD || process.env.APINFO_SENHA || '';
  return {
    user,
    password,
    configured: Boolean(user && password)
  };
}

function enabledSearchSources(filter) {
  return [
    filter.searchApinfo ? 'APINFO' : '',
    filter.searchLinkedin ? 'LINKEDIN' : '',
    filter.searchAlcateia ? 'ALCATEIA' : ''
  ].filter(Boolean);
}

async function fetchPublicText(url) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 Gestao-do-Negocio-Alcateia',
      'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8'
    }
  });
  const buffer = await response.arrayBuffer();
  return new TextDecoder('utf-8').decode(buffer);
}

function normalizeLookupText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function findCurriculumForSelectedCandidate(candidate, db) {
  const candidateName = normalizeLookupText(candidate.name);
  return db.curriculums.find((curriculum) => (
    candidate.curriculumId
    && (curriculum.id === candidate.curriculumId || curriculum.id_controle === candidate.curriculumId)
  )) || db.curriculums.find((curriculum) => normalizeLookupText(curriculum.nome) === candidateName);
}

function uniqueEmails(values = []) {
  return Array.from(new Set(
    values
      .flatMap((value) => extractEmailsFromText(value))
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  ));
}

function normalizeWhatsappPhone(value = '') {
  let digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';

  digits = digits.replace(/^0+/, '');
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  if (!/^55\d{10,11}$/.test(digits) && !/^\d{11,15}$/.test(digits)) return '';
  return digits;
}

function extractPhonesFromText(value = '') {
  const text = String(value ?? '');
  const matches = text.match(/(?:\+?\d[\d\s().-]{8,}\d)/g) || [];
  return matches
    .map(normalizeWhatsappPhone)
    .filter(Boolean);
}

function uniquePhones(values = []) {
  return Array.from(new Set(values.flatMap((value) => {
    if (Array.isArray(value)) return value.flatMap((item) => extractPhonesFromText(item));
    return extractPhonesFromText(value);
  })));
}

function meaningfulOutreachValue(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return value.map(meaningfulOutreachValue).filter(Boolean).join(', ');
  }
  const normalized = repairEncodingArtifacts(String(value)).replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  const placeholder = normalizeLookupText(normalized);
  if (['-', 'nao informado', 'nao informada', 'nao se aplica', 'n/a', 'selecione'].includes(placeholder)) return '';
  return normalized;
}

function opportunityOutreachBoolean(value) {
  if (value === true || value === 1) return true;
  return ['true', '1', 'sim', 'yes'].includes(normalizeLookupText(value));
}

function opportunityOutreachFirst(opportunity, fields = []) {
  for (const field of fields) {
    const value = meaningfulOutreachValue(opportunity?.[field]);
    if (value) return value;
  }
  return '';
}

function formatOutreachDate(value) {
  const normalized = meaningfulOutreachValue(value);
  if (!normalized) return '';
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : normalized;
}

function formatOutreachMoney(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amount);
}

function opportunityAllowsClientDisclosure(opportunity = {}) {
  return ![
    opportunity.confidential,
    opportunity.clientConfidential,
    opportunity.hideClient,
    opportunity.doNotDiscloseClient
  ].some(opportunityOutreachBoolean);
}

export function registeredCandidateContacts(candidate = {}, db = {}) {
  const curriculum = findCurriculumForSelectedCandidate(candidate, db) || {};
  const emails = uniqueEmails([
    candidate.personalEmail,
    candidate.privateEmail,
    candidate.email,
    candidate.emails,
    candidate.consultantEmail,
    candidate.candidateEmail,
    curriculum.personalEmail,
    curriculum.email,
    curriculum.emails
  ]).filter((email) => !email.endsWith(`@${ALCATEIA_EMAIL_DOMAIN}`));
  const phones = uniquePhones([
    candidate.whatsapp,
    candidate.whatsApp,
    candidate.personalPhone,
    candidate.mobile,
    candidate.celular,
    candidate.telefone,
    candidate.phone,
    candidate.phones,
    curriculum.whatsapp,
    curriculum.whatsApp,
    curriculum.personalPhone,
    curriculum.mobile,
    curriculum.celular,
    curriculum.telefone,
    curriculum.phone,
    curriculum.phones
  ]);
  return { emails, phones, curriculum };
}

export function buildOpportunityCandidateOutreach({ candidate = {}, opportunity = {}, client = {}, user = {} } = {}) {
  const opportunityName = meaningfulOutreachValue(opportunity.opportunity) || 'Oportunidade Alcateia';
  const subject = `Oportunidade | ${opportunityName}`;
  const userName = meaningfulOutreachValue(user.name) || 'Equipe Alcateia';
  const candidateName = meaningfulOutreachValue(candidate.name) || 'tudo bem';
  const jobDescription = meaningfulOutreachValue(opportunity.jobDescription) || opportunityName;
  const clientName = opportunityAllowsClientDisclosure(opportunity)
    ? meaningfulOutreachValue(client.customerName || client.name)
    : '';
  const disclosedValue = [
    opportunity.discloseContractValue,
    opportunity.shareContractValueWithCandidates,
    opportunity.valueDisclosureAuthorized
  ].some(opportunityOutreachBoolean)
    ? formatOutreachMoney(opportunity.contractValue || opportunity.salary || opportunity.candidateRate)
    : '';

  const details = [
    ['Cliente', clientName],
    ['Código', opportunityOutreachFirst(opportunity, ['clientOpportunityCode', 'opportunityCode'])],
    ['Skill principal', opportunityOutreachFirst(opportunity, ['coreSkill', 'mainSkill', 'principalSkill', 'skill', 'competency'])],
    ['Senioridade', opportunityOutreachFirst(opportunity, ['seniority', 'seniorityLevel', 'level'])],
    ['Modelo de trabalho', opportunityOutreachFirst(opportunity, ['workModel', 'workArrangement'])],
    ['Localidade', opportunityOutreachFirst(opportunity, ['workLocation', 'jobLocation', 'location', 'city'])],
    ['Tipo de contratação', opportunityOutreachFirst(opportunity, ['contractType', 'hiringType'])],
    ['Modelo da oportunidade', opportunityOutreachFirst(opportunity, ['model'])],
    ['Início previsto', formatOutreachDate(opportunityOutreachFirst(opportunity, ['startDate', 'projectStartDate', 'expectedStartDate']))],
    ['Duração', opportunityOutreachFirst(opportunity, ['duration', 'projectDuration'])],
    ['Carga horária', opportunityOutreachFirst(opportunity, ['workload', 'workloadHours', 'weeklyHours', 'hours'])],
    ['Quantidade de vagas', Number(opportunity.quantity) > 0 ? String(Number(opportunity.quantity)) : ''],
    ['Idioma', opportunityOutreachFirst(opportunity, ['language', 'languages', 'languageRequirement'])],
    ['Requisitos', opportunityOutreachFirst(opportunity, ['mandatoryRequirements', 'requirements', 'requiredSkills'])],
    ['Desejáveis', opportunityOutreachFirst(opportunity, ['desirableRequirements', 'desirables', 'niceToHave'])],
    ['Remuneração/valor', disclosedValue],
    ['Informações adicionais', opportunityOutreachFirst(opportunity, ['candidateDetails', 'candidateNotes', 'publicObservation', 'additionalCandidateInformation'])]
  ].filter(([, value]) => meaningfulOutreachValue(value));

  const detailLines = details.map(([label, value]) => `${label}: ${value}`);
  const body = [
    `Olá, ${candidateName}.`,
    '',
    `Aqui é ${userName}, da Alcateia Consulting.`,
    'Estamos selecionando profissionais para a oportunidade abaixo, e seu perfil chamou nossa atenção.',
    '',
    `Oportunidade: ${opportunityName}`,
    '',
    'Descrição da oportunidade:',
    jobDescription,
    ...(detailLines.length ? ['', 'Detalhes da oportunidade:', ...detailLines] : []),
    '',
    'Você tem interesse nesta oportunidade? Em caso positivo, por favor, envie três opções de dia e horário para uma conversa rápida.',
    '',
    'Atenciosamente,',
    userName,
    'Alcateia Consulting'
  ].join('\n').trim();

  return { subject, title: subject, body, details };
}

async function extractCandidateEmails(candidate, credentials, db) {
  const curriculum = findCurriculumForSelectedCandidate(candidate, db);
  const candidateEmails = uniqueEmails([
    candidate.email,
    candidate.emails,
    candidate.consultantEmail,
    candidate.candidateEmail,
    candidate.observation,
    candidate.candidateMessage,
    candidate.link,
    curriculum?.email,
    curriculum?.observacoes_entrevista
  ]);

  if (!candidate.link) return candidateEmails;

  try {
    let linkEmails = [];
    if (/apinfo2?\.com/i.test(candidate.link) && credentials.configured) {
      linkEmails = await extractApinfoCandidateEmails(credentials, candidate.link);
    } else {
      const text = await fetchPublicText(candidate.link);
      linkEmails = extractEmailsFromText(text);
    }

    return uniqueEmails([...candidateEmails, ...linkEmails]);
  } catch {
    return candidateEmails;
  }
}

async function extractCandidatePhones(candidate, credentials, db) {
  const curriculum = findCurriculumForSelectedCandidate(candidate, db);
  const candidatePhones = uniquePhones([
    candidate.phone,
    candidate.phones,
    candidate.telefone,
    candidate.whatsapp,
    candidate.observation,
    candidate.candidateMessage,
    curriculum?.telefone,
    curriculum?.phone,
    curriculum?.whatsapp,
    curriculum?.observacoes_entrevista,
    curriculum?.experiencia_profissional
  ]);

  if (!candidate.link) return candidatePhones;

  try {
    let linkText = '';
    if (/apinfo2?\.com/i.test(candidate.link) && credentials.configured) {
      linkText = await extractApinfoCandidateText(credentials, candidate.link);
    } else {
      linkText = await fetchPublicText(candidate.link);
    }
    return uniquePhones([...candidatePhones, linkText]);
  } catch {
    return candidatePhones;
  }
}

export function buildCandidateEmailBody(rows, candidateMessage = '', signature = '') {
  const names = rows.map((row) => row.name).filter(Boolean);
  const greetingName = names.length === 1 ? names[0] : names.join(', ');
  return [
    `Olá, ${greetingName || 'candidato'}.`,
    '',
    candidateMessage || '',
    '',
    normalizeEmailSignature(signature)
  ].join('\n').trim();
}

function buildCandidateMailto(to, subject, body) {
  const recipients = (Array.isArray(to) ? to : String(to ?? '').split(/[;,]/))
    .map((item) => String(item).trim())
    .filter(Boolean);
  const addressList = recipients
    .map((email) => encodeURIComponent(email).replace(/%40/g, '@'))
    .join(',');
  return `mailto:${addressList}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildOutlookComposeLink(to, subject, body) {
  const recipient = Array.isArray(to) ? to[0] : String(to || '').split(/[;,]/)[0];
  const params = new URLSearchParams({
    to: String(recipient || '').trim(),
    subject,
    body
  });
  return `https://outlook.office.com/mail/deeplink/compose?${params.toString()}`;
}

function opportunityLabelForCandidate(candidate, db) {
  const opportunity = db.opportunities.find((item) => item.id === candidate.opportunityId);
  return [
    candidate.opportunityCode || opportunity?.opportunityCode,
    candidate.opportunityName || opportunity?.opportunity
  ].filter(Boolean).join(' - ') || 'uma oportunidade';
}

function buildCandidateWhatsappBody(candidate, db, user, candidateMessage = '') {
  return [
    `Olá, ${candidate.name || 'candidato'}.`,
    '',
    `Sou ${user?.name || 'Alcateia'} da Alcateia. Temos uma oportunidade de ${opportunityLabelForCandidate(candidate, db)}.`,
    '',
    candidateMessage || candidate.candidateMessage || '',
    '',
    'Se preferir não receber oportunidades por WhatsApp, responda SAIR.'
  ].filter((line, index, lines) => line || lines[index - 1]).join('\n').trim();
}

function buildWhatsappLink(phone, message) {
  return `https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(message)}`;
}


async function loadLocalCurriculumFallback(localDb) {
  if (Array.isArray(localDb?.curriculums) && localDb.curriculums.length) {
    return localDb.curriculums;
  }

  const fileDb = await readLocalDatabase().catch(() => ({ curriculums: [] }));
  return Array.isArray(fileDb.curriculums) ? fileDb.curriculums : [];
}

async function loadCurriculumsForBootstrap(localDb) {
  if (!isMongoTalentosConfigured()) {
    const fallbackCurriculums = await loadLocalCurriculumFallback(localDb);
    return {
      curriculums: fallbackCurriculums,
      source: 'local_json',
      stats: { total_candidatos: fallbackCurriculums.length },
      error: ''
    };
  }

  try {
    const mongoResponse = await getCurriculumsFromMongo();
    const stats = await getMongoTalentStats().catch(() => ({ total_candidatos: mongoResponse.total }));
    const fallbackCurriculums = mongoResponse.curriculums.length
      ? []
      : await loadLocalCurriculumFallback(localDb);

    if (!mongoResponse.curriculums.length && fallbackCurriculums.length) {
      return {
        curriculums: fallbackCurriculums,
        source: 'local_json_fallback',
        stats: {
          ...stats,
          total_lido_na_tela: fallbackCurriculums.length,
          limite_leitura: mongoResponse.limit
        },
        error: 'MongoDB de talentos retornou 0 curriculo(s). Usando data/database.json para evitar consulta em base vazia. Verifique MONGODB_DB e MONGODB_CURRICULUM_COLLECTION.'
      };
    }

    return {
      curriculums: mongoResponse.curriculums,
      source: 'mongodb',
      stats: {
        ...stats,
        total_lido_na_tela: mongoResponse.curriculums.length,
        limite_leitura: mongoResponse.limit
      },
      error: ''
    };
  } catch (error) {
    const fallbackCurriculums = await loadLocalCurriculumFallback(localDb);
    return {
      curriculums: fallbackCurriculums,
      source: 'local_json_fallback',
      stats: { total_candidatos: fallbackCurriculums.length },
      error: `Falha ao conectar no MongoDB. Usando data/database.json. Detalhe: ${error.message}`
    };
  }
}

async function buildWorkspaceBootstrap(view, scope, auth) {
  const consultant = isConsultantUser(auth.user);
  const useMongoTalents = isMongoTalentosConfigured();
  const collections = [...scope.collections];
  if (!useMongoTalents && (scope.catalog || scope.talent)) collections.push('curriculums');
  const [db, talentStats, curriculumTemplates] = await Promise.all([
    collections.length ? readDatabaseCollections(collections) : auth.db,
    scope.talent && useMongoTalents ? getMongoTalentStats({ totalOnly: true }) : null,
    scope.talent ? listCurriculumTemplates().catch(() => []) : null
  ]);

  if (scope.catalog) {
    db.curriculums = useMongoTalents ? await getCurriculumCatalogFromMongo() : db.curriculums.map(curriculumCatalogEntry);
  }

  const allocateds = consultant ? activeAllocatedsForUser(db.allocateds, auth.user) : db.allocateds;
  const clientIds = new Set(allocateds.map((row) => row.clientId));
  const formRequests = visibleFormRequestsForUser(db.formRequests, auth.user);
  const projectAvailable = (row) => !consultant || clientIds.has(row.clientId);
  const projections = {
    clients: () => consultant ? db.clients.filter((row) => clientIds.has(row.id)) : db.clients,
    formRequests: () => formRequests,
    formRequestObservations: () => visibleFormRequestObservationsForUser(
      mergedFormRequestObservations(db.formRequests, db.formRequestObservations), formRequests
    ),
    cvFilters: () => db.cvFilters.map((row) => enrichCvFilter(row, db)),
    candidates: () => scope.catalog ? db.candidates.map((row) => enrichCandidate(row, db)) : db.candidates,
    selectedCandidates: () => scope.catalog ? db.selectedCandidates.map((row) => enrichSelectedCandidate(row, db)) : db.selectedCandidates,
    allocateds: () => allocateds.map((row) => isConsultantUser(auth.user)
      ? enrichAllocated({ ...row, pricing: undefined }, db)
      : enrichAllocated(row, db)),
    workHours: () => visibleWorkHoursForUser(db.workHours, db.allocateds, auth.user),
    workHourClosures: () => {
      const rows = visibleWorkHourClosuresForUser(db.workHourClosures, db.allocateds, auth.user);
      return isConsultantUser(auth.user) ? rows.map(omitFinancialSnapshot) : rows;
    },
    timesheetProjects: () => db.timesheetProjects.filter(projectAvailable),
    timesheetPeriods: () => {
      const rows = db.timesheetPeriods.filter((row) => !row.clientId || projectAvailable(row));
      return isConsultantUser(auth.user) ? rows.map(omitFinancialSnapshot) : rows;
    },
    rateCards: () => db.rateCards.map((row) => enrichRateCard(row, db)),
    statusReports: () => visibleStatusReportsForUser(db.statusReports, db.allocateds, auth.user).map((row) => enrichStatusReport(row, db)),
    statusReportMessages: () => db.statusReportMessages.map((row) => enrichStatusReportMessage(row, db)),
    candidatePool: () => db.candidatePool.map((row) => enrichCandidatePool(row, db))
  };
  const payload = Object.fromEntries(scope.collections.map((key) => [key, projections[key]?.() ?? db[key]]));

  if (scope.catalog) payload.curriculums = db.curriculums;
  if (scope.talent) {
    payload.curriculumTemplates = curriculumTemplates;
    payload.talentSource = useMongoTalents ? 'mongodb' : 'local_json';
    payload.talentStats = talentStats || { total_candidatos: db.curriculums.length };
    payload.talentError = '';
  }
  if (view === 'dashboard') payload.indicators = calculateIndicators({ ...db, allocateds });

  return {
    ...payload,
    users: (consultant ? [auth.user] : auth.db.users).map(sanitizeUser),
    currentUser: sanitizeUser(auth.user),
    stages: CANDIDATE_STAGES,
    aderenciaOptions: CANDIDATE_ADERENCIA_OPTIONS,
    candidatePoolProfiles: CANDIDATE_POOL_PROFILES,
    candidatePoolStatuses: CANDIDATE_POOL_STATUSES,
    candidatePoolSkillFields: CANDIDATE_POOL_SKILL_FIELDS,
    opportunityModels: OPPORTUNITY_MODELS,
    localIntakeEnabled: (productionIntake || process.env.LOCAL_INTAKE_MODE === 'true') && !consultant,
    opportunityStatuses: OPPORTUNITY_STATUSES,
    opportunityContractTypes: OPPORTUNITY_CONTRACT_TYPES,
    opportunityWorkModels: OPPORTUNITY_WORK_MODELS,
    brazilUfs: BRAZIL_UFS
  };
}
function normalizeSearchText(value = '') {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_/|]+/g, ' ')
    .replace(/[^a-z0-9+#.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CITY_COORDINATES_BR = Object.freeze({
  'sp|sao paulo': [-23.5505, -46.6333],
  'sp|guarulhos': [-23.4543, -46.5337],
  'sp|osasco': [-23.5329, -46.7918],
  'sp|barueri': [-23.5106, -46.8761],
  'sp|santana de parnaiba': [-23.4439, -46.9178],
  'sp|taboao da serra': [-23.6019, -46.7526],
  'sp|santo andre': [-23.6639, -46.5383],
  'sp|sao bernardo do campo': [-23.6914, -46.5646],
  'sp|sao caetano do sul': [-23.6229, -46.5548],
  'sp|maua': [-23.6678, -46.4613],
  'sp|diadema': [-23.6813, -46.6205],
  'sp|cotia': [-23.6022, -46.9190],
  'sp|jandira': [-23.5275, -46.9023],
  'sp|itapevi': [-23.5488, -46.9347],
  'sp|carapicuiba': [-23.5227, -46.8350],
  'sp|mogi das cruzes': [-23.5208, -46.1854],
  'sp|suzano': [-23.5425, -46.3108],
  'sp|poa': [-23.5286, -46.3447],
  'sp|itaquaquecetuba': [-23.4864, -46.3483],
  'sp|jundiai': [-23.1857, -46.8978],
  'sp|campinas': [-22.9056, -47.0608],
  'sp|sorocaba': [-23.5015, -47.4526],
  'sp|santos': [-23.9608, -46.3336],
  'sp|sao jose dos campos': [-23.2237, -45.9009],
  'sp|taubate': [-23.0264, -45.5553],
  'rj|rio de janeiro': [-22.9068, -43.1729],
  'mg|belo horizonte': [-19.9167, -43.9345],
  'pr|curitiba': [-25.4284, -49.2733],
  'sc|florianopolis': [-27.5949, -48.5482],
  'rs|porto alegre': [-30.0346, -51.2177],
  'df|brasilia': [-15.7939, -47.8828],
  'go|goiania': [-16.6869, -49.2648],
  'ba|salvador': [-12.9777, -38.5016],
  'pe|recife': [-8.0476, -34.8770],
  'ce|fortaleza': [-3.7319, -38.5267]
});

function cityCoordinateKey(uf, city) {
  return `${normalizeSearchText(uf)}|${normalizeSearchText(city)}`;
}

function haversineKm([lat1, lon1], [lat2, lon2]) {
  const radius = 6371;
  const toRadians = (value) => (Number(value) * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(a));
}

function expandCityRadiusFilter(filter, radiusKm = 50) {
  const configuredLocations = String(filter.locations || '')
    .split(';')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      const [city, state] = value.split('/').map((part) => String(part || '').trim());
      return { city, state: state.toUpperCase() };
    })
    .filter((value) => value.city);
  const city = String(filter.city || '').trim();
  const uf = String(filter.state || '').trim().toUpperCase();
  const targets = configuredLocations.length ? configuredLocations : (city ? [{ city, state: uf }] : []);
  if (!targets.length) {
    return {
      ...filter,
      cityRadiusCities: [],
      cityRadiusLocations: [],
      cityRadiusKm: 0,
      cityRadiusMessage: 'Cidade nao selecionada: filtro por cidade nao aplicado.'
    };
  }

  const cityRadiusLocations = targets.map((target) => {
    const center = CITY_COORDINATES_BR[cityCoordinateKey(target.state, target.city)];
    const cities = center
      ? Object.entries(CITY_COORDINATES_BR)
        .filter(([key, coordinates]) => {
          const [candidateUf] = key.split('|');
          return (!target.state || candidateUf === normalizeSearchText(target.state))
            && haversineKm(center, coordinates) <= radiusKm;
        })
        .map(([key, coordinates]) => ({ city: key.split('|')[1], distance: haversineKm(center, coordinates) }))
        .sort((first, second) => first.distance - second.distance)
        .map((item) => item.city)
      : [target.city];
    return {
      city: target.city,
      state: target.state,
      cities: Array.from(new Set(cities))
    };
  });
  const cityRadiusCities = Array.from(new Set(cityRadiusLocations.flatMap((target) => target.cities)));

  return {
    ...filter,
    cityRadiusCities,
    cityRadiusLocations,
    cityRadiusKm: radiusKm,
    cityRadiusMessage: `Localidade solicitada: ${filter.locations || `${city}/${uf || '-'}`}. Consideradas cidades em um raio de ${radiusKm} km; disponibilidade presencial deve ser confirmada.`
  };
}

export function buildCandidateLifecycleMessage(type, candidateName, opportunityName = '', opportunityStatus = '') {
  const name = String(candidateName || 'Candidato').trim();
  const opportunity = String(opportunityName || '').trim();
  if (type === 'dtt-closed') {
    return [
      `Olá, ${name}.`,
      '',
      `Agradecemos sua participação no processo referente à oportunidade ${opportunity || 'em questão'}.`,
      '',
      'Recebemos a confirmação de que a oportunidade foi encerrada pela empresa contratante. Por esse motivo, o processo seletivo relacionado a essa vaga está sendo finalizado.',
      '',
      'Agradecemos seu interesse e sua disponibilidade. Seu perfil permanecerá em nosso Banco de Talentos para futuras oportunidades compatíveis com sua experiência.',
      '',
      'Atenciosamente,',
      'Alcateia Consulting'
    ].join('\n');
  }
  if (type === 'selected') {
    return [`Olá ${name}`, '', 'Tudo bem?', '', `Avaliamos o seu CV e nosso analista de RH entendeu que ele tem aderência à oportunidade ${opportunity}.`, '', 'Manteremos contato para atualização sobre a evolução do processo.', '', 'Atenciosamente'].join('\n');
  }
  if (type === 'rejected') {
    return [`Olá ${name}`, '', ['closed', 'lost'].includes(String(opportunityStatus).toLowerCase())
        ? `Informamos que a oportunidade ${opportunity || 'à qual você estava vinculado(a)'} foi encerrada. Por esse motivo, sua participação neste processo seletivo foi concluída.`
        : `Sua participação no processo seletivo para ${opportunity ? `a oportunidade ${opportunity}` : 'esta oportunidade'} foi encerrada.`, '', 'Agradecemos seu interesse e o tempo dedicado ao processo seletivo.', '', 'Atenciosamente,', 'Alcateia Consulting'].join('\n');
  }
  throw new Error(`Tipo de mensagem de candidato inválido: ${type}`);
}

async function sendCandidateLifecycleEmail({ db, record, type, persist }) {
  const persistCandidate = persist;
  const opportunity = db.opportunities.find((item) => item.id === record.opportunityId);
  const curriculum = findCurriculumForSelectedCandidate(record, db)
    || await resolveCandidateCurriculum(db, record.curriculumId);
  const recoveredEmails = curriculum?.email
    ? [curriculum.email]
    : await extractCandidateEmails(record, getApinfoCredentials(), db);
  const email = String(recoveredEmails[0] || '').trim().toLowerCase();
  const cycle = Math.max(1, Number(record.processCycle || 1));
  const eventKey = `${type}:${record.opportunityId}:${cycle}`;
  record.notifications = Array.isArray(record.notifications) ? record.notifications : [];
  const existing = record.notifications.find((item) => item.eventKey === eventKey);
  if (existing) return existing;

  const notification = { eventKey, type, opportunityId: record.opportunityId, processCycle: cycle, to: email, status: 'sending', createdAt: toISODate(), sentAt: '', error: '' };
  persist = async () => {
    await writeEmailLog(lifecycleLog(record, notification, opportunity, getSmtpConfigFromEnv().from));
    await persistCandidate();
  };
  record.notifications.push(notification);
  await persist();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    notification.status = 'skipped';
    notification.error = 'Candidato sem e-mail válido.';
    await persist();
    return notification;
  }
  if ((type === 'dtt-closed' || type === 'rejected') && ['closed', 'lost'].includes(String(opportunity?.status).toLowerCase())) {
    const prior = [...(db.candidates || []), ...(db.selectedCandidates || [])]
      .flatMap(item => item.notifications || [])
      .find(item => item !== notification && item.type === type
        && item.opportunityId === record.opportunityId
        && String(item.to || '').trim().toLowerCase() === email
        && item.status === 'sent');
    if (prior) {
      notification.status = 'skipped';
      notification.error = 'Reprovação já enviada a este e-mail para esta oportunidade; duplicidade evitada.';
      await persist();
      return notification;
    }
  }
  const smtpConfig = getSmtpConfigFromEnv();
  if (!isSmtpAccountConfigured(smtpConfig)) {
    notification.status = 'failed';
    notification.error = 'SMTP não configurado.';
    await persist();
    return notification;
  }
  try {
    await sendMail({
      ...smtpConfig,
      to: email,
      subject: type === 'selected'
        ? `[Alcateia] Processo seletivo - ${opportunity?.opportunity || 'Oportunidade'}`
        : type === 'dtt-closed'
          ? `[Alcateia] Atualização sobre a oportunidade — ${opportunity?.opportunity || 'Oportunidade'}`
          : '[Alcateia] Atualização do processo seletivo',
      text: buildCandidateLifecycleMessage(type, record.name || curriculum?.nome, opportunity?.opportunity, opportunity?.status)
    });
    notification.status = 'sent';
    notification.sentAt = toISODate();
  } catch (error) {
    notification.status = 'failed';
    notification.error = String(error.message || error);
  }
  await persist();
  return notification;
}

function appendUniqueParagraph(currentValue, paragraph) {
  const current = String(currentValue || '').trim();
  const addition = String(paragraph || '').trim();
  if (!addition || current.includes(addition)) return current;
  return [current, addition].filter(Boolean).join('\n\n');
}

function appendRecordObservationOnce(db, entityType, entityId, text, user) {
  const normalizedText = repairEncodingArtifacts(text || '').trim();
  const exists = (db.recordObservations || []).some((observation) => (
    observation.entityType === entityType
    && observation.entityId === entityId
    && repairEncodingArtifacts(observation.observation || '').trim() === normalizedText
  ));
  return exists ? null : appendRecordObservation(db, entityType, entityId, normalizedText, user);
}

function linkedCandidateGroupsForOpportunity(db, opportunityId) {
  const groups = new Map();
  for (const record of [...(db.candidates || []), ...(db.selectedCandidates || [])]) {
    if (record.opportunityId !== opportunityId) continue;
    const key = dttReconciliationInternals.candidateIdentity(record);
    if (!key || key === 'name:') continue;
    const group = groups.get(key) || [];
    group.push(record);
    groups.set(key, group);
  }
  return groups;
}

export async function applyDttReconciliationSelection({
  db,
  batch,
  selectedKeys,
  user = {},
  persist = async () => {},
  sendNotification = sendCandidateLifecycleEmail,
  now = new Date()
}) {
  const keys = new Set((selectedKeys || []).map((value) => String(value || '').trim()).filter(Boolean));
  if (!keys.size) {
    const error = new Error('Selecione ao menos uma divergência para atualizar.');
    error.statusCode = 422;
    throw error;
  }

  const selectedRows = (batch?.rows || []).filter((row) => keys.has(row.key));
  if (selectedRows.length !== keys.size) {
    const error = new Error('A seleção contém linhas que não pertencem à conciliação atual. Recarregue a planilha.');
    error.statusCode = 409;
    throw error;
  }

  const timestamp = toISODate(now);
  const closingDate = timestamp.slice(0, 10);
  const updated = [];
  const skipped = [];
  const emailQueue = [];

  for (const row of selectedRows) {
    const opportunity = (db.opportunities || []).find((item) => item.id === row.opportunityId);
    const client = opportunity ? (db.clients || []).find((item) => item.id === opportunity.clientId) : null;
    const proposedStatus = String(row.proposedStatus || '');
    if (!opportunity || !dttReconciliationInternals.isDttClientName(client?.customerName || opportunity.clientName)) {
      skipped.push({ key: row.key, reason: 'Oportunidade DTT não encontrada.' });
      continue;
    }
    if (!dttReconciliationInternals.FINAL_AUTO_STATUSES.has(proposedStatus)) {
      skipped.push({ key: row.key, opportunityId: opportunity.id, reason: 'Status exige análise manual.' });
      continue;
    }
    if (opportunity.status !== 'Open') {
      skipped.push({ key: row.key, opportunityId: opportunity.id, reason: `Status atual já é ${opportunity.status}.` });
      continue;
    }

    const previousStatus = opportunity.status;
    opportunity.status = proposedStatus;
    opportunity.updatedAt = timestamp;
    if (['Closed', 'LOST'].includes(proposedStatus) && !String(opportunity.closingDate || '').trim()) {
      opportunity.closingDate = closingDate;
    }
    const opportunityObservation = `Oportunidade atualizada automaticamente pela conciliação DTT a partir da planilha "${batch.fileName}". Status informado pela DTT: ${row.sourceStatus || proposedStatus}. Status anterior: ${previousStatus}. Status aplicado: ${proposedStatus}.`;
    opportunity.observation = appendUniqueParagraph(opportunity.observation, opportunityObservation);
    appendRecordObservationOnce(db, 'opportunity', opportunity.id, opportunityObservation, user);

    const groups = linkedCandidateGroupsForOpportunity(db, opportunity.id);
    if (['Closed', 'LOST'].includes(proposedStatus)) {
      const candidateObservation = `Oportunidade ${opportunity.opportunity} encerrada automaticamente devido ao aviso de status da DTT na planilha de conciliação.`;
      for (const records of groups.values()) {
        for (const record of records) {
          record.observation = appendUniqueParagraph(record.observation, candidateObservation);
          appendRecordObservationOnce(db, 'candidate', record.id, candidateObservation, user);
          const curriculum = findCurriculumForSelectedCandidate(record, db);
          if (curriculum) appendCurriculumObservationOnce(db, curriculum, candidateObservation, user, record.curriculumId);
          const changed = rejectCandidateRecord(record, user, candidateObservation, timestamp);
          if (changed && (db.candidates || []).includes(record)) {
            appendCandidateMovement(db, record, 'Alterou etapa para Reprovado', user, candidateObservation);
          }
        }
        const primary = records.find((record) => (db.candidates || []).includes(record)) || records[0];
        if (primary) emailQueue.push({ opportunityId: opportunity.id, record: primary });
      }
    }

    updated.push({
      key: row.key,
      opportunityId: opportunity.id,
      opportunityCode: opportunity.opportunityCode,
      opportunity: opportunity.opportunity,
      previousStatus,
      status: proposedStatus,
      linkedCandidateCount: groups.size
    });
  }

  await persist();

  const notifications = [];
  for (const item of emailQueue) {
    const notification = await sendNotification({
      db,
      record: item.record,
      type: 'dtt-closed',
      persist
    });
    notifications.push({
      opportunityId: item.opportunityId,
      candidateId: item.record.id,
      candidateName: item.record.name,
      ...notification
    });
  }

  return {
    updated,
    skipped,
    notifications,
    emailSummary: {
      sent: notifications.filter((item) => item.status === 'sent').length,
      skipped: notifications.filter((item) => item.status === 'skipped').length,
      failed: notifications.filter((item) => item.status === 'failed').length
    }
  };
}

function splitSearchTermsForCv(value = '') {
  return Array.from(new Set(
    normalizeSearchText(value)
      .split(' ')
      .map((term) => term.trim())
      .filter((term) => term.length >= 2)
  ));
}

function searchableTextFromValue(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();

  if (Array.isArray(value)) {
    return value.map((item) => searchableTextFromValue(item, seen)).filter(Boolean).join(' ');
  }

  if (typeof value === 'object') {
    if (seen.has(value)) return '';
    seen.add(value);

    return Object.entries(value)
      .filter(([key]) => key !== '_id')
      .map(([, item]) => searchableTextFromValue(item, seen))
      .filter(Boolean)
      .join(' ');
  }

  return String(value);
}

function curriculumTextForAlcateia(curriculum = {}) {
  return searchableTextFromValue(curriculum);
}

function shortSearchText(value = '', maxLength = 180) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function evaluateAlcateiaCurriculum(curriculum, filter) {
  return evaluateInternalCandidateForFilter(curriculum, filter);
}

async function searchAlcateiaCandidates(filter, limit = 50) {
  const requestedLimit = limit === 1000 ? Infinity : Math.max(1, Math.min(50, Number(filter.resultLimit || limit || 50)));
  if (!isMongoTalentosConfigured()) return { totalFound: 0, results: [], rejectedResults: [], error: 'MongoDB não configurado', message: 'ALCATEIA: MongoDB não configurado.' };
  const mongoResponse = await getCurriculumsFromMongo({ all: true });
  const curriculums = Array.isArray(mongoResponse.curriculums) ? mongoResponse.curriculums : [];
  const rows = [];
  for (let index = 0; index < curriculums.length; index += 1) {
    rows.push(evaluateAlcateiaCurriculum(curriculums[index], filter).row);
    // Let progress requests run while scoring a large collection.
    if (index % 10 === 9) await new Promise(resolve => setImmediate(resolve));
  }
  rows.sort((a, b) => b.score - a.score || b.sourceUpdatedAtTime - a.sourceUpdatedAtTime);
  const stats = screeningStats(rows, mongoResponse.total ?? curriculums.length);
  return {
    totalFound: mongoResponse.total ?? curriculums.length, stats,
    results: rows.filter(row => row.classification !== 'rejected').slice(0, requestedLimit),
    rejectedResults: rows.filter(row => row.classification === 'rejected').slice(0, requestedLimit),
    message: `ALCATEIA/MongoDB: ${stats.evaluated} currículos avaliados; ${stats.compatible} compatíveis, ${stats.pending} a confirmar e ${stats.rejected} não compatíveis.`
  };
}

async function searchAlcateiaCandidatesByQuery(query, filter, limit = 200) {
  const terms = splitSearchTermsForCv(query);
  if (!terms.length) return { totalFound: 0, totalEvaluated: 0, results: [] };
  if (!isMongoTalentosConfigured()) throw new Error('MongoDB não configurado');
  const mongoResponse = await getCurriculumsFromMongo({ all: true });
  const curriculums = Array.isArray(mongoResponse.curriculums) ? mongoResponse.curriculums : [];
  const matches = curriculums.filter((curriculum) => {
    const searchable = normalizeSearchText(curriculumTextForAlcateia(curriculum));
    return terms.every((term) => searchable.includes(term));
  });
  const rows = [];
  for (let index = 0; index < matches.length; index += 1) {
    rows.push(evaluateAlcateiaCurriculum(matches[index], filter).row);
    if (index % 10 === 9) await new Promise(resolve => setImmediate(resolve));
  }
  rows.sort((first, second) => Number(second.score || 0) - Number(first.score || 0)
    || String(first.name || '').localeCompare(String(second.name || ''), 'pt-BR', { sensitivity: 'base' }));
  return {
    totalFound: matches.length,
    totalEvaluated: curriculums.length,
    results: rows.slice(0, Math.max(1, Math.min(500, Number(limit || 200))))
  };
}

function getPythonExecutable() {
  return process.env.PYTHON_EXECUTABLE || process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
}

function clipLogs(value, maxLength = 12000) {
  const text = String(value || '');
  return text.length > maxLength ? text.slice(text.length - maxLength) : text;
}

const PROCESSING_LOG_RECIPIENTS = INTERNAL_NOTIFICATION_EMAILS;

function buildGraphLogRecipients() {
  return PROCESSING_LOG_RECIPIENTS.join(',');
}

async function notifyScheduledEmailProcessingFailure(outcome = {}) {
  const smtp = getSmtpConfigFromEnv();
  const statusLabel = outcome.status === 'timeout' ? 'prazo maximo excedido' : 'falha';
  const errorText = String(outcome.error || outcome.result?.message || 'Falha sem detalhe tecnico.').slice(0, 1500);
  const notification = {
    id: `email-processing-failure:${outcome.runId || randomBytes(8).toString('hex')}`,
    provider: 'SMTP',
    source: 'scheduled_email_processing',
    type: 'email_processing_failure',
    to: PROCESSING_LOG_RECIPIENTS.join(','),
    status: 'sending',
    createdAt: toISODate(),
    sentAt: '',
    error: ''
  };

  try {
    if (!isSmtpAccountConfigured(smtp)) throw new Error('SMTP nao configurado para o alerta operacional.');
    await sendMail({
      ...smtp,
      to: PROCESSING_LOG_RECIPIENTS,
      subject: 'ALERTA PROD - Falha no Banco de Talentos',
      text: [
        INTERNAL_NOTIFICATION_GREETING,
        '',
        `A atualizacao automatica do Banco de Talentos terminou com ${statusLabel}.`,
        `Execucao: ${outcome.runId || 'nao identificada'}.`,
        `Detalhe: ${errorText}`,
        '',
        `Uma nova tentativa sera feita automaticamente em ${EMAIL_PROCESSING_FAILURE_RETRY_MS / 60000} minutos.`,
        `Diagnostico: ${getPublicBaseUrl()}/api/admin/email-processing-runtime`
      ].join('\n')
    });
    notification.status = 'sent';
    notification.sentAt = toISODate();
  } catch (error) {
    notification.status = 'failed';
    notification.error = String(error?.message || error);
    throw error;
  } finally {
    try { await writeEmailLog(notification); } catch {}
  }
}

async function notifyScheduledEmailProcessingSummary(summary = {}) {
  const stats = summary.stats || {};
  const activity = [
    stats.emails_processados,
    stats.arquivos_baixados,
    stats.arquivos_processados,
    stats.novos_candidatos,
    stats.candidatos_atualizados,
    stats.sem_mudancas,
    stats.originais_verificados,
    stats.emails_com_pendencia,
    stats.gate_qualidade_reprovados,
    stats.erros
  ].some((value) => Number(value || 0) > 0);
  if (!activity) return { sent: false, reason: 'empty_cycle' };

  const smtp = getSmtpConfigFromEnv();
  const rejected = Number(stats.gate_qualidade_reprovados || 0);
  const technicalErrors = Math.max(0, Number(stats.erros || 0) - rejected);
  const notification = {
    id: `email-processing-summary:${summary.receivedSinceAt || randomBytes(8).toString('hex')}`,
    provider: 'SMTP',
    source: 'scheduled_email_processing',
    type: 'email_processing_summary',
    to: PROCESSING_LOG_RECIPIENTS.join(','),
    status: 'sending',
    createdAt: toISODate(),
    sentAt: '',
    error: ''
  };

  try {
    if (!isSmtpAccountConfigured(smtp)) throw new Error('SMTP nao configurado para o resumo operacional.');
    await sendMail({
      ...smtp,
      to: PROCESSING_LOG_RECIPIENTS,
      subject: 'Alcateia | Processamento de CVs concluido',
      text: [
        INTERNAL_NOTIFICATION_GREETING,
        '',
        'O ciclo automatico de atualizacao do Banco de Talentos foi concluido.',
        `Lotes consolidados: ${Number(summary.runCount || 1)}.`,
        `E-mails processados: ${Number(stats.emails_processados || 0)}.`,
        `Arquivos baixados: ${Number(stats.arquivos_baixados || 0)}.`,
        `Arquivos processados: ${Number(stats.arquivos_processados || 0)}.`,
        `Originais conferidos no banco: ${Number(stats.originais_verificados || 0)}.`,
        `Mensagens com pendencia: ${Number(stats.emails_com_pendencia || 0)}.`,
        `Divergencias na verificacao dos anexos: ${Number(stats.divergencias_verificacao || 0)}.`,
        `Novos candidatos: ${Number(stats.novos_candidatos || 0)}.`,
        `Candidatos atualizados: ${Number(stats.candidatos_atualizados || 0)}.`,
        `Sem mudancas: ${Number(stats.sem_mudancas || 0)}.`,
        `Reprovados no controle de qualidade: ${rejected}.`,
        `Erros tecnicos: ${technicalErrors}.`,
        `Total de candidatos na base: ${Number(summary.totalCandidates || 0)}.`,
        '',
        `Diagnostico: ${getPublicBaseUrl()}/api/admin/email-processing-runtime`
      ].join('\n')
    });
    notification.status = 'sent';
    notification.sentAt = toISODate();
    return { sent: true };
  } catch (error) {
    notification.status = 'failed';
    notification.error = String(error?.message || error);
    throw error;
  } finally {
    try { await writeEmailLog(notification); } catch {}
  }
}

function getHostnameFromUrl(value) {
  try {
    return new URL(String(value || '').trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isProductionRuntime() {
  const serviceName = String(process.env.RENDER_SERVICE_NAME || '').trim().toLowerCase();
  if (serviceName === PRODUCTION_RENDER_SERVICE) return true;

  return ['APP_BASE_URL', 'PUBLIC_BASE_URL', 'RENDER_EXTERNAL_URL']
    .some((key) => getHostnameFromUrl(process.env[key]) === PRODUCTION_RENDER_HOST);
}

function parseLegacyProcessResult(output) {
  const lines = String(output || '').split(/\r?\n/).reverse();
  const marker = '__RESULT_JSON__=';
  const resultLine = lines.find((line) => line.startsWith(marker));
  if (!resultLine) return null;

  try {
    return JSON.parse(resultLine.slice(marker.length));
  } catch {
    return null;
  }

}

export function shouldSyncLegacyAfterProcessing(result) {
  if (!result?.success) return false;

  const stats = result.stats || {};
  return [
    stats.arquivos_baixados,
    stats.arquivos_processados,
    stats.novos_candidatos,
    stats.candidatos_atualizados,
    stats.sem_mudancas
  ].some((value) => Number(value) > 0);
}

export function isAutomaticComplementarySyncEnabled(env = process.env) {
  return String(env.EMAIL_PROCESSING_COMPLEMENTARY_SYNC_ENABLED || 'false').toLowerCase() === 'true';
}

function isTerminalEmailProcessingState() {
  return ['finalizado', 'erro'].includes(emailProcessing.status)
    && Boolean(emailProcessing.finishedAt || emailProcessing.resultado || emailProcessing.erro);
}

function emailProcessingStatsNumber(stats, field) {
  const value = Number(stats?.[field] || 0);
  return Number.isFinite(value) ? value : 0;
}

function emailProcessingCapturedAnything(result) {
  const stats = result?.stats || {};
  return emailProcessingStatsNumber(stats, 'emails_processados') > 0
    || emailProcessingStatsNumber(stats, 'arquivos_baixados') > 0
    || emailProcessingStatsNumber(stats, 'arquivos_processados') > 0;
}

async function getGraphAccessTokenForDiagnostics() {
  const tenantId = String(process.env.GRAPH_TENANT_ID || '').trim();
  const clientId = String(process.env.GRAPH_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GRAPH_CLIENT_SECRET || '').trim();

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('Credenciais Microsoft Graph nao configuradas.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials'
  });

  const response = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Falha ao obter token Graph (${response.status}): ${text.slice(0, 300)}`);
  }

  const payload = await response.json();
  return payload.access_token;
}

async function fetchGraphPages(url, accessToken) {
  const items = [];
  let nextUrl = url;

  while (nextUrl) {
    const response = await fetch(nextUrl, {
      headers: { authorization: `Bearer ${accessToken}` }
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Falha Microsoft Graph (${response.status}): ${text.slice(0, 300)}`);
    }

    const payload = await response.json();
    items.push(...(Array.isArray(payload.value) ? payload.value : []));
    nextUrl = payload['@odata.nextLink'] || '';
  }

  return items;
}

async function getMailFolderDiagnostics() {
  const accessToken = await getGraphAccessTokenForDiagnostics();
  const mailbox = String(process.env.GRAPH_EMAIL || 'robocv@alcateiaconsulting.com.br').trim();
  const graphBase = 'https://graph.microsoft.com/v1.0';
  const rootFolders = await fetchGraphPages(
    `${graphBase}/users/${encodeURIComponent(mailbox)}/mailFolders?$top=999&$select=id,displayName,totalItemCount,unreadItemCount`,
    accessToken
  );

  const queue = rootFolders.map((folder) => ({
    folder,
    path: String(folder.displayName || '').trim()
  }));
  const visited = new Set();
  const folders = [];

  while (queue.length) {
    const current = queue.shift();
    const folder = current.folder || {};
    const folderId = folder.id;
    if (!folderId || visited.has(folderId)) continue;
    visited.add(folderId);

    const folderPath = current.path || String(folder.displayName || '').trim();
    folders.push({
      id: folderId,
      name: folder.displayName || '',
      path: folderPath,
      total: Number(folder.totalItemCount || 0),
      unread: Number(folder.unreadItemCount || 0)
    });

    const children = await fetchGraphPages(
      `${graphBase}/users/${encodeURIComponent(mailbox)}/mailFolders/${encodeURIComponent(folderId)}/childFolders?$top=999&$select=id,displayName,totalItemCount,unreadItemCount`,
      accessToken
    );

    for (const child of children) {
      queue.push({
        folder: child,
        path: `${folderPath}/${String(child.displayName || '').trim()}`
      });
    }
  }

  const targetNames = new Set(['reprocessados', 'cvs_processados', 'cvs_processados_erro']);
  const targets = folders
    .filter((folder) => targetNames.has(String(folder.name || '').trim().toLowerCase()))
    .sort((a, b) => a.path.localeCompare(b.path));

  const diagnostics = [];
  for (const folder of targets) {
    const messages = await fetchGraphPages(
      `${graphBase}/users/${encodeURIComponent(mailbox)}/mailFolders/${encodeURIComponent(folder.id)}/messages?$top=15&$orderby=lastModifiedDateTime desc&$select=id,subject,from,receivedDateTime,lastModifiedDateTime,hasAttachments,parentFolderId`,
      accessToken
    );

    diagnostics.push({
      path: folder.path,
      name: folder.name,
      total: folder.total,
      unread: folder.unread,
      samples: messages.slice(0, 15).map((message) => ({
        subject: message.subject || '',
        from: message.from?.emailAddress?.address || '',
        receivedDateTime: message.receivedDateTime || '',
        lastModifiedDateTime: message.lastModifiedDateTime || '',
        hasAttachments: Boolean(message.hasAttachments)
      }))
    });
  }

  return {
    mailbox,
    checkedAt: new Date().toISOString(),
    foldersMatched: diagnostics,
    relevantFolderPaths: folders
      .filter((folder) => /reprocess|cvs_processados/i.test(folder.path))
      .map((folder) => ({
        path: folder.path,
        total: folder.total,
        unread: folder.unread
      }))
      .sort((a, b) => a.path.localeCompare(b.path))
  };
}

function escapeGraphSearchTerm(value = '') {
  return String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').trim();
}

async function getMailSearchDiagnostics(query = '', options = {}) {
  const accessToken = await getGraphAccessTokenForDiagnostics();
  const mailbox = String(process.env.GRAPH_EMAIL || 'robocv@alcateiaconsulting.com.br').trim();
  const graphBase = 'https://graph.microsoft.com/v1.0';
  const term = escapeGraphSearchTerm(query);
  const top = Math.max(1, Math.min(100, Number(options.top || 25)));

  if (!term) {
    throw new Error('Informe um termo para pesquisa.');
  }

  const rootFolders = await fetchGraphPages(
    `${graphBase}/users/${encodeURIComponent(mailbox)}/mailFolders?$top=999&$select=id,displayName,totalItemCount,unreadItemCount`,
    accessToken
  );
  const queue = rootFolders.map((folder) => ({
    folder,
    path: String(folder.displayName || '').trim()
  }));
  const visited = new Set();
  const folderPaths = new Map();

  while (queue.length) {
    const current = queue.shift();
    const folder = current.folder || {};
    const folderId = folder.id;
    if (!folderId || visited.has(folderId)) continue;
    visited.add(folderId);

    const folderPath = current.path || String(folder.displayName || '').trim();
    folderPaths.set(folderId, folderPath);

    const children = await fetchGraphPages(
      `${graphBase}/users/${encodeURIComponent(mailbox)}/mailFolders/${encodeURIComponent(folderId)}/childFolders?$top=999&$select=id,displayName,totalItemCount,unreadItemCount`,
      accessToken
    );

    for (const child of children) {
      queue.push({
        folder: child,
        path: `${folderPath}/${String(child.displayName || '').trim()}`
      });
    }
  }

  const searchUrl = `${graphBase}/users/${encodeURIComponent(mailbox)}/messages?$top=${top}&$search="${encodeURIComponent(term)}"&$select=id,subject,from,receivedDateTime,lastModifiedDateTime,hasAttachments,parentFolderId,bodyPreview`;
  const messages = await fetchGraphPages(searchUrl, accessToken);

  return {
    mailbox,
    query: term,
    checkedAt: new Date().toISOString(),
    total: messages.length,
    messages: messages.map((message) => ({
      subject: message.subject || '',
      from: message.from?.emailAddress?.address || '',
      receivedDateTime: message.receivedDateTime || '',
      lastModifiedDateTime: message.lastModifiedDateTime || '',
      hasAttachments: Boolean(message.hasAttachments),
      folder: folderPaths.get(message.parentFolderId) || message.parentFolderId || '',
      bodyPreview: String(message.bodyPreview || '').slice(0, 500)
    }))
  };
}

function startLegacyEmailProcessing(options = {}) {
  const jobId = randomBytes(12).toString('hex');
  const onSettled = typeof options.onSettled === 'function' ? options.onSettled : null;
  const maxRuntimeMs = Math.max(
    5 * 60 * 1000,
    Number(options.maxRuntimeMs || EMAIL_PROCESSING_MAX_RUNTIME_MS)
  );
  const subjectFilter = String(options.subjectFilter || options.query || '').trim();
  const repeatUntilEmpty = Boolean(options.repeatUntilEmpty || options.repeat_until_empty);
  const requestedMaxMessages = Number(options.maxMessages || options.limit || process.env.EMAIL_MAX_MESSAGES || 1000);
  const maxMessages = Number.isFinite(requestedMaxMessages)
    ? Math.max(0, Math.min(1000, Math.floor(requestedMaxMessages)))
    : 0;
  const receivedSince = String(options.receivedSince || options.received_since || '').trim();
  const foldersFromPayload = Array.isArray(options.folders)
    ? options.folders.map((folder) => String(folder).trim()).filter(Boolean).join(',')
    : String(options.folders || '').trim();
  const includeErrorFolder = Boolean(options.includeErrorFolder || subjectFilter);
  const emailFolders = foldersFromPayload
    || process.env.EMAIL_FOLDERS
    || (includeErrorFolder ? 'inbox,CVs_Processados_Erro,CVs_Processados' : 'inbox');

  emailProcessing.running = true;
  emailProcessing.jobId = jobId;
  emailProcessing.status = 'processando';
  emailProcessing.startedAt = formatDateTimeBR();
  emailProcessing.finishedAt = '';
  emailProcessing.resultado = null;
  emailProcessing.erro = '';
  emailProcessing.logs = [
    'Processamento de e-mails iniciado.',
    subjectFilter ? `Filtro: ${subjectFilter}` : '',
    `Pastas: ${emailFolders}`,
    receivedSince ? `Recebidos desde: ${receivedSince}` : '',
    maxMessages ? `Limite de e-mails: ${maxMessages}` : '',
    repeatUntilEmpty ? 'Repetir em lotes ate a pasta esvaziar.' : '',
    ''
  ].filter(Boolean).join('\n');

  const child = spawn(getPythonExecutable(), ['run_process_emails.py'], {
    cwd: LEGACY_PROCESSOR_DIR,
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      APP_ENV: isProductionRuntime() ? 'production' : 'local',
      EMAIL_SUBJECT_FILTER: subjectFilter,
      EMAIL_FOLDERS: emailFolders,
      EMAIL_MAX_MESSAGES: maxMessages ? String(maxMessages) : '',
      EMAIL_RECEIVED_SINCE: receivedSince,
      EMAIL_PROCESSING_RUN_ID: options.scheduledRunId || jobId,
      EMAIL_PROCESSING_RETRY_PENDING: options.retryPending === true ? 'true' : 'false',
      EMAIL_PROCESSING_RECONCILE_ARCHIVE: options.reconcileArchive === true ? 'true' : 'false',
      PROCESSING_SUMMARY_EMAIL_ENABLED: options.summaryEmailEnabled === false ? 'false' : 'true',
      MONGODB_COLLECTION: process.env.MONGODB_CURRICULUM_COLLECTION || 'curriculums',
      GRAPH_EMAIL_TO: buildGraphLogRecipients()
    },
    windowsHide: true
  });

  let combinedOutput = '';
  let completionStarted = false;
  let timedOut = false;
  let killFallbackTimer;

  function clearRuntimeTimers() {
    clearTimeout(runtimeTimer);
    clearTimeout(killFallbackTimer);
  }

  function notifySettled(status) {
    if (!onSettled) return;
    Promise.resolve(onSettled({
      status,
      jobId,
      startedAt: emailProcessing.startedAt,
      finishedAt: new Date(),
      result: emailProcessing.resultado,
      error: emailProcessing.erro
    })).catch((error) => {
      console.error('[email-processing] Falha no callback de conclusao:', error.message);
    });
  }

  function finalizeTimeout() {
    if (completionStarted) return;
    completionStarted = true;
    clearRuntimeTimers();
    if (emailProcessing.jobId === jobId) {
      emailProcessing.running = false;
      emailProcessing.status = 'erro';
      emailProcessing.finishedAt = formatDateTimeBR();
      emailProcessing.erro = `Processamento interrompido apos exceder ${Math.round(maxRuntimeMs / 60000)} minutos.`;
      emailProcessing.resultado = {
        success: false,
        message: emailProcessing.erro,
        stats: { erros: 1 },
        total_candidatos: 0,
        timeout: true
      };
    }
    notifySettled('timeout');
  }

  const runtimeTimer = setTimeout(() => {
    timedOut = true;
    emailProcessing.logs = clipLogs(`${emailProcessing.logs}\nPrazo maximo excedido; encerrando o processo Python.\n`);
    try { child.kill(); } catch {}
    killFallbackTimer = setTimeout(finalizeTimeout, 5000);
    killFallbackTimer.unref?.();
  }, maxRuntimeMs);
  runtimeTimer.unref?.();

  child.stdout.on('data', (chunk) => {
    const text = chunk.toString('utf8');
    combinedOutput += text;
    emailProcessing.logs = clipLogs(`${emailProcessing.logs}${text}`);
  });

  child.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8');
    combinedOutput += text;
    emailProcessing.logs = clipLogs(`${emailProcessing.logs}${text}`);
  });

  child.on('error', (error) => {
    if (completionStarted) return;
    completionStarted = true;
    clearRuntimeTimers();
    if (emailProcessing.jobId !== jobId) return;

    emailProcessing.running = false;
    emailProcessing.status = 'erro';
    emailProcessing.finishedAt = formatDateTimeBR();
    emailProcessing.erro = timedOut
      ? `Processamento interrompido apos exceder ${Math.round(maxRuntimeMs / 60000)} minutos.`
      : `Falha ao iniciar Python: ${error.message}`;
    emailProcessing.resultado = {
      success: false,
      message: emailProcessing.erro,
      stats: { erros: 1 },
      total_candidatos: 0,
      timeout: timedOut
    };
    notifySettled(timedOut ? 'timeout' : 'failed');
  });

  child.on('close', async (code) => {
    if (completionStarted) return;
    completionStarted = true;
    clearRuntimeTimers();
    if (emailProcessing.jobId !== jobId) return;

    if (timedOut) {
      emailProcessing.running = false;
      emailProcessing.status = 'erro';
      emailProcessing.finishedAt = formatDateTimeBR();
      emailProcessing.erro = `Processamento interrompido apos exceder ${Math.round(maxRuntimeMs / 60000)} minutos.`;
      emailProcessing.resultado = {
        success: false,
        message: emailProcessing.erro,
        stats: { erros: 1 },
        total_candidatos: 0,
        timeout: true
      };
      notifySettled('timeout');
      return;
    }

    const result = parseLegacyProcessResult(combinedOutput);
    emailProcessing.finishedAt = formatDateTimeBR();

    if (result) {
      emailProcessing.resultado = result;
      emailProcessing.status = result.success ? 'sincronizando' : 'erro';
      emailProcessing.erro = result.success ? '' : (result.message || `Processamento finalizado com codigo ${code}.`);

      if (
        isAutomaticComplementarySyncEnabled()
        && shouldSyncLegacyAfterProcessing(result)
        && isMongoTalentosConfigured()
      ) {
        try {
          const sync = await withTimeout(
            syncLegacyCandidatesIntoCurriculums(),
            Number(process.env.EMAIL_PROCESSING_SYNC_TIMEOUT_MS || 600000),
            'Tempo esgotado ao sincronizar curriculos apos processamento de e-mails.'
          );
          if (emailProcessing.jobId !== jobId) return;

          emailProcessing.resultado = {
            ...result,
            sync,
            message: `${result.message || 'Processamento finalizado.'} ${sync.message}`
          };
        } catch (error) {
          if (emailProcessing.jobId !== jobId) return;

          emailProcessing.status = 'finalizado';
          emailProcessing.erro = `Processamento concluiu; sincronizacao complementar com curriculums falhou: ${error.message}`;
          emailProcessing.resultado = {
            ...result,
            success: true,
            message: `${result.message || 'Processamento finalizado.'} ${emailProcessing.erro}`,
            sync_error: error.message
          };
        }
      }

      const fitAlertIdentifiers = [
        ...(Array.isArray(result.new_candidate_ids) ? result.new_candidate_ids : []),
        ...(Array.isArray(emailProcessing.resultado?.sync?.insertedIdentifiers)
          ? emailProcessing.resultado.sync.insertedIdentifiers
          : [])
      ];
      if (fitAlertIdentifiers.length) {
        setImmediate(() => {
          triggerNewCurriculumFitAlerts(fitAlertIdentifiers).catch((error) => {
            console.error('[candidate-fit] Falha ao processar alertas do lote:', error.message);
          });
        });
      }

      if (emailProcessing.status !== 'erro') {
        emailProcessing.status = result.success ? 'finalizado' : 'erro';
      }
    } else {
      emailProcessing.status = code === 0 ? 'finalizado' : 'erro';
      emailProcessing.erro = code === 0 ? '' : `Processamento finalizado com codigo ${code}, mas sem retorno JSON.`;
      emailProcessing.resultado = {
        success: code === 0,
        message: emailProcessing.erro || 'Processamento finalizado.',
        stats: {},
        total_candidatos: 0
      };
    }

    if (emailProcessing.jobId === jobId) {
      emailProcessing.running = false;
    }

    if (
      repeatUntilEmpty
      && emailProcessing.jobId === jobId
      && emailProcessing.status === 'finalizado'
      && emailProcessingCapturedAnything(emailProcessing.resultado)
    ) {
      setTimeout(() => {
        if (emailProcessing.running) return;
        startLegacyEmailProcessing({
          ...options,
          repeatUntilEmpty: true,
          maxMessages
        });
      }, 3000);
    }

    notifySettled(emailProcessing.status === 'finalizado' ? 'success' : 'failed');
  });

  return jobId;
}

function startScheduledInboxEmailProcessingJob() {
  if (!isProductionRuntime()) return;
  if (String(process.env.EMAIL_INBOX_SCHEDULE_ENABLED || 'true').toLowerCase() === 'false') return;

  emailProcessingRuntimeStore = createEmailProcessingRuntimeStore();
  const maxMessages = Number(process.env.EMAIL_INBOX_MAX_MESSAGES || 5) || 5;
  const scheduler = emailProcessingScheduler = createEmailProcessingScheduler({
    store: emailProcessingRuntimeStore,
    intervalMs: EMAIL_INBOX_PROCESSING_INTERVAL_MS,
    pollMs: EMAIL_INBOX_PROCESSING_POLL_MS,
    maxRuntimeMs: EMAIL_PROCESSING_MAX_RUNTIME_MS,
    failureRetryMs: EMAIL_PROCESSING_FAILURE_RETRY_MS,
    catchUpMs: Number(process.env.EMAIL_INBOX_CATCH_UP_MINUTES || 2) * 60 * 1000,
    batchSize: maxMessages,
    heartbeatMs: Number(process.env.EMAIL_PROCESSING_HEARTBEAT_SECONDS || 30) * 1000,
    orphanStaleMs: Number(process.env.EMAIL_PROCESSING_ORPHAN_STALE_MINUTES || 3) * 60 * 1000,
    overlapMs: Number(process.env.EMAIL_INBOX_OVERLAP_MINUTES || 120) * 60 * 1000,
    initialLookbackMs: Number(process.env.EMAIL_INBOX_INITIAL_LOOKBACK_HOURS || 48) * 60 * 60 * 1000,
    isProcessing: () => {
      if (emailProcessing.running && isTerminalEmailProcessingState()) emailProcessing.running = false;
      return emailProcessing.running;
    },
    startProcessing: ({ onSettled, maxRuntimeMs, receivedSince, scheduledRunId }) => startLegacyEmailProcessing({
      folders: 'inbox',
      maxMessages,
      receivedSince,
      maxRuntimeMs,
      summaryEmailEnabled: false,
      retryPending: true,
      reconcileArchive: true,
      scheduledRunId,
      onSettled
    }),
    onSuccess: async ({ receivedSinceAt, catchUp }) => {
      const since = receivedSinceAt
        || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      if (!catchUp) {
        const jobId = startCandidateFitReconciliation(since);
        if (jobId) {
          console.log(`[email-scheduler] Reconciliacao de aderencia iniciada: job=${jobId}, desde=${since}.`);
        }
        const runs = await emailProcessingRuntimeStore.recentRuns(100);
        const summary = summarizeEmailProcessingCycle(runs, since);
        const notification = await notifyScheduledEmailProcessingSummary(summary);
        console.log(
          notification.sent
            ? `[email-scheduler] Resumo consolidado enviado: ${summary.runCount} lote(s).`
            : '[email-scheduler] Ciclo vazio; resumo nao enviado.'
        );
      }
    },
    notifyFailure: notifyScheduledEmailProcessingFailure,
    logger: console
  });
  scheduler.start();
  console.log(
    `Processamento persistente da caixa de entrada ativo: intervalo ${EMAIL_INBOX_PROCESSING_INTERVAL_MS / 3600000}h, `
    + `verificacao ${EMAIL_INBOX_PROCESSING_POLL_MS / 1000}s, lote ${maxMessages}, `
    + `limite ${EMAIL_PROCESSING_MAX_RUNTIME_MS / 60000}min.`
  );
}

async function listCurriculumTemplates() {
  const configPath = path.join(LEGACY_PROCESSOR_DIR, 'templates', 'config.json');
  const content = await fs.readFile(configPath, 'utf8');
  const config = JSON.parse(content);
  return Array.isArray(config.templates)
    ? config.templates.map((template) => ({ id: template.id, nome: template.nome }))
    : [];
}

function safeDocxFileName(value) {
  return String(value || 'curriculo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || 'curriculo';
}

function parseDocumentGenerationResult(output) {
  const marker = '__DOCX_RESULT__=';
  const lines = String(output || '').split(/\r?\n/).reverse();
  const line = lines.find((item) => item.startsWith(marker));
  if (!line) return null;
  try {
    return JSON.parse(line.slice(marker.length));
  } catch {
    return null;
  }
}

async function generateCurriculumDocx(templateId, curriculum) {
  await fs.access(path.join(LEGACY_PROCESSOR_DIR, 'generate_document_cli.py'));
  await fs.access(path.join(LEGACY_PROCESSOR_DIR, 'templates', 'config.json'));

  const tmpDir = path.join(LEGACY_PROCESSOR_DIR, '.tmp');
  await fs.mkdir(tmpDir, { recursive: true });
  const inputPath = path.join(tmpDir, `candidate-${Date.now()}-${randomBytes(6).toString('hex')}.json`);
  await fs.writeFile(inputPath, JSON.stringify(curriculum, null, 2), 'utf8');

  return await new Promise((resolve, reject) => {
    const child = spawn(getPythonExecutable(), [
      'generate_document_cli.py',
      '--template-id', templateId,
      '--candidate-json', inputPath
    ], {
      cwd: LEGACY_PROCESSOR_DIR,
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8'
      },
      windowsHide: true
    });

    let combinedOutput = '';

    child.stdout.on('data', (chunk) => {
      combinedOutput += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk) => {
      combinedOutput += chunk.toString('utf8');
    });

    child.on('error', (error) => {
      reject(new Error(`Falha ao iniciar gerador Python: ${error.message}`));
    });

    child.on('close', async (code) => {
      await fs.unlink(inputPath).catch(() => null);
      const result = parseDocumentGenerationResult(combinedOutput);
      if (!result) {
        reject(new Error(`Geracao do documento nao retornou JSON. Codigo ${code}. ${combinedOutput.slice(-800)}`));
        return;
      }
      if (!result.success) {
        reject(new Error(result.error || 'Erro ao gerar documento.'));
        return;
      }
      resolve(result);
    });
  });
}

function sendDocxFile(response, filePath, filename) {
  return fs.readFile(filePath).then((content) => {
    response.writeHead(200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${safeDocxFileName(filename)}"`,
      'Content-Length': content.length,
      'Cache-Control': 'no-store, max-age=0'
    });
    response.end(content);
  });
}

function sendBufferDownload(response, filename, content, contentType) {
  response.writeHead(200, {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${safeDocxFileName(filename)}"`,
    'Content-Length': content.length,
    'Cache-Control': 'no-store, max-age=0'
  });
  response.end(content);
}

function sendStreamDownload(response, filename, stream, contentType = 'application/octet-stream', contentLength = 0) {
  const headers = {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${safeDocxFileName(filename)}"`,
    'Cache-Control': 'no-store, max-age=0'
  };
  if (Number(contentLength) > 0) headers['Content-Length'] = Number(contentLength);
  response.writeHead(200, headers);
  stream.on('error', () => {
    if (!response.headersSent) {
      sendError(response, 500, 'Nao foi possivel baixar o CV original.');
      return;
    }
    response.destroy();
  });
  stream.pipe(response);
}

function findLocalCurriculum(db, identifier) {
  const value = String(identifier || '').trim();
  if (!value) return null;
  return db.curriculums.find((item) => (
    item.id === value ||
    item.id_controle === value ||
    item.mongoId === value ||
    `mongo_${item.mongoId}` === value
  )) || null;
}

function findLocalCurriculumForObservation(db, identifier) {
  const value = String(identifier || '').trim();
  if (!value) return null;

  const direct = findLocalCurriculum(db, value);
  if (direct) return direct;

  const selected = db.selectedCandidates?.find((item) => (
    item.id === value
    || item.curriculumId === value
    || item.curriculumControlId === value
  ));
  if (selected) {
    return findLocalCurriculum(db, selected.curriculumId || selected.curriculumControlId)
      || db.curriculums.find((item) => normalizeSearchText(item.nome) === normalizeSearchText(selected.name))
      || (selected.curriculumId || selected.curriculumControlId
        ? {
            id: selected.curriculumId || selected.curriculumControlId,
            id_controle: selected.curriculumId || selected.curriculumControlId,
            nome: selected.name || ''
          }
        : null)
      || null;
  }

  const interviewed = db.candidates?.find((item) => (
    item.id === value
    || item.curriculumId === value
    || item.curriculumControlId === value
  ));
  if (interviewed) {
    return findLocalCurriculum(db, interviewed.curriculumId || interviewed.curriculumControlId)
      || db.curriculums.find((item) => normalizeSearchText(item.nome) === normalizeSearchText(interviewed.name))
      || (interviewed.curriculumId || interviewed.curriculumControlId
        ? {
            id: interviewed.curriculumId || interviewed.curriculumControlId,
            id_controle: interviewed.curriculumId || interviewed.curriculumControlId,
            nome: interviewed.name || ''
          }
        : null)
      || null;
  }

  const allocated = db.allocateds?.find((item) => (
    item.id === value
    || item.curriculumId === value
    || item.candidateId === value
    || item.externalId === value
  ));
  if (allocated) {
    return findLocalCurriculum(db, allocated.curriculumId || allocated.externalId)
      || db.curriculums.find((item) => normalizeSearchText(item.nome) === normalizeSearchText(allocated.consultant))
      || (allocated.curriculumId || allocated.externalId
        ? {
            id: allocated.curriculumId || allocated.externalId,
            id_controle: allocated.curriculumId || allocated.externalId,
            nome: allocated.consultant || ''
          }
        : null)
      || null;
  }

  return null;
}

async function getCurriculumForObservation(db, identifier) {
  const local = findLocalCurriculumForObservation(db, identifier);
  if (local) return local;
  return getCurriculumByIdentifier(db, identifier);
}

function appendCurriculumObservation(db, curriculum, text, user, idFallback = '') {
  const observationText = repairEncodingArtifacts(text || '').trim();
  if (!curriculum || !observationText) return null;
  db.curriculumObservations = Array.isArray(db.curriculumObservations) ? db.curriculumObservations : [];
  const canonicalCurriculumId = String(
    curriculum.id_controle
    || curriculum.id
    || curriculum.mongoId
    || idFallback
    || ''
  ).trim();
  if (!canonicalCurriculumId) return null;
  const timestamp = toISODate();
  const observation = normalizeCurriculumObservation({
    id: createId('curr_obs', `${canonicalCurriculumId}-${user?.id || user?.email || 'usuario'}-${timestamp}`),
    curriculumId: canonicalCurriculumId,
    observation: observationText,
    date: timestamp,
    userId: user?.id || '',
    userName: user?.name || '',
    userEmail: user?.email || '',
    createdAt: timestamp
  });
  db.curriculumObservations.push(observation);
  return observation;
}

function curriculumObservationAliasesFor(curriculum, idFallback = '') {
  return new Set([
    curriculum?.id_controle,
    curriculum?.id,
    curriculum?.mongoId,
    idFallback
  ].filter(Boolean).map((value) => String(value).trim()));
}

function hasCurriculumObservation(db, curriculum, text, idFallback = '') {
  const observationText = repairEncodingArtifacts(text || '').trim();
  if (!observationText) return false;
  const aliases = curriculumObservationAliasesFor(curriculum, idFallback);
  if (!aliases.size) return false;
  return (db.curriculumObservations || []).some((observation) => (
    aliases.has(String(observation.curriculumId || '').trim())
    && repairEncodingArtifacts(observation.observation || '').trim() === observationText
  ));
}

function appendCurriculumObservationOnce(db, curriculum, text, user, idFallback = '') {
  if (hasCurriculumObservation(db, curriculum, text, idFallback)) return null;
  return appendCurriculumObservation(db, curriculum, text, user, idFallback);
}

function appendRecordObservation(db, entityType, entityId, text, user) {
  const observationText = repairEncodingArtifacts(text || '').trim();
  const type = String(entityType || '').trim();
  const id = String(entityId || '').trim();
  if (!type || !id || !observationText) return null;
  db.recordObservations = Array.isArray(db.recordObservations) ? db.recordObservations : [];
  const timestamp = toISODate();
  const observation = normalizeRecordObservation({
    id: createId('rec_obs', `${type}-${id}-${user?.id || user?.email || 'usuario'}-${timestamp}`),
    entityType: type,
    entityId: id,
    observation: observationText,
    date: timestamp,
    userId: user?.id || '',
    userName: user?.name || '',
    userEmail: user?.email || '',
    createdAt: timestamp
  });
  db.recordObservations.push(observation);
  return observation;
}

export function buildCurriculumPayload(payload = {}) {
  return normalizeCurriculum({
    id: payload.id,
    mongoId: payload.mongoId,
    id_controle: payload.id_controle,
    nome: payload.nome,
    email: payload.email,
    telefone: payload.telefone,
    endereco: payload.endereco,
    nacionalidade: payload.nacionalidade,
    estado_civil: payload.estado_civil,
    idade: payload.idade,
    linkedin: payload.linkedin,
    skills: payload.skills,
    formacao_academica: payload.formacao_academica,
    nivel_ingles: payload.nivel_ingles,
    nivel_espanhol: payload.nivel_espanhol,
    cursos_certificacoes: payload.cursos_certificacoes,
    conhecimento_tecnico: payload.conhecimento_tecnico,
    experiencia_profissional: payload.experiencia_profissional,
    cargo_alvo: payload.cargo_alvo,
    observacoes_entrevista: payload.observacoes_entrevista,
    feedback_entrevista_ingles: payload.feedback_entrevista_ingles,
    disponibilidade_viagem: payload.disponibilidade_viagem,
    fonte: payload.fonte,
    versoes: payload.versoes,
    experiencias: payload.experiencias,
    experiences: payload.experiences,
    atividades: payload.atividades,
    atividades_exercidas: payload.atividades_exercidas,
    empresas: payload.empresas,
    projetos: payload.projetos,
    tecnologias: payload.tecnologias,
    search_text: payload.search_text,
    search_text_all: payload.search_text_all,
    texto_pesquisa: payload.texto_pesquisa,
    texto_pesquisavel: payload.texto_pesquisavel,
    data_criacao: payload.data_criacao,
    data_origem: payload.data_origem,
    data_nascimento: payload.data_nascimento,
    blackflag: payload.blackflag ?? payload.blacklist,
    blackflagObservation: payload.blackflagObservation ?? payload.blacklistObservation,
    data_atualizacao: toISODate()
  });
}

async function getCurriculumByIdentifier(db, identifier) {
  if (isMongoTalentosConfigured()) {
    const mongoCurriculum = await getCurriculumFromMongo(identifier).catch(() => null);
    if (mongoCurriculum) return mongoCurriculum;
  }
  return findLocalCurriculum(db, identifier);
}

export async function resolveCandidateCurriculum(db, identifier, lookup = getCurriculumByIdentifier) {
  const value = String(identifier || '').trim();
  if (!value) return null;
  return findLocalCurriculum(db, value) || await lookup(db, value);
}

function curriculumIdentifierForCandidate(curriculum, fallback = '') {
  return String(curriculum?.id_controle || curriculum?.id || curriculum?.mongoId || fallback || '').trim();
}

function databaseWithResolvedCurriculum(db, curriculum) {
  if (!curriculum) return db;
  if (findLocalCurriculum(db, curriculumIdentifierForCandidate(curriculum))) return db;
  return {
    ...db,
    curriculums: [...db.curriculums, curriculum]
  };
}

export async function databaseWithSelectedCandidateCurriculums(db, candidates = [], lookup = getCurriculumByIdentifier) {
  let resolvedDb = db;
  for (const candidate of candidates) {
    const identifier = String(candidate?.curriculumId || '').trim();
    if (!identifier || findLocalCurriculum(resolvedDb, identifier)) continue;
    const curriculum = await lookup(resolvedDb, identifier);
    resolvedDb = databaseWithResolvedCurriculum(resolvedDb, curriculum);
  }
  return resolvedDb;
}

async function updateCurriculumByIdentifier(db, identifier, payload) {
  const current = await getCurriculumByIdentifier(db, identifier);
  const normalized = buildCurriculumPayload(current ? { ...current, ...payload } : payload);
  if (!normalized.nome) {
    throw new Error('Informe o nome do candidato.');
  }

  if (isMongoTalentosConfigured()) {
    const updatedMongo = await updateCurriculumInMongo(identifier, normalized);
    if (updatedMongo) return updatedMongo;
  }

  const existing = findLocalCurriculum(db, identifier);
  if (!existing) return null;
  Object.assign(existing, {
    ...normalized,
    id: existing.id,
    mongoId: existing.mongoId,
    data_criacao: existing.data_criacao || normalized.data_criacao,
    data_atualizacao: toISODate()
  });
  await writeDatabase(db);
  return existing;
}

function createSession(user) {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, {
    userId: user.id,
    createdAt: Date.now()
  });
  return token;
}

function getBearerToken(request) {
  const header = request.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' ? token : '';
}

async function authenticateRequest(request, response) {
  const token = getBearerToken(request);
  const session = sessions.get(token);

  if (!session) {
    sendError(response, 401, 'Sessao invalida ou expirada.');
    return null;
  }

  const db = await readDatabaseCollections(['users']);
  const user = db.users.find((item) => item.id === session.userId);

  if (!user) {
    sessions.delete(token);
    sendError(response, 401, 'Usuario nao encontrado.');
    return null;
  }

  if (!await canAccessWithUserAccount(user)) {
    sessions.delete(token);
    sendJson(response, 403, { error: 'Usuário inativo. A sessão foi encerrada.', code: 'USER_INACTIVE' });
    return null;
  }

  return { db, token, user };
}

async function ensureAuthDatabase(auth) {
  auth.db = await readDatabase();
  return auth.db;
}

async function readRequestBodyBuffer(request, maxBytes = Infinity) {
  const tooLarge = () => Object.assign(new Error('O tamanho dos anexos ultrapassa o limite desta operação.'), { statusCode: 413 });
  if (Number(request.headers?.['content-length']) > maxBytes) throw tooLarge();
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw tooLarge();
    chunks.push(chunk);
  }

  return chunks.length ? Buffer.concat(chunks) : Buffer.alloc(0);
}

async function readJsonBody(request, maxBytes) {
  const buffer = await readRequestBodyBuffer(request, maxBytes);
  if (!buffer.length) return {};
  const raw = buffer.toString('utf8');
  return raw ? sanitizeUnicodeValue(JSON.parse(raw)) : {};
}

function multipartBoundary(contentType = '', bodyBuffer = null) {
  const match = String(contentType).match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (match?.[1] || match?.[2]) return match?.[1] || match?.[2] || '';
  if (!bodyBuffer?.length) return '';
  const firstLine = bodyBuffer.toString('latin1', 0, Math.min(bodyBuffer.length, 200)).split(/\r?\n/)[0];
  return firstLine.startsWith('--') ? firstLine.slice(2).trim() : '';
}

function parseMultipartDisposition(value = '') {
  const result = {};
  for (const part of String(value).split(';')) {
    const [rawKey, ...rawValue] = part.trim().split('=');
    if (!rawValue.length) continue;
    result[rawKey.toLowerCase()] = rawValue.join('=').trim().replace(/^"|"$/g, '');
  }
  return result;
}

async function parseMultipartFormDataBuffer(contentType, bodyBuffer) {
  const boundary = multipartBoundary(contentType, bodyBuffer);
  if (!boundary) return { fields: {}, files: {} };

  const body = bodyBuffer.toString('latin1');
  const fields = {};
  const files = {};
  for (const rawPart of body.split(`--${boundary}`)) {
    const part = rawPart.replace(/^\r?\n/, '');
    if (!part || part.startsWith('--')) continue;

    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd < 0) continue;

    const rawHeaders = part.slice(0, headerEnd);
    let content = part.slice(headerEnd + 4);
    content = content.replace(/\r?\n$/, '');

    const headers = Object.fromEntries(rawHeaders.split(/\r?\n/).map((line) => {
      const index = line.indexOf(':');
      return index >= 0 ? [line.slice(0, index).trim().toLowerCase(), line.slice(index + 1).trim()] : ['', ''];
    }).filter(([key]) => key));

    const disposition = parseMultipartDisposition(headers['content-disposition']);
    const fieldName = disposition.name;
    if (!fieldName) continue;

    const contentBuffer = Buffer.from(content, 'latin1');
    if (disposition.filename) {
      const type = headers['content-type'] || 'application/octet-stream';
      files[fieldName] = {
        name: repairEncodingArtifacts(disposition.filename).trim(),
        type,
        size: contentBuffer.length,
        dataUrl: `data:${type};base64,${contentBuffer.toString('base64')}`,
        uploadedAt: toISODate()
      };
    } else {
      fields[fieldName] = repairUnicodeText(contentBuffer.toString('utf8'));
    }
  }

  return { fields, files };
}

async function readFormRequestPayload(request) {
  const contentType = String(request.headers['content-type'] || '');
  const bodyBuffer = await readRequestBodyBuffer(request);
  if (!bodyBuffer.length) return {};

  const rawStart = bodyBuffer.toString('latin1', 0, Math.min(bodyBuffer.length, 200));
  const isMultipart = contentType.toLowerCase().includes('multipart/form-data')
    || rawStart.startsWith('--');
  if (!isMultipart) {
    const raw = bodyBuffer.toString('utf8');
    return raw ? sanitizeUnicodeValue(JSON.parse(raw)) : {};
  }

  const { fields, files } = await parseMultipartFormDataBuffer(contentType, bodyBuffer);
  const values = fields.values ? sanitizeUnicodeValue(JSON.parse(fields.values)) : {};
  for (const [fieldName, file] of Object.entries(files)) {
    if (fieldName.startsWith('file_')) {
      values[fieldName.slice(5)] = file;
    }
  }
  return {
    formDefinitionId: fields.formDefinitionId || '',
    values
  };
}

function getRoute(request) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  return {
    pathname: decodeURIComponent(url.pathname),
    searchParams: url.searchParams
  };
}

function buildHuntingOpportunity(payload, db, existing = null) {
  const startDate = String(payload.startDate ?? payload.openingDate ?? '').trim();
  return {
    ...(existing ?? {}),
    id: existing?.id ?? createId('opp', payload.profile || payload.candidateName || 'hunting'),
    clientId: String(payload.clientId ?? '').trim(),
    opportunity: String(payload.profile ?? payload.opportunity ?? '').trim(),
    opportunityCode: String(payload.opportunityCode ?? existing?.opportunityCode ?? '').trim()
      || `HUNT-${String(db.opportunities.filter((item) => item.model === 'Hunting').length + 1).padStart(3, '0')}`,
    status: 'WON',
    openingDate: startDate,
    closingDate: startDate,
    monthYear: monthYearFromDate(startDate),
    model: 'Hunting',
    owner: String(payload.owner ?? existing?.owner ?? '').trim(),
    quantity: 1,
    closedQuantity: 1,
    contractValue: Number(payload.revenue ?? payload.contractValue ?? 0),
    observation: String(payload.observation ?? existing?.observation ?? '').trim(),
    source: String(payload.source ?? existing?.source ?? '').trim(),
    updatedAt: toISODate(),
    createdAt: existing?.createdAt ?? toISODate()
  };
}

function buildHuntingCandidate(payload, opportunityId, existing = null) {
  const timestamp = toISODate();
  const approved = isApprovedValue(payload.approved ?? existing?.approved ?? false);
  const approvalDate = String(payload.approvalDate ?? existing?.approvalDate ?? '').trim();
  return normalizeCandidate({
    ...(existing ?? {}),
    id: existing?.id ?? createId('cand', payload.candidateName || payload.name || 'hunting'),
    name: String(payload.candidateName ?? payload.name ?? '').trim(),
    curriculumId: String(payload.curriculumId ?? existing?.curriculumId ?? '').trim(),
    opportunityId,
    hourlyRate: Number(payload.salary ?? payload.hourlyRate ?? 0),
    observation: String(payload.candidateObservation ?? existing?.observation ?? '').trim(),
    approved,
    stage: approved ? 'Aprovado' : 'Triagem',
    aderencia: existing?.aderencia ?? 50,
    source: String(payload.source ?? existing?.source ?? '').trim(),
    notes: String(payload.notes ?? existing?.notes ?? '').trim(),
    status: approved ? 'Aprovado' : 'Em andamento',
    approvalDate,
    approvedAt: approved ? (approvalDate ? `${approvalDate}T00:00:00.000Z` : existing?.approvedAt ?? timestamp) : '',
    huntingTax: '',
    substitution: existing?.substitution ?? false,
    stageEnteredAt: existing?.stageEnteredAt ?? timestamp,
    createdAt: existing?.createdAt ?? timestamp,
    updatedAt: timestamp,
    stageHistory: existing?.stageHistory ?? [{ stage: approved ? 'Aprovado' : 'Triagem', enteredAt: timestamp, leftAt: '' }]
  });
}

function findHuntingCandidate(db, opportunityId, candidateId = '') {
  return db.candidates.find((candidate) => (
    candidate.opportunityId === opportunityId
    && (!candidateId || candidate.id === candidateId)
  )) ?? db.candidates.find((candidate) => candidate.opportunityId === opportunityId);
}

export function isApprovedValue(value) {
  return value === true || value === 'true' || value === 'on' || value === 1 || value === '1' || value === 'Sim';
}

export function findUserByName(db, name) {
  const normalized = String(name ?? '').trim().toLowerCase();
  if (!normalized) return null;
  return db.users.find((user) => String(user.name ?? '').trim().toLowerCase() === normalized) ?? null;
}

function normalizeOptionalListValue(value, allowedValues, fieldLabel) {
  const normalized = String(value ?? '').trim();
  if (!normalized) return '';
  if (!allowedValues.includes(normalized)) {
    const error = new Error(`${fieldLabel} invalido: ${normalized}`);
    error.statusCode = 422;
    throw error;
  }
  return normalized;
}

function nextOpportunityCode(db) {
  const numericCodes = db.opportunities
    .map((opportunity) => String(opportunity.opportunityCode ?? '').trim())
    .filter((code) => /^\d+$/.test(code))
    .map((code) => Number(code))
    .filter(Number.isFinite);
  let nextCode = (numericCodes.length ? Math.max(...numericCodes) : db.opportunities.length) + 1;
  const existingCodes = new Set(db.opportunities.map((opportunity) => String(opportunity.opportunityCode ?? '').trim()));

  while (existingCodes.has(String(nextCode))) {
    nextCode += 1;
  }

  return String(nextCode);
}

function validateOpportunityBusinessRules(response, opportunity, db, existingId = '') {
  if (!opportunity.clientId || !db.clients.some((client) => client.id === opportunity.clientId)) {
    sendError(response, 422, 'Selecione um cliente valido.');
    return true;
  }
  if (
    opportunity.contactClientId
    && !db.contactClients.some((contact) => contact.id === opportunity.contactClientId && contact.clientId === opportunity.clientId)
  ) {
    sendError(response, 422, 'Selecione um contato valido para o cliente da oportunidade.');
    return true;
  }
  if (!opportunity.opportunity) {
    sendError(response, 422, 'Informe a oportunidade.');
    return true;
  }
  if (!opportunity.opportunityCode) opportunity.opportunityCode = nextOpportunityCode(db);
  if (db.opportunities.some((item) => item.id !== existingId && item.opportunityCode === opportunity.opportunityCode)) {
    sendError(response, 409, 'Ja existe oportunidade cadastrada com esse Id_Oportunidade.');
    return true;
  }
  if (opportunity.owner && !isAdminUser(findUserByName(db, opportunity.owner))) {
    sendError(response, 422, 'Selecione um administrador do sistema como responsavel.');
    return true;
  }
  if (opportunity.model === 'Hunting' && !opportunity.contractType) {
    sendError(response, 422, 'Tipo de Contratacao e obrigatorio para oportunidade Hunting.');
    return true;
  }
  if (opportunity.status === 'WON' && !approvedCandidatesForOpportunity(db, existingId || opportunity.id).length) {
    sendWonRequiresApprovedCandidate(response, existingId || opportunity.id);
    return true;
  }
  return false;
}

function comparableText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .toLowerCase()
    .trim();
}

function candidateLinksMatch(first, second) {
  if (String(first?.opportunityId || '').trim() !== String(second?.opportunityId || '').trim()) return false;
  const firstCurriculumId = String(first?.curriculumId || '').trim();
  const secondCurriculumId = String(second?.curriculumId || '').trim();
  if (firstCurriculumId && secondCurriculumId) return firstCurriculumId === secondCurriculumId;
  const firstName = comparableText(first?.name);
  return Boolean(firstName && firstName === comparableText(second?.name));
}

function rejectCandidateRecord(record, user, reason, timestamp) {
  const wasRejected = record.stage === 'Reprovado';
  if (!wasRejected && Array.isArray(record.stageHistory)) moveCandidateStage(record, 'Reprovado', new Date(timestamp));
  record.stage = 'Reprovado';
  record.status = 'Reprovado';
  record.approved = false;
  record.rejectedAt = record.rejectedAt || timestamp;
  record.rejectedBy = String(user?.name || user?.email || user?.id || '').trim();
  record.rejectionReason = String(reason ?? record.rejectionReason ?? '').trim();
  record.updatedAt = timestamp;
  return !wasRejected;
}

export function rejectCandidateAcrossOpportunity(db, reference, user = {}, reason = '', timestamp = toISODate()) {
  const processCycle = Math.max(1, Number(reference?.processCycle || 1));
  const matchesCycle = (record) => Math.max(1, Number(record?.processCycle || 1)) === processCycle;
  const selectedCandidates = (db.selectedCandidates || []).filter((record) => candidateLinksMatch(record, reference) && matchesCycle(record));
  const candidates = (db.candidates || []).filter((record) => candidateLinksMatch(record, reference) && matchesCycle(record));

  for (const selected of selectedCandidates) rejectCandidateRecord(selected, user, reason, timestamp);
  for (const candidate of candidates) {
    const changed = rejectCandidateRecord(candidate, user, reason, timestamp);
    if (changed) appendCandidateMovement(db, candidate, 'Alterou etapa para Reprovado', user);
  }
  return { selectedCandidates, candidates };
}

function candidateAderenciaFromScore(score) {
  const numericScore = Number(score ?? 0);
  if (!Number.isFinite(numericScore)) return 50;
  return CANDIDATE_ADERENCIA_OPTIONS.reduce((closest, option) => (
    Math.abs(option - numericScore) < Math.abs(closest - numericScore) ? option : closest
  ), 50);
}

export function findCurriculumForCandidateResult(db, result) {
  const curriculumId = String(result?.curriculumId ?? '').trim();
  if (curriculumId) {
    const byId = db.curriculums.find((item) => item.id === curriculumId || item.id_controle === curriculumId || item.mongoId === curriculumId);
    if (byId) return byId;
  }

  const observation = String(result?.observation ?? '');
  const controlMatch = observation.match(/ID\s*Controle:\s*([^|]+)/i);
  const controlId = String(controlMatch?.[1] ?? '').trim();
  if (controlId && controlId !== '-') {
    const byControl = db.curriculums.find((item) => item.id === controlId || item.id_controle === controlId || item.mongoId === controlId);
    if (byControl) return byControl;
  }

  const resultName = comparableText(result?.name);
  if (!resultName) return null;

  return db.curriculums.find((item) => comparableText(item.nome) === resultName) ?? null;
}

function preferredExternalCandidateLink(result) {
  const link = String(result?.link ?? '').trim();
  const linkedinLink = String(result?.linkedinLink ?? result?.linkedin ?? '').trim();
  const apinfoLink = String(result?.apinfoLink ?? result?.apinfo ?? '').trim();

  if (linkedinLink) return linkedinLink;
  if (/linkedin\.com/i.test(link)) return link;
  if (apinfoLink) return apinfoLink;
  return link;
}

function enrichCvSearchResultWithCurriculum(result, db) {
  const curriculum = findCurriculumForCandidateResult(db, result);
  const curriculumId = curriculum?.id_controle || curriculum?.id || result.curriculumId || '';

  return normalizeCvSearchResult({
    ...result,
    curriculumId,
    link: curriculum ? preferredExternalCandidateLink(result) : preferredExternalCandidateLink(result)
  });
}

// Validate new candidate links against the current stored opportunity, not the browser snapshot.
export function requireOpenCandidateOpportunity(db, opportunityId) {
  const opportunity = db.opportunities.find((item) => item.id === String(opportunityId ?? '').trim());
  if (!opportunity || opportunity.status !== 'Open') {
    const error = new Error('Selecione uma oportunidade com status Open para vincular candidatos.');
    error.statusCode = 422;
    throw error;
  }
  return opportunity;
}

export function advanceSelectedCandidateToInterview(db, selectedCandidateId) {
  const selected = db.selectedCandidates.find((item) => item.id === selectedCandidateId);
  if (!selected) {
    const error = new Error('Candidato selecionado nao encontrado.');
    error.statusCode = 404;
    throw error;
  }
  if (selected.stage === 'Reprovado' || selected.status === 'Reprovado') {
    const error = new Error('Candidato selecionado ja foi reprovado nesta oportunidade.');
    error.statusCode = 422;
    throw error;
  }

  requireOpenCandidateOpportunity(db, selected.opportunityId);

  const curriculum = findCurriculumForCandidateResult(db, selected);
  const curriculumId = selected.curriculumId || curriculum?.id_controle || curriculum?.id || '';
  const selectedName = String(selected.name || curriculum?.nome || '').trim();
  const normalizedName = comparableText(selectedName);
  const existing = db.candidates.find((candidate) => (
    candidate.opportunityId === selected.opportunityId
    && (
      (curriculumId && candidate.curriculumId === curriculumId)
      || (normalizedName && comparableText(candidate.name) === normalizedName)
    )
  ));
  const timestamp = toISODate();

  if (existing) {
    existing.name = selectedName || existing.name;
    existing.curriculumId = curriculumId || existing.curriculumId;
    existing.opportunityId = selected.opportunityId;
    existing.observation = selected.observation || existing.observation || '';
    existing.source = selected.source || existing.source || '';
    existing.aderencia = candidateAderenciaFromScore(selected.score ?? existing.aderencia);
    const selectedCycle = Math.max(1, Number(selected.processCycle || 1));
    const existingCycle = Math.max(1, Number(existing.processCycle || 1));
    if (selectedCycle > existingCycle && ['Aprovado', 'Reprovado'].includes(existing.stage)) {
      existing.processCycle = selectedCycle;
      existing.approved = false;
      moveCandidateStage(existing, 'Entrevista Alcateia');
    } else if (!['Aprovado', 'Reprovado'].includes(existing.stage) && existing.stage !== 'Entrevista Alcateia') {
      moveCandidateStage(existing, 'Entrevista Alcateia');
    }
    existing.updatedAt = timestamp;
    return existing;
  }

  const candidate = normalizeCandidate({
    id: createId('cand', selectedName || 'candidato'),
    name: selectedName,
    curriculumId,
    opportunityId: selected.opportunityId,
    hourlyRate: 0,
    observation: selected.observation,
    approved: false,
    stage: 'Entrevista Alcateia',
    aderencia: candidateAderenciaFromScore(selected.score),
    source: selected.source,
    notes: selected.candidateMessage,
    processCycle: Math.max(1, Number(selected.processCycle || 1)),
    notifications: [],
    status: 'Em andamento',
    stageEnteredAt: timestamp,
    createdAt: timestamp,
    stageHistory: [{ stage: 'Entrevista Alcateia', enteredAt: timestamp, leftAt: '' }]
  });

  if (!candidate.name) {
    const error = new Error('Informe o nome do candidato.');
    error.statusCode = 422;
    throw error;
  }

  db.candidates.push(candidate);
  return candidate;
}

export function placementCodeFromCandidate(candidate, opportunity) {
  const source = candidate.curriculumId || opportunity?.opportunityCode || candidate.id || candidate.name || 'alocado';
  return String(source)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .toUpperCase();
}

export function buildAllocatedFromApprovedCandidate(candidate, db, existing = null) {
  const curriculum = db.curriculums.find((item) => item.id === candidate.curriculumId || item.id_controle === candidate.curriculumId);
  const opportunity = db.opportunities.find((item) => item.id === candidate.opportunityId);
  const responsible = findUserByName(db, opportunity?.owner);
  const today = new Date().toISOString().slice(0, 10);

  return normalizeAllocated({
    ...(existing ?? {}),
    id: existing?.id ?? createId('alloc', candidate.name),
    externalId: existing?.externalId || candidate.curriculumId || candidate.id,
    code: existing?.code || placementCodeFromCandidate(candidate, opportunity),
    consultant: candidate.name,
    skill: curriculum?.skills || existing?.skill || candidate.observation,
    clientId: opportunity?.clientId || existing?.clientId || '',
    hourlyRate: candidate.hourlyRate,
    phone: curriculum?.telefone || existing?.phone || '',
    consultantEmail: curriculum?.email || existing?.consultantEmail || '',
    startDate: existing?.startDate || opportunity?.closingDate || today,
    active: existing?.active ?? true,
    endDate: existing?.endDate || '',
    manager: opportunity?.owner || existing?.manager || '',
    managerEmail: responsible?.email || existing?.managerEmail || '',
    managerPhone: existing?.managerPhone || '',
    candidateId: candidate.id,
    curriculumId: candidate.curriculumId,
    opportunityId: candidate.opportunityId,
    createdAt: existing?.createdAt ?? toISODate(),
    updatedAt: toISODate()
  });
}

export function syncApprovedCandidatePlacement(candidate, db) {
  if (!candidate.approved) return null;

  if (candidate.stage !== 'Aprovado') {
    moveCandidateStage(candidate, 'Aprovado');
  }
  candidate.status = 'Aprovado';
  candidate.approved = true;
  candidate.updatedAt = toISODate();

  const opportunity = db.opportunities.find((item) => item.id === candidate.opportunityId);
  if (!opportunity) {
    return { type: 'none', action: 'skipped', reason: 'Oportunidade nao encontrada.' };
  }

  if (opportunity.model === 'Hunting') {
    const closingDate = opportunity.closingDate || new Date().toISOString().slice(0, 10);
    opportunity.status = 'WON';
    opportunity.closingDate = closingDate;
    opportunity.monthYear = opportunity.monthYear || monthYearFromDate(closingDate);
    opportunity.closedQuantity = Math.max(1, Number(opportunity.closedQuantity ?? 0));
    opportunity.updatedAt = toISODate();
    return { type: 'hunting', action: 'updated', opportunityId: opportunity.id };
  }

  if (!opportunity.clientId || !db.clients.some((client) => client.id === opportunity.clientId)) {
    return { type: 'allocated', action: 'skipped', reason: 'Cliente da oportunidade nao encontrado.' };
  }

  if (opportunity.status !== 'WON') {
    return { type: 'allocated', action: 'skipped', reason: 'Oportunidade ainda nao esta WON.' };
  }

  const allocated = db.allocateds.find((item) => (
    item.candidateId === candidate.id
    || (candidate.curriculumId && item.curriculumId === candidate.curriculumId && item.opportunityId === candidate.opportunityId)
  ));
  const synced = buildAllocatedFromApprovedCandidate(candidate, db, allocated);

  if (allocated) {
    Object.assign(allocated, synced);
    return { type: 'allocated', action: 'updated', allocatedId: allocated.id };
  }

  synced.code = uniqueAllocatedCode(db.allocateds, synced.code);
  db.allocateds.push(synced);
  return { type: 'allocated', action: 'created', allocatedId: synced.id };
}

export function syncApprovedCandidatePlacementsForOpportunity(db, opportunityId) {
  return approvedCandidatesForOpportunity(db, opportunityId)
    .map((candidate) => syncApprovedCandidatePlacement(candidate, db))
    .filter(Boolean);
}

export function approvedCandidatesForOpportunity(db, opportunityId) {
  const targetOpportunityId = String(opportunityId || '').trim();
  if (!targetOpportunityId) return [];

  return (db.candidates || []).filter((candidate) => (
    String(candidate.opportunityId || '').trim() === targetOpportunityId
    && (
      candidate.approved === true
      || candidate.stage === 'Aprovado'
      || candidate.status === 'Aprovado'
    )
  ));
}

function isApprovedCandidateForAllocated(db, allocated) {
  const candidateId = String(allocated?.candidateId || '').trim();
  const opportunityId = String(allocated?.opportunityId || '').trim();
  if (!candidateId || !opportunityId) return false;

  return approvedCandidatesForOpportunity(db, opportunityId).some((candidate) => (
    String(candidate.id || '').trim() === candidateId
  ));
}

function canMaintainLegacyActiveAllocated(previousAllocated, allocated) {
  if (previousAllocated?.active !== true || allocated?.active !== true) return false;

  const hadPlacement = Boolean(String(previousAllocated.opportunityId || '').trim() || String(previousAllocated.candidateId || '').trim());
  const hasPlacement = Boolean(String(allocated.opportunityId || '').trim() || String(allocated.candidateId || '').trim());

  return !hadPlacement && !hasPlacement;
}

function validateActiveAllocatedPlacement(response, db, allocated, previousAllocated = null) {
  if (allocated?.active !== true) return false;
  if (canMaintainLegacyActiveAllocated(previousAllocated, allocated)) return false;

  const opportunityId = String(allocated.opportunityId || '').trim();
  if (!opportunityId) {
    sendError(response, 422, 'Alocado ativo precisa estar vinculado a uma oportunidade WON e a um candidato aprovado.');
    return true;
  }

  const opportunity = db.opportunities.find((item) => item.id === opportunityId);
  if (!opportunity) {
    sendError(response, 422, 'Oportunidade vinculada ao alocado nao encontrada.');
    return true;
  }

  if (opportunity.status !== 'WON') {
    sendError(response, 422, 'Alocado ativo só pode ser gravado quando a oportunidade vinculada estiver WON.');
    return true;
  }

  if (!isApprovedCandidateForAllocated(db, allocated)) {
    sendError(response, 422, 'Alocado ativo precisa estar vinculado ao candidato aprovado da mesma oportunidade WON.');
    return true;
  }

  return false;
}

function sendWonRequiresApprovedCandidate(response, opportunityId) {
  sendJson(response, 409, {
    error: 'Para alterar a oportunidade para WON, selecione e aprove ao menos um consultor dessa oportunidade.',
    code: 'WON_REQUIRES_APPROVED_CANDIDATE',
    opportunityId
  });
}

function validateClientManagerContact(response, db, client) {
  if (!client.managerContactId) return false;
  const manager = db.contactClients.find((contact) => (
    contact.id === client.managerContactId && contact.clientId === client.id
  ));
  if (!manager) {
    sendError(response, 422, 'Selecione um gestor cadastrado como contato desse cliente.');
    return true;
  }
  return false;
}

function validateContactParent(response, db, contact) {
  if (!contact.parentContactId) return false;
  if (contact.parentContactId === contact.id) {
    sendError(response, 422, 'O contato nao pode ser gestor dele mesmo.');
    return true;
  }
  const sameClientContacts = db.contactClients.filter((item) => item.clientId === contact.clientId);
  const parent = sameClientContacts.find((item) => item.id === contact.parentContactId);
  if (!parent) {
    sendError(response, 422, 'Selecione um gestor cadastrado para o mesmo cliente do contato.');
    return true;
  }

  const byId = new Map(sameClientContacts.map((item) => [item.id, item]));
  byId.set(contact.id, contact);
  const visited = new Set([contact.id]);
  let level = 2;
  let cursor = parent;
  while (cursor?.parentContactId) {
    if (visited.has(cursor.parentContactId)) {
      sendError(response, 422, 'A arvore de contatos nao pode ter ciclo entre gestor e subordinado.');
      return true;
    }
    visited.add(cursor.parentContactId);
    cursor = byId.get(cursor.parentContactId);
    level += 1;
    if (level > 5) {
      sendError(response, 422, 'A arvore de contatos permite no maximo cinco niveis.');
      return true;
    }
  }
  return false;
}

async function serveStatic(request, response) {
  const { pathname } = getRoute(request);
  if (pathname === '/vendor/fflate.js') {
    try {
      const library = await fs.readFile(path.join(__dirname, 'node_modules', 'fflate', 'umd', 'index.js'), 'utf8');
      const content = `(function(module,exports,define){${library}\n}).call(window,undefined,undefined,undefined);`;
      response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store, max-age=0' });
      response.end(content);
    } catch { sendError(response, 404, 'Dependência de compactação não instalada.'); }
    return;
  }
  const requestedPath = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, requestedPath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendError(response, 403, 'Acesso negado.');
    return;
  }

  try {
    const content = await fs.readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    response.writeHead(200, {
      'Content-Type': contentTypes[extension] ?? 'application/octet-stream',
      'Cache-Control': 'no-store, max-age=0'
    });
    response.end(content);
  } catch {
    sendError(response, 404, 'Arquivo nao encontrado.');
  }
}

async function handleApi(request, response) {
  const route = getRoute(request);
  const pathname = route.pathname.length > 1 && route.pathname.endsWith('/')
    ? route.pathname.slice(0, -1)
    : route.pathname;

  try {
    // Local pilot is fail-closed: only intake writes and session operations are enabled.
    if (process.env.LOCAL_INTAKE_MODE === 'true') {
      const allowed = ['/api/health', '/api/login', '/api/logout', '/api/change-password', '/api/bootstrap', '/api/intake/config', '/api/opportunities/dtt-reconciliation/preview'];
      const intakeWrite = request.method === 'POST' && /^\/api\/intake\/(receive|[a-f0-9-]+\/(review|select|confirm|cancel))$/.test(pathname);
      const intakeRead = request.method === 'GET' && /^\/api\/intake\/(drafts|notifications|[a-f0-9-]+)$/.test(pathname);
      const cvRead = request.method === 'GET' && /^\/api\/curriculums(?:\/[^/]+)?$/.test(pathname);
      if (!allowed.includes(pathname) && !intakeWrite && !intakeRead && !cvRead) {
        sendError(response, 403, 'Piloto LOCAL: esta operação está desativada. Use a revisão de solicitações DTT.');
        return;
      }
    }
    if (request.method === 'GET' && pathname === '/api/health') {
      sendJson(response, 200, {
        ok: true,
        version: APP_VERSION,
        allocatedRateCheck: allocatedRateHealth()
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/login') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['users']);
      const email = String(payload.email ?? '').trim().toLowerCase();
      const user = db.users.find((item) => item.email.toLowerCase() === email);

      if (!user || !verifyPassword(payload.password, user.passwordHash)) {
        sendError(response, 401, 'Usuario ou senha invalidos.');
        return;
      }
      if (!await canAccessWithUserAccount(user)) {
        sendError(response, 403, 'Usuario inativo. Procure o administrador.');
        return;
      }

      const token = createSession(user);
      sendJson(response, 200, {
        token,
        user: sanitizeUser(user)
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/request-password-reset') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const email = String(payload.email ?? '').trim().toLowerCase();
      const user = db.users.find((item) => String(item.email || '').toLowerCase() === email);

      if (user) {
        const smtpConfig = getSmtpConfigFromEnv();
        if (!isSmtpAccountConfigured(smtpConfig)) {
          sendError(response, 500, 'Recuperacao de senha nao esta configurada para envio de e-mail. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD e SMTP_FROM.');
          return;
        }

        const rawToken = randomBytes(32).toString('hex');
        user.passwordResetTokenHash = hashPassword(rawToken);
        user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        user.updatedAt = toISODate();
        await withTimeout(writeUserRecord(user), 10000, 'Tempo esgotado ao gravar token de recuperacao.');

        const baseUrl = getPublicBaseUrl();
        const resetUrl = `${baseUrl}/?reset=${encodeURIComponent(rawToken)}`;

        try {
          await withTimeout(sendMail({
            ...smtpConfig,
            to: user.email,
            subject: 'Alteracao de senha - Alcateia',
            timeoutMs: 10000,
            text: [
              `Olá, ${user.name || user.email}.`,
              '',
              'Use o link abaixo para alterar sua senha. O link é válido por 1 hora.',
              resetUrl,
              '',
              'Se você não solicitou essa alteração, ignore este e-mail.'
            ].join('\n'),
            html: `<p>Olá, ${user.name || user.email}.</p><p>Use o link abaixo para alterar sua senha. O link é válido por 1 hora.</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>Se você não solicitou essa alteração, ignore este e-mail.</p>`
          }), 15000, 'Tempo esgotado no envio SMTP.');
        } catch (error) {
          delete user.passwordResetTokenHash;
          delete user.passwordResetExpiresAt;
          await withTimeout(writeUserRecord(user), 10000, 'Tempo esgotado ao limpar token de recuperacao.');
          console.error(`Falha ao enviar recuperacao de senha para ${user.email}: ${error.message}`);
          sendError(response, 502, 'Nao foi possivel enviar o e-mail de recuperacao. Verifique as credenciais SMTP da caixa robocv e se o envio SMTP esta habilitado.');
          return;
        }
      }

      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/reset-password') {
      const payload = await readJsonBody(request);
      const token = String(payload.token ?? '').trim();
      const newPassword = String(payload.newPassword ?? '');
      const confirmation = String(payload.confirmPassword ?? '');
      const db = await readDatabase();
      const user = db.users.find((item) => {
        if (!item.passwordResetTokenHash || !item.passwordResetExpiresAt || !token) return false;
        if (new Date(item.passwordResetExpiresAt).getTime() < Date.now()) return false;
        return verifyPassword(token, item.passwordResetTokenHash);
      });

      if (!user) {
        sendError(response, 422, 'Link de alteração inválido ou expirado.');
        return;
      }
      if (newPassword.length < 6) {
        sendError(response, 422, 'A nova senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (newPassword !== confirmation) {
        sendError(response, 422, 'A confirmação da senha não confere.');
        return;
      }

      user.passwordHash = hashPassword(newPassword);
      user.mustChangePassword = false;
      user.passwordChangedAt = toISODate();
      delete user.passwordResetTokenHash;
      delete user.passwordResetExpiresAt;
      await withTimeout(writeUserRecord(user), 10000, 'Tempo esgotado ao gravar nova senha.');

      sendJson(response, 200, { ok: true });
      return;
    }

    const auth = await authenticateRequest(request, response);
    if (!auth) return;

    if (pathname.startsWith('/api/intake/')) {
      if (pathname === '/api/intake/config' && request.method === 'GET') {
        sendJson(response, 200, { enabled: (productionIntake || process.env.LOCAL_INTAKE_MODE === 'true') && !isConsultantUser(auth.user) });
        return;
      }
      if (!productionIntake && process.env.LOCAL_INTAKE_MODE !== 'true') { sendError(response, 404, 'Solicitações DTT não configuradas.'); return; }
      if (isConsultantUser(auth.user) || auth.user.mustChangePassword) { sendError(response, 403, 'Acesso restrito à equipe interna.'); return; }
      if (pathname === '/api/intake/scheduler' && request.method === 'GET') {
        if(requireAdmin(response,auth.user,'Apenas ADMIN pode consultar a rotina.'))return;
        sendJson(response,200,{production:productionIntake,intervalMinutes:DTT_INBOX_INTERVAL_MS / 60000,reminderMinutes:DTT_REMINDER_INTERVAL_MS / 60000,mailbox:DTT_MAILBOX,runtime:await intakeStore.schedulerStatus()});return;
      }
      if (pathname === '/api/intake/retry' && request.method === 'POST') {
        if(requireAdmin(response,auth.user,'Apenas ADMIN pode retomar a rotina.'))return;
        if(!productionIntake){sendError(response,422,'Retomada disponível somente em produção.');return;}
        const runtime=await intakeStore.retryFailedCycle();
        sendJson(response,200,{scheduled:true,runtime});
        runDttHourlyIfEnabled().catch(error=>console.error('Rotina DTT:',error.message));return;
      }
      if (pathname === '/api/intake/run' && request.method === 'POST') {
        if(requireAdmin(response,auth.user,'Apenas ADMIN pode executar a rotina.'))return;
        if(!productionIntake){sendError(response,422,'Varredura real disponível somente com banco de produção.');return;}
        const runtime=await intakeStore.scheduleCycle(auth.user,2,true);
        sendJson(response,202,{scheduled:true,intervalMinutes:DTT_INBOX_INTERVAL_MS / 60000,reminderMinutes:DTT_REMINDER_INTERVAL_MS / 60000,runtime});
        runDttHourlyIfEnabled().catch(error=>console.error('Rotina DTT:',error.message));return;
      }
      if (pathname === '/api/intake/preflight' && request.method === 'GET') {
        if(requireAdmin(response,auth.user,'Apenas ADMIN pode verificar a integração.'))return;
        const token=await getGraphAccessTokenForDiagnostics();
        const res=await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(DTT_MAILBOX)}/messages?$top=1&$select=id`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(30000)});
        const smtp=getSmtpConfigFromEnv();
        sendJson(response,200,{mailbox:DTT_MAILBOX,mailboxAccessible:res.ok,graphStatus:res.status,smtpConfigured:Boolean(smtp.host&&smtp.user&&smtp.password&&smtp.from),production:productionIntake});return;
      }
      if (pathname === '/api/intake/activate' && request.method === 'POST') {
        if(requireAdmin(response,auth.user,'Apenas ADMIN pode ativar a rotina.'))return;
        if(!productionIntake) {sendError(response,422,'Ativação real disponível somente com banco de produção.');return;}
        const token=await getGraphAccessTokenForDiagnostics();
        const check=await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(DTT_MAILBOX)}/messages?$top=1&$select=id`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(30000)});
        if(!check.ok){sendError(response,422,`Graph não permite ler a caixa do Gerson: HTTP ${check.status}.`);return;}
        const smtp=getSmtpConfigFromEnv();if(!smtp.host||!smtp.user||!smtp.password||!smtp.from){sendError(response,422,'SMTP não configurado.');return;}
        const runtime=await intakeStore.activate(new Date().toISOString(),auth.user);
        sendJson(response,200,{enabled:true,intervalMinutes:DTT_INBOX_INTERVAL_MS / 60000,reminderMinutes:DTT_REMINDER_INTERVAL_MS / 60000,runtime});
        runDttHourlyIfEnabled().catch(error=>console.error('Rotina DTT:',error.message));return;
      }
      if (pathname === '/api/intake/drafts' && request.method === 'GET') {
        sendJson(response, 200, { drafts: await intakeStore.list() }); return;
      }
      if (pathname === '/api/intake/notifications' && request.method === 'GET') {
        if (requireAdmin(response, auth.user, 'Apenas ADMIN pode consultar prévias de envio.')) return;
        sendJson(response, 200, { notifications: await intakeStore.notifications(), simulated: !productionIntake }); return;
      }
      if (/^\/api\/intake\/[a-f0-9-]+$/.test(pathname) && request.method === 'GET') {
        sendJson(response, 200, await intakeStore.get(pathname.split('/').at(-1))); return;
      }
      if (request.method !== 'POST') { sendError(response, 405, 'Método não permitido.'); return; }
      const payload = await readJsonBody(request);
      if (pathname === '/api/intake/receive') {
        if(productionIntake){sendError(response,403,'Recebimento manual de teste indisponível em produção.');return;}
        if (requireAdmin(response, auth.user, 'Apenas ADMIN pode simular o recebimento.')) return;
        sendJson(response, 200, await intakeStore.receive(payload, auth.user)); return;
      }
      const maintenance = pathname.match(/^\/api\/intake\/([a-f0-9-]+)\/(refresh-search|review-indications|resend-review|resend-review-now)$/);
      if (maintenance) {
        if (requireAdmin(response,auth.user,'Apenas ADMIN pode atualizar a pesquisa e reenviar a revisão.')) return;
        const [,id,action] = maintenance;
        if (action === 'review-indications') {
          const current = await intakeStore.get(id);
          const cvs = [];
          for (const candidate of current.candidates || []) {
            const cv = await getCurriculumFromMongo(candidate.id);
            if (cv) cvs.push(cv);
          }
          const prepared = { candidates: matchIntakeCandidates(cvs, current.draft.fields), totalEvaluated: cvs.length };
          sendJson(response, 200, await intakeStore.refreshSearch(id, payload.revision, auth.user, prepared)); return;
        }
        if (action === 'resend-review-now' && !String(payload.reason || '').trim()) { sendError(response,422,'Informe o motivo único do reenvio.'); return; }
        const result = action === 'refresh-search'
          ? await intakeStore.refreshSearch(id,payload.revision,auth.user)
          : action === 'resend-review-now'
            ? await dttHourly.notify(id,undefined,undefined,undefined,String(payload.reason || '').trim())
            : await dttHourly.notify(id,Number(payload.revision));
        sendJson(response,200,result); return;
      }
      const match = pathname.match(/^\/api\/intake\/([a-f0-9-]+)\/(review|select|confirm|cancel)$/);
      if (!match) { sendError(response, 404, 'Solicitação não encontrada.'); return; }
      const [, id, action] = match;
      if (action === 'review' && (!payload.fields || typeof payload.fields !== 'object' || Array.isArray(payload.fields))) {
        sendError(response, 422, 'Dados da revisão ausentes ou inválidos. Atualize a solicitação.'); return;
      }
      const result = action === 'review'
        ? await intakeStore.review(id, payload.fields, payload.revision, auth.user)
        : action === 'select'
          ? await intakeStore.select(id, payload.revision, payload.selectedIds, auth.user)
        : action === 'confirm'
          ? await intakeStore.confirm(id, payload.revision, payload.selectedIds, auth.user, payload.acknowledged)
          : await intakeStore.cancel(id, payload.revision, auth.user);
      if (action === 'confirm') {
        result.createdNotifications = await notifyDttOpportunityCreated(result, auth.user);
      }
      sendJson(response, 200, result); return;
    }

    const canAccessBeforePasswordChange = pathname === '/api/change-password' || pathname === '/api/logout';
    if (auth.user.mustChangePassword && !canAccessBeforePasswordChange) {
      sendError(response, 403, 'Troque sua senha para continuar.');
      return;
    }
    if (isConsultantUser(auth.user) && !consultantCanAccessApi(pathname, request.method)) {
      sendError(response, 403, 'Perfil consultor tem acesso apenas ao Status Report e aos próprios apontamentos de Billing.');
      return;
    }

    if (pathname === '/api/crm' || pathname.startsWith('/api/crm/')) {
      await handleCrm(request, response, route, auth.user, { sendJson, readJsonBody, readRequestBodyBuffer });
      return;
    }

    if (pathname === '/api/allocated-monthly' || pathname.startsWith('/api/allocated-monthly/')) {
      if (requireAdmin(response, auth.user)) return;
      await handleAllocatedMonthly(request, response, route, auth.user, { sendJson, readJsonBody, readRequestBodyBuffer });
      return;
    }

    const allocationResource = pathname.match(/^\/api\/allocateds\/([^/]+)\/(rate-periods|documents)(?:\/([^/]+))?$/);
    if (allocationResource) {
      const [, rawId, resource, documentId] = allocationResource;
      const allocatedId = decodeURIComponent(rawId);
      const db = await readDatabaseCollections(['clients', 'allocateds']);
      const allocated = db.allocateds.find((row) => row.id === allocatedId);
      if (!allocated) {
        sendError(response, 404, 'Alocado não encontrado.');
        return;
      }
      if (resource === 'documents') {
        await handleAllocationDocuments(request, response, allocatedId, documentId, auth.user, {
          sendJson, readRequestBodyBuffer
        });
        return;
      }
      if (!documentId && request.method === 'GET') {
        sendJson(response, 200, enrichAllocated(allocated, db));
        return;
      }
      if (!documentId && request.method === 'POST') {
        const updated = await saveAllocatedRatePeriod(allocatedId, await readJsonBody(request, 4096));
        sendJson(response, 200, enrichAllocated(updated, db));
        if (updated.pricing?.notices?.length) dispatchAllocationRateNotices(allocatedId);
        return;
      }
      sendError(response, 405, 'Operação de vigência inválida.');
      return;
    }

    if (request.method === 'GET' && pathname === '/api/admin/mail-folder-diagnostics') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem consultar diagnostico de e-mails.');
        return;
      }

      const diagnostics = await withTimeout(
        getMailFolderDiagnostics(),
        120000,
        'Tempo esgotado ao consultar pastas do Outlook.'
      );

      sendJson(response, 200, {
        ok: true,
        diagnostics
      });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/admin/mail-search') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem consultar e-mails.');
        return;
      }

      const diagnostics = await withTimeout(
        getMailSearchDiagnostics(route.searchParams.get('query') || '', {
          top: route.searchParams.get('top') || 25
        }),
        120000,
        'Tempo esgotado ao pesquisar e-mails no Outlook.'
      );

      sendJson(response, 200, {
        ok: true,
        diagnostics
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/logout') {
      sessions.delete(auth.token);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (pathname === '/api/admin/candidate-fit/reconcile' && request.method === 'POST') {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode reprocessar a aderência dos currículos.')) return;
      const payload = await readJsonBody(request);
      const since = String(payload.since || new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString());
      const jobId = startCandidateFitReconciliation(since, payload.mode === 'historical_review');
      if (!jobId) {
        sendJson(response, 409, { error: 'Já existe uma reconciliação de aderência em andamento.', ...candidateFitReconciliation });
        return;
      }
      sendJson(response, 202, { jobId, status: 'running', since });
      return;
    }

    if (pathname === '/api/admin/candidate-fit/reconcile' && request.method === 'GET') {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode consultar a reconciliação de aderência.')) return;
      sendJson(response, 200, { ...candidateFitReconciliation });
      return;
    }

    if (pathname === '/api/admin/final-opportunities/fill-missing-closing-dates' && request.method === 'POST') {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode corrigir datas de oportunidades encerradas.')) return;
      const payload = await readJsonBody(request);
      if (String(payload.confirm || '').trim() !== 'PREENCHER_DATAS_ENCERRADAS') {
        sendError(response, 422, 'Confirmação inválida para preenchimento das datas.');
        return;
      }
      const closingDate = String(payload.closingDate || '').trim();
      const db = await readDatabaseCollections(['opportunities', 'candidates']);
      const targetIds = new Set((db.opportunities || [])
        .filter(item => ['Closed', 'LOST'].includes(item.status) && !String(item.closingDate || '').trim())
        .map(item => item.id));
      const pendingCandidatesBefore = (db.candidates || []).filter(candidate =>
        targetIds.has(candidate.opportunityId) && candidate.stage !== 'Reprovado'
      ).length;
      let updated;
      try {
        updated = fillMissingFinalOpportunityClosingDates(db, closingDate);
      } catch (error) {
        sendError(response, 422, String(error.message || error));
        return;
      }
      await writeDatabaseCollections(db, ['opportunities', 'candidates']);
      const pendingCandidatesAfter = (db.candidates || []).filter(candidate =>
        targetIds.has(candidate.opportunityId) && candidate.stage !== 'Reprovado'
      ).length;
      sendJson(response, 200, {
        ok: true,
        closingDate,
        updatedCount: updated.length,
        updated,
        candidatesRejected: pendingCandidatesBefore - pendingCandidatesAfter,
        pendingCandidatesAfter
      });
      return;
    }

    if (pathname === '/api/admin/uno-billing' && request.method === 'GET') {
      if (requireAdmin(response, auth.user)) return;
      sendJson(response, 200, await unoBillingStatus());
      return;
    }
    if (pathname === '/api/admin/uno-billing/run' && request.method === 'POST') {
      if (requireAdmin(response, auth.user)) return;
      const payload = await readJsonBody(request);
      sendJson(response, 200, await runUnoBilling({ manual: true, test: payload.test === true, dryRun: payload.dryRun === true }));
      return;
    }

    if (pathname === '/api/admin/email-logs' && ['GET', 'POST'].includes(request.method)) {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem consultar o histórico de e-mails.');
        return;
      }
      const db = await readDatabaseCollections(['candidates', 'selectedCandidates', 'opportunities']);
      if (request.method === 'POST') {
        const previousLogs = new Set((await readEmailLogs()).map(item => item.id));
        for (const row of legacyEmailLogs(db)) {
          const existing = previousLogs.has(row.id);
          if (!existing) await writeEmailLog(row);
        }
        const mailbox = String(process.env.GRAPH_EMAIL || 'robocv@alcateiaconsulting.com.br').trim();
        const token = await withTimeout(getGraphAccessTokenForDiagnostics(), 15000, 'Tempo esgotado na autenticação Microsoft.');
        const query = new URLSearchParams({ '$top': '1000', '$select': 'id,subject,sentDateTime,toRecipients', '$orderby': 'sentDateTime desc' });
        const result = await fetch('https://graph.microsoft.com/v1.0/users/' + encodeURIComponent(mailbox) + '/mailFolders/sentitems/messages?' + query, {
          headers: { authorization: 'Bearer ' + token, Prefer: 'IdType="ImmutableId"' }, signal: AbortSignal.timeout(20000)
        });
        if (!result.ok) { sendError(response, 502, 'Não foi possível consultar o histórico Microsoft: HTTP ' + result.status); return; }
        const data = await result.json();
        const saved = await readEmailLogs();
        let imported = 0;
        for (const message of data.value || []) {
          const row = receivedMessageLog(message, mailbox);
          if (!row || saved.some(item => item.id === row.id || (item.type === 'received' && item.source === 'system' && item.status === 'sent' && item.to?.toLowerCase() === row.to.toLowerCase() && Math.abs(Date.parse(item.sentAt) - Date.parse(row.sentAt)) < 120000))) continue;
          await writeEmailLog(row);
          saved.push(row);
          imported++;
        }
        sendJson(response, 200, { imported, scanned: (data.value || []).length });
        return;
      }
      const filters = Object.fromEntries(route.searchParams);
      sendJson(response, 200, queryEmailLogs([...legacyEmailLogs(db), ...await readEmailLogs()], filters));
      return;
    }

    if (request.method === 'GET' && pathname === '/api/admin/email-processing-runtime') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem consultar o agendador de e-mails.');
        return;
      }
      if (!emailProcessingRuntimeStore) {
        sendError(response, 503, 'Agendador persistente nao esta ativo neste ambiente.');
        return;
      }
      if (route.searchParams.get('cvAudit') === 'latest') {
        const audit = await emailProcessingRuntimeStore.latestCvAudit();
        if (!audit) {
          sendError(response, 404, 'Nenhuma auditoria de CVs registrada.');
          return;
        }
        sendJson(response, 200, { checkedAt: toISODate(), version: APP_VERSION, audit });
        return;
      }
      if (route.searchParams.has('cvJournal')) {
        const journal = await emailProcessingRuntimeStore.recentCvJournal(route.searchParams.get('cvJournal'));
        sendJson(response, 200, { checkedAt: toISODate(), version: APP_VERSION, journal });
        return;
      }
      const [runtime, runs] = await Promise.all([
        emailProcessingRuntimeStore.status(),
        emailProcessingRuntimeStore.recentRuns(20)
      ]);
      sendJson(response, 200, {
        checkedAt: toISODate(),
        version: APP_VERSION,
        runtime,
        runs,
        inMemory: {
          running: emailProcessing.running,
          jobId: emailProcessing.jobId,
          status: emailProcessing.status,
          startedAt: emailProcessing.startedAt,
          finishedAt: emailProcessing.finishedAt,
          error: emailProcessing.erro
        }
      });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/admin/candidate-email-diagnostics') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem consultar os envios.');
        return;
      }
      const db = await readDatabase();
      const smtp = getSmtpConfigFromEnv();
      const mailbox = String(process.env.GRAPH_EMAIL || 'robocv@alcateiaconsulting.com.br').trim();
      const graph = { mailbox, connected: false, sampleSize: 0, events: [], error: '' };
      try {
        const token = await withTimeout(getGraphAccessTokenForDiagnostics(), 15000, 'Tempo esgotado ao autenticar Microsoft.');
        const query = new URLSearchParams({ '$top': '1000', '$select': 'subject,sentDateTime', '$orderby': 'sentDateTime desc' });
        const result = await fetch('https://graph.microsoft.com/v1.0/users/' + encodeURIComponent(mailbox) + '/mailFolders/sentitems/messages?' + query, {
          headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000)
        });
        if (!result.ok) throw new Error('Consulta Microsoft recusada: HTTP ' + result.status);
        const data = await result.json();
        graph.connected = true;
        graph.sampleSize = (data.value || []).length;
        graph.events = summarizeSentMessages(data.value || []);
      } catch (error) {
        graph.error = String(error.message || error).split(': {')[0].slice(0, 200);
      }
      sendJson(response, 200, {
        checkedAt: toISODate(),
        smtp: { configured: isSmtpAccountConfigured(smtp), host: smtp.host, user: smtp.user, from: smtp.from },
        notifications: summarizeCandidateEmails(db), graph,
        processing: { status: emailProcessing.status, finishedAt: emailProcessing.finishedAt, confirmationsInCurrentLog: (String(emailProcessing.logs || '').match(/Confirmação de recebimento enviada/g) || []).length },
        note: 'Consulta sem envio. Itens enviados não comprovam entrega na caixa do destinatário; ausência na amostra não comprova falha.'
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/admin/smtp-diagnostics') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem testar SMTP.');
        return;
      }

      const smtpConfig = getSmtpConfigFromEnv();
      const safeConfig = smtpSafeConfig(smtpConfig);
      if (!safeConfig.configured) {
        sendJson(response, 200, {
          ok: false,
          config: safeConfig,
          error: 'SMTP nao esta completamente configurado.'
        });
        return;
      }

      const startedAt = Date.now();
      try {
        await withTimeout(sendMail({
          ...smtpConfig,
          to: auth.user.email,
          subject: 'Teste SMTP - Alcateia',
          timeoutMs: 10000,
          text: 'Teste tecnico de SMTP da recuperacao de senha.'
        }), 15000, 'Tempo esgotado no teste SMTP.');
        sendJson(response, 200, {
          ok: true,
          elapsedMs: Date.now() - startedAt,
          config: safeConfig
        });
      } catch (error) {
        sendJson(response, 200, {
          ok: false,
          elapsedMs: Date.now() - startedAt,
          config: safeConfig,
          error: error.message || 'Falha no teste SMTP.'
        });
      }
      return;
    }

    if (request.method === 'POST' && pathname === '/api/change-password') {
      const payload = await readJsonBody(request);
      const newPassword = String(payload.newPassword ?? '');
      const confirmation = String(payload.confirmPassword ?? '');

      if (newPassword.length < 6) {
        sendError(response, 422, 'A nova senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (newPassword !== confirmation) {
        sendError(response, 422, 'A confirmacao da senha nao confere.');
        return;
      }
      if (verifyPassword(newPassword, auth.user.passwordHash)) {
        sendError(response, 422, 'Escolha uma senha diferente da senha inicial.');
        return;
      }
      auth.user.passwordHash = hashPassword(newPassword);
      auth.user.mustChangePassword = false;
      auth.user.passwordChangedAt = toISODate();
      await withTimeout(process.env.LOCAL_INTAKE_MODE === 'true'
        ? intakeStore.changePassword(auth.user.id, previousPasswordHash, auth.user.passwordHash)
        : writeUserRecord(auth.user), 10000, 'Tempo esgotado ao gravar nova senha.');

      sendJson(response, 200, {
        user: sanitizeUser(auth.user)
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/admin/migrate-mongodb') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem executar a migracao.');
        return;
      }

      const payload = await readJsonBody(request);
      if (String(payload.confirm || '').trim() !== 'MIGRAR_PARA_MONGO') {
        sendError(response, 422, 'Informe confirm=MIGRAR_PARA_MONGO para executar a migracao.');
        return;
      }

      if (!isMongoTalentosConfigured()) {
        sendError(response, 500, 'MongoDB nao esta configurado neste ambiente.');
        return;
      }

      const localDb = await readLocalDatabase();
      const renameResult = await renameLegacyCurriculumsCollection().catch((error) => ({
        changed: false,
        error: error.message
      }));
      const migratedDb = await writeMongoAppDatabase(localDb);
      const migratedCollections = Object.fromEntries(
        MONGO_APP_COLLECTIONS.map((collection) => [
          collection,
          Array.isArray(migratedDb[collection]) ? migratedDb[collection].length : 0
        ])
      );
      const curriculumBootstrap = await loadCurriculumsForBootstrap({
        ...migratedDb,
        curriculums: []
      });

      sendJson(response, 200, {
        ok: true,
        database: process.env.MONGODB_DB || 'Banco_de_Talentos',
        renamedCurriculums: renameResult,
        migratedCollections,
        curriculums: {
          source: curriculumBootstrap.source,
          total: curriculumBootstrap.stats?.total_candidatos ?? curriculumBootstrap.curriculums.length,
          loaded: curriculumBootstrap.curriculums.length
        }
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/admin/clear-operational-data') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem limpar dados operacionais.');
        return;
      }
      await ensureAuthDatabase(auth);

      const payload = await readJsonBody(request);
      const allowedCollections = new Set(['opportunities', 'candidates', 'allocateds']);
      const requestedCollections = Array.isArray(payload.collections)
        ? payload.collections.map((collection) => String(collection || '').trim()).filter(Boolean)
        : ['opportunities', 'candidates', 'allocateds'];
      const invalidCollections = requestedCollections.filter((collection) => !allowedCollections.has(collection));

      if (String(payload.confirm || '').trim() !== 'APAGAR_DADOS_OPERACIONAIS') {
        sendError(response, 422, 'Informe confirm=APAGAR_DADOS_OPERACIONAIS para executar a limpeza.');
        return;
      }
      if (invalidCollections.length) {
        sendError(response, 422, `Colecoes nao permitidas: ${invalidCollections.join(', ')}`);
        return;
      }

      const before = Object.fromEntries(
        requestedCollections.map((collection) => [
          collection,
          Array.isArray(auth.db[collection]) ? auth.db[collection].length : 0
        ])
      );

      for (const collection of requestedCollections) {
        auth.db[collection] = [];
      }

      await writeDatabase(auth.db);

      const after = Object.fromEntries(requestedCollections.map((collection) => [collection, 0]));
      sendJson(response, 200, {
        ok: true,
        clearedCollections: requestedCollections,
        before,
        after
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/admin/import-operational-data') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem importar dados operacionais.');
        return;
      }
      await ensureAuthDatabase(auth);

      const payload = await readJsonBody(request);
      if (String(payload.confirm || '').trim() !== 'IMPORTAR_MIGRACAO_PROD') {
        sendError(response, 422, 'Informe confirm=IMPORTAR_MIGRACAO_PROD para executar a importacao.');
        return;
      }

      const clients = Array.isArray(payload.clients) ? payload.clients : [];
      const opportunities = Array.isArray(payload.opportunities) ? payload.opportunities : [];
      const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
      const allocateds = Array.isArray(payload.allocateds) ? payload.allocateds : [];
      const before = {
        clients: auth.db.clients.length,
        opportunities: auth.db.opportunities.length,
        candidates: auth.db.candidates.length,
        allocateds: auth.db.allocateds.length
      };

      const clientKey = (value) => String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      const existingClientKeys = new Set(auth.db.clients.map((client) => clientKey(client.customerName)));

      for (const item of clients) {
        const customerName = String(item.customerName ?? item.name ?? '').trim();
        if (!customerName || existingClientKeys.has(clientKey(customerName))) continue;

        auth.db.clients.push({
          id: String(item.id || createId('client', customerName)).trim(),
          customerName,
          primaryContactName: String(item.primaryContactName ?? '').trim(),
          primaryContactEmail: String(item.primaryContactEmail ?? '').trim(),
          primaryContactPhone: String(item.primaryContactPhone ?? '').trim(),
          observation: String(item.observation ?? '').trim(),
          createdAt: String(item.createdAt ?? toISODate()).trim()
        });
        existingClientKeys.add(clientKey(customerName));
      }

      if (payload.replaceOperationalData !== false) {
        auth.db.opportunities = [];
        auth.db.candidates = [];
        auth.db.allocateds = [];
      }

      const validClientIds = new Set(auth.db.clients.map((client) => client.id));
      const importedOpportunities = opportunities.map((item) => ({
        id: String(item.id || createId('opp', item.opportunity)).trim(),
        externalId: String(item.externalId ?? '').trim(),
        clientId: String(item.clientId ?? '').trim(),
        opportunity: String(item.opportunity ?? '').trim(),
        opportunityOriginalName: String(item.opportunityOriginalName ?? '').trim(),
        opportunityCode: String(item.opportunityCode ?? '').trim(),
        status: normalizeOpportunityStatus(item.status || 'Open'),
        openingDate: String(item.openingDate ?? new Date().toISOString().slice(0, 10)).trim(),
        closingDate: String(item.closingDate ?? '').trim(),
        monthYear: String(item.monthYear ?? monthYearFromDate(item.openingDate)).trim(),
        model: normalizeOpportunityModel(item.model || 'Alocação'),
        owner: String(item.owner ?? '').trim(),
        quantity: Number(item.quantity ?? 1),
        closedQuantity: Number(item.closedQuantity ?? 0),
        contractValue: Number(item.contractValue ?? 0),
        observation: String(item.observation ?? '').trim(),
        source: String(item.source ?? 'importacao').trim(),
        createdAt: String(item.createdAt ?? toISODate()).trim()
      }));
      const invalidOpportunity = importedOpportunities.find((item) => !item.opportunity || !validClientIds.has(item.clientId));
      if (invalidOpportunity) {
        sendError(response, 422, `Oportunidade invalida ou sem cliente valido: ${invalidOpportunity.opportunity || invalidOpportunity.id}`);
        return;
      }

      auth.db.opportunities.push(...importedOpportunities);
      const validOpportunityIds = new Set(auth.db.opportunities.map((opportunity) => opportunity.id));
      const importedCandidates = candidates.map((item) => normalizeCandidate({
        id: String(item.id || createId('cand', item.name)).trim(),
        externalId: String(item.externalId ?? '').trim(),
        name: item.name,
        curriculumId: item.curriculumId,
        opportunityId: item.opportunityId,
        hourlyRate: item.hourlyRate,
        observation: item.observation,
        approved: item.approved,
        stage: item.stage,
        aderencia: item.aderencia,
        source: item.source,
        notes: item.notes,
        createdAt: String(item.createdAt ?? toISODate()).trim()
      }));
      const invalidCandidate = importedCandidates.find((item) => !item.name || !validOpportunityIds.has(item.opportunityId));
      if (invalidCandidate) {
        sendError(response, 422, `Candidato invalido ou sem oportunidade valida: ${invalidCandidate?.name || invalidCandidate?.id || '-'}`);
        return;
      }

      auth.db.candidates.push(...importedCandidates);
      const validCandidateIds = new Set(auth.db.candidates.map((candidate) => candidate.id));
      const importedAllocateds = allocateds.map((item) => normalizeAllocated({
        id: String(item.id || createId('alloc', item.code || item.consultant)).trim(),
        externalId: item.externalId,
        code: item.code,
        consultant: item.consultant,
        skill: item.skill,
        clientId: item.clientId,
        hourlyRate: item.hourlyRate,
        saleHourlyRate: item.saleHourlyRate,
        monthlyHours: item.monthlyHours,
        contractTerm: item.contractTerm,
        contractType: item.contractType,
        companyName: item.companyName,
        companyCnpj: item.companyCnpj,
        companyAddress: item.companyAddress,
        companyCity: item.companyCity,
        companyState: item.companyState,
        companyZip: item.companyZip,
        contactAddress: item.contactAddress,
        contactCity: item.contactCity,
        contactState: item.contactState,
        contactZip: item.contactZip,
        rg: item.rg,
        cpf: item.cpf,
        birthDate: item.birthDate,
        motherName: item.motherName,
        phone: item.phone,
        consultantEmail: item.consultantEmail,
        startDate: item.startDate,
        active: item.active,
        endDate: item.endDate,
        manager: item.manager,
        managerEmail: item.managerEmail,
        managerPhone: item.managerPhone,
        candidateId: validCandidateIds.has(String(item.candidateId ?? '').trim()) ? String(item.candidateId).trim() : '',
        curriculumId: item.curriculumId,
        opportunityId: validOpportunityIds.has(String(item.opportunityId ?? '').trim()) ? String(item.opportunityId).trim() : '',
        source: item.source,
        createdAt: String(item.createdAt ?? toISODate()).trim()
      }));
      const invalidAllocated = importedAllocateds.find((item) => !item.code || !item.consultant || !validClientIds.has(item.clientId));
      if (invalidAllocated) {
        sendError(response, 422, `Alocado invalido ou sem cliente valido: ${invalidAllocated?.consultant || invalidAllocated?.code || '-'}`);
        return;
      }
      const duplicatedImportedAllocatedCodes = duplicatedAllocatedCodeGroups(importedAllocateds);
      if (duplicatedImportedAllocatedCodes.length) {
        const duplicate = duplicatedImportedAllocatedCodes[0].items[0];
        sendError(response, 409, `Importacao bloqueada: codigo de alocado duplicado (${duplicate.code}). Corrija a origem antes de importar.`);
        return;
      }
      const duplicatedExistingAllocated = importedAllocateds.find((item) => findAllocatedByCode(auth.db.allocateds, item.code));
      if (duplicatedExistingAllocated) {
        sendError(response, 409, `Importacao bloqueada: ja existe alocado com o codigo ${duplicatedExistingAllocated.code}.`);
        return;
      }

      auth.db.allocateds.push(...importedAllocateds);
      syncCandidatesWithOpportunityClosures(auth.db);
      await writeDatabase(auth.db);

      sendJson(response, 200, {
        ok: true,
        before,
        imported: {
          clients: clients.length,
          opportunities: importedOpportunities.length,
          candidates: importedCandidates.length,
          allocateds: importedAllocateds.length
        },
        after: {
          clients: auth.db.clients.length,
          opportunities: auth.db.opportunities.length,
          candidates: auth.db.candidates.length,
          allocateds: auth.db.allocateds.length
        }
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/admin/reset-user-passwords') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem resetar senhas.');
        return;
      }

      const payload = await readJsonBody(request);
      if (String(payload.confirm || '').trim() !== 'RESETAR_SENHAS_PROD') {
        sendError(response, 422, 'Informe confirm=RESETAR_SENHAS_PROD para resetar as senhas.');
        return;
      }

      const defaultPassword = String(payload.password || 'Alcateia123');
      if (defaultPassword.length < 6) {
        sendError(response, 422, 'A senha padrao deve ter pelo menos 6 caracteres.');
        return;
      }

      const db = await readDatabase();
      const timestamp = toISODate();
      const updatedUsers = [];

      for (const user of db.users) {
        user.passwordHash = hashPassword(defaultPassword);
        user.mustChangePassword = Boolean(payload.mustChangePassword);
        user.passwordChangedAt = timestamp;
        user.updatedAt = timestamp;
        delete user.passwordResetTokenHash;
        delete user.passwordResetExpiresAt;
        await withTimeout(writeUserRecord(user), 10000, `Tempo esgotado ao gravar usuario ${user.email}.`);
        updatedUsers.push(sanitizeUser(user));
      }

      sendJson(response, 200, {
        ok: true,
        updated: updatedUsers.length,
        users: updatedUsers
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/admin/sync-legacy-curriculums') {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem sincronizar curriculos.');
        return;
      }

      const payload = await readJsonBody(request);
      if (String(payload.confirm || '').trim() !== 'SINCRONIZAR_CURRICULOS') {
        sendError(response, 422, 'Informe confirm=SINCRONIZAR_CURRICULOS para executar a sincronizacao.');
        return;
      }
      if (!isMongoTalentosConfigured()) {
        sendError(response, 500, 'MongoDB de talentos nao esta configurado neste ambiente.');
        return;
      }

      const sync = await withTimeout(
        syncLegacyCandidatesIntoCurriculums(),
        600000,
        'Tempo esgotado ao sincronizar curriculos legados.'
      );

      sendJson(response, 200, {
        ok: true,
        sync
      });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/bootstrap') {
      const view = route.searchParams.get('view') || 'dashboard';
      const scope = workspaceBootstrapScope(view, isConsultantUser(auth.user));
      if (!scope) {
        sendError(response, 400, 'Tela não reconhecida.');
        return;
      }
      if (scope.forbidden) {
        sendError(response, 403, 'Seu perfil não tem acesso a esta tela.');
        return;
      }
      sendJson(response, 200, await buildWorkspaceBootstrap(view, scope, auth));
      return;
    }

    if (request.method === 'GET' && pathname === '/api/curriculum-templates') {
      const templates = await listCurriculumTemplates();
      sendJson(response, 200, { templates });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/curriculums/selection/opportunities') {
      const { opportunities } = await readDatabaseCollections(['opportunities']);
      const options = opportunities.filter((item) => item.status === 'Open')
        .map(({ id, opportunity, opportunityCode, status }) => ({ id, opportunity, opportunityCode, status }));
      sendJson(response, 200, { opportunities: options });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/curriculums') {
      const name = String(route.searchParams.get('name') || '').trim();
      const skills = String(route.searchParams.get('skills') || '').trim();
      const page = Math.max(1, Math.min(1000, Math.floor(Number(route.searchParams.get('page'))) || 1));
      if (!name && !skills) {
        sendJson(response, 200, { items: [], page: 1, hasNext: false });
        return;
      }
      const filters = { name, skills, page };
      const result = isMongoTalentosConfigured()
        ? await searchCurriculumsFromMongo(filters)
        : await pageCurriculums((await readDatabaseCollections(['curriculums'])).curriculums, filters);
      sendJson(response, 200, result);
      return;
    }

    if (request.method === 'GET' && /^\/api\/curriculums\/[^/]+$/.test(pathname)) {
      const curriculumId = decodeURIComponent(pathname.split('/').at(-1));
      const db = isMongoTalentosConfigured() ? auth.db : await readDatabaseCollections(['curriculums']);
      const curriculum = await getCurriculumByIdentifier(db, curriculumId);
      if (!curriculum) {
        sendError(response, 404, 'Curriculo nao encontrado na base interna.');
        return;
      }
      sendJson(response, 200, curriculum);
      return;
    }

    if (request.method === 'GET' && /^\/api\/curriculums\/[^/]+\/observations$/.test(pathname)) {
      await ensureAuthDatabase(auth);
      const curriculumId = decodeURIComponent(pathname.split('/').at(-2));
      const curriculum = await getCurriculumForObservation(auth.db, curriculumId).catch(() => null);
      const curriculumAliases = new Set([
        curriculumId,
        curriculum?.id,
        curriculum?.id_controle,
        curriculum?.mongoId
      ].filter(Boolean).map((value) => String(value).trim()));
      const observations = auth.db.curriculumObservations
        .filter((observation) => curriculumAliases.has(observation.curriculumId))
        .map((observation) => {
          const user = auth.db.users.find((item) => item.id === observation.userId);
          return {
            ...observation,
            userName: observation.userName || user?.name || '',
            userEmail: observation.userEmail || user?.email || ''
          };
        })
        .sort((first, second) => String(second.date || '').localeCompare(String(first.date || '')));

      sendJson(response, 200, observations);
      return;
    }

    if (request.method === 'POST' && /^\/api\/curriculums\/[^/]+\/observations$/.test(pathname)) {
      await ensureAuthDatabase(auth);
      const curriculumId = decodeURIComponent(pathname.split('/').at(-2));
      const payload = await readJsonBody(request);
      const observationText = String(payload.observation ?? payload.observacoes ?? '').trim();

      if (!observationText) {
        sendError(response, 422, 'Informe a observacao do candidato.');
        return;
      }

      const curriculum = await getCurriculumForObservation(auth.db, curriculumId);
      if (!curriculum) {
        sendError(response, 404, 'Curriculo nao encontrado.');
        return;
      }

      const observation = appendCurriculumObservation(auth.db, curriculum, observationText, auth.user, curriculumId);
      if (!observation) {
        sendError(response, 422, 'Nao foi possivel vincular a observacao ao curriculo.');
        return;
      }
      await writeDatabaseCollections(auth.db, ['curriculumObservations']);
      sendJson(response, 201, observation);
      return;
    }

    if (request.method === 'GET' && pathname === '/api/record-observations') {
      await ensureAuthDatabase(auth);
      const entityType = String(route.searchParams.get('entityType') || '').trim();
      const entityId = String(route.searchParams.get('entityId') || '').trim();
      const observations = (auth.db.recordObservations || [])
        .filter((observation) => (!entityType || observation.entityType === entityType) && (!entityId || observation.entityId === entityId))
        .sort((first, second) => String(second.date || '').localeCompare(String(first.date || '')));
      sendJson(response, 200, observations);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/record-observations') {
      await ensureAuthDatabase(auth);
      const payload = await readJsonBody(request);
      const observation = appendRecordObservation(
        auth.db,
        payload.entityType,
        payload.entityId,
        payload.observation,
        auth.user
      );

      if (!observation) {
        sendError(response, 422, 'Informe tipo, registro e observacao.');
        return;
      }

      await writeDatabaseCollections(auth.db, ['recordObservations']);
      sendJson(response, 201, observation);
      return;
    }

    if (request.method === 'PATCH' && /^\/api\/curriculums\/[^/]+$/.test(pathname)) {
      await ensureAuthDatabase(auth);
      const curriculumId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const updated = await updateCurriculumByIdentifier(auth.db, curriculumId, payload);

      if (!updated) {
        sendError(response, 404, 'Candidato nao encontrado no Banco de Talentos.');
        return;
      }

      sendJson(response, 200, updated);
      return;
    }

    if (request.method === 'GET' && /^\/api\/curriculums\/[^/]+\/original-file$/.test(pathname)) {
      if (!isMongoTalentosConfigured()) {
        sendError(response, 404, 'CV original disponivel apenas para curriculos armazenados no MongoDB.');
        return;
      }

      const curriculumId = decodeURIComponent(pathname.split('/').at(-2));
      const originalFile = await getOriginalCurriculumFileFromMongo(curriculumId);
      if (!originalFile) {
        sendError(response, 404, 'CV original nao encontrado para este candidato.');
        return;
      }

      sendStreamDownload(
        response,
        originalFile.filename,
        originalFile.stream,
        originalFile.contentType,
        originalFile.length
      );
      return;
    }

    if (request.method === 'DELETE' && /^\/api\/curriculums\/[^/]+$/.test(pathname)) {
      if (String(auth.user.role || '').toLowerCase() !== 'admin') {
        sendError(response, 403, 'Apenas administradores podem apagar curriculos.');
        return;
      }

      await ensureAuthDatabase(auth);
      const curriculumId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request).catch(() => ({}));
      if (String(payload.confirm || '').trim() !== 'APAGAR_CURRICULO') {
        sendError(response, 422, 'Informe confirm=APAGAR_CURRICULO para apagar o curriculo.');
        return;
      }

      let deleted = null;
      if (isMongoTalentosConfigured()) {
        deleted = await deleteCurriculumFromMongo(curriculumId);
        if (!deleted) {
          sendError(response, 404, 'Candidato nao encontrado no Banco de Talentos.');
          return;
        }
      } else {
        const existing = await getCurriculumByIdentifier(auth.db, curriculumId);
        if (!existing) {
          sendError(response, 404, 'Candidato nao encontrado no Banco de Talentos.');
          return;
        }

        const index = auth.db.curriculums.findIndex((item) => (
          item.id === curriculumId ||
          item.id_controle === curriculumId ||
          item.mongoId === curriculumId ||
          `mongo_${item.mongoId}` === curriculumId
        ));
        if (index >= 0) {
          [deleted] = auth.db.curriculums.splice(index, 1);
          await writeDatabase(auth.db);
        }

        if (!deleted) {
          sendError(response, 404, 'Candidato nao encontrado no Banco de Talentos.');
          return;
        }
      }

      sendJson(response, 200, {
        ok: true,
        deleted: {
          id: deleted.id,
          id_controle: deleted.id_controle,
          nome: deleted.nome,
          email: deleted.email
        }
      });
      return;
    }

    if (request.method === 'POST' && /^\/api\/curriculums\/[^/]+\/export-template$/.test(pathname)) {
      await ensureAuthDatabase(auth);
      const parts = pathname.split('/');
      const curriculumId = decodeURIComponent(parts.at(-2));
      const payload = await readJsonBody(request);
      const templateId = String(payload.templateId || payload.template_id || '').trim();

      if (!templateId) {
        sendError(response, 422, 'Selecione um template para exportar.');
        return;
      }

      const baseCurriculum = await getCurriculumByIdentifier(auth.db, curriculumId);
      let curriculumPayload = baseCurriculum;
      if (payload.curriculum && typeof payload.curriculum === 'object') {
        const mergedCurriculumPayload = { ...(baseCurriculum || {}), ...payload.curriculum };
        if (baseCurriculum) {
          mergedCurriculumPayload.id = baseCurriculum.id;
          mergedCurriculumPayload.id_controle = baseCurriculum.id_controle;
          mergedCurriculumPayload.idControle = baseCurriculum.idControle;
          mergedCurriculumPayload.mongoId = baseCurriculum.mongoId;
        }
        curriculumPayload = buildCurriculumPayload(mergedCurriculumPayload);
      }

      if (!curriculumPayload) {
        sendError(response, 404, 'Candidato nao encontrado para exportacao.');
        return;
      }

      if (templateId === 'alcateia' || templateId === 'dtt') {
        const generatedContent = await generateCurriculumContent(curriculumPayload);
        const documents = await renderCurriculumDocuments(
          curriculumPayload,
          generatedContent,
          CURRICULUM_TEMPLATE_DIR
        );
        const filenameBase = safeDocxFileName(curriculumPayload.nome || curriculumPayload.id_controle);

        if (templateId === 'dtt') {
          sendBufferDownload(
            response,
            `${filenameBase}-DTT.zip`,
            buildDttZip(filenameBase, documents),
            'application/zip'
          );
          return;
        }

        sendBufferDownload(
          response,
          `${filenameBase}-CV-Alcateia-PT.docx`,
          documents.alcateia,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        );
        return;
      }

      const generated = await generateCurriculumDocx(templateId, curriculumPayload);
      const fileName = generated.filename || `${safeDocxFileName(curriculumPayload.nome)}_${templateId}.docx`;
      await sendDocxFile(response, generated.path, fileName);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/processar-emails') {
      const payload = await readJsonBody(request, 64 * 1024);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        sendError(response, 422, 'Informe os parâmetros da leitura de e-mails.');
        return;
      }
      const standardInbox = !Object.keys(payload).length || payload.mode === 'inbox';
      if (standardInbox && emailProcessingScheduler) {
        const manual = await emailProcessingScheduler.requestManual();
        if (!manual) {
          sendError(response, 503, 'Não foi possível registrar a leitura da caixa de currículos.');
          return;
        }
        sendJson(response, 202, {
          success: true, manual, job_id: manual.id, status: 'processando', running: true,
          message: 'Leitura registrada. Acompanhe o progresso por lote.'
        });
        return;
      }

      if (emailProcessing.running && isTerminalEmailProcessingState()) {
        emailProcessing.running = false;
      }

      if (emailProcessing.running) {
        sendJson(response, 409, {
          success: false,
          message: 'Ja existe um processamento de e-mails em andamento.',
          error: 'Ja existe um processamento de e-mails em andamento.',
          job_id: emailProcessing.jobId,
          status: emailProcessing.status,
          running: true
        });
        return;
      }

      try {
        await fs.access(path.join(LEGACY_PROCESSOR_DIR, 'run_process_emails.py'));
      } catch {
        sendError(response, 500, 'Processador legado de e-mails nao encontrado em legacy_banco_talentos.');
        return;
      }

      const jobId = startLegacyEmailProcessing(standardInbox ? {
        folders: 'inbox',
        maxMessages: Number(process.env.EMAIL_INBOX_MAX_MESSAGES || 5) || 5,
        receivedSince: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      } : payload);
      sendJson(response, 202, {
        success: true,
        message: 'Processamento de e-mails iniciado em background.',
        job_id: jobId,
        status: 'processando',
        running: true
      });
      return;
    }

    if (request.method === 'GET' && pathname === '/api/processamento-inbox-status') {
      const persistent = emailProcessingRuntimeStore ? await emailProcessingRuntimeStore.manualStatus() : null;
      sendJson(response, 200, {
        manual: persistent?.manual || null,
        lastFinishedAt: persistent?.lastFinishedAt || emailProcessing.finishedAt || '',
        running: emailProcessing.running || persistent?.status === 'running',
        startedAt: emailProcessing.startedAt || persistent?.lastStartedAt || ''
      });
      return;
    }

    if (request.method === 'GET' && /^\/api\/processamento-status\/[^/]+$/.test(pathname)) {
      const jobId = pathname.split('/').at(-1);

      if (emailProcessing.jobId !== jobId) {
        const manual = /^[a-f0-9-]{36}$/i.test(jobId)
          ? (await emailProcessingRuntimeStore?.manualStatus())?.manual : null;
        if (manual?.id === jobId) {
          const running = ['queued', 'running', 'waiting'].includes(manual.status);
          sendJson(response, 200, {
            success: true, job_id: jobId, running,
            status: running ? 'processando' : manual.status === 'success' ? 'finalizado' : 'erro',
            started_at: manual.startedAt || manual.requestedAt,
            finished_at: manual.finishedAt || '',
            resultado: { stats: manual.stats, total_candidatos: manual.totalCandidates },
            erro: manual.error || ''
          });
          return;
        }
        sendError(response, 404, 'Processamento nao encontrado.');
        return;
      }

      sendJson(response, 200, {
        success: true,
        job_id: emailProcessing.jobId,
        running: emailProcessing.running,
        status: emailProcessing.status,
        started_at: emailProcessing.startedAt,
        finished_at: emailProcessing.finishedAt,
        resultado: emailProcessing.resultado,
        erro: emailProcessing.erro,
        logs: emailProcessing.logs
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/users') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['users', 'allocateds']);
      const email = String(payload.email ?? '').trim().toLowerCase();
      const user = {
        id: createId('user', payload.name || email),
        name: String(payload.name ?? '').trim(),
        email,
        emailSignature: normalizeEmailSignature(payload.emailSignature || payload.signature || ''),
        role: normalizeUserRole(payload.role || 'Gestão'),
        active: payload.active === undefined ? true : String(payload.active) !== 'false',
        passwordHash: hashPassword('Alcateia123'),
        mustChangePassword: true,
        createdAt: toISODate()
      };

      if (!user.name || !user.email) {
        sendError(response, 422, 'Informe nome e e-mail do usuario.');
        return;
      }
      if (!canUseExternalUserEmail(user.role) && !isAlcateiaSenderEmail(user.email)) {
        sendError(response, 422, `O e-mail do usuario deve ser @${ALCATEIA_EMAIL_DOMAIN} para perfis Admin/Gestao.`);
        return;
      }
      if (db.users.some((item) => item.email.toLowerCase() === user.email)) {
        sendError(response, 409, 'Ja existe um usuario com esse e-mail.');
        return;
      }

      syncConsultantAllocationAccess(db, user);
      db.users.push(user);
      await writeDatabaseCollections(db, ['users']);
      sendJson(response, 201, sanitizeUser(user));
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/users/')) {
      const userId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['users', 'allocateds']);
      const user = db.users.find((item) => item.id === userId);
      const email = String(payload.email ?? '').trim().toLowerCase();

      if (!user) {
        sendError(response, 404, 'Usuario nao encontrado.');
        return;
      }
      if (!String(payload.name ?? '').trim() || !email) {
        sendError(response, 422, 'Informe nome e e-mail do usuario.');
        return;
      }
      const nextRole = normalizeUserRole(payload.role || user.role);
      if (!canUseExternalUserEmail(nextRole) && !isAlcateiaSenderEmail(email)) {
        sendError(response, 422, `O e-mail do usuario deve ser @${ALCATEIA_EMAIL_DOMAIN} para perfis Admin/Gestao.`);
        return;
      }
      if (db.users.some((item) => item.id !== userId && item.email.toLowerCase() === email)) {
        sendError(response, 409, 'Ja existe um usuario com esse e-mail.');
        return;
      }

      user.name = String(payload.name).trim();
      user.email = email;
      user.emailSignature = normalizeEmailSignature(payload.emailSignature || payload.signature || '');
      user.role = nextRole;
      if (payload.active !== undefined) {
        const active = String(payload.active) !== 'false';
        if (user.active !== active) delete user.inactiveByAllocation;
        user.active = active;
      }
      if (!isConsultantUser(user)) delete user.inactiveByAllocation;
      syncConsultantAllocationAccess(db, user);
      if (payload.resetPassword === true) {
        const defaultPassword = String(payload.password || 'Alcateia123');
        if (defaultPassword.length < 6) {
          sendError(response, 422, 'A senha padrao deve ter pelo menos 6 caracteres.');
          return;
        }
        user.passwordHash = hashPassword(defaultPassword);
        user.mustChangePassword = Boolean(payload.mustChangePassword);
        user.passwordChangedAt = toISODate();
        delete user.passwordResetTokenHash;
        delete user.passwordResetExpiresAt;
      }
      user.updatedAt = toISODate();
      await writeDatabaseCollections(db, ['users']);
      sendJson(response, 200, sanitizeUser(user));
      return;
    }

    if (request.method === 'POST' && pathname === '/api/form-definitions') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem criar formulários.')) {
        return;
      }
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['formDefinitions']);
      const definition = normalizeFormDefinitionPayload(payload);

      if (!definition.title) {
        sendError(response, 422, 'Informe o nome do formulário.');
        return;
      }
      if (!definition.fields.length) {
        sendError(response, 422, 'Informe ao menos um campo do formulário.');
        return;
      }

      db.formDefinitions.push(definition);
      await writeDatabaseCollections(db, ['formDefinitions']);
      sendJson(response, 201, definition);
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/form-definitions/')) {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem editar formulários.')) {
        return;
      }
      const definitionId = decodeURIComponent(pathname.split('/').at(-1));
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['formDefinitions']);
      const definition = db.formDefinitions.find((item) => item.id === definitionId);

      if (!definition) {
        sendError(response, 404, 'Formulário não encontrado.');
        return;
      }

      const updated = normalizeFormDefinitionPayload(payload, definition);
      if (!updated.title) {
        sendError(response, 422, 'Informe o nome do formulário.');
        return;
      }
      if (!updated.fields.length) {
        sendError(response, 422, 'Informe ao menos um campo do formulário.');
        return;
      }

      Object.assign(definition, updated);
      await writeDatabaseCollections(db, ['formDefinitions']);
      sendJson(response, 200, definition);
      return;
    }

    if (request.method === 'DELETE' && pathname.startsWith('/api/form-definitions/')) {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem excluir formularios.')) {
        return;
      }
      const definitionId = decodeURIComponent(pathname.split('/').at(-1));
      const db = await readDatabaseCollections(['formDefinitions', 'formRequests', 'formRequestObservations']);
      const definition = db.formDefinitions.find((item) => item.id === definitionId);

      if (!definition) {
        sendError(response, 404, 'Formulario nao encontrado.');
        return;
      }

      const hasRequests = db.formRequests.some((requestItem) => requestItem.formDefinitionId === definitionId);
      if (hasRequests) {
        sendError(response, 409, 'Nao e possivel excluir formulario com requisicoes vinculadas. Inative o formulario para preservar o historico.');
        return;
      }

      await deleteDatabaseDocument('formDefinitions', definitionId);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/form-requests') {
      const payload = await readFormRequestPayload(request);
      const db = await readDatabaseCollections(['formDefinitions', 'formRequests', 'formRequestObservations']);
      const definition = db.formDefinitions.find((item) => item.id === payload.formDefinitionId && item.active !== false);

      if (!definition) {
        sendError(response, 422, 'Selecione um formulário válido.');
        return;
      }

      const requestItem = normalizeFormRequestPayload(payload, definition, auth.user);
      addFormRequestObservation(
        db,
        requestItem,
        auth.user,
        requestItem.history?.[0]?.observation,
        requestItem.history?.[0]?.status || 'Criada'
      );
      const invalidFileField = (definition.fields || []).find((field) => field.type === 'arquivo' && isInvalidFormRequestFileValue(requestItem.values[field.id]));
      if (invalidFileField) {
        sendError(response, 422, `O arquivo do campo ${invalidFileField.label} nao foi enviado corretamente. Recarregue a pagina e anexe novamente.`);
        return;
      }
      const missingField = (definition.fields || []).find((field) => field.required && !requestItem.values[field.id]);
      if (missingField) {
        sendError(response, 422, `Informe o campo obrigatório: ${missingField.label}.`);
        return;
      }

      try {
        const notificationAction = resolveFormRequestNotificationAction(requestItem, definition);
        const notification = await notifyFormRequest(requestItem, definition, notificationAction);
        requestItem.notification = notification;
      } catch (error) {
        requestItem.notification = { sent: false, reason: error.message };
      }

      db.formRequests.push(requestItem);
      await writeDatabaseCollections(db, ['formRequests', 'formRequestObservations']);
      sendJson(response, 201, requestItem);
      return;
    }

    if (request.method === 'PATCH' && /^\/api\/form-requests\/[^/]+\/values$/.test(pathname)) {
      const requestId = decodeURIComponent(pathname.split('/').at(-2));
      const payload = await readFormRequestPayload(request);
      const db = await readDatabaseCollections(['formDefinitions', 'formRequests', 'formRequestObservations']);
      const requestItem = db.formRequests.find((item) => item.id === requestId);
      const definition = db.formDefinitions.find((item) => item.id === requestItem?.formDefinitionId);

      if (!requestItem || !definition) {
        sendError(response, 404, 'Requisicao nao encontrada.');
        return;
      }
      if (normalizeWorkflowAction(requestItem.currentAction) !== 'Ajuste') {
        sendError(response, 409, 'Essa requisicao nao esta pendente de ajuste.');
        return;
      }
      const currentUserEmail = String(auth.user.email || '').toLowerCase();
      const currentApproverEmail = String(requestItem.currentApproverEmail || '').toLowerCase();
      if (!currentApproverEmail || currentApproverEmail !== currentUserEmail) {
        sendError(response, 403, 'Apenas o solicitante pendente de ajuste pode alterar essa requisicao.');
        return;
      }

      const values = {};
      for (const field of definition.fields || []) {
        values[field.id] = normalizeFormRequestFieldValue(field, payload.values?.[field.id]);
        const otherKey = `${field.id}_other`;
        if (payload.values?.[otherKey]) {
          values[otherKey] = repairEncodingArtifacts(payload.values[otherKey]).trim();
        }
      }
      const missingField = (definition.fields || []).find((field) => field.required && !values[field.id]);
      const invalidFileField = (definition.fields || []).find((field) => field.type === 'arquivo' && isInvalidFormRequestFileValue(values[field.id]));
      if (invalidFileField) {
        sendError(response, 422, `O arquivo do campo ${invalidFileField.label} nao foi enviado corretamente. Recarregue a pagina e anexe novamente.`);
        return;
      }
      if (missingField) {
        sendError(response, 422, `Informe o campo obrigatorio: ${missingField.label}.`);
        return;
      }

      requestItem.values = values;
      requestItem.history = Array.isArray(requestItem.history) ? requestItem.history : [];
      requestItem.history.push({
        status: 'Ajuste enviado',
        userId: auth.user.id,
        userName: auth.user.name,
        date: toISODate(),
        observation: repairEncodingArtifacts(payload.observation || '').trim()
      });
      addFormRequestObservation(db, requestItem, auth.user, payload.observation, 'Ajuste enviado');
      assignFormRequestStep(requestItem, definition, Number(requestItem.currentStepIndex || 0) + 1);
      requestItem.updatedAt = toISODate();

      try {
        const notification = await notifyFormRequest(requestItem, definition, 'Ajuste enviado');
        requestItem.notification = notification;
      } catch (error) {
        requestItem.notification = { sent: false, reason: error.message };
      }

      await writeDatabaseCollections(db, ['formRequests', 'formRequestObservations']);
      sendJson(response, 200, requestItem);
      return;
    }

    if (request.method === 'POST' && /^\/api\/form-requests\/[^/]+\/decision$/.test(pathname)) {
      const requestId = decodeURIComponent(pathname.split('/').at(-2));
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['formDefinitions', 'formRequests', 'formRequestObservations']);
      const requestItem = db.formRequests.find((item) => item.id === requestId);
      const definition = db.formDefinitions.find((item) => item.id === requestItem?.formDefinitionId);

      if (!requestItem || !definition) {
        sendError(response, 404, 'Requisição não encontrada.');
        return;
      }
      const requestStatus = String(requestItem.status || '').toLowerCase();
      const isPendingFormRequest = requestStatus.includes('pendente');
      const isProcessingFormRequest = requestStatus === 'em processamento';
      if (!isPendingFormRequest && !isProcessingFormRequest) {
        sendError(response, 409, 'Essa requisição não está pendente de aprovação.');
        return;
      }

      const currentStep = definition.workflowSteps?.[requestItem.currentStepIndex];
      const currentAction = normalizeWorkflowAction(currentStep?.action || requestItem.currentAction);
      const approverEmail = String(resolveWorkflowApproverEmail(currentStep, requestItem) || requestItem.currentApproverEmail || '').toLowerCase();
      const currentUserEmail = String(auth.user.email || '').toLowerCase();
      if (currentAction === 'Ajuste') {
        sendError(response, 409, 'Essa etapa exige ajuste do solicitante pela tela de requisicao.');
        return;
      }
      if (!approverEmail || approverEmail !== currentUserEmail) {
        sendError(response, 403, 'Apenas o aprovador atual da etapa pode decidir essa requisicao.');
        return;
      }

      const decision = String(payload.decision || '').toLowerCase();
      if (!['approve', 'reject', 'process', 'finish'].includes(decision)) {
        sendError(response, 422, 'Informe uma decisão válida.');
        return;
      }

      if (decision === 'approve' && currentAction !== 'Aprovar') {
        sendError(response, 409, 'Essa etapa não está configurada para aprovação.');
        return;
      }
      if (decision === 'process' && currentAction !== 'Processado') {
        sendError(response, 409, 'Essa etapa não está configurada para processar.');
        return;
      }
      if (decision === 'finish' && currentAction !== 'Finalizado') {
        sendError(response, 409, 'Essa etapa não está configurada para finalizar.');
        return;
      }

      if (decision === 'finish' && !isProcessingFormRequest && !isPendingFormRequest) {
        sendError(response, 409, 'Essa requisição não está em processamento.');
        return;
      }
      if (decision !== 'finish' && !isPendingFormRequest && !isProcessingFormRequest) {
        sendError(response, 409, 'Essa requisição não está pendente de aprovação.');
        return;
      }

      const observation = repairEncodingArtifacts(payload.observation || '').trim();
      if (decision === 'reject') {
        requestItem.status = 'Reprovada';
        requestItem.currentApproverEmail = '';
        requestItem.currentStepIndex = -1;
        requestItem.currentAction = '';
        requestItem.currentStepName = '';
        requestItem.currentSlaDays = 0;
        requestItem.currentStepStartedAt = '';
        requestItem.currentDueAt = '';
      } else if (decision === 'finish') {
        finalizeFormRequest(requestItem, auth.user, { observation });
      } else {
        const expectedPaymentDate = String(payload.expectedPaymentDate || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedPaymentDate)) {
          sendError(response, 422, 'Informe a data prevista para pagamento.');
          return;
        }
        requestItem.expectedPaymentDate = expectedPaymentDate;
        if (decision === 'process') {
          requestItem.processedById = auth.user.id;
          requestItem.processedByName = auth.user.name;
          requestItem.processedAt = toISODate();
          requestItem.processingObservation = observation;
        }
        const nextIndex = Number(requestItem.currentStepIndex || 0) + 1;
        assignFormRequestStep(requestItem, definition, nextIndex);
        if (!definition.workflowSteps?.[nextIndex] && decision === 'process') {
          requestItem.status = 'Processado';
        }
      }

      requestItem.history = Array.isArray(requestItem.history) ? requestItem.history : [];
      requestItem.history.push({
        status: decision === 'approve' ? 'Aprovada etapa' : decision === 'process' ? 'Processado' : decision === 'finish' ? 'Finalizado' : 'Reprovada',
        userId: auth.user.id,
        userName: auth.user.name,
        date: toISODate(),
        observation,
        expectedPaymentDate: ['approve', 'process'].includes(decision) ? requestItem.expectedPaymentDate : ''
      });
      addFormRequestObservation(
        db,
        requestItem,
        auth.user,
        observation,
        decision === 'approve' ? 'Aprovada etapa' : decision === 'process' ? 'Processado' : decision === 'finish' ? 'Finalizado' : 'Reprovada'
      );
      requestItem.updatedAt = toISODate();

      try {
        const notification = await notifyFormRequest(
          requestItem,
          definition,
          decision === 'approve' ? 'Aprovação registrada' : decision === 'process' ? 'Requisi\u00e7\u00e3o processada' : decision === 'finish' ? 'Requisi\u00e7\u00e3o finalizada' : 'Requisi\u00e7\u00e3o reprovada'
        );
        requestItem.notification = notification;
      } catch (error) {
        requestItem.notification = { sent: false, reason: error.message };
      }

      await writeDatabaseCollections(db, ['formRequests', 'formRequestObservations']);
      sendJson(response, 200, requestItem);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/clients') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'contactClients']);
      const client = normalizeClient({
        id: createId('client', payload.customerName),
        ...payload,
        createdAt: toISODate()
      });

      if (!client.customerName) {
        sendError(response, 422, 'Informe o nome do cliente.');
        return;
      }
      if (client.usesTimesheet && !['simplified', 'detailed'].includes(String(payload.timesheetMode || '').toLowerCase())) {
        sendError(response, 422, 'Selecione a modalidade Simplificado ou Detalhado para o Timesheet.');
        return;
      }
      if (validateClientManagerContact(response, db, client)) {
        return;
      }

      db.clients.push(client);
      await writeDatabaseCollections(db, ['clients']);
      sendJson(response, 201, client);
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/clients/')) {
      const clientId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'contactClients']);
      const client = db.clients.find((item) => item.id === clientId);

      if (!client) {
        sendError(response, 404, 'Cliente nao encontrado.');
        return;
      }

      const updated = normalizeClient({
        ...client,
        ...payload,
        id: client.id,
        createdAt: client.createdAt,
        updatedAt: toISODate()
      });

      if (!updated.customerName) {
        sendError(response, 422, 'Informe o nome do cliente.');
        return;
      }
      if (updated.usesTimesheet && !['simplified', 'detailed'].includes(String(payload.timesheetMode ?? updated.timesheetMode).toLowerCase())) {
        sendError(response, 422, 'Selecione a modalidade Simplificado ou Detalhado para o Timesheet.');
        return;
      }
      if (validateClientManagerContact(response, db, updated)) {
        return;
      }

      Object.assign(client, updated);
      await writeDatabaseCollections(db, ['clients']);
      sendJson(response, 200, client);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/contact-clients') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'contactClients']);
      const contact = normalizeContactClient({
        id: createId('contact_client', payload.name || payload.email),
        ...payload,
        createdAt: toISODate()
      });

      if (!contact.clientId || !db.clients.some((client) => client.id === contact.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido para o contato.');
        return;
      }
      if (!contact.name) {
        sendError(response, 422, 'Informe o nome do contato.');
        return;
      }
      if (validateContactParent(response, db, contact)) {
        return;
      }

      db.contactClients.push(contact);
      await writeDatabaseDocument('contactClients', contact);
      sendJson(response, 201, contact);
      return;
    }

    if (request.method === 'PATCH' && /^\/api\/contact-clients\/[^/]+$/.test(pathname)) {
      const contactId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'contactClients']);
      const contact = db.contactClients.find((item) => item.id === contactId);

      if (!contact) {
        sendError(response, 404, 'Contato de cliente nao encontrado.');
        return;
      }

      const updated = normalizeContactClient({
        ...contact,
        ...payload,
        id: contact.id,
        createdAt: contact.createdAt,
        updatedAt: toISODate()
      });

      if (!updated.clientId || !db.clients.some((client) => client.id === updated.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido para o contato.');
        return;
      }
      if (!updated.name) {
        sendError(response, 422, 'Informe o nome do contato.');
        return;
      }
      if (validateContactParent(response, db, updated)) {
        return;
      }

      Object.assign(contact, updated);
      await writeDatabaseDocument('contactClients', contact);
      sendJson(response, 200, contact);
      return;
    }

    if (request.method === 'DELETE' && /^\/api\/contact-clients\/[^/]+$/.test(pathname)) {
      const contactId = pathname.split('/').at(-1);
      const db = await readDatabaseCollections(['clients', 'contactClients']);
      const initialLength = db.contactClients.length;
      db.contactClients = db.contactClients.filter((contact) => contact.id !== contactId);

      if (db.contactClients.length === initialLength) {
        sendError(response, 404, 'Contato de cliente nao encontrado.');
        return;
      }

      db.clients.forEach((client) => {
        if (client.managerContactId === contactId) {
          client.managerContactId = '';
          client.updatedAt = toISODate();
        }
      });
      db.contactClients.forEach((contact) => {
        if (contact.parentContactId === contactId) {
          contact.parentContactId = '';
          contact.updatedAt = toISODate();
        }
      });

      await writeDatabaseCollections(db, ['clients', 'contactClients']);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === 'POST' && isBusinessCalendarCollectionPath(pathname)) {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode manter o calendario de feriados.')) return;
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'businessCalendar']);
      const entry = normalizeBusinessCalendarEntry({
        id: createId('business_calendar', `${payload.date || payload.data}-${payload.clientId || payload.clienteId || 'todos'}-${payload.reason || payload.motivo}`),
        ...payload,
        createdAt: toISODate()
      });

      if (validateBusinessCalendarEntry(response, entry, db)) return;

      db.businessCalendar.push(entry);
      await writeDatabaseCollections(db, ['businessCalendar']);
      sendJson(response, 201, entry);
      return;
    }

    if (request.method === 'PATCH' && businessCalendarItemIdFromPath(pathname)) {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode manter o calendario de feriados.')) return;
      const entryId = businessCalendarItemIdFromPath(pathname);
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'businessCalendar']);
      const existing = db.businessCalendar.find((entry) => entry.id === entryId);

      if (!existing) {
        sendError(response, 404, 'Registro de calendario nao encontrado.');
        return;
      }

      const entry = normalizeBusinessCalendarEntry({
        ...existing,
        ...payload,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: toISODate()
      });

      if (validateBusinessCalendarEntry(response, entry, db)) return;

      Object.assign(existing, entry);
      await writeDatabaseCollections(db, ['businessCalendar']);
      sendJson(response, 200, existing);
      return;
    }

    if (request.method === 'DELETE' && businessCalendarItemIdFromPath(pathname)) {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode manter o calendario de feriados.')) return;
      const entryId = businessCalendarItemIdFromPath(pathname);
      const db = await readDatabaseCollections(['businessCalendar']);
      const initialLength = db.businessCalendar.length;
      db.businessCalendar = db.businessCalendar.filter((entry) => entry.id !== entryId);

      if (db.businessCalendar.length === initialLength) {
        sendError(response, 404, 'Registro de calendario nao encontrado.');
        return;
      }

      await writeDatabaseCollections(db, ['businessCalendar']);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/opportunities/dtt-reconciliation/preview') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem conciliar oportunidades DTT.')) return;
      const fileNameHeader = String(request.headers['x-file-name'] || 'conciliação-dtt.xlsx');
      let fileName = fileNameHeader;
      try { fileName = decodeURIComponent(fileNameHeader); } catch {}
      if (!/\.xlsx$/i.test(fileName)) {
        sendError(response, 422, 'Envie uma planilha no formato XLSX.');
        return;
      }
      const fileBuffer = await readRequestBodyBuffer(request);
      if (!fileBuffer.length) {
        sendError(response, 422, 'Selecione a planilha DTT para conciliação.');
        return;
      }
      if (fileBuffer.length > 15 * 1024 * 1024) {
        sendError(response, 413, 'A planilha excede o limite de 15 MB.');
        return;
      }
      const db = await readDatabase();
      const rows = reconcileDttSpreadsheet({
        buffer: fileBuffer,
        opportunities: db.opportunities,
        clients: db.clients,
        candidates: db.candidates,
        selectedCandidates: db.selectedCandidates
      });
      const createdAt = Date.now();
      for (const [id, existing] of dttReconciliationBatches) {
        if (createdAt - existing.createdAt > 30 * 60 * 1000) dttReconciliationBatches.delete(id);
      }
      const batchId = randomBytes(18).toString('hex');
      const batch = {
        id: batchId,
        userId: String(auth.user.id || auth.user.email || ''),
        fileName,
        fileHash: createHash('sha256').update(fileBuffer).digest('hex'),
        createdAt,
        rows
      };
      dttReconciliationBatches.set(batchId, batch);
      sendJson(response, 200, {
        batchId,
        fileName,
        fileHash: batch.fileHash,
        summary: reconciliationSummary(rows),
        rows
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/opportunities/dtt-reconciliation/apply') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem aplicar a conciliação DTT.')) return;
      const payload = await readJsonBody(request);
      const batch = dttReconciliationBatches.get(String(payload.batchId || ''));
      const currentUserId = String(auth.user.id || auth.user.email || '');
      if (!batch || batch.userId !== currentUserId || Date.now() - batch.createdAt > 30 * 60 * 1000) {
        sendError(response, 409, 'A prévia da conciliação expirou. Anexe a planilha novamente.');
        return;
      }
      const db = await readDatabase();
      const persistedCollections = [
        'opportunities',
        'candidates',
        'selectedCandidates',
        'candidateMovements',
        'curriculumObservations',
        'recordObservations'
      ];
      const result = await applyDttReconciliationSelection({
        db,
        batch,
        selectedKeys: payload.selectedKeys,
        user: auth.user,
        persist: () => writeDatabaseCollections(db, persistedCollections)
      });
      sendJson(response, 200, result);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/opportunities') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const openingDate = String(payload.openingDate ?? new Date().toISOString().slice(0, 10));
      const opportunity = {
        id: createId('opp', payload.opportunity),
        clientId: String(payload.clientId ?? ''),
        contactClientId: String(payload.contactClientId ?? '').trim(),
        opportunity: String(payload.opportunity ?? '').trim(),
        opportunityCode: String(payload.opportunityCode ?? '').trim(),
        clientOpportunityCode: String(payload.clientOpportunityCode ?? '').trim(),
        status: normalizeOpportunityStatus(payload.status || 'Open'),
        openingDate,
        closingDate: String(payload.closingDate ?? '').trim(),
        monthYear: String(payload.monthYear ?? monthYearFromDate(openingDate)).trim(),
        model: normalizeOpportunityModel(payload.model || OPPORTUNITY_MODELS[0]),
        contractType: normalizeOptionalListValue(payload.contractType, OPPORTUNITY_CONTRACT_TYPES, 'Tipo de Contratacao'),
        workModel: normalizeOptionalListValue(payload.workModel, OPPORTUNITY_WORK_MODELS, 'Modelo de Trabalho'),
        owner: String(payload.owner ?? '').trim(),
        quantity: Number(payload.quantity ?? 1),
        closedQuantity: Number(payload.closedQuantity ?? 0),
        contractValue: Number(payload.contractValue ?? 0),
        jobDescription: String(payload.jobDescription ?? '').trim(),
        observation: String(payload.observation ?? '').trim(),
        createdAt: toISODate()
      };

      if (validateOpportunityBusinessRules(response, opportunity, db, opportunity.id)) return;

      db.opportunities.push(opportunity);
      syncCandidatesWithOpportunityClosures(db);
      await writeDatabaseCollections(db, ['opportunities', 'candidates']);
      sendJson(response, 201, opportunity);
      return;
    }

    if (request.method === 'POST' && /^\/api\/opportunities\/[^/]+\/candidates\/[^/]+\/outreach$/.test(pathname)) {
      const parts = pathname.split('/');
      const opportunityId = decodeURIComponent(parts[3] || '');
      const candidateId = decodeURIComponent(parts[5] || '');
      const payload = await readJsonBody(request);
      const channel = String(payload.channel || '').trim().toLowerCase();
      const requestedCollection = String(payload.collection || '').trim();
      const db = await readDatabase();
      const opportunity = db.opportunities.find((item) => item.id === opportunityId);

      if (!opportunity) {
        sendError(response, 404, 'Oportunidade não encontrada.');
        return;
      }
      if (!['email', 'whatsapp'].includes(channel)) {
        sendError(response, 422, 'Informe se a abordagem será por e-mail ou WhatsApp.');
        return;
      }

      const allowedCollections = requestedCollection === 'selectedCandidates'
        ? ['selectedCandidates']
        : requestedCollection === 'candidates'
          ? ['candidates']
          : ['candidates', 'selectedCandidates'];
      let candidate = null;
      let collection = '';
      for (const collectionName of allowedCollections) {
        candidate = (db[collectionName] || []).find((item) => item.id === candidateId && item.opportunityId === opportunityId) || null;
        if (candidate) {
          collection = collectionName;
          break;
        }
      }

      if (!candidate) {
        sendError(response, 404, 'Candidato vinculado à oportunidade não encontrado.');
        return;
      }
      if (normalizeLookupText(candidate.stage || candidate.status) === 'reprovado') {
        sendError(response, 409, 'O candidato está reprovado nesta oportunidade.');
        return;
      }

      const dbWithCurriculums = await databaseWithSelectedCandidateCurriculums(db, [candidate]);
      const contacts = registeredCandidateContacts(candidate, dbWithCurriculums);
      const client = db.clients.find((item) => item.id === opportunity.clientId) || {};
      const message = buildOpportunityCandidateOutreach({ candidate, opportunity, client, user: auth.user });
      let address = '';
      let url = '';
      let mailto = '';

      if (channel === 'email') {
        address = contacts.emails[0] || '';
        if (!address) {
          sendError(response, 422, 'Candidato sem e-mail particular cadastrado.');
          return;
        }
        mailto = buildCandidateMailto(address, message.subject, message.body);
        url = buildOutlookComposeLink(address, message.subject, message.body);
      } else {
        address = contacts.phones[0] || '';
        if (!address) {
          sendError(response, 422, 'Candidato sem WhatsApp particular cadastrado.');
          return;
        }
        url = buildWhatsappLink(address, message.body);
      }

      const channelLabel = channel === 'email' ? 'e-mail' : 'WhatsApp';
      const observation = appendRecordObservation(
        db,
        'candidate',
        candidate.id,
        `Abordagem por ${channelLabel} preparada para a oportunidade ${opportunity.opportunity || opportunity.opportunityCode || opportunity.id}. Nenhum envio automático foi realizado.`,
        auth.user
      );
      await writeDatabaseCollections(db, ['recordObservations']);

      sendJson(response, 200, {
        channel,
        collection,
        candidateId: candidate.id,
        candidateName: candidate.name,
        opportunityId: opportunity.id,
        address,
        subject: message.subject,
        body: message.body,
        url,
        mailto,
        observation,
        sent: false
      });
      return;
    }

    if (request.method === 'POST' && /^\/api\/opportunities\/[^/]+\/claim$/.test(pathname)) {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem assumir uma oportunidade.')) return;
      const opportunityId = decodeURIComponent(pathname.split('/').at(-2));
      const db = await readDatabase();
      const opportunity = db.opportunities.find((item) => item.id === opportunityId);
      if (!opportunity) {
        sendError(response, 404, 'Oportunidade não encontrada.');
        return;
      }

      const currentOwner = String(auth.user.name || '').trim();
      const previousOwner = String(opportunity.owner || '').trim();
      if (!currentOwner) {
        sendError(response, 422, 'Usuário logado sem nome cadastrado para assumir a oportunidade.');
        return;
      }
      if (normalizeOpportunityOwner(previousOwner) === normalizeOpportunityOwner(currentOwner)) {
        sendError(response, 409, 'Esta oportunidade já está sob sua responsabilidade.');
        return;
      }

      const transferredAt = toISODate();
      const previousUser = opportunityOwnerUser(db, previousOwner);
      const client = db.clients.find((item) => item.id === opportunity.clientId) || null;
      opportunity.owner = currentOwner;
      opportunity.updatedAt = transferredAt;
      const observation = appendRecordObservation(
        db,
        'opportunity',
        opportunity.id,
        `Responsabilidade transferida de ${previousOwner || 'Não informado'} para ${currentOwner}.`,
        auth.user
      );
      await writeDatabaseCollections(db, ['opportunities', 'recordObservations']);

      const notifications = await notifyOpportunityResponsibilityTransfer({
        opportunity,
        client,
        previousOwnerName: previousOwner,
        previousUser,
        currentUser: auth.user,
        transferredAt
      });
      sendJson(response, 200, { opportunity, observation, notifications });
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/opportunities/')) {
      const opportunityId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const opportunity = db.opportunities.find((item) => item.id === opportunityId);
      const openingDate = String(payload.openingDate ?? new Date().toISOString().slice(0, 10));

      if (!opportunity) {
        sendError(response, 404, 'Oportunidade nao encontrada.');
        return;
      }
      const nextStatus = normalizeOpportunityStatus(payload.status || 'Open');
      const payloadOpportunityCode = String(payload.opportunityCode ?? '').trim();
      if (payloadOpportunityCode && payloadOpportunityCode !== opportunity.opportunityCode) {
        sendError(response, 409, 'Id_Oportunidade nao pode ser alterado depois da criacao.');
        return;
      }

      const nextOpportunity = {
        ...opportunity,
        clientId: String(payload.clientId ?? ''),
        contactClientId: String(payload.contactClientId ?? '').trim(),
        opportunity: String(payload.opportunity ?? '').trim(),
        opportunityCode: String(opportunity.opportunityCode ?? '').trim(),
        clientOpportunityCode: String(payload.clientOpportunityCode ?? '').trim(),
        status: nextStatus,
        openingDate,
        closingDate: String(payload.closingDate ?? '').trim(),
        monthYear: String(payload.monthYear ?? monthYearFromDate(openingDate)).trim(),
        model: normalizeOpportunityModel(payload.model || OPPORTUNITY_MODELS[0]),
        contractType: normalizeOptionalListValue(payload.contractType, OPPORTUNITY_CONTRACT_TYPES, 'Tipo de Contratacao'),
        workModel: normalizeOptionalListValue(payload.workModel, OPPORTUNITY_WORK_MODELS, 'Modelo de Trabalho'),
        owner: String(payload.owner ?? '').trim(),
        quantity: Number(payload.quantity ?? 1),
        closedQuantity: Number(payload.closedQuantity ?? 0),
        contractValue: Number(payload.contractValue ?? 0),
        jobDescription: String(payload.jobDescription ?? '').trim(),
        observation: String(payload.observation ?? '').trim(),
        updatedAt: toISODate()
      };
      if (validateOpportunityBusinessRules(response, nextOpportunity, db, opportunity.id)) return;

      opportunity.clientId = String(payload.clientId ?? '');
      opportunity.contactClientId = String(payload.contactClientId ?? '').trim();
      opportunity.opportunity = String(payload.opportunity ?? '').trim();
      opportunity.opportunityCode = nextOpportunity.opportunityCode;
      opportunity.clientOpportunityCode = nextOpportunity.clientOpportunityCode;
      opportunity.status = nextStatus;
      opportunity.openingDate = openingDate;
      opportunity.closingDate = String(payload.closingDate ?? '').trim();
      opportunity.monthYear = String(payload.monthYear ?? monthYearFromDate(openingDate)).trim();
      opportunity.model = nextOpportunity.model;
      opportunity.contractType = nextOpportunity.contractType;
      opportunity.workModel = nextOpportunity.workModel;
      opportunity.owner = String(payload.owner ?? '').trim();
      opportunity.quantity = Number(payload.quantity ?? 1);
      opportunity.closedQuantity = Number(payload.closedQuantity ?? 0);
      opportunity.contractValue = Number(payload.contractValue ?? 0);
      opportunity.jobDescription = nextOpportunity.jobDescription;
      opportunity.observation = String(payload.observation ?? '').trim();
      opportunity.updatedAt = toISODate();

      syncCandidatesWithOpportunityClosures(db);
      const placements = opportunity.status === 'WON'
        ? syncApprovedCandidatePlacementsForOpportunity(db, opportunity.id)
        : [];
      await writeDatabaseCollections(db, ['opportunities', 'candidates', 'allocateds']);
      sendJson(response, 200, {
        ...opportunity,
        placements
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/faturamento') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem cadastrar faturamento.')) {
        return;
      }
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['faturamento']);
      const faturamento = normalizeFaturamento({
        id: createId('faturamento', payload.monthYear),
        ...payload,
        createdAt: toISODate()
      });

      if (!faturamento.monthYear) {
        sendError(response, 422, 'Informe o mes/ano.');
        return;
      }

      if (db.faturamento.some((item) => item.monthYear === faturamento.monthYear)) {
        sendError(response, 409, 'Ja existe faturamento cadastrado para esse mes/ano.');
        return;
      }

      db.faturamento.push(faturamento);
      recalculateFaturamentoAccumulatedRealized(db.faturamento, faturamento.monthYear.slice(0, 4));
      await writeDatabaseCollections(db, ['faturamento']);
      sendJson(response, 201, faturamento);
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/faturamento/')) {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem atualizar faturamento.')) {
        return;
      }
      const faturamentoId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['faturamento']);
      const faturamento = db.faturamento.find((item) => item.id === faturamentoId);

      if (!faturamento) {
        sendError(response, 404, 'Faturamento nao encontrado.');
        return;
      }

      const updated = normalizeFaturamento({
        ...faturamento,
        ...payload,
        id: faturamento.id,
        createdAt: faturamento.createdAt,
        updatedAt: toISODate()
      });

      if (!updated.monthYear) {
        sendError(response, 422, 'Informe o mes/ano.');
        return;
      }

      if (db.faturamento.some((item) => item.id !== faturamentoId && item.monthYear === updated.monthYear)) {
        sendError(response, 409, 'Ja existe faturamento cadastrado para esse mes/ano.');
        return;
      }

      Object.assign(faturamento, updated);
      recalculateFaturamentoAccumulatedRealized(db.faturamento, updated.monthYear.slice(0, 4));
      await writeDatabaseCollections(db, ['faturamento']);
      sendJson(response, 200, faturamento);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/huntings') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const opportunity = buildHuntingOpportunity(payload, db);
      const candidate = buildHuntingCandidate(payload, opportunity.id);

      if (!candidate.name) {
        sendError(response, 422, 'Informe o candidato.');
        return;
      }
      if (!opportunity.opportunity) {
        sendError(response, 422, 'Informe o perfil.');
        return;
      }
      if (!opportunity.clientId || !db.clients.some((client) => client.id === opportunity.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }

      db.opportunities.push(opportunity);
      db.candidates.push(candidate);
      appendCandidateMovement(db, candidate, 'Cadastrado em Hunting', auth.user);
      await writeDatabaseCollections(db, ['opportunities', 'candidates', 'candidateMovements']);
      sendJson(response, 201, { opportunity, candidate: enrichCandidate(candidate, db) });
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/huntings/')) {
      const opportunityId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const opportunity = db.opportunities.find((item) => item.id === opportunityId && item.model === 'Hunting');

      if (!opportunity) {
        sendError(response, 404, 'Hunting nao encontrado.');
        return;
      }

      const updatedOpportunity = buildHuntingOpportunity(payload, db, opportunity);
      const candidate = findHuntingCandidate(db, opportunity.id, String(payload.candidateId ?? ''));
      const updatedCandidate = buildHuntingCandidate(payload, opportunity.id, candidate);

      if (!updatedCandidate.name) {
        sendError(response, 422, 'Informe o candidato.');
        return;
      }
      if (!updatedOpportunity.opportunity) {
        sendError(response, 422, 'Informe o perfil.');
        return;
      }
      if (!updatedOpportunity.clientId || !db.clients.some((client) => client.id === updatedOpportunity.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }

      Object.assign(opportunity, updatedOpportunity);
      if (candidate) Object.assign(candidate, updatedCandidate);
      else db.candidates.push(updatedCandidate);
      appendCandidateMovement(db, candidate ?? updatedCandidate, 'Atualizado em Hunting', auth.user);

      await writeDatabaseCollections(db, ['opportunities', 'candidates', 'candidateMovements']);
      sendJson(response, 200, {
        opportunity,
        candidate: enrichCandidate(candidate ?? updatedCandidate, db)
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/cv-filters') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const opportunity = db.opportunities.find((item) => item.id === String(payload.opportunityId || '').trim());
      const filter = normalizeCvFilter({
        id: createId('cvf', payload.jobDescription || payload.opportunityId),
        ...payload,
        jobDescription: opportunity?.jobDescription || '',
        mandatorySkills: String(payload.coreSkill || '').trim(),
        locations: '',
        createdAt: toISODate()
      });

      requireOpenCandidateOpportunity(db, filter.opportunityId);
      if (!filter.coreSkill) {
        sendError(response, 422, 'Informe a competencia principal.');
        return;
      }

      db.cvFilters.push(filter);
      await writeDatabaseCollections(db, ['cvFilters']);
      sendJson(response, 201, enrichCvFilter(filter, db));
      return;
    }

    if (request.method === 'POST' && /^\/api\/opportunities\/[^/]+\/candidate-search$/.test(pathname)) {
      const opportunityId = pathname.split('/').at(-2);
      const payload = await readJsonBody(request).catch(() => ({}));
      const db = await readDatabaseCollections(['opportunities', 'candidates', 'selectedCandidates']);
      const opportunity = db.opportunities.find((item) => item.id === opportunityId);
      if (!opportunity) { sendError(response, 404, 'Oportunidade nao encontrada.'); return; }
      requireOpenCandidateOpportunity(db, opportunity.id);

      const baseFilter = opportunityFitFilter(opportunity);
      const query = String(payload.query || '').trim();
      if (!query) { sendError(response, 422, 'Informe o nome ou a skill para pesquisar.'); return; }
      const coreSkill = String(baseFilter.coreSkill || '').trim();
      if (!coreSkill) { sendError(response, 422, 'A oportunidade precisa de uma competencia principal para pesquisar candidatos.'); return; }
      const filter = {
        ...baseFilter,
        coreSkill,
        mandatorySkills: String(baseFilter.mandatorySkills || coreSkill).trim(),
        searchAlcateia: true,
        searchApinfo: false,
        searchLinkedin: false,
        resultLimit: 500
      };
      const search = await searchAlcateiaCandidatesByQuery(query, filter, 500);
      const linkedIds = new Set([...(db.candidates || []), ...(db.selectedCandidates || [])]
        .filter((candidate) => candidate.opportunityId === opportunity.id && candidate.stage !== 'Reprovado')
        .map((candidate) => String(candidate.curriculumId || '').trim())
        .filter(Boolean));
      const results = [...(search.results || [])]
        .filter((candidate) => candidate.curriculumId && !linkedIds.has(String(candidate.curriculumId)))
        .sort((first, second) => Number(second.score || 0) - Number(first.score || 0));
      sendJson(response, 200, {
        opportunityId: opportunity.id,
        query,
        coreSkill,
        source: 'ALCATEIA',
        externalSourcesUsed: false,
        totalEvaluated: Number(search.totalEvaluated || 0),
        totalFound: results.length,
        results
      });
      return;
    }

    if (request.method === 'GET' && /^\/api\/cv-search-jobs\/[^/]+$/.test(pathname)) {
      const searchJobId = pathname.split('/').at(-1);
      const job = cvSearchJobs.get(searchJobId, auth.user.id);
      if (!job) {
        const db = await readDatabase();
        const recovered = db.cvFilters.find((item) => item.searchJobId === searchJobId && item.searchOwnerId === auth.user.id);
        if (!recovered) { sendError(response, 404, 'Busca não encontrada ou interrompida por reinício do servidor. Execute novamente.'); return; }
        recovered.searchStatus = 'partial';
        recovered.searchStopReason = 'server_restarted';
        recovered.searchMessage = `Busca interrompida por reinício do servidor. ${recovered.searchResults?.length || 0} resultado(s) recuperado(s); execute novamente para completar a cobertura.`;
        await writeDatabaseCollections(db, ['cvFilters']);
        sendJson(response, 200, recovered);
        return;
      }
      sendJson(response, 200, job.response);
      return;
    }

    if (request.method === 'POST' && pathname.startsWith('/api/cv-filters/') && pathname.endsWith('/search')) {
      const filterId = pathname.split('/').at(-2);
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const filter = db.cvFilters.find((item) => item.id === filterId);

      if (!filter) {
        sendError(response, 404, 'Filtro de CV nao encontrado.');
        return;
      }
      requireOpenCandidateOpportunity(db, filter.opportunityId);
      const activeJob = cvSearchJobs.find(auth.user.id, filterId);
      if (activeJob) { sendJson(response, 202, activeJob.response); return; }
      const runtimeFilter = normalizeCvFilter({
        ...filter,
        ...payload,
        searchApinfo: false,
        searchLinkedin: false,
        searchAlcateia: true,
        jobDescription: db.opportunities.find((item) => item.id === filter.opportunityId)?.jobDescription || '',
        mandatorySkills: String(payload.coreSkill ?? filter.coreSkill ?? '').trim(),
        locations: '',
        id: filter.id,
        createdAt: filter.createdAt
      });
      const expandedRuntimeFilter = expandCityRadiusFilter(runtimeFilter);
      expandedRuntimeFilter.vacancyAnalysis = interpretVacancy(expandedRuntimeFilter);
      if (!coreKeyword(expandedRuntimeFilter) && (expandedRuntimeFilter.searchApinfo || expandedRuntimeFilter.searchLinkedin)) {
        sendError(response, 422, 'Informe a competência principal ou a primeira habilidade obrigatória para orientar a busca externa.');
        return;
      }

      const credentials = getApinfoCredentials();
      const ruleSummary = [
        `competência principal da busca: ${coreKeyword(expandedRuntimeFilter) || 'não informada'}`,
        `localidades alternativas: ${expandedRuntimeFilter.locations || 'não informadas'}`,
        `estado: ${expandedRuntimeFilter.state || 'nao informado'}`,
        `cidade: ${expandedRuntimeFilter.city || 'nao informada'}`,
        expandedRuntimeFilter.cityRadiusCities?.length ? `cidades no raio: ${expandedRuntimeFilter.cityRadiusCities.join(', ')}` : '',
        `nivel de ingles: ${expandedRuntimeFilter.englishLevel || 'nao informado'}`,
        'aprovação técnica pelo skill obrigatório; descrição ordena por aderência; condições operacionais são avaliadas separadamente',
        `habilidades obrigatórias interpretadas: ${expandedRuntimeFilter.vacancyAnalysis.mandatory.join(', ') || 'não informadas'}`,
        `fontes: ${enabledSearchSources(expandedRuntimeFilter).join(', ') || 'nenhuma'}`
      ].filter(Boolean).join('; ');
      const initialSearchResponse = {
        ...enrichCvFilter(expandedRuntimeFilter, db),
        vacancyAnalysis: expandedRuntimeFilter.vacancyAnalysis,
        searchSource: 'APINFO',
        searchExecutedAt: toISODate(),
        searchStatus: 'running',
        searchMessage: `Busca em andamento. Regra: ${ruleSummary}.`,
        searchReviewResults: [],
        searchResults: [],
        searchRejectedResults: []
      };

      let persistSearchPromise = Promise.resolve();
      const persistSearchSnapshot = (searchResponse) => {
        Object.assign(filter, {
          ...searchResponse,
          updatedAt: toISODate(),
          searchResults: (searchResponse.searchResults || []).slice(0, APPROVED_TARGET),
          searchReviewResults: (searchResponse.searchReviewResults || []).slice(0, APPROVED_TARGET),
          searchRejectedResults: (searchResponse.searchRejectedResults || []).slice(0, 100)
        });
        persistSearchPromise = persistSearchPromise
          .catch(() => undefined)
          .then(() => writeDatabaseCollections(db, ['cvFilters']));
        return persistSearchPromise;
      };

      const job = cvSearchJobs.start(auth.user.id, filterId, initialSearchResponse, async searchResponse => {
      if (!enabledSearchSources(expandedRuntimeFilter).length) {
        searchResponse.searchStatus = 'no_sources';
        searchResponse.searchMessage = `Nenhuma fonte de busca selecionada. Regra: ${ruleSummary}.`;
      } else {
        const requestedLimit = 1000;

        const shouldSearchApinfo = expandedRuntimeFilter.searchApinfo && credentials.configured;
        const apinfoBlocked = expandedRuntimeFilter.searchApinfo && !credentials.configured;

        const shouldSearchApinfoLinkedin = shouldSearchApinfo || expandedRuntimeFilter.searchLinkedin;

        const alcateiaSearch = expandedRuntimeFilter.searchAlcateia
          ? await searchAlcateiaCandidates(expandedRuntimeFilter, requestedLimit).catch(error => ({ totalFound: 0, results: [], rejectedResults: [], error: error.message, message: `ALCATEIA: falha na consulta (${error.message}).` }))
          : { totalFound: 0, results: [], rejectedResults: [], message: 'ALCATEIA desmarcado.' };
        const currentApproved = rows => uniqueApproved([...alcateiaSearch.results, ...rows].map(row => enrichCvSearchResultWithCurriculum(row, db)));
        searchResponse.searchResults = currentApproved([]).slice(0, APPROVED_TARGET);
        searchResponse.searchApprovedCount = searchResponse.searchResults.length;
        let apinfoProgress = [];
        const progress = batch => {
          apinfoProgress = batch.results;
          searchResponse.searchResults = currentApproved(apinfoProgress).slice(0, APPROVED_TARGET);
          searchResponse.searchApprovedCount = searchResponse.searchResults.length;
          searchResponse.searchMessage = `Buscando até ${APPROVED_TARGET} recomendados, priorizando evidências técnicas. APINFO: ${batch.stats.evaluated} currículos avaliados, ${batch.pagesRead} páginas. LinkedIn é consolidado ao final.`;
          persistSearchSnapshot(searchResponse);
        };

        let search = {
          keyword: expandedRuntimeFilter.mandatorySkills || '',
          totalFound: 0,
          inspected: [],
          linkedinQuery: '',
          linkedinFound: 0,
          linkedinProvider: '',
          linkedinError: '',
          results: [],
          rejectedResults: []
        };

        if (shouldSearchApinfoLinkedin && currentApproved([]).length < APPROVED_TARGET) {
          search = await searchApinfoAndLinkedinCandidates(
            {
              ...expandedRuntimeFilter,
              searchApinfo: shouldSearchApinfo
            },
            credentials,
            requestedLimit,
            { continueToTarget: true, shouldStop: () => currentApproved(apinfoProgress).length >= APPROVED_TARGET, onProgress: progress }
          );
        }

        const mergedResults = [
          ...search.results,
          ...alcateiaSearch.results
        ].map((result) => enrichCvSearchResultWithCurriculum(result, db));

        const mergedRejectedResults = [
          ...search.rejectedResults,
          ...alcateiaSearch.rejectedResults
        ].map((result) => enrichCvSearchResultWithCurriculum(result, db));

        searchResponse.searchStatus = 'completed';
        const linkedinReviewCount = mergedResults.filter((result) => result.classification === 'review').length;
        const approvedResultCount = Math.max(0, mergedResults.length - linkedinReviewCount);

        const apinfoSummary = expandedRuntimeFilter.searchApinfo
          ? (
              apinfoBlocked
                ? 'APINFO marcado, mas credenciais não configuradas.'
                : search.apinfoError ? `APINFO: falha na consulta (${search.apinfoError}).` : `APINFO chave "${search.keyword}", encontrados: ${search.totalFound}.`
            )
          : 'APINFO desmarcado.';

        const linkedinSummary = expandedRuntimeFilter.searchLinkedin
          ? (
              search.linkedinError
                ? ` Google/LinkedIn: ${search.linkedinError}`
                : ` LinkedIn v2 via ${search.linkedinProvider}: ${search.linkedinStrategies?.length || 1} estrategia(s), ${search.linkedinFound} perfil(is) publico(s) para analise.`
            )
          : ' Google/LinkedIn desmarcado.';

        const alcateiaSummary = expandedRuntimeFilter.searchAlcateia
          ? ` ${alcateiaSearch.message}`
          : ' ALCATEIA desmarcado.';

        searchResponse.searchMessage = [
          'Busca concluída.',
          apinfoSummary,
          `Compatíveis exibidos: ${approvedResultCount}.`,
          linkedinReviewCount ? `A confirmar exibidos: ${linkedinReviewCount}.` : '',
          `Não compatíveis exibidos: ${mergedRejectedResults.length}.`,
          linkedinSummary,
          alcateiaSummary,
          expandedRuntimeFilter.locations ? `Localidades alternativas consideradas: ${expandedRuntimeFilter.locations}.` : expandedRuntimeFilter.cityRadiusMessage,
          ...(search.sourceStats?.APINFO?.warnings || []),
          `Regra: ${ruleSummary}.`
        ].join(' ');

        searchResponse.searchResults = sortCandidateRowsByFreshnessAndScore(mergedResults)
          .sort((first, second) => Number(second.score ?? 0) - Number(first.score ?? 0))
          .slice(0, requestedLimit);
        searchResponse.searchRejectedResults = mergedRejectedResults.slice(0, requestedLimit);
        searchResponse.searchSourceStats = {
          ...(search.sourceStats || {}),
          ...(apinfoBlocked ? { APINFO: { status: 'error', error: 'Credenciais não configuradas', ...screeningStats([]) } } : {}),
          ALCATEIA: { ...(alcateiaSearch.stats || screeningStats([])), status: expandedRuntimeFilter.searchAlcateia ? (alcateiaSearch.error ? 'error' : 'completed') : 'disabled', error: alcateiaSearch.error || '' }
        };
        searchResponse.searchStats = Object.values(searchResponse.searchSourceStats).reduce((total, item) => {
          for (const key of ['found', 'evaluated', 'compatible', 'pending', 'rejected']) total[key] += Number(item[key] || 0);
          return total;
        }, { found: 0, evaluated: 0, compatible: 0, pending: 0, rejected: 0 });
        if (Object.values(searchResponse.searchSourceStats).some(item => item.status === 'error' || item.warnings?.length)) searchResponse.searchStatus = 'partial';
        const approved = uniqueApproved(mergedResults).slice(0, APPROVED_TARGET);
        searchResponse.searchApprovedCount = approved.length;
        searchResponse.searchResults = recommendedCandidates(mergedResults);
        searchResponse.searchRecommendedCount = searchResponse.searchResults.length;
        searchResponse.searchSelectionVersion = 'recommendations-v1';
        searchResponse.searchReviewResults = mergedResults.filter(row => row.classification === 'review');
        const reached = searchResponse.searchRecommendedCount === APPROVED_TARGET;
        const incomplete = searchResponse.searchStatus === 'partial' || expandedRuntimeFilter.searchLinkedin || Number(alcateiaSearch.stats?.evaluated || 0) < Number(alcateiaSearch.totalFound || 0);
        searchResponse.searchStatus = reached ? 'completed' : incomplete ? 'partial' : 'completed';
        searchResponse.searchStopReason = reached ? 'target_reached' : incomplete ? 'incomplete_coverage' : 'sources_exhausted';
        searchResponse.searchMessage = `${searchResponse.searchRecommendedCount}/${APPROVED_TARGET} candidatos recomendados. Evidências técnicas completas primeiro; demais candidatos por aderência. Recomendação não equivale a aprovação para contratação. ${reached ? 'Lista preenchida.' : 'Quantidade inferior à meta; consulte a cobertura das fontes.'} ${apinfoSummary} ${linkedinSummary} ${alcateiaSummary} ${(search.sourceStats?.APINFO?.warnings || []).join(' ')}`;
      }
      await persistSearchSnapshot(searchResponse);
      });
      job.response.searchOwnerId = auth.user.id;
      await persistSearchSnapshot(job.response);
      sendJson(response, 202, job.response);
      return;
    }

    if (request.method === 'DELETE' && /^\/api\/cv-filters\/[^/]+$/.test(pathname)) {
      const filterId = pathname.split('/').at(-1);
      const db = await readDatabase();
      const initialLength = db.cvFilters.length;
      db.cvFilters = db.cvFilters.filter((filter) => filter.id !== filterId);

      if (db.cvFilters.length === initialLength) {
        sendError(response, 404, 'Filtro de CV nao encontrado.');
        return;
      }

      db.selectedCandidates = db.selectedCandidates.map((candidate) => (
        candidate.cvFilterId === filterId ? { ...candidate, cvFilterId: '', updatedAt: toISODate() } : candidate
      ));
      await writeDatabaseCollections(db, ['cvFilters', 'selectedCandidates']);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/selected-candidates/message') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const opportunityId = String(payload.opportunityId ?? '').trim();
      const candidateMessage = String(payload.candidateMessage ?? '').trim();
      const candidates = db.selectedCandidates.filter((candidate) => candidate.opportunityId === opportunityId);

      if (!opportunityId || !db.opportunities.some((opportunity) => opportunity.id === opportunityId)) {
        sendError(response, 422, 'Selecione uma oportunidade valida.');
        return;
      }
      if (!candidates.length) {
        sendError(response, 404, 'Nenhum candidato selecionado para esta oportunidade.');
        return;
      }

      for (const candidate of candidates) {
        candidate.candidateMessage = candidateMessage;
        candidate.updatedAt = toISODate();
      }

      await writeDatabaseCollections(db, ['selectedCandidates']);
      sendJson(response, 200, candidates.map((candidate) => enrichSelectedCandidate(candidate, db)));
      return;
    }

    if (request.method === 'POST' && pathname === '/api/selected-candidates/whatsapp') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const ids = Array.isArray(payload.ids) ? payload.ids.map((id) => String(id)) : [];
      const candidates = db.selectedCandidates.filter((candidate) => ids.includes(candidate.id));
      const credentials = getApinfoCredentials();
      const candidateMessage = String(payload.candidateMessage ?? candidates[0]?.candidateMessage ?? '').trim();

      if (!candidates.length) {
        sendError(response, 422, 'Selecione pelo menos um candidato para abrir no WhatsApp.');
        return;
      }

      const foundRows = [];
      const missingRows = [];
      const links = [];
      const dbWithCurriculums = await databaseWithSelectedCandidateCurriculums(db, candidates);

      for (const candidate of candidates) {
        const phones = await extractCandidatePhones(candidate, credentials, dbWithCurriculums);
        if (phones.length) {
          const message = buildCandidateWhatsappBody(candidate, dbWithCurriculums, auth.user, candidateMessage);
          const row = {
            id: candidate.id,
            name: candidate.name,
            link: candidate.link,
            phones
          };
          foundRows.push(row);
          for (const phone of phones) {
            links.push({
              id: candidate.id,
              name: candidate.name,
              phone,
              url: buildWhatsappLink(phone, message)
            });
          }
        } else {
          missingRows.push({
            id: candidate.id,
            name: candidate.name,
            link: candidate.link
          });
        }
      }

      if (!links.length) {
        sendError(response, 422, 'Nenhum telefone/WhatsApp foi encontrado para os candidatos selecionados.');
        return;
      }

      sendJson(response, 200, {
        found: foundRows,
        missing: missingRows,
        links
      });
      return;
    }

    if (
      request.method === 'POST'
      && (
        ['/api/selected-candidates/send-test', '/api/selected-candidates/send', '/api/selected-candidates/send-message'].includes(pathname)
        || /^\/api\/selected-candidates\/.*(?:send|enviar)/i.test(pathname)
      )
    ) {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const ids = Array.isArray(payload.ids) ? payload.ids.map((id) => String(id)) : [];
      const candidates = db.selectedCandidates.filter((candidate) => ids.includes(candidate.id));
      const credentials = getApinfoCredentials();
      const candidateMessage = String(payload.candidateMessage ?? candidates[0]?.candidateMessage ?? '').trim();
      const dryRun = payload.dryRun === true;

      if (!candidates.length) {
        sendError(response, 422, 'Selecione pelo menos um candidato para enviar.');
        return;
      }

      const foundRows = [];
      const missingRows = [];
      const dbWithCurriculums = await databaseWithSelectedCandidateCurriculums(db, candidates);

      for (const candidate of candidates) {
        const emails = await extractCandidateEmails(candidate, credentials, dbWithCurriculums);
        if (emails.length) {
          foundRows.push({
            id: candidate.id,
            name: candidate.name,
            link: candidate.link,
            emails
          });
        } else {
          missingRows.push({
            id: candidate.id,
            name: candidate.name,
            link: candidate.link
          });
        }
      }

      if (!foundRows.length) {
        sendError(response, 422, 'Nenhum e-mail foi encontrado para os candidatos selecionados.');
        return;
      }

      const subject = 'Oportunidade Alocação de Profissional - Alcateia';
      const senderEmail = String(auth.user.email || '').trim().toLowerCase();
      if (!isAlcateiaSenderEmail(senderEmail)) {
        sendError(response, 403, `O remetente deve ser um e-mail @${ALCATEIA_EMAIL_DOMAIN}.`);
        return;
      }

      const recipients = Array.from(new Set(foundRows.flatMap((row) => row.emails)));
      const smtpConfig = getSmtpConfigFromEnv();
      const body = buildCandidateEmailBody(foundRows, candidateMessage, auth.user.emailSignature || auth.user.signature || '');
      const mailto = buildCandidateMailto(recipients, subject, body);

      sendJson(response, 200, {
        to: recipients.join(', '),
        from: senderEmail,
        fromAccountHint: senderEmail,
        found: foundRows,
        missing: missingRows,
        mailto,
        sent: false,
        delivery: dryRun ? 'mailto-dry-run' : 'mailto',
        smtpConfigured: isSmtpAccountConfigured(smtpConfig)
      });
      return;
    }

    if (request.method === 'POST' && /^\/api\/selected-candidates\/[^/]+\/reject$/.test(pathname)) {
      const candidateId = pathname.split('/').at(-2);
      const payload = await readJsonBody(request).catch(() => ({}));
      const db = await readDatabaseCollections(['selectedCandidates', 'opportunities', 'candidates', 'candidateMovements', 'curriculums']);
      const selected = db.selectedCandidates.find((item) => item.id === candidateId);
      if (!selected) { sendError(response, 404, 'Candidato selecionado nao encontrado.'); return; }

      const previousStage = selected.stage;
      const rejected = rejectCandidateAcrossOpportunity(db, selected, auth.user, payload.rejectionReason);
      await writeDatabaseCollections(db, ['selectedCandidates', 'candidates', 'candidateMovements']);
      const notification = previousStage !== 'Reprovado'
        ? await sendCandidateLifecycleEmail({
            db,
            record: selected,
            type: 'rejected',
            persist: () => writeDatabaseCollections(db, ['selectedCandidates'])
          })
        : null;
      sendJson(response, 200, {
        selectedCandidate: enrichSelectedCandidate(selected, db),
        candidates: rejected.candidates.map((candidate) => enrichCandidate(candidate, db)),
        notification
      });
      return;
    }

    if (request.method === 'POST' && /^\/api\/selected-candidates\/[^/]+\/advance$/.test(pathname)) {
      const candidateId = pathname.split('/').at(-2);
      const db = await readDatabaseCollections(['selectedCandidates', 'opportunities', 'candidates', 'candidateMovements']);
      const candidate = advanceSelectedCandidateToInterview(db, candidateId);

      appendCandidateMovement(db, candidate, 'Avançou para Candidatos Entrevistados', auth.user);
      await writeDatabaseCollections(db, ['candidates', 'candidateMovements']);
      sendJson(response, 200, enrichCandidate(candidate, db));
      return;
    }

    if (request.method === 'DELETE' && /^\/api\/selected-candidates\/[^/]+$/.test(pathname)) {
      const candidateId = pathname.split('/').at(-1);
      const db = await readDatabase();
      const initialLength = db.selectedCandidates.length;
      db.selectedCandidates = db.selectedCandidates.filter((candidate) => candidate.id !== candidateId);

      if (db.selectedCandidates.length === initialLength) {
        sendError(response, 404, 'Candidato selecionado nao encontrado.');
        return;
      }

      await writeDatabaseCollections(db, ['selectedCandidates']);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/candidate-pool') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'candidatePool']);
      const item = normalizeCandidatePool({
        id: createId('pool', payload.candidateName || payload.clientId),
        ...payload,
        createdAt: toISODate()
      });

      if (!item.clientId || !db.clients.some((client) => client.id === item.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }
      if (!item.candidateName) {
        sendError(response, 422, 'Informe o nome do candidato.');
        return;
      }
      if (!CANDIDATE_POOL_PROFILES.includes(item.profile)) {
        sendError(response, 422, 'Selecione um perfil valido.');
        return;
      }
      if (!CANDIDATE_POOL_STATUSES.includes(item.status)) {
        sendError(response, 422, 'Selecione um status valido.');
        return;
      }
      if (db.candidatePool.some((existing) => (
        existing.clientId === item.clientId
        && existing.candidateName.toLowerCase() === item.candidateName.toLowerCase()
      ))) {
        sendError(response, 422, 'Ja existe candidato no bolsao para este cliente.');
        return;
      }

      db.candidatePool.push(item);
      await writeDatabaseCollections(db, ['candidatePool']);
      sendJson(response, 201, enrichCandidatePool(item, db));
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/candidate-pool/')) {
      const itemId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'candidatePool']);
      const item = db.candidatePool.find((candidatePoolItem) => candidatePoolItem.id === itemId);

      if (!item) {
        sendError(response, 404, 'Candidato do bolsao nao encontrado.');
        return;
      }

      const updated = normalizeCandidatePool({
        ...item,
        ...payload,
        id: item.id,
        createdAt: item.createdAt,
        updatedAt: toISODate()
      });

      if (!updated.clientId || !db.clients.some((client) => client.id === updated.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }
      if (!updated.candidateName) {
        sendError(response, 422, 'Informe o nome do candidato.');
        return;
      }
      if (!CANDIDATE_POOL_PROFILES.includes(updated.profile)) {
        sendError(response, 422, 'Selecione um perfil valido.');
        return;
      }
      if (!CANDIDATE_POOL_STATUSES.includes(updated.status)) {
        sendError(response, 422, 'Selecione um status valido.');
        return;
      }
      if (db.candidatePool.some((existing) => (
        existing.id !== item.id
        && existing.clientId === updated.clientId
        && existing.candidateName.toLowerCase() === updated.candidateName.toLowerCase()
      ))) {
        sendError(response, 422, 'Ja existe candidato no bolsao para este cliente.');
        return;
      }

      Object.assign(item, updated);
      await writeDatabaseCollections(db, ['candidatePool']);
      sendJson(response, 200, enrichCandidatePool(item, db));
      return;
    }

    if (request.method === 'POST' && pathname === '/api/selected-candidates') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const opportunityId = String(payload.opportunityId ?? '').trim();
      const cvFilterId = String(payload.cvFilterId ?? '').trim();
      const candidateMessage = String(payload.candidateMessage ?? '').trim();
      const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];

      requireOpenCandidateOpportunity(db, opportunityId);
      if (!candidates.length) {
        sendError(response, 422, 'Selecione pelo menos um candidato.');
        return;
      }

      const saved = [];
      for (const candidatePayload of candidates) {
        const candidate = normalizeSelectedCandidate({
          ...candidatePayload,
          opportunityId,
          cvFilterId,
          candidateMessage,
          createdAt: candidatePayload.createdAt || toISODate()
        });
        const matchingCurriculum = findCurriculumForCandidateResult(db, candidate);
        candidate.curriculumId = candidate.curriculumId || matchingCurriculum?.id_controle || matchingCurriculum?.id || '';
        candidate.link = preferredExternalCandidateLink(candidate);

        if (!candidate.name) continue;

        const existing = db.selectedCandidates.find((item) => {
          if (item.opportunityId !== candidate.opportunityId) return false;
          if (candidate.link && item.link) return item.link === candidate.link;
          return item.name.toLowerCase() === candidate.name.toLowerCase();
        });

        if (existing) {
          const processCandidate = db.candidates.find((item) => (
            item.opportunityId === opportunityId
            && ((candidate.curriculumId && item.curriculumId === candidate.curriculumId)
              || comparableText(item.name) === comparableText(candidate.name))
          ));
          const startsNewCycle = processCandidate && ['Aprovado', 'Reprovado'].includes(processCandidate.stage);
          candidate.processCycle = Math.max(1, Number(existing.processCycle || 1)) + (startsNewCycle ? 1 : 0);
          candidate.notifications = existing.notifications || [];
          Object.assign(existing, {
            ...candidate,
            id: existing.id,
            createdAt: existing.createdAt,
            updatedAt: toISODate()
          });
          saved.push(existing);
        } else {
          candidate.processCycle = 1;
          candidate.notifications = [];
          db.selectedCandidates.push(candidate);
          saved.push(candidate);
        }
      }

      if (!saved.length) {
        sendError(response, 422, 'Nenhum candidato valido foi selecionado.');
        return;
      }

      for (const candidate of saved) {
        appendCandidateMovement(db, candidate, 'Selecionado para oportunidade', auth.user);
        if (candidate.observation) {
          const curriculum = findCurriculumForCandidateResult(db, candidate)
            || (candidate.curriculumId
              ? {
                  id: candidate.curriculumId,
                  id_controle: candidate.curriculumId,
                  nome: candidate.name || ''
                }
              : null);
          appendCurriculumObservationOnce(
            db,
            curriculum,
            candidate.observation,
            auth.user,
            candidate.curriculumId
          );
        }
      }

      let mongoSaved = [];

      if (isMongoTalentosConfigured()) {
        try {
          const opportunity = db.opportunities.find((item) => item.id === opportunityId) || null;
          const cvFilter = db.cvFilters.find((item) => item.id === cvFilterId) || null;

          mongoSaved = await upsertSelectedCandidatesIntoMongo({
            candidates: saved,
            opportunity,
            cvFilter,
            user: auth.user
          });
        } catch (error) {
          sendError(response, 500, `Candidatos selecionados nao foram gravados no MongoDB. Detalhe: ${error.message}`);
          return;
        }
      }

      await writeDatabaseCollections(db, ['selectedCandidates', 'candidateMovements', 'curriculumObservations']);

      const notifications = [];
      for (const candidate of saved) {
        notifications.push(await sendCandidateLifecycleEmail({
          db,
          record: candidate,
          type: 'selected',
          persist: () => writeDatabaseCollections(db, ['selectedCandidates'])
        }));
      }

      const responsePayload = saved.map((candidate, index) => {
        const enriched = enrichSelectedCandidate(candidate, db);
        const mongoCandidate = mongoSaved[index];

        return {
          ...enriched,
          savedToMongo: Boolean(mongoCandidate),
          mongoId: mongoCandidate?.mongoId || '',
          curriculumId: mongoCandidate?.id_controle || mongoCandidate?.id || enriched.curriculumId || '',
          notification: notifications[index]
        };
      });

      sendJson(response, 201, responsePayload);
      return;
      }

      if ((request.method === 'PATCH' || request.method === 'POST') && /^\/api\/cv-filters\/[^/]+$/.test(pathname)) {
      const filterId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const filter = db.cvFilters.find((item) => item.id === filterId);

      if (!filter) {
        sendError(response, 404, 'Filtro de CV nao encontrado.');
        return;
      }

      const updated = normalizeCvFilter({
        ...filter,
        ...payload,
        jobDescription: db.opportunities.find((item) => item.id === String(payload.opportunityId ?? filter.opportunityId))?.jobDescription || '',
        mandatorySkills: String(payload.coreSkill ?? filter.coreSkill ?? '').trim(),
        locations: '',
        id: filter.id,
        createdAt: filter.createdAt,
        updatedAt: toISODate()
      });

      requireOpenCandidateOpportunity(db, updated.opportunityId);
      if (!updated.coreSkill) {
        sendError(response, 422, 'Informe a competencia principal.');
        return;
      }

      Object.assign(filter, updated);
      await writeDatabaseCollections(db, ['cvFilters']);
      sendJson(response, 200, enrichCvFilter(filter, db));
      return;
    }

    if (request.method === 'POST' && pathname === '/api/curriculums') {
      const payload = await readJsonBody(request);

      if (isMongoTalentosConfigured()) {
        try {
          const curriculum = await createCurriculumInMongo(payload);
          const fitAlert = await triggerNewCurriculumFitAlert(curriculum);
          sendJson(response, 201, { ...curriculum, fitAlert });
          return;
        } catch (error) {
          if (/Ja existe/.test(error.message || '')) {
            sendError(response, 409, error.message);
            return;
          }
          throw error;
        }
      }

      const db = await readDatabase();
      const curriculum = normalizeCurriculum({
        id: createId('curr', payload.nome || payload.email),
        ...payload,
        data_criacao: payload.data_criacao || toISODate()
      });

      if (!curriculum.nome) {
        sendError(response, 422, 'Informe o nome do curriculo.');
        return;
      }
      if (curriculum.email && db.curriculums.some((item) => item.email.toLowerCase() === curriculum.email.toLowerCase())) {
        sendError(response, 409, 'Ja existe um curriculo com esse e-mail.');
        return;
      }
      if (db.curriculums.some((item) => item.id_controle === curriculum.id_controle)) {
        sendError(response, 409, 'Ja existe um curriculo com esse id_controle.');
        return;
      }

      db.curriculums.push(curriculum);
      await writeDatabaseCollections(db, ['curriculums']);
      const fitAlert = await triggerNewCurriculumFitAlert(curriculum);
      sendJson(response, 201, { ...curriculum, fitAlert });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/candidates') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const timestamp = toISODate();
      const stage = normalizeStage(payload.stage || 'Triagem');
      const requestedCurriculumId = String(payload.curriculumId ?? payload.idNome ?? '').trim();
      const curriculum = requestedCurriculumId
        ? await resolveCandidateCurriculum(db, requestedCurriculumId)
        : null;
      const candidateDb = databaseWithResolvedCurriculum(db, curriculum);
      const candidate = {
        id: createId('cand', payload.name || curriculum?.nome),
        name: String(payload.name ?? curriculum?.nome ?? '').trim(),
        curriculumId: curriculumIdentifierForCandidate(curriculum, requestedCurriculumId),
        opportunityId: String(payload.opportunityId ?? '').trim(),
        hourlyRate: Number(payload.hourlyRate ?? 0),
        observation: String(payload.observation ?? '').trim(),
        approved: isApprovedValue(payload.approved) || stage === 'Aprovado',
        stage,
        aderencia: normalizeAderencia(payload.aderencia ?? 50),
        source: String(payload.source ?? '').trim(),
        notes: String(payload.notes ?? '').trim(),
        status: stage === 'Aprovado' || stage === 'Reprovado' ? stage : 'Em andamento',
        stageEnteredAt: timestamp,
        createdAt: timestamp,
        stageHistory: [
          {
            stage,
            enteredAt: timestamp,
            leftAt: ''
          }
        ]
      };

      if (!candidate.name) {
        sendError(response, 422, 'Informe o nome do candidato.');
        return;
      }
      if (requestedCurriculumId && !curriculum) {
        sendError(response, 422, 'Selecione um curriculo valido.');
        return;
      }
      requireOpenCandidateOpportunity(db, candidate.opportunityId);
      if (candidate.curriculumId && [...(db.candidates || []), ...(db.selectedCandidates || [])].some((item) => (
        item.opportunityId === candidate.opportunityId
        && item.stage !== 'Reprovado'
        && String(item.curriculumId || '').trim() === candidate.curriculumId
      ))) {
        sendError(response, 409, 'Este profissional ja esta vinculado a oportunidade.');
        return;
      }

      db.candidates.push(candidate);
      candidateDb.candidates = db.candidates;
      appendCandidateMovement(db, candidate, 'Cadastrado em Candidatos Entrevistados', auth.user);
      const initialObservation = String(payload.observation ?? '').trim();
      if (initialObservation) {
        if (curriculum) {
          appendCurriculumObservation(db, curriculum, initialObservation, auth.user, candidate.curriculumId);
        } else {
          appendRecordObservation(db, 'candidate', candidate.id, initialObservation, auth.user);
        }
      }
      const placement = syncApprovedCandidatePlacement(candidate, candidateDb);
      await writeDatabaseCollections(db, ['candidates', 'allocateds', 'opportunities', 'candidateMovements', 'curriculumObservations', 'recordObservations']);
      sendJson(response, 201, {
        ...enrichCandidate(candidate, candidateDb),
        placement
      });
      return;
    }

    if (request.method === 'POST' && /^\/api\/candidates\/[^/]+\/select$/.test(pathname)) {
      const candidateId = pathname.split('/').at(-2);
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const candidate = db.candidates.find((item) => item.id === candidateId);

      if (!candidate) {
        sendError(response, 404, 'Candidato nao encontrado.');
        return;
      }

      const curriculum = db.curriculums.find((item) => item.id === candidate.curriculumId || item.id_controle === candidate.curriculumId);
      const opportunity = db.opportunities.find((item) => item.id === candidate.opportunityId);
      const clientId = String(payload.clientId ?? opportunity?.clientId ?? '').trim();
      const allocated = normalizeAllocated({
        id: createId('alloc', payload.code || candidate.name),
        externalId: payload.externalId,
        code: payload.code,
        consultant: payload.consultant || candidate.name,
        skill: payload.skill || curriculum?.skills || candidate.observation,
        clientId,
        hourlyRate: payload.hourlyRate ?? candidate.hourlyRate,
        phone: payload.phone || curriculum?.telefone,
        consultantEmail: payload.consultantEmail || curriculum?.email,
        startDate: payload.startDate,
        active: payload.active === undefined ? true : payload.active,
        endDate: payload.endDate,
        manager: payload.manager,
        managerEmail: payload.managerEmail,
        managerPhone: payload.managerPhone,
        candidateId: candidate.id,
        curriculumId: candidate.curriculumId,
        opportunityId: candidate.opportunityId,
        createdAt: toISODate()
      });

      if (!allocated.code) {
        sendError(response, 422, 'Informe o codigo do alocado.');
        return;
      }
      if (!allocated.consultant) {
        sendError(response, 422, 'Informe o consultor.');
        return;
      }
      if (!allocated.clientId || !db.clients.some((client) => client.id === allocated.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }
      if (validateAllocatedUniqueCode(response, db.allocateds, allocated)) {
        return;
      }

      moveCandidateStage(candidate, 'Aprovado');
      candidate.approved = true;
      candidate.status = 'Aprovado';
      candidate.updatedAt = toISODate();
      appendCandidateMovement(db, candidate, 'Aprovado e alocado', auth.user);
      if (validateActiveAllocatedPlacement(response, db, allocated)) {
        return;
      }

      db.allocateds.push(allocated);
      syncAllocatedConsultantUserAfterChange(db, allocated);
      await writeDatabaseCollections(db, ['candidates', 'allocateds', 'users', 'candidateMovements']);
      sendJson(response, 201, {
        candidate: enrichCandidate(candidate, db),
        allocated: enrichAllocated(allocated, db)
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/allocateds') {
      const payload = allocationUserFields(await readJsonBody(request));
      const db = await readDatabaseCollections(['clients', 'allocateds', 'candidates', 'opportunities', 'users']);
      const allocated = normalizeAllocated({
        id: createId('alloc', payload.code || payload.consultant),
        ...payload,
        createdAt: toISODate()
      });

      if (!allocated.code) {
        sendError(response, 422, 'Informe o codigo do alocado.');
        return;
      }
      if (!allocated.consultant) {
        sendError(response, 422, 'Informe o consultor.');
        return;
      }
      if (!allocated.clientId || !db.clients.some((client) => client.id === allocated.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }
      if (validateAllocatedUniqueCode(response, db.allocateds, allocated)) {
        return;
      }
      if (validateActiveAllocatedPlacement(response, db, allocated)) {
        return;
      }

      db.allocateds.push(allocated);
      syncAllocatedConsultantUserAfterChange(db, allocated);
      await writeDatabaseCollections(db, ['allocateds', 'users']);
      sendJson(response, 201, enrichAllocated(allocated, db));
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/allocateds/')) {
      const allocatedId = decodeURIComponent(pathname.split('/').at(-1));
      const payload = allocationUserFields(await readJsonBody(request));
      const db = await readDatabaseCollections(['clients', 'allocateds', 'candidates', 'opportunities', 'users']);
      const allocated = db.allocateds.find((item) => item.id === allocatedId);

      if (!allocated) {
        sendError(response, 404, 'Alocado nao encontrado.');
        return;
      }

      const updated = normalizeAllocated({
        ...allocated,
        ...payload,
        id: allocated.id,
        createdAt: allocated.createdAt,
        updatedAt: toISODate()
      });

      if (!updated.code) {
        sendError(response, 422, 'Informe o codigo do alocado.');
        return;
      }
      if (!updated.consultant) {
        sendError(response, 422, 'Informe o consultor.');
        return;
      }
      if (!updated.clientId || !db.clients.some((client) => client.id === updated.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }
      const codeChanged = comparableAllocatedCode(updated.code) !== comparableAllocatedCode(allocated.code);
      if (codeChanged && validateAllocatedUniqueCode(response, db.allocateds, updated, allocated.id)) {
        return;
      }
      if (validateActiveAllocatedPlacement(response, db, updated, allocated)) {
        return;
      }

      const saved = await mutateAllocatedRecord(allocated.id, (current) => {
        const candidate = normalizeAllocated({ ...current, ...payload });
        const changes = Object.fromEntries(Object.keys(payload).filter((key) => Object.hasOwn(candidate, key))
          .map((key) => [key, candidate[key]]));
        delete changes.id;
        delete changes.createdAt;
        return { ...changes, ...allocationEditPricing(current, candidate), updatedAt: toISODate() };
      });
      if (!saved) {
        sendError(response, 404, 'Alocado não encontrado.');
        return;
      }
      Object.assign(allocated, saved);
      syncAllocatedConsultantUserAfterChange(db, saved);
      await writeDatabaseCollections(db, ['users']);
      sendJson(response, 200, enrichAllocated(saved, db));
      if (saved.pricing?.notices?.length) dispatchAllocationRateNotices(saved.id);
      return;
    }

    if (request.method === 'GET' && pathname === '/api/status-report-messages') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem consultar mensagens de status report.')) {
        return;
      }
      const db = await readDatabaseCollections(['clients', 'statusReportMessages']);
      sendJson(response, 200, db.statusReportMessages.map((message) => enrichStatusReportMessage(message, db)));
      return;
    }

    if (request.method === 'POST' && pathname === '/api/status-report-messages') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem cadastrar mensagens de status report.')) {
        return;
      }
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'statusReportMessages']);
      const message = normalizeStatusReportMessage({
        id: createId('status_report_message', payload.clientId || 'todos'),
        ...payload,
        createdAt: toISODate(),
        updatedAt: toISODate()
      });
      if (message.clientId && !db.clients.some((client) => client.id === message.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido ou Todos.');
        return;
      }
      if (!message.subject || !message.body) {
        sendError(response, 422, 'Informe assunto e mensagem.');
        return;
      }
      db.statusReportMessages.push(message);
      await writeDatabaseCollections(db, ['statusReportMessages']);
      sendJson(response, 201, enrichStatusReportMessage(message, db));
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/status-report-messages/')) {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem alterar mensagens de status report.')) {
        return;
      }
      const messageId = decodeURIComponent(pathname.split('/').at(-1));
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'statusReportMessages']);
      const message = db.statusReportMessages.find((item) => item.id === messageId);
      if (!message) {
        sendError(response, 404, 'Mensagem nao encontrada.');
        return;
      }
      const updated = normalizeStatusReportMessage({
        ...message,
        ...payload,
        id: message.id,
        createdAt: message.createdAt,
        updatedAt: toISODate()
      });
      if (updated.clientId && !db.clients.some((client) => client.id === updated.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido ou Todos.');
        return;
      }
      if (!updated.subject || !updated.body) {
        sendError(response, 422, 'Informe assunto e mensagem.');
        return;
      }
      Object.assign(message, updated);
      await writeDatabaseCollections(db, ['statusReportMessages']);
      sendJson(response, 200, enrichStatusReportMessage(message, db));
      return;
    }

    if (request.method === 'POST' && pathname === '/api/admin/status-reports/monthly-cycle') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem executar o ciclo mensal de status report.')) {
        return;
      }
      const payload = await readJsonBody(request).catch(() => ({}));
      const result = await runMonthlyStatusReportCycle({
        forceInvite: payload.forceInvite === true,
        forceReminder: payload.forceReminder === true,
        allocatedIds: Array.isArray(payload.allocatedIds) ? payload.allocatedIds : [],
        emails: Array.isArray(payload.emails) ? payload.emails : []
      });
      sendJson(response, 200, result);
      return;
    }

    if (['GET', 'POST'].includes(request.method) && pathname === '/api/status-reports/pending') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem consultar e cobrar pendências de Status Report.')) return;
      const payload = request.method === 'POST' ? await readJsonBody(request) : null;
      const currentMonth = monthKeyForAppDate();
      const month = String(payload?.month ?? route.searchParams.get('month') ?? currentMonth);
      if (!isStatusReportMonth(month) || month > currentMonth) {
        sendError(response, 422, 'Selecione uma competência válida, até o mês atual.');
        return;
      }
      const db = await readDatabaseCollections(['clients', 'allocateds', 'statusReports']);
      const rows = pendingStatusReports(db, month, currentMonth);
      if (request.method === 'GET') {
        sendJson(response, 200, { month, rows: rows.map(({ allocatedId, consultantName, clientName, email, phone }) => ({
          allocatedId, consultantName, clientName, canEmail: Boolean(email), canWhatsapp: Boolean(phone)
        })) });
        return;
      }

      const { channel, allocatedIds } = payload || {};
      if (!['email', 'whatsapp'].includes(channel) || !Array.isArray(allocatedIds) || !allocatedIds.length
        || !allocatedIds.every((id) => typeof id === 'string' && id.trim())) {
        sendError(response, 422, 'Selecione os consultores e o canal de envio.');
        return;
      }
      const smtp = channel === 'email' ? getSmtpConfigFromEnv() : null;
      if (channel === 'email' && !isSmtpAccountConfigured(smtp)) {
        sendError(response, 503, 'O envio por e-mail está indisponível.');
        return;
      }

      const pendingById = new Map(rows.map((row) => [row.allocatedId, row]));
      const allocationsById = new Map(db.allocateds.map((allocated) => [allocated.id, allocated]));
      const results = [];
      for (const allocatedId of new Set(allocatedIds)) {
        const row = pendingById.get(allocatedId);
        if (row) {
          results.push(await notifyPendingStatusReport(row, month, channel, smtp));
        } else {
          results.push({ allocatedId, consultantName: allocationsById.get(allocatedId)?.consultant || 'Consultor',
            status: 'no-longer-pending', detail: 'Sem pendência nesta competência.' });
        }
      }
      sendJson(response, 200, { month, results });
      return;
    }

    if (request.method === 'GET' && /^\/api\/status-reports\/[^/]+\/whatsapp$/.test(pathname)) {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem abrir mensagens de status.')) return;
      const db = await readDatabaseCollections(['clients', 'allocateds', 'statusReports', 'statusReportMessages']);
      const id = decodeURIComponent(pathname.split('/')[3]);
      let report = db.statusReports.find(item => item.id === id);
      const missing = /^missing:(\d{4}-\d{2}):(.+)$/.exec(id);
      if (!report && missing && missing[1] < monthKeyForAppDate(new Date())) {
        const allocated = db.allocateds.find(item => item.id === missing[2]);
        const start = String(allocated?.startDate || '').slice(0, 7);
        const end = String(allocated?.endDate || '').slice(0, 7);
        if (allocated && /^\d{4}-\d{2}$/.test(start) && start <= missing[1] && (!end || end >= missing[1]) && (allocated.active || end)) {
          report = db.statusReports.find(item => item.allocatedId === allocated.id && item.referenceMonth === missing[1]) || {
            allocatedId: allocated.id, referenceMonth: missing[1], period: monthLabelFromKey(missing[1]),
            consultantName: allocated.consultant, consultantEmail: allocated.consultantEmail,
            clientName: db.clients.find(client => client.id === allocated.clientId)?.customerName || '', deliveryStatus: 'Sem Entrega'
          };
        }
      }
      if (!report) { sendError(response, 404, 'Status report não encontrado.'); return; }
      const allocated = db.allocateds.find(item => item.id === report.allocatedId);
      let phone = String(allocated?.phone || '').replace(/\D/g, '');
      if (phone.length === 10 || phone.length === 11) phone = `55${phone}`;
      if (!/^55[1-9]\d9\d{8}$/.test(phone)) {
        sendError(response, 422, 'Cadastre um celular brasileiro válido com DDD no cadastro do consultor.'); return;
      }
      const message = buildStatusReportConsultantMessage({ report, allocated, db, type: report.monthlyEmailSentAt ? 'reminder' : 'invite' });
      if (!message.text) { sendError(response, 422, 'Cadastre o e-mail do consultor para compor a mensagem.'); return; }
      sendJson(response, 200, { url: `https://wa.me/${phone}?text=${encodeURIComponent(message.text)}` });
      return;
    }

    if (['GET', 'POST'].includes(request.method) && pathname === '/api/status-reports/outlook-drafts') {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem preparar rascunhos de status report.')) return;
      const mailbox = String(auth.user.email || '').trim().toLowerCase();
      if (!isAlcateiaSenderEmail(mailbox)) {
        sendError(response, 403, 'Use sua conta corporativa da Alcateia para preparar os rascunhos.');
        return;
      }

      const payload = request.method === 'POST' ? await readJsonBody(request, statusReportDraftRequestLimit) : null;
      const month = String(payload?.month ?? route.searchParams.get('month') ?? '').trim();
      const db = await readDatabaseCollections(['clients', 'allocateds', 'statusReports']);
      const plan = statusReportDraftPlan(db, month);
      if (request.method === 'GET') {
        if (plan.groups.length || route.searchParams.get('checkMailbox') === '1') {
          const token = await withTimeout(getGraphAccessTokenForDiagnostics(), 15000, 'Tempo esgotado na autenticação Microsoft.');
          await checkStatusReportDraftMailbox(token, mailbox);
        }
        sendJson(response, 200, plan);
        return;
      }

      const group = plan.groups.find((item) => item.id === payload.groupId);
      if (!group) {
        sendError(response, 409, 'O lote mudou. Consulte novamente o mês para preparar os rascunhos.');
        return;
      }
      const accessToken = await withTimeout(getGraphAccessTokenForDiagnostics(), 15000, 'Tempo esgotado na autenticação Microsoft.');
      const draft = await createStatusReportOutlookDraft({ accessToken, mailbox, group, files: payload.files });
      sendJson(response, 200, draft);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/status-reports') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'allocateds', 'statusReports']);
      const allocated = db.allocateds.find((item) => item.id === String(payload.allocatedId || '').trim());
      if (!allocated && !isConsultantUser(auth.user)) {
        sendError(response, 422, 'Selecione um consultor alocado valido.');
        return;
      }
      const consultantEmail = String(allocated?.consultantEmail || payload.consultantEmail || auth.user.email || '').trim().toLowerCase();
      if (allocated && !canUserAccessAllocated(auth.user, allocated)) {
        sendError(response, 403, 'Voce nao tem acesso a este consultor.');
        return;
      }
      if (!allocated && consultantEmail !== String(auth.user.email || '').trim().toLowerCase()) {
        sendError(response, 403, 'Consultor pode criar status report apenas para o proprio e-mail.');
        return;
      }
      if (!isAdminUser(auth.user) && db.statusReports.some((item) => (
        String(payload.referenceMonth || '').trim()
        && item.referenceMonth === String(payload.referenceMonth || '').trim()
        && (
          allocated && item.allocatedId
            ? item.allocatedId === allocated.id
            : String(item.consultantEmail || '').trim().toLowerCase() === consultantEmail
              && (!allocated || !item.clientId || item.clientId === allocated.clientId)
        )
      ))) {
        sendError(response, 409, 'Status report mensal ja existe para este consultor.');
        return;
      }
      const client = allocated
        ? db.clients.find((item) => item.id === allocated.clientId)
        : db.clients.find((item) => item.id === String(payload.clientId || '').trim());
      if (!client && allocated) {
        sendError(response, 422, 'Cliente do alocado nao encontrado.');
        return;
      }

      const report = normalizeStatusReport({
        id: createId('status_report', `${allocated?.id || consultantEmail}-${payload.period || payload.reportDate || ''}`),
        ...payload,
        clientId: client?.id || String(payload.clientId || '').trim(),
        allocatedId: allocated?.id || '',
        clientName: client?.customerName || String(payload.clientName || '').trim(),
        consultantName: allocated?.consultant || String(payload.consultantName || auth.user.name || '').trim(),
        consultantEmail,
        managerName: allocated?.manager || String(payload.managerName || '').trim(),
        managerEmail: allocated?.managerEmail || String(payload.managerEmail || '').trim().toLowerCase(),
        deliveryStatus: payload.consultantSubmission === true ? 'Salvo' : payload.deliveryStatus,
        consultantSubmittedAt: payload.consultantSubmission === true ? toISODate() : payload.consultantSubmittedAt,
        consultantSubmittedById: payload.consultantSubmission === true ? auth.user.id : payload.consultantSubmittedById,
        consultantSubmittedByName: payload.consultantSubmission === true ? auth.user.name : payload.consultantSubmittedByName,
        consultantSubmittedByEmail: payload.consultantSubmission === true ? auth.user.email : payload.consultantSubmittedByEmail,
        createdById: auth.user.id,
        createdByName: auth.user.name,
        createdByEmail: auth.user.email,
        createdAt: toISODate(),
        updatedAt: toISODate()
      });

      if (!report.period) {
        sendError(response, 422, 'Informe o periodo de referencia.');
        return;
      }
      if (!isAdminUser(auth.user) && report.consultantSubmittedAt) {
        const missingFields = missingConsultantStatusReportFields(report);
        if (missingFields.length) {
          sendError(response, 422, `Preencha os campos obrigatorios antes de salvar: ${missingFields.join(', ')}.`);
          return;
        }
      }

      db.statusReports.push(report);
      await writeDatabaseCollections(db, ['statusReports']);
      sendJson(response, 201, enrichStatusReport(report, db));
      return;
    }

    if (request.method === 'PATCH' && /^\/api\/status-reports\/[^/]+$/.test(pathname)) {
      const reportId = decodeURIComponent(pathname.split('/').at(-1));
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'allocateds', 'statusReports']);
      const report = db.statusReports.find((item) => item.id === reportId);
      if (!report) {
        sendError(response, 404, 'Status report nao encontrado.');
        return;
      }
      const allocated = db.allocateds.find((item) => item.id === String(payload.allocatedId || report.allocatedId || '').trim());
      if (!allocated && isAdminUser(auth.user)) {
        sendError(response, 422, 'Selecione um consultor alocado valido.');
        return;
      }
      if (!canUserAccessStatusReport(auth.user, report, allocated)) {
        sendError(response, 403, 'Voce nao tem acesso a este status report.');
        return;
      }
      if (!isAdminUser(auth.user) && allocated && allocated.id !== report.allocatedId) {
        sendError(response, 403, 'Consultor nao pode alterar o vinculo do status report.');
        return;
      }
      const client = allocated
        ? db.clients.find((item) => item.id === allocated.clientId)
        : db.clients.find((item) => item.id === report.clientId);
      if (!client && allocated) {
        sendError(response, 422, 'Cliente do alocado nao encontrado.');
        return;
      }

      const writablePayload = isAdminUser(auth.user)
        ? payload
        : {
          statusLight: payload.statusLight,
          executiveSummary: payload.executiveSummary,
          tasks: payload.tasks,
          nextSteps: payload.nextSteps,
          attentionPoints: payload.attentionPoints,
          risks: payload.risks,
          recommendedActions: payload.recommendedActions,
          governanceNote: payload.governanceNote,
          consultantSubmission: true
        };
      const updated = normalizeStatusReport({
        ...report,
        ...writablePayload,
        id: report.id,
        clientId: client?.id || report.clientId,
        allocatedId: allocated?.id || report.allocatedId,
        clientName: client?.customerName || report.clientName,
        consultantName: allocated?.consultant || report.consultantName,
        consultantEmail: allocated?.consultantEmail || report.consultantEmail,
        managerName: allocated?.manager || report.managerName,
        managerEmail: allocated?.managerEmail || report.managerEmail,
        deliveryStatus: writablePayload.consultantSubmission === true ? 'Salvo' : writablePayload.deliveryStatus,
        consultantSubmittedAt: writablePayload.consultantSubmission === true
          ? toISODate()
          : isAdminUser(auth.user) && Object.hasOwn(writablePayload, 'consultantSubmittedAt')
            ? writablePayload.consultantSubmittedAt
            : report.consultantSubmittedAt,
        consultantSubmittedById: writablePayload.consultantSubmission === true
          ? auth.user.id
          : isAdminUser(auth.user) && Object.hasOwn(writablePayload, 'consultantSubmittedById')
            ? writablePayload.consultantSubmittedById
            : report.consultantSubmittedById,
        consultantSubmittedByName: writablePayload.consultantSubmission === true
          ? auth.user.name
          : isAdminUser(auth.user) && Object.hasOwn(writablePayload, 'consultantSubmittedByName')
            ? writablePayload.consultantSubmittedByName
            : report.consultantSubmittedByName,
        consultantSubmittedByEmail: writablePayload.consultantSubmission === true
          ? auth.user.email
          : isAdminUser(auth.user) && Object.hasOwn(writablePayload, 'consultantSubmittedByEmail')
            ? writablePayload.consultantSubmittedByEmail
            : report.consultantSubmittedByEmail,
        createdById: report.createdById,
        createdByName: report.createdByName,
        createdByEmail: report.createdByEmail,
        createdAt: report.createdAt,
        updatedAt: toISODate()
      });

      if (!updated.period) {
        sendError(response, 422, 'Informe o periodo de referencia.');
        return;
      }
      if (!isAdminUser(auth.user) && updated.consultantSubmittedAt) {
        const missingFields = missingConsultantStatusReportFields(updated);
        if (missingFields.length) {
          sendError(response, 422, `Preencha os campos obrigatorios antes de salvar: ${missingFields.join(', ')}.`);
          return;
        }
      }

      Object.assign(report, updated);
      await writeDatabaseCollections(db, ['statusReports']);
      sendJson(response, 200, enrichStatusReport(report, db));
      return;
    }

    if (request.method === 'DELETE' && /^\/api\/status-reports\/[^/]+$/.test(pathname)) {
      if (requireAdmin(response, auth.user, 'Apenas administradores podem excluir status report.')) {
        return;
      }
      const reportId = decodeURIComponent(pathname.split('/').at(-1));
      const db = await readDatabaseCollections(['allocateds', 'statusReports']);
      const report = db.statusReports.find((item) => item.id === reportId);
      if (!report) {
        sendError(response, 404, 'Status report nao encontrado.');
        return;
      }
      const allocated = db.allocateds.find((item) => item.id === report.allocatedId);
      if (!canUserAccessAllocated(auth.user, allocated || {})) {
        sendError(response, 403, 'Voce nao tem acesso a este status report.');
        return;
      }
      db.statusReports = db.statusReports.filter((item) => item.id !== reportId);
      await writeDatabaseCollections(db, ['statusReports']);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/timesheet-projects') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'allocateds', 'timesheetProjects']);
      const client = db.clients.find((item) => item.id === String(payload.clientId || '').trim());
      if (!client?.usesTimesheet) {
        sendError(response, 422, 'Selecione um cliente habilitado para o Timesheet.');
        return;
      }
      const canCreate = isAdminUser(auth.user) || activeAllocatedsForUser(db.allocateds, auth.user).some((item) => item.clientId === client.id);
      if (!canCreate) {
        sendError(response, 403, 'Você só pode criar projetos para clientes aos quais está vinculado.');
        return;
      }
      const project = normalizeTimesheetProject({ ...payload, clientId: client.id, createdById: auth.user.id, createdByName: auth.user.name });
      if (!project.name) {
        sendError(response, 422, 'Informe o nome do projeto.');
        return;
      }
      if (db.timesheetProjects.some((item) => item.clientId === client.id && item.name.toLowerCase() === project.name.toLowerCase())) {
        sendError(response, 409, 'Já existe um projeto com esse nome para o cliente.');
        return;
      }
      db.timesheetProjects.push(project);
      await writeDatabaseCollections(db, ['timesheetProjects']);
      sendJson(response, 201, project);
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/timesheet-projects/')) {
      const projectId = decodeURIComponent(pathname.split('/').at(-1));
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'allocateds', 'timesheetProjects']);
      const existing = db.timesheetProjects.find((item) => item.id === projectId);
      if (!existing) {
        sendError(response, 404, 'Projeto não encontrado.');
        return;
      }
      const clientId = String(payload.clientId ?? existing.clientId).trim();
      const client = db.clients.find((item) => item.id === clientId);
      if (!client?.usesTimesheet) {
        sendError(response, 422, 'Selecione um cliente habilitado para o Timesheet.');
        return;
      }
      const canMaintain = isAdminUser(auth.user) || activeAllocatedsForUser(db.allocateds, auth.user).some((item) => item.clientId === client.id);
      if (!canMaintain) {
        sendError(response, 403, 'Você só pode manter projetos para clientes aos quais está vinculado.');
        return;
      }
      const updated = normalizeTimesheetProject({
        ...existing,
        ...payload,
        id: existing.id,
        clientId,
        createdAt: existing.createdAt,
        updatedAt: toISODate()
      });
      if (!updated.name) {
        sendError(response, 422, 'Informe o nome do projeto.');
        return;
      }
      if (db.timesheetProjects.some((item) => item.id !== existing.id && item.clientId === client.id && item.name.toLowerCase() === updated.name.toLowerCase())) {
        sendError(response, 409, 'Já existe um projeto com esse nome para o cliente.');
        return;
      }
      Object.assign(existing, updated);
      await writeDatabaseCollections(db, ['timesheetProjects']);
      sendJson(response, 200, existing);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/timesheet-periods') {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode abrir ou fechar períodos.')) return;
      const { financialSnapshots: _untrustedSnapshots, ...payload } = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'timesheetPeriods', 'allocateds', 'workHours']);
      const period = normalizeTimesheetPeriod(payload);
      if (!/^\d{4}-\d{2}$/.test(period.monthYear)) {
        sendError(response, 422, 'Informe o mês/ano do período.');
        return;
      }
      if (period.clientId && !db.clients.some((item) => item.id === period.clientId && item.usesTimesheet)) {
        sendError(response, 422, 'Selecione um cliente habilitado ou use a regra geral.');
        return;
      }
      const existing = db.timesheetPeriods.find((item) => item.clientId === period.clientId && item.monthYear === period.monthYear);
      period.financialSnapshots = period.status === 'CLOSED'
        ? existing?.financialSnapshots ?? captureTimesheetPeriodFinances(db, period, existing?.status === 'CLOSED')
        : null;
      if (existing) Object.assign(existing, period, { id: existing.id, createdAt: existing.createdAt, updatedAt: toISODate() });
      else db.timesheetPeriods.push(period);
      await writeDatabaseCollections(db, ['timesheetPeriods']);
      sendJson(response, existing ? 200 : 201, existing || period);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/work-hours') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'users', 'allocateds', 'workHours', 'businessCalendar', 'timesheetProjects', 'timesheetPeriods', 'workHourAudit']);
      const allocated = db.allocateds.find((item) => item.id === String(payload.allocatedId || payload.consultorId || '').trim());

      if (!allocated || allocated.active !== true) {
        sendError(response, 404, 'Consultor alocado e ativo nao encontrado.');
        return;
      }
      if (!canUserAccessAllocated(auth.user, allocated)) {
        sendError(response, 403, 'Acesso permitido apenas para ADMIN ou para o consultor alocado e ativo.');
        return;
      }

      const entry = buildWorkHourEntryFromPayload(payload, allocated, auth.user);
      if (validateWorkHourEntry(response, entry, db, '', auth.user)) return;
      db.workHours.push(entry);
      db.workHourAudit.push(normalizeWorkHourAudit({ workHourId: entry.id, action: 'CREATE', after: entry, userId: auth.user.id, userName: auth.user.name }));
      await writeDatabaseCollections(db, ['workHours', 'workHourAudit']);
      sendJson(response, 201, entry);
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/work-hours/')) {
      const entryId = decodeURIComponent(pathname.split('/').at(-1));
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'users', 'allocateds', 'workHours', 'businessCalendar', 'timesheetProjects', 'timesheetPeriods', 'workHourAudit']);
      const existing = db.workHours.find((entry) => entry.id === entryId);

      if (!existing) {
        sendError(response, 404, 'Apontamento nao encontrado.');
        return;
      }

      const allocated = db.allocateds.find((item) => item.id === existing.allocatedId);
      if (!allocated || allocated.active !== true) {
        sendError(response, 404, 'Consultor alocado e ativo nao encontrado.');
        return;
      }
      if (!canUserAccessAllocated(auth.user, allocated)) {
        sendError(response, 403, 'Acesso permitido apenas para ADMIN ou para o consultor alocado e ativo.');
        return;
      }

      const before = { ...existing };
      const entry = buildWorkHourEntryFromPayload({ ...existing, ...payload }, allocated, auth.user, existing);
      if (validateWorkHourEntry(response, entry, db, existing.id, auth.user)) return;

      Object.assign(existing, entry);
      db.workHourAudit.push(normalizeWorkHourAudit({ workHourId: entry.id, action: 'UPDATE', before, after: entry, userId: auth.user.id, userName: auth.user.name }));
      await writeDatabaseCollections(db, ['workHours', 'workHourAudit']);
      sendJson(response, 200, existing);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/work-hours/import') {
      if (requireAdmin(response, auth.user, 'Apenas ADMIN pode importar apontamentos de horas.')) return;
      const payload = await readJsonBody(request);
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      if (!rows.length) {
        sendError(response, 422, 'Informe ao menos uma linha para importacao.');
        return;
      }

      const db = await readDatabaseCollections(['clients', 'users', 'allocateds', 'workHours', 'businessCalendar', 'timesheetProjects', 'timesheetPeriods', 'workHourAudit']);
      const errors = [];
      const imported = [];

      for (const [index, row] of rows.entries()) {
        const line = index + 1;
        const allocatedId = String(row.allocatedId ?? row.consultorId ?? row.idConsultor ?? row.id ?? '').trim();
        const allocated = db.allocateds.find((item) => item.id === allocatedId || item.externalId === allocatedId);
        if (!allocated || allocated.active !== true) {
          errors.push(`Linha ${line}: consultor alocado e ativo nao encontrado pelo id ${allocatedId || '-'}.`);
          continue;
        }

        const date = normalizeDateOnly(row.date ?? row.data);
        const project = db.timesheetProjects.find((item) => item.clientId === allocated.clientId && item.active
          && (item.id === row.projectId || item.name.toLowerCase() === String(row.project || '').trim().toLowerCase()));
        const entry = buildWorkHourEntryFromPayload({ ...row, allocatedId: allocated.id, date, projectId: project?.id || '' }, allocated, auth.user);
        const fakeResponse = { writeHead() {}, end() {} };
        if (validateWorkHourEntry(fakeResponse, entry, db, '', auth.user)) {
          const reason = workHourNonBusinessReason(entry.date, db.businessCalendar, entry.clientId);
          errors.push(reason && !entry.observation
            ? `Linha ${line}: observacao obrigatoria por ser ${reason}.`
            : `Linha ${line}: data/horas invalidas.`);
          continue;
        }

        db.workHours.push(entry);
        db.workHourAudit.push(normalizeWorkHourAudit({ workHourId: entry.id, action: 'IMPORT', after: entry, userId: auth.user.id, userName: auth.user.name }));
        imported.push(entry);
      }

      if (errors.length) {
        sendError(response, 422, errors.join(' '));
        return;
      }

      await writeDatabaseCollections(db, ['workHours', 'workHourAudit']);
      sendJson(response, 200, { imported: imported.length, rows: imported });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/work-hours/finalize') {
      const payload = await readJsonBody(request);
      const monthYear = normalizeMonthYear(payload.monthYear ?? payload.mesAno);
      const db = await readDatabaseCollections(['clients', 'users', 'allocateds', 'workHours', 'workHourClosures', 'businessCalendar', 'timesheetPeriods']);
      const allocated = db.allocateds.find((item) => item.id === String(payload.allocatedId || payload.consultorId || '').trim());

      if (!allocated || allocated.active !== true) {
        sendError(response, 404, 'Consultor alocado e ativo nao encontrado.');
        return;
      }
      if (!canUserAccessAllocated(auth.user, allocated)) {
        sendError(response, 403, 'Acesso permitido apenas para ADMIN ou para o consultor alocado e ativo.');
        return;
      }
      if (!monthYear) {
        sendError(response, 422, 'Informe o periodo mensal.');
        return;
      }

      const monthEntries = db.workHours.filter((entry) => (
        entry.allocatedId === allocated.id && String(entry.date || '').startsWith(`${monthYear}-`)
      ));
      const filledDays = new Set(monthEntries.filter((entry) => Number(entry.hours) > 0).map((entry) => entry.date));
      const missingBusinessDays = businessDaysForMonth(monthYear, db.businessCalendar, allocated.clientId).filter((day) => !filledDays.has(day));
      const confirmedWithMissingDays = Boolean(payload.confirmMissingDays || payload.confirmadoComDiasEmBranco);

      if (missingBusinessDays.length && !confirmedWithMissingDays) {
        sendJson(response, 409, {
          error: 'Existem dias uteis sem apontamento. Confirme para finalizar mesmo assim.',
          missingBusinessDays
        });
        return;
      }

      const existing = db.workHourClosures.find((closure) => closure.allocatedId === allocated.id && closure.monthYear === monthYear);
      const period = effectiveTimesheetPeriod(db.timesheetPeriods, allocated.clientId, monthYear);
      const locked = period?.status === 'CLOSED';
      const periodSnapshot = locked ? period.financialSnapshots?.[allocated.id] : null;
      const closure = normalizeWorkHourClosure({
        ...(existing || {}),
        id: existing?.id || createId('work_hour_closure', `${allocated.id}-${monthYear}`),
        allocatedId: allocated.id,
        monthYear,
        consultantName: allocated.consultant,
        consultantEmail: allocated.consultantEmail,
        clientId: allocated.clientId,
        status: 'Finalizado',
        financialSnapshot: existing?.financialSnapshot ?? periodSnapshot
          ?? captureAllocationFinance(allocated, monthYear, monthEntries, Boolean(existing) || locked),
        missingBusinessDays,
        confirmedWithMissingDays,
        finalizedById: auth.user.id,
        finalizedByName: auth.user.name,
        finalizedByEmail: auth.user.email,
        finalizedAt: toISODate(),
        updatedAt: toISODate()
      });

      try {
        closure.notification = await notifyAdminsAboutWorkHourClosure(closure, allocated, db);
      } catch (error) {
        closure.notification = { sent: false, reason: error.message };
      }

      if (existing) {
        Object.assign(existing, closure);
      } else {
        db.workHourClosures.push(closure);
      }

      await writeDatabaseDocument('workHourClosures', closure);
      sendJson(response, 200, isConsultantUser(auth.user) ? omitFinancialSnapshot(closure) : closure);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/allocateds/export-documents') {
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const allocatedIds = Array.isArray(payload.allocatedIds)
        ? payload.allocatedIds.map((id) => String(id || '').trim()).filter(Boolean)
        : [];
      const templateIds = Array.isArray(payload.templateIds)
        ? payload.templateIds.map((id) => String(id || '').trim()).filter(Boolean)
        : [];

      if (!allocatedIds.length) {
        sendError(response, 422, 'Selecione ao menos um alocado.');
        return;
      }

      const selected = db.allocateds.filter((allocated) => allocatedIds.includes(allocated.id));
      if (!selected.length) {
        sendError(response, 404, 'Nenhum alocado encontrado para gerar formularios.');
        return;
      }

      const documents = await renderAllocatedDocuments(selected, db.clients, templateIds, ALLOCATED_TEMPLATE_DIR);
      if (documents.length === 1) {
        const document = documents[0];
        response.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="${document.filename}"`,
          'Cache-Control': 'no-store'
        });
        response.end(document.content);
        return;
      }

      const archive = buildAllocatedDocumentsZip(documents);
      response.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="formularios-alocados-${new Date().toISOString().slice(0, 10)}.zip"`,
        'Cache-Control': 'no-store'
      });
      response.end(archive);
      return;
    }

    if (request.method === 'POST' && pathname === '/api/rate-cards') {
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'rateCards']);
      const rateCard = normalizeRateCard({
        id: createId('ratecard', payload.skill || payload.clientId),
        ...payload,
        createdAt: toISODate()
      });

      if (!rateCard.skill) {
        sendError(response, 422, 'Informe a skill do Rate Card.');
        return;
      }
      if (!Number.isFinite(rateCard.rate) || rateCard.rate <= 0) {
        sendError(response, 422, 'Informe uma taxa valida.');
        return;
      }
      if (!rateCard.clientId || !db.clients.some((client) => client.id === rateCard.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }
      if (db.rateCards.some((item) => item.clientId === rateCard.clientId && item.skill.toLowerCase() === rateCard.skill.toLowerCase())) {
        sendError(response, 422, 'Ja existe Rate Card para esta skill e cliente.');
        return;
      }

      db.rateCards.push(rateCard);
      await writeDatabaseCollections(db, ['rateCards']);
      sendJson(response, 201, enrichRateCard(rateCard, db));
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/rate-cards/')) {
      const rateCardId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabaseCollections(['clients', 'rateCards']);
      const rateCard = db.rateCards.find((item) => item.id === rateCardId);

      if (!rateCard) {
        sendError(response, 404, 'Rate Card nao encontrado.');
        return;
      }

      const updated = normalizeRateCard({
        ...rateCard,
        ...payload,
        id: rateCard.id,
        createdAt: rateCard.createdAt,
        updatedAt: toISODate()
      });

      if (!updated.skill) {
        sendError(response, 422, 'Informe a skill do Rate Card.');
        return;
      }
      if (!Number.isFinite(updated.rate) || updated.rate <= 0) {
        sendError(response, 422, 'Informe uma taxa valida.');
        return;
      }
      if (!updated.clientId || !db.clients.some((client) => client.id === updated.clientId)) {
        sendError(response, 422, 'Selecione um cliente valido.');
        return;
      }
      if (db.rateCards.some((item) => (
        item.id !== rateCard.id
        && item.clientId === updated.clientId
        && item.skill.toLowerCase() === updated.skill.toLowerCase()
      ))) {
        sendError(response, 422, 'Ja existe Rate Card para esta skill e cliente.');
        return;
      }

      Object.assign(rateCard, updated);
      await writeDatabaseCollections(db, ['rateCards']);
      sendJson(response, 200, enrichRateCard(rateCard, db));
      return;
    }

    if (request.method === 'PATCH' && pathname.startsWith('/api/candidates/')) {
      const candidateId = pathname.split('/').at(-1);
      const payload = await readJsonBody(request);
      const db = await readDatabase();
      const candidate = db.candidates.find((item) => item.id === candidateId);

      if (!candidate) {
        sendError(response, 404, 'Candidato nao encontrado.');
        return;
      }

      const requestedOpportunityId = String(payload.opportunityId ?? candidate.opportunityId).trim();
      if (requestedOpportunityId !== candidate.opportunityId
        || (payload.curriculumId !== undefined && String(payload.curriculumId).trim() !== candidate.curriculumId)) {
        requireOpenCandidateOpportunity(db, requestedOpportunityId);
      }

      const previousStage = candidate.stage;
      let candidateDb = db;
      let resolvedCurriculum = null;
      const previousObservation = String(candidate.observation || '').trim();
      if (payload.curriculumId !== undefined && String(payload.curriculumId ?? '').trim()) {
        const curriculumId = String(payload.curriculumId ?? '').trim();
        const curriculum = await resolveCandidateCurriculum(db, curriculumId);
        if (!curriculum) {
          sendError(response, 422, 'Selecione um curriculo valido.');
          return;
        }
        resolvedCurriculum = curriculum;
        candidateDb = databaseWithResolvedCurriculum(db, curriculum);
        candidate.curriculumId = curriculumIdentifierForCandidate(curriculum, curriculumId);
        candidate.name = String(payload.name ?? curriculum?.nome ?? candidate.name).trim();
      } else if (payload.name !== undefined) {
        candidate.name = String(payload.name ?? '').trim();
      }
      if (payload.opportunityId !== undefined) {
        candidate.opportunityId = String(payload.opportunityId ?? '').trim();
        if (!candidate.opportunityId || !db.opportunities.some((opportunity) => opportunity.id === candidate.opportunityId)) {
          sendError(response, 422, 'Selecione uma oportunidade valida.');
          return;
        }
      }
      if (payload.hourlyRate !== undefined) {
        candidate.hourlyRate = Number(payload.hourlyRate ?? 0);
      }
      if (payload.observation !== undefined) {
        candidate.observation = String(payload.observation ?? '').trim();
      }
      if (payload.approved !== undefined) {
        candidate.approved = isApprovedValue(payload.approved);
      }
      if (payload.stage && payload.stage !== candidate.stage) {
        moveCandidateStage(candidate, payload.stage);
        appendCandidateMovement(db, candidate, `Alterou etapa para ${candidate.stage}`, auth.user);
        if (candidate.stage === 'Reprovado') {
          candidate.rejectedAt = toISODate();
          candidate.rejectedBy = String(auth.user.name || auth.user.email || auth.user.id || '').trim();
          candidate.rejectionReason = String(payload.rejectionReason ?? '').trim();
          rejectCandidateAcrossOpportunity(db, candidate, auth.user, candidate.rejectionReason, candidate.rejectedAt);
        }
      }
      if (candidate.stage === 'Reprovado' && payload.rejectionReason !== undefined) candidate.rejectionReason = String(payload.rejectionReason ?? '').trim();
      if (payload.aderencia !== undefined) {
        candidate.aderencia = normalizeAderencia(payload.aderencia);
      }
      if (payload.notes !== undefined) {
        candidate.notes = String(payload.notes).trim();
      }
      if (!candidate.name) {
        sendError(response, 422, 'Informe o nome do candidato.');
        return;
      }
      if (candidate.stage === 'Aprovado') {
        candidate.approved = true;
      }
      candidate.updatedAt = toISODate();
      candidateDb.candidates = db.candidates;
      const updatedObservation = String(candidate.observation || '').trim();
      if (payload.observation !== undefined && updatedObservation && updatedObservation !== previousObservation) {
        const observationCurriculum = resolvedCurriculum || await resolveCandidateCurriculum(db, candidate.curriculumId);
        if (observationCurriculum) {
          appendCurriculumObservation(db, observationCurriculum, updatedObservation, auth.user, candidate.curriculumId);
        } else {
          appendRecordObservation(db, 'candidate', candidate.id, updatedObservation, auth.user);
        }
      }
      const placement = syncApprovedCandidatePlacement(candidate, candidateDb);

      await writeDatabaseCollections(db, ['candidates', 'selectedCandidates', 'allocateds', 'opportunities', 'candidateMovements', 'curriculumObservations', 'recordObservations']);
      const notification = previousStage !== 'Reprovado' && candidate.stage === 'Reprovado'
        ? await sendCandidateLifecycleEmail({
            db: candidateDb,
            record: candidate,
            type: 'rejected',
            persist: () => writeDatabaseCollections(db, ['candidates'])
          })
        : null;
      sendJson(response, 200, {
        ...enrichCandidate(candidate, candidateDb),
        placement,
        notification
      });
      return;
    }

    if (request.method === 'POST' && pathname === '/api/uploads') {
      await fs.mkdir(UPLOAD_DIR, { recursive: true });
      const filename = request.headers['x-file-name'];
      const safeName = String(filename || `curriculo-${Date.now()}.txt`)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const targetName = `${Date.now()}-${safeName || 'arquivo'}`;
      const targetPath = path.join(UPLOAD_DIR, targetName);
      const chunks = [];

      for await (const chunk of request) {
        chunks.push(chunk);
      }

      await fs.writeFile(targetPath, Buffer.concat(chunks));
      sendJson(response, 201, {
        filename: targetName,
        url: `/uploads/${targetName}`
      });
      return;
    }

    sendError(response, 404, 'Rota nao encontrada.');
  } catch (error) {
    const message = error.message || 'Erro interno.';
    const isValidationError = /invalida|invalido/.test(message);
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : (isValidationError ? 422 : 500);
    sendError(response, statusCode, message);
  }
}

const server = http.createServer((request, response) => {
  if (request.url?.startsWith('/api/')) {
    handleApi(request, response);
    return;
  }

  serveStatic(request, response);
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const localIntake = process.env.LOCAL_INTAKE_MODE === 'true';
  if (localIntake && (isProductionRuntime() || process.env.MONGODB_URL || process.env.MONGODB_URI || process.env.GRAPH_CLIENT_SECRET || process.env.SMTP_PASSWORD)) throw new Error('Piloto LOCAL não permite credenciais de integração ou ambiente de produção. Use npm run dev:intake.');
  if (localIntake) console.log('Atualização do piloto:', await intakeStore.upgradePending());
  if (!localIntake) await syncAllocatedConsultantUsersOnStartup();
  server.listen(PORT, localIntake ? '127.0.0.1' : undefined, () => {
    if (!localIntake) {
    startFormRequestReminderJob();
    startStatusReportReminderJob();
    startScheduledInboxEmailProcessingJob();
    startUnoBillingScheduler();
    startAllocatedRateScheduler();
    if(productionIntake){
      const tick=()=>runDttHourlyIfEnabled().catch(error=>console.error('Rotina DTT:',error.message));
      // Check due time each minute; inbox reads run every 15 minutes and pending reminders every 6 hours.
      tick(); setInterval(tick,60000).unref();
    }
    }
    console.log(`Gestão do Negócio Alcateia MVP em http://localhost:${PORT}`);
  });
}
