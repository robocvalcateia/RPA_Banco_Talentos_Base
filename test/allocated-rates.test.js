import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { allocationRates as rates, runAllocatedRateCheck, saveAllocatedRatePeriod } from '../allocated-rates.js';
import { startIntakeQa } from '../test-support/intake-http-fixture.js';

const jan = '2027-01';
const first = jan + '-01';
const next = jan + '-16';
const oldRates = { hourlyRate: 80, saleHourlyRate: 130 };
const newRates = { hourlyRate: 90, saleHourlyRate: 160 };

function storedAllocation(overrides = {}) {
  return {
    id: 'allocation', code: 'AL-01', active: true, consultant: 'Consultor de teste',
    consultantEmail: 'consultor@example.test', clientId: 'client', startDate: '2026-12-01',
    ...oldRates, ...overrides
  };
}

function inMemoryAllocation(initial) {
  let allocated = structuredClone(initial);
  return {
    read: async (collections) => collections.includes('allocateds') ? { allocateds: [structuredClone(allocated)] } : {
      clients: [{ id: 'client', customerName: 'Cliente QA' }],
      users: [
        { email: 'admin@example.test', active: true, role: 'Admin' },
        { email: 'inativo@example.test', active: false, role: 'Admin' },
        { email: 'gestao@example.test', active: true, role: 'Gestão' }
      ]
    },
    mutate: async (_id, mutation) => {
      const patch = mutation(structuredClone(allocated));
      if (patch) allocated = { ...allocated, ...patch };
      return structuredClone(allocated);
    },
    current: () => structuredClone(allocated)
  };
}

test('a vigência muda no dia de São Paulo e o aviso aos administradores sai uma vez', async () => {
  const store = inMemoryAllocation(storedAllocation());
  const notice = [];
  const send = async (message) => notice.push(message);
  const initial = await saveAllocatedRatePeriod('allocation', { startDate: next, ...newRates }, {
    now: new Date(jan + '-02T12:00:00Z'), mutate: store.mutate
  });
  assert.equal(initial.hourlyRate, 80);
  assert.equal(initial.pricing.periods[0].endDate, jan + '-15');
  assert.equal(initial.pricing.periods[1].endDate, '');
  await runAllocatedRateCheck({ ...store, send, now: new Date(next + 'T02:59:00Z') });
  assert.equal(store.current().saleHourlyRate, 130);
  assert.equal(notice.length, 0);

  const time = new Date(next + 'T03:01:00Z');
  await Promise.all([
    runAllocatedRateCheck({ ...store, send, now: time }),
    runAllocatedRateCheck({ ...store, send, now: time })
  ]);
  assert.deepEqual(rates.ratePair(store.current()), newRates);
  assert.equal(notice.length, 1);
  assert.equal(notice[0].to, 'admin@example.test');
  assert.match(notice[0].text, /Consultor de teste/);
  assert.match(notice[0].text, /Cliente QA/);
  assert.match(notice[0].text, /16\/01\/2027/);
  assert.match(notice[0].text, /130,00.+160,00/);
  assert.deepEqual(store.current().pricing.notices, []);
});

test('a data de fim respeita a próxima vigência, correção no mesmo dia e inativação', async () => {
  const store = inMemoryAllocation(storedAllocation());
  const now = new Date(first + 'T12:00:00Z');
  const save = (startDate, pair) => saveAllocatedRatePeriod('allocation', { startDate, ...pair }, { now, mutate: store.mutate });
  await save('2027-03-01', newRates);
  await save(next, { hourlyRate: 85, saleHourlyRate: 140 });
  await save(next, { hourlyRate: 86, saleHourlyRate: 141 });
  const pricing = store.current().pricing;
  assert.equal(rates.periodOn(pricing, '2027-02-28').endDate, '2027-02-28');
  assert.equal(rates.periodOn(pricing, next).saleHourlyRate, 141);
  assert.equal(pricing.periods.find((row) => row.replacedAt).saleHourlyRate, 140);
  const inactive = rates.deactivatePricing(store.current(), '2027-02-14', '2027-02-14T12:00:00Z');
  assert.equal(rates.periodOn(inactive, '2027-02-14').endDate, '2027-02-14');
  assert.equal(rates.periodOn(inactive, '2027-02-15'), null);
  assert.ok(inactive.periods.find((row) => row.startDate === '2027-03-01').cancelledAt);
});

