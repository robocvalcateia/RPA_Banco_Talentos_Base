import { repairUnicodeText } from './text-utils.js';

const pipeline = ['clients', 'opportunities', 'candidates', 'selectedCandidates'];
const timesheet = ['clients', 'allocateds', 'workHours', 'workHourClosures', 'timesheetProjects',
  'timesheetPeriods', 'workHourAudit', 'businessCalendar'];
const reports = ['clients', 'allocateds', 'statusReports', 'statusReportMessages'];

const viewCollections = {
  dashboard: [...pipeline, 'allocateds', 'faturamento', 'candidatePool'],
  opportunities: [...pipeline, 'contactClients', 'cvFilters'],
  opportunityIntake: [],
  clients: ['clients', 'contactClients', 'allocateds', 'opportunities'],
  billingReport: timesheet,
  workHours: timesheet,
  faturamento: ['clients', 'faturamento'],
  taxReformSimulator: [],
  allocationPrices: ['clients', 'allocateds', 'rateCards'],
  financeProjection: ['clients', 'faturamento', 'allocateds', 'businessCalendar', 'workHourClosures', 'timesheetPeriods'],
  forms: ['clients', 'formDefinitions', 'formRequests', 'formRequestObservations'],
  candidatePool: ['clients', 'candidatePool'],
  huntings: pipeline,
  rateCards: ['clients', 'rateCards'],
  statusReports: reports,
  statusReportParameters: ['clients', 'statusReportMessages'],
  statusReportManagement: reports,
  cvFilters: [...pipeline, 'cvFilters'],
  selectedCandidates: [...pipeline, 'cvFilters'],
  curriculums: ['curriculumObservations'],
  candidates: [...pipeline, 'cvFilters'],
  allocateds: [...pipeline, 'allocateds', 'candidatePool'],
  users: [],
  businessCalendar: ['clients', 'businessCalendar']
};

const consultantCollections = {
  dashboard: ['clients', 'allocateds'],
  billingReport: ['clients', 'allocateds', 'workHours', 'workHourClosures', 'timesheetProjects', 'timesheetPeriods'],
  statusReports: ['clients', 'allocateds', 'statusReports']
};

const catalogViews = new Set(['allocateds', 'candidatePool', 'candidates', 'cvFilters',
  'opportunities', 'selectedCandidates', 'huntings']);

export function workspaceBootstrapScope(view, consultant) {
  const collections = consultant ? consultantCollections : viewCollections;
  if (!Object.hasOwn(viewCollections, view)) return null;
  if (!Object.hasOwn(collections, view)) return { forbidden: true };

  return {
    collections: collections[view],
    catalog: !consultant && catalogViews.has(view),
    talent: view === 'curriculums'
  };
}

function normalizeSearchValue(value) {
  return repairUnicodeText(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function searchTerms(value) {
  return normalizeSearchValue(value).split(/[\s,;|/\\]+/).filter(Boolean);
}

function searchableText(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(searchableText).join(' ');
  if (typeof value === 'object') return Object.values(value).map(searchableText).join(' ');
  return String(value);
}

export function curriculumSearchMatcher(name, skills) {
  const names = searchTerms(name);
  const keywords = searchTerms(skills);
  return (curriculum) => {
    if (names.length) {
      const identity = normalizeSearchValue([
        curriculum.nome, curriculum.email, curriculum.telefone, curriculum.id,
        curriculum.id_controle, curriculum.mongoId, curriculum.linkedin
      ].filter(Boolean).join(' '));
      if (!names.every((term) => identity.includes(term))) return false;
    }
    if (!keywords.length) return true;
    const text = normalizeSearchValue(searchableText(curriculum));
    return keywords.every((term) => text.includes(term));
  };
}

export function curriculumCatalogEntry(curriculum) {
  return {
    id: curriculum.id,
    id_controle: curriculum.id_controle,
    mongoId: curriculum.mongoId,
    nome: curriculum.nome,
    email: curriculum.email,
    telefone: curriculum.telefone,
    linkedin: curriculum.linkedin,
    blackflag: curriculum.blackflag,
    blackflagObservation: curriculum.blackflagObservation
  };
}

export function curriculumListEntry(curriculum) {
  const fields = ['skills', 'conhecimento_tecnico', 'experiencia_profissional', 'cursos_certificacoes',
    'formacao_academica', 'cargo_alvo'];
  const summary = { ...curriculumCatalogEntry(curriculum) };
  for (const field of fields) summary[field] = String(curriculum[field] || '').slice(0, 2400);
  return summary;
}

export async function pageCurriculums(rows, { name = '', skills = '', page = 1, pageSize = 25 } = {}, project = curriculumListEntry) {
  const matches = curriculumSearchMatcher(name, skills);
  const items = [];
  let remaining = (page - 1) * pageSize;
  for await (const curriculum of rows) {
    if (!matches(curriculum)) continue;
    if (remaining > 0) {
      remaining -= 1;
      continue;
    }
    if (items.length === pageSize) return { items, page, hasNext: true };
    items.push(project(curriculum));
  }
  return { items, page, hasNext: false };
}
