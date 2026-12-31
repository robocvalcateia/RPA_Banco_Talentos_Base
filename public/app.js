const state = {
  clients: [],
  contactClients: [],
  opportunities: [],
  faturamento: [],
  formDefinitions: [],
  formRequests: [],
  formRequestObservations: [],
  cvFilters: [],
  selectedCandidates: [],
  curriculums: [],
  curriculumObservations: [],
  recordObservations: [],
  candidateMovements: [],
  curriculumTemplates: [],
  candidates: [],
  allocateds: [],
  workHours: [],
  workHourClosures: [],
  timesheetProjects: [],
  timesheetPeriods: [],
  workHourAudit: [],
  businessCalendar: [],
  rateCards: [],
  statusReports: [],
  statusReportMessages: [],
  statusReportMessagesFetched: false,
  candidatePool: [],
  users: [],
  currentUser: null,
  talentSource: 'local_json',
  talentStats: {},
  talentError: '',
  emailProcessing: null,
  stages: [],
  aderenciaOptions: [0, 25, 50, 75, 100],
  opportunityModels: ['Alocação', 'Hunting', 'Projeto', 'Consultoria'],
  opportunityStatuses: [],
  opportunityContractTypes: ['PJ', 'CLT'],
  opportunityWorkModels: ['Presencial', 'Híbrido', 'Remoto'],
  brazilUfs: [],
  opportunityFilter: { type: '', value: '', status: '', closingMonth: '' },
  faturamentoFilter: { monthYear: '' },
  faturamentoChartOffset: null,
  grossMarginChartOffset: null,
  dashboardMonth: '',
  dashboardModel: '',
  dashboardAnalyticsCsvUrl: '',
  dashboardAnalyticsMetric: '',
  activeView: 'dashboard',
  navigationHistory: [],
  activeFormsPanel: 'request',
  activeBillingReportPanel: 'query',
  activeStatusReportPanel: 'editor',
  activeCrmPanel: 'overview',
  statusReportDeepLink: null,
  statusReportDraft: null,
  statusReportPending: null,
  launcherReturnNodeId: 'root',
  activeLauncherNodeId: 'root',
  pendingWonOpportunitySave: null,
  taxReformSimulation: null,
  selectedCandidateFilter: { type: '', value: '' },
  clientListFilter: '',
  whatsappQueue: [],
  recordObservationTarget: null,
  allocatedFilter: { type: '', value: '', status: '' },
  workHourFilter: { allocatedId: '', clientId: '', dateFrom: '', dateTo: '' },
  billingReportFilter: { monthYear: '', clientId: '', allocatedId: '' },
  statusReportFilter: { clientId: '', allocatedId: '', statusLight: '', month: '', deliveryStatus: '' },
  selectedAllocatedIds: new Set(),
  huntingFilter: { type: '', value: '' },
  rateCardFilter: { clientId: '' },
  candidatePoolFilter: { clientId: '' },
  candidatePoolProfiles: ['Técnico', 'Funcional'],
  candidatePoolStatuses: ['Ativo', 'Inativo', 'Alocado'],
  candidatePoolSkillFields: [],
  curriculumSearch: { name: '', skills: '', hasSearched: false, items: [] },
  curriculumDetail: null,
  selectedCurriculumId: '',
  curriculumEditing: false,
  curriculumActiveTab: 'list',
  curriculumListScrollY: 0,
  cvReturnContext: null,
  selectedCvSearchResultKeys: new Set(),
  opportunityCandidateSearchResults: [],
  dttReconciliation: {
    loading: false,
    error: '',
    batchId: '',
    fileName: '',
    summary: null,
    rows: [],
    selectedKeys: new Set(),
    appliedKeys: new Set(),
    result: null
  },
  editing: {
    clientId: '',
    contactClientId: '',
    businessCalendarId: '',
    faturamentoId: '',
    opportunityId: '',
    cvFilterId: '',
    candidateId: '',
    allocatedId: '',
    rateCardId: '',
    statusReportId: '',
    statusReportMessageId: '',
    candidatePoolId: '',
    huntingId: '',
    userId: '',
    formDefinitionId: '',
    formRequestId: '',
    timesheetProjectId: '',
    workHourId: '',
    workHourFormId: '',
    selectingCandidateId: '',
    movingCandidateId: '',
    viewingOpportunityCandidatesId: '',
    searchingOpportunityCandidatesId: '',
    observingCurriculumId: ''
  },
  indicators: null
};

const recordObservationConfigs = [
  { form: '#clientForm', key: 'clientId', entityType: 'client' },
  { form: '#opportunityForm', key: 'opportunityId', entityType: 'opportunity' },
  { form: '#candidateForm', key: 'candidateId', entityType: 'candidate' },
  { form: '#allocatedForm', key: 'allocatedId', entityType: 'allocated' },
  { form: '#faturamentoForm', key: 'faturamentoId', entityType: 'faturamento' },
  { form: '#userForm', key: 'userId', entityType: 'user' },
  { form: '#cvFilterForm', key: 'cvFilterId', entityType: 'cvFilter' },
  { form: '#candidatePoolForm', key: 'candidatePoolId', entityType: 'candidatePool' },
  { form: '#huntingForm', key: 'huntingId', entityType: 'hunting' },
  { form: '#rateCardForm', key: 'rateCardId', entityType: 'rateCard' }
];

let initialRouteApplied = false;

const FATURAMENTO_DASHBOARD_CHART_SERIES = [
  { key: 'forecast', label: 'Previsto', color: '#ed7d31' },
  { key: 'realized', label: 'Realizado', color: '#70ad47' }
];

const GROSS_MARGIN_DASHBOARD_CHART_SERIES = [
  { key: 'grossMargin', label: 'Gross Margin', color: '#00b894' }
];
function setCvSearchInlineStatus(message, statusClass = '') {
  const element = $('#cvSearchInlineStatus');
  if (!element) return;

  element.textContent = message;
  element.className = `search-inline-status full ${statusClass}`.trim();
}
function readStorage(key) {
  try {
    if (!globalThis.localStorage) return '';
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStorage(key, value) {
  try {
    if (globalThis.localStorage) {
      localStorage.setItem(key, value);
    }
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
}

function removeStorage(key) {
  try {
    if (globalThis.localStorage) {
      localStorage.removeItem(key);
    }
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
}

function readStoredUser() {
  const rawUser = readStorage('talentos_user');
  if (!rawUser) return null;

  try {
    return JSON.parse(rawUser);
  } catch {
    removeStorage('talentos_user');
    removeStorage('talentos_token');
    return null;
  }
}

const session = {
  token: readStorage('talentos_token'),
  user: readStoredUser()
};

const loadedWorkspaceViews = new Set();
const workspaceRequests = new Map();
const workspaceDataKeys = [
  'clients', 'contactClients', 'opportunities', 'faturamento', 'formDefinitions', 'formRequests',
  'formRequestObservations', 'cvFilters', 'selectedCandidates', 'curriculums', 'curriculumObservations',
  'recordObservations', 'candidateMovements', 'curriculumTemplates', 'candidates', 'allocateds',
  'workHours', 'workHourClosures', 'timesheetProjects', 'timesheetPeriods', 'workHourAudit', 'businessCalendar',
  'rateCards', 'statusReports', 'statusReportMessages', 'candidatePool', 'users'
];
let workspaceGeneration = 0;
let curriculumDetailLoad = null;
let curriculumOpportunityRequest = 0;
let inboxStatusGeneration = 0;
let inboxPollTimer;
let inboxSubmitting = false;
let crmWorkspace;

function invalidateWorkspaceViews() {
  workspaceGeneration += 1;
  workspaceRequests.clear();
  loadedWorkspaceViews.clear();
}

function clearWorkspaceData() {
  invalidateWorkspaceViews();
  crmWorkspace?.reset();
  stopInboxStatusPolling();
  inboxSubmitting = false;
  for (const key of workspaceDataKeys) state[key] = [];
  state.currentUser = null;
  state.indicators = null;
  state.faturamentoChartOffset = null;
  state.grossMarginChartOffset = null;
  state.talentStats = {};
  state.emailProcessing = null;
  state.statusReportMessagesFetched = false;
  state.activeStatusReportPanel = 'editor';
  state.statusReportDeepLink = null;
  state.statusReportDraft = null;
  state.statusReportPending = null;
  state.editing.statusReportId = '';
  state.activeView = 'dashboard';
  state.activeCrmPanel = 'overview';
  state.navigationHistory = [];
  state.activeLauncherNodeId = 'root';
  state.curriculumSearch = { name: '', skills: '', hasSearched: false, items: [] };
  state.curriculumDetail = null;
  state.selectedCurriculumId = '';
  state.curriculumActiveTab = 'list';
  state.curriculumListScrollY = 0;
  state.curriculumEditing = false;
  state.cvReturnContext = null;
  state.opportunityCandidateSearchResults = [];
  initialRouteApplied = false;
  cancelCurriculumDetailLoad();
}

function loadWorkspaceView(viewId) {
  if (loadedWorkspaceViews.has(viewId)) return Promise.resolve(false);
  if (workspaceRequests.has(viewId)) return workspaceRequests.get(viewId);

  const token = session.token;
  const generation = workspaceGeneration;
  const path = viewId === 'dashboard' ? '/api/bootstrap' : `/api/bootstrap?view=${encodeURIComponent(viewId)}`;
  const pending = api(path).then((payload) => {
    if (session.token !== token || workspaceGeneration !== generation || state.activeView !== viewId) return false;
    Object.assign(state, payload);
    loadedWorkspaceViews.add(viewId);
    return true;
  }).finally(() => {
    if (workspaceRequests.get(viewId) === pending) workspaceRequests.delete(viewId);
  });
  workspaceRequests.set(viewId, pending);
  return pending;
}

function passwordResetTokenFromUrl() {
  return new URLSearchParams(window.location.search).get('reset') || '';
}

function applyInitialRoute() {
  if (initialRouteApplied) return;
  initialRouteApplied = true;

  const params = new URLSearchParams(window.location.search);
  const viewId = params.get('view');
  const formsPanel = params.get('panel');

  if (viewId === 'statusReports' && !isCurrentUserAdmin()) {
    const id = params.get('reportId') || '';
    const allocatedId = params.get('allocatedId') || '';
    const month = params.get('month') || '';
    if (id || allocatedId) state.statusReportDeepLink = { id, allocatedId, month };
  }

  if (isCurrentUserConsultant()) {
    if (viewId === 'billingReport' && (!formsPanel || formsPanel === 'entry') && canAccessView('billingReport')) {
      showView('billingReport', { panel: 'entry' });
    } else if (viewId === 'statusReports') {
      showView('statusReports', { panel: 'consultant' });
    } else {
      showView('dashboard');
    }
    return;
  }

  if (viewId === 'forms' && ['builder', 'request', 'requests', 'pending'].includes(formsPanel)) {
    state.activeFormsPanel = formsPanel === 'builder' && isCurrentUserAdmin() ? 'builder' : formsPanel;
  }

  if (viewId === 'billingReport' && ['query', 'entry', 'registrations'].includes(formsPanel)) {
    state.activeBillingReportPanel = formsPanel;
  }

  if (viewId === 'statusReports' && ['editor', 'consultant'].includes(formsPanel)) {
    state.activeStatusReportPanel = formsPanel;
  }

  if (viewId && viewTitles[viewId]) {
    rememberLauncherReturnForView(viewId, formsPanel);
    showView(viewId);
    if (viewId === 'curriculums' && params.get('curriculumId')) {
      window.setTimeout(() => openCurriculumFromLink(params.get('curriculumId')), 0);
    }
  }
}

const viewTitles = {
  opportunityIntake: 'Deals/Solicitações DTT',
  dashboard: 'Alcateia',
  clients: 'Clientes',
  billingReport: 'Billing Report',
  faturamento: 'Financeiro/Faturamento',
  taxReformSimulator: 'Financeiro/Simuladores / Reforma',
  allocationPrices: 'Financeiro/Preços / Alocações',
  financeProjection: 'Financeiro/Projeção',
  forms: 'Formulários',
  opportunities: 'Deals/Oportunidades',
  crm: 'Deals/CRM',
  candidatePool: 'Contratos/Bolsão de Candidatos',
  huntings: 'Contratos/Huntings',
  rateCards: 'Contratos/Rate Cards',
  statusReports: 'Contratos/Status Report',
  statusReportParameters: 'Contratos/Parâmetros Status',
  statusReportManagement: 'Contratos/Gestão dos Status',
  cvFilters: 'Deals/Filtro de CVs',
  selectedCandidates: 'Deals/Candidatos Selecionados',
  curriculums: 'Banco de Talentos',
  candidates: 'Deals/Candidatos Entrevistados',
  allocateds: 'Contratos/Alocados',
  workHours: 'Contratos/Horas Trabalhadas',
  users: 'Usuários',
  businessCalendar: 'Cadastros/Calendário',
};

const launcherFavoriteStorageKey = 'talentos_launcher_favorites';
const launcherRootId = 'root';
const defaultLauncherFavoriteIds = ['opportunities', 'curriculums', 'selectedCandidates', 'allocateds'];
const launcherNodes = {
  root: {
    label: 'Seções',
    eyebrow: 'Menu',
    description: 'Menu operacional',
    children: ['deals', 'contracts', 'finance', 'billingReports', 'formsSection', 'talents', 'admin', 'businessDashboard']
  },
  deals: {
    label: 'Deals',
    eyebrow: 'Seção',
    description: 'Oportunidades, CRM, candidatos e filtros de CV',
    children: ['opportunities', 'crm', 'cvFilters', 'dealCandidates']
  },
  dealCandidates: {
    label: 'Candidatos',
    eyebrow: 'Deals',
    description: 'Triagem, seleção, entrevista e vínculo com oportunidades',
    children: ['selectedCandidates', 'candidates']
  },
  contracts: {
    label: 'Contratos',
    eyebrow: 'Seção',
    description: 'Alocados, horas trabalhadas, status report, bolsão de candidatos, huntings e rate cards',
    children: ['allocateds', 'workHours', 'statusReports', 'statusReportParameters', 'statusReportManagement', 'candidatePool', 'huntings', 'rateCards']
  },
  finance: {
    label: 'Financeiro',
    eyebrow: 'Seção',
    description: 'Faturamento e controles financeiros',
    children: ['faturamento', 'taxReformSimulator', 'allocationPrices', 'financeProjection'],
    roles: ['Admin']
  },
  billingReports: {
    label: 'Billing Report',
    eyebrow: 'Seção',
    description: 'Relatórios de billing',
    children: ['billingReportQuery', 'billingReportEntry', 'billingReportRegistrations']
  },
  billingReportQuery: {
    label: 'Consultas / Relatórios',
    eyebrow: 'Billing Report',
    description: 'Consulta mensal, filtros e exportação',
    view: 'billingReport',
    panel: 'query'
  },
  billingReportEntry: {
    label: 'Apontamento',
    eyebrow: 'Billing Report',
    description: 'Registro de horas por consultor ativo',
    view: 'billingReport',
    panel: 'entry'
  },
  billingReportRegistrations: {
    label: 'Cadastros',
    eyebrow: 'Billing Report',
    description: 'Projetos disponíveis para apontamento',
    view: 'billingReport',
    panel: 'registrations'
  },
  formsSection: {
    label: 'Formulários',
    eyebrow: 'Seção',
    description: 'Requisições, workflows e aprovações',
    children: ['formBuilder', 'formRequest', 'formPendingRequests']
  },
  talents: {
    label: 'Banco de Talentos',
    eyebrow: 'Seção',
    description: 'Currículos, busca e manutenção da base',
    children: ['curriculums']
  },
  admin: {
    label: 'Cadastros',
    eyebrow: 'Seção',
    description: 'Clientes, usuários e apoio operacional',
    children: ['clients', 'users', 'businessCalendar']
  },
  opportunities: {
    label: 'Oportunidades',
    eyebrow: 'Deals',
    description: 'Pipeline, status, responsáveis e fechamento',
    view: 'opportunities'
  },
  crm: {
    label: 'CRM',
    eyebrow: 'Deals',
    description: 'Carteira comercial, contatos e funil de vendas',
    view: 'crm'
  },
  candidatePool: {
    label: 'Bolsão de Candidatos',
    eyebrow: 'Contratos',
    description: 'Disponíveis por cliente, perfil e skills',
    view: 'candidatePool'
  },
  cvFilters: {
    label: 'Filtro de CVs',
    eyebrow: 'Deals',
    description: 'Critérios de busca e resultados filtrados',
    view: 'cvFilters'
  },
  selectedCandidates: {
    label: 'Candidatos Selecionados',
    eyebrow: 'Pipeline',
    description: 'Lista curta, envio e avanço para entrevista',
    view: 'selectedCandidates'
  },
  candidates: {
    label: 'Candidatos Entrevistados',
    eyebrow: 'Deals',
    description: 'Etapas, aderência, aprovação e alocação',
    view: 'candidates'
  },
  faturamento: {
    label: 'Faturamento',
    eyebrow: 'Financeiro',
    description: 'Previsto, realizado e evolução mensal',
    view: 'faturamento',
    roles: ['Admin']
  },
  taxReformSimulator: {
    label: 'Simuladores / Reforma',
    eyebrow: 'Financeiro',
    description: 'Composição de preço, transição 2026-2033 e margem efetiva',
    view: 'taxReformSimulator',
    roles: ['Admin']
  },
  allocationPrices: {
    label: 'Preços / Alocações',
    eyebrow: 'Financeiro',
    description: 'Valor compra, valor venda, razão e resultado',
    view: 'allocationPrices',
    roles: ['Admin']
  },
  financeProjection: {
    label: 'Projeção',
    eyebrow: 'Financeiro',
    description: 'Alocados ativos, custo operacional e venda projetada',
    view: 'financeProjection',
    roles: ['Admin']
  },
  formBuilder: {
    label: 'Criar novo formulário',
    eyebrow: 'Admin',
    description: 'Campos, workflow de aprovação e destinatários',
    view: 'forms',
    panel: 'builder',
    roles: ['Admin']
  },
  formRequest: {
    label: 'Fazer requisição',
    eyebrow: 'Formulários',
    description: 'Abrir uma nova solicitação e acompanhar aprovações',
    view: 'forms',
    panel: 'request'
  },
  formPendingRequests: {
    label: 'Requisições Pendentes',
    eyebrow: 'Formulários',
    description: 'Itens aguardando minha ação, SLA e consulta dos anexos',
    view: 'forms',
    panel: 'pending'
  },
  allocateds: {
    label: 'Alocados',
    eyebrow: 'Contratos',
    description: 'Contratos ativos, documentos e exportação',
    view: 'allocateds'
  },
  workHours: {
    label: 'Horas Trabalhadas',
    eyebrow: 'Contratos',
    description: 'Apontamento mensal, fechamento e exportação',
    view: 'workHours'
  },
  huntings: {
    label: 'Huntings',
    eyebrow: 'Contratos',
    description: 'Processos contratados por vaga fechada',
    view: 'huntings'
  },
  rateCards: {
    label: 'Rate Cards',
    eyebrow: 'Contratos',
    description: 'Tabelas comerciais por cliente',
    view: 'rateCards'
  },
  statusReports: {
    label: 'Status Report',
    eyebrow: 'Contratos',
    description: 'One page executivo por cliente, consultor, farol e pontos de atenção',
    view: 'statusReports'
  },
  statusReportParameters: {
    label: 'Parâmetros Status',
    eyebrow: 'Contratos',
    description: 'Mensagens, destinatários e disparo manual do link',
    view: 'statusReportParameters',
    roles: ['Admin']
  },
  statusReportManagement: {
    label: 'Gestão dos Status',
    eyebrow: 'Contratos',
    description: 'Consulta de e-mails enviados, pendências e entregas',
    view: 'statusReportManagement',
    roles: ['Admin']
  },
  curriculums: {
    label: 'Banco de Talentos',
    eyebrow: 'Talentos',
    description: 'Busca, edição e documentos de currículos',
    view: 'curriculums'
  },
  clients: {
    label: 'Clientes',
    eyebrow: 'Cadastros',
    description: 'Clientes, contatos e relacionamento',
    view: 'clients'
  },
  users: {
    label: 'Usuários',
    eyebrow: 'Admin',
    description: 'Acessos, perfis e recuperação de senha',
    view: 'users'
  },
  businessCalendar: {
    label: 'Feriados',
    eyebrow: 'Cadastros',
    description: 'Dias e horários sem expediente por cliente',
    view: 'businessCalendar',
    roles: ['Admin']
  },
  businessDashboard: {
    label: 'Dashboard',
    eyebrow: 'Indicadores',
    description: 'Indicadores e acompanhamento do negócio',
    action: 'dashboard'
  }
};

const defaultCandidatePoolSkillFields = [
  ['protheusFinanceiro', 'Protheus Financeiro'],
  ['protheusFiscal', 'Protheus Fiscal'],
  ['protheusContabil', 'Protheus Contábil'],
  ['protheusCompras', 'Protheus Compras'],
  ['protheusEstoque', 'Protheus Estoque'],
  ['protheusFaturamento', 'Protheus Faturamento'],
  ['protheusPcp', 'Protheus PCP'],
  ['protheusRh', 'Protheus RH'],
  ['rmFolha', 'RM Folha'],
  ['rmPonto', 'RM Ponto'],
  ['rmContabil', 'RM Contábil'],
  ['rmFiscal', 'RM Fiscal'],
  ['rmFinanceiro', 'RM Financeiro'],
  ['rmEducacional', 'RM Educacional'],
  ['datasulManufatura', 'Datasul Manufatura'],
  ['datasulPcp', 'Datasul PCP'],
  ['datasulWms', 'Datasul WMS'],
  ['datasulCq', 'Datasul CQ'],
  ['fluigBpm', 'Fluig BPM'],
  ['fluigEcm', 'Fluig ECM'],
  ['fluigFormularios', 'Fluig Formulários'],
  ['fluigIntegracoes', 'Fluig Integrações'],
  ['tecnicoAdvpl', 'Técnico ADVPL'],
  ['scrumMaster', 'Scrum Master']
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .trim();
}

function parseCurrencyInput(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const normalized = raw
    .replace(/[^\d,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const number = Number(normalized);
  return Number.isFinite(number) ? number : 0;
}

function formatCurrencyInput(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function bindCurrencyInputs(root = document) {
  $$('.currency-input', root).forEach((input) => {
    if (input.dataset.currencyBound === 'true') return;
    input.dataset.currencyBound = 'true';
    input.addEventListener('focus', () => {
      const numericValue = parseCurrencyInput(input.value);
      input.value = numericValue ? String(numericValue).replace('.', ',') : '';
    });
    input.addEventListener('blur', () => {
      input.value = formatCurrencyInput(parseCurrencyInput(input.value));
    });
  });
}

function currentUserRole() {
  return String(state.currentUser?.role || session.user?.role || 'Gestão').trim();
}

function isCurrentUserAdmin() {
  return currentUserRole().toLowerCase() === 'admin';
}

function isCurrentUserConsultant() {
  return currentUserRole().toLowerCase() === 'consultor';
}

function currentUserEmail() {
  return String(state.currentUser?.email || session.user?.email || '').trim().toLowerCase();
}

function currentUserNameKey() {
  return normalizeText(state.currentUser?.name || session.user?.name || '');
}

function currentUserOwnsOpportunity(opportunity) {
  const owner = normalizeText(opportunity?.owner || '');
  return Boolean(owner && owner === currentUserNameKey());
}

function updateOpportunityClaimButton(opportunity = null) {
  const button = $('#opportunityClaimButton');
  if (!button) return;
  const canClaim = Boolean(opportunity?.id) && !currentUserOwnsOpportunity(opportunity);
  button.disabled = !canClaim;
  button.title = canClaim
    ? 'Transferir esta oportunidade para sua responsabilidade.'
    : 'Esta oportunidade já está sob sua responsabilidade.';
}

function activeAllocatedsForCurrentUser() {
  const email = currentUserEmail();
  const name = currentUserNameKey();
  return state.allocateds.filter((allocated) => {
    if (allocated.active !== true) return false;
    const allocatedEmail = String(allocated.consultantEmail || '').trim().toLowerCase();
    if (email && allocatedEmail) return allocatedEmail === email;
    return name && normalizeText(allocated.consultant || '') === name;
  });
}

function canCurrentUserAccessWorkHours() {
  return isCurrentUserAdmin() || workHourAllocatedOptions().length > 0;
}

function canCurrentUserAccessStatusReports() {
  return isCurrentUserAdmin() || activeAllocatedsForCurrentUser().length > 0;
}

function canAccessLauncherNode(node) {
  if (isCurrentUserConsultant()) {
    return node === launcherNodes.statusReports || node?.panel === 'consultant'
      || (node === launcherNodes.billingReportEntry && canCurrentUserAccessWorkHours());
  }
  if (node?.roles?.length) {
    const role = currentUserRole().toLowerCase();
    if (!node.roles.some((allowedRole) => String(allowedRole).toLowerCase() === role)) return false;
  }
  if (node?.view === 'statusReports') return canCurrentUserAccessStatusReports();
  if (node?.view === 'workHours') return canCurrentUserAccessWorkHours();
  if (node?.view === 'billingReport' || node === launcherNodes.billingReports) return canCurrentUserAccessWorkHours();
  if (!node?.roles?.length) return true;
  const role = currentUserRole().toLowerCase();
  return node.roles.some((allowedRole) => String(allowedRole).toLowerCase() === role);
}

function canAccessView(viewId) {
  if (isCurrentUserConsultant()) {
    return viewId === 'dashboard' || viewId === 'statusReports'
      || (viewId === 'billingReport' && canCurrentUserAccessWorkHours());
  }
  if (viewId === 'faturamento') return isCurrentUserAdmin();
  if (viewId === 'taxReformSimulator') return isCurrentUserAdmin();
  if (viewId === 'allocationPrices') return isCurrentUserAdmin();
  if (viewId === 'financeProjection') return isCurrentUserAdmin();
  if (viewId === 'businessCalendar') return isCurrentUserAdmin();
  if (viewId === 'statusReportParameters') return isCurrentUserAdmin();
  if (viewId === 'statusReportManagement') return isCurrentUserAdmin();
  if (viewId === 'billingReport') return canCurrentUserAccessWorkHours();
  if (viewId === 'workHours') return canCurrentUserAccessWorkHours();
  if (viewId === 'statusReports') return canCurrentUserAccessStatusReports();
  return true;
}

function applyRoleVisibility() {
  $$('[data-admin-only]').forEach((element) => { element.hidden = !isCurrentUserAdmin(); });
  if (isCurrentUserConsultant()) {
    $$('[data-view], [data-nav-group]').forEach((element) => {
      const viewId = element.dataset.view;
      const statusPanel = element.dataset.statusPanel || '';
      const billingEntry = viewId === 'billingReport' && element.dataset.billingPanel === 'entry'
        && canCurrentUserAccessWorkHours();
      element.hidden = !((viewId === 'statusReports' && !statusPanel) || billingEntry);
    });
    $$('[data-view="statusReports"]').forEach((element) => {
      element.hidden = Boolean(element.dataset.statusPanel);
    });
    return;
  }
  $$('[data-admin-only]').forEach((element) => {
    element.hidden = !isCurrentUserAdmin();
  });
  $$('[data-nav-group="finance"], [data-view="faturamento"]').forEach((element) => {
    element.hidden = !isCurrentUserAdmin();
  });
  $$('[data-view="taxReformSimulator"]').forEach((element) => {
    element.hidden = !isCurrentUserAdmin();
  });
  $$('[data-view="allocationPrices"]').forEach((element) => {
    element.hidden = !isCurrentUserAdmin();
  });
  $$('[data-view="financeProjection"]').forEach((element) => {
    element.hidden = !isCurrentUserAdmin();
  });
  $$('[data-nav-group="billingReport"], [data-view="billingReport"]').forEach((element) => {
    element.hidden = !canCurrentUserAccessWorkHours();
  });
  $$('[data-view="workHours"]').forEach((element) => {
    element.hidden = !canCurrentUserAccessWorkHours();
  });
}

const fallbackCitiesByUf = {
  AC: ['Rio Branco'],
  AL: ['Maceió'],
  AP: ['Macapá'],
  AM: ['Manaus'],
  BA: ['Salvador', 'Feira de Santana'],
  CE: ['Fortaleza'],
  DF: ['Brasília'],
  ES: ['Vitória', 'Vila Velha'],
  GO: ['Goiânia', 'Aparecida de Goiânia'],
  MA: ['São Luís'],
  MT: ['Cuiabá'],
  MS: ['Campo Grande'],
  MG: ['Belo Horizonte', 'Uberlândia', 'Contagem'],
  PA: ['Belém'],
  PB: ['João Pessoa'],
  PR: ['Curitiba', 'Londrina'],
  PE: ['Recife'],
  PI: ['Teresina'],
  RJ: ['Rio de Janeiro', 'Niterói'],
  RN: ['Natal'],
  RS: ['Porto Alegre', 'Caxias do Sul'],
  RO: ['Porto Velho'],
  RR: ['Boa Vista'],
  SC: ['Florianópolis', 'Joinville'],
  SP: ['São Paulo', 'Campinas', 'Santos', 'Barueri'],
  SE: ['Aracaju'],
  TO: ['Palmas']
};

function repairEncodingArtifacts(value) {
  let text = String(value ?? '');
  if (!text) return text;

  const artifactScore = (candidate) => (
    ((candidate.match(/[ÃÂ�]/g) || []).length * 3)
    + ((candidate.match(/(?:â€|â€“|â€”|â€¢|ï¿½)/g) || []).length * 3)
    + ((candidate.match(/\?\?(?:o|a|es|ao|oes|cao)/gi) || []).length * 2)
  );

  const decodeLatin1AsUtf8 = (candidate) => {
    if (!/[ÃÂâï]/.test(candidate)) return candidate;
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(
        Uint8Array.from(Array.from(candidate, (char) => char.charCodeAt(0) & 0xff))
      );
    } catch {
      return candidate;
    }
  };

  for (let index = 0; index < 3; index += 1) {
    const decoded = decodeLatin1AsUtf8(text);
    if (decoded === text || artifactScore(decoded) >= artifactScore(text)) break;
    text = decoded;
  }

  const repairs = [
    [/\bFormul\?rios\b/g, 'Formulários'],
    [/\bformul\?rios\b/g, 'formulários'],
    [/\bUsu\?rios\b/g, 'Usuários'],
    [/\busu\?rios\b/g, 'usuários'],
    [/\bCurr\?culo\b/g, 'Currículo'],
    [/\bcurr\?culo\b/g, 'currículo'],
    [/\bCurr\?culos\b/g, 'Currículos'],
    [/\bcurr\?culos\b/g, 'currículos'],
    [/\bIngl\?s\b/g, 'Inglês'],
    [/\bingl\?s\b/g, 'inglês'],
    [/\bN\?vel\b/g, 'Nível'],
    [/\bn\?vel\b/g, 'nível'],
    [/\bT\?cnico\b/g, 'Técnico'],
    [/\bt\?cnico\b/g, 'técnico'],
    [/\bGest\?\?o\b/g, 'Gestão'],
    [/\bgest\?\?o\b/g, 'gestão'],
    [/\bS\?\?o\b/g, 'São'],
    [/\bs\?\?o\b/g, 'são'],
    [/\bS\?o\b/g, 'São'],
    [/\bs\?o\b/g, 'são'],
    [/\bN\?\?o\b/g, 'Não'],
    [/\bn\?\?o\b/g, 'não'],
    [/\bN\?o\b/g, 'Não'],
    [/\bn\?o\b/g, 'não'],
    [/\bJo\?\?o\b/g, 'João'],
    [/\bjo\?\?o\b/g, 'joão'],
    [/\bJo\?o\b/g, 'João'],
    [/\bjo\?o\b/g, 'joão'],
    [/\bM\?\?s\b/g, 'Mês'],
    [/\bm\?\?s\b/g, 'mês'],
    [/\bM\?s\b/g, 'Mês'],
    [/\bm\?s\b/g, 'mês'],
    [/\bV\?nculo\b/g, 'Vínculo'],
    [/\bv\?nculo\b/g, 'vínculo'],
    [/\bposs\?vel\b/g, 'possível'],
    [/\bPoss\?vel\b/g, 'Possível'],
    [/\bManuten\?\?o\b/g, 'Manutenção'],
    [/\bmanuten\?\?o\b/g, 'manutenção'],
    [/\bOp\?\?o\b/g, 'Opção'],
    [/\bop\?\?o\b/g, 'opção'],
    [/([Aa])\?\?es/g, '$1ções'],
    [/([Ee])\?\?es/g, '$1ções'],
    [/([Ii])\?\?es/g, '$1ções'],
    [/([Oo])\?\?es/g, '$1ções'],
    [/([Uu])\?\?es/g, '$1ções'],
    [/([Aa])\?\?o/g, '$1ção'],
    [/([Ee])\?\?o/g, '$1ção'],
    [/([Ii])\?\?o/g, '$1ção'],
    [/([Oo])\?\?o/g, '$1ção'],
    [/([Uu])\?\?o/g, '$1ção']
  ];

  text = text
    .replace(/_x000D_/gi, '\n')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ');

  for (const [pattern, replacement] of repairs) {
    text = text.replace(pattern, replacement);
  }

  return text.normalize('NFC');
}

function sanitizeApiPayload(value) {
  if (typeof value === 'string') return repairEncodingArtifacts(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeApiPayload(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitizeApiPayload(item)]));
  }
  return value;
}

function isFormDataBody(body) {
  return typeof FormData !== 'undefined'
    && (body instanceof FormData || Object.prototype.toString.call(body) === '[object FormData]');
}

async function api(path, options = {}) {
  const isFormData = isFormDataBody(options.body);
  const headers = {
    ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
    ...(options.headers ?? {})
  };
  if (!isFormData && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (isFormData) {
    delete headers['Content-Type'];
    delete headers['content-type'];
  }
  const { headers: _ignoredHeaders, ...requestOptions } = options;
  let response;
  try {
    response = await fetch(path, { ...requestOptions, headers });
  } catch (cause) {
    const writing = !['GET', 'HEAD'].includes(String(options.method || 'GET').toUpperCase());
    throw Object.assign(new Error(writing
      ? 'A conexão foi interrompida. A gravação pode ter sido concluída; atualize a solicitação antes de tentar novamente.'
      : 'Não foi possível conectar ao sistema. Verifique a conexão e tente atualizar novamente.'), { cause, uncertain: writing, path });
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 || payload?.code === 'USER_INACTIVE') {
      clearSession();
      showLogin();
    }
    if (response.status === 403 && payload?.error?.includes('senha')) {
      showPasswordChange();
    }
    const fallback = response.status === 401
      ? 'Sua sessão expirou. Entre novamente para continuar.'
      : response.status === 409
        ? 'A solicitação mudou em outra tela. Atualize antes de continuar.'
        : response.status >= 500
          ? `O servidor ficou indisponível (HTTP ${response.status}). Atualize a solicitação para conferir o resultado antes de repetir a ação.`
          : `Não foi possível concluir a ação (HTTP ${response.status}).`;
    throw Object.assign(new Error(repairEncodingArtifacts(payload?.error || fallback)), { status: response.status, path, uncertain: response.status >= 500 && !['GET','HEAD'].includes(String(options.method || 'GET').toUpperCase()) });
  }
  if (payload === null) throw Object.assign(new Error('O sistema devolveu uma resposta incompleta. Atualize a solicitação para conferir o resultado.'), { status: response.status, path });
  return sanitizeApiPayload(payload);
}


async function apiDownload(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
      ...(options.headers ?? {})
    },
    ...options
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || 'Não foi possível baixar o arquivo.');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  let filename = match?.[1] || 'curriculo.docx';
  const encodedFilename = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encodedFilename) {
    try { filename = decodeURIComponent(encodedFilename); } catch {}
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function toast(message) {
  const element = $('#toast');
  element.textContent = repairEncodingArtifacts(message);
  element.classList.add('visible');
  window.setTimeout(() => element.classList.remove('visible'), 2800);
}

function setAuthMessage(selector, message = '') {
  const element = $(selector);
  if (element) {
    element.textContent = message;
  }
}

function formPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function refresh() {
  const opening = !state.indicators;
  const viewId = opening ? 'dashboard' : state.activeView;
  invalidateWorkspaceViews();
  if (!await loadWorkspaceView(viewId)) return;
  if (opening && isCurrentUserConsultant()) {
    state.activeStatusReportPanel = 'consultant';
  }
  render();
  showApp();
  if (opening) applyInitialRoute();
}

function upsertStateItem(collectionName, item) {
  const collection = state[collectionName];
  if (!Array.isArray(collection) || !item?.id) return;

  const currentIndex = collection.findIndex((current) => current.id === item.id);
  if (currentIndex >= 0) {
    collection[currentIndex] = item;
  } else {
    collection.push(item);
  }
}

function removeStateItem(collectionName, itemId) {
  const collection = state[collectionName];
  if (!Array.isArray(collection) || !itemId) return;

  state[collectionName] = collection.filter((item) => item.id !== itemId);
}

function setSession(token, user) {
  if (session.token !== token) clearWorkspaceData();
  session.token = token;
  session.user = user;
  writeStorage('talentos_token', token);
  writeStorage('talentos_user', JSON.stringify(user));
}

function updateSessionUser(user) {
  session.user = user;
  writeStorage('talentos_user', JSON.stringify(user));
}

function clearSession() {
  session.token = '';
  session.user = null;
  clearWorkspaceData();
  removeStorage('talentos_token');
  removeStorage('talentos_user');
}

function showLogin() {
  document.body.classList.add('auth-locked');
  $('#authScreen').classList.remove('hidden');
  $('#passwordRecoverScreen')?.classList.add('hidden');
  $('#passwordChangeScreen').classList.add('hidden');
  $('#passwordResetScreen')?.classList.add('hidden');
}

function showPasswordChange() {
  document.body.classList.add('auth-locked');
  $('#authScreen').classList.add('hidden');
  $('#passwordRecoverScreen')?.classList.add('hidden');
  $('#passwordChangeScreen').classList.remove('hidden');
  $('#passwordResetScreen')?.classList.add('hidden');
}

function showPasswordRecover() {
  document.body.classList.add('auth-locked');
  $('#authScreen').classList.add('hidden');
  $('#passwordRecoverScreen')?.classList.remove('hidden');
  $('#passwordChangeScreen').classList.add('hidden');
  $('#passwordResetScreen')?.classList.add('hidden');
}

function showPasswordReset() {
  document.body.classList.add('auth-locked');
  $('#authScreen').classList.add('hidden');
  $('#passwordRecoverScreen')?.classList.add('hidden');
  $('#passwordChangeScreen').classList.add('hidden');
  $('#passwordResetScreen')?.classList.remove('hidden');
}

function showApp() {
  document.body.classList.remove('auth-locked');
  $('#authScreen').classList.add('hidden');
  $('#passwordRecoverScreen')?.classList.add('hidden');
  $('#passwordChangeScreen').classList.add('hidden');
  $('#passwordResetScreen')?.classList.add('hidden');
  $('#currentUserLabel').textContent = `${state.currentUser?.name ?? session.user?.name ?? 'Usuário'} · ${state.currentUser?.role ?? session.user?.role ?? 'Admin'}`;
  applyRoleVisibility();
}

function opportunityLabel(opportunity) {
  return [opportunity.opportunityCode, opportunity.opportunity].filter(Boolean).join(' - ');
}

function byOpportunityCode(first, second) {
  return String(first.opportunityCode || first.opportunity).localeCompare(String(second.opportunityCode || second.opportunity), 'pt-BR', {
    numeric: true,
    sensitivity: 'base'
  });
}

function curriculumLabel(curriculum) {
  return [curriculum.id_controle, curriculum.nome].filter(Boolean).join(' - ');
}

function byCurriculumControl(first, second) {
  return String(first.id_controle || first.nome).localeCompare(String(second.id_controle || second.nome), 'pt-BR', {
    numeric: true,
    sensitivity: 'base'
  });
}


function normalizeSearchValue(value) {
  return repairEncodingArtifacts(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase();
}

function splitSearchTerms(value) {
  return [...new Set(normalizeSearchValue(value)
    .split(/[\s,;|/\\]+/)
    .map((term) => term.trim())
    .filter(Boolean))];
}

function splitRawSearchTerms(value) {
  return String(value ?? '')
    .split(/[\s,;|/]+/)
    .map((term) => term.trim())
    .filter(Boolean);
}

function escapeHtml(value) {
  return repairEncodingArtifacts(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightSearchTerms(value, query) {
  const text = String(value ?? '');
  const terms = [...new Set(splitRawSearchTerms(query))]
    .filter((term) => term.length >= 2)
    .sort((a, b) => b.length - a.length);

  if (!text || !terms.length) return escapeHtml(text);

  const expression = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'gi');
  let output = '';
  let lastIndex = 0;
  for (const match of text.matchAll(expression)) {
    output += escapeHtml(text.slice(lastIndex, match.index));
    output += `<mark class="search-highlight">${escapeHtml(match[0])}</mark>`;
    lastIndex = match.index + match[0].length;
  }
  output += escapeHtml(text.slice(lastIndex));
  return output;
}

function formatCurriculumDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return date.toLocaleDateString('pt-BR');
}

function renderOptions() {
  const emptyOption = '<option value="">Selecione</option>';
  const clientOptions = emptyOption + state.clients.map((client) => `<option value="${client.id}">${client.customerName}</option>`).join('');
  const openOpportunityOptions = emptyOption + openOpportunitiesForCurriculumSelection()
    .map((opportunity) => `<option value="${escapeHtml(opportunity.id)}">${escapeHtml(opportunityLabel(opportunity))}</option>`)
    .join('');
  const statusOptions = emptyOption + state.opportunityStatuses.map((status) => `<option>${status}</option>`).join('');
  const modelOptions = emptyOption + state.opportunityModels.map((model) => `<option>${model}</option>`).join('');
  const contractTypeOptions = emptyOption + state.opportunityContractTypes.map((type) => `<option>${type}</option>`).join('');
  const workModelOptions = emptyOption + state.opportunityWorkModels.map((model) => `<option>${model}</option>`).join('');
  const candidatePoolStatusOptions = (state.candidatePoolStatuses?.length ? state.candidatePoolStatuses : ['Ativo', 'Inativo', 'Alocado'])
    .map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`)
    .join('');
  const stageOptions = emptyOption + state.stages.map((stage) => `<option>${stage}</option>`).join('');
  const aderenciaOptions = emptyOption + state.aderenciaOptions.map((value) => `<option value="${value}">${value}</option>`).join('');
  const userOptions = emptyOption + state.users
    .filter((user) => String(user.role || '').trim().toLowerCase() === 'admin')
    .sort((first, second) => first.name.localeCompare(second.name, 'pt-BR', { sensitivity: 'base' }))
    .map((user) => `<option value="${escapeHtml(user.name)}">${escapeHtml(user.name)}</option>`)
    .join('');
  const ufOptions = emptyOption + (state.brazilUfs?.length ? state.brazilUfs : Object.keys(fallbackCitiesByUf)).map((uf) => `<option value="${uf}">${uf}</option>`).join('');
  const curriculumOptions = emptyOption + state.curriculums
    .slice()
    .sort(byCurriculumControl)
    .map((curriculum) => `<option value="${curriculum.id}">${curriculumLabel(curriculum)}</option>`)
    .join('');
  const curriculumNameOptions = state.curriculums
    .slice()
    .sort((first, second) => String(first.nome || '').localeCompare(String(second.nome || ''), 'pt-BR', { sensitivity: 'base' }))
    .map((curriculum) => `<option value="${escapeHtml(curriculum.nome || '')}"></option>`)
    .join('');

  $$('select[name="clientId"]').forEach((select) => {
    const currentValue = select.value;
    select.innerHTML = clientOptions;
    if (currentValue && [...select.options].some((option) => option.value === currentValue)) {
      select.value = currentValue;
    }
  });
  $$('select[name="opportunityId"]').forEach((select) => {
    const currentValue = select.value;
    select.innerHTML = openOpportunityOptions;
    if (currentValue && [...select.options].some((option) => option.value === currentValue)) {
      select.value = currentValue;
    }
  });
  $$('select[name="curriculumId"]').forEach((select) => {
    const currentValue = select.value;
    select.innerHTML = curriculumOptions;
    if (currentValue) select.value = currentValue;
  });
  const candidatePoolNameOptions = $('#candidatePoolNameOptions');
  if (candidatePoolNameOptions) {
    candidatePoolNameOptions.innerHTML = curriculumNameOptions;
  }
  $$('select[name="status"]:not(#timesheetPeriodStatus)').forEach((select) => {
    select.innerHTML = statusOptions;
  });
  $$('select[name="model"]').forEach((select) => {
    if (select.closest('#opportunityIntake')) return;
    select.innerHTML = modelOptions;
  });
  $$('select[name="contractType"]').forEach((select) => {
    if (select.closest('#opportunityIntake')) return;
    select.innerHTML = contractTypeOptions;
  });
  $$('select[name="workModel"]').forEach((select) => {
    if (select.closest('#opportunityIntake')) return;
    select.innerHTML = workModelOptions;
  });
  $$('select[name="owner"]').forEach((select) => {
    const currentValue = select.value;
    select.innerHTML = userOptions;
    if (currentValue && [...select.options].some((option) => option.value === currentValue)) {
      select.value = currentValue;
    }
  });
  $$('select[name="stage"]').forEach((select) => {
    select.innerHTML = stageOptions;
  });
  const candidatePoolStatusSelect = $('#candidatePoolForm select[name="status"]');
  if (candidatePoolStatusSelect) {
    const currentValue = candidatePoolStatusSelect.value || 'Ativo';
    candidatePoolStatusSelect.innerHTML = candidatePoolStatusOptions;
    candidatePoolStatusSelect.value = [...candidatePoolStatusSelect.options].some((option) => option.value === currentValue)
      ? currentValue
      : 'Ativo';
  }
  $$('select[name="aderencia"]').forEach((select) => {
    select.innerHTML = aderenciaOptions;
  });
  $$('select[name="state"]').forEach((select) => {
    const currentValue = select.value;
    select.innerHTML = ufOptions;
    select.value = currentValue;
  });

  updateOpportunityContactOptions();
}

function contactClientLabel(contact) {
  return [contact.name, contact.area, contact.role].filter(Boolean).join(' - ') || contact.id;
}

function contactById(contactId) {
  return state.contactClients.find((contact) => contact.id === contactId) || null;
}

function contactsForClient(clientId) {
  return state.contactClients
    .filter((contact) => contact.clientId === clientId)
    .sort((first, second) => String(first.name || '').localeCompare(String(second.name || ''), 'pt-BR', { sensitivity: 'base' }));
}

function contactTreeRows(contacts = []) {
  const byParent = new Map();
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  const rows = [];
  const visited = new Set();

  contacts.forEach((contact) => {
    const parentId = byId.has(contact.parentContactId) ? contact.parentContactId : '';
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(contact);
  });

  const visit = (contact, level) => {
    if (!contact || visited.has(contact.id)) return;
    visited.add(contact.id);
    rows.push({ contact, level: Math.min(level, 5) });
    (byParent.get(contact.id) || []).forEach((child) => visit(child, level + 1));
  };

  (byParent.get('') || []).forEach((contact) => visit(contact, 1));
  contacts.forEach((contact) => visit(contact, 1));
  return rows;
}

function contactManagerName(contact) {
  const manager = contactById(contact?.parentContactId);
  return manager && manager.clientId === contact?.clientId ? manager.name : '';
}

function clientManagerName(client) {
  const manager = contactById(client?.managerContactId);
  return manager && manager.clientId === client?.id ? manager.name : '';
}

function updateClientOrgChartOptions() {
  const orgSelect = $('#clientOrgChartSelect');
  const csvSelect = $('#clientCsvSelect');
  const listFilter = $('#clientListFilter');
  if (!orgSelect && !csvSelect && !listFilter) return;

  const options = state.clients
    .slice()
    .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
    .map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName)}</option>`)
    .join('');
  if (orgSelect) {
    const current = orgSelect.value || state.editing.clientId || '';
    orgSelect.innerHTML = '<option value="">Selecione</option>' + options;
    orgSelect.value = current && state.clients.some((client) => client.id === current) ? current : '';
  }
  if (csvSelect) {
    const current = csvSelect.value || '';
    csvSelect.innerHTML = '<option value="">Todos</option>' + options;
    csvSelect.value = current && state.clients.some((client) => client.id === current) ? current : '';
  }
  if (listFilter) {
    const current = state.clientListFilter || listFilter.value || '';
    listFilter.innerHTML = '<option value="">Todos</option>' + options;
    listFilter.value = current && state.clients.some((client) => client.id === current) ? current : '';
    state.clientListFilter = listFilter.value;
  }
}

function renderContactNameWithLevel(contact, level = 1) {
  const prefix = level > 1 ? `${'- '.repeat(level - 1)}` : '';
  return `${prefix}${escapeHtml(contact.name || '-')}`;
}

function updateClientManagerContactOptions(selectedValue = $('#clientManagerContactSelect')?.value || '') {
  const select = $('#clientManagerContactSelect');
  if (!select) return;

  const clientId = state.editing.clientId || '';
  const contacts = contactsForClient(clientId);
  select.innerHTML = `<option value="">${clientId ? 'Sem gestor definido' : 'Selecione um cliente'}</option>${contactTreeRows(contacts)
    .map(({ contact, level }) => `<option value="${escapeHtml(contact.id)}">${'-- '.repeat(Math.max(0, level - 1))}${escapeHtml(contact.name || contact.id)}</option>`)
    .join('')}`;
  select.disabled = !clientId || !contacts.length;
  select.value = contacts.some((contact) => contact.id === selectedValue) ? selectedValue : '';
}

function updateContactParentOptions(selectedValue = '', excludedContactId = state.editing.contactClientId || '') {
  const select = $('#contactParentContactSelect');
  const client = selectedClientForContacts();
  if (!select) return;

  const contacts = contactsForClient(client?.id || '').filter((contact) => contact.id !== excludedContactId);
  select.innerHTML = '<option value="">Sem gestor</option>' + contactTreeRows(contacts)
    .map(({ contact, level }) => `<option value="${escapeHtml(contact.id)}">${'-- '.repeat(Math.max(0, level - 1))}${escapeHtml(contact.name || contact.id)}</option>`)
    .join('');
  select.disabled = !contacts.length;
  select.value = contacts.some((contact) => contact.id === selectedValue) ? selectedValue : '';
}

function updateOpportunityContactOptions(selectedValue = $('#opportunityForm select[name="contactClientId"]')?.value || '') {
  const form = $('#opportunityForm');
  const contactSelect = form?.elements.contactClientId;
  if (!contactSelect) return;

  const clientId = form.elements.clientId?.value || '';
  const contacts = state.contactClients
    .filter((contact) => contact.clientId === clientId)
    .sort((first, second) => String(first.name || '').localeCompare(String(second.name || ''), 'pt-BR', { sensitivity: 'base' }));
  const options = contacts.map((contact) => `<option value="${contact.id}">${escapeHtml(contactClientLabel(contact))}</option>`).join('');
  contactSelect.innerHTML = `<option value="">${clientId ? 'Selecione' : 'Selecione um cliente'}</option>${options}`;
  contactSelect.disabled = !clientId || !contacts.length;
  contactSelect.value = contacts.some((contact) => contact.id === selectedValue) ? selectedValue : '';
}

function monthKeyFromValue(value) {
  return String(value || '').trim().slice(0, 7);
}

function getWonOpportunityMonth(opportunity) {
  return monthKeyFromValue(opportunity.closingDate || opportunity.monthYear);
}

function matchesDashboardModel(opportunity) {
  return !state.dashboardModel || opportunity.model === state.dashboardModel;
}

function getDashboardMonthOptions() {
  const months = new Set();
  state.opportunities
    .filter((opportunity) => opportunity.status === 'WON' && matchesDashboardModel(opportunity))
    .forEach((opportunity) => {
      const month = getWonOpportunityMonth(opportunity);
      if (month) months.add(month);
    });

  return [...months].sort().reverse();
}

function getDashboardModelOptions() {
  const models = new Set(state.opportunityModels);
  state.opportunities
    .filter((opportunity) => opportunity.status === 'WON' && opportunity.model)
    .forEach((opportunity) => models.add(opportunity.model));

  return [...models].filter(Boolean).sort();
}

function ensureDashboardMonth() {
  const months = getDashboardMonthOptions();
  if (!months.length && state.dashboardMonth) {
    state.dashboardMonth = '';
    return months;
  }
  if (state.dashboardMonth && !months.includes(state.dashboardMonth)) {
    state.dashboardMonth = '';
  }
  return months;
}

function getSelectedWonOpportunities() {
  return state.opportunities.filter((opportunity) => (
    opportunity.status === 'WON'
    && (!state.dashboardMonth || getWonOpportunityMonth(opportunity) === state.dashboardMonth)
    && matchesDashboardModel(opportunity)
  ));
}

function isDashboardOpenOpportunity(opportunity) {
  return Boolean(opportunity) && !['Closed', 'LOST', 'WON'].includes(opportunity.status);
}

function getDashboardOpenCandidates() {
  return state.candidates
    .filter((candidate) => isDashboardOpenOpportunity(opportunityById(candidate.opportunityId)))
    .sort((first, second) => String(first.name).localeCompare(String(second.name), 'pt-BR', { sensitivity: 'base' }));
}

function getDashboardCandidatesByStage() {
  const values = Object.fromEntries(state.stages.map((stage) => [stage, 0]));
  for (const candidate of getDashboardOpenCandidates()) {
    values[candidate.stage] = (values[candidate.stage] ?? 0) + 1;
  }
  return values;
}

function getDashboardOpportunitiesByStatus() {
  const values = Object.fromEntries(state.opportunityStatuses.map((status) => [status, 0]));
  for (const opportunity of getDashboardStatusOpportunities()) {
    values[opportunity.status] = (values[opportunity.status] ?? 0) + 1;
  }
  return values;
}

function matchesDashboardStatusFilters(opportunity) {
  if (!matchesDashboardModel(opportunity)) return false;

  if (opportunity.status === 'WON') {
    return !state.dashboardMonth || getWonOpportunityMonth(opportunity) === state.dashboardMonth;
  }

  if (['LOST', 'Closed'].includes(opportunity.status)) {
    const month = monthKeyFromValue(opportunity.closingDate || opportunity.monthYear);
    return !state.dashboardMonth || month === state.dashboardMonth;
  }

  return isDashboardOpenOpportunity(opportunity);
}

function getDashboardStatusOpportunities() {
  return state.opportunities
    .filter(matchesDashboardStatusFilters)
    .sort(byOpportunityCode);
}

function calculateWonContractValue(opportunities) {
  return opportunities.reduce((sum, opportunity) => {
    return sum + Number(opportunity.closedQuantity ?? 0) * Number(opportunity.contractValue ?? 0);
  }, 0);
}

function clientNameById(clientId) {
  return state.clients.find((client) => client.id === clientId)?.customerName || 'Cliente nao encontrado';
}

function opportunityById(opportunityId) {
  return state.opportunities.find((opportunity) => opportunity.id === opportunityId);
}

function opportunityOwnerLabel(opportunity = {}) {
  const owner = String(opportunity.owner || '').trim();
  const normalized = normalizeText(owner);
  return !owner || ['-', 'selecione', 'nao informado', 'sem responsavel'].includes(normalized)
    ? 'Sem responsável'
    : owner;
}

function groupOpportunityDetails(opportunities, keyResolver, labelResolver) {
  const groups = new Map();
  opportunities.forEach((opportunity) => {
    const key = keyResolver(opportunity);
    const label = labelResolver(opportunity);
    const current = groups.get(key) || { key, label, value: 0 };
    current.value += 1;
    groups.set(key, current);
  });
  return [...groups.values()].sort((first, second) => (
    second.value - first.value
    || String(first.label).localeCompare(String(second.label), 'pt-BR', { sensitivity: 'base' })
  ));
}

function buildOpportunityDetailsSnapshot() {
  const openOpportunities = state.opportunities
    .filter((opportunity) => opportunity.status === 'Open')
    .sort(byOpportunityCode);
  const workingOpportunities = openOpportunities
    .filter((opportunity) => linkedCandidatesForOpportunity(opportunity.id).length > 0);
  const opportunitiesWithoutCandidates = openOpportunities
    .filter((opportunity) => linkedCandidatesForOpportunity(opportunity.id).length === 0);
  const clientGroups = groupOpportunityDetails(
    openOpportunities,
    (opportunity) => opportunity.clientId || '__no_client__',
    (opportunity) => opportunity.clientId ? clientNameById(opportunity.clientId) : 'Sem cliente'
  );
  const ownerGroups = groupOpportunityDetails(
    workingOpportunities,
    (opportunity) => opportunityOwnerLabel(opportunity),
    (opportunity) => opportunityOwnerLabel(opportunity)
  );

  return {
    openOpportunities,
    workingOpportunities,
    opportunitiesWithoutCandidates,
    clientGroups,
    ownerGroups,
    withoutCandidatesValue: opportunitiesWithoutCandidates.reduce(
      (sum, opportunity) => sum + Number(opportunity.contractValue || 0),
      0
    )
  };
}

function decodeOpportunityDetailsKey(metricId, prefix) {
  const encoded = String(metricId || '').slice(prefix.length);
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

function formatDateBR(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('pt-BR');
}

function formatDateOnlyBR(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return formatDateBR(value);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function opportunityAnalyticsRow(opportunity, includeClosedValue = false) {
  const closedValue = Number(opportunity.closedQuantity ?? 0) * Number(opportunity.contractValue ?? 0);
  const linkedCandidateCount = linkedCandidatesForOpportunity(opportunity.id).length;
  const row = {
    __meta: { type: 'opportunity', id: opportunity.id, insufficientCandidates: opportunity.status === 'Open' && linkedCandidateCount < 3 },
    'Código': opportunity.opportunityCode || '',
    'Oportunidade': opportunity.opportunity || '',
    'Cliente': clientNameById(opportunity.clientId),
    'Status': opportunity.status || '',
    'Modelo': opportunity.model || '',
    'Responsável': opportunity.owner || '',
    'Abertura': formatDateBR(opportunity.openingDate),
    'Fechamento': formatDateBR(opportunity.closingDate),
    'Qtde vagas': opportunity.quantity ?? 0,
    'Qtde fechada': opportunity.closedQuantity ?? 0,
    'Candidatos vinculados': linkedCandidateCount,
    'Valor contrato': formatCurrency(opportunity.contractValue)
  };

  if (includeClosedValue) {
    row['Valor fechado'] = formatCurrency(closedValue);
  }

  return row;
}

function candidateAnalyticsRow(candidate) {
  const opportunity = opportunityById(candidate.opportunityId);
  return {
    __meta: { type: 'candidate', id: candidate.id },
    'Candidato': candidate.name || '',
    'Oportunidade': opportunity?.opportunity || candidate.opportunityName || '',
    'Código oportunidade': opportunity?.opportunityCode || candidate.opportunityCode || '',
    'Cliente': opportunity ? clientNameById(opportunity.clientId) : '',
    'Etapa': candidate.stage || '',
    'Status': candidate.status || '',
    'Aderência': `${candidate.aderencia ?? 0}%`,
    'Aprovado': candidate.approved ? 'Sim' : 'Não',
    'Valor hora': formatCurrency(candidate.hourlyRate),
    'Criado em': formatDateBR(candidate.createdAt),
    'Observação': candidate.observation || ''
  };
}

function clientAnalyticsRow(client) {
  const clientOpportunities = state.opportunities.filter((opportunity) => opportunity.clientId === client.id);
  const clientAllocateds = state.allocateds.filter((allocated) => allocated.clientId === client.id && allocated.active === true);

  return {
    __meta: { type: 'client', id: client.id },
    'Cliente': client.customerName || '',
    'Contato principal': client.primaryContactName || '',
    'E-mail': client.primaryContactEmail || '',
    'Telefone': client.primaryContactPhone || '',
    'Oportunidades': clientOpportunities.length,
    'Oportunidades abertas': clientOpportunities.filter((opportunity) => opportunity.status === 'Open').length,
    'Alocados ativos': clientAllocateds.length,
    'Observação': client.observation || ''
  };
}

function buildDashboardAnalytics(metricId) {
  const wonOpportunities = getSelectedWonOpportunities().slice().sort(byOpportunityCode);
  const activeOpportunities = state.opportunities
    .filter(isDashboardOpenOpportunity)
    .sort(byOpportunityCode);
  const statusOpportunities = getDashboardStatusOpportunities();
  const openOpportunities = state.opportunities
    .filter((opportunity) => opportunity.status === 'Open')
    .sort(byOpportunityCode);
  const openCandidates = getDashboardOpenCandidates();
  const selectedMonthLabel = state.dashboardMonth ? formatMonthLabel(state.dashboardMonth) : 'todos os meses/anos';
  const selectedModelLabel = state.dashboardModel || 'todos os modelos';

  if (metricId?.startsWith('opportunityDetailsClient:')) {
    const prefix = 'opportunityDetailsClient:';
    const clientKey = decodeOpportunityDetailsKey(metricId, prefix);
    const snapshot = buildOpportunityDetailsSnapshot();
    const rows = snapshot.openOpportunities
      .filter((opportunity) => (
        clientKey === '__all__'
        || (clientKey === '__no_client__' ? !opportunity.clientId : opportunity.clientId === clientKey)
      ));
    const group = snapshot.clientGroups.find((item) => item.key === clientKey);
    return {
      title: clientKey === '__all__' ? 'Oportunidades abertas por cliente' : `Oportunidades abertas - ${group?.label || 'Cliente'}`,
      summary: `${rows.length} oportunidade(s) aberta(s) no recorte selecionado.`,
      rows: rows.map((opportunity) => opportunityAnalyticsRow(opportunity, false)),
      filename: 'dashboard-detalhes-oportunidades-clientes'
    };
  }

  if (metricId?.startsWith('opportunityDetailsWorking:')) {
    const prefix = 'opportunityDetailsWorking:';
    const ownerKey = decodeOpportunityDetailsKey(metricId, prefix);
    const snapshot = buildOpportunityDetailsSnapshot();
    const rows = snapshot.workingOpportunities
      .filter((opportunity) => ownerKey === '__all__' || opportunityOwnerLabel(opportunity) === ownerKey);
    return {
      title: ownerKey === '__all__' ? 'Oportunidades em trabalho' : `Oportunidades em trabalho - ${ownerKey}`,
      summary: `${rows.length} oportunidade(s) aberta(s) com candidato(s) ativo(s) vinculado(s).`,
      rows: rows.map((opportunity) => opportunityAnalyticsRow(opportunity, false)),
      filename: 'dashboard-detalhes-oportunidades-em-trabalho'
    };
  }

  if (metricId === 'opportunityDetailsWithoutCandidates') {
    const snapshot = buildOpportunityDetailsSnapshot();
    return {
      title: 'Oportunidades sem candidatos vinculados',
      summary: `${snapshot.opportunitiesWithoutCandidates.length} oportunidade(s); valor total de ${formatCurrency(snapshot.withoutCandidatesValue)}.`,
      rows: snapshot.opportunitiesWithoutCandidates.map((opportunity) => opportunityAnalyticsRow(opportunity, false)),
      filename: 'dashboard-detalhes-oportunidades-sem-candidatos'
    };
  }

  if (metricId?.startsWith('candidateStage:')) {
    const stage = metricId.slice('candidateStage:'.length);
    const rows = openCandidates
      .filter((candidate) => candidate.stage === stage)
      .map(candidateAnalyticsRow);
    return {
      title: `Candidatos em ${stage}`,
      summary: `${rows.length} candidato(s) em vagas em aberto nesta etapa.`,
      rows,
      filename: `dashboard-candidatos-${stage}`
    };
  }

  if (metricId?.startsWith('opportunityStatus:')) {
    const status = metricId.slice('opportunityStatus:'.length);
    const rows = statusOpportunities
      .filter((opportunity) => opportunity.status === status)
      .sort(byOpportunityCode)
      .map((opportunity) => opportunityAnalyticsRow(opportunity, status === 'WON'));
    return {
      title: `Oportunidades ${status}`,
      summary: `${rows.length} oportunidade(s) com status ${status} no filtro do dashboard.`,
      rows,
      filename: `dashboard-oportunidades-${status}`
    };
  }

  const configs = {
    won: {
      title: `WON em ${selectedMonthLabel} (${selectedModelLabel})`,
      summary: `${wonOpportunities.length} oportunidade(s) WON no filtro selecionado.`,
      rows: wonOpportunities.map((opportunity) => opportunityAnalyticsRow(opportunity, true)),
      filename: `dashboard-won-${state.dashboardMonth || 'sem-periodo'}`
    },
    wonValue: {
      title: `Valor fechado em ${selectedMonthLabel} (${selectedModelLabel})`,
      summary: `Total fechado: ${formatCurrency(calculateWonContractValue(wonOpportunities))}.`,
      rows: wonOpportunities.map((opportunity) => opportunityAnalyticsRow(opportunity, true)),
      filename: `dashboard-valor-fechado-${state.dashboardMonth || 'sem-periodo'}`
    },
    activeValue: {
      title: 'Oportunidades em aberto',
      summary: `Valor total em aberto: ${formatCurrency(activeOpportunities.reduce((sum, opportunity) => sum + Number(opportunity.contractValue ?? 0), 0))}.`,
      rows: activeOpportunities.map((opportunity) => opportunityAnalyticsRow(opportunity, false)),
      filename: 'dashboard-oportunidades-em-aberto'
    },
    openOpportunities: {
      title: 'Oportunidades abertas',
      summary: `${openOpportunities.length} oportunidade(s) com status Open.`,
      rows: openOpportunities.map((opportunity) => opportunityAnalyticsRow(opportunity, false)),
      filename: 'dashboard-oportunidades-abertas'
    },
    candidates: {
      title: 'Candidatos',
      summary: `${openCandidates.length} candidato(s) relacionado(s) com vagas em aberto.`,
      rows: openCandidates.map(candidateAnalyticsRow),
      filename: 'dashboard-candidatos'
    },
    clients: {
      title: 'Clientes',
      summary: `${state.clients.length} cliente(s) cadastrado(s).`,
      rows: state.clients.slice().sort((first, second) => String(first.customerName).localeCompare(String(second.customerName), 'pt-BR', { sensitivity: 'base' })).map(clientAnalyticsRow),
      filename: 'dashboard-clientes'
    }
  };

  return configs[metricId] || null;
}

function analyticsDisplayColumns(rows) {
  return rows.length ? Object.keys(rows[0]).filter((column) => !column.startsWith('__')) : [];
}

function analyticsHasEditableRows(rows) {
  return rows.some((row) => row.__meta?.type && row.__meta?.id);
}

function renderAnalyticsEditAction(row) {
  const meta = row.__meta || {};
  if (!meta.type || !meta.id) return '-';

  return `
    <button
      class="secondary-action compact-action"
      type="button"
      data-dashboard-analytics-edit="${escapeHtml(meta.type)}"
      data-dashboard-analytics-id="${escapeHtml(meta.id)}"
    >Editar</button>
  `;
}

function renderAnalyticsTable(rows) {
  if (!rows.length) {
    return '<p class="empty-state">Nenhum registro encontrado para este indicador.</p>';
  }

  const columns = analyticsDisplayColumns(rows);
  const hasActions = analyticsHasEditableRows(rows);
  return `
    <div class="dashboard-analytics-toolbar">
      <label>
        Filtrar em todos os campos
        <input
          type="search"
          id="dashboardAnalyticsGlobalFilter"
          class="dashboard-analytics-global-filter"
          placeholder="Digite para filtrar a tabela"
        >
      </label>
      <button class="secondary-action compact-action" type="button" data-clear-dashboard-analytics-filters>Limpar filtros</button>
      <button class="primary-action compact-action" type="button" data-apply-dashboard-analytics-filters>Aplicar filtros</button>
      <span id="dashboardAnalyticsFilterCount">${rows.length} registro(s)</span>
    </div>
    <div class="table-wrap dashboard-analytics-table-wrap">
      <table class="dashboard-analytics-table">
        <thead>
          <tr>
            ${hasActions ? '<th>Ações</th>' : ''}
            ${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join('')}
          </tr>
          <tr class="dashboard-analytics-filter-row">
            ${hasActions ? '<th></th>' : ''}
            ${columns.map((column) => `
              <th>
                <input
                  type="search"
                  class="dashboard-analytics-filter"
                  data-dashboard-analytics-filter="${escapeHtml(column)}"
                  placeholder="Filtrar ${escapeHtml(column)}"
                  aria-label="Filtrar ${escapeHtml(column)}"
                >
              </th>
            `).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.map((row) => `
            <tr data-dashboard-analytics-row class="${row.__meta?.insufficientCandidates ? 'opportunity-needs-candidates' : ''}">
              ${hasActions ? `<td>${renderAnalyticsEditAction(row)}</td>` : ''}
              ${columns.map((column) => `<td data-dashboard-analytics-column="${escapeHtml(column)}">${escapeHtml(row[column] ?? '')}</td>`).join('')}
            </tr>
          `).join('')}
          <tr class="dashboard-analytics-empty-row hidden">
            <td colspan="${columns.length + (hasActions ? 1 : 0)}">Nenhum registro encontrado para os filtros informados.</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

function csvEscape(value) {
  const text = String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}

function buildDashboardAnalyticsCsv(analytics) {
  const rows = analytics.rows || [];
  const columns = rows.length ? analyticsDisplayColumns(rows) : ['Mensagem'];
  const bodyRows = rows.length ? rows : [{ Mensagem: 'Nenhum registro encontrado para este indicador.' }];
  return [
    columns.map(csvEscape).join(';'),
    ...bodyRows.map((row) => columns.map((column) => csvEscape(row[column])).join(';'))
  ].join('\r\n');
}

function buildRowsCsv(rows, fallbackMessage = 'Nenhum registro encontrado para este filtro.') {
  const columns = rows.length ? Object.keys(rows[0]) : ['Mensagem'];
  const bodyRows = rows.length ? rows : [{ Mensagem: fallbackMessage }];
  return [
    columns.map(csvEscape).join(';'),
    ...bodyRows.map((row) => columns.map((column) => csvEscape(row[column])).join(';'))
  ].join('\r\n');
}

function downloadCsv(filename, rows) {
  const csv = buildRowsCsv(rows);
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, `${filename}-${new Date().toISOString().slice(0, 10)}.csv`);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadHtml(filename, html) {
  const blob = new Blob([`\ufeff${html}`], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, `${filename}-${new Date().toISOString().slice(0, 10)}.html`);
}

function revokeDashboardAnalyticsCsvUrl(delay = 0) {
  if (!state.dashboardAnalyticsCsvUrl) return;

  const url = state.dashboardAnalyticsCsvUrl;
  state.dashboardAnalyticsCsvUrl = '';
  setTimeout(() => URL.revokeObjectURL(url), delay);
}

function prepareDashboardAnalyticsCsvLink(analytics) {
  const link = $('#dashboardAnalyticsExportButton');
  if (!link) return;

  revokeDashboardAnalyticsCsvUrl();
  const csv = buildDashboardAnalyticsCsv(analytics);
  const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  state.dashboardAnalyticsCsvUrl = url;
  link.href = url;
  link.download = `${analytics.filename || 'dashboard-analitico'}-${new Date().toISOString().slice(0, 10)}.csv`;
}

function ensureDashboardAnalyticsModal() {
  let modal = $('#dashboardAnalyticsModal');
  if (modal) return modal;

  modal = document.createElement('section');
  modal.id = 'dashboardAnalyticsModal';
  modal.className = 'modal hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'dashboardAnalyticsTitle');
  modal.innerHTML = `
    <div class="modal-card dashboard-analytics-modal-card">
      <div class="modal-heading">
        <div>
          <h2 id="dashboardAnalyticsTitle">Detalhamento analítico</h2>
          <span id="dashboardAnalyticsSummary"></span>
        </div>
        <button class="ghost-action" type="button" data-close-dashboard-analytics aria-label="Fechar">×</button>
      </div>
      <div class="modal-actions">
        <a class="primary-action" href="#" id="dashboardAnalyticsExportButton" download role="button">Gerar CSV</a>
      </div>
      <div id="dashboardAnalyticsContent"></div>
    </div>
  `;
  document.body.appendChild(modal);
  initPanelMaximizeControls();
  return modal;
}

function closeDashboardAnalytics() {
  closeSurfaceDialog('#dashboardAnalyticsModal');
  revokeDashboardAnalyticsCsvUrl(5000);
}

function applyDashboardAnalyticsFilters() {
  const modal = $('#dashboardAnalyticsModal');
  if (!modal || modal.classList.contains('hidden')) return;

  const globalFilter = normalizeText($('#dashboardAnalyticsGlobalFilter', modal)?.value);
  const filters = $$('.dashboard-analytics-filter', modal)
    .map((input) => ({
      column: input.dataset.dashboardAnalyticsFilter,
      value: normalizeText(input.value)
    }))
    .filter((filter) => filter.column && filter.value);
  const rows = $$('[data-dashboard-analytics-row]', modal);
  let visibleRows = 0;

  rows.forEach((row) => {
    const rowText = normalizeText(row.textContent);
    const matchesGlobal = !globalFilter || rowText.includes(globalFilter);
    const matchesColumns = filters.every((filter) => {
      const cell = $$('[data-dashboard-analytics-column]', row)
        .find((item) => item.dataset.dashboardAnalyticsColumn === filter.column);
      return normalizeText(cell?.textContent).includes(filter.value);
    });
    const matches = matchesGlobal && matchesColumns;
    row.classList.toggle('hidden', !matches);
    if (matches) visibleRows += 1;
  });

  $('.dashboard-analytics-empty-row', modal)?.classList.toggle('hidden', visibleRows > 0);
  const countElement = $('#dashboardAnalyticsFilterCount', modal);
  if (countElement) countElement.textContent = `${visibleRows} de ${rows.length} registro(s)`;
}

function clearDashboardAnalyticsFilters() {
  const modal = $('#dashboardAnalyticsModal');
  if (!modal) return;
  $$('.dashboard-analytics-filter, .dashboard-analytics-global-filter', modal)
    .forEach((input) => { input.value = ''; });
  applyDashboardAnalyticsFilters();
}

async function editDashboardAnalyticsRecord(type, id) {
  if (!type || !id) return;

  if (type === 'opportunity') {
    const opportunity = state.opportunities.find((item) => item.id === id);
    if (!opportunity) {
      toast('Oportunidade não encontrada para edição.');
      return;
    }
    const ready = showView('opportunities');
    closeDashboardAnalytics();
    if (await ready && state.activeView === 'opportunities') loadOpportunityForEdit(opportunity);
    return;
  }

  if (type === 'candidate') {
    const candidate = state.candidates.find((item) => item.id === id);
    if (!candidate) {
      toast('Candidato não encontrado para edição.');
      return;
    }
    const ready = showView('candidates');
    closeDashboardAnalytics();
    if (await ready && state.activeView === 'candidates') loadCandidateForEdit(candidate);
    return;
  }

  if (type === 'client') {
    const client = state.clients.find((item) => item.id === id);
    if (!client) {
      toast('Cliente não encontrado para edição.');
      return;
    }
    const ready = showView('clients');
    closeDashboardAnalytics();
    if (await ready && state.activeView === 'clients') loadClientForEdit(client);
  }
}

function openDashboardAnalytics(metricId) {
  const analytics = buildDashboardAnalytics(metricId);
  if (!analytics) return;
  state.dashboardAnalyticsMetric = metricId;

  const modal = ensureDashboardAnalyticsModal();
  $('#dashboardAnalyticsTitle').textContent = analytics.title;
  $('#dashboardAnalyticsSummary').textContent = analytics.summary;
  $('#dashboardAnalyticsContent').innerHTML = renderAnalyticsTable(analytics.rows);
  const exportButton = $('#dashboardAnalyticsExportButton');
  prepareDashboardAnalyticsCsvLink(analytics);
  openSurfaceDialog(modal);
  applyDashboardAnalyticsFilters();
  exportButton?.focus();
}

function renderDashboardFilters() {
  const monthSelect = $('#dashboardMonthFilter');
  const modelSelect = $('#dashboardModelFilter');
  if (!monthSelect || !modelSelect) return;

  const models = getDashboardModelOptions();
  if (state.dashboardModel && !models.includes(state.dashboardModel)) {
    state.dashboardModel = '';
  }
  modelSelect.innerHTML = [
    '<option value="">Todos os modelos</option>',
    ...models.map((model) => `<option value="${model}">${model}</option>`)
  ].join('');
  modelSelect.value = state.dashboardModel;

  const months = ensureDashboardMonth();
  monthSelect.innerHTML = [
    '<option value="">Todos os meses/anos</option>',
    ...months.map((month) => `<option value="${month}">${formatMonthLabel(month)}</option>`)
  ].join('');
  monthSelect.value = state.dashboardMonth;
  monthSelect.disabled = false;
}

function dashboardFaturamentoRows() {
  return state.faturamento
    .filter(({ monthYear }) => /^\d{4}-(0[1-9]|1[0-2])$/.test(monthYear))
    .sort((first, second) => first.monthYear.localeCompare(second.monthYear));
}

function faturamentoChartRows() {
  const rows = dashboardFaturamentoRows();
  const lastRealizedIndex = rows.reduce((last, item, index) => (
    Number(item.realized || 0) > 0 ? index : last
  ), -1);

  return rows.map((item, index) => ({
    monthYear: item.monthYear,
    forecast: Number(item.forecast || 0),
    realized: index <= lastRealizedIndex ? Number(item.realized || 0) : null
  }));
}

function grossMarginChartRows() {
  return dashboardFaturamentoRows().map((item) => ({
    monthYear: item.monthYear,
    grossMargin: Number(item.realized || 0) !== 0 ? Number(item.grossMargin || 0) : null
  }));
}

function faturamentoChartWindowSize(total) {
  const width = window.innerWidth || 1280;
  if (width <= 680) return Math.min(total, 5);
  if (width <= 1024) return Math.min(total, 7);
  return Math.min(total, 12);
}

function clampDashboardChartOffset(rows, windowSize, offsetKey) {
  const maxOffset = Math.max(0, rows.length - windowSize);
  if (state[offsetKey] === null) {
    const firstMonthOfYear = `${new Date().getFullYear()}-01`;
    const currentYearOffset = rows.findIndex(({ monthYear }) => monthYear >= firstMonthOfYear);
    state[offsetKey] = currentYearOffset < 0 ? maxOffset : currentYearOffset;
  }
  state[offsetKey] = Math.min(Math.max(0, state[offsetKey]), maxOffset);
  return maxOffset;
}

function chartAxisMax(value) {
  const maxValue = Math.max(1, Number(value || 0));
  const magnitude = 10 ** Math.floor(Math.log10(maxValue));
  const normalized = maxValue / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

function formatChartAxisValue(value) {
  const number = Number(value || 0);
  if (number >= 1000) return `${Math.round(number / 1000).toLocaleString('pt-BR')}K`;
  return number.toLocaleString('pt-BR');
}

function formatChartThousandsValue(value) {
  const number = Number(value || 0);
  if (number >= 1000) {
    return `${(number / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}M`;
  }
  return `${Math.round(number).toLocaleString('pt-BR')}k`;
}

function formatChartPercentAxisValue(value) {
  return `${Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
}

function formatChartRoundedPercentValue(value) {
  return `${Math.round(Number(value || 0)).toLocaleString('pt-BR')}%`;
}

function formatMonthShortLabel(monthKey) {
  const [year, month] = String(monthKey).split('-').map(Number);
  if (!year || !month) return monthKey;
  const monthName = new Date(year, month - 1, 1)
    .toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return `${monthName}/${String(year).slice(-2)}`;
}

function buildFaturamentoChartPath(rows, key, xForIndex, yForValue) {
  let drawing = false;
  return rows
    .map((row, index) => {
      const value = row[key];
      if (value === null || value === undefined || Number.isNaN(Number(value))) {
        drawing = false;
        return '';
      }
      const point = `${xForIndex(index).toFixed(2)} ${yForValue(Number(value)).toFixed(2)}`;
      const command = drawing ? 'L' : 'M';
      drawing = true;
      return `${command} ${point}`;
    })
    .filter(Boolean)
    .join(' ');
}

function renderDashboardLineChart({
  chartSelector,
  legendSelector,
  scrollSelector,
  rangeSelector,
  rows,
  series,
  offsetKey,
  emptyMessage,
  axisFormatter = formatChartAxisValue,
  valueFormatter = axisFormatter,
  axisMin = 0,
  axisMax = null,
  yTicks = null,
  xLabelFormatter = formatMonthShortLabel,
  showPointLabels = false
}) {
  const chart = $(chartSelector);
  const legend = $(legendSelector);
  const scroll = $(scrollSelector);
  const rangeLabel = $(rangeSelector);
  if (!chart || !legend || !scroll || !rangeLabel) return;

  if (!rows.length) {
    chart.innerHTML = `<div class="empty-state">${emptyMessage}</div>`;
    legend.innerHTML = '';
    scroll.max = '0';
    scroll.value = '0';
    scroll.disabled = true;
    scroll.removeAttribute('aria-valuetext');
    rangeLabel.textContent = 'Sem dados';
    return;
  }

  const windowSize = faturamentoChartWindowSize(rows.length);
  const maxOffset = clampDashboardChartOffset(rows, windowSize, offsetKey);
  const visibleRows = rows.slice(state[offsetKey], state[offsetKey] + windowSize);
  const chartValues = visibleRows.flatMap((row) => series
    .map((series) => row[series.key])
    .filter((value) => value !== null && value !== undefined));
  const numericChartValues = chartValues.map(Number).filter((value) => !Number.isNaN(value));
  const yMin = Number.isFinite(Number(axisMin)) ? Number(axisMin) : 0;
  const yMax = Number.isFinite(Number(axisMax)) ? Number(axisMax) : chartAxisMax(Math.max(...numericChartValues, 1));
  const yRange = Math.max(1, yMax - yMin);
  const width = 960;
  const height = 250;
  const margin = { top: 28, right: 30, bottom: 40, left: 62 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const xForIndex = (index) => margin.left + (visibleRows.length === 1 ? plotWidth / 2 : (index / (visibleRows.length - 1)) * plotWidth);
  const yForValue = (value) => {
    const ratio = Math.min(1, Math.max(0, (Number(value) - yMin) / yRange));
    return margin.top + plotHeight - ratio * plotHeight;
  };
  const ticks = Array.isArray(yTicks) && yTicks.length
    ? yTicks
    : [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(yMin + yRange * ratio));

  scroll.max = String(maxOffset);
  scroll.value = String(state[offsetKey]);
  scroll.disabled = maxOffset === 0;
  const visibleRange = `${formatMonthShortLabel(visibleRows[0].monthYear)} a ${formatMonthShortLabel(visibleRows[visibleRows.length - 1].monthYear)}`;
  rangeLabel.textContent = visibleRange;
  scroll.setAttribute('aria-valuetext', visibleRange);
  legend.innerHTML = series
    .map((series) => `
      <span class="faturamento-chart-legend-item">
        <i style="background: ${series.color}"></i>${escapeHtml(series.label)}
      </span>
    `)
    .join('');

  const gridLines = ticks
    .map((tick) => {
      const y = yForValue(tick);
      return `
        <g class="faturamento-chart-gridline">
          <line x1="${margin.left}" x2="${width - margin.right}" y1="${y.toFixed(2)}" y2="${y.toFixed(2)}"></line>
          <text x="${margin.left - 12}" y="${(y + 4).toFixed(2)}">${axisFormatter(tick)}</text>
        </g>
      `;
    })
    .join('');
  const xLabels = visibleRows
    .map((row, index) => `
      <text class="faturamento-chart-x-label" x="${xForIndex(index).toFixed(2)}" y="${height - 16}">${escapeHtml(xLabelFormatter(row.monthYear))}</text>
    `)
    .join('');
  const paths = series
    .map((series) => {
      const path = buildFaturamentoChartPath(visibleRows, series.key, xForIndex, yForValue);
      return path ? `<path class="faturamento-chart-line" d="${path}" stroke="${series.color}"></path>` : '';
    })
    .join('');
  const points = series
    .map((seriesItem, seriesIndex) => visibleRows
      .map((row, index) => {
        const value = row[seriesItem.key];
        if (value === null || value === undefined || Number.isNaN(Number(value))) return '';
        const x = xForIndex(index).toFixed(2);
        const y = yForValue(Number(value)).toFixed(2);
        const labelY = (yForValue(Number(value)) + (seriesIndex % 2 === 0 ? -9 : 17)).toFixed(2);
        return `
          <circle class="faturamento-chart-point" cx="${x}" cy="${y}" r="4" fill="${seriesItem.color}"></circle>
          ${showPointLabels ? `<text class="faturamento-chart-point-label" x="${x}" y="${labelY}" fill="${seriesItem.color}">${escapeHtml(valueFormatter(value))}</text>` : ''}
        `;
      })
      .join(''))
    .join('');

  chart.innerHTML = `
    <svg class="faturamento-chart-svg" viewBox="0 0 ${width} ${height}" role="presentation" aria-hidden="true">
      <rect class="faturamento-chart-background" x="0" y="0" width="${width}" height="${height}"></rect>
      ${gridLines}
      <line class="faturamento-chart-axis" x1="${margin.left}" x2="${width - margin.right}" y1="${height - margin.bottom}" y2="${height - margin.bottom}"></line>
      ${xLabels}
      ${paths}
      ${points}
    </svg>
  `;
}

function renderFaturamentoChart() {
  renderDashboardLineChart({
    chartSelector: '#faturamentoDashboardChart',
    legendSelector: '#faturamentoDashboardChartLegend',
    scrollSelector: '#faturamentoDashboardChartScroll',
    rangeSelector: '#faturamentoDashboardChartRange',
    rows: faturamentoChartRows(),
    series: FATURAMENTO_DASHBOARD_CHART_SERIES,
    offsetKey: 'faturamentoChartOffset',
    emptyMessage: 'Nenhum dado de faturamento carregado para montar o grafico.',
    axisFormatter: formatChartThousandsValue,
    valueFormatter: formatChartThousandsValue,
    axisMin: 500,
    axisMax: 1500,
    yTicks: [500, 750, 1000, 1250, 1500],
    showPointLabels: true
  });
}

function renderGrossMarginChart() {
  renderDashboardLineChart({
    chartSelector: '#grossMarginDashboardChart',
    legendSelector: '#grossMarginDashboardChartLegend',
    scrollSelector: '#grossMarginDashboardChartScroll',
    rangeSelector: '#grossMarginDashboardChartRange',
    rows: grossMarginChartRows(),
    series: GROSS_MARGIN_DASHBOARD_CHART_SERIES,
    offsetKey: 'grossMarginChartOffset',
    emptyMessage: 'Nenhum dado de Gross Margin carregado para montar o grafico.',
    axisFormatter: formatChartRoundedPercentValue,
    valueFormatter: formatChartRoundedPercentValue,
    axisMin: 15,
    axisMax: 45,
    yTicks: [15, 20, 25, 30, 35, 40, 45],
    showPointLabels: true
  });
}

function renderMetrics() {
  const totals = state.indicators.totals;
  const wonOpportunities = getSelectedWonOpportunities();
  const wonContractValue = calculateWonContractValue(wonOpportunities);
  const openCandidates = getDashboardOpenCandidates();
  const selectedMonthLabel = state.dashboardMonth ? formatMonthLabel(state.dashboardMonth) : 'todos os meses/anos';
  const selectedModelLabel = state.dashboardModel || 'todos os modelos';
  const metricCards = [
    ['won', `WON em ${selectedMonthLabel} (${selectedModelLabel})`, wonOpportunities.length],
    ['wonValue', `Valor fechado em ${selectedMonthLabel} (${selectedModelLabel})`, formatCurrencyK(wonContractValue)],
    ['activeValue', 'Oportunidades em aberto', formatCurrencyK(totals.activeContractValue ?? 0)],
    ['openOpportunities', 'Oportunidades abertas', totals.openOpportunities],
    ['candidates', 'Candidatos', openCandidates.length],
    ['clients', 'Clientes', totals.clients]
  ]
    .map(([id, label, value]) => `
      <button class="metric-card metric-card-button" type="button" data-dashboard-analytics="${id}" aria-label="Abrir detalhe de ${escapeHtml(label)}">
        <span>${escapeHtml(label)}</span>
        ${String(value).includes('mini-bars') ? value : `<strong>${value}</strong>`}
        <small>Clique para ver detalhes</small>
      </button>
    `)
    .join('');
  const opportunityDetailsCard = `
    <button
      class="metric-card metric-card-button opportunity-details-launch-card"
      type="button"
      data-open-opportunity-details
      aria-label="Abrir detalhes das oportunidades"
    >
      <span>Detalhes das oportunidades</span>
      <strong>Abrir</strong>
      <small>Clientes, responsáveis e pendências</small>
    </button>
  `;
  $('#metrics').innerHTML = `${metricCards}${opportunityDetailsCard}`;
}

function currentMonthKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function calculateWonContractValueCurrentMonth() {
  const currentMonth = currentMonthKey();
  return calculateWonContractValue(
    state.opportunities.filter((opportunity) => (
      opportunity.status === 'WON' && getWonOpportunityMonth(opportunity) === currentMonth
    ))
  );
}

function renderMiniBars(values) {
  const entries = Object.entries(values);
  const max = Math.max(1, ...entries.map(([, value]) => value));
  return `
    <div class="mini-bars">
      ${entries
        .map(([label, value]) => {
          const width = Math.max(4, (value / max) * 100);
          return `
            <div class="mini-bar-row">
              <span>${label}</span>
              <div class="bar-track"><div class="bar-fill" style="width: ${width}%"></div></div>
              <b>${value}</b>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function formatMonthLabel(monthKey) {
  const [year, month] = String(monthKey).split('-').map(Number);
  if (!year || !month) return monthKey;
  return new Date(year, month - 1, 1).toLocaleDateString('pt-BR', {
    month: 'short',
    year: '2-digit'
  }).replace('.', '');
}

function formatCurrencyK(value) {
  const thousands = Math.round(Number(value || 0) / 1000);
  return `R$ ${thousands.toLocaleString('pt-BR')}K`;
}

function renderValueMiniBars(values) {
  const entries = Object.entries(values);
  const max = Math.max(1, ...entries.map(([, value]) => Number(value || 0)));
  return `
    <div class="mini-bars">
      ${entries
        .map(([label, value]) => {
          const numericValue = Number(value || 0);
          const width = Math.max(4, (numericValue / max) * 100);
          return `
            <div class="mini-bar-row value-row">
              <span>${formatMonthLabel(label)}</span>
              <div class="bar-track"><div class="bar-fill" style="width: ${width}%"></div></div>
              <b>${formatCurrencyK(numericValue)}</b>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderBars(containerId, values, analyticsPrefix = '') {
  const max = Math.max(1, ...Object.values(values));
  $(`#${containerId}`).innerHTML = Object.entries(values)
    .map(([label, value]) => {
      const width = Math.max(4, (value / max) * 100);
      const analyticsId = analyticsPrefix ? `${analyticsPrefix}:${label}` : '';
      const tag = analyticsId ? 'button' : 'div';
      const analyticsAttribute = analyticsId ? ` type="button" data-dashboard-analytics="${escapeHtml(analyticsId)}"` : '';
      return `
        <${tag} class="bar-row ${analyticsId ? 'bar-row-button' : ''}"${analyticsAttribute}>
          <span>${escapeHtml(label)}</span>
          <span class="bar-track"><span class="bar-fill" style="width: ${width}%"></span></span>
          <strong>${value}</strong>
        </${tag}>
      `;
    })
    .join('');
}

function renderAllocatedPie() {
  const values = getAllocatedsByClient();
  const entries = Object.entries(values).filter(([, value]) => Number(value || 0) > 0);
  const total = entries.reduce((sum, [, value]) => sum + Number(value || 0), 0);
  const container = $('#allocatedPie');
  const totalElement = $('#allocatedDashboardTotal');
  if (totalElement) totalElement.textContent = `Total ${total}`;

  if (!entries.length || !total) {
    container.innerHTML = '<p class="empty-state">Sem alocados cadastrados.</p>';
    return;
  }

  const colors = ['#00b894', '#121212', '#2d9cdb', '#f5a524', '#dc4c64', '#7b61ff', '#20c997', '#6c757d'];

  container.innerHTML = `
    ${renderPieSvg(entries, total, colors)}
    <div class="pie-legend">
      ${entries
        .map(([label, value], index) => `
          <button class="pie-legend-row pie-legend-button" type="button" data-open-allocated-client="${escapeHtml(label)}" aria-label="Abrir alocados do cliente ${escapeHtml(label)}">
            <span class="legend-dot" style="background: ${colors[index % colors.length]}"></span>
            <strong>${label}</strong>
            <b>${value} (${formatPercent(Number(value || 0), total)})</b>
          </button>
        `)
        .join('')}
    </div>
  `;
}

function allocatedPersonTokens(value) {
  return normalizeText(value).split(' ').filter((token) => token.length > 1);
}

function allocatedNamesLikelyReferToSamePerson(firstName, secondName) {
  const firstTokens = allocatedPersonTokens(firstName);
  const secondTokens = allocatedPersonTokens(secondName);
  if (!firstTokens.length || !secondTokens.length) return false;

  const first = firstTokens.join(' ');
  const second = secondTokens.join(' ');
  if (first === second) return true;

  const firstSet = new Set(firstTokens);
  const secondSet = new Set(secondTokens);
  return firstTokens.every((token) => secondSet.has(token))
    || secondTokens.every((token) => firstSet.has(token));
}

function isAllocatedAlsoActiveInCandidatePool(allocated) {
  return state.candidatePool.some((poolItem) => (
    candidatePoolIsAvailable(poolItem)
    && poolItem.clientId === allocated.clientId
    && allocatedNamesLikelyReferToSamePerson(allocated.consultant, poolItem.candidateName)
  ));
}

function getAllocatedsByClient() {
  const serverValues = state.indicators.allocatedsByClient ?? {};
  const serverTotal = Object.values(serverValues).reduce((sum, value) => sum + Number(value || 0), 0);
  if (serverTotal > 0) return serverValues;

  const values = Object.fromEntries(state.clients.map((client) => [client.customerName, 0]));
  state.allocateds
    .filter((allocated) => allocated.active === true && !isAllocatedAlsoActiveInCandidatePool(allocated))
    .forEach((allocated) => {
      const client = state.clients.find((item) => item.id === allocated.clientId);
      const clientName = client?.customerName || allocated.clientName || 'Sem cliente';
      values[clientName] = (values[clientName] ?? 0) + 1;
    });
  return values;
}

function openAllocatedMaintenance(clientName = '') {
  const client = state.clients.find((item) => normalizeText(item.customerName) === normalizeText(clientName));
  state.allocatedFilter = {
    type: client ? 'client' : '',
    value: client?.id || '',
    status: 'active'
  };
  showView('allocateds');
  renderAllocatedFilters();
  renderAllocateds();
}

function renderPieSvg(entries, total, colors, ariaLabel = 'Alocados ativos por cliente') {
  let offset = 25;
  const slices = entries
    .map(([, value], index) => {
      const percentage = (Number(value || 0) / total) * 100;
      const circle = `
        <circle
          class="pie-slice"
          cx="20"
          cy="20"
          r="15.915"
          fill="transparent"
          stroke="${colors[index % colors.length]}"
          stroke-width="11"
          stroke-dasharray="${percentage} ${100 - percentage}"
          stroke-dashoffset="${offset}"
        />
      `;
      offset -= percentage;
      return circle;
    })
    .join('');

  return `
    <svg class="pie-chart" viewBox="0 0 40 40" role="img" aria-label="${escapeHtml(ariaLabel)}">
      <circle cx="20" cy="20" r="15.915" fill="transparent" stroke="#e4eeee" stroke-width="11"></circle>
      ${slices}
    </svg>
  `;
}

const OPPORTUNITY_DETAILS_COLORS = ['#00b894', '#121212', '#2d9cdb', '#f5a524', '#dc4c64', '#7b61ff', '#20c997', '#6c757d'];

function opportunityDetailsMetricId(prefix, key) {
  return `${prefix}:${encodeURIComponent(key)}`;
}

function renderOpportunityDetailsPie(groups, total, prefix, ariaLabel, emptyMessage) {
  if (!groups.length || !total) {
    return `<p class="empty-state">${escapeHtml(emptyMessage)}</p>`;
  }

  const entries = groups.map((group) => [group.label, group.value]);
  const allMetricId = opportunityDetailsMetricId(prefix, '__all__');
  return `
    <div class="opportunity-details-pie-layout">
      <button
        class="opportunity-details-pie-button"
        type="button"
        data-opportunity-details-drill="${escapeHtml(allMetricId)}"
        aria-label="Abrir todos os detalhes de ${escapeHtml(ariaLabel)}"
      >
        ${renderPieSvg(entries, total, OPPORTUNITY_DETAILS_COLORS, ariaLabel)}
        <span>Ver todas (${total})</span>
      </button>
      <div class="pie-legend opportunity-details-legend">
        ${groups.map((group, index) => `
          <button
            class="pie-legend-row pie-legend-button"
            type="button"
            data-opportunity-details-drill="${escapeHtml(opportunityDetailsMetricId(prefix, group.key))}"
            aria-label="Abrir ${escapeHtml(group.label)}"
          >
            <span class="legend-dot" style="background: ${OPPORTUNITY_DETAILS_COLORS[index % OPPORTUNITY_DETAILS_COLORS.length]}"></span>
            <strong>${escapeHtml(group.label)}</strong>
            <b>${group.value} (${formatPercent(group.value, total)})</b>
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function ensureOpportunityDetailsModal() {
  let modal = $('#opportunityDetailsModal');
  if (modal) return modal;

  modal = document.createElement('section');
  modal.id = 'opportunityDetailsModal';
  modal.className = 'modal hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'opportunityDetailsTitle');
  modal.innerHTML = `
    <div class="modal-card opportunity-details-modal-card">
      <div class="modal-heading">
        <div>
          <h2 id="opportunityDetailsTitle">Detalhes das oportunidades</h2>
          <span id="opportunityDetailsSummary"></span>
        </div>
        <button class="ghost-action" type="button" data-close-opportunity-details aria-label="Fechar">×</button>
      </div>
      <div class="opportunity-details-grid" id="opportunityDetailsContent"></div>
    </div>
  `;
  document.body.appendChild(modal);
  initPanelMaximizeControls();
  return modal;
}

function renderOpportunityDetailsModal() {
  const snapshot = buildOpportunityDetailsSnapshot();
  const modal = ensureOpportunityDetailsModal();
  const summary = $('#opportunityDetailsSummary', modal);
  const content = $('#opportunityDetailsContent', modal);
  if (summary) {
    summary.textContent = `${snapshot.openOpportunities.length} oportunidade(s) com status Open.`;
  }
  if (!content) return modal;

  content.innerHTML = `
    <section class="opportunity-details-chart-card" aria-labelledby="opportunityDetailsClientsTitle">
      <div class="opportunity-details-card-heading">
        <div>
          <h3 id="opportunityDetailsClientsTitle">Oportunidades por cliente</h3>
          <span>${snapshot.openOpportunities.length} oportunidade(s) aberta(s)</span>
        </div>
      </div>
      ${renderOpportunityDetailsPie(
        snapshot.clientGroups,
        snapshot.openOpportunities.length,
        'opportunityDetailsClient',
        'oportunidades abertas por cliente',
        'Nenhuma oportunidade aberta para distribuir por cliente.'
      )}
    </section>
    <section class="opportunity-details-chart-card" aria-labelledby="opportunityDetailsWorkingTitle">
      <div class="opportunity-details-card-heading">
        <div>
          <h3 id="opportunityDetailsWorkingTitle">Oportunidades em trabalho</h3>
          <span>Com candidato(s), distribuídas por responsável Alcateia</span>
        </div>
      </div>
      ${renderOpportunityDetailsPie(
        snapshot.ownerGroups,
        snapshot.workingOpportunities.length,
        'opportunityDetailsWorking',
        'oportunidades em trabalho por responsável Alcateia',
        'Nenhuma oportunidade aberta possui candidato ativo vinculado.'
      )}
    </section>
    <button
      class="opportunity-details-unattended-card"
      type="button"
      data-opportunity-details-drill="opportunityDetailsWithoutCandidates"
      aria-label="Abrir oportunidades sem candidatos vinculados"
    >
      <span>Sem candidatos vinculados</span>
      <strong>${snapshot.opportunitiesWithoutCandidates.length}</strong>
      <b>${formatCurrency(snapshot.withoutCandidatesValue)}</b>
      <small>Clique para ver os detalhes</small>
    </button>
  `;
  return modal;
}

function openOpportunityDetailsModal() {
  const modal = renderOpportunityDetailsModal();
  openSurfaceDialog(modal);
  $('[data-close-opportunity-details]', modal)?.focus();
}

function closeOpportunityDetailsModal() {
  closeSurfaceDialog('#opportunityDetailsModal');
}

function formatPercent(value, total) {
  if (!total) return '0%';
  return `${Math.round((value / total) * 100)}%`;
}

function calculateGrossMarginPercent(result, realized) {
  const realizedNumber = Number(realized || 0) * 1000;
  if (!realizedNumber) return 0;
  return Math.round(((Number(result || 0) / realizedNumber) * 100 + Number.EPSILON) * 100) / 100;
}

function formatGrossMargin(value) {
  return `${Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}%`;
}

function renderAverageTable() {
  $('#averageStageTable').innerHTML = state.stages
    .map((stage) => {
      const average = state.indicators.averageDaysByStage[stage] ?? 0;
      const volume = state.indicators.candidatesByStage[stage] ?? 0;
      return `<tr><td>${stage}</td><td>${average} dia(s)</td><td>${volume}</td></tr>`;
    })
    .join('');
}

function renderClients() {
  syncClientTimesheetModeField();
  updateClientOrgChartOptions();
  const filteredClients = state.clientListFilter
    ? state.clients.filter((client) => client.id === state.clientListFilter)
    : state.clients;
  $('#clientCount').textContent = filteredClients.length;
  $('#clientTable').innerHTML = filteredClients.length ? filteredClients
    .map(
      (client) => `
        <tr class="clickable-row" data-edit-client="${client.id}">
          <td><strong>${escapeHtml(client.customerName)}</strong></td>
          <td>${escapeHtml(client.primaryContactName || '-')}</td>
          <td>${escapeHtml(client.primaryContactEmail || '-')}</td>
          <td>${escapeHtml(client.primaryContactPhone || '-')}</td>
          <td>${escapeHtml(clientManagerName(client) || '-')}</td>
          <td>${client.usesTimesheet ? (client.timesheetMode === 'detailed' ? 'Detalhado' : 'Simplificado') : 'Não utiliza'}</td>
          <td>${escapeHtml(client.observation || '-')}</td>
          <td>
            <div class="row-actions">
              <button class="primary-action table-action" type="button" data-contact-client-for="${client.id}">
                Cadastrar contato
              </button>
              <button class="primary-action table-action" type="button" data-consult-contact-client-for="${client.id}">
                Consultar contatos
              </button>
            </div>
          </td>
        </tr>
      `
    )
    .join('') : '<tr><td colspan="8">Nenhum cliente encontrado para o filtro selecionado.</td></tr>';
}

function syncClientTimesheetModeField() {
  const form = $('#clientForm');
  const wrapper = $('[data-client-timesheet-mode]', form);
  const select = form?.elements?.timesheetMode;
  const enabled = Boolean(form?.elements?.usesTimesheet?.checked);
  if (wrapper) wrapper.hidden = !enabled;
  if (select) {
    select.required = enabled;
    select.disabled = !enabled;
    if (!enabled) select.value = '';
  }
}

function clientCsvRows(clientId = $('#clientCsvSelect')?.value || '') {
  return state.clients
    .filter((client) => !clientId || client.id === clientId)
    .slice()
    .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
    .map((client) => {
      const contacts = contactsForClient(client.id);
      return {
        Cliente: client.customerName || '',
        'Contato principal': client.primaryContactName || '',
        'Email contato principal': client.primaryContactEmail || '',
        'Telefone contato principal': client.primaryContactPhone || '',
        'Nome do gestor': clientManagerName(client) || '',
        'Qtd contatos cadastrados': contacts.length,
        Observacao: client.observation || ''
      };
    });
}

function contactOrgCard(contact, level, children = []) {
  const managerName = contactManagerName(contact);
  const ledNames = children.map((child) => child.name).filter(Boolean);
  return `
    <article class="client-org-card client-org-level-${Math.min(level, 5)}">
      <em>${children.length ? 'Gestor' : 'Contato'}</em>
      <strong>${escapeHtml(contact.name || '-')}</strong>
      <span>${escapeHtml(contact.role || 'Cargo não informado')}</span>
      <small>${escapeHtml(contact.area || 'Área não informada')}</small>
      <small><b>Gestor direto:</b> ${escapeHtml(managerName || 'Raiz do organograma')}</small>
      <small><b>Lidera:</b> ${ledNames.length ? escapeHtml(ledNames.join(', ')) : 'Sem liderados cadastrados'}</small>
      ${contact.email ? `<a href="mailto:${escapeHtml(contact.email)}">${escapeHtml(contact.email)}</a>` : ''}
      ${contact.phone ? `<small>${escapeHtml(contact.phone)}</small>` : ''}
    </article>
  `;
}

function contactsGroupedByManager(contacts = []) {
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  const byParent = new Map();
  contacts.forEach((contact) => {
    const parentId = byId.has(contact.parentContactId) ? contact.parentContactId : '';
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(contact);
  });

  const sortContacts = (items = []) => items
    .slice()
    .sort((first, second) => String(first.name || '').localeCompare(String(second.name || ''), 'pt-BR', { sensitivity: 'base' }));

  return { byId, byParent, sortContacts };
}

function clientOrgTree(contacts = [], client = null) {
  const { byId, byParent, sortContacts } = contactsGroupedByManager(contacts);
  const build = (contact, level = 1, visited = new Set()) => {
    if (!contact || visited.has(contact.id)) return '';
    const nextVisited = new Set(visited);
    nextVisited.add(contact.id);
    const children = sortContacts(byParent.get(contact.id) || []);
    return `
      <section class="client-org-node client-org-node-level-${Math.min(level, 5)}">
        ${contactOrgCard(contact, level, children)}
        ${children.length ? `
          <div class="client-org-children" aria-label="Liderados por ${escapeHtml(contact.name || 'contato')}">
            ${children.map((child) => build(child, level + 1, nextVisited)).join('')}
          </div>
        ` : ''}
      </section>
    `;
  };

  const roots = sortContacts(byParent.get('') || contacts.filter((contact) => !byId.has(contact.parentContactId)));
  const managerRootId = client?.managerContactId || '';
  const orderedRoots = managerRootId && roots.some((contact) => contact.id === managerRootId)
    ? [roots.find((contact) => contact.id === managerRootId), ...roots.filter((contact) => contact.id !== managerRootId)]
    : roots;

  return orderedRoots
    .map((contact) => build(contact, 1))
    .join('');
}

function clientOrgManagerSummary(contacts = []) {
  const { byParent, sortContacts } = contactsGroupedByManager(contacts);
  const managerRows = contacts
    .map((contact) => ({
      manager: contact,
      children: sortContacts(byParent.get(contact.id) || [])
    }))
    .filter((row) => row.children.length)
    .sort((first, second) => String(first.manager.name || '').localeCompare(String(second.manager.name || ''), 'pt-BR', { sensitivity: 'base' }));

  if (!managerRows.length) {
    return '<p class="empty-state">Nenhuma relação gestor/liderado cadastrada para este cliente.</p>';
  }

  return `
    <section class="client-org-manager-summary">
      <h3>Relação gestor / liderados</h3>
      <div class="client-org-manager-grid">
        ${managerRows.map(({ manager, children }) => `
          <article>
            <strong>Gestor: ${escapeHtml(manager.name || '-')}</strong>
            <span>Liderados diretos: ${escapeHtml(children.map((child) => child.name || '-').join(', '))}</span>
          </article>
        `).join('')}
      </div>
    </section>
  `;
}

function buildClientOrgChartMarkup(client) {
  if (!client) return '<p class="empty-state">Selecione um cliente para gerar o organograma de contatos.</p>';

  const contacts = contactsForClient(client.id);

  if (!contacts.length) {
    return `
      <div class="client-org-heading">
        <strong>${escapeHtml(client.customerName)}</strong>
        <span>Sem contatos cadastrados para organograma.</span>
      </div>
    `;
  }

  return `
    <div class="client-org-heading">
      <strong>${escapeHtml(client.customerName)}</strong>
      <span>Gestor do cliente: ${escapeHtml(clientManagerName(client) || 'não definido')}</span>
    </div>
    <div class="client-org-chart">
      ${clientOrgTree(contacts, client)}
    </div>
    ${clientOrgManagerSummary(contacts)}
  `;
}

function renderClientOrgChartReport(clientId = $('#clientOrgChartSelect')?.value || '') {
  const report = $('#clientOrgChartReport');
  if (!report) return;

  const client = state.clients.find((item) => item.id === clientId);
  report.innerHTML = buildClientOrgChartMarkup(client);
}

function safeFilename(value) {
  return normalizeSearchValue(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'relatorio';
}

function buildClientOrgChartDocument(clientId) {
  const client = state.clients.find((item) => item.id === clientId);
  if (!client) return '';
  const generatedAt = new Date().toLocaleString('pt-BR');
  const markup = buildClientOrgChartMarkup(client);
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Organograma - ${escapeHtml(client.customerName)}</title>
  <style>
    :root { --accent: #00b894; --accent-dark: #008f73; --border: #d9e7e7; --muted: #5f7070; --text: #101820; }
    * { box-sizing: border-box; }
    body { color: var(--text); font-family: Arial, Helvetica, sans-serif; margin: 28px; }
    header { border-bottom: 2px solid var(--border); margin-bottom: 24px; padding-bottom: 14px; }
    h1 { font-size: 28px; margin: 0 0 6px; }
    header p { color: var(--muted); margin: 0; }
    .client-org-heading { align-items: baseline; border-bottom: 1px solid var(--border); display: flex; gap: 16px; margin-bottom: 18px; padding-bottom: 12px; }
    .client-org-heading strong { font-size: 20px; }
    .client-org-heading span { color: var(--muted); }
    .client-org-chart { align-items: start; display: flex; gap: 28px; justify-content: center; min-width: 760px; padding: 6px 0 12px; }
    .client-org-node { align-items: center; display: flex; flex-direction: column; page-break-inside: avoid; position: relative; }
    .client-org-children { display: flex; gap: 16px; justify-content: center; margin-top: 34px; position: relative; }
    .client-org-children::before { background: var(--border); content: ""; height: 18px; left: 50%; position: absolute; top: -34px; width: 2px; }
    .client-org-children::after { background: var(--border); content: ""; height: 2px; left: 8%; position: absolute; right: 8%; top: -16px; }
    .client-org-children > .client-org-node::before { background: var(--border); content: ""; height: 16px; left: 50%; position: absolute; top: -16px; width: 2px; }
    .client-org-level { position: relative; page-break-inside: avoid; }
    .client-org-level + .client-org-level::before { background: var(--border); content: ""; height: 22px; left: 50%; position: absolute; top: -22px; width: 2px; }
    .client-org-level-label { color: var(--muted); display: block; font-size: 12px; font-weight: 800; margin-bottom: 8px; text-transform: uppercase; }
    .client-org-row { align-items: stretch; display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; position: relative; }
    .client-org-level + .client-org-level .client-org-row::before { background: var(--border); content: ""; height: 2px; left: 10%; position: absolute; right: 10%; top: -12px; }
    .client-org-card { background: #fff; border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 10px 24px rgba(15, 23, 42, 0.06); display: grid; gap: 5px; min-height: 112px; padding: 14px; position: relative; width: 230px; }
    .client-org-card em { color: var(--accent-dark); font-size: 11px; font-style: normal; font-weight: 900; text-transform: uppercase; }
    .client-org-card::before { background: var(--border); content: ""; height: 12px; left: 50%; position: absolute; top: -13px; width: 2px; }
    .client-org-level:first-child .client-org-card::before { display: none; }
    .client-org-card strong { font-size: 16px; }
    .client-org-card span, .client-org-card small, .client-org-card a { color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
    .client-org-card a { color: var(--accent-dark); text-decoration: none; }
    .client-org-level-1 { border-color: var(--accent); box-shadow: 0 10px 24px rgba(0, 184, 148, 0.14); }
    .client-org-level-1::after { background: var(--accent); content: ""; inset: 0 auto 0 0; position: absolute; width: 5px; }
    .client-org-manager-summary { border-top: 1px solid var(--border); margin-top: 18px; padding-top: 18px; }
    .client-org-manager-summary h3 { font-size: 16px; margin: 0 0 12px; }
    .client-org-manager-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); }
    .client-org-manager-grid article { background: #f7fbfb; border: 1px solid var(--border); border-radius: 8px; display: grid; gap: 6px; padding: 12px; }
    .client-org-manager-grid span { color: var(--muted); overflow-wrap: anywhere; }
    .empty-state { color: var(--muted); }
    @media print { body { margin: 14mm; } .client-org-card { box-shadow: none; } }
  </style>
</head>
<body>
  <header>
    <h1>Organograma de contatos</h1>
    <p>Cliente: ${escapeHtml(client.customerName)} | Gerado em ${escapeHtml(generatedAt)}</p>
  </header>
  <main>${markup}</main>
</body>
</html>`;
}

function selectedClientForContacts() {
  return state.clients.find((client) => client.id === state.editing.clientId) || null;
}

function openContactClientModal(contact = null) {
  const client = selectedClientForContacts();
  if (!client) {
    toast('Salve ou selecione um cliente antes de cadastrar contatos.');
    return;
  }

  const modal = $('#contactClientModal');
  const context = $('#contactClientModalContext');
  const title = $('#contactClientModalTitle');
  const form = $('#contactClientForm');
  if (!modal || !form) return;

  if (contact) {
    state.editing.contactClientId = contact.id;
    updateContactParentOptions(contact.parentContactId || '', contact.id);
    fillForm('#contactClientForm', {
      clientId: contact.clientId,
      name: contact.name,
      area: contact.area,
      role: contact.role,
      parentContactId: contact.parentContactId || '',
      phone: contact.phone,
      email: contact.email
    }, 'Atualizar contato');
    if (title) title.textContent = 'Atualizar contato';
  } else {
    clearEditing(form, 'contactClientId', 'Cadastrar contato');
    form.elements.clientId.value = client.id;
    updateContactParentOptions('', '');
    if (title) title.textContent = 'Cadastrar contato';
  }

  if (context) context.textContent = `Cliente: ${client.customerName}`;
  openSurfaceDialog(modal);
  form.elements.name?.focus();
}

function closeContactClientModal() {
  closeSurfaceDialog('#contactClientModal');
}

function renderContactClientListModal() {
  const client = selectedClientForContacts();
  const table = $('#contactClientListModalTable');
  const context = $('#contactClientListModalContext');
  if (!table || !context) return;

  if (!client) {
    context.textContent = 'Cliente não selecionado';
    table.innerHTML = '<tr><td colspan="7">Selecione um cliente para consultar contatos.</td></tr>';
    return;
  }

  const contacts = contactsForClient(client.id);
  const rows = contactTreeRows(contacts);

  context.textContent = `Cliente: ${client.customerName} · ${contacts.length} contato(s)`;
  table.innerHTML = contacts.length
    ? rows.map(({ contact, level }) => `
      <tr>
        <td><strong>${renderContactNameWithLevel(contact, level)}</strong></td>
        <td>${escapeHtml(contact.area || '-')}</td>
        <td>${escapeHtml(contact.role || '-')}</td>
        <td>${escapeHtml(contactManagerName(contact) || '-')}</td>
        <td>${escapeHtml(contact.phone || '-')}</td>
        <td>${escapeHtml(contact.email || '-')}</td>
        <td>
          <div class="row-actions">
            <button class="primary-action table-action" type="button" data-modal-edit-contact-client="${contact.id}">Alterar</button>
            <button class="ghost-action table-action" type="button" data-modal-delete-contact-client="${contact.id}">Excluir</button>
          </div>
        </td>
      </tr>
    `).join('')
    : '<tr><td colspan="7">Nenhum contato cadastrado para este cliente.</td></tr>';
}

function openContactClientListModal(client) {
  if (!client) {
    toast('Cliente não encontrado.');
    return;
  }

  state.editing.clientId = client.id;
  state.editing.contactClientId = '';
  closeContactClientModal();
  renderContactClients();
  renderContactClientListModal();
  openSurfaceDialog('#contactClientListModal');
}

function closeContactClientListModal() {
  closeSurfaceDialog('#contactClientListModal');
}

function renderContactClients() {
  const client = selectedClientForContacts();
  const contacts = client
    ? state.contactClients.filter((contact) => contact.clientId === client.id)
    : [];
  const table = $('#contactClientTable');
  const count = $('#contactClientCount');
  const context = $('#contactClientContext');

  if (!table || !count || !context) return;

  count.textContent = contacts.length;
  context.textContent = client
    ? `Cliente: ${client.customerName}`
    : 'Selecione um cliente para cadastrar contatos';

  if (!client) {
    table.innerHTML = '<tr><td colspan="7">Selecione um cliente para visualizar contatos.</td></tr>';
    return;
  }

  const rows = contactTreeRows(contactsForClient(client.id));
  table.innerHTML = contacts.length
    ? rows.map(({ contact, level }) => `
      <tr class="clickable-row" data-edit-contact-client="${contact.id}">
        <td><strong>${renderContactNameWithLevel(contact, level)}</strong></td>
        <td>${escapeHtml(contact.area || '-')}</td>
        <td>${escapeHtml(contact.role || '-')}</td>
        <td>${escapeHtml(contactManagerName(contact) || '-')}</td>
        <td>${escapeHtml(contact.phone || '-')}</td>
        <td>${escapeHtml(contact.email || '-')}</td>
        <td><button class="ghost-action" type="button" data-delete-contact-client="${contact.id}" aria-label="Excluir contato">Excluir</button></td>
      </tr>
    `).join('')
    : '<tr><td colspan="7">Nenhum contato cadastrado para este cliente.</td></tr>';
}

function formatFaturamentoMonth(monthYear) {
  return formatMonthLabel(monthYear || '');
}

function getFilteredFaturamento() {
  const monthYear = state.faturamentoFilter.monthYear || $('#faturamentoMonthFilter')?.value || '';
  if (!monthYear) return state.faturamento;
  return state.faturamento.filter((item) => item.monthYear === monthYear);
}

function faturamentoCsvRows(rows = state.faturamento) {
  return rows
    .slice()
    .sort((first, second) => String(first.monthYear).localeCompare(String(second.monthYear)))
    .map((item) => ({
      'Mes / Ano': formatFaturamentoMonth(item.monthYear),
      Previsto: formatCurrency(item.forecast),
      Realizado: formatCurrency(item.realized),
      'Acumulado Crescimento': formatCurrency(item.accumulatedGrowth),
      'Acumulado Realizado': formatCurrency(item.accumulatedRealized),
      Resultado: formatCurrency(item.result),
      'Gross Margin': formatGrossMargin(item.grossMargin)
    }));
}

function renderFaturamento() {
  const monthFilter = $('#faturamentoMonthFilter');
  if (monthFilter) {
    monthFilter.value = state.faturamentoFilter.monthYear || '';
  }

  const faturamento = getFilteredFaturamento().slice().sort((first, second) => String(second.monthYear).localeCompare(String(first.monthYear)));
  const countElement = $('#faturamentoCount');
  const table = $('#faturamentoTable');
  if (!countElement || !table) return;

  countElement.textContent = faturamento.length;
  table.innerHTML = faturamento
    .map((item) => `
      <tr class="clickable-row" data-edit-faturamento="${item.id}">
        <td><strong>${formatFaturamentoMonth(item.monthYear)}</strong></td>
        <td>${formatCurrency(item.forecast)}</td>
        <td>${formatCurrency(item.realized)}</td>
        <td>${formatCurrency(item.accumulatedGrowth)}</td>
        <td>${formatCurrency(item.accumulatedRealized)}</td>
        <td>${formatCurrency(item.result)}</td>
        <td>${formatGrossMargin(item.grossMargin)}</td>
      </tr>
    `)
    .join('');
}

function renderOpportunityFilters() {
  const typeSelect = $('#opportunityFilterType');
  const valueSelect = $('#opportunityFilterValue');
  const statusSelect = $('#opportunityStatusFilter');
  const closingMonthInput = $('#opportunityClosingMonthFilter');
  if (!typeSelect || !valueSelect) return;

  const type = state.opportunityFilter.type || typeSelect.value;
  const selectedValue = state.opportunityFilter.value || valueSelect.value || '';
  const selectedStatus = state.opportunityFilter.status || statusSelect?.value || '';
  let valueOptions = [{ value: '', label: 'Todos' }];

  typeSelect.value = type;
  if (type === 'client') {
    const clientIds = new Set(state.opportunities.map((opportunity) => opportunity.clientId).filter(Boolean));
    valueOptions = valueOptions.concat(
      state.clients
        .filter((client) => clientIds.has(client.id))
        .slice()
        .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
        .map((client) => ({ value: client.id, label: client.customerName }))
    );
  }

  if (type === 'name') {
    const owners = [...new Set(state.opportunities.map((opportunity) => String(opportunity.owner || '').trim()).filter(Boolean))];
    valueOptions = valueOptions.concat(
      owners
        .sort((first, second) => first.localeCompare(second, 'pt-BR', { sensitivity: 'base' }))
        .map((owner) => ({ value: owner, label: owner }))
    );
  }

  if (type === 'opportunity') {
    valueOptions = valueOptions.concat(
      state.opportunities
        .slice()
        .sort(byOpportunityCode)
        .map((opportunity) => ({
          value: opportunity.id,
          label: opportunityLabel(opportunity)
        }))
    );
  }

  valueSelect.disabled = !type;
  valueSelect.innerHTML = valueOptions
    .map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`)
    .join('');
  valueSelect.value = type && valueOptions.some((option) => option.value === selectedValue) ? selectedValue : '';
  state.opportunityFilter.value = valueSelect.value;

  if (statusSelect) {
    const statusOptions = [{ value: '', label: 'Todos' }].concat(
      state.opportunityStatuses.map((status) => ({ value: status, label: status }))
    );
    statusSelect.innerHTML = statusOptions.map((option) => `<option value="${option.value}">${option.label}</option>`).join('');
    statusSelect.value = statusOptions.some((option) => option.value === selectedStatus) ? selectedStatus : '';
    state.opportunityFilter.status = statusSelect.value;
  }

  if (closingMonthInput) {
    closingMonthInput.value = state.opportunityFilter.closingMonth || closingMonthInput.value || '';
  }
}

function getFilteredOpportunities() {
  const { type, value, status, closingMonth } = state.opportunityFilter;
  const normalizedValue = normalizeText(value);
  let opportunities = state.opportunities;
  const hasUserFilter = Boolean((type && value) || status || closingMonth);

  if (!hasUserFilter) {
    return opportunities.filter((opportunity) => opportunity.status === 'Open');
  }

  if (type === 'client') {
    opportunities = opportunities.filter((opportunity) => {
      if (!normalizedValue) return true;
      const client = state.clients.find((item) => item.id === opportunity.clientId);
      return opportunity.clientId === value || normalizeText(client?.customerName).includes(normalizedValue);
    });
  }

  if (type === 'name') {
    opportunities = opportunities.filter((opportunity) => {
      if (!normalizedValue) return true;
      return normalizeText(opportunity.owner).includes(normalizedValue);
    });
  }

  if (type === 'opportunity') {
    opportunities = opportunities.filter((opportunity) => {
      if (!normalizedValue) return true;
      return opportunity.id === value
        || normalizeText(`${opportunity.opportunity || ''} ${opportunity.opportunityCode || ''}`).includes(normalizedValue);
    });
  }

  if (status) {
    opportunities = opportunities.filter((opportunity) => opportunity.status === status);
  }

  if (closingMonth) {
    opportunities = opportunities.filter((opportunity) => String(opportunity.closingDate || '').slice(0, 7) === closingMonth);
  }

  return opportunities;
}

function renderOpportunities() {
  const opportunities = getFilteredOpportunities();
  $('#opportunityCount').textContent = opportunities.length;
  $('#opportunityTable').innerHTML = opportunities
    .map((opportunity) => {
      const client = state.clients.find((item) => item.id === opportunity.clientId);
      const contact = state.contactClients.find((item) => item.id === opportunity.contactClientId);
      const linkedCandidateCount = linkedCandidatesForOpportunity(opportunity.id).length;
      const needsCandidates = opportunity.status === 'Open' && linkedCandidateCount < 3;
      return `
        <tr class="clickable-row ${needsCandidates ? 'opportunity-needs-candidates' : ''}" data-edit-opportunity="${opportunity.id}">
          <td><strong>${opportunity.opportunity}</strong></td>
          <td>${opportunity.opportunityCode || '-'}</td>
          <td>${escapeHtml(opportunity.clientOpportunityCode || '-')}</td>
          <td>${client?.customerName || 'Cliente nao encontrado'}</td>
          <td>${contact ? escapeHtml(contactClientLabel(contact)) : '-'}</td>
          <td>${opportunity.status}</td>
          <td>${opportunity.openingDate || '-'}</td>
          <td>${opportunity.closingDate || '-'}</td>
          <td>${opportunity.model || '-'}</td>
          <td>${escapeHtml(opportunity.contractType || '-')}</td>
          <td>${escapeHtml(opportunity.workModel || '-')}</td>
          <td>${opportunity.owner || '-'}</td>
          <td>${opportunity.quantity ?? 0}</td>
          <td>${opportunity.closedQuantity ?? 0}</td>
          <td>${formatCurrency(opportunity.contractValue)}</td>
          <td>${escapeHtml(opportunity.jobDescription || '-')}</td>
          <td>${opportunity.observation || '-'}</td>
          <td><button class="primary-action compact-action" type="button" data-open-opportunity-candidates="${opportunity.id}">Candidatos (${linkedCandidateCount})</button></td>
        </tr>
      `;
    })
    .join('');
}

function linkedCandidateKey(candidate = {}) {
  return String(candidate.curriculumId || candidate.email || candidate.name || candidate.id || '').trim().toLowerCase();
}

function linkedCandidatesForOpportunity(opportunityId) {
  const merged = [
    ...state.candidates
      .filter((candidate) => candidate.opportunityId === opportunityId && candidate.stage !== 'Reprovado')
      .map((candidate) => ({ ...candidate, linkedCollection: 'candidates' })),
    ...state.selectedCandidates
      .filter((candidate) => candidate.opportunityId === opportunityId && candidate.stage !== 'Reprovado')
      .map((candidate) => ({ ...candidate, linkedCollection: 'selectedCandidates' }))
  ];
  const unique = new Map();
  merged.forEach((candidate) => {
    const key = linkedCandidateKey(candidate);
    if (key && !unique.has(key)) unique.set(key, candidate);
  });
  return [...unique.values()];
}

function activeCandidatesForOpportunity(opportunityId) {
  return linkedCandidatesForOpportunity(opportunityId);
}

function ensureOpportunityCandidatesModal() {
  let modal = $('#opportunityCandidatesModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'opportunityCandidatesModal';
  modal.className = 'modal-backdrop hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'opportunityCandidatesTitle');
  modal.innerHTML = `
    <section class="modal-card opportunity-candidates-card">
      <div class="modal-heading">
        <div><h2 id="opportunityCandidatesTitle">Candidatos da oportunidade</h2><span id="opportunityCandidatesSummary"></span></div>
        <div class="heading-actions">
          <button class="primary-action" type="button" data-add-opportunity-candidates>Incluir novos candidatos</button>
          <button class="surface-window-control surface-close-button" type="button" data-close-opportunity-candidates aria-label="Fechar painel" title="Fechar"></button>
        </div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Candidato</th><th>Etapa</th><th>Aderência</th><th>Ações</th></tr></thead><tbody id="opportunityCandidatesTable"></tbody></table></div>
    </section>`;
  document.body.appendChild(modal);
  initPanelMaximizeControls();
  return modal;
}

function opportunityCandidateActionCell(candidate) {
  const candidateId = escapeHtml(candidate.id || '');
  const collection = escapeHtml(candidate.linkedCollection || '');
  const outreachActions = `
    <button class="primary-action compact-action" type="button" data-outreach-opportunity-candidate="${candidateId}" data-outreach-channel="email" data-outreach-collection="${collection}">E-mail</button>
    <button class="primary-action compact-action" type="button" data-outreach-opportunity-candidate="${candidateId}" data-outreach-channel="whatsapp" data-outreach-collection="${collection}">WhatsApp</button>`;
  const workflowActions = candidate.linkedCollection === 'candidates'
    ? `<button class="ghost-action compact-action" type="button" data-opportunity-move-candidate="${candidateId}">Mover</button><button class="danger-action compact-action" type="button" data-reject-opportunity-candidate="${candidateId}">Reprovado</button>`
    : `<button class="primary-action compact-action" type="button" data-opportunity-move-selected-candidate="${candidateId}">Mover</button><button class="danger-action compact-action" type="button" data-reject-selected-opportunity-candidate="${candidateId}">Reprovado</button>`;
  const selectedTag = candidate.linkedCollection === 'selectedCandidates' ? '<span class="tag opportunity-candidate-selected-tag">Selecionado</span>' : '';
  return `${selectedTag}<div class="stage-actions opportunity-candidate-actions">${outreachActions}${workflowActions}</div>`;
}

function renderOpportunityCandidatesModal(opportunityId) {
  const modal = ensureOpportunityCandidatesModal();
  const opportunity = state.opportunities.find((item) => item.id === opportunityId);
  if (!opportunity) return;
  state.editing.viewingOpportunityCandidatesId = opportunityId;
  const candidates = activeCandidatesForOpportunity(opportunityId);
  $('#opportunityCandidatesSummary', modal).textContent = `${opportunityLabel(opportunity)} · ${candidates.length} candidato(s) ativo(s)`;
  $('#opportunityCandidatesTable', modal).innerHTML = candidates.length ? candidates.map((candidate) => `
    <tr><td><strong>${escapeHtml(candidate.name || '-')}</strong></td><td><span class="tag">${escapeHtml(candidate.stage || 'Triagem')}</span></td><td><span class="score">${candidate.aderencia ?? candidate.score ?? 0}%</span></td><td>${opportunityCandidateActionCell(candidate)}</td></tr>`).join('') : '<tr><td colspan="4">Nenhum candidato ativo vinculado a esta oportunidade.</td></tr>';
  openSurfaceDialog(modal);
}

async function prepareOpportunityCandidateOutreach(button) {
  const opportunityId = state.editing.viewingOpportunityCandidatesId;
  const candidateId = String(button?.dataset.outreachOpportunityCandidate || '').trim();
  const channel = String(button?.dataset.outreachChannel || '').trim();
  const collection = String(button?.dataset.outreachCollection || '').trim();
  if (!opportunityId || !candidateId || !['email', 'whatsapp'].includes(channel)) return;

  const pendingWindow = window.open('about:blank', '_blank');
  if (pendingWindow) {
    pendingWindow.opener = null;
    pendingWindow.document.title = 'Preparando abordagem';
    pendingWindow.document.body.textContent = channel === 'email'
      ? 'Preparando rascunho no Outlook...'
      : 'Preparando conversa no WhatsApp...';
  }

  const defaultLabel = channel === 'email' ? 'E-mail' : 'WhatsApp';
  const originalText = setSubmitButtonBusy(button, 'Preparando...');
  try {
    const result = await api(`/api/opportunities/${encodeURIComponent(opportunityId)}/candidates/${encodeURIComponent(candidateId)}/outreach`, {
      method: 'POST',
      body: JSON.stringify({ channel, collection })
    });
    if (result.observation && !(state.recordObservations || []).some((item) => item.id === result.observation.id)) {
      state.recordObservations.push(result.observation);
    }
    if (pendingWindow) {
      pendingWindow.location.replace(result.url);
    } else {
      window.location.href = result.url;
    }
    toast(channel === 'email'
      ? 'Rascunho aberto no Outlook. Nenhum e-mail foi enviado automaticamente.'
      : 'Conversa aberta no WhatsApp. Nenhuma mensagem foi enviada automaticamente.');
  } catch (error) {
    pendingWindow?.close();
    toast(error.message || `Não foi possível preparar a abordagem por ${defaultLabel}.`);
  } finally {
    restoreSubmitButton(button, originalText || defaultLabel);
  }
}

function closeOpportunityCandidatesModal() {
  state.editing.viewingOpportunityCandidatesId = '';
  closeSurfaceDialog('#opportunityCandidatesModal');
}

function ensureOpportunityCandidateSearchModal() {
  let modal = $('#opportunityCandidateSearchModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'opportunityCandidateSearchModal';
  modal.className = 'modal-backdrop hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'opportunityCandidateSearchTitle');
  modal.innerHTML = `
    <section class="modal-card opportunity-candidate-search-card">
      <div class="modal-heading">
        <div><h2 id="opportunityCandidateSearchTitle">Procurar candidatos no Banco Alcateia</h2><span id="opportunityCandidateSearchSummary"></span></div>
        <button class="surface-window-control surface-close-button" type="button" data-close-opportunity-candidate-search aria-label="Fechar painel" title="Fechar"></button>
      </div>
      <div class="dashboard-analytics-toolbar opportunity-candidate-search-toolbar">
        <label>Nome ou skill<input id="opportunityCandidateSearchQuery" type="search" placeholder="Digite o nome ou a skill"></label>
        <button class="primary-action" id="opportunityCandidateSearchButton" type="button">Pesquisar</button>
        <span id="opportunityCandidateSearchCount"></span>
      </div>
      <p class="form-help" id="opportunityCandidateSearchStatus">Informe um nome ou uma skill e clique em Pesquisar.</p>
      <div class="table-wrap opportunity-candidate-search-table-wrap">
        <table>
          <thead><tr><th>Selecionar</th><th>Profissional</th><th>Aderência</th><th>Classificação</th><th>Evidências</th></tr></thead>
          <tbody id="opportunityCandidateSearchTable"></tbody>
        </table>
      </div>
      <div class="candidate-stage-move-actions">
        <button class="secondary-action" type="button" data-close-opportunity-candidate-search>Cancelar</button>
        <button class="primary-action" id="linkOpportunityCandidatesButton" type="button">Vincular selecionados</button>
      </div>
    </section>`;
  document.body.appendChild(modal);
  initPanelMaximizeControls();
  modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-opportunity-candidate-search]') || event.target === modal) closeOpportunityCandidateSearch();
  });
  $('#opportunityCandidateSearchButton', modal)?.addEventListener('click', searchOpportunityCandidates);
  $('#opportunityCandidateSearchQuery', modal)?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      searchOpportunityCandidates();
    }
  });
  $('#linkOpportunityCandidatesButton', modal)?.addEventListener('click', linkSelectedOpportunityCandidates);
  return modal;
}

function renderOpportunityCandidateSearchRows(results = []) {
  const modal = ensureOpportunityCandidateSearchModal();
  $('#opportunityCandidateSearchTable', modal).innerHTML = results.length ? results.map((candidate) => `
    <tr>
      <td><input type="checkbox" data-opportunity-candidate-result value="${escapeHtml(candidate.curriculumId)}"></td>
      <td><strong>${escapeHtml(candidate.name || '-')}</strong><br><small>Banco Alcateia</small></td>
      <td><span class="score">${Number(candidate.score || 0)}%</span></td>
      <td><span class="tag">${escapeHtml(candidate.classification || 'análise')}</span></td>
      <td>${escapeHtml(candidate.observation || (candidate.matchedMandatorySkills || []).join(', ') || '-')}</td>
    </tr>`).join('') : '<tr><td colspan="5">Nenhum profissional encontrado para o filtro informado.</td></tr>';
  $('#opportunityCandidateSearchCount', modal).textContent = `${results.length} resultado(s)`;
}

function openOpportunityCandidateSearch(opportunityId) {
  const opportunity = state.opportunities.find((item) => item.id === opportunityId);
  if (!opportunity) return;
  const modal = ensureOpportunityCandidateSearchModal();
  state.editing.searchingOpportunityCandidatesId = opportunityId;
  state.opportunityCandidateSearchResults = [];
  $('#opportunityCandidateSearchSummary', modal).textContent = opportunityLabel(opportunity);
  $('#opportunityCandidateSearchStatus', modal).textContent = 'Informe um nome ou uma skill e clique em Pesquisar.';
  $('#opportunityCandidateSearchTable', modal).innerHTML = '<tr><td colspan="5">A pesquisa ainda não foi iniciada.</td></tr>';
  $('#opportunityCandidateSearchCount', modal).textContent = '';
  $('#opportunityCandidateSearchQuery', modal).value = '';
  openSurfaceDialog(modal);
  $('#opportunityCandidateSearchQuery', modal)?.focus();
}

async function searchOpportunityCandidates() {
  const modal = ensureOpportunityCandidateSearchModal();
  const opportunityId = state.editing.searchingOpportunityCandidatesId;
  const query = String($('#opportunityCandidateSearchQuery', modal)?.value || '').trim();
  if (!query) { toast('Informe o nome ou a skill para pesquisar.'); return; }
  const button = $('#opportunityCandidateSearchButton', modal);
  const originalText = setSubmitButtonBusy(button, 'Pesquisando...');
  state.opportunityCandidateSearchResults = [];
  $('#opportunityCandidateSearchStatus', modal).textContent = 'Consultando exclusivamente o Banco de Talentos da Alcateia...';
  $('#opportunityCandidateSearchTable', modal).innerHTML = '<tr><td colspan="5">Pesquisa em andamento...</td></tr>';
  $('#opportunityCandidateSearchCount', modal).textContent = '';
  try {
    const response = await api(`/api/opportunities/${encodeURIComponent(opportunityId)}/candidate-search`, {
      method: 'POST', body: JSON.stringify({ query })
    });
    state.opportunityCandidateSearchResults = response.results || [];
    $('#opportunityCandidateSearchStatus', modal).textContent = `${response.totalFound || 0} candidato(s) encontrado(s) para “${query}”. Aderência calculada para ${response.coreSkill}. Fonte exclusiva: Alcateia.`;
    renderOpportunityCandidateSearchRows(state.opportunityCandidateSearchResults);
  } catch (error) {
    $('#opportunityCandidateSearchStatus', modal).textContent = error.message || 'Não foi possível pesquisar candidatos.';
    $('#opportunityCandidateSearchTable', modal).innerHTML = '<tr><td colspan="5">Pesquisa não concluída.</td></tr>';
  } finally {
    restoreSubmitButton(button, originalText || 'Pesquisar');
  }
}

function closeOpportunityCandidateSearch() {
  state.editing.searchingOpportunityCandidatesId = '';
  state.opportunityCandidateSearchResults = [];
  closeSurfaceDialog('#opportunityCandidateSearchModal');
}

function nearestAderenciaOption(score) {
  return state.aderenciaOptions.reduce((nearest, option) => (
    Math.abs(Number(option) - Number(score || 0)) < Math.abs(Number(nearest) - Number(score || 0)) ? option : nearest
  ), state.aderenciaOptions[0] || 0);
}

async function linkSelectedOpportunityCandidates() {
  const modal = $('#opportunityCandidateSearchModal');
  const opportunityId = state.editing.searchingOpportunityCandidatesId;
  const selectedIds = $$('[data-opportunity-candidate-result]:checked', modal).map((input) => input.value);
  if (!selectedIds.length) { toast('Selecione ao menos um profissional.'); return; }
  const button = $('#linkOpportunityCandidatesButton', modal);
  const original = setSubmitButtonBusy(button, 'Vinculando...');
  let linked = 0;
  const errors = [];
  for (const curriculumId of selectedIds) {
    const result = state.opportunityCandidateSearchResults.find((candidate) => candidate.curriculumId === curriculumId);
    if (!result) continue;
    try {
      const candidate = await api('/api/candidates', {
        method: 'POST',
        body: JSON.stringify({
          name: result.name,
          curriculumId,
          opportunityId,
          stage: 'Triagem',
          aderencia: nearestAderenciaOption(result.score),
          source: 'ALCATEIA',
          observation: `Vinculado pela busca interna da oportunidade. Aderência técnica calculada: ${Number(result.score || 0)}%.`
        })
      });
      upsertStateItem('candidates', candidate);
      linked += 1;
    } catch (error) {
      errors.push(`${result.name}: ${error.message}`);
    }
  }
  restoreSubmitButton(button, original || 'Vincular selecionados');
  renderOpportunities();
  if (linked) {
    closeOpportunityCandidateSearch();
    renderOpportunityCandidatesModal(opportunityId);
  }
  toast(errors.length ? `${linked} vinculado(s). ${errors.length} não vinculado(s).` : `${linked} candidato(s) vinculado(s) à oportunidade.`);
}

function requestCandidateRejection(candidate) {
  return new Promise((resolve) => {
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.id = 'candidateRejectionConfirm';
    modal.style.zIndex = '20000';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'candidateRejectionTitle');
    modal.innerHTML = '<section class="modal-card"><h2 id="candidateRejectionTitle">Reprovar candidato</h2><p data-rejection-summary></p><p>O histórico será preservado. O sistema tentará enviar o aviso e registrará o resultado.</p><form class="form-grid"><label class="full">Motivo (opcional)<textarea name="reason" rows="3"></textarea></label><div class="full"><button class="danger-action" type="submit">Confirmar reprovação</button> <button class="ghost-action" type="button" data-cancel-rejection>Cancelar</button></div></form></section>';
    modal.querySelector('[data-rejection-summary]').textContent = 'Reprovar ' + (candidate.name || 'candidato') + ' somente nesta oportunidade?';
    const reason = modal.querySelector('[name="reason"]');
    const opportunity = state.opportunities.find(item => item.id === candidate.opportunityId);
    if (opportunity?.status === 'Closed') reason.value = 'Oportunidade encerrada (Closed).';
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey);
      modal.remove();
      resolve(value);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); finish(null); }
    };
    modal.querySelector('form').addEventListener('submit', event => { event.preventDefault(); finish(reason.value.trim()); });
    modal.querySelector('[data-cancel-rejection]').addEventListener('click', () => finish(null));
    modal.addEventListener('click', event => { if (event.target === modal) finish(null); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(modal);
    reason.focus();
  });
}

async function rejectOpportunityCandidate(candidate) {
  const reason = await requestCandidateRejection(candidate);
  if (reason === null) return;

  const savedCandidate = await api(`/api/candidates/${candidate.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ stage: 'Reprovado', rejectionReason: reason.trim() })
  });
  upsertStateItem('candidates', savedCandidate);
  render();
  if (state.editing.viewingOpportunityCandidatesId) {
    renderOpportunityCandidatesModal(state.editing.viewingOpportunityCandidatesId);
  }
  toast(candidateMovementFeedback(savedCandidate, `${candidate.name || 'Candidato'} reprovado somente nesta oportunidade.`));
}

async function rejectSelectedOpportunityCandidate(candidate) {
  const reason = await requestCandidateRejection(candidate);
  if (reason === null) return;
  const result = await api(`/api/selected-candidates/${encodeURIComponent(candidate.id)}/reject`, {
    method: 'POST',
    body: JSON.stringify({ rejectionReason: reason.trim() })
  });
  if (result.selectedCandidate) upsertStateItem('selectedCandidates', result.selectedCandidate);
  (result.candidates || []).forEach((savedCandidate) => upsertStateItem('candidates', savedCandidate));
  render();
  if (state.editing.viewingOpportunityCandidatesId) {
    renderOpportunityCandidatesModal(state.editing.viewingOpportunityCandidatesId);
  }
  toast(candidateMovementFeedback({ notification: result.notification }, `${candidate.name || 'Candidato'} reprovado somente nesta oportunidade.`));
}

function candidateMovementFeedback(candidate, message) {
  const notification = candidate.notification;
  if (notification?.status === 'sent') return `${message} E-mail enviado.`;
  if (notification?.status === 'failed') return `${message} Falha no envio do e-mail; verifique a configuração de envio.`;
  if (notification?.status === 'skipped') return `${message} E-mail não enviado: candidato sem endereço válido.`;
  return message;
}


function isApprovedOpportunityCandidate(candidate) {
  return candidate?.approved === true || candidate?.stage === 'Aprovado' || candidate?.status === 'Aprovado';
}

function approvedCandidatesForOpportunity(opportunityId) {
  return state.candidates.filter((candidate) => (
    candidate.opportunityId === opportunityId && isApprovedOpportunityCandidate(candidate)
  ));
}

function wonApprovalOptionsForOpportunity(opportunityId) {
  const existingCandidateKeys = new Set(state.candidates
    .filter((candidate) => candidate.opportunityId === opportunityId)
    .flatMap((candidate) => [
      `id:${candidate.id}`,
      `curr:${candidate.curriculumId || ''}`,
      `name:${normalizeText(candidate.name || '')}`
    ]));

  const interviewed = state.candidates
    .filter((candidate) => candidate.opportunityId === opportunityId && !isApprovedOpportunityCandidate(candidate))
    .map((candidate) => ({
      type: 'candidate',
      id: candidate.id,
      name: candidate.name || '-',
      detail: `Etapa atual: ${candidate.stage || '-'}`
    }));

  const selected = state.selectedCandidates
    .filter((candidate) => {
      if (candidate.opportunityId !== opportunityId) return false;
      const keys = [
        `curr:${candidate.curriculumId || candidate.curriculumControlId || ''}`,
        `name:${normalizeText(candidate.name || '')}`
      ];
      return !keys.some((key) => existingCandidateKeys.has(key));
    })
    .map((candidate) => ({
      type: 'selected',
      id: candidate.id,
      name: candidate.name || '-',
      detail: `Candidato selecionado${candidate.score !== undefined ? ` - aderência ${candidate.score}%` : ''}`
    }));

  return [...interviewed, ...selected].sort((first, second) => (
    String(first.name || '').localeCompare(String(second.name || ''), 'pt-BR', { sensitivity: 'base' })
  ));
}

function ensureWonApprovalModal() {
  let modal = $('#wonApprovalModal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'wonApprovalModal';
  modal.className = 'modal-backdrop hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'wonApprovalTitle');
  modal.innerHTML = `
    <section class="modal-card won-approval-card">
      <div class="modal-heading">
        <div>
          <h2 id="wonApprovalTitle">Aprovar consultor</h2>
          <span id="wonApprovalSummary">Obrigatório para alterar a oportunidade para WON</span>
        </div>
        <button class="surface-window-control surface-close-button" type="button" data-close-won-approval aria-label="Fechar painel" title="Fechar"></button>
      </div>
      <div class="won-approval-body">
        <p class="helper-text" id="wonApprovalMessage"></p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Consultor</th>
                <th>Origem / etapa</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody id="wonApprovalTable"></tbody>
          </table>
        </div>
      </div>
      <div class="modal-actions">
        <button class="secondary-action" type="button" data-close-won-approval>Voltar</button>
      </div>
    </section>
  `;
  document.body.appendChild(modal);
  modal.addEventListener('click', (event) => {
    const approveButton = event.target.closest('[data-approve-won-consultant]');
    if (approveButton) {
      approveWonConsultantAndSave(approveButton);
      return;
    }
    if (event.target === modal || event.target.closest('[data-close-won-approval]')) {
      closeWonApprovalModal();
    }
  });
  initPanelMaximizeControls();
  return modal;
}

function closeWonApprovalModal() {
  state.pendingWonOpportunitySave = null;
  closeSurfaceDialog('#wonApprovalModal');
}

function openWonApprovalModal(opportunityId, payload, editingId) {
  const modal = ensureWonApprovalModal();
  const opportunity = state.opportunities.find((item) => item.id === opportunityId);
  const options = wonApprovalOptionsForOpportunity(opportunityId);
  state.pendingWonOpportunitySave = { opportunityId, payload, editingId };

  const summary = $('#wonApprovalSummary');
  if (summary) summary.textContent = opportunity ? opportunityLabel(opportunity) : 'Obrigatório para alterar a oportunidade para WON';

  const message = $('#wonApprovalMessage');
  if (message) {
    message.textContent = options.length
      ? 'Escolha o consultor que ficará aprovado nessa oportunidade. Depois da confirmação, a oportunidade será salva como WON.'
      : 'Não há consultor selecionado ou em andamento para essa oportunidade. Selecione um consultor antes de alterar para WON.';
  }

  const table = $('#wonApprovalTable');
  if (table) {
    table.innerHTML = options.length
      ? options.map((option) => `
        <tr>
          <td><strong>${escapeHtml(option.name)}</strong></td>
          <td>${escapeHtml(option.detail)}</td>
          <td><button class="primary-action compact-action" type="button" data-approve-won-consultant="${escapeHtml(option.id)}" data-won-option-type="${escapeHtml(option.type)}">Aprovar</button></td>
        </tr>
      `).join('')
      : '<tr><td colspan="3">Nenhum consultor disponível para aprovação.</td></tr>';
  }

  openSurfaceDialog(modal);
}

async function approveWonConsultantAndSave(button) {
  const pending = state.pendingWonOpportunitySave;
  if (!pending || !button) return;

  const optionId = button.dataset.approveWonConsultant;
  const optionType = button.dataset.wonOptionType;
  const originalText = setSubmitButtonBusy(button, 'Aprovando...');

  try {
    let candidateId = optionId;
    if (optionType === 'selected') {
      const advanced = await api(`/api/selected-candidates/${encodeURIComponent(optionId)}/advance`, { method: 'POST' });
      upsertStateItem('candidates', advanced);
      candidateId = advanced.id;
    }

    const approved = await api(`/api/candidates/${encodeURIComponent(candidateId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ approved: true, stage: 'Aprovado' })
    });
    upsertStateItem('candidates', approved);
    await saveOpportunityPayload(pending.payload, pending.editingId, { skipWonApprovalCheck: true });
    closeWonApprovalModal();
    toast(`${approved.name || 'Consultor'} aprovado e oportunidade salva como WON.`);
  } catch (error) {
    toast(error.message || 'Não foi possível aprovar o consultor para WON.');
  } finally {
    restoreSubmitButton(button, originalText || 'Aprovar');
  }
}

async function saveOpportunityPayload(payload, editingId, options = {}) {
  if (
    payload.status === 'WON'
    && !options.skipWonApprovalCheck
    && !approvedCandidatesForOpportunity(editingId).length
  ) {
    if (!editingId) {
      toast('Cadastre a oportunidade antes de alterar para WON.');
      return;
    }
    openWonApprovalModal(editingId, payload, editingId);
    return;
  }

  await api(editingId ? `/api/opportunities/${editingId}` : '/api/opportunities', {
    method: editingId ? 'PATCH' : 'POST',
    body: JSON.stringify(payload)
  });
  clearEditing($('#opportunityForm'), 'opportunityId', 'Salvar oportunidade');
  toast(editingId ? 'Oportunidade atualizada.' : 'Oportunidade cadastrada.');
  await refresh();
}

function getHuntingOpportunities() {
  return state.opportunities
    .filter((opportunity) => opportunity.model === 'Hunting')
    .sort(byOpportunityCode);
}

function getHuntingRows() {
  return getHuntingOpportunities().flatMap((opportunity) => {
    const linkedCandidates = state.candidates.filter((candidate) => candidate.opportunityId === opportunity.id);
    if (!linkedCandidates.length) {
      return [{ opportunity, candidate: null }];
    }
    return linkedCandidates.map((candidate) => ({ opportunity, candidate }));
  });
}

function renderHuntingFilters() {
  const typeSelect = $('#huntingFilterType');
  const valueSelect = $('#huntingFilterValue');
  if (!typeSelect || !valueSelect) return;

  const type = state.huntingFilter.type || typeSelect.value;
  const selected = state.huntingFilter.value || valueSelect.value;
  const huntingRows = getHuntingRows();
  let options = [{ value: '', label: 'Todos' }];

  typeSelect.value = type;

  if (type === 'candidate') {
    const candidates = [...new Set(huntingRows.map(({ candidate }) => candidate?.name).filter(Boolean))];
    options = options.concat(
      candidates
        .sort((first, second) => first.localeCompare(second, 'pt-BR', { sensitivity: 'base' }))
        .map((candidate) => ({ value: candidate, label: candidate }))
    );
  }

  if (type === 'client') {
    const clientIds = new Set(huntingRows.map(({ opportunity }) => opportunity.clientId).filter(Boolean));
    options = options.concat(
      state.clients
        .filter((client) => clientIds.has(client.id))
        .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
        .map((client) => ({ value: client.id, label: client.customerName }))
    );
  }

  valueSelect.disabled = !type;
  valueSelect.innerHTML = options.map((option) => `<option value="${option.value}">${option.label}</option>`).join('');
  valueSelect.value = options.some((option) => option.value === selected) ? selected : '';
  state.huntingFilter.value = valueSelect.value;
}

function getFilteredHuntingRows() {
  const rows = getHuntingRows();
  const { type, value } = state.huntingFilter;
  if (!type || !value) return rows;

  if (type === 'candidate') {
    return rows.filter(({ candidate }) => candidate?.name === value);
  }

  if (type === 'client') {
    return rows.filter(({ opportunity }) => opportunity.clientId === value);
  }

  return rows;
}

function huntingCsvRows() {
  return getFilteredHuntingRows().map(({ opportunity, candidate }) => {
    const client = state.clients.find((item) => item.id === opportunity.clientId);
    return {
      Consultor: candidate?.name || '-',
      Perfil: opportunity.opportunity || '-',
      'Data de início': opportunity.openingDate || '-',
      Cliente: client?.customerName || '-',
      Salário: formatCurrency(candidate?.hourlyRate ?? 0),
      Faturamento: formatCurrency(opportunity.contractValue ?? 0),
      Aprovado: candidate?.approved ? 'Sim' : 'Não',
      'Data Aprovação': candidate?.approvalDate || candidate?.approvedAt?.slice?.(0, 10) || '-',
      Fonte: candidate?.source || opportunity.source || '-',
      Status: opportunity.status || '-'
    };
  });
}

function exportHuntingCsv() {
  downloadCsv('huntings', huntingCsvRows());
}

function renderHuntings() {
  const huntings = getFilteredHuntingRows();
  const countElement = $('#huntingCount');
  const table = $('#huntingTable');
  if (!countElement || !table) return;

  countElement.textContent = huntings.length;
  table.innerHTML = huntings
    .map(({ opportunity, candidate }) => {
      const client = state.clients.find((item) => item.id === opportunity.clientId);
      return `
        <tr class="clickable-row" data-edit-hunting="${opportunity.id}" data-edit-hunting-candidate="${candidate?.id || ''}" data-client-id="${opportunity.clientId || ''}">
          <td><strong>${renderBlackflagName(candidate?.name, candidate)}</strong></td>
          <td>${opportunity.opportunity || '-'}</td>
          <td>${opportunity.openingDate || '-'}</td>
          <td>${client?.customerName || 'Cliente sem FK'}</td>
          <td>${candidate ? formatCurrency(candidate.hourlyRate) : '-'}</td>
          <td>${formatCurrency(opportunity.contractValue)}</td>
          <td>${candidate?.approved ? 'Sim' : 'Não'}</td>
          <td>${candidate?.approvalDate || candidate?.approvedAt?.slice?.(0, 10) || '-'}</td>
          <td>${candidate?.source || '-'}</td>
        </tr>
      `;
    })
    .join('');
}

function enabledSourceLabels(filter) {
  return [
    filter.searchApinfo ? 'APINFO' : '',
    filter.searchLinkedin ? 'LINKEDIN' : '',
    filter.searchAlcateia ? 'ALCATEIA' : ''
  ].filter(Boolean);
}

function selectedCvFilter() {
  return state.cvFilters.find((filter) => filter.id === state.editing.cvFilterId);
}

function cvResultSelectionKey(group, id) {
  return `${String(group || 'resultado')}:${String(id || '')}`;
}

function candidateLinkHtml(candidate) {
  const source = normalizeText(candidate?.source || '');
  const curriculum = findCurriculumForCandidate(candidate);
  const curriculumId = String(
    curriculumIdentifier(curriculum)
    || candidate.curriculumId
    || candidate.curriculumControlId
    || ''
  ).trim();
  const externalLink = String(candidate.link || '').trim();

  if (source.includes('alcateia') && curriculumId) {
    return `<button class="link-action" type="button" data-open-curriculum="${escapeHtml(curriculumId)}">Abrir</button>`;
  }

  if ((source.includes('apinfo') || source.includes('linkedin')) && externalLink) {
    return `<a href="${escapeHtml(externalLink)}" target="_blank" rel="noopener">Abrir</a>`;
  }

  if (curriculumId) {
    return `<button class="link-action" type="button" data-open-curriculum="${escapeHtml(curriculumId)}">Abrir</button>`;
  }

  if (externalLink) {
    return `<a href="${escapeHtml(externalLink)}" target="_blank" rel="noopener">Abrir</a>`;
  }

  return '-';
}

function findCurriculumForCandidate(candidate) {
  const candidateCurriculumId = String(candidate?.curriculumId || candidate?.curriculumControlId || '').trim();
  if (candidateCurriculumId) {
    const byId = state.curriculums.find((curriculum) => (
      curriculumIdentifier(curriculum) === candidateCurriculumId
      || curriculum.id === candidateCurriculumId
      || curriculum.id_controle === candidateCurriculumId
      || curriculum.mongoId === candidateCurriculumId
    ));
    if (byId) return byId;
  }

  const candidateName = normalizeText(candidate?.name || candidate?.nome);
  if (!candidateName) return null;

  return state.curriculums.find((curriculum) => normalizeText(curriculum.nome) === candidateName) || null;
}

function candidateCurriculumDisplay(curriculum, fallback = '') {
  if (!curriculum && !fallback) return '';
  return String(curriculum?.id_controle || curriculum?.mongoId || curriculum?.id || fallback || '').trim();
}

function findCurriculumByIdentifier(curriculumId) {
  const id = String(curriculumId || '').trim();
  if (!id) return null;
  const direct = state.curriculums.find((curriculum) => (
    curriculumIdentifier(curriculum) === id
    || curriculum.id === id
    || curriculum.id_controle === id
    || curriculum.mongoId === id
  ));
  if (direct) return direct;

  const selectedCandidate = state.selectedCandidates.find((candidate) => (
    candidate.id === id
    || candidate.curriculumId === id
    || candidate.curriculumControlId === id
  ));
  if (selectedCandidate) {
    const curriculum = findCurriculumForCandidate(selectedCandidate);
    if (curriculum) return curriculum;
  }

  const interviewedCandidate = state.candidates.find((candidate) => (
    candidate.id === id
    || candidate.curriculumId === id
    || candidate.curriculumControlId === id
  ));
  if (interviewedCandidate) {
    const curriculum = findCurriculumForCandidate(interviewedCandidate);
    if (curriculum) return curriculum;
  }

  const allocated = state.allocateds.find((item) => (
    item.id === id
    || item.curriculumId === id
    || item.candidateId === id
    || item.externalId === id
  ));
  if (allocated) {
    return state.curriculums.find((curriculum) => (
      curriculumIdentifier(curriculum) === allocated.curriculumId
      || curriculum.id === allocated.curriculumId
      || curriculum.id_controle === allocated.curriculumId
      || curriculum.mongoId === allocated.curriculumId
      || normalizeText(curriculum.nome) === normalizeText(allocated.consultant)
    )) || null;
  }

  return null;
}

function curriculumObservationAliases(curriculumOrId) {
  const curriculum = typeof curriculumOrId === 'string'
    ? findCurriculumByIdentifier(curriculumOrId)
    : curriculumOrId;
  const values = [
    typeof curriculumOrId === 'string' ? curriculumOrId : '',
    curriculum?.id,
    curriculum?.id_controle,
    curriculum?.mongoId,
    curriculumIdentifier(curriculum)
  ];
  return new Set(values.filter(Boolean).map((value) => String(value).trim()));
}

function curriculumForObservationSubject(subject) {
  if (!subject) return null;
  if (subject.nome || subject.id_controle || subject.mongoId) {
    return findCurriculumByIdentifier(curriculumIdentifier(subject)) || subject;
  }
  if (subject.candidateName) {
    return findCurriculumForCandidate({ name: subject.candidateName, curriculumId: subject.curriculumId });
  }
  return findCurriculumForCandidate(subject);
}

function curriculumObservationId(subject) {
  if (typeof subject === 'string') return subject.trim();
  const curriculum = curriculumForObservationSubject(subject);
  return String(
    curriculumIdentifier(curriculum)
    || subject?.curriculumId
    || subject?.curriculumControlId
    || ''
  ).trim();
}

function curriculumObservationCount(subject) {
  const id = curriculumObservationId(subject);
  if (!id) return 0;
  const aliases = curriculumObservationAliases(id);
  return state.curriculumObservations.filter((observation) => aliases.has(String(observation.curriculumId || '').trim())).length;
}

function renderCurriculumObservationsButton(subject, label = 'Observações') {
  const id = curriculumObservationId(subject);
  if (!id) return '';
  const count = curriculumObservationCount(id);
  const suffix = count ? ` (${count})` : '';
  return `<button class="ghost-action compact-action" type="button" data-open-curriculum-observations="${escapeHtml(id)}">${label}${suffix}</button>`;
}

function renderCvResultRows(results, emptyMessage, group) {
  if (!results.length) {
    return `<tr><td colspan="6">${emptyMessage}</td></tr>`;
  }

  return results
    .map((result) => {
      const curriculum = findCurriculumForCandidate(result);
      return `
      <tr>
        <td><input type="checkbox" data-select-cv-result="${result.id}" data-result-group="${group}" ${state.selectedCvSearchResultKeys.has(cvResultSelectionKey(group, result.id)) ? 'checked' : ''} aria-label="Selecionar ${result.name || 'candidato'}" /></td>
        <td><strong>${renderBlackflagName(result.name, curriculum || result)}</strong></td>
        <td>${escapeHtml((result.source || 'APINFO').replace(/^Revisar LinkedIn$/, 'LinkedIn'))}</td>
        <td>${candidateLinkHtml(result)}</td>
        <td>${result.score ?? 0}%<br>${escapeHtml(result.scoreType || 'Evidência')}${result.operationalChecks?.length ? `<details><summary>Condições da vaga</summary>${result.operationalChecks.map(item => `<p>${escapeHtml(item.requirement)}: <strong>${item.status === 'meets' ? 'Atende ao declarado' : item.status === 'incompatible' ? 'Incompatível' : 'A confirmar'}</strong><br>${escapeHtml(item.detail)}</p>`).join('')}</details>` : ''}</td>
        <td><details><summary>Conferir requisitos e evidências</summary>${escapeHtml(result.observation || '-')}<br>${(result.evidence || []).map(item => `<p><strong>${escapeHtml(item.requirement)}</strong>: ${escapeHtml(item.kind || (item.found ? 'menção encontrada' : 'não evidenciado'))}<br>${escapeHtml(item.excerpt || 'Necessário confirmar no currículo completo.')}</p>`).join('')}</details></td>
      </tr>
    `;
    })
    .join('');
}

function renderCvSearchResults() {
  const filter = selectedCvFilter();
  const status = $('#cvSearchStatus');
  const table = $('#cvSearchResultTable');
  const rejectedStatus = $('#cvRejectedStatus');
  const rejectedTable = $('#cvRejectedResultTable');
  const button = $('#cvSearchButton');
  const saveButton = $('#saveSelectedCandidatesButton');

  if (button) {
    button.disabled = !filter || filter.searchStatus === 'running';
  }
  if (saveButton) {
    saveButton.disabled = true;
  }
  if (!status || !table) return;
  const reviewTable = $('#cvReviewResultTable');
  if (reviewTable) reviewTable.innerHTML = renderCvResultRows(filter?.searchReviewResults || [], 'Nenhum candidato a confirmar.', 'pendente');

  if (!filter) {
    status.textContent = 'Preencha e salve os critérios';
    table.innerHTML = '<tr><td colspan="6">Preencha os critérios e salve para buscar candidatos.</td></tr>';
    if (rejectedStatus) rejectedStatus.textContent = 'Selecione um filtro salvo';
    if (rejectedTable) rejectedTable.innerHTML = '<tr><td colspan="6">Salve ou clique em um filtro para visualizar rejeitados.</td></tr>';
    setCvSearchInlineStatus('Nenhuma busca executada.');
    return;
  }

  status.textContent = filter.searchMessage || `Pronto para buscar em ${enabledSourceLabels(filter).join(', ') || 'nenhuma fonte'}`;
  let analysisPanel = $('#cvVacancyAnalysis');
  if (!analysisPanel) { analysisPanel = document.createElement('details'); analysisPanel.id = 'cvVacancyAnalysis'; status.after(analysisPanel); }
  const analysis = filter.vacancyAnalysis;
  analysisPanel.hidden = !analysis;
  if (analysis) analysisPanel.innerHTML = `<summary>Como a vaga foi interpretada</summary><p>Aprovação técnica exige: ${escapeHtml(analysis.mandatory.join(' + '))}.</p><p>Ordenação pela descrição (peso 3 para centrais, 1 para diferenciais): ${escapeHtml(analysis.ranking.map(item => `${item.term} (${item.weight})`).join('; ') || 'Sem conceitos técnicos adicionais identificados')}.</p><p>Inglês, localidade, experiência mínima e disponibilidade são conferidos separadamente. Aprovação técnica não significa liberação para apresentação ao cliente.</p>`;
  const results = (Array.isArray(filter.searchResults) ? filter.searchResults : [])
    .slice()
    .sort((first, second) => Number(second.score ?? 0) - Number(first.score ?? 0));
  const rejectedResults = Array.isArray(filter.searchRejectedResults) ? filter.searchRejectedResults : [];
    if (filter.searchStatus === 'running') {
    setCvSearchInlineStatus(filter.searchMessage || 'Busca em andamento: meta de 30 aprovados.', 'running');
  } else if (filter.searchStatus === 'completed' || filter.searchStatus === 'partial') {
    const counts = filter.searchStats;
    setCvSearchInlineStatus(
      filter.searchJobId ? filter.searchMessage : counts ? `Busca finalizada. Avaliados: ${counts.evaluated}; Compatíveis: ${counts.compatible}; A confirmar: ${counts.pending}.` : 'Execute novamente para obter contadores confiáveis.',
      'done'
    );
  } else if (filter.searchStatus === 'no_sources') {
    setCvSearchInlineStatus('Nenhuma fonte de busca selecionada.', 'error');
  } else if (filter.searchStatus === 'pending_credentials') {
    setCvSearchInlineStatus(filter.searchMessage || 'Busca pendente de credenciais.', 'error');
  } else {
    setCvSearchInlineStatus('Pronto para buscar candidatos.');
  }

  table.innerHTML = renderCvResultRows(results, 'Nenhum candidato compatível ou pendente neste recorte. Confira as fontes e os motivos abaixo.', 'resultado');
  if (rejectedStatus) {
    rejectedStatus.textContent = `${rejectedResults.length} registros exibidos; os totais da avaliação são apresentados acima.`;
  }
  if (rejectedTable) {
    rejectedTable.innerHTML = renderCvResultRows(rejectedResults, 'Nenhum registro neste grupo.', 'rejeitado');
  }
}

function talentSourceLabel() {
  const labels = {
    mongodb: 'MongoDB Banco_de_Talentos/curriculums',
    local_json: 'data/database.json',
    local_json_fallback: 'data/database.json (fallback)'
  };
  return labels[state.talentSource] || state.talentSource || 'data/database.json';
}

function renderEmailProcessingStatus() {
  ensureEmailLogButton();
  const sourceLabel = $('#curriculumSourceLabel');
  const statusElement = $('#emailProcessingStatus');
  const button = $('#processEmailsButton');

  // Remove a informação de fonte/banco/tela do front
  if (sourceLabel) {
    sourceLabel.textContent = '';
    sourceLabel.style.display = 'none';
  }

  if (!statusElement) return;

  if (isCurrentUserAdmin() && statusElement && !$('#candidateEmailDiagnosticsButton')) {
    const button = document.createElement('button');
    button.id = 'candidateEmailDiagnosticsButton';
    button.className = 'ghost-action';
    button.type = 'button';
    button.textContent = 'Verificar envios de e-mail';
    const output = document.createElement('pre');
    output.id = 'candidateEmailDiagnosticsOutput';
    output.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font:inherit';
    output.setAttribute('role', 'status');
    statusElement.after(button, output);
    button.addEventListener('click', async () => {
      button.disabled = true;
      output.textContent = 'Consultando registros de envio...';
      try {
        const result = await api('/api/admin/candidate-email-diagnostics');
        const labels = { received: 'Recebimento de CV', selected: 'Seleção', rejected: 'Reprovação' };
        output.textContent = [
          'Verificação: ' + result.checkedAt,
          'Remetente SMTP: ' + (result.smtp.from || 'não informado'),
          'Configuração SMTP: ' + (result.smtp.configured ? 'preenchida (não testa entrega)' : 'incompleta'),
          'Conta Microsoft: ' + result.graph.mailbox,
          'Consulta Microsoft: ' + (result.graph.connected ? 'conectada; amostra de ' + result.graph.sampleSize + ' mensagens enviadas mais recentes' : result.graph.error),
          ...result.graph.events.map(item => labels[item.type] + ': ' + item.count + ' na amostra; último: ' + (item.latest || 'não localizado')),
          ...result.notifications.map(item => labels[item.type] + ' no sistema: ' + item.counts.sent + ' enviados; ' + item.counts.failed + ' falhas; ' + item.counts.skipped + ' sem endereço; ' + item.counts.sending + ' em envio. Último: ' + (item.latest ? item.latest.date + ' / ' + item.latest.status + (item.latest.error ? ' / ' + item.latest.error : '') : 'sem registro')),
          'Leitura de currículos: ' + result.processing.status + ' / ' + (result.processing.finishedAt || 'sem data nesta execução'),
          result.note
        ].join('\n');
      } catch (error) { output.textContent = error.message; }
      finally { button.disabled = false; }
    });
  }

  if (state.talentError) {
    statusElement.textContent = state.talentError;
    return;
  }

  const processing = state.emailProcessing;
  const manual = processing?.manual;

  if (manual) {
    const labels = {
      queued: 'Leitura agendada. Aguardando o processador.',
      running: 'Processando lote ' + (manual.batches + 1) + '.',
      waiting: 'Aguardando o próximo lote.',
      success: 'Leitura concluída.',
      timeout: 'O tempo limite do lote foi atingido.',
      failed: 'O processamento foi interrompido.'
    };
    const stats = manual.stats || {};
    statusElement.textContent = [
      labels[manual.status] || 'Leitura de e-mails.',
      manual.batches + ' lote(s) concluído(s)',
      (stats.emails_processados || 0) + ' e-mail(s)',
      (stats.novos_candidatos || 0) + ' novo(s) cadastro(s)',
      (stats.emails_com_pendencia || 0) + ' pendência(s)',
      manual.error || ''
    ].filter(Boolean).join(' · ');
    if (button) button.disabled = inboxSubmitting || isInboxRequestActive(manual);
    return;
  }

  if (!processing || processing.status === 'idle') {
    statusElement.textContent = 'Último processamento: -';
    if (button) button.disabled = inboxSubmitting;
    return;
  }

  if (button) button.disabled = inboxSubmitting || Boolean(processing.running);

  if (processing.running) {
    const dataInicio = processing.startedAt || processing.started_at || '-';
    statusElement.textContent = `Leitura de e-mails em andamento desde ${dataInicio}.`;
    return;
  }

  const dataHoraUltimoProcessamento =
    processing.finishedAt ||
    processing.finished_at ||
    processing.startedAt ||
    processing.started_at ||
    '';

  statusElement.textContent = dataHoraUltimoProcessamento
    ? `Último processamento: ${dataHoraUltimoProcessamento}`
    : 'Último processamento: -';
}

function curriculumIdentifier(curriculum) {
  return String(curriculum?.id_controle || curriculum?.idControle || curriculum?.mongoId || curriculum?.id || '').trim();
}

function curriculumWhatsappUrl(curriculum) {
  let phone = String(curriculum?.telefone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (phone.length === 10 || phone.length === 11) phone = `55${phone}`;
  if (!/^55[1-9]\d9\d{8}$/.test(phone)) return '';
  return `https://wa.me/${phone}`;
}

function selectedCurriculum() {
  return state.selectedCurriculumId && curriculumIdentifier(state.curriculumDetail) === state.selectedCurriculumId
    ? state.curriculumDetail : null;
}

function isFlagEnabled(value) {
  if (value === true || value === 1) return true;
  return ['true', '1', 'sim', 'yes', 'on'].includes(normalizeText(value));
}

function isCurriculumBlacklisted(curriculum) {
  return isFlagEnabled(
    curriculum?.blackflag
    ?? curriculum?.blackFlag
    ?? curriculum?.black_flag
    ?? curriculum?.blacklist
    ?? curriculum?.blackList
    ?? curriculum?.black_list
    ?? false
  );
}

function curriculumBlacklistObservation(curriculum) {
  return String(
    curriculum?.blackflagObservation
    ?? curriculum?.blackFlagObservation
    ?? curriculum?.blackflag_observation
    ?? curriculum?.blacklistObservation
    ?? curriculum?.blackListObservation
    ?? curriculum?.blacklist_observation
    ?? ''
  ).trim();
}

function hasOriginalCurriculumFile(curriculum) {
  return isFlagEnabled(
    curriculum?.tem_arquivo_original
    ?? curriculum?.hasOriginalFile
    ?? curriculum?.arquivoOriginal
    ?? false
  );
}

function renderBlackflagName(name, source) {
  const label = escapeHtml(name || '-');
  return isCurriculumBlacklisted(source)
    ? `<span class="blackflag-name">${label}</span>`
    : label;
}

function setCurriculumDetailEditing(isEditing) {
  state.curriculumEditing = Boolean(isEditing);
  const form = $('#curriculumDetailForm');
  if (form) {
    Array.from(form.elements).forEach((field) => {
      field.disabled = !state.curriculumEditing;
    });
  }

  const editButton = $('#editCurriculumButton');
  const saveButton = $('#saveCurriculumButton');
  const cancelButton = $('#cancelCurriculumEditButton');
  if (editButton) editButton.disabled = state.curriculumEditing;
  if (saveButton) saveButton.disabled = !state.curriculumEditing;
  if (cancelButton) cancelButton.disabled = !state.curriculumEditing;
}

function fillCurriculumDetailForm(curriculum) {
  const form = $('#curriculumDetailForm');
  if (!form || !curriculum) return;

  [
    'id_controle',
    'nome',
    'email',
    'telefone',
    'linkedin',
    'nacionalidade',
    'estado_civil',
    'idade',
    'data_nascimento',
    'fonte',
    'endereco',
    'skills',
    'conhecimento_tecnico',
    'formacao_academica',
    'cursos_certificacoes',
    'experiencia_profissional',
    'nivel_ingles',
    'nivel_espanhol',
    'cargo_alvo',
    'disponibilidade_viagem',
    'feedback_entrevista_ingles',
    'observacoes_entrevista',
    'blackflag',
    'blackflagObservation'
  ].forEach((fieldName) => setFieldValue(form, fieldName, curriculum[fieldName] || ''));

  setFieldValue(form, 'blackflag', isCurriculumBlacklisted(curriculum) ? 'true' : 'false');
  setFieldValue(form, 'blackflagObservation', curriculumBlacklistObservation(curriculum));
}

function readCurriculumDetailForm() {
  const form = $('#curriculumDetailForm');
  const payload = formPayload(form);
  const current = selectedCurriculum();
  return {
    ...payload,
    id: current?.id || '',
    mongoId: current?.mongoId || '',
    blackflag: isFlagEnabled(payload.blackflag),
    blackflagObservation: payload.blackflagObservation || curriculumBlacklistObservation(current) || '',
    data_criação: current?.data_criação || '',
    data_origem: current?.data_origem || ''
  };
}

function cancelCurriculumDetailLoad() {
  const previous = curriculumDetailLoad;
  curriculumDetailLoad = null;
  previous?.controller.abort();
}

async function selectCurriculum(curriculumId, { navigate = false, name = '', mongoId = '' } = {}) {
  const id = String(curriculumId || '').trim();
  if (!id) return;
  const fromList = state.activeView === 'curriculums';
  const listScrollY = fromList ? window.scrollY : 0;
  if (!fromList) {
    if (!navigate) return;
    state.cvReturnContext = { filterId: state.editing.cvFilterId, scrollY: window.scrollY };
    state.curriculumSearch = { name: '', skills: '', hasSearched: false, items: [] };
    void showView('curriculums');
    if (state.activeView !== 'curriculums') return;
  }

  cancelCurriculumDetailLoad();
  const load = { id, name, mongoId, controller: new AbortController(), error: '' };
  curriculumDetailLoad = load;
  state.curriculumDetail = null;
  state.selectedCurriculumId = '';
  state.curriculumEditing = false;
  openCurriculumTab('detail', listScrollY);

  const exactMongoId = /^[a-f0-9]{24}$/i.test(mongoId);
  const lookup = exactMongoId ? `mongo_${mongoId}` : id;
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    load.controller.abort();
  }, 12000);
  try {
    const curriculum = await api(`/api/curriculums/${encodeURIComponent(lookup)}`, {
      signal: load.controller.signal
    });
    if (curriculumDetailLoad !== load) return;
    const detailId = curriculumIdentifier(curriculum);
    if (!detailId || (exactMongoId && curriculum.mongoId !== mongoId)) {
      throw new Error('O sistema devolveu um currículo diferente do selecionado.');
    }
    state.curriculumDetail = curriculum;
    state.selectedCurriculumId = detailId;
    curriculumDetailLoad = null;
  } catch (error) {
    if (curriculumDetailLoad !== load) return;
    load.error = timedOut
      ? 'A consulta demorou mais de 12 segundos. Tente novamente.'
      : error.message || 'Não foi possível abrir o currículo. Tente novamente.';
  } finally {
    window.clearTimeout(timeout);
  }
  renderCurriculumDetail();
  if (!load.error) scrollToCurriculumDetails();
}

function openCurriculumFromLink(curriculumId) {
  return selectCurriculum(curriculumId, { navigate: true });
}

function keepUpdatedCurriculum(updated, previousId) {
  const summary = {
    id: updated.id, id_controle: updated.id_controle, mongoId: updated.mongoId, nome: updated.nome,
    email: updated.email, telefone: updated.telefone, linkedin: updated.linkedin,
    blackflag: updated.blackflag, blackflagObservation: updated.blackflagObservation
  };
  const rowMatches = (row) => curriculumIdentifier(row) === previousId;
  const catalogIndex = state.curriculums.findIndex(rowMatches);
  if (catalogIndex >= 0) state.curriculums[catalogIndex] = summary;
  const pageIndex = state.curriculumSearch.items.findIndex(rowMatches);
  if (pageIndex >= 0) {
    const row = { ...state.curriculumSearch.items[pageIndex], ...summary };
    for (const field of ['skills', 'conhecimento_tecnico', 'experiencia_profissional', 'cursos_certificacoes', 'formacao_academica', 'cargo_alvo']) {
      row[field] = String(updated[field] || '').slice(0, 2400);
    }
    state.curriculumSearch.items[pageIndex] = row;
  }
  if (state.selectedCurriculumId === previousId) {
    state.curriculumDetail = updated;
    state.selectedCurriculumId = curriculumIdentifier(updated);
  }
}

function scrollToCurriculumDetails() {
  const tabs = $('#curriculumListTabButton');
  const headerHeight = $('.topbar')?.offsetHeight || 0;
  if (tabs) {
    window.scrollTo({ top: tabs.getBoundingClientRect().top + window.scrollY - headerHeight - 12, behavior: 'instant' });
  }
  $('#selectedCurriculumName')?.focus({ preventScroll: true });
}

function openCurriculumTab(tab, listScrollY = window.scrollY) {
  if (tab === 'detail' && !selectedCurriculum() && !curriculumDetailLoad) {
    toast('Selecione um candidato antes de abrir os detalhes.');
    return;
  }

  const previousTab = state.curriculumActiveTab;
  if (tab === 'detail' && previousTab === 'list') state.curriculumListScrollY = listScrollY;
  if (tab === 'list') cancelCurriculumDetailLoad();
  state.curriculumActiveTab = tab;
  renderCurriculums();

  if (tab === 'detail') {
    scrollToCurriculumDetails();
  } else if (previousTab === 'detail') {
    window.scrollTo({ top: state.curriculumListScrollY, behavior: 'instant' });
  }
}

function renderCurriculumTabs() {
  const listButton = $('#curriculumListTabButton');
  const detailButton = $('#curriculumDetailTabButton');
  const hasDetail = Boolean(selectedCurriculum() || curriculumDetailLoad);

  if (listButton) {
    listButton.classList.toggle('active', state.curriculumActiveTab === 'list');
  }

  if (detailButton) {
    detailButton.disabled = !hasDetail;
    detailButton.classList.toggle('active', state.curriculumActiveTab === 'detail');
  }

  const listPanel = $('#curriculumListPanel');
  if (listPanel) {
    listPanel.classList.toggle('hidden', state.curriculumActiveTab !== 'list');
  }
  $('#curriculumDetailPanel')?.classList.toggle('hidden', state.curriculumActiveTab !== 'detail' || !hasDetail);
}

function renderCurriculumDetail() {
  if (state.curriculumActiveTab !== 'detail') return;
  const curriculum = selectedCurriculum();
  const load = curriculumDetailLoad;
  const notice = $('#curriculumDetailLoadNotice');
  notice.hidden = Boolean(curriculum);
  $('#curriculumDetailLoadStatus').textContent = curriculum ? '' : (load?.error || 'Carregando currículo…');
  $('#retryCurriculumDetailButton').hidden = !load?.error;
  $('#curriculumDetailActions').hidden = !curriculum;
  $('#curriculumDetailForm').hidden = !curriculum;

  const returnButton = $('#returnToCvResultsButton');
  if (returnButton) returnButton.hidden = !state.cvReturnContext;
  const selectedNameElement = $('#selectedCurriculumName');
  const blacklisted = isCurriculumBlacklisted(curriculum);
  if (selectedNameElement) {
    selectedNameElement.textContent = curriculum ? (curriculum.nome || 'Candidato sem nome') : (load?.name || 'Detalhes do candidato');
    selectedNameElement.classList.toggle('blackflag-name', blacklisted);
  }
  $('#selectedCurriculumId').textContent = curriculumIdentifier(curriculum);
  const banner = $('#curriculumBlacklistBanner');
  if (banner) {
    banner.textContent = blacklisted
      ? `BLACK FLAG: ${curriculumBlacklistObservation(curriculum) || curriculum.observacoes_entrevista || 'Candidato marcado em Black Flag.'}`
      : '';
    banner.classList.toggle('hidden', !blacklisted);
  }
  if (!curriculum) return;

  const blacklistButton = $('#blacklistCurriculumButton');
  if (blacklistButton) {
    blacklistButton.classList.remove('primary-action', 'danger-action', 'secondary-action');
    blacklistButton.classList.add(blacklisted ? 'danger-action' : 'primary-action');
    blacklistButton.textContent = 'Black Flag';
    blacklistButton.setAttribute('aria-label', blacklisted ? 'Black Flag ativo. Clique para atualizar/remover.' : 'Black Flag inativo. Clique para atualizar/marcar.');
  }
  const originalButton = $('#openOriginalCurriculumButton');
  if (originalButton) {
    const hasOriginalFile = hasOriginalCurriculumFile(curriculum);
    originalButton.disabled = false;
    originalButton.title = hasOriginalFile
      ? 'Abrir ou baixar o CV original processado no e-mail'
      : 'Tentar localizar o CV original processado no e-mail';
  }
  const observationsButton = $('#curriculumObservationsButton');
  if (observationsButton) {
    const count = curriculumObservationCount(curriculum);
    observationsButton.textContent = count ? `Observações (${count})` : 'Observações';
    observationsButton.dataset.openCurriculumObservations = curriculumObservationId(curriculum);
    observationsButton.disabled = false;
  }
  const whatsappButton = $('#curriculumWhatsappButton');
  if (whatsappButton) {
    const hasWhatsapp = Boolean(curriculumWhatsappUrl(curriculum));
    whatsappButton.disabled = !hasWhatsapp;
    whatsappButton.title = hasWhatsapp ? 'Abrir conversa no WhatsApp' : 'Cadastre um celular brasileiro válido com DDD';
  }
  fillCurriculumDetailForm(curriculum);
  setCurriculumDetailEditing(state.curriculumEditing);
}

async function saveCurriculumDetail() {
  const current = selectedCurriculum();
  if (!current) {
    toast('Selecione um candidato antes de salvar.');
    return;
  }

  const payload = readCurriculumDetailForm();
  if (!payload.nome?.trim()) {
    toast('Informe o nome do candidato.');
    return;
  }

  const saveButton = $('#saveCurriculumButton');
  const originalText = saveButton?.textContent || 'Salvar dados';
  try {
    if (saveButton) {
      saveButton.disabled = true;
      saveButton.textContent = 'Salvando...';
      saveButton.setAttribute('aria-busy', 'true');
    }
    const updated = await api(`/api/curriculums/${encodeURIComponent(curriculumIdentifier(current))}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });

    keepUpdatedCurriculum(updated, curriculumIdentifier(current));
    setCurriculumDetailEditing(false);
    state.curriculumActiveTab = 'detail';
    state.curriculumEditing = false;
    renderCurriculums();
    toast('Dados do candidato salvos com sucesso.');
  } catch (error) {
    toast(error.message || 'Não foi possível salvar o candidato.');
  } finally {
    if (saveButton) {
      saveButton.disabled = !state.curriculumEditing;
      saveButton.textContent = originalText;
      saveButton.removeAttribute('aria-busy');
    }
  }
}

async function exportSelectedCurriculumTemplate(templateId, button) {
  const current = selectedCurriculum();

  if (!current) {
    toast('Selecione um candidato antes de exportar.');
    return;
  }

  const originalText = button?.textContent || 'Gerar documento';
  const generationButtons = [$('#exportAlcateiaButton'), $('#exportDttButton')].filter(Boolean);
  try {
    generationButtons.forEach((item) => { item.disabled = true; });
    if (button) button.textContent = 'Gerando com IA...';

    const curriculumPayload = $('#curriculumDetailForm') ? readCurriculumDetailForm() : current;
    await apiDownload(`/api/curriculums/${encodeURIComponent(curriculumIdentifier(current))}/export-template`, {
      method: 'POST',
      body: JSON.stringify({ templateId, curriculum: curriculumPayload })
    });
    toast(templateId === 'dtt'
      ? 'Pacote DTT gerado: CV em português, CV em inglês e resumo da entrevista.'
      : 'CV Alcateia gerado com sucesso.');
  } catch (error) {
    toast(error.message || 'Não foi possível gerar os documentos.');
  } finally {
    generationButtons.forEach((item) => { item.disabled = false; });
    if (button) button.textContent = originalText;
  }
}

async function openOriginalCurriculumFile(button) {
  const current = selectedCurriculum();
  if (!current) {
    toast('Selecione um candidato antes de abrir o CV original.');
    return;
  }

  const originalText = button?.textContent || 'CV Original';
  try {
    if (button) {
      button.disabled = true;
      button.textContent = 'Baixando...';
    }
    await apiDownload(`/api/curriculums/${encodeURIComponent(curriculumIdentifier(current))}/original-file`, {
      method: 'GET'
    });
    toast('CV original baixado com sucesso.');
  } catch (error) {
    toast(error.message || 'Não foi possível baixar o CV original.');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}

function openOpportunitiesForCurriculumSelection() {
  return state.opportunities
    .filter((opportunity) => opportunity.status === 'Open')
    .sort(byOpportunityCode);
}

function ensureCurriculumOpportunityModal() {
  let modal = $('#curriculumOpportunityModal');
  if (modal) return modal;

  modal = document.createElement('section');
  modal.id = 'curriculumOpportunityModal';
  modal.className = 'modal hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'curriculumOpportunityTitle');
  modal.innerHTML = `
    <div class="modal-card curriculum-opportunity-modal-card">
      <div class="modal-heading">
        <div>
          <h2 id="curriculumOpportunityTitle">Selecionar candidato</h2>
          <span id="curriculumOpportunitySummary"></span>
        </div>
        <button class="ghost-action" type="button" data-close-curriculum-opportunity aria-label="Fechar">×</button>
      </div>
      <form id="curriculumOpportunityForm" class="form-grid">
        <label class="full">Oportunidade em aberto
          <select name="opportunityId" required></select>
        </label>
        <label class="full">Observação
          <textarea name="observation" rows="3" placeholder="Observação para Candidatos Selecionados"></textarea>
        </label>
        <button class="primary-action" type="submit">Salvar em Candidatos Selecionados</button>
      </form>
    </div>
  `;
  document.body.appendChild(modal);
  $('#curriculumOpportunityForm', modal)?.addEventListener('submit', saveSelectedCurriculumCandidate);
  initPanelMaximizeControls();
  return modal;
}

function closeCurriculumOpportunityModal() {
  curriculumOpportunityRequest += 1;
  closeSurfaceDialog('#curriculumOpportunityModal');
}

async function openCurriculumOpportunityModal() {
  const current = selectedCurriculum();
  if (!current) {
    toast('Selecione um candidato antes de vincular a uma oportunidade.');
    return;
  }

  const modal = ensureCurriculumOpportunityModal();
  $('#curriculumOpportunitySummary', modal).textContent = current.nome || 'Candidato selecionado';
  const form = $('#curriculumOpportunityForm', modal);
  const select = $('select[name="opportunityId"]', form);
  const submit = $('button[type="submit"]', form);
  form.dataset.curriculumId = curriculumIdentifier(current);
  select.innerHTML = '<option value="">Carregando oportunidades…</option>';
  select.disabled = true;
  submit.disabled = true;
  $('textarea[name="observation"]', form).value = '';
  openSurfaceDialog(modal);
  const requestId = ++curriculumOpportunityRequest;
  try {
    const { opportunities } = await api('/api/curriculums/selection/opportunities', { cache: 'no-store' });
    if (requestId !== curriculumOpportunityRequest || modal.classList.contains('hidden')) return;
    if (!opportunities.length) {
      select.innerHTML = '<option value="">Nenhuma oportunidade em aberto</option>';
      return;
    }
    select.innerHTML = [
      '<option value="">Selecione</option>',
      ...opportunities.sort(byOpportunityCode).map((opportunity) =>
        `<option value="${escapeHtml(opportunity.id)}">${escapeHtml(opportunityLabel(opportunity))}</option>`)
    ].join('');
    select.disabled = false;
    submit.disabled = false;
    select.focus();
  } catch (error) {
    if (requestId !== curriculumOpportunityRequest || modal.classList.contains('hidden')) return;
    select.innerHTML = '<option value="">Falha ao consultar as oportunidades</option>';
    toast(error.message);
  }
}

async function saveSelectedCurriculumCandidate(event) {
  event.preventDefault();
  const current = selectedCurriculum();
  if (!current) {
    toast('Selecione um candidato antes de salvar.');
    return;
  }

  const form = event.currentTarget;
  if (form.dataset.curriculumId !== curriculumIdentifier(current)) {
    closeCurriculumOpportunityModal();
    toast('Abra novamente a seleção de oportunidade para este candidato.');
    return;
  }
  const payload = formPayload(form);
  const opportunityId = String(payload.opportunityId || '').trim();
  const opportunityName = $('select[name="opportunityId"]', form)?.selectedOptions[0]?.textContent || '';
  if (!opportunityId) {
    toast('Selecione uma oportunidade em aberto.');
    return;
  }

  const button = $('button[type="submit"]', form);
  const originalText = button?.textContent || 'Salvar em Candidatos Selecionados';
  try {
    if (button) {
      button.disabled = true;
      button.textContent = 'Salvando...';
    }

    const selectedCandidates = await api('/api/selected-candidates', {
      method: 'POST',
      body: JSON.stringify({
        opportunityId,
        cvFilterId: '',
        candidateMessage: '',
        candidates: [{
          name: current.nome,
          source: 'ALCATEIA',
          link: '',
          linkedinLink: current.linkedin || '',
          apinfoLink: '',
          curriculumId: current.id_controle || current.id || current.mongoId || '',
          score: 100,
          origin: 'Banco de Talentos',
          observation: payload.observation || `Selecionado no Banco de Talentos para ${opportunityName}`
        }]
      })
    });

    closeCurriculumOpportunityModal();
    selectedCandidates.forEach((selectedCandidate) => upsertStateItem('selectedCandidates', selectedCandidate));
    state.selectedCandidateFilter = { type: 'name', value: current.nome || '' };
    showView('selectedCandidates');
    renderSelectedCandidates();
    toast('Candidato enviado para Candidatos Selecionados.');
  } catch (error) {
    toast(error.message || 'Não foi possível selecionar o candidato.');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}

function ensureCurriculumBlacklistModal() {
  let modal = $('#curriculumBlacklistModal');
  if (modal) return modal;

  modal = document.createElement('section');
  modal.id = 'curriculumBlacklistModal';
  modal.className = 'modal hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'curriculumBlacklistTitle');
  modal.innerHTML = `
    <div class="modal-card curriculum-opportunity-modal-card">
      <div class="modal-heading">
        <div>
          <h2 id="curriculumBlacklistTitle">Black Flag</h2>
          <span id="curriculumBlacklistSummary"></span>
        </div>
        <button class="ghost-action" type="button" data-close-curriculum-blacklist aria-label="Fechar">×</button>
      </div>
      <form id="curriculumBlacklistForm" class="form-grid">
        <label>Status Black Flag
          <select name="blackflag" required>
            <option value="0">Não</option>
            <option value="1">Sim</option>
          </select>
        </label>
        <label class="full">Observação
          <textarea name="blackflagObservation" rows="4" placeholder="Registre o motivo ou a última alteração"></textarea>
        </label>
        <button class="primary-action" type="submit">Salvar Black Flag</button>
      </form>
    </div>
  `;
  document.body.appendChild(modal);
  $('#curriculumBlacklistForm', modal)?.addEventListener('submit', saveCurriculumBlacklist);
  initPanelMaximizeControls();
  return modal;
}

function closeCurriculumBlacklistModal() {
  closeSurfaceDialog('#curriculumBlacklistModal');
}

function openCurriculumBlacklistModal() {
  const current = selectedCurriculum();
  if (!current) {
    toast('Selecione um candidato antes de marcar Black Flag.');
    return;
  }

  const modal = ensureCurriculumBlacklistModal();
  const blacklisted = isCurriculumBlacklisted(current);
  $('#curriculumBlacklistTitle', modal).textContent = 'Black Flag';
  $('#curriculumBlacklistSummary', modal).textContent = `${current.nome || 'Candidato selecionado'} - atualize o status e a observação.`;
  $('#curriculumBlacklistForm select[name="blackflag"]', modal).value = blacklisted ? '1' : '0';
  $('#curriculumBlacklistForm textarea[name="blackflagObservation"]', modal).value = curriculumBlacklistObservation(current);
  const submitButton = $('#curriculumBlacklistForm button[type="submit"]', modal);
  if (submitButton) {
    submitButton.classList.remove('primary-action', 'danger-action', 'secondary-action');
    submitButton.classList.add(blacklisted ? 'danger-action' : 'primary-action');
    submitButton.textContent = 'Salvar Black Flag';
  }
  openSurfaceDialog(modal);
  $('#curriculumBlacklistForm select[name="blackflag"]', modal).focus();
}

async function saveCurriculumBlacklist(event) {
  event.preventDefault();
  const current = selectedCurriculum();
  if (!current) {
    toast('Selecione um candidato antes de marcar Black Flag.');
    return;
  }

  const form = event.currentTarget;
  const nextBlacklisted = String(form.elements.blackflag?.value || '') === '1';
  const observation = String(form.elements.blackflagObservation?.value || '').trim();
  if (nextBlacklisted && !observation) {
    toast('A observação é obrigatória para marcar Black Flag.');
    return;
  }

  const existingObservation = String(current.observacoes_entrevista || '').trim();
  const actionText = nextBlacklisted ? 'Black Flag' : 'Black Flag removida';
  const auditLine = observation ? `${actionText}: ${observation}` : `${actionText}: sem observação adicional`;
  const nextObservation = existingObservation.includes(auditLine)
    ? existingObservation
    : [existingObservation, auditLine].filter(Boolean).join('\n');

  const button = $('button[type="submit"]', form);
  const originalText = button?.textContent || 'Salvar Black Flag';
  try {
    if (button) {
      button.disabled = true;
      button.textContent = 'Salvando...';
    }

    const updated = await api(`/api/curriculums/${encodeURIComponent(curriculumIdentifier(current))}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...current,
        blackflag: nextBlacklisted,
        blackflagObservation: observation,
        observacoes_entrevista: nextObservation
      })
    });

    keepUpdatedCurriculum(updated, curriculumIdentifier(current));
    state.curriculumActiveTab = 'detail';
    closeCurriculumBlacklistModal();
    renderCurriculums();
    toast(nextBlacklisted ? 'Candidato marcado com Black Flag.' : 'Candidato removido da Black Flag.');
  } catch (error) {
    toast(error.message || 'Não foi possível atualizar Black Flag.');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}

function formatObservationDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('pt-BR');
}

function renderCurriculumObservationsTable(observations) {
  const table = $('#curriculumObservationsTable');
  if (!table) return;

  if (!observations.length) {
    table.innerHTML = '<tr><td colspan="3">Nenhuma observação registrada para este candidato.</td></tr>';
    return;
  }

  table.innerHTML = observations
    .map((observation) => `
      <tr>
        <td>${formatObservationDate(observation.date || observation.createdAt)}</td>
        <td>${escapeHtml(observation.userName || observation.userEmail || observation.userId || '-')}</td>
        <td>${escapeHtml(observation.observation || '-')}</td>
      </tr>
    `)
    .join('');
}

function observationsForCurriculum(curriculumId) {
  const aliases = curriculumObservationAliases(curriculumId);
  return state.curriculumObservations
    .filter((observation) => aliases.has(String(observation.curriculumId || '').trim()))
    .sort((first, second) => String(second.date || '').localeCompare(String(first.date || '')));
}

function mergeCurriculumObservations(curriculumId, observations) {
  const aliases = curriculumObservationAliases(curriculumId);
  state.curriculumObservations = state.curriculumObservations
    .filter((observation) => !aliases.has(String(observation.curriculumId || '').trim()))
    .concat(observations);
}

function closeCurriculumObservationsModal() {
  state.editing.observingCurriculumId = '';
  closeSurfaceDialog('#curriculumObservationsModal');
}

async function openCurriculumObservationsModal(curriculumId) {
  const id = String(curriculumId || '').trim();
  if (!id) {
    toast('Currículo não identificado para observações.');
    return;
  }

  const modal = $('#curriculumObservationsModal');
  const form = $('#curriculumObservationForm');
  const curriculum = findCurriculumByIdentifier(id);
  state.editing.observingCurriculumId = id;
  if (form) form.reset();
  $('#curriculumObservationsSummary').textContent = curriculum
    ? `${curriculum.nome || 'Candidato'} · ${candidateCurriculumDisplay(curriculum)}`
    : `Currículo ${id}`;
  renderCurriculumObservationsTable(observationsForCurriculum(id));
  openSurfaceDialog(modal);

  try {
    const observations = await api(`/api/curriculums/${encodeURIComponent(id)}/observations`);
    mergeCurriculumObservations(id, observations);
    renderCurriculumObservationsTable(observationsForCurriculum(id));
    render();
  } catch (error) {
    toast(error.message || 'Não foi possível carregar observações.');
  }
}

async function saveCurriculumObservation(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const curriculumId = state.editing.observingCurriculumId;
  const observation = String(form.elements.observation?.value || '').trim();

  if (!curriculumId) {
    toast('Currículo não identificado para observações.');
    return;
  }
  if (!observation) {
    toast('Informe a observação do candidato.');
    return;
  }

  const button = $('button[type="submit"]', form);
  try {
    if (button) {
      button.disabled = true;
      button.textContent = 'Inserindo...';
    }
    const saved = await api(`/api/curriculums/${encodeURIComponent(curriculumId)}/observations`, {
      method: 'POST',
      body: JSON.stringify({ observation })
    });
    state.curriculumObservations.push(saved);
    form.reset();
    renderCurriculumObservationsTable(observationsForCurriculum(curriculumId));
    render();
    toast('Observação inserida.');
  } catch (error) {
    toast(error.message || 'Não foi possível inserir a observação.');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Inserir observação';
    }
  }
}

function obterUltimoEmpregoComDatas(curriculum) {
  const experiencia = String(curriculum.experiencia_profissional || '').trim();

  if (!experiencia) {
    return '-';
  }

  const linhas = experiencia
    .split(/\n+/)
    .map((linha) => linha.trim())
    .filter(Boolean);

  if (!linhas.length) {
    return '-';
  }

  // Procura uma linha que tenha padrão de data, exemplo:
  // 01/2020, 2020, 2020 - 2022, Jan/2020, Atual, Presente
  const padraoData = /(\d{2}\/\d{4}|\d{4}|atual|presente|até o momento|atualmente)/i;

  const linhaComData = linhas.find((linha) => padraoData.test(linha));

  if (linhaComData) {
    return linhaComData;
  }

  // Fallback: retorna a primeira linha da experiência profissional
  return linhas[0];
}

function trimSearchSnippet(text, query, maxLength = 180) {
  const rawText = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (rawText.length <= maxLength) return rawText;

  const terms = splitRawSearchTerms(query);
  const lowerText = rawText.toLowerCase();
  const firstIndex = terms
    .map((term) => lowerText.indexOf(term.toLowerCase()))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, firstIndex - 55);
  const end = Math.min(rawText.length, start + maxLength);
  return `${start > 0 ? '...' : ''}${rawText.slice(start, end)}${end < rawText.length ? '...' : ''}`;
}

function curriculumSearchSnippets(curriculum, query) {
  const terms = splitSearchTerms(query);
  if (!terms.length) return [];

  const fields = [
    ['Skill', curriculum.skills],
    ['Conhecimento técnico', curriculum.conhecimento_tecnico],
    ['Experiência profissional', curriculum.experiencia_profissional],
    ['Cursos/certificações', curriculum.cursos_certificacoes],
    ['Formação', curriculum.formacao_academica],
    ['Cargo alvo', curriculum.cargo_alvo]
  ];

  const snippets = [];
  for (const [label, value] of fields) {
    const lines = String(value ?? '')
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const line = lines.find((item) => {
      const normalizedLine = normalizeSearchValue(item);
      return terms.some((term) => normalizedLine.includes(term));
    });
    if (line) {
      snippets.push({ label, text: trimSearchSnippet(line, query) });
    }
    if (snippets.length >= 3) break;
  }
  return snippets;
}

function renderCurriculumSearchSnippets(curriculum, query) {
  const snippets = curriculumSearchSnippets(curriculum, query);
  if (!snippets.length) return '';

  return `
    <div class="talent-match-snippets">
      ${snippets.map((snippet) => `
        <div><span>${escapeHtml(snippet.label)}:</span> ${highlightSearchTerms(snippet.text, query)}</div>
      `).join('')}
    </div>
  `;
}

function renderCurriculums() {
  renderEmailProcessingStatus();
  const search = state.curriculumSearch;
  const curriculums = search.items;
  const total = state.talentStats?.total_candidatos;
  const highlightQuery = `${state.curriculumSearch.name || ''} ${state.curriculumSearch.skills || ''}`.trim();
  $('#curriculumCount').textContent = curriculums.length;
  const searchStatus = $('#curriculumSearchStatus');

  if (searchStatus) {
    if (search.error) {
      searchStatus.textContent = search.error;
    } else if (search.hasSearched) {
      if (curriculums.length) {
        searchStatus.textContent = `Página ${search.page} · ${curriculums.length} talento(s) exibido(s).`;
      } else {
        searchStatus.textContent = 'Nenhum talento encontrado para os filtros informados.';
      }
    } else {
      searchStatus.textContent = Number.isFinite(total)
        ? `${total} talento(s) disponível(is). Informe um filtro para pesquisar.`
        : 'Informe um filtro para pesquisar.';
    }
  }

  const pager = $('#curriculumPager');
  if (pager) {
    pager.hidden = !search.hasSearched || (search.page === 1 && !search.hasNext);
    $('#curriculumPreviousPage').disabled = search.page <= 1;
    $('#curriculumNextPage').disabled = !search.hasNext;
  }
  if (!state.selectedCurriculumId && !curriculumDetailLoad && state.curriculumActiveTab === 'detail') {
    state.curriculumActiveTab = 'list';
  }

  renderCurriculumTabs();
const curriculumRows = curriculums
  .slice()
  .sort(byCurriculumControl)
  .map((curriculum) => {
    const id = curriculumIdentifier(curriculum);
    const isSelected = id === state.selectedCurriculumId;

    const skillCompleto =
      curriculum.skills ||
      curriculum.conhecimento_tecnico ||
      '-';

    const ultimoEmprego = obterUltimoEmpregoComDatas(curriculum);

    return `
      <tr class="${isSelected ? 'selected-row' : ''}" data-select-curriculum="${escapeHtml(id)}" data-curriculum-mongo-id="${escapeHtml(curriculum.mongoId || '')}">
        <td>
          <button type="button" class="link-action" data-select-curriculum-button>
            <strong class="${isCurriculumBlacklisted(curriculum) ? 'blackflag-name' : ''}">${highlightSearchTerms(curriculum.nome || '-', highlightQuery)}</strong>
          </button>
        </td>

        <td class="talent-long-text">
          ${highlightSearchTerms(skillCompleto, highlightQuery)}
          ${renderCurriculumSearchSnippets(curriculum, highlightQuery)}
        </td>

        <td class="talent-long-text">
          ${highlightSearchTerms(ultimoEmprego, highlightQuery)}
        </td>
      </tr>
    `;
  })
  .join('');

$('#curriculumTable').innerHTML = curriculumRows || `
  <tr>
    <td colspan="3">${search.error ? 'Resultados indisponíveis.' : search.hasSearched ? 'Nenhum talento encontrado para os filtros informados.' : 'Informe um filtro para consultar talentos.'}</td>
  </tr>
`;

  renderCurriculumDetail();
}

function candidateMovementHistory(candidate) {
  const candidateId = String(candidate?.id || '').trim();
  const curriculumId = String(candidate?.curriculumId || '').trim();
  const candidateName = normalizeText(candidate?.name || '');
  const movements = (state.candidateMovements || []).filter((movement) => {
    if (candidateId && movement.candidateId === candidateId) return true;
    if (curriculumId && movement.curriculumId === curriculumId) return true;
    return candidateName && normalizeText(movement.candidateName || '') === candidateName;
  });
  const stageHistory = (candidate?.stageHistory || []).map((history) => ({
    date: history.date || history.enteredAt || history.createdAt || '',
    action: 'Movimentação de etapa',
    stage: history.stage || candidate.stage || '',
    opportunityCode: candidate.opportunityCode || '',
    opportunityName: candidate.opportunityName || '',
    userName: history.userName || ''
  }));
  return [...movements, ...stageHistory]
    .filter((movement) => movement.action || movement.stage || movement.opportunityName || movement.opportunityCode)
    .sort((first, second) => String(second.date || second.createdAt || '').localeCompare(String(first.date || first.createdAt || '')));
}

function formatCandidateMovementAlert(movement) {
  const date = movement.date || movement.createdAt || '-';
  const opportunity = [movement.opportunityCode, movement.opportunityName].filter(Boolean).join(' - ') || '-';
  const stage = movement.stage ? ` (${movement.stage})` : '';
  return `${date}: ${movement.action || 'Movimentação'}${stage} | ${opportunity}`;
}

function formatCurrency(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

function formatRatio(value, digits = 2) {
  return `${Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })}%`;
}

const taxReformEstablishments = {
  'sp-matriz': {
    label: 'Alcateia São Paulo - Matriz',
    cnpj: '26.119.211/0001-31',
    city: 'Sao Paulo/SP',
    address: 'Rua Fiacao da Saude, 145, Conj. 114',
    source: 'CNPJ Matriz e contrato social consolidado'
  },
  'barueri-filial': {
    label: 'Alcateia Barueri - Filial',
    cnpj: '26.119.211/0002-12',
    city: 'Barueri/SP',
    address: 'Alameda Rio Negro, 503, Sala 2011',
    source: 'CNPJ Filial e contrato social consolidado'
  }
};

const taxReformServiceProfiles = {
  'sp-matriz': {
    'consultoria-ti': {
      label: 'Consultoria em TI',
      cnae: '62.04-0-00',
      municipalCode: '02881',
      issRate: 0.029,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0.0465,
      creditableExpenseShare: 0.2,
      origin: 'CNPJ Matriz; FDC Sao Paulo com ISS 2,9% para consultoria em TI'
    },
    alocacao: {
      label: 'Alocação / fornecimento de mão de obra',
      cnae: '78.10-8-00 / 62.04-0-00',
      municipalCode: 'A validar no CCM SP',
      issRate: 0.029,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0.0465,
      creditableExpenseShare: 0.2,
      requiresFiscalReview: true,
      origin: 'Objeto social contempla selecao/agenciamento; ISS mantido como premissa SP a validar no CCM'
    },
    hunting: {
      label: 'Hunting / recrutamento e selecao',
      cnae: '78.10-8-00',
      municipalCode: 'A validar no CCM SP',
      issRate: 0.05,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0,
      creditableExpenseShare: 0.15,
      requiresFiscalReview: true,
      origin: 'Servico previsto no objeto social; codigo municipal SP pendente de validacao'
    },
    projeto: {
      label: 'Projeto / desenvolvimento',
      cnae: '62.01-5-01 / 62.02-3-00',
      municipalCode: '02881',
      issRate: 0.029,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0.0465,
      creditableExpenseShare: 0.25,
      origin: 'CNPJ Matriz; desenvolvimento e consultoria em tecnologia'
    }
  },
  'barueri-filial': {
    'consultoria-ti': {
      label: 'Consultoria em TI',
      cnae: '62.04-0-00',
      municipalCode: '010602217',
      issRate: 0.02,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0.0465,
      creditableExpenseShare: 0.2,
      origin: 'CNPJ Filial; tabela Barueri consultoria em informatica 2%'
    },
    alocacao: {
      label: 'Alocação / fornecimento de mão de obra',
      cnae: '78.10-8-00',
      municipalCode: '170501220',
      issRate: 0.02,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0.0465,
      creditableExpenseShare: 0.2,
      origin: 'CNPJ Filial; tabela Barueri fornecimento de mao-de-obra 2%'
    },
    hunting: {
      label: 'Hunting / recrutamento e selecao',
      cnae: '78.10-8-00',
      municipalCode: '170401220',
      issRate: 0.02,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0,
      creditableExpenseShare: 0.15,
      origin: 'CNPJ Filial; tabela Barueri recrutamento/agenciamento 2%'
    },
    projeto: {
      label: 'Projeto / desenvolvimento',
      cnae: '62.01-5-01 / 62.02-3-00',
      municipalCode: '010602217',
      issRate: 0.02,
      pisCofinsRate: 0.0925,
      irrfRate: 0.015,
      csrfRate: 0.0465,
      creditableExpenseShare: 0.25,
      origin: 'CNPJ Filial; desenvolvimento e consultoria em tecnologia'
    }
  }
};

const taxReformCurrentBasis = Object.freeze({
  updatedAt: '17/12/2026',
  cbs2027ReferenceRate: 0.105,
  cbsPlanningReferenceRate: 0.105,
  ibsPlanningReferenceRate: 0.187,
  cbs2027And2028Reduction: 0.001,
  cbsStatus: 'A Resolução do Senado nº 61/2026 fixou a referência de 2027 em 10,5%. Para serviços no regime regular sem redução específica, a CBS de 2027 é de 10,4%, conforme o art. 347 da LC 214/2025.',
  ibsStatus: 'Em 2027 e 2028, IBS de 0,10% (0,05% estadual e 0,05% municipal). De 2029 em diante, os percentuais do IBS nesta tela são projeções.'
});

const taxReformDefaultScenarioRates = {
  cbsRate: taxReformCurrentBasis.cbsPlanningReferenceRate * 100,
  ibsRate: taxReformCurrentBasis.ibsPlanningReferenceRate * 100
};

const taxReformScenarioPresets = {
  legal: { label: 'Referência atual e projeção', ...taxReformDefaultScenarioRates, creditUtilization: 90, risk: 'Médio' },
  conservative: { label: 'Conservador', cbsRate: 11, ibsRate: 19.2, creditUtilization: 80, risk: 'Alto' },
  probable: { label: 'Projeção padrão', ...taxReformDefaultScenarioRates, creditUtilization: 90, risk: 'Médio' },
  optimistic: { label: 'Otimista', cbsRate: 10, ibsRate: 17.7, creditUtilization: 100, risk: 'Baixo' },
  custom: { label: 'Personalizado', ...taxReformDefaultScenarioRates, creditUtilization: 90, risk: 'A validar' }
};

const taxReformTransitionFactors = {
  2026: {
    pisCofinsLegacy: 1,
    issLegacy: 1,
    cbsReferenceShare: 0,
    ibsReferenceShare: 0,
    cbsFixedRate: 0.009,
    ibsFixedRate: 0.001,
    newTaxEconomicFactor: 0,
    note: 'Ano-teste: destaque de CBS 0,9% e IBS 0,1%. Efeito economico zerado pela dispensa/compensacao quando cumpridas as obrigacoes acessorias.'
  },
  2027: {
    pisCofinsLegacy: 0,
    issLegacy: 1,
    cbsFixedRate: taxReformCurrentBasis.cbs2027ReferenceRate - taxReformCurrentBasis.cbs2027And2028Reduction,
    ibsReferenceShare: 0,
    ibsFixedRate: 0.001,
    newTaxEconomicFactor: 1,
    note: 'CBS de 10,4% substitui PIS/Cofins. IBS de 0,10% e ISS integral.'
  },
  2028: {
    pisCofinsLegacy: 0,
    issLegacy: 1,
    cbsReferenceShare: 1,
    cbsReferenceReduction: taxReformCurrentBasis.cbs2027And2028Reduction,
    ibsReferenceShare: 0,
    ibsFixedRate: 0.001,
    newTaxEconomicFactor: 1,
    note: 'CBS projetada com redução de 0,1 p.p. IBS de 0,10% e ISS integral.'
  },
  2029: { pisCofinsLegacy: 0, issLegacy: 0.9, cbsReferenceShare: 1, ibsReferenceShare: 0.1, newTaxEconomicFactor: 1, note: 'ISS em 90% da alíquota do perfil. IBS estimado em 10% da premissa integral.' },
  2030: { pisCofinsLegacy: 0, issLegacy: 0.8, cbsReferenceShare: 1, ibsReferenceShare: 0.2, newTaxEconomicFactor: 1, note: 'ISS em 80% da alíquota do perfil. IBS estimado em 20% da premissa integral.' },
  2031: { pisCofinsLegacy: 0, issLegacy: 0.7, cbsReferenceShare: 1, ibsReferenceShare: 0.3, newTaxEconomicFactor: 1, note: 'ISS em 70% da alíquota do perfil. IBS estimado em 30% da premissa integral.' },
  2032: { pisCofinsLegacy: 0, issLegacy: 0.6, cbsReferenceShare: 1, ibsReferenceShare: 0.4, newTaxEconomicFactor: 1, note: 'ISS em 60% da alíquota do perfil. IBS estimado em 40% da premissa integral.' },
  2033: { pisCofinsLegacy: 0, issLegacy: 0, cbsReferenceShare: 1, ibsReferenceShare: 1, newTaxEconomicFactor: 1, note: 'ISS encerrado. CBS e IBS calculados pelas alíquotas integrais do cenário.' }
};

function resolveTaxReformYearRates(year, cbsReferenceRate, ibsReferenceRate) {
  const transition = taxReformTransitionFactors[year] || taxReformTransitionFactors[2033];
  const cbsNominalRate = Number.isFinite(transition.cbsFixedRate)
    ? transition.cbsFixedRate
    : Math.max(
      (cbsReferenceRate * (transition.cbsReferenceShare || 0)) - (transition.cbsReferenceReduction || 0),
      0
    );
  const ibsNominalRate = Number.isFinite(transition.ibsFixedRate)
    ? transition.ibsFixedRate
    : Math.max(ibsReferenceRate * (transition.ibsReferenceShare || 0), 0);
  const economicFactor = Number.isFinite(transition.newTaxEconomicFactor)
    ? transition.newTaxEconomicFactor
    : 1;

  return {
    transition,
    cbsNominalRate,
    ibsNominalRate,
    reformNominalRate: cbsNominalRate + ibsNominalRate,
    cbsEconomicRate: cbsNominalRate * economicFactor,
    ibsEconomicRate: ibsNominalRate * economicFactor,
    reformEconomicRate: (cbsNominalRate + ibsNominalRate) * economicFactor
  };
}

function resolveTaxReformProfile(establishmentKey = 'sp-matriz', serviceKey = 'consultoria-ti') {
  const establishment = taxReformEstablishments[establishmentKey] || taxReformEstablishments['sp-matriz'];
  const services = taxReformServiceProfiles[establishmentKey] || taxReformServiceProfiles['sp-matriz'];
  const service = services[serviceKey] || services['consultoria-ti'] || Object.values(services)[0];
  return {
    ...service,
    establishmentKey,
    serviceKey,
    establishment,
    label: `${establishment.label} - ${service.label}`
  };
}

function numericFormValue(form, name, fallback = 0) {
  const element = form?.elements?.[name];
  if (!element) return fallback;
  if (element.classList?.contains('currency-input')) return parseCurrencyInput(element.value);
  const value = Number(element.value);
  return Number.isFinite(value) ? value : fallback;
}

function taxReformFormInputs(form) {
  const startYear = Math.max(2026, Math.min(2033, Math.trunc(numericFormValue(form, 'startYear', 2026))));
  const endYear = Math.max(startYear, Math.min(2033, Math.trunc(numericFormValue(form, 'endYear', 2033))));
  return {
    establishmentKey: form.elements.establishment.value,
    serviceKey: form.elements.service.value,
    mode: form.elements.mode.value,
    scenarioKey: form.elements.scenario.value,
    targetPrice: numericFormValue(form, 'targetPrice', 0),
    priceCeiling: numericFormValue(form, 'priceCeiling', 0),
    directCost: numericFormValue(form, 'directCost', 0),
    indirectCost: numericFormValue(form, 'indirectCost', 0),
    creditableExpenses: numericFormValue(form, 'creditableExpenses', 0),
    targetMargin: numericFormValue(form, 'targetMargin', 0) / 100,
    cbsRate: numericFormValue(form, 'cbsRate', 0) / 100,
    ibsRate: numericFormValue(form, 'ibsRate', 0) / 100,
    creditUtilization: numericFormValue(form, 'creditUtilization', 0) / 100,
    annualAdjustment: numericFormValue(form, 'annualAdjustment', 0) / 100,
    costInflation: numericFormValue(form, 'costInflation', 0) / 100,
    startYear,
    endYear,
    assumption: form.elements.assumption.value.trim()
  };
}

function taxReformYearRows(inputs) {
  const profile = resolveTaxReformProfile(inputs.establishmentKey, inputs.serviceKey);
  const scenario = taxReformScenarioPresets[inputs.scenarioKey] || taxReformScenarioPresets.probable;
  const baseCost = inputs.directCost + inputs.indirectCost;
  const rows = [];

  for (let year = inputs.startYear; year <= inputs.endYear; year += 1) {
    const elapsed = year - inputs.startYear;
    const yearRates = resolveTaxReformYearRates(year, inputs.cbsRate, inputs.ibsRate);
    const { transition } = yearRates;
    const costGross = baseCost * ((1 + inputs.costInflation) ** elapsed);
    const creditableExpenses = inputs.creditableExpenses * ((1 + inputs.costInflation) ** elapsed);
    const legacyFederalRate = profile.pisCofinsRate * transition.pisCofinsLegacy;
    const legacyMunicipalRate = profile.issRate * transition.issLegacy;
    const { cbsEconomicRate, ibsEconomicRate, reformEconomicRate } = yearRates;
    const economicRate = legacyFederalRate + legacyMunicipalRate + reformEconomicRate;
    const credits = Math.min(
      creditableExpenses * reformEconomicRate * inputs.creditUtilization,
      reformEconomicRate * Math.max(inputs.targetPrice, 1)
    );
    const netCost = Math.max(costGross - credits, 0);
    const denominator = 1 - inputs.targetMargin - economicRate;
    const mathematicallyViable = denominator > 0;
    let priceBase = inputs.targetPrice * ((1 + inputs.annualAdjustment) ** elapsed);

    if (inputs.mode === 'preserveMargin') {
      priceBase = mathematicallyViable ? netCost / denominator : 0;
    }
    if (inputs.mode === 'ceiling' && inputs.priceCeiling > 0) {
      priceBase = inputs.priceCeiling * ((1 + inputs.annualAdjustment) ** elapsed);
    }

    const noteTotal = priceBase * (1 + reformEconomicRate);
    const grossEconomicTax = priceBase * economicRate;
    const netEconomicTax = Math.max(grossEconomicTax - credits, 0);
    const federalWithholdingRate = transition.pisCofinsLegacy ? profile.csrfRate : Math.min(profile.csrfRate, 0.01);
    const retentions = priceBase * (profile.irrfRate + federalWithholdingRate);
    const cashReceived = noteTotal - retentions;
    const profit = priceBase - costGross - netEconomicTax;
    const effectiveMargin = priceBase > 0 ? profit / priceBase : 0;
    const netTaxRate = priceBase > 0 ? netEconomicTax / priceBase : 0;

    rows.push({
      year,
      establishment: profile.establishment,
      profile,
      scenario,
      transition,
      legacyFederalRate,
      legacyMunicipalRate,
      cbsNominalRate: yearRates.cbsNominalRate,
      ibsNominalRate: yearRates.ibsNominalRate,
      reformNominalRate: yearRates.reformNominalRate,
      cbsEconomicRate,
      ibsEconomicRate,
      priceBase,
      noteTotal,
      costGross,
      credits,
      grossEconomicTax,
      netEconomicTax,
      retentions,
      cashReceived,
      profit,
      effectiveMargin,
      netTaxRate,
      mathematicallyViable
    });
  }

  return rows;
}

function classifyTaxReformRisk(lastRow, inputs) {
  if (!lastRow?.mathematicallyViable) return 'Critico';
  if (lastRow.effectiveMargin < 0) return 'Critico';
  if (lastRow.effectiveMargin < inputs.targetMargin * 0.75) return 'Alto';
  if (lastRow.netTaxRate >= 0.2) return 'Medio';
  return taxReformScenarioPresets[inputs.scenarioKey]?.risk || 'Medio';
}

function calculateTaxReformSimulation(form) {
  const inputs = taxReformFormInputs(form);
  const rows = taxReformYearRows(inputs);
  const firstRow = rows[0];
  const lastRow = rows[rows.length - 1];
  return {
    inputs,
    rows,
    firstRow,
    lastRow,
    risk: classifyTaxReformRisk(lastRow, inputs)
  };
}

function formatTaxReformRate(nominalRate, economicRate) {
  const nominal = formatRatio(nominalRate * 100);
  if (Math.abs(nominalRate - economicRate) < 0.0000001) return nominal;
  return `${nominal} (efeito ${formatRatio(economicRate * 100)})`;
}

function renderTaxReformSimulator() {
  const simulation = state.taxReformSimulation;
  const table = $('#taxReformResultTable');
  if (!table) return;

  if (!simulation?.rows?.length) {
    table.innerHTML = '<tr><td colspan="12">Informe os parâmetros e calcule a simulação.</td></tr>';
    $('#taxReformResultSummary').textContent = 'Aguardando cálculo';
    $('#taxReformConclusion').textContent = 'Calcule uma simulação para gerar a leitura executiva.';
    $('#taxReformMemory').innerHTML = '<li>Sem cálculo gerado.</li>';
    return;
  }

  const { rows, inputs, firstRow, lastRow, risk } = simulation;
  $('#taxReformResultSummary').textContent = `${taxReformScenarioPresets[inputs.scenarioKey]?.label || 'Cenario'} - ${inputs.startYear} a ${inputs.endYear}`;

  table.innerHTML = rows.map((row) => `
    <tr>
      <td><strong>${row.year}</strong></td>
      <td>${formatCurrency(row.priceBase)}</td>
      <td>${formatCurrency(row.noteTotal)}</td>
      <td>${formatTaxReformRate(row.cbsNominalRate, row.cbsEconomicRate)}</td>
      <td>${formatTaxReformRate(row.ibsNominalRate, row.ibsEconomicRate)}</td>
      <td>${formatRatio(row.legacyMunicipalRate * 100)}</td>
      <td>${formatCurrency(row.netEconomicTax)}</td>
      <td>${formatCurrency(row.credits)}</td>
      <td>${formatCurrency(row.retentions)}</td>
      <td>${formatCurrency(row.cashReceived)}</td>
      <td>${formatCurrency(row.profit)}</td>
      <td>${formatRatio(row.effectiveMargin * 100)}</td>
    </tr>
  `).join('');

  const marginDelta = (lastRow.effectiveMargin - firstRow.effectiveMargin) * 100;
  const taxDelta = (lastRow.netTaxRate - firstRow.netTaxRate) * 100;
  const modeLabel = inputs.mode === 'preserveMargin' ? 'preservar margem' : inputs.mode === 'preservePrice' ? 'preservar preco' : 'respeitar preco-teto';
  const transitionOpening = firstRow.year === 2026
    ? ' Em 2026, CBS 0,9% e IBS 0,1% aparecem no destaque, com efeito economico zerado pela dispensa/compensacao condicionada ao cumprimento das obrigacoes acessorias.'
    : '';
  $('#taxReformConclusion').textContent = `No cenario ${taxReformScenarioPresets[inputs.scenarioKey]?.label || 'selecionado'}, a simulacao de ${modeLabel} encerra ${inputs.endYear} com margem efetiva de ${formatRatio(lastRow.effectiveMargin * 100)} e carga liquida de ${formatRatio(lastRow.netTaxRate * 100)}. A variacao frente ao ano inicial e de ${formatRatio(marginDelta)} na margem e ${formatRatio(taxDelta)} p.p. na carga.${transitionOpening} Risco ${risk}: validar creditos, retencoes e fonte fiscal antes de converter em proposta.`;

  $('#taxReformMemory').innerHTML = [
    `Base normativa consultada em ${taxReformCurrentBasis.updatedAt}: ${taxReformCurrentBasis.cbsStatus}`,
    taxReformCurrentBasis.ibsStatus,
    `Filial: ${lastRow.establishment.label}; CNPJ ${lastRow.establishment.cnpj}; municipio ${lastRow.establishment.city}.`,
    `Servico: ${lastRow.profile.label}; CNAE ${lastRow.profile.cnae}; codigo municipal ${lastRow.profile.municipalCode}; origem ${lastRow.profile.origin}.`,
    `Modo ${modeLabel}. Cenário ${taxReformScenarioPresets[inputs.scenarioKey]?.label || '-'}. CBS de referência projetada de ${formatRatio(inputs.cbsRate * 100)} a partir de 2028. IBS integral estimado em ${formatRatio(inputs.ibsRate * 100)}.`,
    'A projeção de caixa para serviços correntes de 2027 em diante considera IRRF e CSLL quando previstos no perfil. Os vencimentos de CBS e IBS seguem a apuração, conforme o Ato Conjunto RFB/CGIBS nº 15/2026.',
    `Inicio ${firstRow.year}: CBS destacada ${formatRatio(firstRow.cbsNominalRate * 100)} e IBS destacado ${formatRatio(firstRow.ibsNominalRate * 100)}; efeitos economicos de ${formatRatio(firstRow.cbsEconomicRate * 100)} e ${formatRatio(firstRow.ibsEconomicRate * 100)}, respectivamente.`,
    `Carga do ano final: PIS/COFINS legado ${formatRatio(lastRow.legacyFederalRate * 100)}, ISS legado ${formatRatio(lastRow.legacyMunicipalRate * 100)}, CBS ${formatRatio(lastRow.cbsEconomicRate * 100)}, IBS ${formatRatio(lastRow.ibsEconomicRate * 100)}.`,
    `Custo bruto final: ${formatCurrency(lastRow.costGross)}; credito estimado: ${formatCurrency(lastRow.credits)}; custo liquido economico: ${formatCurrency(Math.max(lastRow.costGross - lastRow.credits, 0))}.`,
    `Tributos economicos liquidos: ${formatCurrency(lastRow.netEconomicTax)}; retencoes: ${formatCurrency(lastRow.retentions)}; caixa recebido: ${formatCurrency(lastRow.cashReceived)}.`,
    `Transicao ${lastRow.year}: ${lastRow.transition.note}`,
    lastRow.profile.requiresFiscalReview ? 'Alerta: perfil fiscal depende de validacao no cadastro municipal antes de virar proposta.' : '',
    inputs.assumption ? `Premissa informada: ${inputs.assumption}` : 'Premissa: parametros em draft exigem validacao contabil/fiscal antes de publicacao.'
  ].filter(Boolean).map((item) => `<li>${escapeHtml(item)}</li>`).join('');
}

function allocationPurchaseShare(value) {
  const [purchaseShare] = String(value || '50/50').split('/').map((part) => Number(part));
  return Number.isFinite(purchaseShare) && purchaseShare > 0 ? purchaseShare / 100 : 0.5;
}

function calculateAllocationPriceResult(form = $('#allocationPriceForm')) {
  if (!form) return 0;
  const saleValue = parseCurrencyInput(form.elements.saleValue?.value || '');
  const purchaseValue = parseCurrencyInput(form.elements.purchaseValue?.value || '');
  const purchaseShare = allocationPurchaseShare(form.elements.ratio?.value);
  const result = purchaseValue > 0
    ? purchaseValue / purchaseShare
    : saleValue * purchaseShare;
  return Number.isFinite(result) ? result : 0;
}

function allocationPriceInputs(form = $('#allocationPriceForm')) {
  if (!form) {
    return {
      purchaseValue: 0,
      saleValue: 0,
      ratio: '50/50',
      purchaseShare: 0.5,
      annualAdjustment: 0.04,
      taxProfileKey: 'sp-matriz:alocacao'
    };
  }

  const saleValue = parseCurrencyInput(form.elements.saleValue?.value || '');
  const purchaseValue = parseCurrencyInput(form.elements.purchaseValue?.value || '');
  const ratio = form.elements.ratio?.value || '50/50';
  const purchaseShare = allocationPurchaseShare(ratio);
  const annualAdjustment = numericFormValue(form, 'annualAdjustment', 4) / 100;
  const taxProfileKey = form.elements.taxProfile?.value || 'sp-matriz:alocacao';
  return {
    purchaseValue: purchaseValue > 0 ? purchaseValue : saleValue * purchaseShare,
    saleValue: saleValue > 0 ? saleValue : (purchaseValue > 0 ? purchaseValue / purchaseShare : 0),
    ratio,
    purchaseShare,
    annualAdjustment,
    taxProfileKey
  };
}

function allocationTaxProfileFromKey(value = 'sp-matriz:alocacao') {
  const [establishmentKey = 'sp-matriz', serviceKey = 'alocacao'] = String(value || '').split(':');
  return resolveTaxReformProfile(establishmentKey, serviceKey);
}

function allocationForecastRows(form = $('#allocationPriceForm')) {
  const inputs = allocationPriceInputs(form);
  const profile = allocationTaxProfileFromKey(inputs.taxProfileKey);
  const currentBaselineTaxRate = profile.issRate + profile.pisCofinsRate;
  const scenario = taxReformScenarioPresets.probable;
  const cbsRate = scenario.cbsRate / 100;
  const ibsRate = scenario.ibsRate / 100;

  return Object.entries(taxReformTransitionFactors)
    .filter(([year]) => Number(year) >= 2027)
    .map(([year, transition]) => {
      const numericYear = Number(year);
      const yearsAfterBase = Math.max(numericYear - 2026, 0);
      const adjustedPurchaseValue = inputs.purchaseValue * ((1 + inputs.annualAdjustment) ** yearsAfterBase);
      const yearRates = resolveTaxReformYearRates(numericYear, cbsRate, ibsRate);
      const legacyEconomicRate = (profile.pisCofinsRate * transition.pisCofinsLegacy) + (profile.issRate * transition.issLegacy);
      const reformGrossRate = yearRates.reformEconomicRate;
      const estimatedCreditRate = profile.creditableExpenseShare
        * reformGrossRate
        * scenario.creditUtilization / 100;
      const netTaxRate = Math.max(legacyEconomicRate + reformGrossRate - estimatedCreditRate, 0);
      const incrementalTaxRate = Math.max(netTaxRate - currentBaselineTaxRate, 0);
      const denominator = inputs.purchaseShare - incrementalTaxRate;
      const requiredSaleValue = denominator > 0 && adjustedPurchaseValue > 0
        ? adjustedPurchaseValue / denominator
        : 0;
      const variation = inputs.saleValue > 0 ? (requiredSaleValue / inputs.saleValue) - 1 : 0;

      return {
        year: numericYear,
        ratio: inputs.ratio,
        profile,
        transition,
        purchaseValue: adjustedPurchaseValue,
        baseSaleValue: inputs.saleValue,
        cbsNominalRate: yearRates.cbsNominalRate,
        ibsNominalRate: yearRates.ibsNominalRate,
        cbsEconomicRate: yearRates.cbsEconomicRate,
        ibsEconomicRate: yearRates.ibsEconomicRate,
        issRate: profile.issRate * transition.issLegacy,
        netTaxRate,
        incrementalTaxRate,
        requiredSaleValue,
        variation,
        viable: denominator > 0
      };
    })
    .sort((first, second) => first.year - second.year);
}

function renderAllocationPriceResult() {
  const resultField = $('#allocationPriceResult');
  if (!resultField) return;
  const form = $('#allocationPriceForm');
  resultField.value = formatCurrencyInput(calculateAllocationPriceResult(form));

  const inputs = allocationPriceInputs(form);
  const profile = allocationTaxProfileFromKey(inputs.taxProfileKey);
  const summary = $('#allocationPriceForecastSummary');
  if (summary) {
    const issBase = `ISS base de ${formatRatio(profile.issRate * 100)}${profile.requiresFiscalReview ? ' a validar no cadastro municipal' : ''}`;
    summary.textContent = inputs.purchaseValue > 0
      ? `${profile.label} · Razão ${inputs.ratio} · Reajuste de ${formatRatio(inputs.annualAdjustment * 100)} ao ano · ${issBase}`
      : 'Informe valor compra ou venda para projetar';
  }

  const strip = $('#allocationPriceForecastStrip');
  if (!strip) return;
  if (inputs.purchaseValue <= 0) {
    strip.innerHTML = '<p class="empty-state">Informe valor compra ou valor venda para gerar a previsão anual.</p>';
    return;
  }
  const rows = allocationForecastRows(form);
  strip.innerHTML = rows.map((row) => `
    <article class="allocation-forecast-card">
      <h3>${row.year}</h3>
      <div class="allocation-forecast-sale"><span>Venda projetada</span><strong>${row.viable ? formatCurrency(row.requiredSaleValue) : 'Inviável'}</strong></div>
      <dl>
        <div><dt>Compra</dt><dd>${formatCurrency(row.purchaseValue)}</dd></div>
        <div><dt>CBS${row.year > 2027 ? ' estimada' : ''}</dt><dd>${formatRatio(row.cbsNominalRate * 100)}</dd></div>
        <div><dt>IBS${row.year >= 2029 ? ' estimado' : ''}</dt><dd>${formatRatio(row.ibsNominalRate * 100)}</dd></div>
        <div><dt>ISS do perfil</dt><dd>${formatRatio(row.issRate * 100)}</dd></div>
        <div><dt>Carga líquida est.</dt><dd>${formatRatio(row.netTaxRate * 100)}</dd></div>
        <div><dt>Acréscimo fiscal</dt><dd>${formatRatio(row.incrementalTaxRate * 100)}</dd></div>
        <div><dt>Variação da venda</dt><dd>${row.viable ? formatRatio(row.variation * 100) : '—'}</dd></div>
      </dl>
    </article>
  `).join('');
}

function dateOnly(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function timeToMinutes(value) {
  const match = String(value || '').match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function timeOptionsHtml() {
  const options = [];
  for (let minute = 0; minute < 24 * 60; minute += 1) {
    const hours = Math.floor(minute / 60);
    const minutes = minute % 60;
    const value = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    options.push(`<option value="${value}">${value}</option>`);
  }
  return options.join('');
}

function businessCalendarApplies(entry, dateValue, clientId = '') {
  if (String(entry.date || '') !== dateValue) return false;
  const entryClientId = String(entry.clientId || '').trim();
  return !entryClientId || entryClientId === clientId;
}

function businessCalendarUnavailableHours(dateValue, clientId = '') {
  const entries = (state.businessCalendar || []).filter((entry) => businessCalendarApplies(entry, dateValue, clientId));
  if (entries.some((entry) => entry.allDay === true)) return 8;

  const blockedHours = entries.reduce((total, entry) => {
    const start = timeToMinutes(entry.startTime);
    const end = timeToMinutes(entry.endTime);
    if (start === null || end === null || end <= start) return total;
    return total + ((end - start) / 60);
  }, 0);
  return Math.min(8, blockedHours);
}

function businessCalendarAvailableHoursForDate(year, month, day, clientId = '') {
  const date = new Date(year, month - 1, day);
  const weekDay = date.getDay();
  const iso = dateOnly(year, month, day);
  if (weekDay === 0 || weekDay === 6) return 0;
  if (nationalHolidaySet(year).has(iso)) return 0;
  return Math.max(0, 8 - businessCalendarUnavailableHours(iso, clientId));
}

function businessCalendarMonthAvailability(year, month, clientId = '') {
  const days = new Date(year, month, 0).getDate();
  let businessDays = 0;
  let availableHours = 0;

  for (let day = 1; day <= days; day += 1) {
    const hours = businessCalendarAvailableHoursForDate(year, month, day, clientId);
    if (hours > 0) businessDays += 1;
    availableHours += hours;
  }

  return { businessDays, availableHours };
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function easterSunday(year) {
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
  return new Date(year, month - 1, day);
}

function nationalHolidaySet(year) {
  const easter = easterSunday(year);
  const movable = [
    addDays(easter, -48), // Segunda-feira de Carnaval
    addDays(easter, -47), // Terça-feira de Carnaval
    addDays(easter, -2), // Sexta-feira Santa
    addDays(easter, 60) // Corpus Christi
  ].map((date) => dateOnly(date.getFullYear(), date.getMonth() + 1, date.getDate()));

  return new Set([
    dateOnly(year, 1, 1),
    dateOnly(year, 4, 21),
    dateOnly(year, 5, 1),
    dateOnly(year, 9, 7),
    dateOnly(year, 10, 12),
    dateOnly(year, 11, 2),
    dateOnly(year, 11, 15),
    dateOnly(year, 11, 20),
    dateOnly(year, 12, 25),
    ...movable
  ]);
}

function businessDaysInMonth(year, month) {
  return businessCalendarMonthAvailability(year, month).businessDays;
}

function nextProjectionMonths(count = 6, baseDate = new Date()) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(baseDate.getFullYear(), baseDate.getMonth() + index + 1, 1);
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      monthYear: dateOnly(date.getFullYear(), date.getMonth() + 1, 1).slice(0, 7),
      label: date.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '')
    };
  });
}

function allocatedActiveInMonth(allocated, year, month) {
  if (allocated.active !== true) return false;

  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0);
  const startDate = allocated.startDate ? new Date(`${allocated.startDate}T00:00:00`) : null;
  const endDate = allocated.endDate ? new Date(`${allocated.endDate}T00:00:00`) : null;

  if (startDate && !Number.isNaN(startDate.getTime()) && startDate > monthEnd) return false;
  if (endDate && !Number.isNaN(endDate.getTime()) && endDate < monthStart) return false;
  return true;
}

function allocationFinanceLookup() {
  const closures = new Map(state.workHourClosures.map((entry) => [entry.allocatedId + '|' + entry.monthYear, entry]));
  const periods = new Map(state.timesheetPeriods.map((entry) => [entry.clientId + '|' + entry.monthYear, entry]));
  return (allocated, monthYear) => {
    const closure = closures.get(allocated.id + '|' + monthYear);
    const period = periods.get(allocated.clientId + '|' + monthYear) ?? periods.get('|' + monthYear);
    return {
      ...globalThis.AlcateiaAllocationRates.reportMonthFinance(allocated, closure, period),
      closed: Boolean(closure || period?.status === 'CLOSED')
    };
  };
}

function projectAllocation(allocated, year, month, pricing) {
  const rates = globalThis.AlcateiaAllocationRates;
  let hours = 0;
  let cost = 0;
  let sale = 0;
  let pair = rates.ratesOn(pricing, dateOnly(year, month, 1));
  for (let day = 1; day <= new Date(year, month, 0).getDate(); day += 1) {
    const availability = businessCalendarAvailableHoursForDate(year, month, day, allocated.clientId);
    if (!availability) continue;
    pair = rates.ratesOn(pricing, dateOnly(year, month, day));
    const issue = projectionValueIssue(pair);
    if (issue) return { ...pair, issue, hours: 0, cost: 0, sale: 0 };
    hours += availability;
    cost += availability * pair.hourlyRate;
    sale += availability * pair.saleHourlyRate;
  }
  return {
    hourlyRate: hours ? cost / hours : pair.hourlyRate,
    saleHourlyRate: hours ? sale / hours : pair.saleHourlyRate,
    issue: projectionValueIssue(pair), hours, cost, sale
  };
}

function financeProjectionRows() {
  const financialMonth = allocationFinanceLookup();
  return nextProjectionMonths(6).map((monthInfo) => {
    const { businessDays, availableHours: globalAvailableHours } = businessCalendarMonthAvailability(monthInfo.year, monthInfo.month);
    const monthlyAllocateds = state.allocateds.flatMap((allocated) => {
      const finance = financialMonth(allocated, monthInfo.monthYear);
      const include = finance.projection ?? allocatedActiveInMonth(allocated, monthInfo.year, monthInfo.month);
      return include ? [{
        ...allocated, projection: projectAllocation(allocated, monthInfo.year, monthInfo.month, finance.pricing)
      }] : [];
    });
    const invalidAllocateds = monthlyAllocateds.filter(({ projection }) => projection.issue);
    const validAllocateds = monthlyAllocateds.filter(({ projection }) => !projection.issue);
    const operationalCost = validAllocateds.reduce((total, { projection }) => total + projection.cost, 0);
    const projectedSale = validAllocateds.reduce((total, { projection }) => total + projection.sale, 0);
    const projectedHours = validAllocateds.reduce((total, { projection }) => total + projection.hours, 0);

    return {
      ...monthInfo,
      businessDays,
      globalAvailableHours,
      projectedHours,
      allocatedCount: monthlyAllocateds.length,
      projectedAllocatedCount: validAllocateds.length,
      validAllocateds,
      invalidAllocateds,
      operationalCost,
      projectedSale,
      marginPercent: projectedSale > 0 ? ((projectedSale - operationalCost) / projectedSale) * 100 : 0
    };
  });
}

function projectionValueIssue(allocated) {
  const hourlyRate = Number(allocated.hourlyRate || 0);
  const saleHourlyRate = Number(allocated.saleHourlyRate || 0);
  if (!Number.isFinite(hourlyRate) || !Number.isFinite(saleHourlyRate) || hourlyRate <= 0 || saleHourlyRate <= 0) {
    return 'Custo ou venda por hora ausente ou inválido';
  }
  if (hourlyRate > 1000 || saleHourlyRate > 1000) return 'Valor por hora acima de R$ 1.000,00';
  if (hourlyRate > saleHourlyRate) return 'Custo por hora maior que a venda';
  return '';
}

function renderFinanceProjection() {
  const grid = $('#financeProjectionCards');
  if (!grid) return;

  const rows = financeProjectionRows();
  const summary = $('#financeProjectionSummary');
  if (summary) {
    const first = rows[0]?.label || '';
    const last = rows[rows.length - 1]?.label || '';
    summary.textContent = first && last
      ? `${first} até ${last}; calendário nacional`
      : 'Próximos 6 meses';
  }

  grid.innerHTML = rows.map((row) => `
    <button class="finance-projection-card" type="button" data-projection-month="${escapeHtml(row.monthYear)}">
      <span>${escapeHtml(row.label)}</span>
      <strong>${row.allocatedCount}</strong>
      <small>Qtde de alocados</small>
      <div class="finance-projection-values">
        <div>
          <small>Custo operacional</small>
          <b>${formatCurrency(row.operationalCost)}</b>
        </div>
        <div>
          <small>Venda projetada</small>
          <b>${formatCurrency(row.projectedSale)}</b>
        </div>
      </div>
      ${row.invalidAllocateds.length ? `
        <div class="finance-projection-alert">
          ${row.invalidAllocateds.length} cadastro(s) fora da projeção por valor inconsistente
        </div>
      ` : ''}
      <small>${row.businessDays} dias úteis / ${formatWorkHours(row.globalAvailableHours)} padrão</small>
      <small>${formatWorkHours(row.projectedHours)} projetadas no calendário</small>
      <small>Margem ${formatRatio(row.marginPercent)}</small>
    </button>
  `).join('');
}

function businessCalendarClientName(clientId) {
  if (!clientId) return 'Todos';
  return state.clients.find((client) => client.id === clientId)?.customerName || 'Cliente não encontrado';
}

function businessCalendarPeriodLabel(entry) {
  return entry.allDay ? 'Dia inteiro' : `${entry.startTime || '00:00'} - ${entry.endTime || '23:59'}`;
}

function renderBusinessCalendarOptions() {
  const startSelect = $('#businessCalendarStartTime');
  const endSelect = $('#businessCalendarEndTime');
  const options = timeOptionsHtml();
  if (startSelect && !startSelect.options.length) {
    startSelect.innerHTML = options;
    startSelect.value = '00:00';
  }
  if (endSelect && !endSelect.options.length) {
    endSelect.innerHTML = options;
    endSelect.value = '23:59';
  }

  const clientSelect = $('#businessCalendarClientSelect');
  if (clientSelect) {
    const current = clientSelect.value || '';
    clientSelect.innerHTML = '<option value="">Todos</option>' + state.clients
      .slice()
      .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
      .map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName)}</option>`)
      .join('');
    clientSelect.value = current && state.clients.some((client) => client.id === current) ? current : '';
  }
}

function syncBusinessCalendarTimeState() {
  const form = $('#businessCalendarForm');
  if (!form) return;
  const allDay = form.elements.allDay?.checked ?? true;
  ['startTime', 'endTime'].forEach((fieldName) => {
    if (form.elements[fieldName]) form.elements[fieldName].disabled = allDay;
  });
}

function renderBusinessCalendar() {
  renderBusinessCalendarOptions();
  syncBusinessCalendarTimeState();
  const count = $('#businessCalendarCount');
  if (count) count.textContent = state.businessCalendar.length;
  const table = $('#businessCalendarTable');
  if (!table) return;

  const rows = (state.businessCalendar || [])
    .slice()
    .sort((first, second) => (
      String(first.date || '').localeCompare(String(second.date || ''))
      || businessCalendarClientName(first.clientId).localeCompare(businessCalendarClientName(second.clientId), 'pt-BR', { sensitivity: 'base' })
    ));

  table.innerHTML = rows.length
    ? rows.map((entry) => `
      <tr class="clickable-row" data-edit-business-calendar="${escapeHtml(entry.id)}">
        <td><strong>${escapeHtml(formatDateOnlyBR(entry.date))}</strong></td>
        <td>${escapeHtml(businessCalendarPeriodLabel(entry))}</td>
        <td>${escapeHtml(businessCalendarClientName(entry.clientId))}</td>
        <td>${escapeHtml(entry.reason || '-')}</td>
        <td>${escapeHtml(entry.observation || '-')}</td>
        <td><button class="ghost-action table-action" type="button" data-delete-business-calendar="${escapeHtml(entry.id)}">Excluir</button></td>
      </tr>
    `).join('')
    : '<tr><td colspan="6">Nenhum feriado cadastrado.</td></tr>';
}

function loadBusinessCalendarForEdit(entry) {
  state.editing.businessCalendarId = entry.id;
  fillForm('#businessCalendarForm', {
    date: entry.date,
    allDay: entry.allDay ? 'on' : '',
    startTime: entry.startTime || '00:00',
    endTime: entry.endTime || '23:59',
    clientId: entry.clientId || '',
    reason: entry.reason,
    observation: entry.observation
  }, 'Atualizar feriado');
  const form = $('#businessCalendarForm');
  if (form?.elements.allDay) form.elements.allDay.checked = entry.allDay === true;
  syncBusinessCalendarTimeState();
  toast('Feriado carregado para atualização.');
}

function openFinanceProjectionDetails(monthYear) {
  const row = financeProjectionRows().find((item) => item.monthYear === monthYear);
  if (!row) return;
  let modal = $('#financeProjectionDetails');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'financeProjectionDetails';
    modal.className = 'modal hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'financeProjectionDetailsTitle');
    modal.innerHTML = `
      <section class="modal-card">
        <div class="modal-heading"><div><h2 id="financeProjectionDetailsTitle"></h2><p id="financeProjectionDetailsSummary"></p></div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Consultor</th><th>Cliente</th><th>Horas projetadas</th><th>Custo/h</th><th>Venda/h</th><th>Custo projetado</th><th>Venda projetada</th><th>Situação</th></tr></thead>
            <tbody id="financeProjectionDetailsTable"></tbody>
          </table>
        </div>
        <div class="inline-actions"><button class="secondary-action" type="button" data-projection-return>Voltar</button></div>
      </section>`;
    const close = () => {
      closeSurfaceDialog(modal);
      $('#financeProjectionCards')?.querySelector(`[data-projection-month="${CSS.escape(modal.dataset.month)}"]`)?.focus();
    };
    modal.addEventListener('click', (event) => {
      if (event.target === modal || event.target.closest('[data-projection-return]')) close();
    });
    modal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
    });
    document.body.append(modal);
  }
  modal.dataset.month = monthYear;
  $('#financeProjectionDetailsTitle').textContent = `Projeção · ${row.label}`;
  $('#financeProjectionDetailsSummary').textContent = `${row.validAllocateds.length} cadastro(s) no cálculo · ${row.invalidAllocateds.length} fora por valor inconsistente`;
  $('#financeProjectionDetailsTable').innerHTML = [...row.validAllocateds, ...row.invalidAllocateds].map((allocated) => {
    const { hours, issue, hourlyRate, saleHourlyRate, cost, sale } = allocated.projection;
    const clientName = state.clients.find((client) => client.id === allocated.clientId)?.customerName || allocated.clientName || '-';
    return `<tr${issue ? ' class="finance-projection-excluded"' : ''}>
      <td>${escapeHtml(allocated.consultant)}</td>
      <td>${escapeHtml(clientName)}</td>
      <td>${issue ? '—' : formatWorkHours(hours)}</td>
      <td title="Média ponderada pelas horas do período">${formatCurrency(hourlyRate)}</td>
      <td title="Média ponderada pelas horas do período">${formatCurrency(saleHourlyRate)}</td>
      <td>${issue ? '—' : formatCurrency(cost)}</td>
      <td>${issue ? '—' : formatCurrency(sale)}</td>
      <td>${escapeHtml(issue ? 'Fora da projeção · ' + issue : 'Incluído na projeção')}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="8">Nenhum alocado neste mês.</td></tr>';
  openSurfaceDialog(modal);
  $('[data-projection-return]', modal)?.focus();
}


function renderAllocatedFilters() {
  const typeSelect = $('#allocatedFilterType');
  const valueSelect = $('#allocatedFilterValue');
  const activeFilter = $('#allocatedActiveFilter');
  const inactiveFilter = $('#allocatedInactiveFilter');
  if (!typeSelect || !valueSelect) return;

  const type = state.allocatedFilter.type || typeSelect.value;
  const selected = state.allocatedFilter.value || valueSelect.value;
  const status = state.allocatedFilter.status || '';
  let options = [{ value: '', label: 'Todos' }];

  typeSelect.value = type;
  if (activeFilter) activeFilter.checked = status === 'active';
  if (inactiveFilter) inactiveFilter.checked = status === 'inactive';

  if (type === 'consultant') {
    const consultants = [...new Set(state.allocateds.map((allocated) => allocated.consultant).filter(Boolean))];
    options = options.concat(
      consultants
        .sort((first, second) => first.localeCompare(second, 'pt-BR', { sensitivity: 'base' }))
        .map((consultant) => ({ value: consultant, label: consultant }))
    );
  }

  if (type === 'client') {
    options = options.concat(
      state.clients
        .slice()
        .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
        .map((client) => ({ value: client.id, label: client.customerName }))
    );
  }

  valueSelect.disabled = !type;
  valueSelect.innerHTML = options.map((option) => `<option value="${option.value}">${option.label}</option>`).join('');
  valueSelect.value = options.some((option) => option.value === selected) ? selected : '';
  state.allocatedFilter.value = valueSelect.value;
  state.allocatedFilter.status = status;
}

function getFilteredAllocateds() {
  const { type, value, status } = state.allocatedFilter;
  let allocateds = state.allocateds;

  if (status === 'active') {
    allocateds = allocateds.filter((allocated) => (
      allocated.active === true
      && !isAllocatedAlsoActiveInCandidatePool(allocated)
    ));
  }

  if (status === 'inactive') {
    allocateds = allocateds.filter((allocated) => allocated.active !== true);
  }

  if (!type || !value) return allocateds;

  if (type === 'consultant') {
    return allocateds.filter((allocated) => allocated.consultant === value);
  }

  if (type === 'client') {
    return allocateds.filter((allocated) => allocated.clientId === value);
  }

  return allocateds;
}

function updateAllocatedSelectionState(allocateds) {
  const visibleIds = new Set(allocateds.map((allocated) => allocated.id));
  state.selectedAllocatedIds = new Set([...state.selectedAllocatedIds].filter((id) => visibleIds.has(id)));

  const selectedCount = state.selectedAllocatedIds.size;
  const selectAll = $('#allocatedSelectAll');
  const selectedCountElement = $('#allocatedSelectedCount');
  if (selectAll) {
    selectAll.checked = allocateds.length > 0 && selectedCount === allocateds.length;
    selectAll.indeterminate = selectedCount > 0 && selectedCount < allocateds.length;
    selectAll.disabled = allocateds.length === 0;
  }
  if (selectedCountElement) {
    selectedCountElement.textContent = `${selectedCount} selecionado${selectedCount === 1 ? '' : 's'}`;
  }
}

function allocatedCsvRows(rows = getFilteredAllocateds()) {
  return rows.map((allocated) => {
    const client = state.clients.find((item) => item.id === allocated.clientId);
    return {
      'ID origem': allocated.externalId || '',
      'Codigo': allocated.code || '',
      Consultor: allocated.consultant || '',
      Skill: allocated.skill || '',
      Cliente: allocated.clientName || client?.customerName || '',
      'Valor Hora': formatCurrency(allocated.hourlyRate),
      'Valor Venda Hora': formatCurrency(allocated.saleHourlyRate),
      'Horas Mes': allocated.monthlyHours || '',
      Fone: allocated.phone || '',
      'Email Consultor': allocated.consultantEmail || '',
      'Inicio': allocated.startDate || '',
      Ativo: allocated.active ? 'Sim' : 'Nao',
      'Termino': allocated.endDate || '',
      Gestor: allocated.manager || '',
      'Email Gestor': allocated.managerEmail || '',
      'Fone Gestor': allocated.managerPhone || ''
    };
  });
}

function exportAllocatedCsv() {
  const allocateds = getFilteredAllocateds();
  const selected = allocateds.filter((allocated) => state.selectedAllocatedIds.has(allocated.id));
  const rows = selected.length ? selected : allocateds;
  downloadCsv('alocados', allocatedCsvRows(rows));
  toast(selected.length ? `${selected.length} alocado${selected.length === 1 ? '' : 's'} exportado${selected.length === 1 ? '' : 's'}.` : 'CSV gerado com o filtro atual.');
}

async function exportAllocatedDocuments(button) {
  const allocatedIds = [...state.selectedAllocatedIds];
  const templateId = $('#allocatedDocumentTemplate')?.value || 'all';

  if (!allocatedIds.length) {
    toast('Selecione ao menos um alocado para gerar os formulários.');
    return;
  }

  const originalLabel = button?.textContent;
  if (button) {
    button.disabled = true;
    button.textContent = 'Gerando...';
  }

  try {
    await apiDownload('/api/allocateds/export-documents', {
      method: 'POST',
      body: JSON.stringify({
        allocatedIds,
        templateIds: [templateId]
      })
    });
      toast('Formulários gerados.');
  } catch (error) {
    toast(error.message || 'Não foi possível gerar os formulários.');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }
}

function renderAllocateds() {
  window.updateAllocatedRecordActions?.();
  const allocateds = getFilteredAllocateds();
  $('#allocatedCount').textContent = allocateds.length;
  $('#allocatedTable').innerHTML = allocateds
    .map((allocated) => {
      const client = state.clients.find((item) => item.id === allocated.clientId);
      const checked = state.selectedAllocatedIds.has(allocated.id) ? 'checked' : '';
      return `
        <tr class="clickable-row" data-edit-allocated="${allocated.id}">
          <td><input type="checkbox" data-select-allocated="${allocated.id}" aria-label="Selecionar ${allocated.consultant || allocated.code || 'alocado'}" ${checked} /></td>
          <td>${allocated.externalId || '-'}</td>
          <td><strong>${allocated.code}</strong></td>
          <td>${allocated.consultant || '-'}</td>
          <td>${allocated.skill || '-'}</td>
          <td>${allocated.clientName || client?.customerName || '-'}</td>
          <td>${formatCurrency(allocated.hourlyRate)}</td>
          <td>${formatCurrency(allocated.saleHourlyRate)}</td>
          <td>${allocated.monthlyHours || '-'}</td>
          <td>${allocated.phone || '-'}</td>
          <td>${allocated.consultantEmail || '-'}</td>
          <td>${allocated.startDate || '-'}</td>
          <td>${allocated.active ? 'Sim' : 'Não'}</td>
          <td>${allocated.endDate || '-'}</td>
          <td>${allocated.manager || '-'}</td>
          <td>${allocated.managerEmail || '-'}</td>
          <td>${allocated.managerPhone || '-'}</td>
        </tr>
      `;
    })
    .join('');
  updateAllocatedSelectionState(allocateds);
}

function workHourAllocatedOptions() {
  const rows = isCurrentUserAdmin()
    ? state.allocateds.filter((allocated) => allocated.active === true)
    : activeAllocatedsForCurrentUser();
  const enabledClients = new Set(state.clients.filter((client) => client.usesTimesheet).map((client) => client.id));
  return rows.filter((allocated) => enabledClients.has(allocated.clientId))
    .slice()
    .sort((first, second) => String(first.consultant || '').localeCompare(String(second.consultant || ''), 'pt-BR', { sensitivity: 'base' }));
}

function workHourClientName(allocatedId) {
  const allocated = state.allocateds.find((item) => item.id === allocatedId);
  const client = state.clients.find((item) => item.id === allocated?.clientId);
  return allocated?.clientName || client?.customerName || '';
}

function formatWorkHours(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return '-';
  const sign = number < 0 ? '-' : '';
  const absolute = Math.abs(number);
  const hours = Math.trunc(absolute);
  const minutes = Math.round((absolute - hours) * 60);
  return `${sign}${hours}H${String(minutes).padStart(2, '0')}`;
}

function currentMonthValue() {
  return new Date().toISOString().slice(0, 7);
}

function timesheetModeForAllocated(allocatedId = '') {
  const allocated = state.allocateds.find((item) => item.id === allocatedId);
  const client = state.clients.find((item) => item.id === allocated?.clientId);
  return client?.timesheetMode === 'detailed' ? 'detailed' : 'simplified';
}

function renderWorkHourMode() {
  const detailed = timesheetModeForAllocated($('#workHourAllocatedSelect')?.value || '') === 'detailed';
  $$('[data-work-hour-simple]').forEach((element) => { element.hidden = detailed; });
  $$('[data-work-hour-detailed]').forEach((element) => { element.hidden = !detailed; });
}

function renderWorkHourProjects() {
  const allocated = state.allocateds.find((item) => item.id === $('#workHourAllocatedSelect')?.value);
  const projects = state.timesheetProjects.filter((item) => item.clientId === allocated?.clientId && item.active);
  const select = $('#workHourProjectSelect');
  if (!select) return;
  const current = select.value;
  select.innerHTML = projects.length
    ? '<option value="">Selecione</option>' + projects.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')
    : '<option value="">Crie um projeto para continuar</option>';
  select.value = projects.some((item) => item.id === current) ? current : '';
}

function renderWorkHourDayTotal() {
  const allocatedId = $('#workHourAllocatedSelect')?.value || '';
  const date = $('#workHourForm input[name="date"]')?.value || '';
  const total = state.workHours.filter((item) => item.allocatedId === allocatedId && item.date === date)
    .reduce((sum, item) => sum + Number(item.hours || 0), 0);
  if ($('#workHourDayTotal')) $('#workHourDayTotal').textContent = `Total lançado no dia: ${formatWorkHours(total)}`;
}

function monthlyWorkHourRows(allocatedId = '', date = '') {
  const monthYear = String(date || currentMonthValue()).slice(0, 7);
  if (!allocatedId || !/^\d{4}-\d{2}$/.test(monthYear)) return { monthYear, rows: [], total: 0 };
  const rows = state.workHours
    .filter((entry) => entry.allocatedId === allocatedId && String(entry.date || '').startsWith(`${monthYear}-`))
    .slice()
    .sort((first, second) => String(first.date || '').localeCompare(String(second.date || ''))
      || String(first.startTime || '').localeCompare(String(second.startTime || ''))
      || String(first.createdAt || '').localeCompare(String(second.createdAt || '')));
  return { monthYear, rows, total: rows.reduce((sum, entry) => sum + Number(entry.hours || 0), 0) };
}

function renderWorkHourMonthList({ formId, allocatedSelector, listSelector, summarySelector, target }) {
  const form = $(`#${formId}`);
  const list = $(listSelector);
  const summary = $(summarySelector);
  if (!form || !list || !summary) return;
  const { rows, total } = monthlyWorkHourRows($(allocatedSelector)?.value || '', form.elements.date?.value || currentMonthValue());
  summary.textContent = `Total do mês: ${formatWorkHours(total)} • ${rows.length} lançamento(s)`;
  list.innerHTML = rows.length ? rows.map((entry) => {
    const detail = entry.mode === 'detailed'
      ? [entry.activity, entry.startTime && entry.endTime ? `${entry.startTime}–${entry.endTime}` : ''].filter(Boolean).join(' • ')
      : entry.observation || 'Sem observação';
    return `<button class="timesheet-month-entry" type="button" data-edit-work-hour="${escapeHtml(entry.id)}" data-edit-work-hour-target="${target}">
      <span class="timesheet-month-entry-date">${escapeHtml(formatDateOnlyBR(entry.date))}</span>
      <span class="timesheet-month-entry-hours">${escapeHtml(formatWorkHours(entry.hours))}</span>
      <span>${escapeHtml(entry.project || '-')}</span>
      <span class="timesheet-month-entry-detail" title="${escapeHtml(detail)}">${escapeHtml(detail)}</span>
    </button>`;
  }).join('') : '<p class="timesheet-month-empty">Nenhum lançamento realizado neste mês.</p>';
}

function renderWorkHourMonthLists() {
  renderWorkHourMonthList({ formId: 'workHourForm', allocatedSelector: '#workHourAllocatedSelect', listSelector: '#workHourMonthList', summarySelector: '#workHourMonthSummary', target: 'workHourForm' });
  renderWorkHourMonthList({ formId: 'billingEntryForm', allocatedSelector: '#billingEntryAllocatedSelect', listSelector: '#billingEntryMonthList', summarySelector: '#billingEntryMonthSummary', target: 'billingEntryForm' });
}

function loadWorkHourForEdit(entry, formId) {
  const form = $(`#${formId}`);
  if (!entry || !form) return;
  state.editing.workHourId = entry.id;
  state.editing.workHourFormId = formId;
  if (formId === 'workHourForm') {
    $('#workHourAllocatedSelect').value = entry.allocatedId;
    const clientField = $('#workHourClientName');
    if (clientField) clientField.value = workHourClientName(entry.allocatedId);
    renderWorkHourProjects();
    renderWorkHourMode();
  } else {
    $('#billingEntryAllocatedSelect').value = entry.allocatedId;
    renderBillingEntrySelectors();
  }
  fillForm(`#${formId}`, { allocatedId: entry.allocatedId, date: entry.date, hours: entry.hours, projectId: entry.projectId, startTime: entry.startTime || '', endTime: entry.endTime || '', activity: entry.activity || '', observation: entry.observation || '' }, 'Atualizar apontamento');
  const cancelButton = formId === 'workHourForm' ? $('#workHourCancelEditButton') : $('#billingEntryCancelEditButton');
  if (cancelButton) cancelButton.hidden = false;
  renderWorkHourDayTotal();
  renderWorkHourMonthLists();
  toast('Lançamento carregado para edição.');
}

function clearWorkHourEditor(formId, preserve = {}) {
  const form = $(`#${formId}`);
  if (!form) return;
  if (state.editing.workHourFormId === formId) {
    state.editing.workHourId = '';
    state.editing.workHourFormId = '';
  }
  form.reset();
  if (formId === 'workHourForm') {
    renderWorkHourSelectors();
    if (preserve.allocatedId) form.elements.allocatedId.value = preserve.allocatedId;
    if (preserve.date) form.elements.date.value = preserve.date;
    const clientField = $('#workHourClientName');
    if (clientField) clientField.value = workHourClientName(form.elements.allocatedId?.value || '');
    renderWorkHourProjects();
    renderWorkHourMode();
  } else {
    renderBillingEntrySelectors();
    if (preserve.allocatedId) form.elements.allocatedId.value = preserve.allocatedId;
    if (preserve.date) form.elements.date.value = preserve.date;
    renderBillingEntrySelectors();
  }
  setSubmitLabel(form, 'Salvar apontamento');
  const cancelButton = formId === 'workHourForm' ? $('#workHourCancelEditButton') : $('#billingEntryCancelEditButton');
  if (cancelButton) cancelButton.hidden = true;
  renderWorkHourDayTotal();
  renderWorkHourMonthLists();
}

function renderWorkHourSelectors() {
  const allocateds = workHourAllocatedOptions();
  const options = allocateds.map((allocated) => {
    const clientName = workHourClientName(allocated.id);
    return `<option value="${escapeHtml(allocated.id)}">${escapeHtml([allocated.consultant, clientName].filter(Boolean).join(' - '))}</option>`;
  }).join('');

  ['#workHourAllocatedSelect', '#workHourCloseAllocatedSelect'].forEach((selector) => {
    const select = $(selector);
    if (!select) return;
    const current = select.value;
    select.innerHTML = options ? '<option value="">Selecione</option>' + options : '<option value="">Nenhum alocado ativo disponível</option>';
    select.value = allocateds.some((allocated) => allocated.id === current) ? current : '';
  });

  const filterAllocated = $('#workHourFilterAllocated');
  if (filterAllocated) {
    const current = state.workHourFilter.allocatedId || filterAllocated.value || '';
    filterAllocated.innerHTML = '<option value="">Todos</option>' + options;
    filterAllocated.value = allocateds.some((allocated) => allocated.id === current) ? current : '';
    state.workHourFilter.allocatedId = filterAllocated.value;
  }

  const filterClient = $('#workHourFilterClient');
  if (filterClient) {
    const clientIds = new Set(allocateds.map((allocated) => allocated.clientId).filter(Boolean));
    const current = state.workHourFilter.clientId || filterClient.value || '';
    filterClient.innerHTML = '<option value="">Todos</option>' + state.clients
      .filter((client) => clientIds.has(client.id))
      .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
      .map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName)}</option>`)
      .join('');
    filterClient.value = clientIds.has(current) ? current : '';
    state.workHourFilter.clientId = filterClient.value;
  }

  const selectedAllocatedId = $('#workHourAllocatedSelect')?.value || '';
  const clientField = $('#workHourClientName');
  if (clientField) clientField.value = workHourClientName(selectedAllocatedId);
  renderWorkHourProjects();
  renderWorkHourMode();
  renderWorkHourDayTotal();

  renderWorkHourClosureStatus();
}

function getFilteredWorkHours() {
  const allowedAllocatedIds = new Set(workHourAllocatedOptions().map((allocated) => allocated.id));
  let rows = state.workHours.filter((entry) => allowedAllocatedIds.has(entry.allocatedId));
  const { allocatedId, clientId, dateFrom, dateTo } = state.workHourFilter;

  if (allocatedId) rows = rows.filter((entry) => entry.allocatedId === allocatedId);
  if (clientId) rows = rows.filter((entry) => entry.clientId === clientId);
  if (dateFrom) rows = rows.filter((entry) => String(entry.date || '') >= dateFrom);
  if (dateTo) rows = rows.filter((entry) => String(entry.date || '') <= dateTo);

  return rows.sort((first, second) => String(second.date || '').localeCompare(String(first.date || '')));
}

function workHourCsvRows(rows = getFilteredWorkHours()) {
  return rows.map((entry) => ({
    allocatedId: entry.allocatedId || '',
    Consultor: entry.consultantName || '',
    Data: entry.date || '',
    'Horas Trabalhadas': formatWorkHours(entry.hours),
    Tipo: entry.mode === 'detailed' ? 'Detalhada' : 'Simplificada',
    Cliente: workHourClientName(entry.allocatedId),
    Projeto: entry.project || '',
    Atividade: entry.activity || '',
    Entrada: entry.startTime || '',
    Saida: entry.endTime || '',
    Observacao: entry.observation || ''
  }));
}

function renderWorkHourClosureStatus() {
  const element = $('#workHourClosureStatus');
  if (!element) return;
  const allocatedId = $('#workHourCloseAllocatedSelect')?.value || '';
  const monthYear = $('#workHourCloseMonth')?.value || '';
  const closure = state.workHourClosures.find((item) => item.allocatedId === allocatedId && item.monthYear === monthYear);
  if (!allocatedId || !monthYear) {
    element.textContent = '';
    return;
  }
  if (!closure) {
    element.textContent = 'Período ainda não finalizado.';
    return;
  }
  const missing = closure.missingBusinessDays?.length
    ? ` Dias úteis sem apontamento: ${closure.missingBusinessDays.join(', ')}.`
    : ' Todos os dias úteis preenchidos.';
  const finalizedAt = new Date(closure.finalizedAt || closure.updatedAt || Date.now());
  element.textContent = `Finalizado em ${formatDateTimeBR(finalizedAt)}.${missing}`;
}

function renderWorkHours() {
  renderWorkHourSelectors();
  renderWorkHourMonthLists();
  const accessSummary = $('#workHourAccessSummary');
  if (accessSummary) {
    accessSummary.textContent = isCurrentUserAdmin()
      ? 'Admin: consulta, importação e exportação geral'
      : 'Consultor: apontamento dos seus contratos ativos';
  }

  const rows = getFilteredWorkHours();
  const count = $('#workHourCount');
  if (count) count.textContent = rows.length;
  const table = $('#workHourTable');
  if (!table) return;

  table.innerHTML = rows.map((entry) => `
    <tr>
      <td>${escapeHtml(entry.consultantName || '-')}</td>
      <td>${escapeHtml(entry.date || '-')}</td>
      <td>${escapeHtml(formatWorkHours(entry.hours))}</td>
      <td>${entry.mode === 'detailed' ? 'Detalhada' : 'Simplificada'}</td>
      <td>${escapeHtml(workHourClientName(entry.allocatedId) || '-')}</td>
      <td>${escapeHtml(entry.project || '-')}</td>
      <td>${escapeHtml(entry.mode === 'detailed' ? `${entry.activity || '-'} (${entry.startTime || '-'}–${entry.endTime || '-'})` : '-')}</td>
      <td>${escapeHtml(entry.observation || '-')}</td>
    </tr>
  `).join('');
  renderTimesheetAdministration();
}

function renderTimesheetAdministration() {
  const enabled = state.clients.filter((client) => client.usesTimesheet);
  const options = enabled.map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName)}</option>`).join('');
  const periodClient = $('#timesheetPeriodClient');
  if (periodClient) periodClient.innerHTML = '<option value="">Todos (regra geral)</option>' + options;
  const cockpitClient = $('#timesheetCockpitClient');
  if (cockpitClient) {
    const current = cockpitClient.value;
    cockpitClient.innerHTML = '<option value="">Todos</option>' + options;
    cockpitClient.value = current;
  }
  if ($('#timesheetPeriodList')) $('#timesheetPeriodList').innerHTML = state.timesheetPeriods
    .slice().sort((a, b) => b.monthYear.localeCompare(a.monthYear)).map((period) => {
      const client = state.clients.find((item) => item.id === period.clientId);
      return `<p><strong>${escapeHtml(client?.customerName || 'Regra geral')}</strong> — ${escapeHtml(period.monthYear)} — ${period.status === 'OPEN' ? 'Aberto' : 'Fechado'} — limite ${escapeHtml(period.finalDeadline || 'não informado')}</p>`;
    }).join('') || '<p class="empty-state">Nenhum calendário cadastrado.</p>';
  renderTimesheetCockpit();
}

function renderTimesheetCockpit() {
  const tbody = $('#timesheetCockpitTable');
  if (!tbody) return;
  const month = $('#timesheetCockpitMonth')?.value || currentMonthValue();
  const clientFilter = $('#timesheetCockpitClient')?.value || '';
  const rows = state.allocateds.filter((item) => item.active && (!clientFilter || item.clientId === clientFilter)
    && state.clients.some((client) => client.id === item.clientId && client.usesTimesheet)).map((allocated) => {
      const actual = state.workHours.filter((item) => item.allocatedId === allocated.id && String(item.date).startsWith(`${month}-`))
        .reduce((sum, item) => sum + Number(item.hours || 0), 0);
      const expected = Number(allocated.monthlyHours || 0);
      const period = state.timesheetPeriods.find((item) => item.clientId === allocated.clientId && item.monthYear === month)
        || state.timesheetPeriods.find((item) => !item.clientId && item.monthYear === month);
      const today = new Date();
      const todayIso = today.toISOString().slice(0, 10);
      const expired = month < currentMonthValue() || period?.status === 'CLOSED' || (period?.finalDeadline && todayIso > period.finalDeadline);
      const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
      const elapsedRatio = month === currentMonthValue() ? Math.min(1, Number(todayIso.slice(8, 10)) / daysInMonth) : (month < currentMonthValue() ? 1 : 0);
      const partialLate = period?.partialRequired && month === currentMonthValue()
        && today.getDay() >= Number(period.weeklyDeadlineDay || 1) && actual < expected * elapsedRatio;
      const status = actual >= expected && expected > 0 ? 'Em dia'
        : expired ? (actual ? 'Atrasado' : 'Sem lançamento')
          : partialLate ? (actual ? 'Atrasado parcial' : 'Sem lançamento parcial')
            : actual ? 'Parcial' : 'Pendente';
      return { allocated, actual, expected, status };
    });
  tbody.innerHTML = rows.map(({ allocated, actual, expected, status }) => `<tr><td>${escapeHtml(workHourClientName(allocated.id))}</td><td>${escapeHtml(allocated.consultant)}</td><td>${formatWorkHours(expected)}</td><td>${formatWorkHours(actual)}</td><td><strong>${status}</strong></td></tr>`).join('')
    || '<tr><td colspan="5">Nenhum consultor habilitado para o filtro.</td></tr>';
  if ($('#timesheetCockpitSummary')) $('#timesheetCockpitSummary').textContent = `${rows.filter((row) => row.status.toLowerCase().includes('atrasado') || row.status.toLowerCase().includes('sem lançamento')).length} atraso(s) no período`;
}

function parseWorkHourCsv(text) {
  const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return [];
  const separator = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(separator).map((header) => normalizeText(header));
  const keyFor = (aliases) => headers.findIndex((header) => aliases.includes(header));
  const indexes = {
    allocatedId: keyFor(['allocatedid', 'consultorid', 'idconsultor', 'id']),
    date: keyFor(['date', 'data']),
    hours: keyFor(['hours', 'horas', 'horastrabalhadas', 'horas trabalhadas']),
    project: keyFor(['project', 'projeto']),
    observation: keyFor(['observation', 'observacao'])
  };
  return lines.slice(1).map((line) => {
    const cells = line.split(separator).map((cell) => cell.trim());
    return {
      allocatedId: cells[indexes.allocatedId] || '',
      date: cells[indexes.date] || '',
      hours: String(cells[indexes.hours] || '').replace(',', '.'),
      project: indexes.project >= 0 ? cells[indexes.project] || '' : '',
      observation: indexes.observation >= 0 ? cells[indexes.observation] || '' : ''
    };
  });
}

async function importWorkHoursFromFile(button) {
  const file = $('#workHourImportFile')?.files?.[0];
  if (!file) {
    toast('Selecione um arquivo CSV para importar.');
    return;
  }
  const originalText = setSubmitButtonBusy(button, 'Importando...');
  try {
    const rows = parseWorkHourCsv(await file.text());
    const result = await api('/api/work-hours/import', {
      method: 'POST',
      body: JSON.stringify({ rows })
    });
    await refresh();
    toast(`${result.imported || 0} apontamento(s) importado(s).`);
  } catch (error) {
    toast(error.message || 'Não foi possível importar as horas.');
  } finally {
    restoreSubmitButton(button, originalText || 'Importar CSV');
  }
}

async function finalizeWorkHourPeriod(button, confirmMissingDays = false) {
  const allocatedId = $('#workHourCloseAllocatedSelect')?.value || '';
  const monthYear = $('#workHourCloseMonth')?.value || '';
  if (!allocatedId || !monthYear) {
    toast('Informe consultor e mês para finalizar.');
    return;
  }

  const originalText = setSubmitButtonBusy(button, 'Finalizando...');
  try {
    const response = await fetch('/api/work-hours/finalize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(session.token ? { Authorization: `Bearer ${session.token}` } : {})
      },
      body: JSON.stringify({ allocatedId, monthYear, confirmMissingDays })
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 409 && payload.missingBusinessDays?.length) {
      const confirmed = window.confirm(`Existem dias úteis sem apontamento: ${payload.missingBusinessDays.join(', ')}. Deseja finalizar mesmo assim?`);
      if (confirmed) {
        await finalizeWorkHourPeriod(button, true);
      }
      return;
    }
    if (!response.ok) {
      throw new Error(repairEncodingArtifacts(payload.error || 'Não foi possível finalizar o período.'));
    }
    upsertStateItem('workHourClosures', sanitizeApiPayload(payload));
    renderWorkHours();
    toast('Período finalizado e ADMINs notificados.');
  } catch (error) {
    toast(error.message || 'Não foi possível finalizar o período.');
  } finally {
    restoreSubmitButton(button, originalText || 'Finalizar período');
  }
}

function statusReportLightLabel(value = '') {
  const light = String(value || '').toLowerCase();
  if (!light) return '';
  if (light === 'vermelho') return 'Vermelho';
  if (light === 'amarelo') return 'Amarelo';
  return light === 'verde' ? 'Verde' : '';
}

function statusReportLightClass(value = '') {
  const light = String(value || '').toLowerCase();
  return ['verde', 'amarelo', 'vermelho'].includes(light) ? light : '';
}

function renderStatusReportLightCell(value = '') {
  const light = statusReportLightClass(value);
  if (!light) return '<span>-</span>';
  return `<span class="status-report-pill status-report-pill-${light}">${escapeHtml(statusReportLightLabel(light))}</span>`;
}

function statusReportOwnerLabel(report = {}) {
  return 'Gerson';
}

function reportTextLines(value = '') {
  return String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function renderReportLineList(value = '', emptyLabel = '-') {
  const lines = reportTextLines(value);
  if (!lines.length) return `<p class="status-report-empty">${escapeHtml(emptyLabel)}</p>`;
  return `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
}

function activeStatusReportAllocatedOptions() {
  return state.allocateds
    .filter((allocated) => allocated.active === true)
    .slice()
    .sort((first, second) => String(first.consultant || '').localeCompare(String(second.consultant || ''), 'pt-BR', { sensitivity: 'base' }));
}

function statusReportBelongsToCurrentConsultant(report = {}) {
  if (!isCurrentUserConsultant()) return true;
  const email = currentUserEmail();
  const name = currentUserNameKey();
  if (email && String(report.consultantEmail || '').trim().toLowerCase() === email) return true;
  if (email && String(report.createdByEmail || '').trim().toLowerCase() === email) return true;
  return name && normalizeText(report.consultantName || '') === name;
}

function currentConsultantStatusReports() {
  return state.statusReports
    .filter(statusReportBelongsToCurrentConsultant)
    .slice()
    .sort((first, second) => String(second.referenceMonth || second.reportDate || '').localeCompare(String(first.referenceMonth || first.reportDate || '')));
}

function currentConsultantDraftReport(allocated = activeAllocatedsForCurrentUser()[0], month = currentStatusReportMonthKey()) {
  const client = state.clients.find((item) => item.id === allocated?.clientId);
  return {
    id: '',
    allocatedId: allocated?.id || '',
    clientId: client?.id || allocated?.clientId || '',
    clientName: client?.customerName || allocated?.clientName || 'Não vinculado',
    consultantName: allocated?.consultant || state.currentUser?.name || session.user?.name || 'Consultor',
    consultantEmail: allocated?.consultantEmail || currentUserEmail(),
    period: month ? formatMonthLabel(month) : '',
    referenceMonth: month,
    reportDate: new Date().toISOString().slice(0, 10),
    alcateiaOwner: 'Gerson',
    statusLight: '',
    executiveSummary: '',
    tasks: '',
    nextSteps: '',
    attentionPoints: '',
    risks: '',
    recommendedActions: '',
    governanceNote: ''
  };
}

function selectedStatusReportAllocated() {
  const allocatedId = $('#statusReportAllocatedSelect')?.value || '';
  return state.allocateds.find((allocated) => allocated.id === allocatedId) || null;
}

function fillStatusReportLockedDefaults() {
  const form = $('#statusReportForm');
  if (!form) return;
  const period = form.elements.period;
  if (period && !String(period.value || '').trim()) period.value = formatMonthLabel(currentStatusReportMonthKey());
  const reportDate = form.elements.reportDate;
  if (reportDate && !String(reportDate.value || '').trim()) reportDate.value = new Date().toISOString().slice(0, 10);
  const owner = form.elements.alcateiaOwner;
  if (owner && !String(owner.value || '').trim()) owner.value = 'Gerson';
}

function syncStatusReportClientName() {
  const allocated = selectedStatusReportAllocated();
  const client = state.clients.find((item) => item.id === allocated?.clientId);
  const input = $('#statusReportClientName');
  if (input && (allocated || !input.value)) input.value = client?.customerName || input.value || '';
  if (isCurrentUserConsultant()) fillStatusReportLockedDefaults();
}

function statusReportFormDraft() {
  const form = $('#statusReportForm');
  if (!form) return {};
  const allocated = selectedStatusReportAllocated();
  const client = state.clients.find((item) => item.id === allocated?.clientId);
  return {
    ...formPayload(form),
    clientId: client?.id || '',
    clientName: client?.customerName || '',
    consultantName: allocated?.consultant || '',
    consultantEmail: allocated?.consultantEmail || '',
    managerName: allocated?.manager || '',
    managerEmail: allocated?.managerEmail || ''
  };
}

function statusReportAllocatedForReport(report = {}) {
  if (report.allocatedId) {
    const allocated = state.allocateds.find((item) => item.id === report.allocatedId);
    if (allocated) return allocated;
  }
  const consultantKey = normalizeSearchValue(report.consultantName || '');
  if (!consultantKey) return null;
  return state.allocateds.find((allocated) => normalizeSearchValue(allocated.consultant || '') === consultantKey) || null;
}

function statusReportManagerForReport(report = {}) {
  const allocated = statusReportAllocatedForReport(report);
  return {
    name: String(allocated?.manager || report.managerName || report.clientManagerName || '').trim(),
    email: String(allocated?.managerEmail || report.managerEmail || '').trim().toLowerCase()
  };
}

function buildStatusReportOnePageHtml(report = statusReportFormDraft(), standalone = false) {
  const light = statusReportLightClass(report.statusLight);
  const activityRows = reportTextLines(report.tasks);
  const rows = activityRows.length ? activityRows : ['Informe as principais atividades, entregas ou movimentos acompanhados no período.'];
  const content = `
    <article class="status-report-page status-report-light-${light}">
      <header class="status-report-hero">
        <div class="status-report-title-block">
          <img src="/brand/logo-alcateia-oficial.png" alt="" />
          <div>
            <span>Acompanhamento Alcateia</span>
            <h1>Status de Atuação<br />do Consultor</h1>
            <p>${escapeHtml(report.clientName || 'Cliente')} | ${escapeHtml(report.period || 'Período')}</p>
          </div>
        </div>
        <div class="status-report-hero-grid">
          <div><strong>Cliente</strong><span>${escapeHtml(report.clientName || '-')}</span></div>
          <div><strong>Consultor alocado</strong><span>${escapeHtml(report.consultantName || '-')}</span></div>
          <div><strong>Preparado por</strong><span>${escapeHtml(report.alcateiaOwner || '-')}</span></div>
          <div><strong>Período reportado</strong><span>${escapeHtml(report.period || '-')}</span></div>
        </div>
      </header>
      <section class="status-report-band">
        <div class="status-report-signal">
          <strong>${escapeHtml(statusReportLightLabel(light))}</strong>
          <small>Farol da atuação</small>
        </div>
        <div>
          <strong>Data do report</strong>
          <span>${escapeHtml(formatDateOnlyBR(report.reportDate) || '-')}</span>
        </div>
        <div>
          <strong>E-mail consultor</strong>
          <span>${escapeHtml(report.consultantEmail || '-')}</span>
        </div>
      </section>
      <section class="status-report-two-columns">
        <div>
          <h2>Destaques da atuação</h2>
          <p>${escapeHtml(report.executiveSummary || 'Sintetize a atuação do consultor, principais avanços percebidos e contexto do período.')}</p>
          ${renderReportLineList(report.tasks, 'Sem tarefas ou entregas informadas.')}
        </div>
        <div>
          <h2>Pontos de atenção</h2>
          ${renderReportLineList([report.attentionPoints, report.risks].filter(Boolean).join('\n'), 'Sem pontos de atenção ou riscos informados.')}
        </div>
      </section>
      <section class="status-report-update-section">
        <h2>Status da atuação</h2>
        <table>
          <thead>
            <tr>
              <th>Atividade ou entrega acompanhada</th>
              <th>Responsável direto</th>
              <th>Farol</th>
              <th>Anotações Alcateia</th>
            </tr>
          </thead>
          <tbody>
            ${rows.slice(0, 5).map((row, index) => `
              <tr>
                <td>${escapeHtml(row)}</td>
                <td>${escapeHtml(report.consultantName || 'Consultor')}</td>
                <td><span class="status-report-pill status-report-pill-${light}">${escapeHtml(statusReportLightLabel(light))}</span></td>
                <td>${escapeHtml(index === 0 ? (report.recommendedActions || report.nextSteps || report.attentionPoints || '-') : (report.nextSteps || report.recommendedActions || '-'))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </section>
      <section class="status-report-next-actions">
        <div>
          <h2>Próximas atividades</h2>
          ${renderReportLineList(report.nextSteps, 'Sem próximas atividades informadas.')}
        </div>
        <div>
          <h2>Ações recomendadas</h2>
          ${renderReportLineList(report.recommendedActions, 'Sem ações recomendadas.')}
        </div>
      </section>
      <footer>
        <strong>Governança</strong>
        <span>${escapeHtml(report.governanceNote || 'Gestão diária sob responsabilidade do cliente; acompanhamento Alcateia para mitigação de riscos.')}</span>
      </footer>
    </article>
  `;
  if (!standalone) return content;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" /><title>Status de Atuação - ${escapeHtml(report.clientName || 'Alcateia')}</title><link rel="stylesheet" href="/styles.css" /></head><body class="status-report-export-body">${content}</body></html>`;
}

function statusReportCurrentExportData() {
  return state.editing.statusReportId
    ? state.statusReports.find((item) => item.id === state.editing.statusReportId) || statusReportFormDraft()
    : statusReportFormDraft();
}

function loadStatusReportLogo() {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = '/brand/logo-alcateia-oficial.png';
  });
}

function drawCanvasImageContain(ctx, image, x, y, width, height) {
  if (!image) return;
  const ratio = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const drawWidth = image.naturalWidth * ratio;
  const drawHeight = image.naturalHeight * ratio;
  const offsetX = x + ((width - drawWidth) / 2);
  const offsetY = y + ((height - drawHeight) / 2);
  ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = testLine;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  lines.forEach((item, index) => ctx.fillText(item, x, y + (index * lineHeight)));
  return y + (lines.length * lineHeight);
}

function drawStatusReportBox(ctx, x, y, width, height, title, body, options = {}) {
  ctx.fillStyle = options.fill || '#ffffff';
  ctx.strokeStyle = options.stroke || '#d9e4e5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = options.titleColor || '#0f766e';
  ctx.font = '700 22px Arial';
  ctx.fillText(String(title || '').toUpperCase(), x + 24, y + 38);
  ctx.fillStyle = '#152022';
  ctx.font = '24px Arial';
  wrapCanvasText(ctx, body || '-', x + 24, y + (options.bodyOffset || 78), width - 48, options.lineHeight || 32, options.maxLines || 4);
}

function drawStatusReportList(ctx, value, x, y, maxWidth, maxItems = 4) {
  const lines = reportTextLines(value).slice(0, maxItems);
  if (!lines.length) {
    ctx.fillStyle = '#647475';
    ctx.font = '22px Arial';
    ctx.fillText('-', x, y);
    return;
  }
  ctx.fillStyle = '#152022';
  ctx.font = '22px Arial';
  let cursorY = y;
  for (const line of lines) {
    ctx.fillText('•', x, cursorY);
    cursorY = wrapCanvasText(ctx, line, x + 28, cursorY, maxWidth - 28, 28, 2) + 10;
  }
}

async function createStatusReportCanvas(report = statusReportCurrentExportData()) {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 980;
  const ctx = canvas.getContext('2d');
  const green = '#00b894';
  const dark = '#071111';
  const muted = '#647475';
  const line = '#d9e4e5';
  const light = statusReportLightClass(report.statusLight);
  const lightColor = !light ? muted : light === 'vermelho' ? '#c92a2a' : light === 'amarelo' ? '#f4a51c' : green;

  ctx.fillStyle = '#f4f8f8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(28, 28, 1544, 924);

  ctx.fillStyle = dark;
  ctx.fillRect(28, 28, 1544, 160);
  ctx.fillStyle = green;
  ctx.fillRect(28, 188, 1544, 8);

  const logo = await loadStatusReportLogo();
  if (logo) drawCanvasImageContain(ctx, logo, 52, 44, 112, 132);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 28px Arial';
  ctx.fillText('ACOMPANHAMENTO ALCATEIA', 188, 72);
  ctx.font = '700 48px Arial';
  ctx.fillText('Status de Atuação', 188, 126);
  ctx.fillText('do Consultor', 188, 174);

  const meta = [
    ['Cliente', report.clientName || '-'],
    ['Consultor alocado', report.consultantName || '-'],
    ['Preparado por', report.alcateiaOwner || '-'],
    ['Período reportado', report.period || '-']
  ];
  meta.forEach(([label, value], index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 1040 + (col * 250);
    const y = 64 + (row * 64);
    ctx.fillStyle = '#0b1717';
    ctx.fillRect(x, y, 230, 44);
    ctx.fillStyle = '#9ee8da';
    ctx.font = '700 15px Arial';
    ctx.fillText(label, x, y - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '18px Arial';
    wrapCanvasText(ctx, value, x + 10, y + 27, 210, 21, 1);
  });

  drawStatusReportBox(ctx, 60, 230, 700, 160, 'Destaques da atuação', report.executiveSummary || 'Sintetize a atuação do consultor no período.', { titleColor: green, maxLines: 3 });
  drawStatusReportBox(ctx, 840, 230, 700, 160, 'Pontos de atenção', [report.attentionPoints, report.risks].filter(Boolean).join(' | ') || 'Sem pontos de atenção informados.', { titleColor: lightColor, maxLines: 3 });

  ctx.fillStyle = green;
  ctx.fillRect(60, 430, 1480, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px Arial';
  ctx.fillText('Status da atuação', 690, 456);

  const tableX = 86;
  const tableY = 496;
  const columns = [360, 260, 190, 590];
  const headers = ['Atividade ou entrega', 'Responsável direto', 'Farol', 'Anotações Alcateia'];
  ctx.fillStyle = '#eef4f4';
  ctx.fillRect(tableX, tableY, columns.reduce((sum, item) => sum + item, 0), 56);
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.strokeRect(tableX, tableY, columns.reduce((sum, item) => sum + item, 0), 272);
  let x = tableX;
  headers.forEach((header, index) => {
    ctx.fillStyle = '#334142';
    ctx.font = '700 20px Arial';
    ctx.fillText(header, x + 18, tableY + 35);
    if (index > 0) {
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.moveTo(x, tableY);
      ctx.lineTo(x, tableY + 272);
      ctx.stroke();
    }
    x += columns[index];
  });

  const activityRows = reportTextLines(report.tasks);
  const rows = (activityRows.length ? activityRows : ['Atuação em acompanhamento']).slice(0, 3);
  rows.forEach((row, index) => {
    const rowY = tableY + 56 + (index * 72);
    ctx.strokeStyle = line;
    ctx.beginPath();
    ctx.moveTo(tableX, rowY);
    ctx.lineTo(tableX + 1400, rowY);
    ctx.stroke();
    ctx.fillStyle = '#152022';
    ctx.font = '20px Arial';
    wrapCanvasText(ctx, row, tableX + 18, rowY + 28, columns[0] - 36, 24, 2);
    wrapCanvasText(ctx, report.consultantName || 'Consultor', tableX + columns[0] + 18, rowY + 28, columns[1] - 36, 24, 2);
    ctx.fillStyle = lightColor;
    ctx.beginPath();
    ctx.roundRect(tableX + columns[0] + columns[1] + 18, rowY + 18, 120, 34, 17);
    ctx.fill();
    ctx.fillStyle = light === 'amarelo' ? '#111827' : '#ffffff';
    ctx.font = '700 18px Arial';
    ctx.fillText(statusReportLightLabel(light), tableX + columns[0] + columns[1] + 43, rowY + 41);
    ctx.fillStyle = '#152022';
    ctx.font = '19px Arial';
    const note = index === 0 ? (report.recommendedActions || report.nextSteps || report.attentionPoints || '-') : (report.nextSteps || report.recommendedActions || '-');
    wrapCanvasText(ctx, note, tableX + columns[0] + columns[1] + columns[2] + 18, rowY + 28, columns[3] - 36, 24, 2);
  });

  drawStatusReportBox(ctx, 60, 798, 700, 142, 'Próximas atividades', report.nextSteps || '-', { maxLines: 3, bodyOffset: 64, lineHeight: 26 });
  drawStatusReportBox(ctx, 840, 798, 700, 142, 'Governança', report.governanceNote || 'Gestão diária sob responsabilidade do cliente; acompanhamento Alcateia.', { maxLines: 3, bodyOffset: 64, lineHeight: 26, fill: '#f7fbfb' });
  ctx.fillStyle = muted;
  ctx.font = '18px Arial';
  ctx.fillText(`Data do report: ${formatDateOnlyBR(report.reportDate) || '-'}`, 60, 214);
  return canvas;
}

function downloadDataUrl(dataUrl, filename) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function asciiBytes(value) {
  return new TextEncoder().encode(value);
}

function dataUrlToBytes(dataUrl) {
  const binary = atob(String(dataUrl).split(',')[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function pdfBlobFromJpegDataUrl(dataUrl, imageWidth, imageHeight) {
  const imageBytes = dataUrlToBytes(dataUrl);
  const pageWidth = 842;
  const pageHeight = 595;
  const scale = Math.min(pageWidth / imageWidth, pageHeight / imageHeight);
  const drawWidth = imageWidth * scale;
  const drawHeight = imageHeight * scale;
  const offsetX = (pageWidth - drawWidth) / 2;
  const offsetY = (pageHeight - drawHeight) / 2;
  const content = `q\n${drawWidth.toFixed(2)} 0 0 ${drawHeight.toFixed(2)} ${offsetX.toFixed(2)} ${offsetY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
  const objects = [
    asciiBytes('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'),
    asciiBytes('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'),
    asciiBytes(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`),
    [asciiBytes(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imageBytes.length} >>\nstream\n`), imageBytes, asciiBytes('\nendstream\nendobj\n')],
    asciiBytes(`5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`)
  ];
  const chunks = [asciiBytes('%PDF-1.4\n')];
  const offsets = [0];
  let length = chunks[0].length;
  for (const object of objects) {
    offsets.push(length);
    const objectChunks = Array.isArray(object) ? object : [object];
    for (const chunk of objectChunks) {
      chunks.push(chunk);
      length += chunk.length;
    }
  }
  const xrefOffset = length;
  const xref = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  ].join('');
  chunks.push(asciiBytes(xref));
  return new Blob(chunks, { type: 'application/pdf' });
}

async function exportStatusReportImage() {
  const report = statusReportCurrentExportData();
  const canvas = await createStatusReportCanvas(report);
  const filename = `Status_${statusReportFilenamePart(report.consultantName || 'Consultor', 'Consultor')}_${String(report.reportDate || new Date().toISOString().slice(0, 10)).replace(/[^0-9]/g, '')}.png`;
  downloadDataUrl(canvas.toDataURL('image/png'), filename);
  toast(`Imagem ${filename} baixada.`);
  return filename;
}

function statusReportFilenamePart(value, fallback = 'relatorio') {
  const cleaned = String(value || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function statusReportPdfFilename(report = {}) {
  const date = String(report.reportDate || new Date().toISOString().slice(0, 10)).replace(/[^0-9]/g, '') || new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `Status_${statusReportFilenamePart(report.consultantName || 'Consultor', 'Consultor')}_${date}.pdf`;
}

function openStatusReportEvaluationEmail(report = {}) {
  const manager = statusReportManagerForReport(report);
  if (!manager.email) {
    toast('Gestor direto sem e-mail cadastrado para este consultor.');
    return false;
  }
  const consultantName = report.consultantName || 'consultor';
  const managerName = manager.name || 'gestor';
  const subject = `ALCATEIA - Relatório Acompanhamento Consultor ${consultantName}`;
  const body = [
    `Bom dia! Prezado ${managerName},`,
    '',
    'visando um melhor alinhamento entre o feedback do consultor e a visão de seu gestor direto, segue anexo os detalhes de nossa última conversa.',
    '',
    'Qualquer dúvida e/ou necessidade de uma conversa específica sobre, estamos à disposição.'
  ].join('\n');
  const link = document.createElement('a');
  link.href = `mailto:${encodeURIComponent(manager.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

async function sendStatusReportEvaluation() {
  const report = statusReportCurrentExportData();
  const filename = await downloadStatusReportPdf(report);
  const opened = openStatusReportEvaluationEmail(report);
  toast(opened ? `PDF ${filename} gerado. Outlook aberto para envio da avaliação.` : `PDF ${filename} gerado.`);
}

async function downloadStatusReportPdf(report = statusReportCurrentExportData()) {
  const canvas = await createStatusReportCanvas(report);
  const pdfBlob = pdfBlobFromJpegDataUrl(canvas.toDataURL('image/jpeg', 0.95), canvas.width, canvas.height);
  const filename = statusReportPdfFilename(report);
  downloadBlob(pdfBlob, filename);
  return filename;
}

function clearStatusReportBatchLinks() {
  $('#statusReportBatchLinks')?.replaceChildren();
}

async function statusReportDraftPdf(report) {
  const canvas = await createStatusReportCanvas(report);
  for (const quality of [0.95, 0.78, 0.60]) {
    const pdf = pdfBlobFromJpegDataUrl(canvas.toDataURL('image/jpeg', quality), canvas.width, canvas.height);
    if (pdf.size >= 3 * 1024 * 1024) continue;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error('Não foi possível preparar o PDF do status report.'));
      reader.readAsDataURL(pdf);
    });
  }
  throw new Error('O PDF do status report ultrapassa 3 MB.');
}

async function prepareStatusReportDraftBatch() {
  const month = $('#statusReportSavedMonth')?.value;
  if (!month) return toast('Selecione o mês/ano para preparar os rascunhos.');
  const button = $('#statusReportBatchDraft');
  const original = setSubmitButtonBusy(button, 'Preparando rascunhos...');
  const monthField = $('#statusReportSavedMonth');
  monthField.disabled = true;
  clearStatusReportBatchLinks();
  const links = $('#statusReportBatchLinks');
  const route = '/api/status-reports/outlook-drafts';
  const token = session.token;
  try {
    const { groups, missing } = await api(`${route}?month=${encodeURIComponent(month)}`);
    if (!groups.length && !missing.length) return toast('Nenhum relatório salvo no mês selecionado.');
    const getReport = (item) => state.statusReports.find((report) => report.id === item.id
      && (report.updatedAt || report.consultantSubmittedAt || report.reportDate) === item.revision);
    if (groups.some((group) => group.reports.some((item) => !getReport(item)))) await refresh();
    if (missing.length) {
      const line = document.createElement('p');
      line.textContent = 'Sem e-mail de gestor no cadastro: ' + missing.join(', ');
      links.append(line);
    }
    let created = 0;
    for (const group of groups) {
      if (session.token !== token) return;
      const line = document.createElement('p');
      try {
        const files = [];
        for (const item of group.reports) {
          const report = getReport(item);
          if (!report) throw new Error('Um dos relatórios mudou durante a preparação. Reabra o mês para atualizar o lote.');
          files.push({ reportId: item.id, contentBytes: await statusReportDraftPdf(report) });
        }
        const draft = await api(route, { method: 'POST', body: JSON.stringify({ month, groupId: group.id, files }) });
        const link = document.createElement('a');
        link.href = /^https:\/\/outlook\.office(?:365)?\.com\//i.test(draft.webLink)
          ? draft.webLink : 'https://outlook.office.com/mail/drafts/';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = `Abrir rascunho de ${group.managerName} · ${group.clientName} · ${draft.attachmentCount} PDF(s)`;
        line.append(link);
        created += 1;
      } catch (error) {
        line.textContent = `${group.managerName} · ${group.clientName}: ${error.message}`;
      }
      links.append(line);
    }
    toast(`${created} rascunho(s) pronto(s) no Outlook. ${groups.length - created + missing.length} pendência(s).`);
  } catch (error) {
    toast(error.message || 'Não foi possível preparar os rascunhos.');
  } finally {
    restoreSubmitButton(button, original);
    monthField.disabled = false;
  }
}

function currentStatusReportMonthKey() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).slice(0, 7);
}

function statusReportDeliveryStatus(report = {}) {
  return report.consultantSubmittedAt || String(report.deliveryStatus || '').toLowerCase() === 'salvo'
    ? 'Salvo'
    : /^\d{4}-\d{2}$/.test(report.referenceMonth || '') && report.referenceMonth < currentStatusReportMonthKey() ? 'Sem Entrega' : 'Pendente';
}

function statusReportPanelMode() {
  if (isCurrentUserConsultant()) return 'consultant';
  if (isCurrentUserAdmin()) return 'editor';
  return ['editor', 'consultant'].includes(state.activeStatusReportPanel)
    ? state.activeStatusReportPanel
    : 'editor';
}

function setStatusReportFormReadOnlyForConsultant() {
  const form = $('#statusReportForm');
  if (!form) return;
  const consultantMode = statusReportPanelMode() === 'consultant';
  if (consultantMode) fillStatusReportLockedDefaults();
  ['allocatedId', 'clientName', 'period', 'reportDate', 'alcateiaOwner'].forEach((fieldName) => {
    const field = form.elements[fieldName];
    if (!field) return;
    if (field.tagName === 'SELECT') {
      field.disabled = consultantMode;
    } else {
      field.readOnly = consultantMode;
    }
  });
  const submitButton = $('button[type="submit"]', form);
  if (submitButton && consultantMode) submitButton.textContent = 'Salvar atualização do mês';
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

function missingConsultantStatusReportFields(payload = {}) {
  return CONSULTANT_STATUS_REPORT_REQUIRED_FIELDS
    .filter(([fieldName]) => !String(payload[fieldName] || '').trim())
    .map(([, label]) => label);
}

function statusReportPayloadFromForm(form) {
  const payload = formPayload(form);
  const allocatedSelect = $('#statusReportAllocatedSelect');
  if (!payload.allocatedId && allocatedSelect?.value) payload.allocatedId = allocatedSelect.value;
  const current = state.editing.statusReportId
    ? state.statusReports.find((report) => report.id === state.editing.statusReportId)
    : null;
  const consultantDraft = statusReportPanelMode() === 'consultant'
    ? (current || state.statusReportDraft || currentConsultantDraftReport())
    : null;
  if (consultantDraft) {
    payload.allocatedId = payload.allocatedId || consultantDraft.allocatedId || '';
    payload.clientId = consultantDraft.clientId || payload.clientId || '';
    payload.clientName = payload.clientName || consultantDraft.clientName || '';
    payload.consultantName = consultantDraft.consultantName || payload.consultantName || '';
    payload.consultantEmail = consultantDraft.consultantEmail || payload.consultantEmail || currentUserEmail();
    payload.referenceMonth = consultantDraft.referenceMonth || payload.referenceMonth || currentStatusReportMonthKey();
  }
  if (current) {
    payload.referenceMonth = current.referenceMonth || payload.referenceMonth || '';
    if (statusReportPanelMode() === 'consultant') payload.consultantSubmission = true;
  }
  if (statusReportPanelMode() === 'consultant') payload.consultantSubmission = true;
  return payload;
}

function getFilteredStatusReports() {
  return statusReportsWithMissingDeliveries()
    .filter((report) => !state.statusReportFilter.clientId || report.clientId === state.statusReportFilter.clientId)
    .filter((report) => !state.statusReportFilter.allocatedId || report.allocatedId === state.statusReportFilter.allocatedId)
    .filter((report) => !state.statusReportFilter.statusLight || report.statusLight === state.statusReportFilter.statusLight)
    .filter((report) => !state.statusReportFilter.month || statusReportMatchesDeliveryMonth(report, state.statusReportFilter.month))
    .filter((report) => !state.statusReportFilter.deliveryStatus || statusReportDeliveryStatus(report) === state.statusReportFilter.deliveryStatus)
    .slice()
    .sort((first, second) => String(statusReportSortDate(second)).localeCompare(String(statusReportSortDate(first))));
}

function statusReportsWithMissingDeliveries() {
  const rows = [...state.statusReports];
  const now = currentStatusReportMonthKey();
  const previous = new Date(`${now}-15T12:00:00`);
  previous.setMonth(previous.getMonth() - 1);
  const month = state.statusReportFilter.month || `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
  if (!/^\d{4}-\d{2}$/.test(month) || month >= now) return rows;
  for (const allocated of state.allocateds) {
    const start = String(allocated.startDate || '').slice(0, 7);
    const end = String(allocated.endDate || '').slice(0, 7);
    // Historical obligation requires an explicit allocation start, not today's active flag alone.
    if (!/^\d{4}-\d{2}$/.test(start) || start > month || (end && end < month) || (!allocated.active && !end)) continue;
    if (rows.some(report => report.allocatedId === allocated.id && report.referenceMonth === month)) continue;
    rows.push({ id: `missing:${month}:${allocated.id}`, virtualMissing: true, allocatedId: allocated.id,
      referenceMonth: month, period: formatMonthLabel(month), clientId: allocated.clientId,
      clientName: state.clients.find(client => client.id === allocated.clientId)?.customerName || '',
      consultantName: allocated.consultant, managerName: allocated.manager, deliveryStatus: 'Sem Entrega' });
  }
  return rows;
}

function statusReportIsFinalized(report = {}) {
  return statusReportDeliveryStatus(report) === 'Salvo';
}

function statusReportGenerationDateLabel(report = {}) {
  return formatDateOnlyBR(report.reportDate || report.consultantSubmittedAt || report.createdAt || report.referenceMonth) || '-';
}

function getSavedStatusReports() {
  return state.statusReports
    .filter(statusReportBelongsToCurrentConsultant)
    .filter(statusReportIsFinalized)
    .filter(report => !$('#statusReportSavedMonth')?.value || report.referenceMonth === $('#statusReportSavedMonth').value)
    .slice()
    .sort((first, second) => String(statusReportSortDate(second)).localeCompare(String(statusReportSortDate(first))));
}

function statusReportMatchesDeliveryMonth(report = {}, month = '') {
  if (!month) return true;
  return (report.referenceMonth || monthKeyFromValue(report.reportDate)) === month;
}

function statusReportSortDate(report = {}) {
  return report.monthlyEmailSentAt || report.consultantSubmittedAt || report.reportDate || report.referenceMonth || '';
}

function statusReportSentDateLabel(report = {}) {
  return report.monthlyEmailSentAt ? formatDateOnlyBR(report.monthlyEmailSentAt) : 'Não';
}

function statusReportDateTimeLabel(value) {
  return value ? new Date(value).toLocaleString('pt-BR') : '-';
}

function renderStatusReportMessageOptions() {
  const select = $('#statusReportMessageClientSelect');
  if (!select) return;
  const current = select.value;
  const options = '<option value="">Todos</option>' + state.clients
    .slice()
    .sort((first, second) => String(first.customerName || '').localeCompare(String(second.customerName || ''), 'pt-BR', { sensitivity: 'base' }))
    .map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName || '-')}</option>`)
    .join('');
  select.innerHTML = options;
  select.value = state.clients.some((client) => client.id === current) ? current : '';
  ['#statusReportMessageFilterClient', '#statusReportDispatchClient'].forEach((selector) => {
    const filter = $(selector);
    if (!filter) return;
    const filterCurrent = filter.value;
    filter.innerHTML = options;
    filter.value = state.clients.some((client) => client.id === filterCurrent) ? filterCurrent : '';
  });
}

function filteredStatusReportMessages() {
  const clientId = $('#statusReportMessageFilterClient')?.value || '';
  return (state.statusReportMessages || [])
    .filter((message) => !clientId || !message.clientId || message.clientId === clientId)
    .slice()
    .sort((first, second) => String(first.clientName || '').localeCompare(String(second.clientName || ''), 'pt-BR', { sensitivity: 'base' }));
}

function syncDefaultStatusReportMessageForm(messages = filteredStatusReportMessages()) {
  if (state.editing.statusReportMessageId) return;
  const form = $('#statusReportMessageForm');
  if (!form) return;
  const hasUserInput = ['subject', 'body'].some((fieldName) => String(form.elements[fieldName]?.value || '').trim());
  if (hasUserInput) return;
  const message = messages.find((item) => item.active !== false) || messages[0];
  if (message) loadStatusReportMessageForEdit(message, { silent: true });
}

function statusReportDispatchRecipients() {
  const clientId = $('#statusReportDispatchClient')?.value || '';
  return activeStatusReportAllocatedOptions().filter((allocated) => !clientId || allocated.clientId === clientId);
}

function renderStatusReportDispatchRecipients() {
  const list = $('#statusReportDispatchRecipients');
  if (!list) return;
  const selectAll = $('#statusReportDispatchSelectAll');
  const recipients = statusReportDispatchRecipients();
  if (selectAll) selectAll.checked = false;
  list.innerHTML = recipients.length ? recipients.map((allocated) => {
    const client = state.clients.find((item) => item.id === allocated.clientId);
    const email = String(allocated.consultantEmail || '').trim();
    return `
      <label class="checkbox-field status-report-recipient-option">
        <input type="checkbox" value="${escapeHtml(allocated.id)}" ${email ? '' : 'disabled'} />
        <span><strong>${escapeHtml(allocated.consultant || '-')}</strong> - ${escapeHtml(client?.customerName || allocated.clientName || '-')}<br><small>${escapeHtml(email || 'Sem e-mail cadastrado')}</small></span>
      </label>
    `;
  }).join('') : '<p class="empty-state">Nenhum consultor ativo encontrado para o filtro.</p>';
}

async function refreshStatusReportMessagesFromApi() {
  if (state.statusReportMessagesFetched || isCurrentUserConsultant()) return;
  state.statusReportMessagesFetched = true;
  try {
    const messages = await api('/api/status-report-messages');
    if (Array.isArray(messages)) {
      state.statusReportMessages = messages;
      renderStatusReportMessages();
    }
  } catch (error) {
    state.statusReportMessagesFetched = false;
    toast(error.message || 'Não foi possível carregar as mensagens cadastradas.');
  }
}

function renderStatusReportMessages() {
  renderStatusReportMessageOptions();
  renderStatusReportDispatchRecipients();
  refreshStatusReportMessagesFromApi();
  const rows = filteredStatusReportMessages();
  const count = $('#statusReportMessageCount');
  if (count) count.textContent = rows.length;
  const table = $('#statusReportMessageTable');
  if (!table) return;
  table.innerHTML = rows.length ? rows.map((message) => `
    <tr class="clickable-row" data-edit-status-report-message="${escapeHtml(message.id)}">
      <td><strong>${escapeHtml(message.clientName || 'Todos')}</strong></td>
      <td>${escapeHtml(message.subject || '-')}</td>
      <td>${escapeHtml(message.body || '-')}</td>
      <td>${message.active === false ? 'Não' : 'Sim'}</td>
      <td>${message.updatedAt ? new Date(message.updatedAt).toLocaleString('pt-BR') : '-'}</td>
    </tr>
  `).join('') : '<tr><td colspan="5">Nenhuma mensagem cadastrada.</td></tr>';
  syncDefaultStatusReportMessageForm(rows);
}

function loadStatusReportMessageForEdit(message, options = {}) {
  if (!message) return;
  state.editing.statusReportMessageId = message.id;
  fillForm('#statusReportMessageForm', {
    clientId: message.clientId || '',
    active: message.active === false ? 'false' : 'true',
    subject: message.subject || '',
    body: message.body || ''
  }, 'Atualizar mensagem');
  if (!options.silent) toast('Mensagem carregada para manutenção.');
}

function renderStatusReportOptions() {
  const allocateds = activeStatusReportAllocatedOptions();
  const consultantReport = isCurrentUserConsultant()
    ? (currentConsultantStatusReports()[0] || currentConsultantDraftReport())
    : null;
  const options = allocateds.map((allocated) => {
    const client = state.clients.find((item) => item.id === allocated.clientId);
    const label = [allocated.consultant, client?.customerName].filter(Boolean).join(' - ');
    return `<option value="${escapeHtml(allocated.id)}">${escapeHtml(label || allocated.id)}</option>`;
  }).join('');
  const select = $('#statusReportAllocatedSelect');
  if (select) {
    const current = select.value || consultantReport?.allocatedId || '';
    const syntheticOption = consultantReport && !allocateds.some((allocated) => allocated.id === consultantReport.allocatedId)
      ? `<option value="${escapeHtml(consultantReport.allocatedId || '')}">${escapeHtml([consultantReport.consultantName, consultantReport.clientName].filter(Boolean).join(' - '))}</option>`
      : '';
    select.innerHTML = options || syntheticOption
      ? '<option value="">Selecione</option>' + options + syntheticOption
      : '<option value="">Nenhum alocado ativo</option>';
    select.value = allocateds.some((allocated) => allocated.id === current)
      ? current
      : consultantReport?.allocatedId || '';
  }
  const filterAllocated = $('#statusReportFilterAllocated');
  if (filterAllocated) {
    const current = filterAllocated.value;
    filterAllocated.innerHTML = '<option value="">Todos</option>' + options;
    filterAllocated.value = allocateds.some((allocated) => allocated.id === current) ? current : '';
  }
  const filterClient = $('#statusReportFilterClient');
  if (filterClient) {
    const current = filterClient.value;
    filterClient.innerHTML = '<option value="">Todos</option>' + state.clients
      .slice()
      .sort((first, second) => String(first.customerName || '').localeCompare(String(second.customerName || ''), 'pt-BR', { sensitivity: 'base' }))
      .map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName)}</option>`)
      .join('');
    filterClient.value = state.clients.some((client) => client.id === current) ? current : '';
  }
  syncStatusReportClientName();
}

function renderStatusReports() {
  const panelMode = statusReportPanelMode();
  state.activeStatusReportPanel = panelMode;
  updateStatusReportPanelVisibility();
  const billingButton = $('#statusReportBillingButton');
  if (billingButton) billingButton.hidden = !isCurrentUserConsultant() || !canAccessView('billingReport');
  renderStatusReportOptions();
  renderSavedStatusReports();
  if (state.activeView === 'statusReports' && panelMode === 'consultant' && loadedWorkspaceViews.has('statusReports')
    && !state.editing.statusReportId && !state.statusReportDraft) {
    const reports = currentConsultantStatusReports();
    const target = state.statusReportDeepLink;
    state.statusReportDeepLink = null;
    const month = currentStatusReportMonthKey();
    let report;
    if (target?.id) {
      report = reports.find((item) => item.id === target.id);
    } else if (target?.allocatedId) {
      const allocated = activeAllocatedsForCurrentUser().find((item) => item.id === target.allocatedId);
      if (allocated && /^\d{4}-(0[1-9]|1[0-2])$/.test(target.month) && target.month <= month) {
        report = reports.find((item) => item.allocatedId === allocated.id && item.referenceMonth === target.month)
          || currentConsultantDraftReport(allocated, target.month);
      }
    } else {
      report = reports.find((item) => item.referenceMonth === month) || currentConsultantDraftReport();
    }
    if (report) loadStatusReportForEdit(report);
    else toast('O relatório solicitado não está disponível para este acesso.');
  }
  setStatusReportFormReadOnlyForConsultant();
}

function updateStatusReportPanelVisibility() {
  const pending = $('#statusReportPendingPanel');
  const editor = $('#statusReportEditorPanel');
  const showPending = isCurrentUserAdmin() && !state.editing.statusReportId;
  if (pending) pending.hidden = !showPending;
  if (editor) editor.hidden = showPending;
  if (pending && showPending && state.activeView === 'statusReports' && !state.statusReportPending) {
    void loadPendingStatusReports(currentStatusReportMonthKey());
  }
}

function updatePendingStatusReportSelection() {
  const pending = state.statusReportPending;
  if (!pending) return;
  const { rows, selected, busy } = pending;
  const selectAll = $('#statusReportPendingAll');
  selectAll.checked = rows.length > 0 && rows.every((row) => selected.has(row.allocatedId));
  selectAll.indeterminate = selected.size > 0 && !selectAll.checked;
  selectAll.disabled = busy || !rows.length;
  $('#statusReportPendingSelected').textContent = `${selected.size} selecionado(s)`;
  $('#statusReportPendingEmail').disabled = busy || !rows.some((row) => selected.has(row.allocatedId) && row.canEmail);
  $('#statusReportPendingWhatsapp').disabled = busy || !rows.some((row) => selected.has(row.allocatedId) && row.canWhatsapp);
  $('#statusReportPendingMonth').disabled = busy;
}

function renderPendingStatusReports() {
  const pending = state.statusReportPending;
  const table = $('#statusReportPendingTable');
  if (!pending || !table) return;
  const { rows, selected, busy, loading, error } = pending;
  const count = $('#statusReportPendingCount');
  count.textContent = loading ? 'Consultando pendências…' : `${rows.length} pendência(s)`;
  table.innerHTML = rows.length ? rows.map((row) => `
    <tr>
      <td><input type="checkbox" value="${escapeHtml(row.allocatedId)}" data-pending-status-report
        aria-label="Selecionar ${escapeHtml([row.consultantName, row.clientName].filter(Boolean).join(' — '))}"
        ${selected.has(row.allocatedId) ? 'checked' : ''} ${busy ? 'disabled' : ''} /></td>
      <td><strong>${escapeHtml(row.consultantName || 'Consultor')}</strong></td>
      <td>${escapeHtml(row.clientName || '—')}</td>
      <td>${[row.canEmail && 'E-mail', row.canWhatsapp && 'WhatsApp'].filter(Boolean).join(' e ') || 'Sem contato válido'}</td>
    </tr>
  `).join('') : `<tr><td colspan="4">${escapeHtml(error || (loading ? 'Carregando…' : 'Nenhuma pendência na competência selecionada.'))}</td></tr>`;
  updatePendingStatusReportSelection();
}

async function loadPendingStatusReports(month) {
  const monthField = $('#statusReportPendingMonth');
  monthField.max = currentStatusReportMonthKey();
  monthField.value = month;
  $('#statusReportPendingFeedback').replaceChildren();
  const pending = { month, rows: [], selected: new Set(), loading: Boolean(month), busy: false, error: '' };
  state.statusReportPending = pending;
  if (!month) pending.error = 'Selecione a competência.';
  renderPendingStatusReports();
  if (!month) return;
  try {
    const result = await api(`/api/status-reports/pending?month=${encodeURIComponent(month)}`);
    pending.rows = result.rows;
  } catch (error) {
    pending.error = error.message || 'Não foi possível consultar as pendências.';
  } finally {
    pending.loading = false;
    if (state.statusReportPending === pending) renderPendingStatusReports();
  }
}

async function contactPendingStatusReports(channel) {
  const pending = state.statusReportPending;
  if (!pending || pending.busy || !pending.selected.size || !isCurrentUserAdmin()) return;
  pending.busy = true;
  const feedback = $('#statusReportPendingFeedback');
  feedback.textContent = channel === 'email' ? 'Enviando e-mails…' : 'Preparando as mensagens…';
  renderPendingStatusReports();
  try {
    const response = await api('/api/status-reports/pending', {
      method: 'POST', body: JSON.stringify({ month: pending.month, channel, allocatedIds: [...pending.selected] })
    });
    if (state.statusReportPending !== pending) return;
    const results = response.results;
    const sent = results.filter((row) => row.status === 'sent').length;
    const ready = results.filter((row) => row.status === 'ready');
    const incomplete = results.filter((row) => !['sent', 'ready'].includes(row.status));
    const completed = new Set(results.filter((row) => row.status === 'no-longer-pending').map((row) => row.allocatedId));
    pending.rows = pending.rows.filter((row) => !completed.has(row.allocatedId));
    for (const row of results) {
      if (row.status !== 'failed' && row.status !== 'unavailable') pending.selected.delete(row.allocatedId);
    }
    feedback.innerHTML = `<p>${channel === 'email' ? `${sent} e-mail(s) enviado(s).` : `${ready.length} mensagem(ns) preparada(s). Abra cada conversa para enviar.`}</p>
      ${ready.length ? `<ul class="status-report-pending-links">${ready.map((row) => `<li><a class="link-action" href="${escapeHtml(row.url)}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp de ${escapeHtml(row.consultantName)}${row.clientName ? ` — ${escapeHtml(row.clientName)}` : ''}</a></li>`).join('')}</ul>` : ''}
      ${incomplete.length ? `<ul>${incomplete.map((row) => `<li>${escapeHtml(row.consultantName)} — ${escapeHtml(row.detail)}</li>`).join('')}</ul>` : ''}`;
  } catch (error) {
    if (state.statusReportPending === pending) feedback.textContent = error.message || 'Não foi possível concluir a operação.';
  } finally {
    pending.busy = false;
    if (state.statusReportPending === pending) renderPendingStatusReports();
  }
}

function renderSavedStatusReports() {
  const rows = getSavedStatusReports();
  const count = $('#statusReportSavedCount');
  if (count) count.textContent = rows.length;
  const table = $('#statusReportSavedTable');
  if (!table) return;
  table.innerHTML = rows.length ? rows.map((report) => `
    <tr data-open-saved-status-report="${escapeHtml(report.id)}">
      <td>${escapeHtml(report.clientName || '-')}</td>
      <td>${escapeHtml(report.consultantName || '-')}</td>
      <td>${escapeHtml(report.period || formatMonthLabel(report.referenceMonth) || '-')}</td>
      <td>${escapeHtml(statusReportGenerationDateLabel(report))}</td>
      <td>${renderStatusReportLightCell(report.statusLight)}</td>
      <td>${escapeHtml(statusReportOwnerLabel(report))}</td>
      <td>
        <button class="secondary-action table-action" type="button" data-download-saved-status-report="${escapeHtml(report.id)}">Baixar</button>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="7">Nenhum status report finalizado encontrado.</td></tr>';
}

function renderStatusReportManagement() {
  if (state.activeView !== 'statusReportManagement') return;
  renderStatusReportOptions();
  const rows = getFilteredStatusReports();
  const count = $('#statusReportCount');
  if (count) count.textContent = rows.length;
  const table = $('#statusReportTable');
  if (table) {
    table.innerHTML = rows.length ? rows.map((report) => `
      <tr class="clickable-row" data-edit-status-report="${escapeHtml(report.id)}">
        <td><strong>${escapeHtml(report.clientName || '-')}</strong></td>
        <td>${escapeHtml(report.consultantName || '-')}</td>
        <td>${escapeHtml(report.period || '-')}</td>
        <td>${escapeHtml(statusReportSentDateLabel(report))}</td>
        <td>${renderStatusReportLightCell(report.statusLight)}</td>
        <td>${escapeHtml(statusReportOwnerLabel(report))}</td>
        <td>${escapeHtml(statusReportDeliveryStatus(report))}</td>
        <td>${escapeHtml(statusReportDateTimeLabel(report.consultantSubmittedAt))}</td>
        <td>${escapeHtml(statusReportDateTimeLabel(report.monthlyEmailLastReminderAt))}</td>
        <td><div class="stage-actions">${report.virtualMissing ? '' : `<button class="secondary-action compact-action" type="button" data-preview-status-report="${escapeHtml(report.id)}">Abrir</button>`}<button class="secondary-action compact-action" type="button" data-wapp-status-report="${escapeHtml(report.id)}">Wapp</button>${report.virtualMissing ? '' : `<button class="danger-action compact-action" type="button" data-delete-status-report="${escapeHtml(report.id)}">Excluir</button>`}</div></td>
      </tr>
    `).join('') : '<tr><td colspan="10">Nenhum status report encontrado.</td></tr>';
  }
}

function renderStatusReportParameters() {
  if (state.activeView !== 'statusReportParameters') return;
  renderStatusReportMessages();
}

function loadStatusReportForEdit(report, previewOnly = false) {
  if (!report) return;
  const select = $('#statusReportAllocatedSelect');
  if (select && report.consultantName && !Array.from(select.options).some((option) => option.value === (report.allocatedId || ''))) {
    const option = document.createElement('option');
    option.value = report.allocatedId || '';
    option.textContent = [report.consultantName, report.clientName].filter(Boolean).join(' - ');
    select.appendChild(option);
  }
  fillForm('#statusReportForm', {
    allocatedId: report.allocatedId,
    clientName: report.clientName,
    period: report.period,
    reportDate: report.reportDate,
    alcateiaOwner: report.alcateiaOwner,
    statusLight: isCurrentUserConsultant() && !report.consultantSubmittedAt ? '' : report.statusLight,
    executiveSummary: report.executiveSummary,
    tasks: report.tasks,
    nextSteps: report.nextSteps,
    attentionPoints: report.attentionPoints,
    risks: report.risks,
    recommendedActions: report.recommendedActions,
    governanceNote: report.governanceNote
  }, previewOnly ? 'Salvar status report' : 'Atualizar status report');
  state.editing.statusReportId = previewOnly ? '' : report.id;
  state.statusReportDraft = report.id ? null : report;
  updateStatusReportPanelVisibility();
  syncStatusReportClientName();
  setStatusReportFormReadOnlyForConsultant();
  toast(previewOnly ? 'Status report aberto para visualizacao.' : 'Status report carregado para edicao.');
}

async function openStatusReportFromManagement(report) {
  if (!report) {
    toast('Status report não encontrado. Atualize a tela e tente novamente.');
    return;
  }
  state.activeStatusReportPanel = 'editor';
  if (!await showView('statusReports') || state.activeView !== 'statusReports') return;
  loadStatusReportForEdit(report);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function clearStatusReportForm() {
  const form = $('#statusReportForm');
  if (!form) return;
  form.reset();
  state.editing.statusReportId = '';
  state.statusReportDraft = null;
  const governance = form.elements.governanceNote;
  if (governance) governance.value = '';
  syncStatusReportClientName();
  setSubmitLabel(form, 'Salvar status report');
}

function billingReportRows() {
  const financialMonth = allocationFinanceLookup();
  const rates = globalThis.AlcateiaAllocationRates;
  const byId = new Map(state.allocateds.map((allocated) => [allocated.id, allocated]));
  const grouped = new Map();
  for (const entry of state.workHours || []) {
    const allocated = byId.get(entry.allocatedId);
    if (!allocated) continue;
    const monthYear = String(entry.date || '').slice(0, 7);
    if (!monthYear) continue;
    const key = `${entry.allocatedId}|${monthYear}`;
    const current = grouped.get(key) || {
      allocated,
      client: state.clients.find((item) => item.id === allocated.clientId),
      monthYear,
      entries: []
    };
    current.entries.push(entry);
    grouped.set(key, current);
  }

  let rows = Array.from(grouped.values()).map((row) => {
    const finance = financialMonth(row.allocated, row.monthYear);
    const { hours, total, saleHourlyRate } = finance.billing ?? rates.billingAmounts(row.entries, finance.pricing);
    const [year, month] = String(row.monthYear || '').split('-').map(Number);
    const calendarHours = year && month
      ? businessCalendarMonthAvailability(year, month, row.allocated.clientId).availableHours
      : 0;
    return {
      ...row,
      hours,
      saleHourlyRate,
      calendarHours,
      hourBalance: Number((hours - calendarHours).toFixed(2)),
      total,
      closureStatus: finance.closed ? 'Finalizado' : 'Aberto'
    };
  });

  const { monthYear, clientId, allocatedId } = state.billingReportFilter;
  if (monthYear) rows = rows.filter((row) => row.monthYear === monthYear);
  if (clientId) rows = rows.filter((row) => row.allocated.clientId === clientId);
  if (allocatedId) rows = rows.filter((row) => row.allocated.id === allocatedId);

  return rows.sort((first, second) => (
    String(first.client?.customerName || '').localeCompare(String(second.client?.customerName || ''), 'pt-BR', { sensitivity: 'base' })
    || String(first.allocated.consultant || '').localeCompare(String(second.allocated.consultant || ''), 'pt-BR', { sensitivity: 'base' })
    || String(second.monthYear || '').localeCompare(String(first.monthYear || ''))
  ));
}

function renderBillingReportFilters() {
  const monthFilter = $('#billingReportMonthFilter');
  if (monthFilter) monthFilter.value = state.billingReportFilter.monthYear || '';

  const clientFilter = $('#billingReportClientFilter');
  if (clientFilter) {
    const clientIds = new Set((state.workHours || []).map((entry) => {
      const allocated = state.allocateds.find((item) => item.id === entry.allocatedId);
      return allocated?.clientId || '';
    }).filter(Boolean));
    const current = state.billingReportFilter.clientId || '';
    clientFilter.innerHTML = '<option value="">Todos</option>' + state.clients
      .filter((client) => clientIds.has(client.id))
      .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
      .map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName)}</option>`)
      .join('');
    clientFilter.value = clientIds.has(current) ? current : '';
    state.billingReportFilter.clientId = clientFilter.value;
  }

  const allocatedFilter = $('#billingReportAllocatedFilter');
  if (allocatedFilter) {
    const allocatedIds = new Set((state.workHours || []).map((entry) => entry.allocatedId).filter(Boolean));
    const current = state.billingReportFilter.allocatedId || '';
    allocatedFilter.innerHTML = '<option value="">Todos</option>' + state.allocateds
      .filter((allocated) => allocatedIds.has(allocated.id))
      .sort((first, second) => String(first.consultant || '').localeCompare(String(second.consultant || ''), 'pt-BR', { sensitivity: 'base' }))
      .map((allocated) => `<option value="${escapeHtml(allocated.id)}">${escapeHtml(allocated.consultant || allocated.code || allocated.id)}</option>`)
      .join('');
    allocatedFilter.value = allocatedIds.has(current) ? current : '';
    state.billingReportFilter.allocatedId = allocatedFilter.value;
  }
}

function renderBillingEntrySelectors() {
  const select = $('#billingEntryAllocatedSelect');
  if (!select) return;

  const allocateds = workHourAllocatedOptions();
  const current = select.value;
  select.innerHTML = allocateds.length
    ? '<option value="">Selecione</option>' + allocateds.map((allocated) => {
      const clientName = workHourClientName(allocated.id);
      return `<option value="${escapeHtml(allocated.id)}">${escapeHtml([allocated.consultant, clientName].filter(Boolean).join(' - '))}</option>`;
    }).join('')
    : '<option value="">Nenhum alocado ativo disponível</option>';
  select.value = allocateds.some((allocated) => allocated.id === current) ? current : '';

  const clientField = $('#billingEntryClientName');
  if (clientField) clientField.value = workHourClientName(select.value);

  const allocated = state.allocateds.find((item) => item.id === select.value);
  const projects = state.timesheetProjects.filter((item) => item.clientId === allocated?.clientId && item.active);
  const projectSelect = $('#billingEntryProjectSelect');
  if (projectSelect) {
    const currentProject = projectSelect.value;
    projectSelect.innerHTML = projects.length
      ? '<option value="">Selecione</option>' + projects.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')
      : '<option value="">Nenhum projeto ativo cadastrado</option>';
    projectSelect.value = projects.some((item) => item.id === currentProject) ? currentProject : '';
  }

  const detailed = timesheetModeForAllocated(select.value) === 'detailed';
  $$('[data-billing-entry-simple]').forEach((element) => { element.hidden = detailed; });
  $$('[data-billing-entry-detailed]').forEach((element) => { element.hidden = !detailed; });

  const summary = $('#billingEntryAccessSummary');
  if (summary) {
    summary.textContent = isCurrentUserAdmin()
      ? 'Admin: apontamento para todos os consultores ativos'
      : 'Apontamento restrito ao seu contrato ativo';
  }
}

function timesheetProjectClients() {
  if (isCurrentUserAdmin()) return state.clients.filter((client) => client.usesTimesheet);
  const clientIds = new Set(activeAllocatedsForCurrentUser().map((allocated) => allocated.clientId));
  return state.clients.filter((client) => client.usesTimesheet && clientIds.has(client.id));
}

function renderTimesheetProjectMaintenance() {
  const clients = timesheetProjectClients().slice().sort((a, b) => a.customerName.localeCompare(b.customerName, 'pt-BR', { sensitivity: 'base' }));
  const select = $('#timesheetProjectClientSelect');
  if (select) {
    const current = select.value;
    select.innerHTML = clients.length
      ? '<option value="">Selecione</option>' + clients.map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.customerName)}</option>`).join('')
      : '<option value="">Nenhum cliente disponível</option>';
    select.value = clients.some((client) => client.id === current) ? current : '';
  }
  const allowedClientIds = new Set(clients.map((client) => client.id));
  const rows = state.timesheetProjects.filter((project) => allowedClientIds.has(project.clientId))
    .slice().sort((a, b) => {
      const clientA = state.clients.find((client) => client.id === a.clientId)?.customerName || '';
      const clientB = state.clients.find((client) => client.id === b.clientId)?.customerName || '';
      return clientA.localeCompare(clientB, 'pt-BR', { sensitivity: 'base' }) || a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
    });
  const table = $('#timesheetProjectTable');
  if (table) table.innerHTML = rows.length ? rows.map((project) => {
    const client = state.clients.find((item) => item.id === project.clientId);
    return `<tr class="clickable-row" data-edit-timesheet-project="${escapeHtml(project.id)}"><td>${escapeHtml(client?.customerName || '-')}</td><td><strong>${escapeHtml(project.name)}</strong></td><td>${escapeHtml(project.code || '-')}</td><td>${project.active ? 'Ativo' : 'Inativo'}</td><td>${escapeHtml(project.createdByName || '-')}</td></tr>`;
  }).join('') : '<tr><td colspan="5">Nenhum projeto cadastrado para os clientes disponíveis.</td></tr>';
}

function renderBillingReportPanels() {
  const activePanel = isCurrentUserConsultant() ? 'entry' : ['query', 'entry', 'registrations'].includes(state.activeBillingReportPanel)
    ? state.activeBillingReportPanel
    : 'query';
  state.activeBillingReportPanel = activePanel;

  $$('[data-billing-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.billingPanel !== activePanel;
  });
}

function billingReportCsvRows(rows = billingReportRows()) {
  return rows.map((row) => ({
    Cliente: row.client?.customerName || '',
    Consultor: row.allocated.consultant || '',
    Mes: row.monthYear,
    'Horas apontadas': row.hours,
    'Horas calendario': row.calendarHours,
    'Saldo horas': row.hourBalance,
    'Valor hora venda': formatCurrency(row.saleHourlyRate),
    'Total billing': formatCurrency(row.total),
    'Status fechamento': row.closureStatus
  }));
}

function renderBillingReport() {
  renderBillingReportPanels();
  renderBillingEntrySelectors();
  renderWorkHourMonthLists();
  renderTimesheetProjectMaintenance();
  renderBillingReportFilters();
  const rows = billingReportRows();
  const count = $('#billingReportCount');
  if (count) count.textContent = rows.length;
  const table = $('#billingReportTable');
  if (!table) return;

  if (!rows.length) {
    table.innerHTML = '<tr><td colspan="9">Nenhum apontamento encontrado para o filtro atual.</td></tr>';
    return;
  }

  table.innerHTML = rows.map((row) => `
    <tr>
      <td>${escapeHtml(row.client?.customerName || '-')}</td>
      <td>${escapeHtml(row.allocated.consultant || '-')}</td>
      <td>${escapeHtml(row.monthYear || '-')}</td>
      <td>${escapeHtml(formatWorkHours(row.hours))}</td>
      <td>${escapeHtml(formatWorkHours(row.calendarHours))}</td>
      <td>${escapeHtml(formatWorkHours(row.hourBalance))}</td>
      <td title="Média ponderada pelas horas apontadas">${escapeHtml(formatCurrency(row.saleHourlyRate))}</td>
      <td>${escapeHtml(formatCurrency(row.total))}</td>
      <td>${escapeHtml(row.closureStatus)}</td>
    </tr>
  `).join('');
}

function rateCardMaximum(rate) {
  return Number((Number(rate || 0) * 0.7).toFixed(2));
}

function formatRateValue(value) {
  return formatCurrency(value);
}

function renderRateCardFilters() {
  const select = $('#rateCardClientFilter');
  if (!select) return;

  const selected = state.rateCardFilter.clientId || select.value;
  const clientIds = new Set(state.rateCards.map((rateCard) => rateCard.clientId).filter(Boolean));
  const options = [
    { value: '', label: 'Todos' },
    ...state.clients
      .filter((client) => clientIds.has(client.id))
      .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
      .map((client) => ({ value: client.id, label: client.customerName }))
  ];

  select.innerHTML = options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join('');
  select.value = options.some((option) => option.value === selected) ? selected : '';
  state.rateCardFilter.clientId = select.value;
}

function getFilteredRateCards() {
  const clientId = state.rateCardFilter.clientId || '';
  if (!clientId) return state.rateCards;
  return state.rateCards.filter((rateCard) => rateCard.clientId === clientId);
}

function syncRateCardMaximum(form = $('#rateCardForm')) {
  if (!form) return;
  const rate = parseCurrencyInput(form.elements.rate?.value || 0);
  const maximumField = form.elements.maximum;
  if (maximumField) maximumField.value = rate ? formatCurrencyInput(rateCardMaximum(rate)) : '';
}

function renderRateCards() {
  const rateCards = getFilteredRateCards()
    .slice()
    .sort((first, second) => {
      const firstClient = first.clientName || state.clients.find((client) => client.id === first.clientId)?.customerName || '';
      const secondClient = second.clientName || state.clients.find((client) => client.id === second.clientId)?.customerName || '';
      return firstClient.localeCompare(secondClient, 'pt-BR', { sensitivity: 'base' })
        || first.skill.localeCompare(second.skill, 'pt-BR', { sensitivity: 'base' });
    });
  const countElement = $('#rateCardCount');
  const table = $('#rateCardTable');
  if (!countElement || !table) return;

  countElement.textContent = rateCards.length;
  table.innerHTML = rateCards.length
    ? rateCards.map((rateCard) => {
      const client = state.clients.find((item) => item.id === rateCard.clientId);
      return `
        <tr class="clickable-row" data-edit-rate-card="${escapeHtml(rateCard.id)}">
          <td><strong>${escapeHtml(rateCard.skill || '-')}</strong></td>
          <td>${formatRateValue(rateCard.rate)}</td>
          <td>${formatRateValue(rateCard.maximum)}</td>
          <td>${rateCard.active ? 'Sim' : 'Não'}</td>
          <td>${escapeHtml(rateCard.clientName || client?.customerName || '-')}</td>
        </tr>
      `;
    }).join('')
    : '<tr><td colspan="5">Nenhum Rate Card encontrado para o filtro informado.</td></tr>';
}

function candidatePoolSkillFields() {
  return Array.isArray(state.candidatePoolSkillFields) && state.candidatePoolSkillFields.length
    ? state.candidatePoolSkillFields
    : defaultCandidatePoolSkillFields;
}

function candidatePoolStatus(item) {
  if (item.status) return item.status;
  return item.active === false ? 'Inativo' : 'Ativo';
}

function candidatePoolIsAvailable(item) {
  return candidatePoolStatus(item) === 'Ativo';
}

function candidatePoolSkills(item) {
  if (Array.isArray(item.activeSkills) && item.activeSkills.length) return item.activeSkills;
  return candidatePoolSkillFields()
    .filter(([field]) => item[field])
    .map(([, label]) => label);
}

function renderCandidatePoolFilters() {
  const select = $('#candidatePoolClientFilter');
  if (!select) return;

  const selected = state.candidatePoolFilter.clientId || select.value;
  const clientIds = new Set(state.candidatePool.map((item) => item.clientId).filter(Boolean));
  const options = [
    { value: '', label: 'Todos' },
    ...state.clients
      .filter((client) => clientIds.has(client.id))
      .sort((first, second) => first.customerName.localeCompare(second.customerName, 'pt-BR', { sensitivity: 'base' }))
      .map((client) => ({ value: client.id, label: client.customerName }))
  ];

  select.innerHTML = options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join('');
  select.value = options.some((option) => option.value === selected) ? selected : '';
  state.candidatePoolFilter.clientId = select.value;
}

function getFilteredCandidatePool() {
  const clientId = state.candidatePoolFilter.clientId || '';
  if (!clientId) return state.candidatePool;
  return state.candidatePool.filter((item) => item.clientId === clientId);
}

function renderCandidatePool() {
  const countElement = $('#candidatePoolCount');
  const table = $('#candidatePoolTable');
  if (!countElement || !table) return;

  const rows = getFilteredCandidatePool()
    .slice()
    .sort((first, second) => {
      const firstClient = first.clientName || state.clients.find((client) => client.id === first.clientId)?.customerName || '';
      const secondClient = second.clientName || state.clients.find((client) => client.id === second.clientId)?.customerName || '';
      return firstClient.localeCompare(secondClient, 'pt-BR', { sensitivity: 'base' })
        || first.candidateName.localeCompare(second.candidateName, 'pt-BR', { sensitivity: 'base' });
    });

  countElement.textContent = rows.length;
  table.innerHTML = rows.length
    ? rows.map((item) => {
      const client = state.clients.find((clientItem) => clientItem.id === item.clientId);
      const skills = candidatePoolSkills(item);
      return `
        <tr class="clickable-row" data-edit-candidate-pool="${escapeHtml(item.id)}">
          <td>${escapeHtml(item.clientName || client?.customerName || '-')}</td>
          <td><strong>${renderBlackflagName(item.candidateName, item)}</strong></td>
          <td>${escapeHtml(item.profile || '-')}</td>
          <td>${formatCurrency(item.hourlyRate)}</td>
          <td>${item.agreementDate ? new Date(`${item.agreementDate}T00:00:00`).toLocaleDateString('pt-BR') : '-'}</td>
          <td>${escapeHtml(candidatePoolStatus(item))}</td>
          <td>${skills.length ? escapeHtml(skills.join(', ')) : '-'}</td>
          <td>${renderCurriculumObservationsButton(item)}</td>
        </tr>
      `;
    }).join('')
    : '<tr><td colspan="8">Nenhum candidato encontrado para o filtro informado.</td></tr>';
}

function renderCandidateFilters() {
  const typeSelect = $('#candidateFilterType');
  const valueSelect = $('#candidateFilterValue');
  if (!typeSelect || !valueSelect) return;

  const type = typeSelect.value;
  const selected = valueSelect.value;
  let options = [{ value: '', label: 'Todos' }];

  if (type === 'opportunity') {
    options = options.concat(
      openOpportunitiesForCurriculumSelection()
        .map((opportunity) => ({
          value: opportunity.id,
          label: opportunityLabel(opportunity)
        }))
    );
  }

  if (type === 'consultor') {
    options = options.concat(
      state.candidates
        .slice()
        .sort((first, second) => first.name.localeCompare(second.name, 'pt-BR', { sensitivity: 'base' }))
        .map((candidate) => ({
          value: candidate.id,
          label: candidate.name
        }))
    );
  }

  valueSelect.disabled = !type;
  valueSelect.innerHTML = options.map((option) => `<option value="${option.value}">${option.label}</option>`).join('');
  valueSelect.value = options.some((option) => option.value === selected) ? selected : '';
}

function allocatedCodeFromCandidate(candidate) {
  const source = candidate.curriculumControlId || candidate.opportunityCode || candidate.id || candidate.name || 'alocado';
  return String(source)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .toUpperCase();
}

function getFilteredCandidates() {
  const activeCandidates = state.candidates.filter((candidate) => candidate.stage !== 'Reprovado');
  const type = $('#candidateFilterType')?.value;
  const value = $('#candidateFilterValue')?.value;
  if (!type || !value) {
    const openOpportunityIds = new Set(state.opportunities.filter((opportunity) => opportunity.status === 'Open').map((opportunity) => opportunity.id));
    return activeCandidates.filter((candidate) => openOpportunityIds.has(candidate.opportunityId));
  }

  if (type === 'opportunity') {
    return activeCandidates.filter((candidate) => candidate.opportunityId === value);
  }

  if (type === 'consultor') {
    return activeCandidates.filter((candidate) => candidate.id === value);
  }

  return activeCandidates;
}

function renderCandidates() {
  const candidates = getFilteredCandidates();
  $('#candidateCount').textContent = candidates.length;
  $('#candidateTable').innerHTML = candidates
    .map(
      (candidate) => {
        const opportunity = state.opportunities.find((item) => item.id === candidate.opportunityId);
        return `
        <tr class="clickable-row" data-edit-candidate="${candidate.id}">
          <td><strong>${renderBlackflagName(candidate.name, candidate)}</strong></td>
          <td>${candidate.curriculumControlId || candidate.curriculumId || '-'}</td>
          <td>${candidate.opportunityName || opportunity?.opportunity || '-'}</td>
          <td>${candidate.opportunityCode || opportunity?.opportunityCode || '-'}</td>
          <td><span class="tag">${candidate.stage || 'Triagem'}</span></td>
          <td><span class="score">${candidate.aderencia ?? 0}%</span></td>
          <td>${formatCurrency(candidate.hourlyRate)}</td>
          <td>${candidate.observation || '-'}</td>
          <td>${candidate.approved ? 'Sim' : 'Não'}</td>
          <td>
            <div class="stage-actions">
              ${renderCurriculumObservationsButton(candidate)}
              <button class="primary-action compact-action" type="button" data-select-candidate="${candidate.id}">Selecionado</button>
              ${renderCandidateStageActions(candidate)}
            </div>
          </td>
        </tr>
      `;
      }
    )
    .join('');
}

function getFilteredSelectedCandidates() {
  const type = state.selectedCandidateFilter.type || $('#selectedCandidateFilterType')?.value || '';
  const value = state.selectedCandidateFilter.value
    || $('#selectedCandidateFilterClientValue')?.value
    || $('#selectedCandidateFilterOpportunityValue')?.value
    || $('#selectedCandidateFilterValue')?.value
    || '';
  const normalizedValue = normalizeText(value);

  return state.selectedCandidates.filter((candidate) => candidate.stage !== 'Reprovado').filter((candidate) => {
    const opportunity = state.opportunities.find((item) => item.id === candidate.opportunityId);
    if (opportunity?.status !== 'Open') return false;
    const client = state.clients.find((item) => item.id === opportunity?.clientId);

    if (!type || !value) return true;

    if (type === 'name') {
      return normalizeText(candidate.name).includes(normalizedValue);
    }

    if (type === 'client') {
      return client?.id === value;
    }

    if (type === 'opportunity') {
      return candidate.opportunityId === value;
    }

    return true;
  });
}

function selectedCandidateFilterForOpportunity(opportunityId) {
  return {
    type: 'opportunity',
    value: opportunityId || ''
  };
}

function uniqueOpportunityIdFromSelectedCandidates(candidates) {
  const ids = new Set(candidates.map((candidate) => candidate.opportunityId).filter(Boolean));
  return ids.size === 1 ? [...ids][0] : '';
}

function renderSelectedCandidates() {
  const typeSelect = $('#selectedCandidateFilterType');
  const valueInput = $('#selectedCandidateFilterValue');
  const clientSelect = $('#selectedCandidateFilterClientValue');
  const opportunitySelect = $('#selectedCandidateFilterOpportunityValue');
  const table = $('#selectedCandidateTable');
  const count = $('#selectedCandidateCount');
  if (!typeSelect || !valueInput || !clientSelect || !opportunitySelect || !table || !count) return;

  const type = state.selectedCandidateFilter.type || '';
  typeSelect.value = type;
  const clientOptions = '<option value="">Todos</option>' + state.clients
    .slice()
    .filter((client) => client.active !== false)
    .sort((first, second) => String(first.customerName || '').localeCompare(String(second.customerName || ''), 'pt-BR', { sensitivity: 'base' }))
    .map((client) => `<option value="${client.id}">${escapeHtml(client.customerName || client.id)}</option>`)
    .join('');
  clientSelect.innerHTML = clientOptions;
  const opportunityOptions = '<option value="">Todos</option>' + openOpportunitiesForCurriculumSelection()
    .map((opportunity) => `<option value="${opportunity.id}">${escapeHtml(opportunityLabel(opportunity))}</option>`)
    .join('');
  opportunitySelect.innerHTML = opportunityOptions;

  const isClientFilter = type === 'client';
  const isOpportunityFilter = type === 'opportunity';
  valueInput.classList.toggle('hidden', isClientFilter || isOpportunityFilter);
  clientSelect.classList.toggle('hidden', !isClientFilter);
  opportunitySelect.classList.toggle('hidden', !isOpportunityFilter);
  valueInput.disabled = !type || isClientFilter || isOpportunityFilter;
  clientSelect.disabled = !isClientFilter;
  opportunitySelect.disabled = !isOpportunityFilter;
  valueInput.placeholder = type ? 'Digite para filtrar' : 'Todos';
  valueInput.value = type && !isClientFilter && !isOpportunityFilter ? state.selectedCandidateFilter.value : '';
  clientSelect.value = isClientFilter ? state.selectedCandidateFilter.value : '';
  opportunitySelect.value = isOpportunityFilter ? state.selectedCandidateFilter.value : '';
  if (
    (isClientFilter && state.selectedCandidateFilter.value && clientSelect.value !== state.selectedCandidateFilter.value)
    || (isOpportunityFilter && state.selectedCandidateFilter.value && opportunitySelect.value !== state.selectedCandidateFilter.value)
  ) {
    state.selectedCandidateFilter.value = '';
    clientSelect.value = '';
    opportunitySelect.value = '';
  }

  const candidates = getFilteredSelectedCandidates();
  count.textContent = candidates.length;
  if (!candidates.length) {
    table.innerHTML = '<tr><td colspan="11">Nenhum candidato selecionado encontrado para o filtro informado.</td></tr>';
    return;
  }

  table.innerHTML = candidates
    .map((candidate) => `
      <tr>
        <td><input type="checkbox" data-send-selected-candidate="${candidate.id}" aria-label="Selecionar para envio" /></td>
        <td><strong>${renderBlackflagName(candidate.name, candidate)}</strong></td>
        <td>${candidate.source || 'APINFO'}</td>
        <td>${candidateLinkHtml(candidate)}</td>
        <td>${candidate.score ?? 0}</td>
        <td>${candidate.opportunityCode || '-'}<br>${candidate.opportunityName || '-'}</td>
        <td>${candidate.origin || '-'}</td>
        <td>${candidate.candidateMessage || '-'}</td>
        <td>${candidate.observation || '-'}</td>
        <td>${candidate.createdAt ? new Date(candidate.createdAt).toLocaleDateString('pt-BR') : '-'}</td>
        <td>
          <div class="stage-actions">
            ${renderCurriculumObservationsButton(candidate)}
            <button class="ghost-action" type="button" data-delete-selected-candidate="${candidate.id}" aria-label="Excluir candidato selecionado">Excluir</button>
            <button class="primary-action compact-action" type="button" data-advance-selected-candidate="${candidate.id}">Avançar</button>
            <button class="danger-action compact-action" type="button" data-reject-selected-candidate="${candidate.id}">Reprovar</button>
          </div>
        </td>
      </tr>
    `)
    .join('');
}

function renderUsers() {
  const users = $('#userActiveOnly')?.checked ? state.users.filter((user) => user.active === true) : state.users;
  $('#userCount').textContent = users.length;
  $('#userTable').innerHTML = users
    .map(
      (user) => `
        <tr class="clickable-row" data-edit-user="${user.id}">
          <td><strong>${user.name}</strong></td>
          <td>${user.email}</td>
          <td>${user.role}</td>
          <td>${user.active === false ? 'Não' : 'Sim'}</td>
          <td>${String(user.emailSignature || '').trim() ? 'Sim' : 'Não'}</td>
          <td>${user.mustChangePassword ? 'Sim' : 'Não'}</td>
        </tr>
      `
    )
    .join('');
}

function formDefinitionOptionLabel(definition) {
  return `${definition.title} (${definition.fields?.length || 0} campo(s))`;
}

function activeFormDefinitions() {
  return (state.formDefinitions || [])
    .filter((definition) => definition.active !== false)
    .slice()
    .sort((first, second) => String(first.title || '').localeCompare(String(second.title || ''), 'pt-BR', { sensitivity: 'base' }));
}

function currentFormDefinition() {
  const select = $('#formRequestDefinitionSelect');
  return state.formDefinitions.find((definition) => definition.id === select?.value && definition.active !== false) || null;
}

function renderFormRequestPicker() {
  const picker = $('#formRequestPicker');
  const form = $('#formRequestForm');
  const selectedTitle = $('#formRequestSelectedTitle');
  const select = $('#formRequestDefinitionSelect');
  if (!picker || !form || !select) return;

  const definitions = activeFormDefinitions();
  const selectedDefinition = currentFormDefinition();
  if (select.value && !selectedDefinition) {
    select.value = '';
  }

  if (!definitions.length) {
    picker.hidden = false;
    form.hidden = true;
    picker.innerHTML = '<p class="empty-state">Nenhum formulário ativo disponível para requisição.</p>';
    if (selectedTitle) selectedTitle.textContent = '';
    select.value = '';
    return;
  }

  if (selectedDefinition) {
    picker.hidden = true;
    form.hidden = false;
    if (selectedTitle) selectedTitle.textContent = state.editing.formRequestId ? `Ajustar ${selectedDefinition.title || 'Formulário'}` : selectedDefinition.title || 'Formulário';
    return;
  }

  picker.hidden = false;
  form.hidden = true;
  if (selectedTitle) selectedTitle.textContent = '';
  picker.innerHTML = definitions.map((definition) => `
    <button class="module-card form-request-card" type="button" data-select-form-request="${escapeHtml(definition.id)}">
      <strong>${escapeHtml(definition.title || '-')}</strong>
    </button>
  `).join('');
}

function renderFormRequestOtherFields(root = $('#formRequestFields')) {
  if (!root) return;
  $$('[data-other-field-for]', root).forEach((otherField) => {
    const source = $(`[name="field_${otherField.dataset.otherFieldFor}"]`, root);
    const shouldShow = source?.value === 'Outro';
    otherField.hidden = !shouldShow;
    const input = $('input, textarea', otherField);
    if (!shouldShow && input) input.value = '';
  });
}

function renderFormRequestFields() {
  const shell = $('#formRequestFields');
  const definition = currentFormDefinition();
  if (!shell) return;

  if (!definition) {
    shell.innerHTML = '';
    return;
  }

  shell.innerHTML = (definition.fields || []).map((field) => {
    const required = field.required ? 'required' : '';
    const label = `${escapeHtml(field.label)}${field.required ? ' *' : ''}`;
    if (field.type === 'lista') {
      const options = (field.options || []).map((option) => `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`).join('');
      const otherOption = field.otherObservation ? '<option value="Outro">Outro</option>' : '';
      return `
        <label>${label}<select name="field_${field.id}" ${required}>
          <option value="">Selecione</option>
          ${options}
          ${otherOption}
        </select></label>
        ${field.otherObservation ? `<label class="form-request-other-field" data-other-field-for="${escapeHtml(field.id)}" hidden>Observação - ${escapeHtml(field.label)}<input name="field_${field.id}_other" /></label>` : ''}
      `;
    }
    if (field.type === 'arquivo') {
      return `<label>${label}<input name="field_${field.id}" type="file" ${required} /></label>`;
    }
    if (field.type === 'textarea') {
      return `<label>${label}<textarea name="field_${field.id}" rows="3" ${required}></textarea></label>`;
    }
    if (field.type === 'moeda') {
      return `<label>${label}<input class="currency-input" name="field_${field.id}" inputmode="decimal" placeholder="R$ 0,00" ${required} /></label>`;
    }
    const type = field.type === 'numero' ? 'number' : field.type === 'data' ? 'date' : field.type === 'email' ? 'email' : 'text';
    return `<label>${label}<input name="field_${field.id}" type="${type}" ${required} /></label>`;
  }).join('');
  bindCurrencyInputs(shell);
  renderFormRequestOtherFields(shell);
}

function collectFormRequestPayload(form, definition, existingRequest = null) {
  const values = {};
  const files = [];
  for (const field of definition.fields || []) {
    const element = form.elements[`field_${field.id}`];
    if (element?.type === 'file') {
      const file = element.files?.[0];
      if (file) {
        files.push({ fieldId: field.id, file });
        values[field.id] = {
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size
        };
      } else {
        values[field.id] = existingRequest?.values?.[field.id] || '';
      }
    } else {
      values[field.id] = element?.classList?.contains('currency-input')
        ? formatCurrencyInput(parseCurrencyInput(element.value))
        : element?.value || '';
    }
    if (field.otherObservation) {
      const otherValue = form.elements[`field_${field.id}_other`]?.value || '';
      if (element?.value === 'Outro' && otherValue) {
        values[`${field.id}_other`] = otherValue;
      }
    }
  }
  return { values, files };
}

async function fileToDataUrl(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return `data:${file.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

async function attachFormRequestFiles(values, files) {
  for (const item of files || []) {
    values[item.fieldId] = {
      name: item.file.name,
      type: item.file.type || 'application/octet-stream',
      size: item.file.size,
      dataUrl: await fileToDataUrl(item.file),
      uploadedAt: new Date().toISOString()
    };
  }
  return values;
}

function buildFormRequestBody(definition, values, extra = {}) {
  return JSON.stringify({
    formDefinitionId: definition.id,
    values,
    ...extra
  });
}

function fillFormRequestValues(requestItem, definition) {
  const form = $('#formRequestForm');
  if (!form || !requestItem || !definition) return;
  for (const field of definition.fields || []) {
    const element = form.elements[`field_${field.id}`];
    if (!element || element.type === 'file') continue;
    const value = requestItem.values?.[field.id] || '';
    element.value = element.classList?.contains('currency-input') ? formatCurrencyInput(parseCurrencyInput(value)) : value;
    if (field.otherObservation) {
      const otherElement = form.elements[`field_${field.id}_other`];
      if (otherElement) otherElement.value = requestItem.values?.[`${field.id}_other`] || '';
    }
  }
  renderFormRequestOtherFields();
}

function openFormRequestAdjustment(requestItem) {
  const definition = state.formDefinitions.find((item) => item.id === requestItem?.formDefinitionId);
  const select = $('#formRequestDefinitionSelect');
  if (!requestItem || !definition || !select) return;
  state.activeFormsPanel = 'request';
  state.editing.formRequestId = requestItem.id;
  select.value = definition.id;
  renderFormsPanel();
  fillFormRequestValues(requestItem, definition);
  const submitButton = $('button[type="submit"]', $('#formRequestForm'));
  if (submitButton) submitButton.textContent = formRequestCurrentAction(requestItem) === 'Ajuste' ? 'Enviar ajuste' : 'Salvar alterações';
}

function canDecideFormRequest(requestItem) {
  if (!requestItem) return false;
  const status = String(requestItem.status || '').toLowerCase();
  if (!status.includes('pendente') && status !== 'em processamento') return false;
  const currentEmail = String(state.currentUser?.email || session.user?.email || '').trim().toLowerCase();
  const approverEmail = String(requestItem.currentApproverEmail || '').trim().toLowerCase();
  return Boolean(currentEmail && approverEmail && approverEmail === currentEmail);
}

function isFormRequestInProcessing(requestItem) {
  return String(requestItem?.status || '').toLowerCase() === 'em processamento';
}

function normalizeWorkflowActionLabel(action) {
  const value = String(action || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (value.includes('ajuste') || value.includes('corrigir') || value.includes('correcao')) return 'Ajuste';
  if (value.includes('process')) return 'Processado';
  if (value.includes('final')) return 'Finalizado';
  return 'Aprovar';
}

function formRequestCurrentAction(requestItem) {
  if (requestItem?.currentAction) return requestItem.currentAction;
  const definition = state.formDefinitions.find((item) => item.id === requestItem?.formDefinitionId);
  return definition?.workflowSteps?.[requestItem?.currentStepIndex || 0]?.action || 'Aprovar';
}

function formRequestSlaLabel(requestItem) {
  const slaDays = Number(requestItem?.currentSlaDays || 0);
  if (!requestItem?.currentDueAt) return slaDays ? `${slaDays} dia(s)` : '-';
  const dueDate = new Date(requestItem.currentDueAt);
  if (!Number.isFinite(dueDate.getTime())) return slaDays ? `${slaDays} dia(s)` : '-';
  const overdue = dueDate.getTime() < Date.now();
  const prefix = slaDays ? `${slaDays} dia(s) - ` : '';
  return `${prefix}${dueDate.toLocaleDateString('pt-BR')}${overdue ? ' vencida' : ''}`;
}

function formRequestElapsedLabel(requestItem) {
  const startedAt = requestItem?.currentStepStartedAt || requestItem?.processingStartedAt || requestItem?.createdAt;
  const startDate = new Date(startedAt || '');
  if (!Number.isFinite(startDate.getTime())) return '-';
  const elapsedMs = Math.max(0, Date.now() - startDate.getTime());
  const elapsedHours = Math.floor(elapsedMs / (60 * 60 * 1000));
  const elapsedDays = Math.floor(elapsedHours / 24);
  const remainingHours = elapsedHours % 24;
  if (elapsedDays > 0) return `${elapsedDays} dia(s) ${remainingHours}h`;
  return `${elapsedHours}h`;
}

function formRequestFieldDisplayValue(field, requestItem) {
  const value = requestItem?.values?.[field.id];
  if (field.type === 'arquivo') {
    if (value && typeof value === 'object') {
      return value.name || 'Arquivo anexado';
    }
    if (String(value || '') === '[object Object]') {
      return 'Arquivo sem conteúdo armazenado';
    }
    return value || '-';
  }
  return value || '-';
}

function renderFormRequestAttachment(field, requestItem) {
  const value = requestItem?.values?.[field.id];
  if (field.type !== 'arquivo') return '';
  const fileUrl = value && typeof value === 'object' ? value.url || value.dataUrl : '';
  if (fileUrl) {
    return `
      <div class="stage-actions form-request-attachment-actions">
        <a class="secondary-action compact-action" href="${escapeHtml(fileUrl)}" target="_blank" rel="noopener">Abrir</a>
        <a class="secondary-action compact-action" href="${escapeHtml(fileUrl)}" download="${escapeHtml(value.name || 'anexo')}">Baixar</a>
      </div>
    `;
  }
  if (String(value || '') === '[object Object]') {
    return '<small class="muted-text">Este anexo foi gravado sem conteúdo. Reanexe o arquivo para habilitar abrir/baixar.</small>';
  }
  if (value) {
    return '<small class="muted-text">Arquivo legado sem conteúdo armazenado para download.</small>';
  }
  return '';
}

function formRequestObservationsForRequest(requestItem) {
  const requestId = String(requestItem?.id || '');
  const observationKey = (observation = {}) => [
    observation.requestId || '',
    observation.date || observation.createdAt || '',
    observation.userId || observation.userEmail || observation.userName || '',
    observation.action || '',
    observation.observation || ''
  ].map((part) => String(part).trim()).join('|');
  const stored = (state.formRequestObservations || [])
    .filter((observation) => String(observation.requestId || '') === requestId);
  const storedKeys = new Set(stored.map((observation) => observationKey(observation)));
  const legacy = (Array.isArray(requestItem?.history) ? requestItem.history : [])
    .filter((entry) => String(entry.observation || '').trim())
    .map((entry) => ({
      id: entry.id || [
        requestId,
        entry.date || entry.createdAt,
        entry.userId || entry.userName,
        entry.observation
      ].join('|'),
      requestId,
      observation: entry.observation,
      date: entry.date || entry.createdAt || requestItem.createdAt,
      userId: entry.userId || '',
      userName: entry.userName || '',
      userEmail: entry.userEmail || '',
      action: entry.status || ''
    }))
    .filter((observation) => !storedKeys.has(observationKey(observation)));
  return stored.concat(legacy)
    .filter((observation) => String(observation.observation || '').trim())
    .sort((left, right) => String(left.date || '').localeCompare(String(right.date || '')));
}

function renderFormRequestObservations(requestItem) {
  const observations = formRequestObservationsForRequest(requestItem);
  if (!observations.length) {
    return '<p class="empty-state">Nenhuma observação registrada.</p>';
  }
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Usuário</th>
            <th>Ação</th>
            <th>Observação</th>
          </tr>
        </thead>
        <tbody>
          ${observations.map((observation) => `
            <tr>
              <td>${formatObservationDate(observation.date || observation.createdAt)}</td>
              <td>${escapeHtml(observation.userName || observation.userEmail || observation.userId || '-')}</td>
              <td>${escapeHtml(observation.action || '-')}</td>
              <td>${escapeHtml(observation.observation || '-')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderFormRequestDetail(requestItem) {
  const panel = $('#formRequestDetailPanel');
  if (!panel) return;
  const definition = state.formDefinitions.find((item) => item.id === requestItem?.formDefinitionId);
  if (!requestItem || !definition) {
    panel.hidden = true;
    panel.innerHTML = '';
    return;
  }

  const fields = (definition.fields || []).map((field) => `
    <div class="detail-field">
      <strong>${escapeHtml(field.label || '-')}</strong>
      <span>${escapeHtml(formRequestFieldDisplayValue(field, requestItem))}</span>
      ${renderFormRequestAttachment(field, requestItem)}
    </div>
  `).join('');
  panel.hidden = false;
  panel.innerHTML = `
    <div class="panel-heading compact-heading">
      <h3>${escapeHtml(requestItem.formTitle || definition.title || 'Requisição')}</h3>
      <button class="secondary-action compact-action" type="button" data-close-form-request-detail>Fechar</button>
    </div>
    <div class="form-request-detail-grid">
      <div class="detail-field"><strong>Status</strong><span>${escapeHtml(requestItem.status || '-')}</span></div>
      <div class="detail-field"><strong>Solicitante</strong><span>${escapeHtml(requestItem.requesterName || '-')}</span></div>
      <div class="detail-field"><strong>Responsável atual</strong><span>${escapeHtml(requestItem.currentApproverEmail || '-')}</span></div>
      <div class="detail-field"><strong>Pagto previsto</strong><span>${requestItem.expectedPaymentDate ? new Date(`${requestItem.expectedPaymentDate}T00:00:00`).toLocaleDateString('pt-BR') : '-'}</span></div>
      ${fields}
    </div>
    <div class="form-request-observations">
      <h4>Observações</h4>
      ${renderFormRequestObservations(requestItem)}
    </div>
  `;
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function normalizePromptDate(value) {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  return text;
}

function requestFormDecisionDetails(decision) {
  if (decision === 'approve') {
    const observation = window.prompt('Observação da aprovação:', '') ?? null;
    if (observation === null) return null;
    const expectedPaymentDate = window.prompt('Data prevista para pagamento (aaaa-mm-dd):', new Date().toISOString().slice(0, 10)) ?? null;
    if (expectedPaymentDate === null) return null;
    return { observation, expectedPaymentDate: normalizePromptDate(expectedPaymentDate) };
  }
  if (decision === 'finish') {
    const observation = window.prompt('Observação de finalização:', '') ?? null;
    if (observation === null) return null;
    return { observation };
  }
  if (decision === 'process') {
    const observation = window.prompt('Observação do processamento:', '') ?? null;
    if (observation === null) return null;
    const expectedPaymentDate = window.prompt('Data prevista para pagamento (aaaa-mm-dd):', new Date().toISOString().slice(0, 10)) ?? null;
    if (expectedPaymentDate === null) return null;
    return { observation, expectedPaymentDate: normalizePromptDate(expectedPaymentDate) };
  }
  if (decision === 'reject') {
    const observation = window.prompt('Observação da reprovação:', '') ?? null;
    if (observation === null) return null;
    return { observation };
  }
  return {};
}

function renderFormRequestActions(requestItem) {
  const openButton = `<button class="secondary-action compact-action" type="button" data-open-form-request="${escapeHtml(requestItem.id)}">Abrir</button>`;
  if (!canDecideFormRequest(requestItem)) return openButton;
  const action = normalizeWorkflowActionLabel(formRequestCurrentAction(requestItem));
  if (action === 'Ajuste') {
    return `<div class="stage-actions">${openButton}<button class="primary-action compact-action" type="button" data-adjust-form-request="${escapeHtml(requestItem.id)}">Ajustar</button></div>`;
  }
  if (action === 'Processado') {
    return `
      <div class="stage-actions">
        ${openButton}
        <button class="primary-action compact-action" type="button" data-process-form-request="${escapeHtml(requestItem.id)}">Processado</button>
        <button class="danger-action compact-action" type="button" data-reject-form-request="${escapeHtml(requestItem.id)}">Reprovar</button>
      </div>
    `;
  }
  if (action === 'Finalizado') {
    return `<div class="stage-actions">${openButton}<button class="primary-action compact-action" type="button" data-finish-form-request="${escapeHtml(requestItem.id)}">Finalizar</button></div>`;
  }
  return `
    <div class="stage-actions">
      ${openButton}
      <button class="primary-action compact-action" type="button" data-approve-form-request="${escapeHtml(requestItem.id)}">Aprovar</button>
      <button class="danger-action compact-action" type="button" data-reject-form-request="${escapeHtml(requestItem.id)}">Reprovar</button>
    </div>
  `;
}

function renderFormRequests() {
  const table = $('#formRequestTable');
  const count = $('#formRequestCount');
  const title = $('#formRequestPanelTitle');
  if (!table || !count) return;

  const allRequests = state.activeFormsPanel === 'pending'
    ? (state.formRequests || []).filter(canDecideFormRequest)
    : (state.formRequests || []);
  const requests = allRequests.slice().sort((first, second) => String(second.createdAt).localeCompare(String(first.createdAt)));
  if (title) {
    title.textContent = state.activeFormsPanel === 'pending'
      ? 'Requisições Pendentes'
      : isCurrentUserAdmin() ? 'Todas as requisições' : 'Minhas requisições';
  }
  count.textContent = requests.length;
  table.innerHTML = requests.length
    ? requests.map((requestItem) => `
      <tr>
        <td><strong>${escapeHtml(requestItem.formTitle || '-')}</strong></td>
        <td>${escapeHtml(requestItem.requesterName || '-')}</td>
        <td>${escapeHtml(requestItem.status || '-')}</td>
        <td>${escapeHtml(requestItem.currentApproverEmail || '-')}</td>
        <td>${escapeHtml(formRequestSlaLabel(requestItem))}</td>
        <td>${escapeHtml(formRequestElapsedLabel(requestItem))}</td>
        <td>${requestItem.expectedPaymentDate ? new Date(`${requestItem.expectedPaymentDate}T00:00:00`).toLocaleDateString('pt-BR') : '-'}</td>
        <td>${requestItem.createdAt ? new Date(requestItem.createdAt).toLocaleDateString('pt-BR') : '-'}</td>
        <td>${renderFormRequestActions(requestItem)}</td>
      </tr>
    `).join('')
    : `<tr><td colspan="9">${state.activeFormsPanel === 'pending' ? 'Nenhuma requisição pendente para sua ação.' : 'Nenhuma requisição cadastrada.'}</td></tr>`;
}

function renderFormDefinitions() {
  const count = $('#formDefinitionCount');
  const table = $('#formDefinitionTable');
  if (!count || !table) return;

  const definitions = (state.formDefinitions || [])
    .slice()
    .sort((first, second) => String(first.title || '').localeCompare(String(second.title || ''), 'pt-BR', { sensitivity: 'base' }));

  count.textContent = definitions.length;
  table.innerHTML = definitions.length
    ? definitions.map((definition) => `
      <tr class="clickable-row" data-edit-form-definition="${escapeHtml(definition.id)}">
        <td><strong>${escapeHtml(definition.title || '-')}</strong><br>${escapeHtml(definition.description || '')}</td>
        <td>${definition.fields?.length || 0}</td>
        <td>${definition.workflowSteps?.length || 0}</td>
        <td>${definition.active === false ? 'Não' : 'Sim'}</td>
        <td>${definition.updatedAt ? new Date(definition.updatedAt).toLocaleDateString('pt-BR') : '-'}</td>
        <td><button class="danger-action compact-action" type="button" data-delete-form-definition="${escapeHtml(definition.id)}">Excluir</button></td>
      </tr>
    `).join('')
    : '<tr><td colspan="6">Nenhum formulário cadastrado.</td></tr>';
}

function adminUserOptions(selectedEmail = '') {
  const admins = (state.users || []).filter((user) => String(user.role || '').toLowerCase() === 'admin');
  return '<option value="">Selecione</option>' + admins
    .map((user) => `<option value="${escapeHtml(user.email)}" ${user.email === selectedEmail ? 'selected' : ''}>${escapeHtml(user.name)} - ${escapeHtml(user.email)}</option>`)
    .join('');
}

function workflowResponsibleOptions(selectedEmail = '') {
  return `<option value="__requester__" ${selectedEmail === '__requester__' ? 'selected' : ''}>Solicitante da requisição</option>${adminUserOptions(selectedEmail)}`;
}

function addFormFieldBuilderRow(data = {}) {
  const shell = $('#formFieldBuilderRows');
  if (!shell) return;
  const row = document.createElement('div');
  row.className = 'form-builder-row form-field-builder-row';
  row.innerHTML = `
    <label>Nome do campo<input data-form-field-label value="${escapeHtml(data.label || '')}" placeholder="Ex.: Valor despesa" /></label>
    <label>Tipo<select data-form-field-type>
      ${[
        ['texto', 'Texto'],
        ['textarea', 'Texto longo'],
        ['numero', 'Número'],
        ['moeda', 'Moeda/R$'],
        ['data', 'Data'],
        ['email', 'E-mail'],
        ['lista', 'Lista de valores'],
        ['arquivo', 'Arquivo']
      ].map(([value, label]) => `<option value="${value}" ${data.type === value ? 'selected' : ''}>${label}</option>`).join('')}
    </select></label>
    <label>Obrigatório<select data-form-field-required>
      <option value="sim" ${data.required ? 'selected' : ''}>Sim</option>
      <option value="nao" ${!data.required ? 'selected' : ''}>Não</option>
    </select></label>
    <label>Lista de valores<input data-form-field-options value="${escapeHtml((data.options || []).join(', '))}" placeholder="Quilometragem, Passagem" /></label>
    <label>Outro abre obs.<select data-form-field-other>
      <option value="nao" ${!data.otherObservation ? 'selected' : ''}>Não</option>
      <option value="sim" ${data.otherObservation ? 'selected' : ''}>Sim</option>
    </select></label>
    <button class="danger-action compact-action" type="button" data-remove-builder-row>Remover</button>
  `;
  shell.appendChild(row);
}

function addWorkflowBuilderRow(data = {}) {
  const shell = $('#workflowBuilderRows');
  if (!shell) return;
  const row = document.createElement('div');
  row.className = 'form-builder-row workflow-builder-row';
  row.innerHTML = `
    <label>Tarefa<input data-workflow-task value="${escapeHtml(data.name || '')}" placeholder="Ex.: Aprovar despesa" /></label>
    <label>Ação<select data-workflow-action>
      <option value="Aprovar" ${normalizeWorkflowActionLabel(data.action) === 'Aprovar' ? 'selected' : ''}>Aprovar</option>
      <option value="Ajuste" ${normalizeWorkflowActionLabel(data.action) === 'Ajuste' ? 'selected' : ''}>Ajuste</option>
      <option value="Processado" ${normalizeWorkflowActionLabel(data.action) === 'Processado' ? 'selected' : ''}>Processado</option>
      <option value="Finalizado" ${normalizeWorkflowActionLabel(data.action) === 'Finalizado' ? 'selected' : ''}>Finalizado</option>
    </select></label>
    <label>Responsável<select data-workflow-responsible>${workflowResponsibleOptions(data.approverEmail || '')}</select></label>
    <label>SLA dias<input data-workflow-sla type="number" min="0" step="1" value="${escapeHtml(data.slaDays || '')}" placeholder="Ex.: 2" /></label>
    <button class="danger-action compact-action" type="button" data-remove-builder-row>Remover</button>
  `;
  shell.appendChild(row);
}

function clearFormBuilderRows() {
  $('#formFieldBuilderRows')?.replaceChildren();
  $('#workflowBuilderRows')?.replaceChildren();
}

function loadFormDefinitionForEdit(definition) {
  if (!definition) return;
  state.activeFormsPanel = 'builder';
  state.editing.formDefinitionId = definition.id;
  fillForm('#formDefinitionForm', {
    title: definition.title,
    active: definition.active === false ? 'false' : 'true',
    description: definition.description,
    fieldsText: definition.fieldsText || '',
    workflowText: definition.workflowText || ''
  }, 'Atualizar formulário');
  clearFormBuilderRows();
  (definition.fields || []).forEach((field) => addFormFieldBuilderRow(field));
  (definition.workflowSteps || []).forEach((step) => addWorkflowBuilderRow(step));
  ensureFormBuilderRows();
  renderFormsPanel();
  toast('Formulário carregado para manutenção.');
}

function ensureFormBuilderRows() {
  if ($('#formFieldBuilderRows') && !$$('.form-field-builder-row').length) {
    addFormFieldBuilderRow();
  }
  if ($('#workflowBuilderRows') && !$$('.workflow-builder-row').length) {
    addWorkflowBuilderRow();
  }
}

function buildFormDefinitionStructuredPayload(form) {
  const fieldsText = $$('.form-field-builder-row').map((row) => {
    const label = $('[data-form-field-label]', row)?.value.trim() || '';
    const type = $('[data-form-field-type]', row)?.value || 'texto';
    const required = $('[data-form-field-required]', row)?.value === 'sim' ? 'sim' : 'nao';
    const options = $('[data-form-field-options]', row)?.value.trim() || '';
    const other = $('[data-form-field-other]', row)?.value === 'sim' ? 'sim' : 'nao';
    return label ? `${label}|${type}|${required}|${options}|${other}` : '';
  }).filter(Boolean).join('\n');

  const workflowText = $$('.workflow-builder-row').map((row) => {
    const task = $('[data-workflow-task]', row)?.value.trim() || '';
    const action = $('[data-workflow-action]', row)?.value.trim() || '';
    const responsible = $('[data-workflow-responsible]', row)?.value.trim() || '';
    const slaDays = $('[data-workflow-sla]', row)?.value.trim() || '';
    return task ? `${task}|${action || 'Aprovar'}|${responsible}|${slaDays}` : '';
  }).filter(Boolean).join('\n');

  form.elements.fieldsText.value = fieldsText;
  form.elements.workflowText.value = workflowText;
}

function renderFormsPanel() {
  if (!isCurrentUserAdmin() && state.activeFormsPanel === 'builder') {
    state.activeFormsPanel = 'request';
  }
  $$('[data-admin-only]').forEach((element) => {
    element.hidden = !isCurrentUserAdmin();
  });
  $$('[data-forms-panel]').forEach((element) => {
    const panel = element.dataset.formsPanel;
    const shouldShow = state.activeFormsPanel === 'builder'
      ? panel === 'builder'
      : state.activeFormsPanel === 'pending'
        ? panel === 'requests'
        : panel === 'request' || panel === 'requests';
    element.hidden = element.matches('[data-admin-only]') && !isCurrentUserAdmin() ? true : !shouldShow;
  });

  const select = $('#formRequestDefinitionSelect');
  if (select) {
    const previous = select.dataset.preferredDefinitionId || select.value;
    const activeDefinitions = activeFormDefinitions();
    select.value = activeDefinitions.some((definition) => definition.id === previous) ? previous : '';
    delete select.dataset.preferredDefinitionId;
  }

  renderFormRequestPicker();
  renderFormRequestFields();
  const requestSubmitButton = $('button[type="submit"]', $('#formRequestForm'));
  if (requestSubmitButton) requestSubmitButton.textContent = state.editing.formRequestId ? 'Enviar ajuste' : 'Enviar requisição';
  renderFormRequests();
  renderFormDefinitions();
  ensureFormBuilderRows();
}

function stageIndex(stage) {
  return state.stages.indexOf(stage);
}

function renderCandidateStageActions(candidate) {
  const current = stageIndex(candidate.stage);
  const previous = state.stages[current - 1];
  const next = state.stages[current + 1];
  if (!previous && !next) return '';

  return `
    <div class="candidate-movement-actions">
      <button class="ghost-action" type="button" data-open-candidate-stage-move="${candidate.id}">Mover</button>
      ${candidate.stage !== 'Reprovado' ? `<button class="danger-action" type="button" data-reject-opportunity-candidate="${candidate.id}">Reprovado</button>` : ''}
    </div>
  `;
}

function recordObservationCount(entityType, entityId) {
  return (state.recordObservations || []).filter((observation) => (
    observation.entityType === entityType && observation.entityId === entityId
  )).length;
}

function ensureRecordObservationModal() {
  let modal = $('#recordObservationModal');
  if (modal) return modal;

  modal = document.createElement('div');
  modal.id = 'recordObservationModal';
  modal.className = 'modal-backdrop hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.innerHTML = `
    <section class="modal-card">
      <div class="modal-heading">
        <div>
          <h2>Observações</h2>
          <span id="recordObservationSummary">Histórico do registro</span>
        </div>
        <button class="surface-window-control surface-close-button" type="button" data-close-record-observation aria-label="Fechar painel" title="Fechar"></button>
      </div>
      <div id="recordObservationList" class="observation-list"></div>
      <form id="recordObservationForm" class="form-grid" novalidate>
        <label class="full">Nova observação<textarea name="observation" rows="4" required></textarea></label>
        <button class="primary-action" type="submit">Salvar observação</button>
      </form>
    </section>
  `;
  document.body.appendChild(modal);

  modal.addEventListener('click', (event) => {
    if (event.target === modal || event.target.closest('[data-close-record-observation]')) {
      closeSurfaceDialog(modal);
    }
  });

  $('#recordObservationForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const target = state.recordObservationTarget;
    const form = event.currentTarget;
    const text = String(form.elements.observation.value || '').trim();
    if (!target?.entityType || !target?.entityId || !text) {
      toast('Informe a observação.');
      return;
    }

    try {
      const observation = await api('/api/record-observations', {
        method: 'POST',
        body: JSON.stringify({
          entityType: target.entityType,
          entityId: target.entityId,
          observation: text
        })
      });
      state.recordObservations.push(observation);
      form.reset();
      renderRecordObservationModal();
      updateRecordObservationButtons();
      toast('Observação salva.');
    } catch (error) {
      toast(error.message || 'Não foi possível salvar a observação.');
    }
  });

  return modal;
}

function renderRecordObservationModal() {
  const target = state.recordObservationTarget;
  const list = $('#recordObservationList');
  const summary = $('#recordObservationSummary');
  if (!target || !list) return;
  const rows = (state.recordObservations || [])
    .filter((observation) => observation.entityType === target.entityType && observation.entityId === target.entityId)
    .sort((first, second) => String(second.date || '').localeCompare(String(first.date || '')));

  if (summary) {
    summary.textContent = `${target.entityType} / ${target.entityId}`;
  }
  list.innerHTML = rows.length
    ? rows.map((observation) => `
      <article class="observation-item">
        <strong>${escapeHtml(observation.userName || observation.userEmail || 'Usuário')}</strong>
        <span>${escapeHtml(observation.date || observation.createdAt || '')}</span>
        <p>${escapeHtml(observation.observation || '')}</p>
      </article>
    `).join('')
    : '<p class="helper-text">Nenhuma observação registrada.</p>';
}

function openRecordObservationModal(config) {
  const entityId = state.editing[config.key] || '';
  if (!entityId) {
    toast('Carregue um registro antes de consultar observações.');
    return;
  }
  state.recordObservationTarget = {
    entityType: config.entityType,
    entityId
  };
  ensureRecordObservationModal();
  renderRecordObservationModal();
  openSurfaceDialog('#recordObservationModal');
}

function ensureRecordObservationButtons() {
  for (const config of recordObservationConfigs) {
    const form = $(config.form);
    if (!form || $(`[data-record-observation-key="${config.key}"]`, form)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-action';
    button.dataset.recordObservationKey = config.key;
    button.textContent = 'Observações';
    button.addEventListener('click', () => openRecordObservationModal(config));
    const actions = $('[data-record-observation-actions]', form) || form;
    actions.appendChild(button);
  }
}

function updateRecordObservationButtons() {
  for (const config of recordObservationConfigs) {
    const button = $(`${config.form} [data-record-observation-key="${config.key}"]`);
    if (!button) continue;
    const entityId = state.editing[config.key] || '';
    const count = entityId ? recordObservationCount(config.entityType, entityId) : 0;
    button.disabled = !entityId;
    button.textContent = count ? `Observações (${count})` : 'Observações';
  }
}

function dttReconciliationResultLabel(result) {
  return {
    divergence: 'Divergência',
    aligned: 'Já conciliada',
    unmatched: 'Não encontrada no sistema',
    ambiguous: 'Correspondência ambígua',
    'unknown-status': 'Status não reconhecido',
    'manual-review': 'Revisão manual obrigatória'
  }[result] || result || '-';
}

function ensureDttReconciliationModal() {
  let modal = $('#dttReconciliationModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'dttReconciliationModal';
  modal.className = 'modal-backdrop hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'dttReconciliationTitle');
  modal.innerHTML = `
    <section class="modal-card dtt-reconciliation-card">
      <div class="modal-heading">
        <div>
          <h2 id="dttReconciliationTitle">Conciliação de oportunidades DTT</h2>
          <span id="dttReconciliationFileName">Anexe a planilha para comparar os status.</span>
        </div>
        <button class="surface-window-control surface-close-button" type="button" data-close-dtt-reconciliation aria-label="Fechar painel" title="Fechar"></button>
      </div>
      <div id="dttReconciliationSummary" class="dtt-reconciliation-summary"></div>
      <div id="dttReconciliationResult" class="dtt-reconciliation-result" hidden></div>
      <div class="table-wrap dtt-reconciliation-table-wrap" data-horizontal-scroll>
        <table>
          <thead>
            <tr>
              <th><input id="dttReconciliationSelectAll" type="checkbox" aria-label="Selecionar todas as divergências"></th>
              <th>Aba / linha</th><th>Código DTT</th><th>Vaga na planilha</th><th>Oportunidade no sistema</th>
              <th>Status atual</th><th>Status DTT</th><th>Status a aplicar</th><th>Candidatos</th><th>Resultado</th>
            </tr>
          </thead>
          <tbody id="dttReconciliationTable"></tbody>
        </table>
      </div>
      <div class="candidate-stage-move-actions dtt-reconciliation-actions">
        <button class="secondary-action" type="button" data-close-dtt-reconciliation>Fechar</button>
        <button class="primary-action" id="applyDttReconciliation" type="button" disabled>Atualizar selecionadas</button>
      </div>
    </section>`;
  document.body.appendChild(modal);
  initPanelMaximizeControls();
  modal.addEventListener('click', (event) => {
    if (event.target === modal || event.target.closest('[data-close-dtt-reconciliation]')) {
      closeSurfaceDialog(modal);
      return;
    }
    const checkbox = event.target.closest('[data-dtt-reconciliation-key]');
    if (checkbox) {
      if (checkbox.checked) state.dttReconciliation.selectedKeys.add(checkbox.dataset.dttReconciliationKey);
      else state.dttReconciliation.selectedKeys.delete(checkbox.dataset.dttReconciliationKey);
      renderDttReconciliationModal();
    }
  });
  $('#dttReconciliationSelectAll', modal)?.addEventListener('change', (event) => {
    const eligible = state.dttReconciliation.rows.filter((row) => row.selectable && !state.dttReconciliation.appliedKeys.has(row.key));
    state.dttReconciliation.selectedKeys = event.target.checked
      ? new Set(eligible.map((row) => row.key))
      : new Set();
    renderDttReconciliationModal();
  });
  $('#applyDttReconciliation', modal)?.addEventListener('click', applySelectedDttReconciliation);
  return modal;
}

function renderDttReconciliationModal() {
  const modal = ensureDttReconciliationModal();
  const reconciliation = state.dttReconciliation;
  const summary = reconciliation.summary || {};
  $('#dttReconciliationFileName', modal).textContent = reconciliation.fileName || 'Anexe a planilha para comparar os status.';
  const summaryElement = $('#dttReconciliationSummary', modal);
  if (reconciliation.loading) {
    summaryElement.innerHTML = '<p><strong>Lendo todas as abas e conciliando as oportunidades...</strong></p>';
  } else if (reconciliation.error) {
    summaryElement.innerHTML = `<p class="form-error"><strong>${escapeHtml(reconciliation.error)}</strong></p>`;
  } else if (reconciliation.summary) {
    summaryElement.innerHTML = `
      <div><strong>${summary.divergences || 0}</strong><span>Divergências atualizáveis</span></div>
      <div><strong>${summary.aligned || 0}</strong><span>Já conciliadas</span></div>
      <div><strong>${summary.unmatched || 0}</strong><span>Não encontradas</span></div>
      <div><strong>${summary.ambiguous || 0}</strong><span>Ambíguas</span></div>
      <div><strong>${summary.manualReview || 0}</strong><span>Revisão manual</span></div>`;
  } else {
    summaryElement.innerHTML = '';
  }

  const resultElement = $('#dttReconciliationResult', modal);
  if (reconciliation.result) {
    const { updated = [], skipped = [], emailSummary = {} } = reconciliation.result;
    resultElement.hidden = false;
    resultElement.innerHTML = `<strong>Última aplicação:</strong> ${updated.length} oportunidade(s) atualizada(s); ${skipped.length} ignorada(s). E-mails: ${emailSummary.sent || 0} enviado(s), ${emailSummary.skipped || 0} sem envio e ${emailSummary.failed || 0} com falha.`;
  } else {
    resultElement.hidden = true;
    resultElement.textContent = '';
  }

  const visibleRows = reconciliation.rows
    .filter((row) => row.result !== 'aligned' || reconciliation.appliedKeys.has(row.key))
    .sort((first, second) => Number(second.selectable) - Number(first.selectable) || first.sheet.localeCompare(second.sheet) || first.rowNumber - second.rowNumber);
  $('#dttReconciliationTable', modal).innerHTML = reconciliation.loading
    ? '<tr><td colspan="10">Processando a planilha...</td></tr>'
    : visibleRows.length
      ? visibleRows.map((row) => {
        const applied = reconciliation.appliedKeys.has(row.key);
        const selectable = row.selectable && !applied;
        const checked = reconciliation.selectedKeys.has(row.key);
        return `<tr class="${row.result === 'divergence' && !applied ? 'dtt-reconciliation-divergence' : ''}">
          <td>${selectable ? `<input type="checkbox" data-dtt-reconciliation-key="${escapeHtml(row.key)}" ${checked ? 'checked' : ''} aria-label="Selecionar ${escapeHtml(row.opportunityName || row.name)}">` : applied ? '<span class="tag">Aplicada</span>' : '-'}</td>
          <td>${escapeHtml(row.sheet)} / ${row.rowNumber}</td>
          <td>${escapeHtml(row.code || '-')}</td>
          <td>${escapeHtml(row.name || '-')}</td>
          <td><strong>${escapeHtml(row.opportunityName || '-')}</strong><br><small>${escapeHtml(row.opportunityCode || '')}</small></td>
          <td>${escapeHtml(row.systemStatus || '-')}</td>
          <td>${escapeHtml(row.sourceStatus || '-')}</td>
          <td>${escapeHtml(row.proposedStatus || '-')}</td>
          <td>${row.linkedCandidateCount || 0}</td>
          <td>${applied ? 'Atualizada' : escapeHtml(dttReconciliationResultLabel(row.result))}</td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="10">Nenhuma divergência ou pendência encontrada.</td></tr>';

  const eligible = reconciliation.rows.filter((row) => row.selectable && !reconciliation.appliedKeys.has(row.key));
  const selectedEligible = eligible.filter((row) => reconciliation.selectedKeys.has(row.key));
  const selectAll = $('#dttReconciliationSelectAll', modal);
  selectAll.disabled = reconciliation.loading || eligible.length === 0;
  selectAll.checked = eligible.length > 0 && selectedEligible.length === eligible.length;
  selectAll.indeterminate = selectedEligible.length > 0 && selectedEligible.length < eligible.length;
  const applyButton = $('#applyDttReconciliation', modal);
  applyButton.disabled = reconciliation.loading || selectedEligible.length === 0;
  applyButton.textContent = selectedEligible.length ? `Atualizar selecionadas (${selectedEligible.length})` : 'Atualizar selecionadas';
  scheduleStickyHorizontalScrollbarRefresh();
}

async function previewDttReconciliation(file) {
  const modal = ensureDttReconciliationModal();
  state.dttReconciliation = {
    loading: true,
    error: '',
    batchId: '',
    fileName: file.name,
    summary: null,
    rows: [],
    selectedKeys: new Set(),
    appliedKeys: new Set(),
    result: null
  };
  openSurfaceDialog(modal);
  renderDttReconciliationModal();
  try {
    const preview = await api('/api/opportunities/dtt-reconciliation/preview', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'X-File-Name': encodeURIComponent(file.name)
      },
      body: file
    });
    Object.assign(state.dttReconciliation, {
      loading: false,
      batchId: preview.batchId,
      fileName: preview.fileName,
      summary: preview.summary,
      rows: preview.rows,
      selectedKeys: new Set(),
      appliedKeys: new Set()
    });
  } catch (error) {
    state.dttReconciliation.loading = false;
    state.dttReconciliation.error = error.message || 'Não foi possível conciliar a planilha DTT.';
  }
  renderDttReconciliationModal();
}

async function applySelectedDttReconciliation() {
  const reconciliation = state.dttReconciliation;
  const selectedRows = reconciliation.rows.filter((row) => reconciliation.selectedKeys.has(row.key) && !reconciliation.appliedKeys.has(row.key));
  if (!selectedRows.length) return;
  const linkedCandidates = selectedRows.reduce((sum, row) => sum + Number(row.linkedCandidateCount || 0), 0);
  const confirmed = window.confirm(`Confirma a atualização de ${selectedRows.length} oportunidade(s) conforme a planilha DTT? As vagas encerradas reprovarão os candidatos vinculados, registrarão as observações e poderão enviar até ${linkedCandidates} e-mail(s).`);
  if (!confirmed) return;
  const button = $('#applyDttReconciliation');
  button.disabled = true;
  button.textContent = 'Atualizando...';
  try {
    const result = await api('/api/opportunities/dtt-reconciliation/apply', {
      method: 'POST',
      body: JSON.stringify({
        batchId: reconciliation.batchId,
        selectedKeys: selectedRows.map((row) => row.key)
      })
    });
    reconciliation.result = result;
    for (const row of result.updated || []) {
      reconciliation.appliedKeys.add(row.key);
      reconciliation.selectedKeys.delete(row.key);
      const previewRow = reconciliation.rows.find((item) => item.key === row.key);
      if (previewRow) {
        previewRow.systemStatus = row.status;
        previewRow.selectable = false;
      }
    }
    for (const row of result.skipped || []) reconciliation.selectedKeys.delete(row.key);
    await refresh();
    renderDttReconciliationModal();
    toast(`${result.updated.length} oportunidade(s) atualizada(s). ${result.emailSummary.sent} e-mail(s) enviado(s).`);
  } catch (error) {
    reconciliation.error = error.message || 'Não foi possível aplicar a conciliação DTT.';
    renderDttReconciliationModal();
  }
}

function initDttReconciliationControls() {
  const button = $('#uploadDttReconciliation');
  const input = $('#dttReconciliationFile');
  if (!button || !input || button.dataset.bound) return;
  button.dataset.bound = 'true';
  button.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) void previewDttReconciliation(file);
  });
}

function render() {
  document.querySelectorAll('[data-local-intake]').forEach(el => { el.hidden = !state.localIntakeEnabled; });
  const intakeButton = document.getElementById('openIntake');
  if (intakeButton) intakeButton.onclick = () => showView('opportunityIntake');
  const runDttButton = document.getElementById('runDttIntake');
  if (runDttButton && !runDttButton.dataset.bound) {
    runDttButton.dataset.bound = 'true';
    runDttButton.onclick = async () => {
      if (runDttButton.disabled) return;
      runDttButton.disabled = true;
      runDttButton.textContent = 'Iniciando varredura...';
      try {
        await api('/api/intake/run', { method: 'POST' });
        toast('Varredura DTT iniciada. E-mails já processados e códigos repetidos não serão duplicados.');
        window.setTimeout(() => void refreshDttIntakeStatus(), 2500);
      } catch (error) {
        toast(error.message || 'Não foi possível iniciar a varredura DTT.');
      } finally {
        runDttButton.disabled = false;
        runDttButton.textContent = 'Varrer DTT agora';
      }
    };
    void refreshDttIntakeStatus();
  }
  initDttReconciliationControls();
  if ($('#dttReconciliationModal') && !$('#dttReconciliationModal').classList.contains('hidden')) {
    renderDttReconciliationModal();
  }
  applyRoleVisibility();
  renderFavoriteCards();
  renderFavoriteMaintenance();
  if (!$('#dashboard')?.classList.contains('dashboard-drill-active')) {
    renderLauncherDrill(state.activeLauncherNodeId);
  }
  renderOptions();
  renderDashboardFilters();
  renderFaturamentoChart();
  renderGrossMarginChart();
  renderMetrics();
  renderBars('stageBars', getDashboardCandidatesByStage(), 'candidateStage');
  renderBars('statusBars', getDashboardOpportunitiesByStatus(), 'opportunityStatus');
  renderAllocatedPie();
  renderAverageTable();
  renderClients();
  renderContactClients();
  renderFaturamento();
  renderOpportunityFilters();
  renderOpportunities();
  renderHuntingFilters();
  renderHuntings();
  renderCvSearchResults();
  renderCurriculums();
  renderCandidateFilters();
  renderCandidates();
  renderSelectedCandidates();
  renderAllocatedFilters();
  renderAllocateds();
  renderWorkHours();
  renderStatusReports();
  renderStatusReportManagement();
  renderStatusReportParameters();
  renderBillingReport();
  renderTaxReformSimulator();
  renderAllocationPriceResult();
  renderFinanceProjection();
  renderBusinessCalendar();
  renderRateCardFilters();
  renderRateCards();
  renderCandidatePoolFilters();
  renderCandidatePool();
  renderUsers();
  renderFormsPanel();
  ensureRecordObservationButtons();
  updateRecordObservationButtons();
  bindCurrencyInputs();
  initResizableTables();
  compactTableCells();
}

async function refreshDttIntakeStatus() {
  const status = document.getElementById('dttIntakeStatus');
  if (!status || !state.localIntakeEnabled || String(state.currentUser?.role || '').toLowerCase() !== 'admin') return;
  try {
    const result = await api('/api/intake/scheduler');
    const runtime = result.runtime || {};
    const finished = runtime.lastFinishedAt ? new Date(runtime.lastFinishedAt).toLocaleString('pt-BR') : 'ainda não executada';
    status.textContent = `Rotina: ${runtime.enabled ? runtime.status || 'ativa' : 'inativa'} · última execução: ${finished}${runtime.error ? ` · erro: ${runtime.error}` : ''}`;
  } catch (error) {
    status.textContent = error.message || 'Não foi possível consultar a rotina DTT.';
  }
}

function compactTableCells(root = document) {
  $$('.table-wrap tbody td', root).forEach((cell) => {
    if (cell.dataset.cellCompact === 'true') return;
    if ($('button, input, select, textarea, a.link-action', cell)) {
      cell.classList.add('table-cell-actions');
      cell.dataset.cellCompact = 'true';
      return;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'table-cell-clamp';
    while (cell.firstChild) {
      wrapper.appendChild(cell.firstChild);
    }
    cell.appendChild(wrapper);
    cell.dataset.cellCompact = 'true';
  });
}

function setNavGroupOpen(groupId, open) {
  const group = $(`[data-nav-group="${groupId}"]`);
  const toggle = $(`[data-nav-toggle="${groupId}"]`);
  const submenu = $(`[data-nav-submenu="${groupId}"]`);
  if (!group || !toggle || !submenu) return;

  group.classList.toggle('open', open);
  toggle.classList.toggle('active', open && $$('.nav-item.active', submenu).length > 0);
  toggle.setAttribute('aria-expanded', String(open));
  submenu.hidden = !open;
}

function syncNavGroups(viewId) {
  $$('[data-nav-group]').forEach((group) => {
    const groupId = group.dataset.navGroup;
    const hasActiveView = Boolean($(`.nav-item[data-view="${viewId}"]`, group));
    setNavGroupOpen(groupId, hasActiveView || group.classList.contains('open'));
  });
}

function setDashboardInsightsVisible(visible) {
  $('#dashboard')?.classList.toggle('dashboard-insights-active', visible);
  $('#dashboard')?.classList.toggle('dashboard-drill-active', visible);
}

function workspacePanel(viewId) {
  if (viewId === 'forms') return state.activeFormsPanel;
  if (viewId === 'billingReport') return state.activeBillingReportPanel;
  if (viewId === 'statusReports') return state.activeStatusReportPanel;
  if (viewId === 'crm') return state.activeCrmPanel;
  return '';
}

function rememberWorkspaceScreen(editor = false) {
  const viewId = state.activeView;
  if (!viewId) return;
  const last = state.navigationHistory.at(-1);
  if (editor && last?.editor && last.viewId === viewId) state.navigationHistory.pop();
  state.navigationHistory.push({
    viewId,
    editor,
    panel: workspacePanel(viewId),
    launcherNodeId: state.activeLauncherNodeId,
    dashboardDrill: viewId === 'dashboard' && $('#dashboard')?.classList.contains('dashboard-drill-active'),
    scrollY: window.scrollY,
    dashboardAnalyticsMetric: viewId === 'dashboard' && !$('#dashboardAnalyticsModal')?.classList.contains('hidden')
      ? state.dashboardAnalyticsMetric
      : ''
  });
  if (state.navigationHistory.length > 40) state.navigationHistory.shift();
}

function openWorkspaceEditor(record, loader, ...args) {
  if (!record) return;
  rememberWorkspaceScreen(true);
  return loader(record, ...args);
}

function clearWorkspaceEntry(viewId) {
  if (viewId === 'selectedCandidates') $('#selectedCandidateMessageForm')?.reset();
  if (viewId === 'workHours') {
    state.workHourFilter = { allocatedId: '', clientId: '', dateFrom: '', dateTo: '' };
    ['#workHourFilterAllocated', '#workHourFilterClient', '#workHourFilterDateFrom',
      '#workHourFilterDateTo', '#workHourCloseAllocatedSelect', '#workHourCloseMonth'].forEach((selector) => {
      if ($(selector)) $(selector).value = '';
    });
    clearWorkHourEditor('workHourForm');
  }
  if (viewId === 'billingReport') {
    state.billingReportFilter = { monthYear: '', clientId: '', allocatedId: '' };
    clearWorkHourEditor('billingEntryForm');
    $('#timesheetProjectForm')?.reset();
    $('#timesheetPeriodForm')?.reset();
    if ($('#timesheetCockpitMonth')) $('#timesheetCockpitMonth').value = '';
    if ($('#timesheetCockpitClient')) $('#timesheetCockpitClient').value = '';
  }
  if (viewId === 'statusReports') {
    clearStatusReportForm();
    state.statusReportPending = null;
    if ($('#statusReportSavedMonth')) $('#statusReportSavedMonth').value = '';
    clearStatusReportBatchLinks();
  }
  if (viewId === 'taxReformSimulator') {
    $('#taxReformSimulatorForm')?.reset();
    state.taxReformSimulation = null;
    renderTaxReformSimulator();
  }
}

function showView(viewId, options = {}) {
  if (viewId === 'opportunityIntake') {
    if (!state.localIntakeEnabled) { toast('Tela de solicitações DTT não disponível neste ambiente.'); return; }
    window.OpportunityIntake.mount();
  }
  if (!canAccessView(viewId)) {
    toast(isCurrentUserConsultant() ? 'Acesse os serviços disponíveis na sua tela inicial.' : 'Acesso restrito a administradores.');
    showView('dashboard', { skipHistory: true });
    return;
  }
  const changingScreen = state.activeView !== viewId || (options.panel && options.panel !== workspacePanel(viewId));
  if (!options.skipHistory && changingScreen) rememberWorkspaceScreen();
  if (state.activeView === 'curriculums' && viewId !== 'curriculums' && curriculumDetailLoad) {
    cancelCurriculumDetailLoad();
    state.curriculumActiveTab = 'list';
    renderCurriculumTabs();
  }
  if (options.panel) {
    if (viewId === 'forms') state.activeFormsPanel = options.panel;
    if (viewId === 'billingReport') state.activeBillingReportPanel = options.panel;
    if (viewId === 'statusReports') state.activeStatusReportPanel = options.panel;
    if (viewId === 'crm') state.activeCrmPanel = options.panel;
  }
  state.activeView = viewId;
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === viewId));
  $$('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.view === viewId));
  syncNavGroups(viewId);
  if (viewId === 'dashboard') setDashboardInsightsVisible(false);
  document.body.classList.toggle('home-view-active', viewId === 'dashboard');
  document.body.classList.toggle('module-view-active', viewId !== 'dashboard');
  $('#viewTitle').textContent = viewTitles[viewId] || 'Gestão do Negócio Alcateia';
  if (changingScreen && !options.restoreEntry) clearWorkspaceEntry(viewId);
  if (viewId === 'forms') renderFormsPanel();
  if (viewId === 'billingReport') renderBillingReport();
  if (viewId === 'statusReports') renderStatusReports();
  if (viewId === 'statusReportManagement') renderStatusReportManagement();
  if (viewId === 'statusReportParameters') renderStatusReportParameters();
  window.setTimeout(() => maximizeActiveViewPrimaryPanel(viewId), 0);
  window.scrollTo({ top: Number(options.restoreScrollY || 0), behavior: options.restoreScrollY ? 'auto' : 'smooth' });

  if (viewId === 'crm') {
    if (!crmWorkspace) {
      toast('Não foi possível carregar o CRM. Atualize a página.');
      return Promise.resolve(false);
    }
    return crmWorkspace.open(state.activeCrmPanel).then((ready) => {
      if (ready && state.activeView === 'crm' && options.restoreScrollY) window.scrollTo({ top: options.restoreScrollY });
      return ready;
    });
  }

  if (loadedWorkspaceViews.has(viewId) || !session.token) {
    if (viewId === 'curriculums') pollInboxProcessing();
    return Promise.resolve(true);
  }
  const view = document.getElementById(viewId);
  const token = session.token;
  view?.setAttribute('aria-busy', 'true');
  return loadWorkspaceView(viewId).then((loaded) => {
    if (loaded && state.activeView === viewId) {
      render();
      if (viewId === 'curriculums') pollInboxProcessing();
      if (options.restoreScrollY) window.scrollTo({ top: options.restoreScrollY, behavior: 'auto' });
    }
    return session.token === token && loadedWorkspaceViews.has(viewId);
  }).catch((error) => {
    if (session.token === token && state.activeView === viewId) toast(error.message);
    return false;
  }).finally(() => {
    if (!workspaceRequests.has(viewId)) view?.removeAttribute('aria-busy');
  });
}

async function goBackOneScreen() {
  const requestBackButton = state.activeView === 'forms' && $('#formRequestBackButton');
  if (requestBackButton && requestBackButton.getClientRects().length) {
    requestBackButton.click();
    return;
  }
  if (state.activeView === 'curriculums' && state.curriculumActiveTab === 'detail' && !state.cvReturnContext) {
    openCurriculumTab('list');
    return;
  }
  const previous = state.navigationHistory.pop();
  if (!previous) {
    showView('dashboard', { skipHistory: true });
    renderLauncherDrill(state.launcherReturnNodeId || launcherRootId);
    return;
  }
  if (state.activeView === 'curriculums') state.cvReturnContext = null;
  if (state.activeView === 'statusReports' && (previous.editor || previous.viewId !== 'statusReports')) clearStatusReportForm();
  const restored = await showView(previous.viewId, {
    skipHistory: true, restoreEntry: true, restoreScrollY: previous.scrollY, panel: previous.panel
  });
  if (restored && state.activeView === 'dashboard') {
    renderLauncherDrill(previous.launcherNodeId);
    if (previous.dashboardDrill) openDashboardDrill({ scroll: false });
    if (previous.dashboardAnalyticsMetric) openDashboardAnalytics(previous.dashboardAnalyticsMetric);
  }
}

function setSubmitLabel(form, label) {
  const button = $('button[type="submit"]', form);
  if (button) button.textContent = label;
}

function setSubmitButtonBusy(button, busyLabel) {
  if (!button) return '';
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = busyLabel;
  button.setAttribute('aria-busy', 'true');
  return originalText;
}

function restoreSubmitButton(button, label) {
  if (!button) return;
  button.disabled = false;
  button.textContent = label;
  button.removeAttribute('aria-busy');
}

function setFieldValue(form, name, value) {
  const field = form.elements.namedItem(name);
  if (!field) return;

  if (field.type === 'checkbox') {
    field.checked = Boolean(value);
    return;
  }

  field.value = field.classList?.contains('currency-input')
    ? formatCurrencyInput(value)
    : value ?? '';
}

function fillForm(selector, values, submitLabel) {
  const form = $(selector);

  if (!form) {
    toast(`Formulario nao encontrado: ${selector}`);
    return;
  }

  Object.entries(values).forEach(([name, value]) => setFieldValue(form, name, value));
  setSubmitLabel(form, submitLabel);

  if (!form.closest('.modal-backdrop')) {
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function clearEditing(form, key, submitLabel) {
  if (key) {
    state.editing[key] = '';
  }

  if (form) {
    form.reset();
    if (form.id === 'allocatedForm') window.updateAllocatedRecordActions?.();
    if (form.id === 'opportunityForm' && form.elements.opportunityCode) {
      form.elements.opportunityCode.readOnly = true;
      $$('[data-opportunity-edit-action]', form).forEach((button) => button.setAttribute('hidden', ''));
      updateOpportunityClaimButton();
    }
    setSubmitLabel(form, submitLabel);
  }
}

function loadClientForEdit(client) {
  state.editing.clientId = client.id;
  state.editing.contactClientId = '';
  state.clientListFilter = client.id;
  const listFilter = $('#clientListFilter');
  if (listFilter) listFilter.value = client.id;
  const reportSelect = $('#clientOrgChartSelect');
  if (reportSelect) reportSelect.value = client.id;
  updateClientManagerContactOptions(client.managerContactId || '');
  fillForm('#clientForm', {
    customerName: client.customerName,
    primaryContactName: client.primaryContactName,
    primaryContactEmail: client.primaryContactEmail,
    primaryContactPhone: client.primaryContactPhone,
    managerContactId: client.managerContactId || '',
    usesTimesheet: client.usesTimesheet ? 'true' : '',
    timesheetMode: client.timesheetMode || '',
    observation: client.observation
  }, 'Atualizar cliente');
  syncClientTimesheetModeField();
  closeContactClientModal();
  renderContactClients();
  renderClientOrgChartReport(client.id);
  toast('Cliente carregado para atualização.');
}

function loadContactClientForEdit(contact) {
  openContactClientModal(contact);
  toast('Contato carregado para atualização.');
}

function updateFaturamentoGrossMarginInput() {
  const form = $('#faturamentoForm');
  if (!form) return;
  const resultInput = form.elements.result;
  const realizedInput = form.elements.realized;
  const grossMarginInput = form.elements.grossMargin;
  if (!grossMarginInput) return;
  grossMarginInput.value = String(calculateGrossMarginPercent(resultInput?.value || 0, realizedInput?.value || 0));
}

function loadFaturamentoForEdit(item) {
  state.editing.faturamentoId = item.id;
  fillForm('#faturamentoForm', {
    monthYear: item.monthYear,
    forecast: item.forecast,
    realized: item.realized,
    accumulatedGrowth: item.accumulatedGrowth,
    accumulatedRealized: item.accumulatedRealized,
    result: item.result,
    grossMargin: item.grossMargin
  }, 'Atualizar faturamento');
  updateFaturamentoGrossMarginInput();
  toast('Faturamento carregado para atualização.');
}

function loadOpportunityForEdit(opportunity) {
  state.editing.opportunityId = opportunity.id;
  fillForm('#opportunityForm', {
    opportunity: opportunity.opportunity,
    opportunityCode: opportunity.opportunityCode,
    clientOpportunityCode: opportunity.clientOpportunityCode || '',
    clientId: opportunity.clientId,
    contactClientId: opportunity.contactClientId || '',
    status: opportunity.status,
    openingDate: opportunity.openingDate,
    closingDate: opportunity.closingDate,
    model: opportunity.model,
    contractType: opportunity.contractType || '',
    workModel: opportunity.workModel || '',
    owner: opportunity.owner,
    quantity: opportunity.quantity,
    closedQuantity: opportunity.closedQuantity,
    contractValue: opportunity.contractValue,
    jobDescription: opportunity.jobDescription || '',
    observation: opportunity.observation
  }, 'Atualizar oportunidade');
  $('#opportunityForm input[name="opportunityCode"]').readOnly = true;
  updateOpportunityContactOptions(opportunity.contactClientId || '');
  $$('[data-opportunity-edit-action]', $('#opportunityForm')).forEach((button) => button.removeAttribute('hidden'));
  updateOpportunityClaimButton(opportunity);
  toast('Oportunidade carregada para atualização.');
}

async function loadCvFilterForEdit(filter, options = {}) {
  state.editing.cvFilterId = filter.id;
  fillForm('#cvFilterForm', {
    opportunityId: filter.opportunityId,
    coreSkill: filter.coreSkill || '',
    technicalSkills: filter.technicalSkills || '',
    desirableSkills: filter.desirableSkills || '',
    searchApinfo: false,
    searchLinkedin: false,
    searchAlcateia: true,
    state: filter.state,
    englishLevel: filter.englishLevel,
    matchPercent: filter.matchPercent
  }, 'Atualizar filtro');
  await populateCityOptions(filter.state, filter.city);
  renderCvSearchResults();
  if (!options.silent) {
    toast('Filtro de CV carregado para atualização.');
  }
}

function loadCandidateForEdit(candidate) {
  const curriculum = findCurriculumForCandidate(candidate);
  const curriculumId = curriculumIdentifier(curriculum) || candidate.curriculumId || '';
  state.editing.candidateId = candidate.id;
  fillForm('#candidateForm', {
    name: candidate.name,
    curriculumDisplay: candidateCurriculumDisplay(curriculum, candidate.curriculumControlId || candidate.curriculumId),
    curriculumId,
    opportunityId: candidate.opportunityId,
    stage: candidate.stage,
    aderencia: candidate.aderencia,
    hourlyRate: candidate.hourlyRate,
    observation: candidate.observation,
    approved: candidate.approved
  }, 'Atualizar candidato');
  const observationsButton = $('#candidateFormObservationsButton');
  if (observationsButton) {
    observationsButton.disabled = !curriculumId;
    observationsButton.dataset.openCurriculumObservations = curriculumId;
    observationsButton.textContent = curriculumId && curriculumObservationCount(curriculumId)
      ? `Observações (${curriculumObservationCount(curriculumId)})`
      : 'Observações';
  }
  const historyRows = candidateMovementHistory(candidate);
  if (historyRows.length) {
    window.alert(`Histórico do candidato:\n${historyRows.map(formatCandidateMovementAlert).join('\n')}`);
  }
  toast('Candidato carregado para atualização.');
}

function loadAllocatedForEdit(allocated) {
  state.editing.allocatedId = allocated.id;
  fillForm('#allocatedForm', {
    externalId: allocated.externalId,
    code: allocated.code,
    consultant: allocated.consultant,
    skill: allocated.skill,
    clientId: allocated.clientId,
    hourlyRate: allocated.hourlyRate,
    saleHourlyRate: allocated.saleHourlyRate,
    monthlyHours: allocated.monthlyHours,
    phone: allocated.phone,
    consultantEmail: allocated.consultantEmail,
    startDate: allocated.startDate,
    active: allocated.active,
    endDate: allocated.endDate,
    manager: allocated.manager,
    managerEmail: allocated.managerEmail,
    managerPhone: allocated.managerPhone
  }, 'Atualizar alocado');
  window.updateAllocatedRecordActions?.();
  toast('Alocado carregado para atualização.');
}

function loadRateCardForEdit(rateCard) {
  state.editing.rateCardId = rateCard.id;
  fillForm('#rateCardForm', {
    skill: rateCard.skill,
    rate: rateCard.rate,
    maximum: rateCard.maximum,
    active: rateCard.active,
    clientId: rateCard.clientId
  }, 'Atualizar Rate Card');
  syncRateCardMaximum();
  toast('Rate Card carregado para atualização.');
}

function loadCandidatePoolForEdit(item) {
  state.editing.candidatePoolId = item.id;
  const values = {
    clientId: item.clientId,
    candidateName: item.candidateName,
    profile: item.profile,
    hourlyRate: item.hourlyRate,
    agreementDate: item.agreementDate,
    status: candidatePoolStatus(item)
  };
  for (const [field] of candidatePoolSkillFields()) {
    values[field] = Boolean(item[field]);
  }
  fillForm('#candidatePoolForm', values, 'Atualizar candidato');
  toast('Candidato do bolsão carregado para atualização.');
}

function loadHuntingForEdit(opportunity, candidate = null) {
  state.editing.huntingId = opportunity.id;
  fillForm('#huntingForm', {
    candidateId: candidate?.id || '',
    candidateName: candidate?.name || '',
    profile: opportunity.opportunity,
    startDate: opportunity.openingDate,
    clientId: opportunity.clientId,
    salary: candidate?.hourlyRate ?? 0,
    revenue: opportunity.contractValue,
    source: candidate?.source || opportunity.source || '',
    approved: candidate?.approved || false,
    approvalDate: candidate?.approvalDate || candidate?.approvedAt?.slice?.(0, 10) || ''
  }, 'Atualizar hunting');
  toast('Hunting carregado para atualização.');
}

function closeCandidateSelectModal() {
  const modal = $('#candidateSelectModal');
  const form = $('#candidateSelectForm');
  state.editing.selectingCandidateId = '';
  if (modal) closeSurfaceDialog(modal);
  form?.reset();
}

async function openCandidateSelectModal(candidate) {
  const modal = $('#candidateSelectModal');
  const form = $('#candidateSelectForm');
  if (!modal || !form) return;

  state.editing.selectingCandidateId = candidate.id;
  const token = session.token;
  const view = state.activeView;
  let curriculum = state.curriculums.find((item) => curriculumIdentifier(item) === candidate.curriculumId);
  if (candidate.curriculumId) {
    try {
      curriculum = await api(`/api/curriculums/${encodeURIComponent(candidate.curriculumId)}`);
    } catch (error) {
      if (session.token === token && state.activeView === view && state.editing.selectingCandidateId === candidate.id) {
        toast(error.message);
      }
    }
  }
  if (session.token !== token || state.activeView !== view || state.editing.selectingCandidateId !== candidate.id) return;
  const opportunity = state.opportunities.find((item) => item.id === candidate.opportunityId);
  $('#candidateSelectSummary').textContent = `Candidato: ${candidate.name}. Complete os campos para criar o alocado.`;
  fillForm('#candidateSelectForm', {
    externalId: '',
    code: allocatedCodeFromCandidate(candidate),
    consultant: candidate.name,
    skill: curriculum?.skills || candidate.observation,
    clientId: opportunity?.clientId || '',
    hourlyRate: candidate.hourlyRate,
    phone: curriculum?.telefone || '',
    consultantEmail: curriculum?.email || '',
    startDate: new Date().toISOString().slice(0, 10),
    active: true,
    endDate: '',
    manager: '',
    managerEmail: '',
    managerPhone: ''
  }, 'Criar alocado');
  openSurfaceDialog(modal);
}

function candidateStageMoveOptions(candidate) {
  const current = stageIndex(candidate.stage);
  return {
    previous: state.stages[current - 1] || '',
    next: state.stages[current + 1] || ''
  };
}

function ensureCandidateStageMoveModal() {
  let modal = $('#candidateStageMoveModal');
  if (modal) return modal;

  modal = document.createElement('section');
  modal.id = 'candidateStageMoveModal';
  modal.className = 'modal hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'candidateStageMoveTitle');
  modal.innerHTML = `
    <div class="modal-card candidate-stage-move-card">
      <div class="modal-heading">
        <div>
          <h2 id="candidateStageMoveTitle">Mover candidato</h2>
          <span id="candidateStageMoveSummary"></span>
        </div>
        <button class="ghost-action" type="button" data-close-candidate-stage-move aria-label="Fechar">×</button>
      </div>
      <div class="candidate-stage-move-actions">
        <button class="ghost-action" type="button" data-candidate-stage-direction="previous"></button>
        <button class="primary-action compact-action" type="button" data-candidate-stage-direction="next"></button>
        <button class="ghost-action" type="button" data-close-candidate-stage-move>Cancelar</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  initPanelMaximizeControls();
  return modal;
}

function closeCandidateStageMoveModal() {
  state.editing.movingCandidateId = '';
  closeSurfaceDialog('#candidateStageMoveModal');
}

function openCandidateStageMoveModal(candidate) {
  const modal = ensureCandidateStageMoveModal();
  const summary = $('#candidateStageMoveSummary', modal);
  const previousButton = $('[data-candidate-stage-direction="previous"]', modal);
  const nextButton = $('[data-candidate-stage-direction="next"]', modal);
  const { previous, next } = candidateStageMoveOptions(candidate);

  state.editing.movingCandidateId = candidate.id;
  if (summary) {
    summary.textContent = `${candidate.name || 'Candidato'} está em ${candidate.stage || '-'}.`;
  }

  if (previousButton) {
    previousButton.hidden = !previous;
    previousButton.textContent = previous ? `Voltar para ${previous}` : '';
    previousButton.dataset.stage = previous;
  }

  if (nextButton) {
    nextButton.hidden = !next;
    nextButton.textContent = next ? `Avançar para ${next}` : '';
    nextButton.dataset.stage = next;
  }

  openSurfaceDialog(modal);
}

async function moveCandidateToStage(candidateId, stage) {
  if (!candidateId || !stage) return;

  const savedCandidate = await api(`/api/candidates/${candidateId}`, {
    method: 'PATCH',
    body: JSON.stringify({ stage })
  });
  upsertStateItem('candidates', savedCandidate);
  closeCandidateStageMoveModal();
  toast(candidateMovementFeedback(savedCandidate, `Candidato movido para ${stage}.`));
  render();
  if (state.editing.viewingOpportunityCandidatesId) {
    renderOpportunityCandidatesModal(state.editing.viewingOpportunityCandidatesId);
  }
}

function loadUserForEdit(user) {
  state.editing.userId = user.id;
  fillForm('#userForm', {
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active === false ? 'false' : 'true',
    emailSignature: user.emailSignature || ''
  }, 'Atualizar usuário');
  toast('Usuário carregado para atualização.');
}

function getSurfaceMaximizeButton(surface) {
  return $('[data-panel-maximize]', surface);
}

function getSurfaceMinimizeButton(surface) {
  return $('[data-panel-minimize]', surface);
}

function updateSurfaceMaximizeButton(surface, isMaximized) {
  const button = getSurfaceMaximizeButton(surface);
  if (!button) return;
  button.textContent = '';
  button.dataset.windowState = isMaximized ? 'restore' : 'maximize';
  button.title = isMaximized ? 'Restaurar' : 'Maximizar';
  button.setAttribute('aria-label', isMaximized ? 'Restaurar painel' : 'Maximizar painel');
}

function updateSurfaceMinimizeButton(surface, isMinimized) {
  const button = getSurfaceMinimizeButton(surface);
  if (!button) return;
  button.textContent = '';
  button.dataset.windowState = isMinimized ? 'open' : 'minimize';
  button.title = isMinimized ? 'Abrir' : 'Minimizar';
  button.setAttribute('aria-label', isMinimized ? 'Abrir painel' : 'Minimizar painel');
}

function setSurfaceMinimized(surface, isMinimized) {
  if (!surface) return;
  if (isMinimized) {
    surface.classList.remove('panel-maximized');
    updateSurfaceMaximizeButton(surface, false);
  }
  surface.classList.toggle('surface-minimized', isMinimized);
  updateSurfaceMinimizeButton(surface, isMinimized);
  document.body.classList.toggle('panel-is-maximized', Boolean($('.panel-maximized')));
}

function setSurfaceMaximized(surface, isMaximized) {
  if (!surface) return;
  if (isMaximized) {
    surface.classList.remove('surface-minimized');
    updateSurfaceMinimizeButton(surface, false);
  }
  surface.classList.toggle('panel-maximized', isMaximized);
  updateSurfaceMaximizeButton(surface, isMaximized);
  document.body.classList.toggle('panel-is-maximized', Boolean($('.panel-maximized')));
}

function promoteSurfaceDialog(dialog) {
  if (!dialog) return;

  dialog.style.removeProperty('z-index');
  const baseZIndex = Number.parseInt(window.getComputedStyle(dialog).zIndex, 10) || 40;
  const topVisibleZIndex = $$('.modal:not(.hidden), .modal-backdrop:not(.hidden)')
    .filter((surfaceDialog) => surfaceDialog !== dialog)
    .reduce((highest, surfaceDialog) => {
      const zIndex = Number.parseInt(window.getComputedStyle(surfaceDialog).zIndex, 10);
      return Number.isFinite(zIndex) ? Math.max(highest, zIndex) : highest;
    }, baseZIndex - 1);

  dialog.style.zIndex = String(Math.max(baseZIndex, topVisibleZIndex + 1));
}

function openSurfaceDialog(dialogOrSelector) {
  const dialog = typeof dialogOrSelector === 'string' ? $(dialogOrSelector) : dialogOrSelector;
  if (!dialog) return;

  promoteSurfaceDialog(dialog);
  dialog.classList.remove('hidden');
  initPanelMaximizeControls();
  $$('.modal-panel, .modal-card', dialog).forEach((surface) => setSurfaceMaximized(surface, true));
  document.body.classList.toggle('panel-is-maximized', Boolean($('.panel-maximized')));
}

function maximizeActiveViewPrimaryPanel(viewId) {
  if (viewId === 'dashboard') return;
  const view = $(`.view#${CSS.escape(viewId)}`);
  if (!view) return;
  $$('.panel.panel-maximized').forEach((panel) => setSurfaceMaximized(panel, false));
  $$('.panel.surface-minimized').forEach((panel) => setSurfaceMinimized(panel, false));
  document.body.classList.toggle('panel-is-maximized', Boolean($('.modal-panel.panel-maximized, .modal-card.panel-maximized')));
}

function closeSurfaceDialog(dialogOrSelector) {
  const dialog = typeof dialogOrSelector === 'string' ? $(dialogOrSelector) : dialogOrSelector;
  if (!dialog) return;
  $$('.panel-maximized', dialog).forEach((surface) => setSurfaceMaximized(surface, false));
  $$('.surface-minimized', dialog).forEach((surface) => setSurfaceMinimized(surface, false));
  dialog.classList.add('hidden');
  dialog.style.removeProperty('z-index');
  document.body.classList.toggle('panel-is-maximized', Boolean($('.panel-maximized')));
}

function isSurfaceCloseControl(element) {
  if (!element || element.tagName !== 'BUTTON') return false;
  const attributes = Array.from(element.attributes || []);
  return element.id === 'closeCandidateSelectModal'
    || element.getAttribute('aria-label') === 'Fechar'
    || attributes.some((attribute) => attribute.name.startsWith('data-close-') || attribute.name === 'data-surface-collapse-close');
}

function surfaceHeadingActions(heading) {
  let actions = Array.from(heading.children)
    .find((child) => child.classList?.contains('surface-heading-actions'));
  if (actions) return actions;

  actions = document.createElement('div');
  actions.className = 'surface-heading-actions';
  heading.append(actions);
  return actions;
}

function standardizeSurfaceCloseButton(surface, heading, actions) {
  const isModalSurface = surface.classList.contains('modal-panel') || surface.classList.contains('modal-card');

  const closeButton = Array.from(heading.querySelectorAll('button')).find(isSurfaceCloseControl);
  if (!closeButton) return;

  closeButton.classList.remove('ghost-action', 'primary-action');
  closeButton.classList.add('surface-window-control', 'surface-close-button');
  closeButton.textContent = '';
  closeButton.title = isModalSurface ? 'Fechar' : 'Recolher';
  closeButton.setAttribute('aria-label', isModalSurface ? 'Fechar painel' : 'Recolher painel');
  actions.append(closeButton);
}

function removeLegacySurfaceWindowControls(surface) {
  $$('[data-panel-minimize], [data-panel-maximize], [data-surface-collapse-close]', surface)
    .forEach((button) => button.remove());
}

function ensurePanelReturnButton(surface, heading, actions) {
  const view = surface.closest('.view');
  if (!view || view.id === 'dashboard') return;
  if ($('#formRequestBackButton', heading)) return;

  let button = $('[data-panel-return]', heading);
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.dataset.panelReturn = 'true';
    button.textContent = 'Voltar';
    button.addEventListener('click', returnToPreviousLauncherMenu);
  }

  button.className = 'secondary-action panel-return-button';
  actions.append(button);
}

function initPanelMaximizeControls() {
  $$('.panel, .modal-panel, .modal-card').forEach((surface) => {
    const heading = $('.panel-heading, .modal-heading', surface);
    if (!heading) return;

    const actions = surfaceHeadingActions(heading);
    actions.classList.remove('surface-window-actions');
    removeLegacySurfaceWindowControls(surface);

    const isModalSurface = surface.classList.contains('modal-panel') || surface.classList.contains('modal-card');
    if (isModalSurface) {
      standardizeSurfaceCloseButton(surface, heading, actions);
      return;
    }

    ensurePanelReturnButton(surface, heading, actions);
  });
}

function initSurfaceControlsObserver() {
  const observer = new MutationObserver((mutations) => {
    if (!mutations.some((mutation) => Array.from(mutation.addedNodes || []).some((node) => (
      node.nodeType === Node.ELEMENT_NODE
      && (
        node.matches?.('.panel, .modal-panel, .modal-card')
        || node.querySelector?.('.panel, .modal-panel, .modal-card')
      )
    )))) {
      return;
    }

    initPanelMaximizeControls();
    initResizableTables();
  });

  observer.observe(document.body, { childList: true, subtree: true });
}

function tableColumnStorageKey(table, columnIndex) {
  const view = table.closest('.view')?.id || 'global';
  const surface = table.closest('.panel, .modal-panel, .modal-card');
  const panelTitle = surface?.querySelector('.panel-heading h2, .modal-heading h2')?.textContent?.trim() || 'panel';
  const headerText = table.tHead?.rows?.[0]?.cells?.[columnIndex]?.textContent?.trim() || columnIndex;
  return `talentos_table_col_${view}_${panelTitle}_${columnIndex}_${headerText}`;
}

function applyTableColumnWidth(table, columnIndex, width) {
  if (!table || !Number.isFinite(width) || width < 48) return;
  let colgroup = $('colgroup', table);
  if (!colgroup) {
    colgroup = document.createElement('colgroup');
    const columnCount = table.tHead?.rows?.[0]?.cells?.length || table.rows?.[0]?.cells?.length || 0;
    Array.from({ length: columnCount }).forEach(() => colgroup.appendChild(document.createElement('col')));
    table.prepend(colgroup);
  }
  const column = colgroup.children[columnIndex];
  if (column) column.style.width = `${Math.round(width)}px`;
  table.style.tableLayout = 'fixed';
}

function initResizableTables(root = document) {
  $$('table', root).forEach((table) => {
    if (table.dataset.resizableColumns === 'true') return;
    const headerRow = table.tHead?.rows?.[0];
    if (!headerRow) return;
    table.dataset.resizableColumns = 'true';
    table.classList.add('resizable-table');

    Array.from(headerRow.cells).forEach((cell, columnIndex) => {
      const savedWidth = Number(readStorage(tableColumnStorageKey(table, columnIndex)));
      if (savedWidth) applyTableColumnWidth(table, columnIndex, savedWidth);
      if ($('.column-resize-handle', cell)) return;

      const handle = document.createElement('span');
      handle.className = 'column-resize-handle';
      handle.setAttribute('aria-hidden', 'true');
      cell.appendChild(handle);

      handle.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const startX = event.clientX;
        const startWidth = cell.getBoundingClientRect().width;
        handle.setPointerCapture?.(event.pointerId);
        document.body.classList.add('is-resizing-table-column');

        const onPointerMove = (moveEvent) => {
          const nextWidth = Math.max(48, startWidth + moveEvent.clientX - startX);
          applyTableColumnWidth(table, columnIndex, nextWidth);
        };
        const onPointerUp = () => {
          document.removeEventListener('pointermove', onPointerMove);
          document.removeEventListener('pointerup', onPointerUp);
          document.body.classList.remove('is-resizing-table-column');
          const width = table.querySelector(`colgroup col:nth-child(${columnIndex + 1})`)?.style.width || '';
          writeStorage(tableColumnStorageKey(table, columnIndex), width.replace('px', ''));
        };

        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', onPointerUp, { once: true });
      });
    });
  });
}

const horizontalScrollContainerSelector = [
  '.table-wrap',
  '.intake-comparison',
  '.client-org-report',
  '.allocation-forecast-strip',
  '.status-report-one-page',
  '[data-horizontal-scroll]'
].join(', ');

const stickyHorizontalScrollbarState = {
  bar: null,
  track: null,
  thumb: null,
  target: null,
  targets: [],
  pointerId: null,
  dragStartX: 0,
  dragStartScrollLeft: 0,
  updateScheduled: false,
  refreshScheduled: false,
  resizeObserver: null,
  mutationObserver: null
};

function isHorizontalScrollContainer(element) {
  if (!(element instanceof Element)) return false;
  if (element.closest('.sticky-horizontal-scrollbar')) return false;
  if (element.matches(horizontalScrollContainerSelector)) return true;
  const style = window.getComputedStyle(element);
  return style.overflowX === 'auto' || style.overflowX === 'scroll';
}

function horizontalScrollContainerIsVisible(element) {
  if (!element?.isConnected || element.hidden || element.closest('[hidden], .hidden')) return false;
  const style = window.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = element.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 20) return false;
  if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) return false;
  return element.scrollWidth > element.clientWidth + 2;
}

function stickyHorizontalScrollbarPriority(element) {
  if (element.matches('.table-wrap, .intake-comparison')) return 5;
  if (element.matches('.client-org-report, .allocation-forecast-strip, .status-report-one-page, [data-horizontal-scroll]')) return 4;
  if (element.matches('.modal-card, .modal-panel')) return 2;
  if (element.matches('.panel, .view')) return 1;
  return 3;
}

function stickyHorizontalScrollbarVisibleLayer() {
  return $$('.modal:not(.hidden), .modal-backdrop:not(.hidden)')
    .filter((element) => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    })
    .at(-1) || null;
}

function chooseStickyHorizontalScrollbarTarget() {
  let candidates = stickyHorizontalScrollbarState.targets.filter(horizontalScrollContainerIsVisible);
  const visibleLayer = stickyHorizontalScrollbarVisibleLayer();
  if (visibleLayer) candidates = candidates.filter((element) => visibleLayer.contains(element));
  if (!candidates.length) return null;
  if (candidates.includes(stickyHorizontalScrollbarState.target)) return stickyHorizontalScrollbarState.target;

  return candidates.sort((first, second) => {
    const firstRect = first.getBoundingClientRect();
    const secondRect = second.getBoundingClientRect();
    const firstArea = Math.max(0, Math.min(firstRect.bottom, window.innerHeight) - Math.max(firstRect.top, 0))
      * Math.max(0, Math.min(firstRect.right, window.innerWidth) - Math.max(firstRect.left, 0));
    const secondArea = Math.max(0, Math.min(secondRect.bottom, window.innerHeight) - Math.max(secondRect.top, 0))
      * Math.max(0, Math.min(secondRect.right, window.innerWidth) - Math.max(secondRect.left, 0));
    return stickyHorizontalScrollbarPriority(second) - stickyHorizontalScrollbarPriority(first)
      || secondArea - firstArea;
  })[0];
}

function ensureStickyHorizontalScrollbar() {
  if (stickyHorizontalScrollbarState.bar) return stickyHorizontalScrollbarState.bar;
  const bar = document.createElement('div');
  bar.className = 'sticky-horizontal-scrollbar';
  bar.hidden = true;
  bar.setAttribute('aria-hidden', 'true');
  bar.innerHTML = '<div class="sticky-horizontal-scrollbar-track" role="scrollbar" aria-orientation="horizontal" aria-label="Rolagem horizontal do formulário visível" aria-valuemin="0" tabindex="0"><div class="sticky-horizontal-scrollbar-thumb"></div></div>';
  document.body.appendChild(bar);

  stickyHorizontalScrollbarState.bar = bar;
  stickyHorizontalScrollbarState.track = $('.sticky-horizontal-scrollbar-track', bar);
  stickyHorizontalScrollbarState.thumb = $('.sticky-horizontal-scrollbar-thumb', bar);

  const scrollTargetTo = (value) => {
    const target = stickyHorizontalScrollbarState.target;
    if (!target) return;
    const maximum = Math.max(0, target.scrollWidth - target.clientWidth);
    target.scrollLeft = Math.max(0, Math.min(maximum, Number(value) || 0));
    updateStickyHorizontalScrollbarThumb();
  };

  stickyHorizontalScrollbarState.track.addEventListener('pointerdown', (event) => {
    const { target, track, thumb } = stickyHorizontalScrollbarState;
    if (!target || event.button !== 0) return;
    event.preventDefault();
    const trackRect = track.getBoundingClientRect();
    const thumbRect = thumb.getBoundingClientRect();
    if (event.target !== thumb) {
      const maximum = Math.max(0, target.scrollWidth - target.clientWidth);
      const travel = Math.max(1, trackRect.width - thumbRect.width);
      const requestedOffset = Math.max(0, Math.min(travel, event.clientX - trackRect.left - thumbRect.width / 2));
      scrollTargetTo(maximum * requestedOffset / travel);
    }
    stickyHorizontalScrollbarState.pointerId = event.pointerId;
    stickyHorizontalScrollbarState.dragStartX = event.clientX;
    stickyHorizontalScrollbarState.dragStartScrollLeft = target.scrollLeft;
    track.setPointerCapture?.(event.pointerId);
    bar.classList.add('is-dragging');
  });

  stickyHorizontalScrollbarState.track.addEventListener('pointermove', (event) => {
    const { target, track, thumb, pointerId, dragStartX, dragStartScrollLeft } = stickyHorizontalScrollbarState;
    if (!target || pointerId === null || event.pointerId !== pointerId) return;
    event.preventDefault();
    const maximum = Math.max(0, target.scrollWidth - target.clientWidth);
    const travel = Math.max(1, track.clientWidth - thumb.offsetWidth);
    scrollTargetTo(dragStartScrollLeft + (event.clientX - dragStartX) * maximum / travel);
  });

  const finishDrag = (event) => {
    const { track, pointerId } = stickyHorizontalScrollbarState;
    if (pointerId === null || (event?.pointerId !== undefined && event.pointerId !== pointerId)) return;
    try { track.releasePointerCapture?.(pointerId); } catch {}
    stickyHorizontalScrollbarState.pointerId = null;
    bar.classList.remove('is-dragging');
  };
  stickyHorizontalScrollbarState.track.addEventListener('pointerup', finishDrag);
  stickyHorizontalScrollbarState.track.addEventListener('pointercancel', finishDrag);

  stickyHorizontalScrollbarState.track.addEventListener('keydown', (event) => {
    const target = stickyHorizontalScrollbarState.target;
    if (!target) return;
    const maximum = Math.max(0, target.scrollWidth - target.clientWidth);
    const page = Math.max(80, target.clientWidth * 0.85);
    const commands = {
      ArrowLeft: target.scrollLeft - 56,
      ArrowRight: target.scrollLeft + 56,
      PageUp: target.scrollLeft - page,
      PageDown: target.scrollLeft + page,
      Home: 0,
      End: maximum
    };
    if (!(event.key in commands)) return;
    event.preventDefault();
    scrollTargetTo(commands[event.key]);
  });

  stickyHorizontalScrollbarState.track.addEventListener('wheel', (event) => {
    const target = stickyHorizontalScrollbarState.target;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!target || !delta) return;
    event.preventDefault();
    scrollTargetTo(target.scrollLeft + delta);
  }, { passive: false });
  return bar;
}

function updateStickyHorizontalScrollbarThumb() {
  const { target, track, thumb } = stickyHorizontalScrollbarState;
  if (!target || !track || !thumb) return;
  const maximum = Math.max(0, target.scrollWidth - target.clientWidth);
  const trackWidth = Math.max(0, track.clientWidth);
  const visibleRatio = target.scrollWidth > 0 ? target.clientWidth / target.scrollWidth : 1;
  const thumbWidth = Math.min(trackWidth, Math.max(44, Math.round(trackWidth * visibleRatio)));
  const travel = Math.max(0, trackWidth - thumbWidth);
  const offset = maximum > 0 ? travel * target.scrollLeft / maximum : 0;
  thumb.style.width = `${thumbWidth}px`;
  thumb.style.transform = `translateX(${Math.max(0, Math.min(travel, offset))}px)`;
  track.setAttribute('aria-valuemax', String(Math.round(maximum)));
  track.setAttribute('aria-valuenow', String(Math.round(target.scrollLeft)));
}

function updateStickyHorizontalScrollbar() {
  stickyHorizontalScrollbarState.updateScheduled = false;
  const bar = ensureStickyHorizontalScrollbar();
  const target = chooseStickyHorizontalScrollbarTarget();
  if (!target) {
    bar.hidden = true;
    bar.setAttribute('aria-hidden', 'true');
    stickyHorizontalScrollbarState.target?.classList.remove('horizontal-scroll-controlled');
    stickyHorizontalScrollbarState.target = null;
    return;
  }

  if (stickyHorizontalScrollbarState.target && stickyHorizontalScrollbarState.target !== target) {
    stickyHorizontalScrollbarState.target.classList.remove('horizontal-scroll-controlled');
  }
  stickyHorizontalScrollbarState.target = target;
  target.classList.add('horizontal-scroll-controlled');
  const rect = target.getBoundingClientRect();
  const left = Math.max(8, rect.left);
  const right = Math.min(window.innerWidth - 8, rect.right);
  const width = Math.max(0, right - left);
  if (width < 80) {
    bar.hidden = true;
    bar.setAttribute('aria-hidden', 'true');
    return;
  }

  const maxScroll = Math.max(0, target.scrollWidth - target.clientWidth);
  bar.hidden = false;
  bar.setAttribute('aria-hidden', 'false');
  bar.dataset.targetView = target.closest('.view')?.id || target.closest('[role="dialog"]')?.id || '';
  bar.style.left = `${Math.round(left)}px`;
  bar.style.width = `${Math.round(width)}px`;
  stickyHorizontalScrollbarState.track.setAttribute('aria-valuemax', String(Math.round(maxScroll)));
  updateStickyHorizontalScrollbarThumb();
}

function scheduleStickyHorizontalScrollbarUpdate() {
  if (stickyHorizontalScrollbarState.updateScheduled) return;
  stickyHorizontalScrollbarState.updateScheduled = true;
  window.requestAnimationFrame(updateStickyHorizontalScrollbar);
}

function refreshStickyHorizontalScrollbarTargets() {
  stickyHorizontalScrollbarState.refreshScheduled = false;
  const previousTargets = stickyHorizontalScrollbarState.targets;
  const explicitTargets = $$(horizontalScrollContainerSelector);
  const discoveredTargets = $$('div, section, article, main')
    .filter(isHorizontalScrollContainer);
  const targets = [...new Set([...explicitTargets, ...discoveredTargets])];
  stickyHorizontalScrollbarState.targets = targets;
  previousTargets.filter((element) => !targets.includes(element)).forEach((element) => {
    element.classList.remove('horizontal-scroll-target', 'horizontal-scroll-controlled');
  });
  targets.forEach((element) => element.classList.add('horizontal-scroll-target'));

  if (stickyHorizontalScrollbarState.resizeObserver) {
    stickyHorizontalScrollbarState.resizeObserver.disconnect();
    targets.forEach((element) => stickyHorizontalScrollbarState.resizeObserver.observe(element));
  }
  scheduleStickyHorizontalScrollbarUpdate();
}

function scheduleStickyHorizontalScrollbarRefresh() {
  if (stickyHorizontalScrollbarState.refreshScheduled) return;
  stickyHorizontalScrollbarState.refreshScheduled = true;
  window.requestAnimationFrame(refreshStickyHorizontalScrollbarTargets);
}

function stickyHorizontalScrollbarTargetFromNode(node) {
  let element = node instanceof Element ? node : node?.parentElement;
  while (element && element !== document.body) {
    if (stickyHorizontalScrollbarState.targets.includes(element)) return element;
    element = element.parentElement;
  }
  return null;
}

function initStickyHorizontalScrollbar() {
  ensureStickyHorizontalScrollbar();
  if (typeof ResizeObserver === 'function') {
    stickyHorizontalScrollbarState.resizeObserver = new ResizeObserver(scheduleStickyHorizontalScrollbarUpdate);
  }
  stickyHorizontalScrollbarState.mutationObserver = new MutationObserver((mutations) => {
    const bar = stickyHorizontalScrollbarState.bar;
    if (mutations.every((mutation) => mutation.target === bar || bar?.contains(mutation.target))) return;
    scheduleStickyHorizontalScrollbarRefresh();
  });
  stickyHorizontalScrollbarState.mutationObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ['class', 'hidden', 'open', 'style'],
    childList: true,
    subtree: true
  });

  document.addEventListener('pointerover', (event) => {
    const target = stickyHorizontalScrollbarTargetFromNode(event.target);
    if (!target) return;
    stickyHorizontalScrollbarState.target = target;
    scheduleStickyHorizontalScrollbarUpdate();
  }, { passive: true });
  document.addEventListener('focusin', (event) => {
    const target = stickyHorizontalScrollbarTargetFromNode(event.target);
    if (!target) return;
    stickyHorizontalScrollbarState.target = target;
    scheduleStickyHorizontalScrollbarUpdate();
  });
  document.addEventListener('scroll', (event) => {
    const { target } = stickyHorizontalScrollbarState;
    if (target && event.target === target) {
      updateStickyHorizontalScrollbarThumb();
    }
    scheduleStickyHorizontalScrollbarUpdate();
  }, { capture: true, passive: true });
  window.addEventListener('resize', scheduleStickyHorizontalScrollbarRefresh, { passive: true });
  window.addEventListener('orientationchange', scheduleStickyHorizontalScrollbarRefresh, { passive: true });
  refreshStickyHorizontalScrollbarTargets();
}

function launcherLeafIds(nodeId = launcherRootId) {
  const node = launcherNodes[nodeId];
  if (!node || !canAccessLauncherNode(node)) return [];
  if (node.view || node.action) return [nodeId];
  return (node.children || []).flatMap((childId) => launcherLeafIds(childId));
}

function launcherPathTo(targetId, nodeId = launcherRootId, path = []) {
  const node = launcherNodes[nodeId];
  if (!node) return [];
  const nextPath = [...path, nodeId];
  if (nodeId === targetId) return nextPath;
  for (const childId of node.children || []) {
    const childPath = launcherPathTo(targetId, childId, nextPath);
    if (childPath.length) return childPath;
  }
  return [];
}

function launcherParentId(nodeId) {
  const path = launcherPathTo(nodeId);
  return path.length > 1 ? path[path.length - 2] : launcherRootId;
}

function launcherLeafIdForView(viewId, panel = '') {
  return launcherLeafIds().find((nodeId) => {
    const node = launcherNodes[nodeId];
    return node?.view === viewId && (!panel || node.panel === panel);
  }) || launcherLeafIds().find((nodeId) => launcherNodes[nodeId]?.view === viewId) || '';
}

function rememberLauncherReturnForNode(nodeId) {
  state.launcherReturnNodeId = launcherParentId(nodeId);
}

function rememberLauncherReturnForView(viewId, panel = '') {
  const nodeId = launcherLeafIdForView(viewId, panel);
  state.launcherReturnNodeId = nodeId ? launcherParentId(nodeId) : launcherRootId;
}

function returnToPreviousLauncherMenu() {
  void goBackOneScreen();
}

function readLauncherFavoriteIds() {
  const validLeafIds = new Set(launcherLeafIds());
  const rawFavorites = readStorage(launcherFavoriteStorageKey);
  if (!rawFavorites) return defaultLauncherFavoriteIds;

  try {
    const parsed = JSON.parse(rawFavorites);
    if (!Array.isArray(parsed)) return defaultLauncherFavoriteIds;
    const favoriteIds = parsed.filter((id) => validLeafIds.has(id));
    return favoriteIds.length ? favoriteIds : defaultLauncherFavoriteIds;
  } catch {
    return defaultLauncherFavoriteIds;
  }
}

function createLauncherCard(nodeId, className) {
  const node = launcherNodes[nodeId];
  const button = document.createElement('button');
  button.className = className;
  button.type = 'button';

  const eyebrow = document.createElement('span');
  eyebrow.textContent = node.eyebrow || 'Menu';
  const label = document.createElement('strong');
  label.textContent = node.label;
  const description = document.createElement('small');
  description.textContent = node.description || '';

  button.append(eyebrow, label, description);
  button.addEventListener('click', () => {
    if (node.view) {
      const panel = node.panel || (node.view === 'statusReports' ? (isCurrentUserConsultant() ? 'consultant' : 'editor') : '');
      rememberLauncherReturnForNode(nodeId);
      showView(node.view, { panel });
      return;
    }
    if (node.action === 'dashboard') {
      openDashboardDrill();
      return;
    }
    renderLauncherDrill(nodeId);
  });

  return button;
}

function renderFavoriteCards() {
  const grid = $('#favoriteCards');
  if (!grid) return;
  const zone = grid.closest('.favorites-zone');
  if (zone) zone.hidden = isCurrentUserConsultant();
  if (isCurrentUserConsultant()) { grid.replaceChildren(); return; }

  grid.replaceChildren();
  readLauncherFavoriteIds().forEach((favoriteId) => {
    const node = launcherNodes[favoriteId];
    if (node?.view) {
      grid.appendChild(createLauncherCard(favoriteId, 'shortcut-card'));
    }
  });
}

function renderFavoriteMaintenance() {
  const grid = $('#favoriteMaintenanceGrid');
  if (!grid) return;

  const selected = new Set(readLauncherFavoriteIds());
  grid.replaceChildren();
  launcherLeafIds().forEach((nodeId) => {
    const node = launcherNodes[nodeId];
    const label = document.createElement('label');
    label.className = 'favorite-option';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = nodeId;
    checkbox.checked = selected.has(nodeId);

    const text = document.createElement('span');
    text.textContent = node.label;

    label.append(checkbox, text);
    grid.appendChild(label);
  });
}

function saveFavoriteMaintenance() {
  const checkedIds = $$('#favoriteMaintenanceGrid input:checked').map((input) => input.value);
  writeStorage(launcherFavoriteStorageKey, JSON.stringify(checkedIds));
  renderFavoriteCards();
  renderFavoriteMaintenance();
  const panel = $('#favoriteMaintenancePanel');
  if (panel) panel.hidden = true;
}

function resetFavoriteMaintenance() {
  removeStorage(launcherFavoriteStorageKey);
  renderFavoriteCards();
  renderFavoriteMaintenance();
}

function openDashboardDrill({ scroll = true } = {}) {
  const title = $('#moduleWorkspaceTitle');
  const subtitle = $('#moduleWorkspaceSubtitle');
  const backButton = $('#moduleBackButton');
  const cards = $('#moduleDrillCards');

  setDashboardInsightsVisible(true);
  if (title) title.textContent = 'Dashboard';
  if (subtitle) subtitle.textContent = 'Indicadores e acompanhamento do negócio';
  $('#moduleBreadcrumb')?.replaceChildren();
  if (cards) cards.replaceChildren();
  if (backButton) {
    backButton.hidden = false;
    backButton.onclick = () => {
      setDashboardInsightsVisible(false);
      renderLauncherDrill(state.activeLauncherNodeId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  }
  if (scroll) $('#dashboard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderLauncherBreadcrumb(nodeId) {
  const breadcrumb = $('#moduleBreadcrumb');
  if (!breadcrumb) return;

  breadcrumb.replaceChildren();
  launcherPathTo(nodeId).forEach((pathNodeId, index, path) => {
    const node = launcherNodes[pathNodeId];
    const item = document.createElement(pathNodeId === nodeId ? 'span' : 'button');
    item.textContent = pathNodeId === launcherRootId ? 'Início' : node.label;
    if (item.tagName === 'BUTTON') {
      item.type = 'button';
      item.addEventListener('click', () => renderLauncherDrill(pathNodeId));
    }
    breadcrumb.appendChild(item);
    if (index < path.length - 1) {
      const separator = document.createElement('span');
      separator.textContent = '/';
      separator.className = 'module-breadcrumb-separator';
      breadcrumb.appendChild(separator);
    }
  });
}

function renderConsultantHome() {
  const cards = $('#moduleDrillCards');
  if (!cards) return;
  $('#moduleWorkspaceTitle').textContent = 'Meus lançamentos';
  $('#moduleWorkspaceSubtitle').textContent = 'Escolha o serviço que deseja utilizar.';
  $('#moduleBackButton').hidden = true;
  $('#moduleBreadcrumb').replaceChildren();
  cards.replaceChildren();
  const statusCard = createLauncherCard('statusReports', 'module-card');
  statusCard.querySelector('strong').textContent = 'Status Report';
  statusCard.querySelector('small').textContent = 'Preencher e enviar seu relatório mensal.';
  const billingCard = createLauncherCard('billingReportEntry', 'module-card');
  billingCard.querySelector('strong').textContent = 'Billing';
  const billingEnabled = canCurrentUserAccessWorkHours();
  billingCard.disabled = !billingEnabled;
  billingCard.querySelector('small').textContent = billingEnabled
    ? 'Lançar horas conforme a modalidade definida pelo cliente.'
    : 'Indisponível: requer alocação ativa em cliente com Timesheet habilitado.';
  cards.append(statusCard, billingCard);
}

function renderLauncherDrill(nodeId = launcherRootId) {
  setDashboardInsightsVisible(false);
  if (isCurrentUserConsultant()) { renderConsultantHome(); return; }
  const node = launcherNodes[nodeId] || launcherNodes[launcherRootId];
  state.activeLauncherNodeId = launcherNodes[nodeId] ? nodeId : launcherRootId;
  const title = $('#moduleWorkspaceTitle');
  const subtitle = $('#moduleWorkspaceSubtitle');
  const backButton = $('#moduleBackButton');
  const cards = $('#moduleDrillCards');
  if (!cards) return;

  if (title) title.textContent = node.label;
  if (subtitle) subtitle.textContent = node.description || '';
  if (backButton) {
    const path = launcherPathTo(nodeId);
    const parentId = path.length > 1 ? path[path.length - 2] : launcherRootId;
    backButton.hidden = nodeId === launcherRootId;
    backButton.onclick = () => renderLauncherDrill(parentId);
  }

  renderLauncherBreadcrumb(nodeId);
  cards.replaceChildren();
  (node.children || []).forEach((childId) => {
    if (canAccessLauncherNode(launcherNodes[childId])) {
      cards.appendChild(createLauncherCard(childId, 'module-card'));
    }
  });
}

function bindLauncherHome() {
  renderFavoriteCards();
  renderFavoriteMaintenance();
  renderLauncherDrill();

  $('#manageFavoritesButton')?.addEventListener('click', () => {
    const panel = $('#favoriteMaintenancePanel');
    if (!panel) return;
    renderFavoriteMaintenance();
    panel.hidden = !panel.hidden;
  });
  $('#saveFavoritesButton')?.addEventListener('click', saveFavoriteMaintenance);
  $('#resetFavoritesButton')?.addEventListener('click', resetFavoriteMaintenance);
}

function bindNavigation() {
  $$('[data-nav-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      const groupId = button.dataset.navToggle;
      const submenu = $(`[data-nav-submenu="${groupId}"]`);
      setNavGroupOpen(groupId, submenu?.hidden ?? true);
    });
  });

  $$('.nav-item').forEach((button) => {
    button.addEventListener('click', () => {
      const panel = button.dataset.view === 'statusReports'
        ? button.dataset.statusPanel || (isCurrentUserConsultant() ? 'consultant' : 'editor')
        : button.dataset.billingPanel;
      rememberLauncherReturnForView(button.dataset.view, button.dataset.billingPanel || '');
      showView(button.dataset.view, { panel });
    });
  });

  $$('[data-module-view]').forEach((button) => {
    button.addEventListener('click', () => {
      rememberLauncherReturnForView(button.dataset.moduleView);
      showView(button.dataset.moduleView);
    });
  });

  bindLauncherHome();
  $('#homeViewButton')?.addEventListener('click', returnToPreviousLauncherMenu);
}

async function getCitiesForUf(uf) {
  if (!uf) return [];

  try {
    const response = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`);
    if (!response.ok) throw new Error('IBGE indisponível');
    const cities = await response.json();
    return cities.map((city) => city.nome).filter(Boolean);
  } catch {
    return fallbackCitiesByUf[uf] ?? [];
  }
}

async function populateCityOptions(uf, selectedCity = '') {
  const citySelect = $('#cvFilterForm select[name="city"]');
  if (!citySelect) return;

  if (!uf) {
    citySelect.disabled = false;
    delete citySelect.dataset.loading;
    citySelect.innerHTML = '<option value="">Todas</option>';
    return;
  }

  citySelect.disabled = true;
  citySelect.dataset.loading = 'true';
  citySelect.innerHTML = '<option value="">Carregando cidades...</option>';
  const cities = await getCitiesForUf(uf);
  const options = cities.includes(selectedCity) || !selectedCity ? cities : [selectedCity, ...cities];
  citySelect.innerHTML = '<option value="">Todas</option>' + options.map((city) => `<option value="${city}">${city}</option>`).join('');
  citySelect.value = selectedCity && options.includes(selectedCity) ? selectedCity : '';
  citySelect.disabled = false;
  delete citySelect.dataset.loading;
}

function bindForms() {
  $('#clientForm input[name="usesTimesheet"]')?.addEventListener('change', syncClientTimesheetModeField);
  $('#clientForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.clientId;

    try {
      if (submitButton) submitButton.disabled = true;
      const savedClient = await api(editingId ? `/api/clients/${editingId}` : '/api/clients', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...formPayload(form),
          usesTimesheet: Boolean(form.elements.usesTimesheet?.checked),
          timesheetMode: form.elements.usesTimesheet?.checked ? form.elements.timesheetMode?.value : ''
        })
      });
      upsertStateItem('clients', savedClient);
      clearEditing(form, 'clientId', 'Salvar cliente');
      updateClientManagerContactOptions('');
      toast(editingId ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o cliente.');
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  $('#contactClientForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const client = selectedClientForContacts();
    if (!client) {
      toast('Selecione um cliente antes de cadastrar contatos.');
      return;
    }

    const editingId = state.editing.contactClientId;
    const payload = {
      ...formPayload(event.currentTarget),
      clientId: client.id
    };

    try {
      const savedContact = await api(editingId ? `/api/contact-clients/${editingId}` : '/api/contact-clients', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('contactClients', savedContact);
      clearEditing(event.currentTarget, 'contactClientId', 'Cadastrar contato');
      state.editing.clientId = client.id;
      closeContactClientModal();
      toast(editingId ? 'Contato atualizado.' : 'Contato cadastrado.');
      state.editing.clientId = client.id;
      updateClientManagerContactOptions(selectedClientForContacts()?.managerContactId || '');
      renderContactClients();
      renderContactClientListModal();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o contato.');
    }
  });

  $('#addContactFromListButton')?.addEventListener('click', () => {
    closeContactClientListModal();
    openContactClientModal();
  });

  $('#closeContactClientListModal')?.addEventListener('click', closeContactClientListModal);
  $('#contactClientListModal')?.addEventListener('click', (event) => {
    if (event.target.id === 'contactClientListModal') {
      closeContactClientListModal();
    }
  });

  $('#closeContactClientModal')?.addEventListener('click', closeContactClientModal);
  $('#contactClientModal')?.addEventListener('click', (event) => {
    if (event.target.id === 'contactClientModal') {
      closeContactClientModal();
    }
  });

  $('#faturamentoForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.faturamentoId;
    updateFaturamentoGrossMarginInput();
    const payload = formPayload(form);

    if (!String(payload.monthYear || '').trim()) {
      toast('Informe o mês/ano do faturamento.');
      return;
    }
    if (state.faturamento.some((item) => item.id !== editingId && item.monthYear === payload.monthYear)) {
      toast('Já existe faturamento cadastrado para esse mês/ano.');
      return;
    }

    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    try {
      const savedFaturamento = await api(editingId ? `/api/faturamento/${encodeURIComponent(editingId)}` : '/api/faturamento', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('faturamento', savedFaturamento);
      clearEditing(form, 'faturamentoId', 'Salvar faturamento');
      toast(editingId ? 'Faturamento atualizado.' : 'Faturamento cadastrado.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o faturamento.');
    } finally {
      restoreSubmitButton(submitButton, state.editing.faturamentoId ? (originalText || 'Atualizar faturamento') : 'Salvar faturamento');
    }
  });

  $('#opportunityForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.opportunityId;
    const payload = formPayload(form);
    payload.contractValue = parseCurrencyInput(payload.contractValue);
    if (editingId) {
      const original = state.opportunities.find((opportunity) => opportunity.id === editingId);
      payload.opportunityCode = original?.opportunityCode || payload.opportunityCode;
    }
    if (payload.model === 'Hunting' && !payload.contractType) {
      toast('Tipo de Contratação é obrigatório para oportunidade Hunting.');
      return;
    }

    try {
      if (submitButton) submitButton.disabled = true;
      await saveOpportunityPayload(payload, editingId);
    } catch (error) {
      const errorText = String(error.message || '');
      if (payload.status === 'WON' && editingId && /consultor.*oportunidade.*WON|WON.*consultor/i.test(errorText)) {
        openWonApprovalModal(editingId, payload, editingId);
      } else {
        toast(error.message || 'Não foi possível salvar a oportunidade.');
      }
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  $('#cvFilterForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const cityField = form.elements.city;

    if (cityField?.dataset.loading === 'true') {
      toast('Aguarde carregar as cidades antes de salvar.');
      return;
    }

    const submitButton = $('button[type="submit"]', form);
    if (submitButton) submitButton.disabled = true;

    try {
      const payload = formPayload(form);
      payload.city = cityField?.value ?? payload.city ?? '';
      payload.searchApinfo = form.elements.searchApinfo.checked;
      payload.searchLinkedin = form.elements.searchLinkedin.checked;
      payload.searchAlcateia = form.elements.searchAlcateia.checked;
      const editingId = state.editing.cvFilterId;
      const savedFilter = await api(editingId ? `/api/cv-filters/${editingId}` : '/api/cv-filters', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('cvFilters', savedFilter);
      toast(editingId ? 'Filtro de CV atualizado.' : 'Filtro de CV cadastrado.');
      const currentFilter = state.cvFilters.find((filter) => filter.id === savedFilter.id);
      if (currentFilter) {
        await loadCvFilterForEdit(currentFilter, { silent: true });
      }
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o filtro de CV.');
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  $('#candidateForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const payload = formPayload(form);
    delete payload.curriculumDisplay;
    payload.approved = form.elements.approved.checked;
    const matchedCurriculum = findCurriculumForCandidate({
      name: payload.name,
      curriculumId: payload.curriculumId
    });
    if (!payload.curriculumId && matchedCurriculum) {
      payload.curriculumId = curriculumIdentifier(matchedCurriculum);
      setFieldValue(form, 'curriculumId', payload.curriculumId);
      setFieldValue(form, 'curriculumDisplay', candidateCurriculumDisplay(matchedCurriculum));
    }
    const editingId = state.editing.candidateId;

    if (!String(payload.name || '').trim()) {
      toast('Informe o nome do candidato.');
      return;
    }
    if (!String(payload.opportunityId || '').trim()) {
      toast('Selecione uma oportunidade válida.');
      return;
    }

    try {
      if (submitButton) submitButton.disabled = true;
      const savedCandidate = await api(editingId ? `/api/candidates/${editingId}` : '/api/candidates', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      clearEditing(form, 'candidateId', 'Salvar candidato');
      const observationsButton = $('#candidateFormObservationsButton');
      if (observationsButton) {
        observationsButton.disabled = true;
        observationsButton.textContent = 'Observações';
        delete observationsButton.dataset.openCurriculumObservations;
      }
      if (savedCandidate.placement?.type === 'allocated') {
        toast(savedCandidate.placement.action === 'created' ? 'Candidato aprovado e alocado criado.' : 'Candidato aprovado e alocado atualizado.');
      } else if (savedCandidate.placement?.type === 'hunting') {
        toast('Consultor aprovado e hunting atualizado.');
      } else {
        toast(editingId ? 'Candidato atualizado.' : 'Candidato cadastrado.');
      }
      upsertStateItem('candidates', savedCandidate);
      if (savedCandidate.placement) {
        await refresh();
      } else {
        render();
      }
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o candidato.');
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  $('#allocatedForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const payload = formPayload(form);
    payload.active = Boolean(form.elements.active?.checked);
    const editingId = state.editing.allocatedId;
    if (editingId) {
      delete payload.hourlyRate;
      delete payload.saleHourlyRate;
    }

    if (!String(payload.code || '').trim()) {
      toast('Informe o código do alocado.');
      return;
    }
    if (!String(payload.consultant || '').trim()) {
      toast('Informe o consultor.');
      return;
    }
    if (!String(payload.clientId || '').trim()) {
      toast('Selecione um cliente válido.');
      return;
    }

    try {
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = editingId ? 'Atualizando...' : 'Salvando...';
      }
      const savedAllocated = await api(editingId ? `/api/allocateds/${encodeURIComponent(editingId)}` : '/api/allocateds', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('allocateds', savedAllocated);
      clearEditing(form, 'allocatedId', 'Salvar alocado');
      if (form.elements.active) form.elements.active.checked = true;
      toast(editingId ? 'Alocado atualizado.' : 'Alocado cadastrado.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o alocado.');
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = state.editing.allocatedId ? 'Atualizar alocado' : 'Salvar alocado';
      }
    }
  });

  $('#rateCardForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    syncRateCardMaximum(form);
    const payload = formPayload(form);
    payload.active = form.elements.active.checked;
    payload.rate = parseCurrencyInput(payload.rate);
    payload.maximum = rateCardMaximum(payload.rate);
    const editingId = state.editing.rateCardId;

    if (!String(payload.clientId || '').trim()) {
      toast('Selecione um cliente válido.');
      return;
    }
    if (!String(payload.skill || '').trim()) {
      toast('Informe a skill do Rate Card.');
      return;
    }
    if (!Number.isFinite(Number(payload.rate)) || Number(payload.rate) <= 0) {
      toast('Informe uma taxa válida.');
      return;
    }

    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    try {
      const savedRateCard = await api(editingId ? `/api/rate-cards/${encodeURIComponent(editingId)}` : '/api/rate-cards', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('rateCards', savedRateCard);
      clearEditing(form, 'rateCardId', 'Salvar Rate Card');
      syncRateCardMaximum(form);
      toast(editingId ? 'Rate Card atualizado.' : 'Rate Card cadastrado.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o Rate Card.');
    } finally {
      restoreSubmitButton(submitButton, state.editing.rateCardId ? (originalText || 'Atualizar Rate Card') : 'Salvar Rate Card');
    }
  });

  $('#candidatePoolForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const payload = formPayload(form);
    payload.active = form.elements.active.checked;
    for (const [field] of candidatePoolSkillFields()) {
      payload[field] = Boolean(form.elements[field]?.checked);
    }
    const editingId = state.editing.candidatePoolId;

    if (!String(payload.clientId || '').trim()) {
      toast('Selecione um cliente válido.');
      return;
    }
    if (!String(payload.candidateName || '').trim()) {
      toast('Informe o nome do candidato.');
      return;
    }
    if (!String(payload.profile || '').trim()) {
      toast('Selecione um perfil válido.');
      return;
    }
    if (!String(payload.status || '').trim()) {
      toast('Selecione um status válido.');
      return;
    }

    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    try {
      const savedCandidatePoolItem = await api(editingId ? `/api/candidate-pool/${encodeURIComponent(editingId)}` : '/api/candidate-pool', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('candidatePool', savedCandidatePoolItem);
      clearEditing(form, 'candidatePoolId', 'Salvar candidato');
      if (form.elements.active) form.elements.active.checked = true;
      toast(editingId ? 'Candidato do bolsão atualizado.' : 'Candidato cadastrado no bolsão.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o candidato do bolsão.');
    } finally {
      restoreSubmitButton(submitButton, state.editing.candidatePoolId ? (originalText || 'Atualizar candidato') : 'Salvar candidato');
    }
  });

  $('#opportunityForm select[name="clientId"]')?.addEventListener('change', () => {
    updateOpportunityContactOptions('');
  });

  $('#huntingForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.huntingId;
    const payload = formPayload(form);
    payload.approved = Boolean(form.elements.approved?.checked);

    if (!String(payload.candidateName || '').trim()) {
      toast('Informe o consultor do hunting.');
      return;
    }
    if (!String(payload.profile || '').trim()) {
      toast('Informe o perfil do hunting.');
      return;
    }
    if (!String(payload.clientId || '').trim()) {
      toast('Selecione um cliente válido.');
      return;
    }

    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    try {
      const savedHunting = await api(editingId ? `/api/huntings/${encodeURIComponent(editingId)}` : '/api/huntings', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('opportunities', savedHunting.opportunity);
      upsertStateItem('candidates', savedHunting.candidate);
      clearEditing(form, 'huntingId', 'Salvar hunting');
      toast(editingId ? 'Hunting atualizado.' : 'Hunting cadastrado.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o hunting.');
    } finally {
      restoreSubmitButton(submitButton, state.editing.huntingId ? (originalText || 'Atualizar hunting') : 'Salvar hunting');
    }
  });

  $('#candidateSelectForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const candidateId = state.editing.selectingCandidateId;
    if (!candidateId) {
      toast('Selecione um candidato antes de criar o alocado.');
      return;
    }

    if (!form.reportValidity()) return;

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Criando alocado...';
    }

    try {
      const payload = formPayload(form);
      payload.active = form.elements.active.checked;
      const selectedCandidate = await api(`/api/candidates/${candidateId}/select`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('candidates', selectedCandidate.candidate);
      upsertStateItem('allocateds', selectedCandidate.allocated);
      closeCandidateSelectModal();
      toast('Candidato aprovado e migrado para alocados.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível criar o alocado.');
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = 'Criar alocado';
      }
    }
  });

  $('#userForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.userId;
    const payload = formPayload(form);

    if (!String(payload.name || '').trim()) {
      toast('Informe o nome do usuário.');
      return;
    }
    if (!String(payload.email || '').trim()) {
      toast('Informe o e-mail do usuário.');
      return;
    }
    if (payload.role !== 'Consultor' && !String(payload.email || '').trim().toLowerCase().endsWith('@alcateiaconsulting.com.br')) {
      toast('O e-mail do usuário deve ser @alcateiaconsulting.com.br para perfis Admin/Gestão.');
      return;
    }
    payload.active = payload.active !== 'false';

    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    try {
      const savedUser = await api(editingId ? `/api/users/${encodeURIComponent(editingId)}` : '/api/users', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('users', savedUser);
      if (state.currentUser?.id === savedUser.id) {
        state.currentUser = savedUser;
        updateSessionUser(savedUser);
      }
      clearEditing(form, 'userId', 'Salvar usuário');
      toast(editingId ? 'Usuário atualizado.' : 'Usuário cadastrado com senha inicial Alcateia123.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o usuário.');
    } finally {
      restoreSubmitButton(submitButton, state.editing.userId ? (originalText || 'Atualizar usuário') : 'Salvar usuário');
    }
  });

  $('#formDefinitionForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.formDefinitionId;
    buildFormDefinitionStructuredPayload(form);
    const payload = formPayload(form);

    if (!String(payload.title || '').trim()) {
      toast('Informe o nome do formulário.');
      return;
    }
    if (!String(payload.fieldsText || '').trim()) {
      toast('Inclua ao menos um campo no formulário.');
      return;
    }

    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    payload.active = payload.active !== 'false';
    try {
      const savedDefinition = await api(editingId ? `/api/form-definitions/${encodeURIComponent(editingId)}` : '/api/form-definitions', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('formDefinitions', savedDefinition);
      clearEditing(form, 'formDefinitionId', 'Salvar formulário');
      clearFormBuilderRows();
      addFormFieldBuilderRow();
      addWorkflowBuilderRow();
      state.activeFormsPanel = 'builder';
      toast(editingId ? 'Formulário atualizado.' : 'Formulário cadastrado.');
      render();
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o formulário.');
    } finally {
      restoreSubmitButton(submitButton, state.editing.formDefinitionId ? (originalText || 'Atualizar formulário') : 'Salvar formulário');
    }
  });

  $('#addFormFieldButton')?.addEventListener('click', () => addFormFieldBuilderRow());
  $('#addWorkflowStepButton')?.addEventListener('click', () => addWorkflowBuilderRow());
  $('#formDefinitionForm')?.addEventListener('click', (event) => {
    const removeButton = event.target.closest('[data-remove-builder-row]');
    if (!removeButton) return;
    removeButton.closest('.form-builder-row')?.remove();
    ensureFormBuilderRows();
  });

  $('#formDefinitionForm')?.addEventListener('change', (event) => {
    const actionSelect = event.target.closest('[data-workflow-action]');
    if (!actionSelect) return;
    const row = actionSelect.closest('.workflow-builder-row');
    const responsible = $('[data-workflow-responsible]', row);
    if (responsible && actionSelect.value === 'Ajuste') {
      responsible.value = '__requester__';
    }
  });

  $('#formRequestPicker')?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-select-form-request]');
    if (!card) return;
    const form = $('#formRequestForm');
    const select = $('#formRequestDefinitionSelect');
    state.editing.formRequestId = '';
    if (form) form.reset();
    if (select) select.value = card.dataset.selectFormRequest || '';
    renderFormsPanel();
  });

  $('#formRequestBackButton')?.addEventListener('click', () => {
    const form = $('#formRequestForm');
    const select = $('#formRequestDefinitionSelect');
    state.editing.formRequestId = '';
    if (form) form.reset();
    if (select) select.value = '';
    renderFormsPanel();
  });

  $('#formRequestFields')?.addEventListener('change', () => renderFormRequestOtherFields());

  $('#formRequestForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const definition = currentFormDefinition();
    if (!definition) {
      toast('Selecione um formulário válido.');
      return;
    }

    const editingRequestId = state.editing.formRequestId;
    const existingRequest = state.formRequests.find((item) => item.id === editingRequestId) || null;

    const originalText = setSubmitButtonBusy(submitButton, editingRequestId ? 'Enviando ajuste...' : 'Enviando...');
    try {
      const { values, files } = collectFormRequestPayload(form, definition, existingRequest);
      await attachFormRequestFiles(values, files);
      const adjustmentObservation = editingRequestId
        ? window.prompt('Observação do ajuste:', '') ?? null
        : '';
      if (adjustmentObservation === null) {
        return;
      }
      const body = buildFormRequestBody(definition, values, editingRequestId ? { observation: adjustmentObservation } : {});
      const savedRequest = editingRequestId
        ? await api(`/api/form-requests/${encodeURIComponent(editingRequestId)}/values`, {
          method: 'PATCH',
          body
        })
        : await api('/api/form-requests', {
          method: 'POST',
          body
        });
      upsertStateItem('formRequests', savedRequest);
      form.reset();
      state.editing.formRequestId = '';
      const select = $('#formRequestDefinitionSelect');
      if (select) select.value = '';
      renderFormsPanel();
      toast(editingRequestId ? 'Requisição atualizada.' : 'Requisição enviada.');
    } catch (error) {
      toast(error.message || 'Não foi possível enviar a requisição.');
    } finally {
      restoreSubmitButton(submitButton, originalText || (editingRequestId ? 'Enviar ajuste' : 'Enviar requisição'));
    }
  });

  $('#formRequestTable')?.addEventListener('click', async (event) => {
    const openButton = event.target.closest('[data-open-form-request]');
    if (openButton) {
      const requestItem = state.formRequests.find((item) => item.id === openButton.dataset.openFormRequest);
      renderFormRequestDetail(requestItem);
      return;
    }

    const adjustButton = event.target.closest('[data-adjust-form-request]');
    if (adjustButton) {
      const requestItem = state.formRequests.find((item) => item.id === adjustButton.dataset.adjustFormRequest);
      openFormRequestAdjustment(requestItem);
      return;
    }

    const approveButton = event.target.closest('[data-approve-form-request]');
    const rejectButton = event.target.closest('[data-reject-form-request]');
    const processButton = event.target.closest('[data-process-form-request]');
    const finishButton = event.target.closest('[data-finish-form-request]');
    const actionButton = approveButton || rejectButton || processButton || finishButton;
    if (!actionButton) return;

    const decision = approveButton ? 'approve' : processButton ? 'process' : finishButton ? 'finish' : 'reject';
    const decisionDetails = requestFormDecisionDetails(decision);
    if (!decisionDetails) return;

    actionButton.disabled = true;
    try {
      const requestId = actionButton.dataset.approveFormRequest || actionButton.dataset.rejectFormRequest || actionButton.dataset.processFormRequest || actionButton.dataset.finishFormRequest;
      const savedRequest = await api(`/api/form-requests/${encodeURIComponent(requestId)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, ...decisionDetails })
      });
      upsertStateItem('formRequests', savedRequest);
      toast(approveButton ? 'Aprovação registrada.' : processButton ? 'Requisição processada.' : finishButton ? 'Requisição finalizada.' : 'Requisição reprovada.');
      renderFormsPanel();
    } catch (error) {
      toast(error.message || 'Não foi possível registrar a decisão.');
    } finally {
      actionButton.disabled = false;
    }
  });

  $('#formRequestDetailPanel')?.addEventListener('click', (event) => {
    if (!event.target.closest('[data-close-form-request-detail]')) return;
    const panel = $('#formRequestDetailPanel');
    if (panel) {
      panel.hidden = true;
      panel.innerHTML = '';
    }
  });

  $('#formDefinitionTable')?.addEventListener('click', async (event) => {
    const deleteButton = event.target.closest('[data-delete-form-definition]');
    if (deleteButton) {
      const definition = state.formDefinitions.find((item) => item.id === deleteButton.dataset.deleteFormDefinition);
      if (!definition) return;
      if (!window.confirm(`Excluir o formulário "${definition.title || '-'}"?`)) return;

      deleteButton.disabled = true;
      try {
        await api(`/api/form-definitions/${encodeURIComponent(definition.id)}`, { method: 'DELETE' });
        removeStateItem('formDefinitions', definition.id);
        if (state.editing.formDefinitionId === definition.id) {
          clearEditing($('#formDefinitionForm'), 'formDefinitionId', 'Salvar formulário');
          clearFormBuilderRows();
          addFormFieldBuilderRow();
          addWorkflowBuilderRow();
        }
        toast('Formulário excluído.');
        renderFormsPanel();
      } catch (error) {
        toast(error.message || 'Não foi possível excluir o formulário.');
      } finally {
        deleteButton.disabled = false;
      }
      return;
    }

    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-form-definition]');
    const definition = state.formDefinitions.find((item) => item.id === row?.dataset.editFormDefinition);
    openWorkspaceEditor(definition, loadFormDefinitionForEdit);
  });
}

function bindAuth() {
  const resetToken = passwordResetTokenFromUrl();
  if (resetToken) {
    clearSession();
    showPasswordReset();
  }

  async function handleLogin() {
    document.body.dataset.loginAttempted = 'true';
    const form = $('#loginForm');
    const button = $('#loginButton');
    setAuthMessage('#loginError');
    if (!form.reportValidity()) return;
    if (button?.disabled) return;

    const originalText = setSubmitButtonBusy(button, 'Entrando...');

    try {
      const payload = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify(formPayload(form))
      });

      setSession(payload.token, payload.user);
      form.reset();

      if (payload.user.mustChangePassword) {
        showPasswordChange();
        return;
      }

      await refresh();
    } catch (error) {
      setAuthMessage('#loginError', error.message);
    } finally {
      restoreSubmitButton(button, originalText || 'Entrar');
    }
  }

  $('#loginForm').addEventListener('submit', (event) => {
    event.preventDefault();
    handleLogin();
  });

  $('#loginButton').onclick = () => handleLogin();

  $('#loginForm input[name="password"]').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleLogin();
    }
  });

  async function handlePasswordChange() {
    document.body.dataset.passwordChangeAttempted = 'true';
    const form = $('#passwordChangeForm');
    const button = $('#passwordChangeButton');
    setAuthMessage('#passwordChangeError');
    if (!form.reportValidity()) return;
    if (button?.disabled) return;

    const originalText = setSubmitButtonBusy(button, 'Salvando...');

    try {
      const payload = await api('/api/change-password', {
        method: 'POST',
        body: JSON.stringify(formPayload(form))
      });

      updateSessionUser(payload.user);
      form.reset();
      toast('Senha alterada.');
      await refresh();
    } catch (error) {
      setAuthMessage('#passwordChangeError', error.message);
    } finally {
      restoreSubmitButton(button, originalText || 'Salvar nova senha');
    }
  }

  $('#passwordChangeForm').addEventListener('submit', (event) => {
    event.preventDefault();
    handlePasswordChange();
  });

  $('#passwordChangeButton').onclick = () => handlePasswordChange();

  $('#passwordChangeForm input[name="confirmPassword"]').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handlePasswordChange();
    }
  });

  async function handlePasswordRecover() {
    const form = $('#passwordRecoverForm');
    const button = $('#passwordRecoverButton');
    setAuthMessage('#passwordRecoverMessage');
    if (!form.reportValidity()) return;
    if (button?.disabled) return;

    const originalText = setSubmitButtonBusy(button, 'Enviando...');
    try {
      await api('/api/request-password-reset', {
        method: 'POST',
        body: JSON.stringify(formPayload(form))
      });
      form.reset();
      setAuthMessage('#passwordRecoverMessage', 'Se o e-mail estiver cadastrado, enviaremos o link de alteração.');
    } catch (error) {
      setAuthMessage('#passwordRecoverMessage', error.message);
    } finally {
      restoreSubmitButton(button, originalText || 'Enviar link');
    }
  }

  $('#showRecoverPasswordButton')?.addEventListener('click', () => {
    setAuthMessage('#loginError');
    showPasswordRecover();
  });

  $('#backToLoginButton')?.addEventListener('click', () => showLogin());

  $('#passwordRecoverForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    handlePasswordRecover();
  });

  $('#passwordRecoverButton')?.addEventListener('click', () => handlePasswordRecover());

  async function handlePasswordReset() {
    const form = $('#passwordResetForm');
    const button = $('#passwordResetButton');
    setAuthMessage('#passwordResetError');
    if (!form.reportValidity()) return;
    if (button?.disabled) return;

    const originalText = setSubmitButtonBusy(button, 'Alterando...');
    try {
      await api('/api/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          ...formPayload(form),
          token: resetToken
        })
      });
      form.reset();
      window.history.replaceState({}, document.title, window.location.pathname);
      toast('Senha alterada. Faça login com a nova senha.');
      showLogin();
    } catch (error) {
      setAuthMessage('#passwordResetError', error.message);
    } finally {
      restoreSubmitButton(button, originalText || 'Alterar senha');
    }
  }

  $('#passwordResetForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    handlePasswordReset();
  });

  $('#passwordResetButton')?.addEventListener('click', () => handlePasswordReset());

  $('#logoutButton').addEventListener('click', async () => {
    if (session.token) {
      await api('/api/logout', { method: 'POST' }).catch(() => {});
    }
    clearSession();
    showLogin();
  });
}

function bindCandidateStageActions() {
  $('#candidateTable').addEventListener('click', async (event) => {
    const selectButton = event.target.closest('[data-select-candidate]');
    if (selectButton) {
      const candidate = state.candidates.find((item) => item.id === selectButton.dataset.selectCandidate);
      if (!candidate) return;
      if (!window.confirm(`Confirmar ${candidate.name} como selecionado e migrar para Alocados?`)) return;
      await openCandidateSelectModal(candidate);
      return;
    }

    const moveButton = event.target.closest('[data-open-candidate-stage-move]');
    if (!moveButton) return;

    const candidate = state.candidates.find((item) => item.id === moveButton.dataset.openCandidateStageMove);
    if (candidate) openCandidateStageMoveModal(candidate);
  });

  $('#closeCandidateSelectModal')?.addEventListener('click', closeCandidateSelectModal);
  $('#candidateSelectModal')?.addEventListener('click', (event) => {
    if (event.target.id === 'candidateSelectModal') {
      closeCandidateSelectModal();
    }
  });

  document.addEventListener('click', async (event) => {
    const closeButton = event.target.closest('[data-close-candidate-stage-move]');
    if (closeButton || event.target.id === 'candidateStageMoveModal') {
      closeCandidateStageMoveModal();
      return;
    }

    const directionButton = event.target.closest('[data-candidate-stage-direction]');
    if (!directionButton) return;

    directionButton.disabled = true;
    try {
      await moveCandidateToStage(state.editing.movingCandidateId, directionButton.dataset.stage);
    } catch (error) {
      toast(error.message || 'Não foi possível mover o candidato.');
    } finally {
      directionButton.disabled = false;
    }
  });
}

function bindCandidateFilters() {
  $('#candidateFilterType')?.addEventListener('change', () => {
    const valueSelect = $('#candidateFilterValue');
    if (valueSelect) valueSelect.value = '';
    renderCandidateFilters();
    renderCandidates();
  });

  $('#candidateFilterValue')?.addEventListener('change', () => {
    renderCandidates();
  });
}

function bindSelectedCandidateFilters() {
  $('#selectedCandidateFilterType')?.addEventListener('change', (event) => {
    state.selectedCandidateFilter = {
      type: event.currentTarget.value,
      value: ''
    };
    renderSelectedCandidates();
  });

  $('#selectedCandidateFilterValue')?.addEventListener('input', (event) => {
    state.selectedCandidateFilter.value = event.currentTarget.value;
    renderSelectedCandidates();
  });

  ['#selectedCandidateFilterClientValue', '#selectedCandidateFilterOpportunityValue'].forEach((selector) => {
    $(selector)?.addEventListener('change', (event) => {
      state.selectedCandidateFilter.value = event.currentTarget.value;
      renderSelectedCandidates();
    });
  });

  $('#selectedCandidateSearchButton')?.addEventListener('click', () => {
    const type = $('#selectedCandidateFilterType')?.value || '';
    state.selectedCandidateFilter.type = type;
    state.selectedCandidateFilter.value = type === 'client'
      ? $('#selectedCandidateFilterClientValue')?.value || ''
      : type === 'opportunity'
        ? $('#selectedCandidateFilterOpportunityValue')?.value || ''
        : $('#selectedCandidateFilterValue')?.value || '';
    $('#selectedCandidateMessageForm')?.reset();
    renderSelectedCandidates();
  });
}

function bindOpportunityFilters() {
  $('#opportunityFilterType')?.addEventListener('change', (event) => {
    state.opportunityFilter = {
      type: event.currentTarget.value,
      value: '',
      status: state.opportunityFilter.status,
      closingMonth: state.opportunityFilter.closingMonth
    };
    renderOpportunityFilters();
    renderOpportunities();
  });

  $('#opportunityFilterValue')?.addEventListener('change', (event) => {
    state.opportunityFilter.value = event.currentTarget.value;
    renderOpportunities();
  });

  $('#opportunityStatusFilter')?.addEventListener('change', (event) => {
    state.opportunityFilter.status = event.currentTarget.value;
    renderOpportunities();
  });

  $('#opportunityClosingMonthFilter')?.addEventListener('change', (event) => {
    state.opportunityFilter.closingMonth = event.currentTarget.value;
    renderOpportunities();
  });

  $('#opportunitySearchButton')?.addEventListener('click', () => {
    state.opportunityFilter = {
      type: $('#opportunityFilterType')?.value || '',
      value: $('#opportunityFilterValue')?.value || '',
      status: $('#opportunityStatusFilter')?.value || '',
      closingMonth: $('#opportunityClosingMonthFilter')?.value || ''
    };
    renderOpportunities();
  });
}

function bindFaturamentoFilters() {
  $('#faturamentoMonthFilter')?.addEventListener('change', (event) => {
    state.faturamentoFilter.monthYear = event.currentTarget.value;
    renderFaturamento();
  });
}

function bindAllocatedFilters() {
  $('#allocatedFilterType')?.addEventListener('change', (event) => {
    state.allocatedFilter = {
      type: event.currentTarget.value,
      value: '',
      status: state.allocatedFilter.status || ''
    };
    renderAllocatedFilters();
    renderAllocateds();
  });

  $('#allocatedFilterValue')?.addEventListener('change', (event) => {
    state.allocatedFilter.value = event.currentTarget.value;
    renderAllocateds();
  });

  $('#allocatedActiveFilter')?.addEventListener('change', (event) => {
    state.allocatedFilter.status = event.currentTarget.checked ? 'active' : '';
    if (event.currentTarget.checked) {
      const inactiveFilter = $('#allocatedInactiveFilter');
      if (inactiveFilter) inactiveFilter.checked = false;
    }
    renderAllocatedFilters();
    renderAllocateds();
  });

  $('#allocatedInactiveFilter')?.addEventListener('change', (event) => {
    state.allocatedFilter.status = event.currentTarget.checked ? 'inactive' : '';
    if (event.currentTarget.checked) {
      const activeFilter = $('#allocatedActiveFilter');
      if (activeFilter) activeFilter.checked = false;
    }
    renderAllocatedFilters();
    renderAllocateds();
  });

  $('#allocatedSelectAll')?.addEventListener('change', (event) => {
    const visibleAllocateds = getFilteredAllocateds();
    if (event.currentTarget.checked) {
      visibleAllocateds.forEach((allocated) => state.selectedAllocatedIds.add(allocated.id));
    } else {
      visibleAllocateds.forEach((allocated) => state.selectedAllocatedIds.delete(allocated.id));
    }
    renderAllocateds();
  });

  $('#allocatedTable')?.addEventListener('change', (event) => {
    const checkbox = event.target.closest('[data-select-allocated]');
    if (!checkbox) return;
    if (checkbox.checked) {
      state.selectedAllocatedIds.add(checkbox.dataset.selectAllocated);
    } else {
      state.selectedAllocatedIds.delete(checkbox.dataset.selectAllocated);
    }
    updateAllocatedSelectionState(getFilteredAllocateds());
  });

  $('#allocatedCsvButton')?.addEventListener('click', exportAllocatedCsv);
  window.bindAllocatedMonthly?.({ api, apiDownload, openSurfaceDialog, closeSurfaceDialog });
  window.bindAllocatedRecordTools?.({
    api, apiDownload, openSurfaceDialog, closeSurfaceDialog, escapeHtml, formatCurrency, toast,
    selectedAllocation: () => state.allocateds.find((row) => row.id === state.editing.allocatedId),
    updateAllocation: (row) => {
      upsertStateItem('allocateds', row);
      const form = $('#allocatedForm');
      if (state.editing.allocatedId === row.id) {
        form.elements.hourlyRate.value = row.hourlyRate;
        form.elements.saleHourlyRate.value = row.saleHourlyRate;
      }
      renderAllocateds();
    }
  });
  $('#allocatedDocumentsButton')?.addEventListener('click', (event) => {
    exportAllocatedDocuments(event.currentTarget);
  });
}

function bindWorkHourActions() {
  $('#workHourAllocatedSelect')?.addEventListener('change', () => {
    const clientField = $('#workHourClientName');
    if (clientField) clientField.value = workHourClientName($('#workHourAllocatedSelect')?.value || '');
    renderWorkHourProjects();
    renderWorkHourMode();
    renderWorkHourDayTotal();
    renderWorkHourMonthLists();
  });
  $('#workHourForm input[name="date"]')?.addEventListener('change', () => { renderWorkHourDayTotal(); renderWorkHourMonthLists(); });

  $('#timesheetPeriodForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = formPayload(event.currentTarget);
    payload.partialRequired = Boolean(event.currentTarget.elements.partialRequired?.checked);
    try {
      const period = await api('/api/timesheet-periods', { method: 'POST', body: JSON.stringify(payload) });
      upsertStateItem('timesheetPeriods', period);
      renderTimesheetAdministration();
      toast('Calendário salvo.');
    } catch (error) { toast(error.message || 'Não foi possível salvar o calendário.'); }
  });
  $('#timesheetCockpitClient')?.addEventListener('change', renderTimesheetCockpit);
  $('#timesheetCockpitMonth')?.addEventListener('change', renderTimesheetCockpit);

  $('#workHourForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.workHourFormId === form.id ? state.editing.workHourId : '';
    const payload = formPayload(form);
    payload.mode = timesheetModeForAllocated(payload.allocatedId);
    payload.hours = String(payload.hours || '').replace(',', '.');
    delete payload.clientName;

    setSubmitButtonBusy(submitButton, 'Salvando...');
    let savedSuccessfully = false;
    try {
      const saved = await api(editingId ? `/api/work-hours/${encodeURIComponent(editingId)}` : '/api/work-hours', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('workHours', saved);
      const savedAllocatedId = saved.allocatedId;
      const savedDate = saved.date;
      clearWorkHourEditor(form.id, { allocatedId: savedAllocatedId, date: savedDate });
      savedSuccessfully = true;
      renderWorkHours();
      const total = state.workHours.filter((item) => item.allocatedId === savedAllocatedId && item.date === savedDate).reduce((sum, item) => sum + Number(item.hours || 0), 0);
      toast(`${editingId ? 'Apontamento atualizado' : 'Apontamento salvo'}. Total do dia: ${formatWorkHours(total)}.`);
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o apontamento.');
    } finally {
      restoreSubmitButton(submitButton, savedSuccessfully ? 'Salvar apontamento' : (editingId ? 'Atualizar apontamento' : 'Salvar apontamento'));
    }
  });

  $('#workHourCancelEditButton')?.addEventListener('click', () => clearWorkHourEditor('workHourForm'));
  $('#workHourMonthList')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-edit-work-hour]');
    const entry = state.workHours.find((item) => item.id === button?.dataset.editWorkHour);
    openWorkspaceEditor(entry, loadWorkHourForEdit, 'workHourForm');
  });

  ['#workHourFilterAllocated', '#workHourFilterClient', '#workHourFilterDateFrom', '#workHourFilterDateTo'].forEach((selector) => {
    $(selector)?.addEventListener('change', () => {
      state.workHourFilter = {
        allocatedId: $('#workHourFilterAllocated')?.value || '',
        clientId: $('#workHourFilterClient')?.value || '',
        dateFrom: $('#workHourFilterDateFrom')?.value || '',
        dateTo: $('#workHourFilterDateTo')?.value || ''
      };
      renderWorkHours();
    });
  });

  ['#workHourCloseAllocatedSelect', '#workHourCloseMonth'].forEach((selector) => {
    $(selector)?.addEventListener('change', renderWorkHourClosureStatus);
  });

  $('#workHourExportButton')?.addEventListener('click', () => {
    downloadCsv('horas-trabalhadas', workHourCsvRows());
    toast('CSV de horas trabalhadas gerado.');
  });

  $('#workHourImportButton')?.addEventListener('click', (event) => {
    importWorkHoursFromFile(event.currentTarget);
  });

  $('#workHourFinalizeButton')?.addEventListener('click', (event) => {
    finalizeWorkHourPeriod(event.currentTarget);
  });
}

function bindStatusReportActions() {
  $('#statusReportPendingMonth')?.addEventListener('change', (event) => loadPendingStatusReports(event.currentTarget.value));
  $('#statusReportPendingAll')?.addEventListener('change', (event) => {
    const pending = state.statusReportPending;
    if (!pending || pending.busy) return;
    pending.selected = new Set(event.currentTarget.checked ? pending.rows.map((row) => row.allocatedId) : []);
    renderPendingStatusReports();
  });
  $('#statusReportPendingTable')?.addEventListener('change', (event) => {
    const pending = state.statusReportPending;
    if (!pending || pending.busy || !event.target.matches('[data-pending-status-report]')) return;
    if (event.target.checked) pending.selected.add(event.target.value);
    else pending.selected.delete(event.target.value);
    updatePendingStatusReportSelection();
  });
  $('#statusReportPendingEmail')?.addEventListener('click', () => contactPendingStatusReports('email'));
  $('#statusReportPendingWhatsapp')?.addEventListener('click', () => contactPendingStatusReports('whatsapp'));
  $('#statusReportBillingButton')?.addEventListener('click', () => {
    void showView('billingReport', { panel: 'entry' });
  });
  $('#statusReportSavedMonth')?.addEventListener('change', () => {
    clearStatusReportBatchLinks();
    renderSavedStatusReports();
  });
  $('#statusReportBatchDraft')?.addEventListener('click', prepareStatusReportDraftBatch);
  $('#statusReportAllocatedSelect')?.addEventListener('change', syncStatusReportClientName);

  $('#statusReportForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.statusReportId;
    if (isCurrentUserAdmin() && !editingId) return;
    const payload = statusReportPayloadFromForm(form);
    if (statusReportPanelMode() !== 'consultant') delete payload.clientName;
    if (statusReportPanelMode() === 'consultant') {
      const missingFields = missingConsultantStatusReportFields(payload);
      if (missingFields.length) {
        toast(`Preencha os campos obrigatórios antes de salvar: ${missingFields.join(', ')}.`);
        return;
      }
    }
    const originalText = setSubmitButtonBusy(submitButton, 'Salvando...');
    try {
      const saved = await api(editingId ? `/api/status-reports/${encodeURIComponent(editingId)}` : '/api/status-reports', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('statusReports', saved);
      state.editing.statusReportId = saved.id;
      renderStatusReports();
      setSubmitLabel(form, 'Atualizar status report');
      toast(statusReportPanelMode() === 'consultant' ? 'Status do mês salvo.' : (editingId ? 'Status report atualizado.' : 'Status report salvo.'));
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o status report.');
    } finally {
      restoreSubmitButton(submitButton, originalText || (editingId ? 'Atualizar status report' : 'Salvar status report'));
    }
  });

  $('#statusReportDownloadImageButton')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const originalText = setSubmitButtonBusy(button, 'Gerando imagem...');
    try {
      await exportStatusReportImage();
    } catch (error) {
      toast(error.message || 'Não foi possível gerar a imagem do status report.');
    } finally {
      restoreSubmitButton(button, originalText || 'Baixar imagem');
    }
  });

  $('#statusReportSavedTable')?.addEventListener('click', (event) => {
    const downloadButton = event.target.closest('[data-download-saved-status-report]');
    if (downloadButton) {
      const report = state.statusReports.find((item) => item.id === downloadButton.dataset.downloadSavedStatusReport);
      if (!report) return;
      downloadStatusReportPdf(report)
        .then((filename) => toast(`PDF ${filename} baixado.`))
        .catch((error) => toast(error.message || 'Não foi possível baixar o PDF.'));
      return;
    }
    const row = event.target.closest('[data-open-saved-status-report]');
    const reportId = row?.dataset.openSavedStatusReport;
    const report = state.statusReports.find((item) => item.id === reportId);
    if (!report) return;
    openWorkspaceEditor(report, loadStatusReportForEdit, isCurrentUserConsultant());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  ['#statusReportFilterClient', '#statusReportFilterAllocated', '#statusReportFilterLight', '#statusReportFilterMonth', '#statusReportFilterStatus'].forEach((selector) => {
    $(selector)?.addEventListener('change', () => {
      state.statusReportFilter = {
        clientId: $('#statusReportFilterClient')?.value || '',
        allocatedId: $('#statusReportFilterAllocated')?.value || '',
        statusLight: $('#statusReportFilterLight')?.value || '',
        month: $('#statusReportFilterMonth')?.value || '',
        deliveryStatus: $('#statusReportFilterStatus')?.value || ''
      };
      renderStatusReportManagement();
    });
  });

  $('#statusReportMessageForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.statusReportMessageId;
    const payload = formPayload(form);
    payload.active = payload.active !== 'false';
    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    try {
      const saved = await api(editingId ? `/api/status-report-messages/${encodeURIComponent(editingId)}` : '/api/status-report-messages', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('statusReportMessages', saved);
      state.editing.statusReportMessageId = saved.id;
      renderStatusReportMessages();
      setSubmitLabel(form, 'Atualizar mensagem');
      toast(editingId ? 'Mensagem atualizada.' : 'Mensagem cadastrada.');
    } catch (error) {
      toast(error.message || 'Não foi possível salvar a mensagem.');
    } finally {
      restoreSubmitButton(submitButton, originalText || (editingId ? 'Atualizar mensagem' : 'Salvar mensagem'));
    }
  });

  $('#statusReportMessageTable')?.addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-status-report-message]');
    const message = state.statusReportMessages.find((item) => item.id === row?.dataset.editStatusReportMessage);
    openWorkspaceEditor(message, loadStatusReportMessageForEdit);
  });

  $('#statusReportMessageFilterClient')?.addEventListener('change', renderStatusReportMessages);
  $('#statusReportDispatchClient')?.addEventListener('change', renderStatusReportDispatchRecipients);
  $('#statusReportDispatchSelectAll')?.addEventListener('change', (event) => {
    $$('#statusReportDispatchRecipients input[type="checkbox"]').forEach((checkbox) => {
      if (!checkbox.disabled) checkbox.checked = event.currentTarget.checked;
    });
  });
  $('#statusReportDispatchButton')?.addEventListener('click', async () => {
    const selectedIds = $$('#statusReportDispatchRecipients input[type="checkbox"]:checked')
      .map((checkbox) => checkbox.value)
      .filter(Boolean);
    if (!selectedIds.length) {
      toast('Selecione ao menos um consultor para envio.');
      return;
    }
    const button = $('#statusReportDispatchButton');
    const originalText = setSubmitButtonBusy(button, 'Enviando...');
    try {
      const result = await api('/api/admin/status-reports/monthly-cycle', {
        method: 'POST',
        body: JSON.stringify({
          forceInvite: true,
          forceReminder: true,
          allocatedIds: selectedIds
        })
      });
      (result.reports || []).forEach((report) => upsertStateItem('statusReports', report));
      renderStatusReportMessages();
      toast(`Envio concluído: ${result.invitesSent || 0} convite(s) e ${result.remindersSent || 0} lembrete(s).`);
    } catch (error) {
      toast(error.message || 'Não foi possível enviar os e-mails de status.');
    } finally {
      restoreSubmitButton(button, originalText || 'Enviar e-mails');
    }
  });

  $('#statusReportTable')?.addEventListener('click', async (event) => {
    const wappButton = event.target.closest('[data-wapp-status-report]');
    if (wappButton) {
      const popup = window.open('about:blank', '_blank');
      if (popup) popup.opener = null;
      try {
        const result = await api(`/api/status-reports/${encodeURIComponent(wappButton.dataset.wappStatusReport)}/whatsapp`);
        if (!popup) throw new Error('Permita pop-ups e clique novamente em Wapp.');
        popup.location.href = result.url;
      } catch (error) { popup?.close(); toast(error.message || 'Não foi possível abrir o WhatsApp.'); }
      return;
    }
    const deleteButton = event.target.closest('[data-delete-status-report]');
    if (deleteButton) {
      const reportId = deleteButton.dataset.deleteStatusReport;
      if (!window.confirm('Excluir este status report?')) return;
      try {
        await api(`/api/status-reports/${encodeURIComponent(reportId)}`, { method: 'DELETE' });
        removeStateItem('statusReports', reportId);
        if (state.editing.statusReportId === reportId) clearStatusReportForm();
        renderStatusReportManagement();
        toast('Status report excluído.');
      } catch (error) {
        toast(error.message || 'Não foi possível excluir o status report.');
      }
      return;
    }

    const previewButton = event.target.closest('[data-preview-status-report]');
    if (previewButton) {
      const report = state.statusReports.find((item) => item.id === previewButton.dataset.previewStatusReport);
      openStatusReportFromManagement(report);
      return;
    }

    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-status-report]');
    const report = state.statusReports.find((item) => item.id === row?.dataset.editStatusReport);
    if (report) openStatusReportFromManagement(report);
  });
}

function bindBillingReportActions() {
  $('#billingEntryAllocatedSelect')?.addEventListener('change', () => {
    const clientField = $('#billingEntryClientName');
    if (clientField) clientField.value = workHourClientName($('#billingEntryAllocatedSelect')?.value || '');
    renderBillingEntrySelectors();
    renderWorkHourMonthLists();
  });
  $('#billingEntryForm input[name="date"]')?.addEventListener('change', renderWorkHourMonthLists);

  $('#billingEntryForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.workHourFormId === form.id ? state.editing.workHourId : '';
    const payload = formPayload(form);
    payload.mode = timesheetModeForAllocated(payload.allocatedId);
    payload.hours = String(payload.hours || '').replace(',', '.');
    delete payload.clientName;

    setSubmitButtonBusy(submitButton, 'Salvando...');
    let savedSuccessfully = false;
    try {
      const saved = await api(editingId ? `/api/work-hours/${encodeURIComponent(editingId)}` : '/api/work-hours', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('workHours', saved);
      clearWorkHourEditor(form.id, { allocatedId: saved.allocatedId, date: saved.date });
      savedSuccessfully = true;
      renderBillingReport();
      toast(editingId ? 'Apontamento atualizado.' : 'Apontamento salvo.');
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o apontamento.');
    } finally {
      restoreSubmitButton(submitButton, savedSuccessfully ? 'Salvar apontamento' : (editingId ? 'Atualizar apontamento' : 'Salvar apontamento'));
    }
  });

  $('#billingEntryCancelEditButton')?.addEventListener('click', () => clearWorkHourEditor('billingEntryForm'));
  $('#billingEntryMonthList')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-edit-work-hour]');
    const entry = state.workHours.find((item) => item.id === button?.dataset.editWorkHour);
    openWorkspaceEditor(entry, loadWorkHourForEdit, 'billingEntryForm');
  });

  ['#billingReportMonthFilter', '#billingReportClientFilter', '#billingReportAllocatedFilter'].forEach((selector) => {
    $(selector)?.addEventListener('change', () => {
      state.billingReportFilter = {
        monthYear: $('#billingReportMonthFilter')?.value || '',
        clientId: $('#billingReportClientFilter')?.value || '',
        allocatedId: $('#billingReportAllocatedFilter')?.value || ''
      };
      renderBillingReport();
    });
  });

  $('#billingReportExportButton')?.addEventListener('click', () => {
    downloadCsv('billing-report', billingReportCsvRows());
    toast('Billing Report exportado.');
  });

  $('#timesheetProjectForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.timesheetProjectId;
    const payload = formPayload(form);
    payload.active = payload.active !== 'false';
    const originalText = setSubmitButtonBusy(submitButton, editingId ? 'Atualizando...' : 'Salvando...');
    try {
      const project = await api(editingId ? `/api/timesheet-projects/${encodeURIComponent(editingId)}` : '/api/timesheet-projects', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('timesheetProjects', project);
      state.editing.timesheetProjectId = '';
      form.reset();
      setSubmitLabel(form, 'Salvar projeto');
      renderBillingReport();
      renderWorkHours();
      toast(editingId ? 'Projeto atualizado.' : 'Projeto cadastrado.');
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o projeto.');
    } finally {
      restoreSubmitButton(submitButton, originalText || (editingId ? 'Atualizar projeto' : 'Salvar projeto'));
    }
  });

  $('#timesheetProjectClearButton')?.addEventListener('click', () => {
    const form = $('#timesheetProjectForm');
    state.editing.timesheetProjectId = '';
    form?.reset();
    setSubmitLabel(form, 'Salvar projeto');
    renderTimesheetProjectMaintenance();
  });

  $('#timesheetProjectTable')?.addEventListener('click', (event) => {
    const row = event.target.closest('[data-edit-timesheet-project]');
    const project = state.timesheetProjects.find((item) => item.id === row?.dataset.editTimesheetProject);
    if (!project) return;
    state.editing.timesheetProjectId = project.id;
    fillForm('#timesheetProjectForm', {
      clientId: project.clientId,
      name: project.name,
      code: project.code || '',
      active: project.active ? 'true' : 'false'
    }, 'Atualizar projeto');
    toast('Projeto carregado para atualização.');
  });
}

function bindClientReportActions() {
  $('#clientListFilter')?.addEventListener('change', (event) => {
    state.clientListFilter = event.currentTarget.value || '';
    renderClients();
  });

  $('#exportClientsCsvButton')?.addEventListener('click', () => {
    downloadCsv('clientes', clientCsvRows($('#clientCsvSelect')?.value || ''));
    toast('CSV de clientes exportado.');
  });

  $('#generateClientOrgChartButton')?.addEventListener('click', () => {
    const clientId = $('#clientOrgChartSelect')?.value || '';
    const client = state.clients.find((item) => item.id === clientId);
    if (!client) {
      toast('Selecione um cliente para gerar o organograma.');
      renderClientOrgChartReport('');
      return;
    }
    renderClientOrgChartReport(clientId);
    downloadHtml(`organograma-${safeFilename(client.customerName)}`, buildClientOrgChartDocument(clientId));
    toast('Organograma gerado e arquivo baixado.');
  });

  $('#clientOrgChartSelect')?.addEventListener('change', (event) => {
    renderClientOrgChartReport(event.currentTarget.value);
  });
}

function bindBusinessCalendarActions() {
  $('#businessCalendarForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const editingId = state.editing.businessCalendarId;
    const payload = formPayload(form);
    payload.allDay = Boolean(form.elements.allDay?.checked);
    if (payload.allDay) {
      payload.startTime = '00:00';
      payload.endTime = '23:59';
    }

    const originalText = setSubmitButtonBusy(submitButton, 'Salvando...');
    let savedOk = false;
    try {
      const saved = await api(editingId ? `/api/business-calendar/${editingId}` : '/api/business-calendar', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload)
      });
      upsertStateItem('businessCalendar', saved);
      clearEditing(form, 'businessCalendarId', 'Salvar feriado');
      if (form.elements.allDay) form.elements.allDay.checked = true;
      if (form.elements.startTime) form.elements.startTime.value = '00:00';
      if (form.elements.endTime) form.elements.endTime.value = '23:59';
      syncBusinessCalendarTimeState();
      renderBusinessCalendar();
      renderFinanceProjection();
      savedOk = true;
      toast(editingId ? 'Feriado atualizado.' : 'Feriado cadastrado.');
    } catch (error) {
      toast(error.message || 'Não foi possível salvar o feriado.');
    } finally {
      restoreSubmitButton(submitButton, savedOk ? 'Salvar feriado' : originalText || 'Salvar feriado');
    }
  });

  $('#businessCalendarForm input[name="allDay"]')?.addEventListener('change', syncBusinessCalendarTimeState);

  $('#businessCalendarTable')?.addEventListener('click', async (event) => {
    const deleteButton = event.target.closest('[data-delete-business-calendar]');
    if (deleteButton) {
      const entry = state.businessCalendar.find((item) => item.id === deleteButton.dataset.deleteBusinessCalendar);
      if (!entry) return;
      if (!window.confirm(`Excluir feriado ${formatDateOnlyBR(entry.date)}?`)) return;
      try {
        await api(`/api/business-calendar/${entry.id}`, { method: 'DELETE' });
        removeStateItem('businessCalendar', entry.id);
        if (state.editing.businessCalendarId === entry.id) {
          clearEditing($('#businessCalendarForm'), 'businessCalendarId', 'Salvar feriado');
        }
        renderBusinessCalendar();
        renderFinanceProjection();
        toast('Feriado excluído.');
      } catch (error) {
        toast(error.message || 'Não foi possível excluir o feriado.');
      }
      return;
    }

    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-business-calendar]');
    const entry = state.businessCalendar.find((item) => item.id === row?.dataset.editBusinessCalendar);
    openWorkspaceEditor(entry, loadBusinessCalendarForEdit);
  });

  $('#openBusinessCalendarFromProjection')?.addEventListener('click', () => {
    rememberLauncherReturnForView('businessCalendar');
    showView('businessCalendar');
  });
}

function applyTaxReformScenarioPreset() {
  const form = $('#taxReformSimulatorForm');
  if (!form) return;
  const scenarioKey = form.elements.scenario.value;
  if (!scenarioKey) return;
  const preset = taxReformScenarioPresets[scenarioKey] || taxReformScenarioPresets.probable;
  if (scenarioKey !== 'custom') {
    form.elements.cbsRate.value = preset.cbsRate;
    form.elements.ibsRate.value = preset.ibsRate;
    form.elements.creditUtilization.value = preset.creditUtilization;
  }
}

function bindTaxReformSimulatorActions() {
  const form = $('#taxReformSimulatorForm');
  if (!form) return;

  $('#taxReformScenarioSelect')?.addEventListener('change', applyTaxReformScenarioPreset);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    applyTaxReformScenarioPreset();
    if (!form.reportValidity()) return;
    state.taxReformSimulation = calculateTaxReformSimulation(form);
    renderTaxReformSimulator();
    toast('Simulacao calculada.');
  });
}

function bindAllocationPriceActions() {
  const form = $('#allocationPriceForm');
  if (!form) return;

  ['taxProfile', 'purchaseValue', 'saleValue', 'ratio', 'annualAdjustment'].forEach((name) => {
    form.elements[name]?.addEventListener('input', renderAllocationPriceResult);
    form.elements[name]?.addEventListener('change', renderAllocationPriceResult);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    renderAllocationPriceResult();
  });
}

function bindRateCardFilters() {
  $('#rateCardClientFilter')?.addEventListener('change', (event) => {
    state.rateCardFilter.clientId = event.currentTarget.value;
    renderRateCards();
  });

  $('#rateCardForm input[name="rate"]')?.addEventListener('input', (event) => {
    syncRateCardMaximum(event.currentTarget.form);
  });
}

function bindCandidatePoolFilters() {
  $('#candidatePoolClientFilter')?.addEventListener('change', (event) => {
    state.candidatePoolFilter.clientId = event.currentTarget.value;
    renderCandidatePool();
  });
}

function bindHuntingFilters() {
  $('#huntingFilterType')?.addEventListener('change', (event) => {
    state.huntingFilter = {
      type: event.currentTarget.value,
      value: ''
    };
    renderHuntingFilters();
    renderHuntings();
  });

  $('#huntingFilterValue')?.addEventListener('change', (event) => {
    state.huntingFilter.value = event.currentTarget.value;
    renderHuntings();
  });

  $('#huntingCsvButton')?.addEventListener('click', exportHuntingCsv);
}

function bindDashboardFilters() {
  $('#openAllocatedDashboardButton')?.addEventListener('click', () => openAllocatedMaintenance());
  $('#financeProjectionCards')?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-projection-month]');
    if (card) openFinanceProjectionDetails(card.dataset.projectionMonth);
  });

  $('#allocatedPie')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-open-allocated-client]');
    if (!button) return;
    openAllocatedMaintenance(button.dataset.openAllocatedClient || '');
  });

  $('#metrics')?.addEventListener('click', (event) => {
    const opportunityDetailsCard = event.target.closest('[data-open-opportunity-details]');
    if (opportunityDetailsCard) {
      event.stopPropagation();
      openOpportunityDetailsModal();
      return;
    }
    const card = event.target.closest('[data-dashboard-analytics]');
    if (!card) return;
    event.stopPropagation();
    openDashboardAnalytics(card.dataset.dashboardAnalytics);
  });

  $('#stageBars')?.addEventListener('click', (event) => {
    const bar = event.target.closest('[data-dashboard-analytics]');
    if (!bar) return;
    event.stopPropagation();
    openDashboardAnalytics(bar.dataset.dashboardAnalytics);
  });

  $('#statusBars')?.addEventListener('click', (event) => {
    const bar = event.target.closest('[data-dashboard-analytics]');
    if (!bar) return;
    event.stopPropagation();
    openDashboardAnalytics(bar.dataset.dashboardAnalytics);
  });

  document.addEventListener('click', (event) => {
    const opportunityDetailsDrill = event.target.closest('[data-opportunity-details-drill]');
    if (opportunityDetailsDrill) {
      event.stopPropagation();
      openDashboardAnalytics(opportunityDetailsDrill.dataset.opportunityDetailsDrill);
      return;
    }

    const editButton = event.target.closest('[data-dashboard-analytics-edit]');
    if (editButton) {
      editDashboardAnalyticsRecord(
        editButton.dataset.dashboardAnalyticsEdit,
        editButton.dataset.dashboardAnalyticsId
      );
      return;
    }

    if (event.target.closest('[data-clear-dashboard-analytics-filters]')) {
      clearDashboardAnalyticsFilters();
      return;
    }

    if (event.target.closest('[data-apply-dashboard-analytics-filters]')) {
      applyDashboardAnalyticsFilters();
      return;
    }

    if (event.target.closest('[data-close-dashboard-analytics]')) {
      closeDashboardAnalytics();
      return;
    }

    if (event.target.closest('[data-close-opportunity-details]')) {
      closeOpportunityDetailsModal();
      return;
    }

    if (event.target.id === 'dashboardAnalyticsModal') {
      closeDashboardAnalytics();
      return;
    }

    if (event.target.id === 'opportunityDetailsModal') {
      closeOpportunityDetailsModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const analyticsModal = $('#dashboardAnalyticsModal');
      if (analyticsModal && !analyticsModal.classList.contains('hidden')) {
        closeDashboardAnalytics();
        return;
      }
      const opportunityDetailsModal = $('#opportunityDetailsModal');
      if (opportunityDetailsModal && !opportunityDetailsModal.classList.contains('hidden')) {
        closeOpportunityDetailsModal();
        return;
      }
      closeCurriculumOpportunityModal();
      closeCurriculumBlacklistModal();
    }
  });

  document.addEventListener('input', (event) => {
    if (event.target.closest('.dashboard-analytics-filter, .dashboard-analytics-global-filter')) {
      applyDashboardAnalyticsFilters();
    }
  });

  $('#dashboardMonthFilter')?.addEventListener('change', (event) => {
    state.dashboardMonth = event.currentTarget.value;
    renderDashboardFilters();
    renderMetrics();
    renderBars('statusBars', getDashboardOpportunitiesByStatus(), 'opportunityStatus');
    renderBars('stageBars', getDashboardCandidatesByStage(), 'candidateStage');
  });

  $('#dashboardModelFilter')?.addEventListener('change', (event) => {
    state.dashboardModel = event.currentTarget.value;
    renderDashboardFilters();
    renderMetrics();
    renderBars('statusBars', getDashboardOpportunitiesByStatus(), 'opportunityStatus');
    renderBars('stageBars', getDashboardCandidatesByStage(), 'candidateStage');
  });

  $('#faturamentoDashboardChartScroll')?.addEventListener('input', (event) => {
    state.faturamentoChartOffset = Number(event.currentTarget.value || 0);
    renderFaturamentoChart();
  });

  $('#grossMarginDashboardChartScroll')?.addEventListener('input', (event) => {
    state.grossMarginChartOffset = Number(event.currentTarget.value || 0);
    renderGrossMarginChart();
  });

  $('#exportFaturamentoDashboardCsvButton')?.addEventListener('click', () => {
    downloadCsv('faturamento', faturamentoCsvRows(state.faturamento));
    toast('Base de faturamento exportada.');
  });

  window.addEventListener('resize', () => {
    renderFaturamentoChart();
    renderGrossMarginChart();
  });

  ['#faturamentoForm input[name="realized"]', '#faturamentoForm input[name="result"]'].forEach((selector) => {
    $(selector)?.addEventListener('input', updateFaturamentoGrossMarginInput);
  });
}

function bindCvFilterLocation() {
  $('#cvFilterForm select[name="state"]')?.addEventListener('change', (event) => {
    populateCityOptions(event.currentTarget.value);
  });
  $('#cvFilterForm select[name="opportunityId"]')?.addEventListener('change', async (event) => {
    const opportunityId = event.currentTarget.value;
    const savedFilter = state.cvFilters
      .filter((filter) => filter.opportunityId === opportunityId)
      .sort((first, second) => String(second.updatedAt || second.createdAt || '').localeCompare(String(first.updatedAt || first.createdAt || '')))[0];
    if (savedFilter) {
      await loadCvFilterForEdit(savedFilter, { silent: true });
      toast('Filtro mais recente desta oportunidade carregado.');
      return;
    }
    const form = $('#cvFilterForm');
    clearEditing(form, 'cvFilterId', 'Salvar filtro');
    if (form?.elements.opportunityId) form.elements.opportunityId.value = opportunityId;
    await populateCityOptions('');
    state.selectedCvSearchResultKeys.clear();
    renderCvSearchResults();
  });
}

function selectedCvSearchRows() {
  const filter = selectedCvFilter();
  if (!filter) return [];

  return $$('[data-select-cv-result]:checked')
    .map((checkbox) => {
      const group = checkbox.dataset.resultGroup;
      const rows = group === 'rejeitado' ? filter.searchRejectedResults : group === 'pendente' ? filter.searchReviewResults : filter.searchResults;
      const result = (rows ?? []).find((item) => item.id === checkbox.dataset.selectCvResult);
      if (!result) return null;
      return {
        ...result,
        origin: group === 'rejeitado' ? 'Rejeitado' : 'Resultado'
      };
    })
    .filter(Boolean);
}

function updateSaveSelectedCandidatesState() {
  const button = $('#saveSelectedCandidatesButton');
  if (!button) return;
  button.disabled = selectedCvSearchRows().length === 0;
}

function currentCvSearchSourcePayload() {
  const form = $('#cvFilterForm');
  return {
    ...formPayload(form),
    resultLimit: 50,
    searchApinfo: false,
    searchLinkedin: false,
    searchAlcateia: true
  };
}

function bindCvSearch() {
  $('#newCvFilterButton')?.addEventListener('click', () => {
    if (selectedCvFilter()?.searchStatus === 'running') return;
    clearEditing($('#cvFilterForm'), 'cvFilterId', 'Salvar filtro');
    state.selectedCvSearchResultKeys.clear();
    populateCityOptions('');
    renderCvSearchResults();
  });
  $('#cvSearchButton')?.addEventListener('click', async () => {
    const filter = selectedCvFilter();
    if (!filter) {
      toast('Salve ou selecione um filtro antes de buscar candidatos.');
      return;
    }

    const button = $('#cvSearchButton');
    const status = $('#cvSearchStatus');
    const table = $('#cvSearchResultTable');
    const rejectedStatus = $('#cvRejectedStatus');
    const rejectedTable = $('#cvRejectedResultTable');

    Object.assign(filter, currentCvSearchSourcePayload());
    filter.searchResults = [];
    filter.searchRejectedResults = [];
    filter.searchStatus = 'running';
    state.selectedCvSearchResultKeys.clear();
    filter.searchMessage = `Buscando candidatos em ${enabledSourceLabels(filter).join(', ') || 'nenhuma fonte'}...`;

    if (status) status.textContent = filter.searchMessage;

    setCvSearchInlineStatus('Busca de Candidatos em Andamento', 'running');
    if (table) table.innerHTML = '<tr><td colspan="6">Buscando candidatos...</td></tr>';
    if (rejectedStatus) rejectedStatus.textContent = 'Limpando rejeitados da busca anterior';
    if (rejectedTable) rejectedTable.innerHTML = '<tr><td colspan="6">Buscando candidatos...</td></tr>';
    updateSaveSelectedCandidatesState();

    if (button) {
      button.disabled = true;
      button.textContent = 'Buscando...';
    }

    try {
      let updatedFilter = await api(`/api/cv-filters/${filter.id}/search`, {
        method: 'POST',
        body: JSON.stringify(currentCvSearchSourcePayload())
      });
      while (updatedFilter.searchStatus === 'running' && updatedFilter.searchJobId) {
        Object.assign(filter, updatedFilter);
        renderCvSearchResults();
        await new Promise(resolve => setTimeout(resolve, 3000));
        updatedFilter = await api(`/api/cv-search-jobs/${encodeURIComponent(updatedFilter.searchJobId)}`);
      }
      Object.assign(filter, updatedFilter);
      state.editing.cvFilterId = filter.id;
      renderCvSearchResults();
      const completionMessage = updatedFilter.searchMessage || 'Busca concluída.';
      window.alert(completionMessage);
      $('#cvSearchResultsPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('Busca concluída.');
    } catch (error) {
      filter.searchStatus = 'error';
      filter.searchMessage = error.message || 'Não foi possível concluir a busca.';
      setCvSearchInlineStatus(filter.searchMessage, 'error');
      renderCvSearchResults();
      toast(filter.searchMessage);
    } finally {
      if (button) {
        button.textContent = 'Buscar Candidatos';
        button.disabled = !selectedCvFilter();
      }
    }
  });

  ['#cvSearchResultTable', '#cvReviewResultTable', '#cvRejectedResultTable'].forEach((selector) => {
    $(selector)?.addEventListener('change', (event) => {
      const checkbox = event.target.closest('[data-select-cv-result]');
      if (checkbox) {
        const key = cvResultSelectionKey(checkbox.dataset.resultGroup, checkbox.dataset.selectCvResult);
        if (checkbox.checked) state.selectedCvSearchResultKeys.add(key);
        else state.selectedCvSearchResultKeys.delete(key);
      }
      updateSaveSelectedCandidatesState();
    });
  });
}

function bindSaveSelectedCandidates() {
  $('#saveSelectedCandidatesButton')?.addEventListener('click', async () => {
    const filter = selectedCvFilter();
    const candidates = selectedCvSearchRows();

    if (!filter) {
      toast('Selecione um filtro salvo antes de salvar candidatos.');
      return;
    }
    if (!candidates.length) {
      toast('Marque pelo menos um candidato para salvar.');
      return;
    }

    const candidatesWithHistory = candidates
      .map((candidate) => ({ candidate, history: candidateMovementHistory(candidate) }))
      .filter((item) => item.history.length);
    if (candidatesWithHistory.length) {
      window.alert(candidatesWithHistory.map(({ candidate, history }) => (
        `${candidate.name || 'Candidato'} possui histórico:\n${history.map(formatCandidateMovementAlert).join('\n')}`
      )).join('\n\n'));
    }

    const button = $('#saveSelectedCandidatesButton');
    if (button) {
      button.disabled = true;
      button.textContent = 'Salvando...';
    }

    try {
      const saved = await api('/api/selected-candidates', {
        method: 'POST',
        body: JSON.stringify({
          opportunityId: filter.opportunityId,
          cvFilterId: filter.id,
          candidateMessage: '',
          candidates
        })
      });

      for (const candidate of saved) {
        const index = state.selectedCandidates.findIndex((item) => item.id === candidate.id);
        if (index >= 0) {
          state.selectedCandidates[index] = candidate;
        } else {
          state.selectedCandidates.push(candidate);
        }
      }

      state.selectedCandidateFilter = selectedCandidateFilterForOpportunity(filter.opportunityId);
      renderSelectedCandidates();
      const savedToMongo = saved.filter((candidate) => candidate.savedToMongo).length;

      if (savedToMongo > 0) {
        toast(`${saved.length} candidato(s) salvo(s). ${savedToMongo} também gravado(s) no MongoDB.`);
      } else {
        toast(`${saved.length} candidato(s) salvo(s).`);
      }
    } catch (error) {
      toast(error.message || 'Não foi possível salvar os candidatos selecionados.');
    } finally {
      if (button) {
        button.textContent = 'Salvar Selecionados';
        updateSaveSelectedCandidatesState();
      }
    }
  });
}

function bindSelectedCandidateMessage() {
  $('#selectedCandidateMessageForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submitButton = $('button[type="submit"]', form);
    const candidates = getFilteredSelectedCandidates();
    const opportunityId = uniqueOpportunityIdFromSelectedCandidates(candidates);
    if (!opportunityId) {
      toast('Filtre uma única oportunidade antes de salvar a mensagem.');
      return;
    }

    const originalText = setSubmitButtonBusy(submitButton, 'Salvando...');
    try {
      const updated = await api('/api/selected-candidates/message', {
        method: 'POST',
        body: JSON.stringify({
          opportunityId,
          candidateMessage: form.elements.candidateMessage.value
        })
      });

      for (const candidate of updated) {
        const index = state.selectedCandidates.findIndex((item) => item.id === candidate.id);
        if (index >= 0) {
          state.selectedCandidates[index] = candidate;
        }
      }

      renderSelectedCandidates();
      toast('Mensagem salva para os candidatos selecionados.');
    } catch (error) {
      toast(error.message || 'Não foi possível salvar a mensagem.');
    } finally {
      restoreSubmitButton(submitButton, originalText || 'Salvar mensagem');
    }
  });
}

function selectedCandidateIdsForSending() {
  return $$('[data-send-selected-candidate]:checked').map((checkbox) => checkbox.dataset.sendSelectedCandidate);
}

function openNextWhatsappLink(targetWindow = null) {
  const next = state.whatsappQueue.shift();
  if (!next) return false;

  if (targetWindow && !targetWindow.closed) {
    targetWindow.location.href = next.url;
  } else {
    window.open(next.url, '_blank', 'noopener');
  }

  const button = $('#openSelectedCandidateWhatsappButton');
  if (button) {
    button.textContent = state.whatsappQueue.length
      ? `Enviar próximo WhatsApp (${state.whatsappQueue.length})`
      : 'Enviar WhatsApp';
  }
  toast(state.whatsappQueue.length
    ? `WhatsApp aberto para ${next.name || next.phone}. Restam ${state.whatsappQueue.length}.`
    : `WhatsApp aberto para ${next.name || next.phone}.`);
  return true;
}

function bindSelectedCandidateActions() {
  $('#selectedCandidateTable')?.addEventListener('click', async (event) => {
    const rejectButton = event.target.closest('[data-reject-selected-candidate]');
    if (rejectButton) {
      const candidate = state.selectedCandidates.find((item) => item.id === rejectButton.dataset.rejectSelectedCandidate);
      if (!candidate) return;
      const originalText = setSubmitButtonBusy(rejectButton, 'Reprovando...');
      try {
        await rejectSelectedOpportunityCandidate(candidate);
      } catch (error) {
        toast(error.message || 'Não foi possível reprovar o candidato nesta oportunidade.');
      } finally {
        restoreSubmitButton(rejectButton, originalText);
      }
      return;
    }
    const advanceButton = event.target.closest('[data-advance-selected-candidate]');
    if (advanceButton) {
      const candidate = state.selectedCandidates.find((item) => item.id === advanceButton.dataset.advanceSelectedCandidate);
      if (!candidate) return;

      advanceButton.disabled = true;
      advanceButton.textContent = 'Avançando...';

      try {
        const advanced = await api(`/api/selected-candidates/${candidate.id}/advance`, { method: 'POST' });
        upsertStateItem('candidates', advanced);
        render();
        const typeSelect = $('#candidateFilterType');
        const valueSelect = $('#candidateFilterValue');
        if (typeSelect && valueSelect) {
          typeSelect.value = 'opportunity';
          renderCandidateFilters();
          valueSelect.value = advanced.opportunityId || '';
          renderCandidates();
        }
        showView('candidates');
        toast(`${advanced.name || candidate.name} avançado para Candidatos Entrevistados.`);
      } catch (error) {
        toast(error.message || 'Não foi possível avançar o candidato.');
      } finally {
        advanceButton.disabled = false;
        advanceButton.textContent = 'Avançar';
      }
      return;
    }

    const button = event.target.closest('[data-delete-selected-candidate]');
    if (!button) return;

    const candidate = state.selectedCandidates.find((item) => item.id === button.dataset.deleteSelectedCandidate);
    if (!candidate) return;
    if (!window.confirm(`Excluir ${candidate.name || 'candidato selecionado'}?`)) return;

    try {
      await api(`/api/selected-candidates/${candidate.id}`, { method: 'DELETE' });
      state.selectedCandidates = state.selectedCandidates.filter((item) => item.id !== candidate.id);
      renderSelectedCandidates();
      toast('Candidato selecionado excluído.');
    } catch (error) {
      toast(error.message || 'Não foi possível excluir o candidato.');
    }
  });

  $('#sendSelectedCandidateMessageButton')?.addEventListener('click', async () => {
    const ids = selectedCandidateIdsForSending();
    if (!ids.length) {
      toast('Marque ao menos um candidato com Enviar.');
      return;
    }

    const button = $('#sendSelectedCandidateMessageButton');
    if (button) {
      button.disabled = true;
      button.textContent = 'Preparando envio...';
    }

    try {
      const payload = {
        ids,
        candidateMessage: $('#selectedCandidateMessageForm')?.elements.candidateMessage.value || ''
      };
      let result;
      try {
        result = await api('/api/selected-candidates/send-test', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      } catch (error) {
        if (!/rota não encontrada|rota não encontrada/i.test(error.message || '')) throw error;
        result = await api('/api/selected-candidates/send', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      }
      if (result.sent) {
        toast(`E-mail enviado para ${result.to} com ${result.found.length} candidato(s) com e-mail encontrado.`);
      } else if (result.mailto) {
        window.location.href = result.mailto;
        toast(`E-mail aberto para ${result.found.length} candidato(s) com endereço encontrado.`);
      } else {
        toast('Envio preparado, mas nenhuma forma de entrega foi configurada.');
      }
    } catch (error) {
      toast(error.message || 'Não foi possível preparar o envio.');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Enviar email';
      }
    }
  });

  $('#openSelectedCandidateWhatsappButton')?.addEventListener('click', async () => {
    if (state.whatsappQueue.length && openNextWhatsappLink()) return;

    const ids = selectedCandidateIdsForSending();
    if (!ids.length) {
      toast('Marque ao menos um candidato com Enviar.');
      return;
    }

    const button = $('#openSelectedCandidateWhatsappButton');
    let pendingWhatsappWindow = null;
    if (button) {
      button.disabled = true;
      button.textContent = 'Preparando WhatsApp...';
    }
    pendingWhatsappWindow = window.open('about:blank', '_blank');
    if (pendingWhatsappWindow) {
      pendingWhatsappWindow.opener = null;
    }

    try {
      const result = await api('/api/selected-candidates/whatsapp', {
        method: 'POST',
        body: JSON.stringify({
          ids,
          candidateMessage: $('#selectedCandidateMessageForm')?.elements.candidateMessage.value || ''
        })
      });
      state.whatsappQueue = Array.isArray(result.links) ? result.links.slice() : [];
      if (result.missing?.length) {
        toast(`${result.missing.length} candidato(s) sem telefone/WhatsApp encontrado.`);
      }
      openNextWhatsappLink(pendingWhatsappWindow);
      pendingWhatsappWindow = null;
    } catch (error) {
      if (pendingWhatsappWindow && !pendingWhatsappWindow.closed) {
        pendingWhatsappWindow.close();
      }
      toast(error.message || 'Não foi possível preparar o WhatsApp.');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = state.whatsappQueue.length
          ? `Enviar próximo WhatsApp (${state.whatsappQueue.length})`
          : 'Enviar WhatsApp';
      }
    }
  });
}

function bindEditableRows() {
  $('#clientTable').addEventListener('click', (event) => {
    const contactButton = event.target.closest('[data-contact-client-for]');
    if (contactButton) {
      const client = state.clients.find((item) => item.id === contactButton.dataset.contactClientFor);
      if (!client) return;
      state.editing.clientId = client.id;
      state.editing.contactClientId = '';
      renderContactClients();
      openContactClientModal();
      return;
    }

    const consultContactButton = event.target.closest('[data-consult-contact-client-for]');
    if (consultContactButton) {
      const client = state.clients.find((item) => item.id === consultContactButton.dataset.consultContactClientFor);
      openContactClientListModal(client);
      return;
    }

    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-client]');
    const client = state.clients.find((item) => item.id === row?.dataset.editClient);
    openWorkspaceEditor(client, loadClientForEdit);
  });

  $('#contactClientTable')?.addEventListener('click', async (event) => {
    const deleteButton = event.target.closest('[data-delete-contact-client]');
    if (deleteButton) {
      const contact = state.contactClients.find((item) => item.id === deleteButton.dataset.deleteContactClient);
      if (!contact) return;
      if (!window.confirm(`Excluir contato ${contact.name || 'selecionado'}?`)) return;

      try {
        await api(`/api/contact-clients/${contact.id}`, { method: 'DELETE' });
        removeStateItem('contactClients', contact.id);
        if (state.editing.contactClientId === contact.id) {
          clearEditing($('#contactClientForm'), 'contactClientId', 'Cadastrar contato');
        }
        updateClientManagerContactOptions(selectedClientForContacts()?.managerContactId || '');
        renderContactClients();
        toast('Contato excluído.');
      } catch (error) {
        toast(error.message || 'Não foi possível excluir o contato.');
      }
      return;
    }

    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-contact-client]');
    const contact = state.contactClients.find((item) => item.id === row?.dataset.editContactClient);
    openWorkspaceEditor(contact, loadContactClientForEdit);
  });

  $('#contactClientListModalTable')?.addEventListener('click', async (event) => {
    const editButton = event.target.closest('[data-modal-edit-contact-client]');
    if (editButton) {
      const contact = state.contactClients.find((item) => item.id === editButton.dataset.modalEditContactClient);
      if (!contact) return;
      state.editing.clientId = contact.clientId;
      closeContactClientListModal();
      loadContactClientForEdit(contact);
      return;
    }

    const deleteButton = event.target.closest('[data-modal-delete-contact-client]');
    if (!deleteButton) return;

    const contact = state.contactClients.find((item) => item.id === deleteButton.dataset.modalDeleteContactClient);
    if (!contact) return;
    if (!window.confirm(`Excluir contato ${contact.name || 'selecionado'}?`)) return;

    try {
      await api(`/api/contact-clients/${contact.id}`, { method: 'DELETE' });
      removeStateItem('contactClients', contact.id);
      if (state.editing.contactClientId === contact.id) {
        clearEditing($('#contactClientForm'), 'contactClientId', 'Cadastrar contato');
      }
      updateClientManagerContactOptions(selectedClientForContacts()?.managerContactId || '');
      renderContactClients();
      renderContactClientListModal();
      toast('Contato excluído.');
    } catch (error) {
      toast(error.message || 'Não foi possível excluir o contato.');
    }
  });

  $('#faturamentoTable')?.addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-faturamento]');
    const item = state.faturamento.find((faturamentoItem) => faturamentoItem.id === row?.dataset.editFaturamento);
    openWorkspaceEditor(item, loadFaturamentoForEdit);
  });

  $('#opportunityTable').addEventListener('click', (event) => {
    const candidatesButton = event.target.closest('[data-open-opportunity-candidates]');
    if (candidatesButton) {
      renderOpportunityCandidatesModal(candidatesButton.dataset.openOpportunityCandidates);
      return;
    }
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-opportunity]');
    const opportunity = state.opportunities.find((item) => item.id === row?.dataset.editOpportunity);
    openWorkspaceEditor(opportunity, loadOpportunityForEdit);
  });

  $('#opportunityLinkedCandidatesButton')?.addEventListener('click', () => {
    if (state.editing.opportunityId) renderOpportunityCandidatesModal(state.editing.opportunityId);
  });
  $('#opportunitySearchCandidatesButton')?.addEventListener('click', () => {
    if (state.editing.opportunityId) openOpportunityCandidateSearch(state.editing.opportunityId);
  });
  $('#opportunityClaimButton')?.addEventListener('click', async () => {
    const opportunityId = state.editing.opportunityId;
    const opportunity = state.opportunities.find((item) => item.id === opportunityId);
    if (!opportunity || currentUserOwnsOpportunity(opportunity)) {
      updateOpportunityClaimButton(opportunity);
      return;
    }
    if (!window.confirm('Confirma a transferência desta oportunidade para sua responsabilidade?')) return;

    const button = $('#opportunityClaimButton');
    const originalText = setSubmitButtonBusy(button, 'Transferindo...');
    try {
      const result = await api(`/api/opportunities/${encodeURIComponent(opportunityId)}/claim`, { method: 'POST' });
      upsertStateItem('opportunities', result.opportunity);
      const ownerField = $('#opportunityForm select[name="owner"]');
      if (ownerField) ownerField.value = result.opportunity.owner || '';
      updateOpportunityClaimButton(result.opportunity);
      renderOpportunities();
      const failed = (result.notifications || []).filter((notification) => notification.sent !== true);
      toast(failed.length
        ? `Oportunidade transferida. ${failed.length} alerta(s) de e-mail pendente(s).`
        : 'Oportunidade transferida e responsáveis avisados por e-mail.');
    } catch (error) {
      toast(error.message || 'Não foi possível transferir a oportunidade.');
    } finally {
      restoreSubmitButton(button, originalText || 'Pegar Oportunidade');
      updateOpportunityClaimButton(state.opportunities.find((item) => item.id === opportunityId));
    }
  });

  document.addEventListener('click', async (event) => {
    if (event.target.closest('[data-close-opportunity-candidates]') || event.target.id === 'opportunityCandidatesModal') {
      closeOpportunityCandidatesModal();
      return;
    }
    const addCandidatesButton = event.target.closest('[data-add-opportunity-candidates]');
    if (addCandidatesButton) {
      const opportunityId = state.editing.viewingOpportunityCandidatesId;
      if (opportunityId) openOpportunityCandidateSearch(opportunityId);
      return;
    }
    const outreachButton = event.target.closest('[data-outreach-opportunity-candidate]');
    if (outreachButton) {
      await prepareOpportunityCandidateOutreach(outreachButton);
      return;
    }
    const moveButton = event.target.closest('[data-opportunity-move-candidate]');
    if (moveButton) {
      const candidate = state.candidates.find((item) => item.id === moveButton.dataset.opportunityMoveCandidate);
      if (candidate) openCandidateStageMoveModal(candidate);
      return;
    }
    const moveSelectedButton = event.target.closest('[data-opportunity-move-selected-candidate]');
    if (moveSelectedButton) {
      const candidate = state.selectedCandidates.find((item) => item.id === moveSelectedButton.dataset.opportunityMoveSelectedCandidate);
      if (!candidate) return;
      const originalText = setSubmitButtonBusy(moveSelectedButton, 'Movendo...');
      try {
        const advanced = await api(`/api/selected-candidates/${encodeURIComponent(candidate.id)}/advance`, { method: 'POST' });
        upsertStateItem('candidates', advanced);
        renderOpportunities();
        renderOpportunityCandidatesModal(advanced.opportunityId || candidate.opportunityId);
        toast(`${advanced.name || candidate.name} movido para ${advanced.stage || 'Entrevista Alcateia'}.`);
      } catch (error) {
        toast(error.message || 'Não foi possível mover o candidato selecionado.');
      } finally {
        restoreSubmitButton(moveSelectedButton, originalText || 'Mover');
      }
      return;
    }
    const rejectSelectedButton = event.target.closest('[data-reject-selected-opportunity-candidate]');
    if (rejectSelectedButton) {
      const candidate = state.selectedCandidates.find((item) => item.id === rejectSelectedButton.dataset.rejectSelectedOpportunityCandidate);
      if (!candidate) return;
      rejectSelectedButton.disabled = true;
      try { await rejectSelectedOpportunityCandidate(candidate); } catch (error) { toast(error.message || 'Não foi possível reprovar o candidato selecionado nesta oportunidade.'); } finally { rejectSelectedButton.disabled = false; }
      return;
    }
    const rejectButton = event.target.closest('[data-reject-opportunity-candidate]');
    if (!rejectButton) return;
    const candidate = state.candidates.find((item) => item.id === rejectButton.dataset.rejectOpportunityCandidate);
    if (!candidate) return;
    rejectButton.disabled = true;
    try { await rejectOpportunityCandidate(candidate); } catch (error) { toast(error.message || 'Não foi possível reprovar o candidato nesta oportunidade.'); } finally { rejectButton.disabled = false; }
  });

  $('#huntingTable')?.addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-hunting]');
    const opportunity = state.opportunities.find((item) => item.id === row?.dataset.editHunting);
    if (opportunity) {
      const candidate = state.candidates.find((item) => item.id === row?.dataset.editHuntingCandidate)
        ?? state.candidates.find((item) => item.opportunityId === opportunity.id);
      openWorkspaceEditor(opportunity, loadHuntingForEdit, candidate);
    }
  });

  $('#candidateTable').addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-candidate]');
    const candidate = state.candidates.find((item) => item.id === row?.dataset.editCandidate);
    openWorkspaceEditor(candidate, loadCandidateForEdit);
  });

  $('#allocatedTable').addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-allocated]');
    const allocated = state.allocateds.find((item) => item.id === row?.dataset.editAllocated);
    openWorkspaceEditor(allocated, loadAllocatedForEdit);
  });

  $('#rateCardTable')?.addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-rate-card]');
    const rateCard = state.rateCards.find((item) => item.id === row?.dataset.editRateCard);
    openWorkspaceEditor(rateCard, loadRateCardForEdit);
  });

  $('#candidatePoolTable')?.addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-candidate-pool]');
    const item = state.candidatePool.find((candidatePoolItem) => candidatePoolItem.id === row?.dataset.editCandidatePool);
    openWorkspaceEditor(item, loadCandidatePoolForEdit);
  });

  $('#userActiveOnly')?.addEventListener('change', renderUsers);
  $('#userTable').addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, select, textarea')) return;
    const row = event.target.closest('[data-edit-user]');
    const user = state.users.find((item) => item.id === row?.dataset.editUser);
    openWorkspaceEditor(user, loadUserForEdit);
  });
}

function bindCurriculumSearch() {
  const button = $('#curriculumSearchButton');
  const previous = $('#curriculumPreviousPage');
  const next = $('#curriculumNextPage');
  const search = async (page = 1, filters = null) => {
    if (button?.disabled) return;
    cancelCurriculumDetailLoad();
    state.curriculumActiveTab = 'list';
    renderCurriculumTabs();
    const name = filters?.name ?? $('#curriculumSearchName')?.value.trim() ?? '';
    const skills = filters?.skills ?? $('#curriculumSearchSkills')?.value.trim() ?? '';
    if (!name && !skills) {
      state.curriculumSearch = { name, skills, hasSearched: false, items: [] };
      renderCurriculums();
      return;
    }
    const token = session.token;
    const original = setSubmitButtonBusy(button, 'Pesquisando...');
    if (previous) previous.disabled = true;
    if (next) next.disabled = true;
    try {
      const query = new URLSearchParams({ name, skills, page: String(page) });
      const result = await api(`/api/curriculums?${query}`);
      if (session.token === token) state.curriculumSearch = { name, skills, hasSearched: true, ...result };
    } catch (error) {
      if (session.token === token) {
        state.curriculumSearch = {
          name, skills, hasSearched: true, items: [], page: 1, hasNext: false,
          error: error.message || 'Não foi possível pesquisar os currículos.'
        };
      }
    } finally {
      restoreSubmitButton(button, original || 'Pesquisar');
      if (session.token === token) renderCurriculums();
    }
  };

  button?.addEventListener('click', () => {
    void search();
  });
  previous?.addEventListener('click', () => {
    if (state.curriculumSearch.page > 1) void search(state.curriculumSearch.page - 1, state.curriculumSearch);
  });
  next?.addEventListener('click', () => {
    if (state.curriculumSearch.hasNext) void search(state.curriculumSearch.page + 1, state.curriculumSearch);
  });
  ['#curriculumSearchName', '#curriculumSearchSkills'].forEach((selector) => {
    $(selector)?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void search();
      }
    });
  });
}


function isInboxRequestActive(manual) {
  return ['queued', 'running', 'waiting'].includes(manual?.status);
}

function stopInboxStatusPolling() {
  clearTimeout(inboxPollTimer);
  inboxStatusGeneration += 1;
}

function pollInboxProcessing(delay = 0) {
  stopInboxStatusPolling();
  const token = session.token;
  if (!token || state.activeView !== 'curriculums') return;
  const generation = inboxStatusGeneration;
  const isCurrent = () => token === session.token && state.activeView === 'curriculums' && generation === inboxStatusGeneration;
  inboxPollTimer = window.setTimeout(async () => {
    if (!isCurrent()) return;
    try {
      const response = await api('/api/processamento-inbox-status', { cache: 'no-store' });
      if (!isCurrent()) return;
      state.emailProcessing = {
        ...response,
        status: response.running ? 'processando' : response.lastFinishedAt ? 'finalizado' : 'idle',
        finishedAt: response.lastFinishedAt
      };
      renderEmailProcessingStatus();
      if (response.manual?.status === 'success' && response.manual.totalCandidates > 0) {
        state.talentStats.total_candidatos = response.manual.totalCandidates;
        if (!state.curriculumSearch.hasSearched) {
          $('#curriculumSearchStatus').textContent = `${response.manual.totalCandidates} talento(s) disponível(is). Informe um filtro para pesquisar.`;
        }
      }
      if (isInboxRequestActive(response.manual) || response.running) pollInboxProcessing(5000);
    } catch {
      if (isCurrent() && isInboxRequestActive(state.emailProcessing?.manual)) {
        $('#emailProcessingStatus').textContent = 'Reconectando para consultar o progresso da leitura…';
        pollInboxProcessing(5000);
      }
    }
  }, delay);
}

function pollEmailProcessing(jobId) {
  if (!jobId) return;

  const poll = async () => {
    try {
      const response = await api(`/api/processamento-status/${jobId}`);
      state.emailProcessing = {
        running: response.running,
        status: response.status,
        startedAt: response.started_at,
        finishedAt: response.finished_at,
        resultado: response.resultado,
        erro: response.erro,
        logs: response.logs
      };
      renderCurriculums();

      if (response.running) {
        window.setTimeout(poll, 5000);
      } else {
        await refresh();
        toast(response.erro || response.resultado?.message || 'Processamento de e-mails finalizado.');
      }
    } catch (error) {
      toast(error.message || 'Não foi possível consultar o status do processamento.');
    }
  };

  window.setTimeout(poll, 1500);
}
function formatDateTimeBR(date = new Date()) {
  return date.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

function bindEmailProcessing() {
  $('#processEmailsButton')?.addEventListener('click', async () => {
    const button = $('#processEmailsButton');
    if (inboxSubmitting) return;
    const token = session.token;
    inboxSubmitting = true;
    stopInboxStatusPolling();
    try {
      if (button) button.disabled = true;
      const response = await api('/api/processar-emails', { method: 'POST', body: JSON.stringify({ mode: 'inbox' }) });
      if (session.token !== token) return;
      state.emailProcessing = {
        manual: response.manual,
        running: true,
        status: response.status,
        startedAt: formatDateTimeBR(),
        resultado: null,
        erro: ''
      };
      toast(response.message || 'Processamento iniciado.');
      if (response.manual) pollInboxProcessing();
      else pollEmailProcessing(response.job_id);
    } catch (error) {
      if (session.token === token) {
        toast(error.message || 'Não foi possível iniciar a leitura de e-mails.');
        pollInboxProcessing();
      }
    } finally {
      if (session.token === token) {
        inboxSubmitting = false;
        renderEmailProcessingStatus();
      }
    }
  });
}

function bindCurriculumSelection() {
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-curriculum-opportunity]') || event.target.id === 'curriculumOpportunityModal') {
      closeCurriculumOpportunityModal();
      return;
    }

    if (event.target.closest('[data-close-curriculum-blacklist]') || event.target.id === 'curriculumBlacklistModal') {
      closeCurriculumBlacklistModal();
      return;
    }

    if (event.target.closest('[data-close-curriculum-observations]') || event.target.id === 'curriculumObservationsModal') {
      closeCurriculumObservationsModal();
      return;
    }

    const observationsButton = event.target.closest('[data-open-curriculum-observations]');
    if (observationsButton) {
      event.preventDefault();
      openCurriculumObservationsModal(observationsButton.dataset.openCurriculumObservations);
      return;
    }

    const link = event.target.closest('[data-open-curriculum]');
    if (!link) return;
    event.preventDefault();
    openCurriculumFromLink(link.dataset.openCurriculum);
  });

  $('#curriculumObservationForm')?.addEventListener('submit', saveCurriculumObservation);

  $('#candidateForm select[name="curriculumId"]')?.addEventListener('change', (event) => {
    syncCandidateNameFromCurriculum(event.currentTarget.value, true);
  });
  $('#curriculumListTabButton')?.addEventListener('click', () => {
    openCurriculumTab('list');
  });

  $('#curriculumDetailTabButton')?.addEventListener('click', () => {
    openCurriculumTab('detail');
  });
  $('#retryCurriculumDetailButton')?.addEventListener('click', () => {
    const load = curriculumDetailLoad;
    if (load?.error) void selectCurriculum(load.id, { name: load.name, mongoId: load.mongoId });
  });
  $('#curriculumWhatsappButton')?.addEventListener('click', () => {
    const curriculum = selectedCurriculum();
    const url = curriculumWhatsappUrl(curriculum);
    if (!url) {
      toast('Cadastre um celular brasileiro válido com DDD no currículo.');
      return;
    }
    const popup = window.open(url, '_blank', 'noopener');
    if (!popup) toast('Permita pop-ups e clique novamente em Wapp.');
  });
  $('#returnToCvResultsButton')?.addEventListener('click', async () => {
    const context = state.cvReturnContext;
    if (!context) return;
    state.cvReturnContext = null;
    state.editing.cvFilterId = context.filterId;
    if (state.navigationHistory.at(-1)?.viewId === 'cvFilters') state.navigationHistory.pop();
    if (!await showView('cvFilters', { skipHistory: true, restoreEntry: true }) || state.activeView !== 'cvFilters') return;
    const filter = selectedCvFilter();
    if (filter) await loadCvFilterForEdit(filter, { silent: true });
    renderCvSearchResults();
    window.setTimeout(() => window.scrollTo({ top: context.scrollY || $('#cvSearchResultsPanel')?.offsetTop || 0, behavior: 'smooth' }), 0);
  });
  $('#curriculumTable')?.addEventListener('click', (event) => {
    const row = event.target.closest('[data-select-curriculum]');
    const control = event.target.closest('a, button, input, select, textarea');
    if (!row || (control && !control.matches('[data-select-curriculum-button]'))) return;
    void selectCurriculum(row.dataset.selectCurriculum, {
      name: row.querySelector('[data-select-curriculum-button]')?.textContent.trim(),
      mongoId: row.dataset.curriculumMongoId
    });
  });

  $('#editCurriculumButton')?.addEventListener('click', () => {
    if (!selectedCurriculum()) {
      toast('Selecione um candidato antes de editar.');
      return;
    }
    setCurriculumDetailEditing(true);
    toast('Edicao liberada.');
  });

  $('#cancelCurriculumEditButton')?.addEventListener('click', () => {
    const current = selectedCurriculum();
    if (current) fillCurriculumDetailForm(current);
    setCurriculumDetailEditing(false);
  });

  $('#saveCurriculumButton')?.addEventListener('click', saveCurriculumDetail);
  $('#selectCurriculumCandidateButton')?.addEventListener('click', openCurriculumOpportunityModal);
  $('#blacklistCurriculumButton')?.addEventListener('click', openCurriculumBlacklistModal);
  $('#openOriginalCurriculumButton')?.addEventListener('click', (event) => {
    openOriginalCurriculumFile(event.currentTarget);
  });
  $('#exportAlcateiaButton')?.addEventListener('click', (event) => {
    exportSelectedCurriculumTemplate('alcateia', event.currentTarget);
  });
  $('#exportDttButton')?.addEventListener('click', (event) => {
    exportSelectedCurriculumTemplate('dtt', event.currentTarget);
  });
}

function syncCandidateNameFromCurriculum(curriculumId = $('#candidateForm select[name="curriculumId"]')?.value, force = false) {
  const curriculum = state.curriculums.find((item) => item.id === curriculumId);
  const nameInput = $('#candidateForm input[name="name"]');
  if (curriculum && nameInput && (force || !nameInput.value)) {
    nameInput.value = curriculum.nome;
  }
}

crmWorkspace = window.bindAlcateiaCrm?.({
  api, apiDownload, escapeHtml, openSurfaceDialog, closeSurfaceDialog,
  navigate: (panel) => showView('crm', { panel }),
  userName: () => state.currentUser?.name || session.user?.name || ''
});
bindNavigation();
bindForms();
bindAuth();
bindCandidateStageActions();
bindCandidateFilters();
bindSelectedCandidateFilters();
bindFaturamentoFilters();
bindOpportunityFilters();
bindAllocatedFilters();
bindWorkHourActions();
bindStatusReportActions();
bindBillingReportActions();
bindClientReportActions();
bindBusinessCalendarActions();
bindTaxReformSimulatorActions();
bindAllocationPriceActions();
bindRateCardFilters();
bindCandidatePoolFilters();
bindHuntingFilters();
bindDashboardFilters();
bindCvFilterLocation();
bindCvSearch();
bindSaveSelectedCandidates();
bindSelectedCandidateMessage();
bindSelectedCandidateActions();
bindEditableRows();
bindCurriculumSearch();
bindEmailProcessing();
bindCurriculumSelection();
initPanelMaximizeControls();
initSurfaceControlsObserver();
initStickyHorizontalScrollbar();
document.body.dataset.appReady = 'true';

if (passwordResetTokenFromUrl()) {
  showPasswordReset();
} else if (session.token) {
  refresh().catch((error) => {
    toast(error.message);
    if (error.message.includes('senha')) {
      showPasswordChange();
    } else {
      showLogin();
    }
  });
} else {
  showLogin();
}