test('falha de envio preserva o aviso para nova tentativa, sem reaplicar os valores', async () => {
  const store = inMemoryAllocation(storedAllocation());
  const now = new Date(next + 'T15:00:00Z');
  await saveAllocatedRatePeriod('allocation', { startDate: next, ...newRates }, { now, mutate: store.mutate });
  const attempt = await runAllocatedRateCheck({ ...store, now, send: async () => { throw new Error('SMTP de teste indisponível'); } });
  assert.deepEqual(attempt, { changed: 0, notified: 0 });
  assert.equal(store.current().pricing.notices.length, 1);
  const message = [];
  await runAllocatedRateCheck({
    ...store, now: new Date(now.getTime() + 16 * 60_000), send: async (value) => message.push(value)
  });
  assert.equal(message.length, 1);
  assert.equal(store.current().pricing.notices.length, 0);
  assert.equal(store.current().saleHourlyRate, 160);
});

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
function frontendFunction(name) {
  const start = app.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  const rest = app.slice(start);
  return rest.slice(0, rest.indexOf('\nfunction ', 1));
}

const firstWork = { allocatedId: 'allocation', clientId: 'client', date: jan + '-06', hours: 8 };
const secondWork = { allocatedId: 'allocation', clientId: 'client', date: jan + '-20', hours: 6 };
const januaryRows = [firstWork, secondWork];

function reportHarness(allocated, { closure, period, monthYear = jan, entries = januaryRows } = {}) {
  const ctx = vm.createContext({
    state: {
      allocateds: [allocated], workHours: entries, workHourClosures: closure ? [closure] : [],
      clients: [{ id: 'client', customerName: 'Cliente QA' }], timesheetPeriods: period ? [period] : [],
      billingReportFilter: {}
    },
    AlcateiaAllocationRates: rates,
    nextProjectionMonths: () => [{ year: 2027, month: 1, monthYear, label: 'jan 2027' }],
    businessCalendarMonthAvailability: () => ({ businessDays: 2, availableHours: 16 }),
    businessCalendarAvailableHoursForDate: (_year, _month, day) => [6, 20].includes(day) ? 8 : 0,
    dateOnly: (_year, _month, day) => monthYear + '-' + String(day).padStart(2, '0')
  });
  for (const name of [
    'allocatedActiveInMonth', 'allocationFinanceLookup', 'projectAllocation', 'financeProjectionRows',
    'projectionValueIssue', 'billingReportRows'
  ]) vm.runInContext(frontendFunction(name), ctx);
  return ctx;
}

test('Projeção e Billing usam o valor de cada dia e mantêm a base dos fechamentos legados', async () => {
  const store = inMemoryAllocation(storedAllocation());
  const updated = await saveAllocatedRatePeriod('allocation', {
    startDate: next, ...newRates
  }, { now: new Date(jan + '-20T10:00:00Z'), mutate: store.mutate });
  const open = reportHarness(updated);
  assert.equal(open.financeProjectionRows()[0].operationalCost, 80 * 8 + 90 * 8);
  assert.equal(open.financeProjectionRows()[0].projectedSale, 130 * 8 + 160 * 8);
  assert.equal(open.billingReportRows()[0].total, 130 * 8 + 160 * 6);
  assert.equal(open.billingReportRows()[0].saleHourlyRate, 142.86);

  const closed = reportHarness(updated, { closure: { allocatedId: 'allocation', monthYear: jan } });
  assert.equal(closed.financeProjectionRows()[0].operationalCost, 80 * 16);
  assert.equal(closed.financeProjectionRows()[0].projectedSale, 130 * 16);
  assert.equal(closed.billingReportRows()[0].total, 130 * 14);
});

