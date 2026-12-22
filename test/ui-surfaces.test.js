import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

test('dialogos abrem pelo fluxo maximizado padronizado', () => {
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

  assert.match(appSource, /function openSurfaceDialog\(dialogOrSelector\)/);
  assert.match(appSource, /\$\$\(\'\.modal-panel, \.modal-card\', dialog\)\.forEach\(\(surface\) => setSurfaceMaximized\(surface, true\)\);/);
  assert.doesNotMatch(appSource, /modal\??\.classList\.remove\('hidden'\);/);
  assert.doesNotMatch(appSource, /contactClientListModal'\)\?\.classList\.remove\('hidden'\);/);
});

test('views comuns limpam paineis antigos sem maximizar painel interno ao entrar', () => {
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const start = appSource.indexOf('function maximizeActiveViewPrimaryPanel(viewId)');
  const end = appSource.indexOf('function closeSurfaceDialog', start);
  const functionBody = appSource.slice(start, end);

  assert.match(functionBody, /\$\$\(\'\.panel\.panel-maximized\'\)\.forEach/);
  assert.match(functionBody, /\$\$\(\'\.panel\.surface-minimized\'\)\.forEach/);
  assert.doesNotMatch(functionBody, /setSurfaceMaximized\(targetPanel,\s*true\)/);
  assert.doesNotMatch(functionBody, /hasAttribute\('data-no-auto-maximize'\)/);
});

test('cards de Deals mantem Filtro de CVs antes de Candidatos', () => {
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

  assert.match(appSource, /children:\s*\['opportunities',\s*'cvFilters',\s*'dealCandidates'\]/);
});

test('cadastro de oportunidade gera Id_Oportunidade sem exigir digitacao', () => {
  const indexSource = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const serverSource = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

  assert.match(indexSource, /input name="opportunityCode"[^>]*readonly/);
  assert.doesNotMatch(indexSource, /input name="opportunityCode" required/);
  assert.match(appSource, /form\.elements\.opportunityCode\.readOnly = true/);
  assert.match(serverSource, /function nextOpportunityCode\(db\)/);
  assert.match(serverSource, /if \(!opportunity\.opportunityCode\) opportunity\.opportunityCode = nextOpportunityCode\(db\);/);
  assert.match(serverSource, /opportunity\.opportunityCode = nextOpportunity\.opportunityCode;/);
  assert.doesNotMatch(serverSource, /Informe o Id_Oportunidade/);
});

test('dashboard e faturamento expõem gross margin e exportação completa', () => {
  const indexSource = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

  assert.match(indexSource, /id="exportFaturamentoDashboardCsvButton"/);
  assert.match(indexSource, /id="grossMarginDashboardChart"/);
  assert.match(indexSource, /class="dashboard-chart-grid"/);
  assert.match(indexSource, /Resultado/);
  assert.match(indexSource, /Gross Margin/);
  assert.match(appSource, /function grossMarginChartRows\(\)/);
  assert.match(appSource, /axisMin: 500/);
  assert.match(appSource, /axisMax: 1500/);
  assert.match(appSource, /axisMin: 15/);
  assert.match(appSource, /axisMax: 45/);
  assert.match(appSource, /yTicks: \[15, 20, 25, 30, 35, 40, 45\]/);
  assert.match(appSource, /formatMonthShortLabel/);
  assert.match(appSource, /showPointLabels: true/);
  assert.match(appSource, /downloadCsv\('faturamento', faturamentoCsvRows\(state\.faturamento\)\)/);
});

test('dashboard navega pelos meses futuros de faturamento e gross margin', () => {
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const year = new Date().getFullYear();
  const past = `${year - 1}-12`;
  const current = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`);
  const future = Array.from({ length: 6 }, (_, index) => `${year + 1}-0${index + 1}`);
  const state = {
    faturamento: [...[past, ...current].map(monthYear => ({ monthYear, forecast: 900, realized: 800, grossMargin: 30 })),
      ...future.map(monthYear => ({ monthYear, forecast: 1100, realized: 0, result: 100, grossMargin: 0 }))].reverse(),
    faturamentoChartOffset: null,
    grossMarginChartOffset: null
  };
  const elements = new Map();
  const element = (selector) => {
    if (!elements.has(selector)) elements.set(selector, { setAttribute() {}, removeAttribute() {} });
    return elements.get(selector);
  };
  const start = appSource.indexOf('function dashboardFaturamentoRows()');
  const end = appSource.indexOf('function renderMetrics()', start);
  const { renderFaturamentoChart, renderGrossMarginChart } = runInNewContext(
    appSource.slice(start, end) + '\n({ renderFaturamentoChart, renderGrossMarginChart })',
    {
      state, window: { innerWidth: 1800 }, $: element, escapeHtml: String,
      FATURAMENTO_DASHBOARD_CHART_SERIES: [
        { key: 'forecast', label: 'Previsto', color: '#ff8000' },
        { key: 'realized', label: 'Realizado', color: '#008000' }
      ],
      GROSS_MARGIN_DASHBOARD_CHART_SERIES: [{ key: 'grossMargin', label: 'Gross Margin', color: '#00b894' }]
    }
  );
  const yearLabel = String(year).slice(-2);
  const nextYearLabel = String(year + 1).slice(-2);
  const revenueRange = element('#faturamentoDashboardChartRange');
  const marginRange = element('#grossMarginDashboardChartRange');
  const revenueScroll = element('#faturamentoDashboardChartScroll');
  const marginScroll = element('#grossMarginDashboardChartScroll');

  renderFaturamentoChart();
  renderGrossMarginChart();
  assert.equal(revenueRange.textContent, `jan/${yearLabel} a dez/${yearLabel}`);
  assert.equal(marginRange.textContent, revenueRange.textContent);
  for (const scroll of [revenueScroll, marginScroll]) {
    assert.equal(scroll.disabled, false);
    assert.equal(scroll.value, '1');
    assert.equal(scroll.max, '7');
  }

  state.faturamentoChartOffset = Number(revenueScroll.max);
  renderFaturamentoChart();
  assert.equal(revenueRange.textContent, `jul/${yearLabel} a jun/${nextYearLabel}`);
  assert.match(element('#faturamentoDashboardChart').innerHTML, />1,1M<\/text>/);
  assert.equal(marginRange.textContent, `jan/${yearLabel} a dez/${yearLabel}`);

  state.grossMarginChartOffset = Number(marginScroll.max);
  renderGrossMarginChart();
  assert.equal(marginRange.textContent, revenueRange.textContent);
  assert.equal(element('#grossMarginDashboardChart').innerHTML.match(/<circle /g)?.length, 6);
});

test('resultado de busca abre CV interno sob demanda e preserva links externos por fonte', () => {
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const serverSource = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

  assert.match(appSource, /source\.includes\('alcateia'\) && curriculumId/);
  assert.match(appSource, /source\.includes\('apinfo'\) \|\| source\.includes\('linkedin'\)/);
  assert.match(appSource, /await api\(`\/api\/curriculums\/\$\{encodeURIComponent\(id\)\}`\)/);
  assert.match(appSource, /curriculumIdentifier\(state\.curriculumDetail\) === state\.selectedCurriculumId/);
  assert.match(serverSource, /request\.method === 'GET' && \/\^\\\/api\\\/curriculums\\\/\[\^\/\]\+\$\//);
});

test('filtro de CV simplifica entradas sem bloco de impacto', () => {
  const indexSource = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const serverSource = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

  assert.doesNotMatch(indexSource, /name="locations"/);
  assert.doesNotMatch(indexSource, /name="mandatorySkills"/);
  assert.doesNotMatch(indexSource, /name="jobDescription"[^>]*rows="4" required/);
  assert.doesNotMatch(indexSource, /A busca inicial usa a competência principal/);
  assert.doesNotMatch(indexSource, /id="cvRuleImpactTable"/);
  assert.doesNotMatch(appSource, /function renderCvRuleImpact\(\)/);
  assert.match(serverSource, /mandatorySkills: String\(payload\.coreSkill/);
  assert.match(serverSource, /jobDescription: opportunity\?\.jobDescription \|\| ''/);
});

test('filtro mais recente e contexto dos resultados sobrevivem à abertura do CV interno', () => {
  const indexSource = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(indexSource, /id="returnToCvResultsButton"/);
  assert.match(appSource, /filter\.opportunityId === opportunityId/);
  assert.match(appSource, /second\.updatedAt \|\| second\.createdAt/);
  assert.match(appSource, /state\.cvReturnContext = \{/);
  assert.match(appSource, /state\.selectedCvSearchResultKeys\.has/);
  assert.match(appSource, /showView\('cvFilters', \{ skipHistory: true, restoreEntry: true \}\)/);
});

test('detalhe do currículo abre WhatsApp somente para celular brasileiro válido', () => {
  const indexSource = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(indexSource, /id="curriculumWhatsappButton"[^>]*>Wapp<\/button>/);
  assert.match(appSource, /function curriculumWhatsappUrl\(curriculum\)/);
  assert.match(appSource, /\^55\[1-9\]\\d9\\d\{8\}\$/);
  assert.match(appSource, /window\.open\(url, '_blank', 'noopener'\)/);
});

test('busca de CV recupera resultados persistidos após reinício do servidor', () => {
  const serverSource = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(serverSource, /searchStopReason = 'server_restarted'/);
  assert.match(serverSource, /resultado\(s\) recuperado\(s\)/);
  assert.match(serverSource, /const persistSearchSnapshot/);
  assert.match(serverSource, /await persistSearchSnapshot\(job\.response\)/);
});

test('oportunidade inclui novos candidatos, move selecionados e reprova somente o vínculo da vaga', () => {
  const indexSource = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const serverSource = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(indexSource, /<th>Ações<\/th>/);
  assert.match(appSource, /data-open-opportunity-candidates/);
  assert.match(appSource, /candidate\.opportunityId === opportunityId && candidate\.stage !== 'Reprovado'/);
  assert.match(appSource, /data-add-opportunity-candidates>Incluir novos candidatos<\/button>/);
  assert.match(appSource, /openOpportunityCandidateSearch\(opportunityId\)/);
  assert.match(appSource, /data-opportunity-move-candidate/);
  assert.match(appSource, /data-opportunity-move-selected-candidate/);
  assert.match(appSource, /\/api\/selected-candidates\/\$\{encodeURIComponent\(candidate\.id\)\}\/advance/);
  assert.match(appSource, /data-reject-selected-opportunity-candidate/);
  assert.match(appSource, /\/api\/selected-candidates\/\$\{encodeURIComponent\(candidate\.id\)\}\/reject/);
  assert.match(appSource, /data-reject-opportunity-candidate/);
  assert.match(appSource, /stage: 'Reprovado', rejectionReason: reason\.trim\(\)/);
  assert.match(serverSource, /candidate\.rejectedAt = toISODate\(\)/);
  assert.match(serverSource, /candidate\.rejectedBy = String\(auth\.user\.name/);
  assert.match(serverSource, /candidate\.rejectionReason = String\(payload\.rejectionReason/);
});