test('cadastro, fechamento, histórico e documentos funcionam pela API autenticada', async (t) => {
  const today = rates.localDate();
  const monthYear = today.slice(0, 7);
  const monthStart = monthYear + '-01';
  const qa = await startIntakeQa({
    intakeOnly: false,
    data: {
      clients: [{ id: 'client', customerName: 'Cliente QA', usesTimesheet: true, timesheetMode: 'simplified' }],
      allocateds: [
        storedAllocation({ startDate: '2020-01-01' }),
        storedAllocation({ id: 'other', code: 'AL-02', consultant: 'Outro consultor', consultantEmail: 'outro@example.test' })
      ],
      workHours: [{ ...firstWork, date: monthStart, id: 'work-test', consultantEmail: 'consultor@example.test' }]
    }
  });
  t.after(() => qa.stop());

  const token = await qa.login('gerson@alcateiaconsulting.com.br');
  const consultantToken = await qa.login('consultor@example.test');
  const allocatedUrl = '/api/allocateds/allocation';
  const rateUrl = allocatedUrl + '/rate-periods';
  const request = (url, method = 'GET', body) => qa.request(url, { token, method, body });

  const created = await request('/api/allocateds', 'POST', {
    consultant: 'Novo alocado QA', code: 'AL-03', clientId: 'client', active: false, ...newRates
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(rates.ratePair(created.body), newRates);
  for (const payload of [{ hourlyRate: 90 }, { saleHourlyRate: 160 }]) {
    const rejected = await request(allocatedUrl, 'PATCH', payload);
    assert.equal(rejected.status, 422, JSON.stringify(rejected.body));
    assert.match(rejected.body.error, /Use Alterar valores/);
  }
  const edited = await request(allocatedUrl, 'PATCH', { skill: 'TOTVS Datasul' });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.skill, 'TOTVS Datasul');
  assert.deepEqual(rates.ratePair(edited.body), oldRates);

  const closePeriod = await request('/api/timesheet-periods', 'POST', { clientId: 'client', monthYear, status: 'CLOSED' });
  assert.equal(closePeriod.status, 201, JSON.stringify(closePeriod.body));
  assert.equal(closePeriod.body.financialSnapshots.allocation.billing.total, 1040);

  const finalized = await request('/api/work-hours/finalize', 'POST', {
    allocatedId: 'allocation', monthYear, confirmMissingDays: true
  });
  assert.equal(finalized.status, 200, JSON.stringify(finalized.body));
  assert.equal(finalized.body.financialSnapshot.billing.total, 1040);

  for (const payload of [
    { startDate: monthStart, hourlyRate: 90 },
    { startDate: '2027-02-30', ...newRates },
    { startDate: monthStart, hourlyRate: '', saleHourlyRate: 160 }
  ]) {
    assert.equal((await request(rateUrl, 'POST', payload)).status, 422);
  }
  assert.equal((await qa.request(rateUrl, { token: consultantToken })).status, 403);
  const saved = await request(rateUrl, 'POST', { startDate: monthStart, ...newRates });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(rates.ratePair(saved.body), newRates);
  assert.equal(saved.body.pricing.notices, undefined);
  const state = await qa.read();
  assert.equal(state.allocateds.find((item) => item.id === 'allocation').pricing.notices.length, 1);
  assert.equal(state.workHourClosures[0].financialSnapshot.billing.total, 1040);
  assert.equal(state.timesheetPeriods[0].financialSnapshots.allocation.billing.total, 1040);
  const locked = reportHarness(saved.body, {
    closure: state.workHourClosures[0], period: state.timesheetPeriods[0], monthYear,
    entries: [{ ...firstWork, date: monthStart }]
  });
  assert.equal(locked.billingReportRows()[0].total, 1040);

  const docs = '/api/allocateds/allocation/documents';
  async function upload(name, observation, data, auth = token) {
    return fetch(qa.base + docs, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + auth,
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(name),
        'X-File-Observation': encodeURIComponent(observation)
      },
      body: data
    });
  }
  assert.equal((await upload('Nota.txt', '', 'Nota 1')).status, 422);
  assert.equal((await upload('Nota.txt', 'competência 1', 'Nota 1', consultantToken)).status, 403);
  assert.equal((await upload('Nota.txt', 'competência 1', 'Nota 1')).status, 201);
  assert.equal((await upload('Contrato.txt', 'Renovação', 'Contrato')).status, 201);
  assert.equal((await upload('Nota.txt', 'competência 1', 'Nota 1')).status, 200);
  const list = (await request(docs)).body.documents;
  assert.equal(list.length, 2);
  assert.ok(list.every((item) => Number.isFinite(+new Date(item.insertedAt))));
  const [contract, invoice] = list;
  assert.equal(invoice.observation, 'competência 1');
  assert.equal(contract.observation, 'Renovação');
  const download = await fetch(qa.base + docs + '/' + contract.id, { headers: { Authorization: 'Bearer ' + token } });
  assert.match(download.headers.get('content-disposition'), /^attachment;/);
  assert.equal(await download.text(), 'Contrato');
  assert.equal((await request('/api/allocateds/other/documents/' + contract.id)).status, 404);

  const inactive = await request(allocatedUrl, 'PATCH', { active: false });
  assert.equal(inactive.status, 200, JSON.stringify(inactive.body));
  const history = (await request(rateUrl)).body.pricing.periods;
  assert.equal(history.find((item) => item.startDate === monthStart).endDate, today);
});
