import { randomUUID } from 'node:crypto';
import './public/allocated-rates-core.js';
import { mutateAllocatedRecord, readDatabaseCollections } from './db.js';
import { getSmtpConfigFromEnv, sendMail } from './smtp.js';

export const allocationRates = globalThis.AlcateiaAllocationRates;
const retryInterval = 15 * 60_000;
const checkInterval = 5 * 60_000;
let lastDailyRateCheck = null;

export function allocatedRateHealth(now = new Date()) {
  const completedToday = lastDailyRateCheck?.date === allocationRates.localDate(now);
  return {
    completedToday,
    notificationsReady: completedToday && lastDailyRateCheck.notificationsReady
  };
}

function error(message, statusCode = 422) {
  return Object.assign(new Error(message), { statusCode });
}

function parseRate(value, label) {
  const input = String(value ?? '').trim().replace(',', '.');
  const rate = Number(input);
  if (!/^\d+(?:\.\d{1,2})?$/.test(input) || !Number.isSafeInteger(Math.round(rate * 100))) {
    throw error(label + ' deve ser informado em reais, com até duas casas decimais.');
  }
  return rate;
}

export function allocationUserFields(payload) {
  const { pricing, allocationRevision, allocationInactivatedAt, _id, ...fields } = payload;
  return fields;
}

export function dispatchAllocationRateNotices(allocationId) {
  if (process.env.NODE_ENV === 'test' || process.env.LOCAL_INTAKE_MODE === 'true') return;
  runAllocatedRateCheck({ allocationId, reconcile: false }).catch((cause) => {
    console.error('[allocated-rates] Aviso pendente de processamento:', cause.message);
  });
}

export function omitFinancialSnapshot(record) {
  const { financialSnapshot, financialSnapshots, ...publicRecord } = record;
  return publicRecord;
}

function projectionIncluded(allocated, monthYear) {
  const start = allocationRates.calendarDate(allocated.startDate).slice(0, 7);
  const end = allocationRates.calendarDate(allocated.endDate).slice(0, 7);
  return allocated.active === true && (!start || start <= monthYear) && (!end || end >= monthYear);
}

export function captureAllocationFinance(allocated, monthYear, entries, legacy = false) {
  const projection = projectionIncluded(allocated, monthYear);
  if (!legacy) return { ...allocationRates.financialSnapshot(allocated, monthYear, entries), projection };
  const pricing = allocationRates.fixedRateSource(allocated);
  return { pricing, billing: allocationRates.billingAmounts(entries, pricing), projection };
}

export function captureTimesheetPeriodFinances(db, { clientId, monthYear }, legacy) {
  const entriesByAllocation = new Map();
  for (const entry of db.workHours) {
    if (String(entry.date).slice(0, 7) !== monthYear) continue;
    const entries = entriesByAllocation.get(entry.allocatedId) ?? [];
    entries.push(entry);
    entriesByAllocation.set(entry.allocatedId, entries);
  }
  return Object.fromEntries(db.allocateds.filter((allocated) => (
    (!clientId || allocated.clientId === clientId)
      && (entriesByAllocation.has(allocated.id) || projectionIncluded(allocated, monthYear))
  )).map((allocated) => [
    allocated.id, captureAllocationFinance(allocated, monthYear, entriesByAllocation.get(allocated.id) ?? [], legacy)
  ]));
}

function effectiveChanges(allocated, pricing, now) {
  if (!allocated.active) return null;
  const period = allocationRates.periodOn(pricing, allocationRates.localDate(now));
  if (!period) return null;
  const oldRates = allocationRates.ratePair(allocated);
  const newRates = allocationRates.ratePair(period);
  if (allocationRates.sameRates(oldRates, newRates)) return null;
  const notice = {
    id: randomUUID(),
    consultant: allocated.consultant,
    clientId: allocated.clientId,
    oldRates,
    newRates,
    startDate: period.startDate,
    changedAt: now.toISOString()
  };
  return {
    ...newRates,
    pricing: { ...pricing, notices: [...(pricing.notices ?? []), notice] }
  };
}

export async function saveAllocatedRatePeriod(id, payload, {
  now = new Date(), mutate = mutateAllocatedRecord
} = {}) {
  const startDate = allocationRates.calendarDate(payload.startDate);
  if (!startDate || startDate !== payload.startDate) throw error('Informe uma data de início de vigência válida.');
  const pair = {
    hourlyRate: parseRate(payload.hourlyRate, 'Valor Hora'),
    saleHourlyRate: parseRate(payload.saleHourlyRate, 'Valor Venda Hora')
  };
  const period = { id: randomUUID(), startDate, ...pair, recordedAt: now.toISOString() };
  const allocation = await mutate(id, (current) => {
    let pricing = current.pricing;
    if (!current.active && !pricing?.inactiveOn) {
      const stop = allocationRates.calendarDate(current.allocationInactivatedAt || current.endDate)
        || allocationRates.localDate(now);
      pricing = allocationRates.deactivatePricing(current, stop, now.toISOString());
    }
    if (pricing?.inactiveOn && startDate > pricing.inactiveOn) {
      throw error('A data de início deve ser igual ou anterior à inativação da alocação.');
    }
    pricing = allocationRates.registerPeriod({ ...current, pricing }, period);
    return effectiveChanges(current, pricing, now) ?? { pricing };
  });
  if (!allocation) throw error('Alocado não encontrado.', 404);
  return allocation;
}

export function allocationEditPricing(current, updated, now = new Date()) {
  const today = allocationRates.localDate(now);
  const at = now.toISOString();
  const pair = allocationRates.ratePair(updated);
  const oldPair = allocationRates.ratePair(current);
  let pricing = current.pricing;

  if (!current.active && updated.active && pricing?.inactiveOn) {
    pricing = allocationRates.reactivatePricing(current, today, at, randomUUID());
  }

  if (!allocationRates.sameRates(oldPair, pair)) {
    parseRate(updated.hourlyRate, 'Valor Hora');
    parseRate(updated.saleHourlyRate, 'Valor Venda Hora');
    if (!updated.active && !current.active) {
      throw error('Use Alterar valores para registrar a vigência em uma alocação inativa.');
    }
    pricing = allocationRates.registerPeriod({ ...current, pricing }, {
      id: randomUUID(), startDate: today, ...pair, recordedAt: at
    });
  }

  const reconciled = pricing && effectiveChanges({ ...updated, ...oldPair, active: updated.active || current.active }, pricing, now);
  if (current.active && !updated.active) {
    return {
      ...allocationRates.ratePair(reconciled ?? current),
      allocationInactivatedAt: at,
      pricing: allocationRates.deactivatePricing({ ...current, pricing: reconciled?.pricing ?? pricing }, today, at)
    };
  }
  return reconciled ?? { ...oldPair, ...(pricing ? { pricing } : {}) };
}

async function reconcileAllocation(id, now, mutate) {
  let changed = false;
  await mutate(id, (allocation) => {
    changed = false;
    if (!allocation.pricing) return null;
    const { pricing } = allocation;
    if (!allocation.active) {
      if (pricing.inactiveOn || !allocation.allocationInactivatedAt) return null;
      return {
        pricing: allocationRates.deactivatePricing(allocation,
          allocationRates.localDate(new Date(allocation.allocationInactivatedAt)), now.toISOString())
      };
    }
    const resumed = pricing.inactiveOn
      ? allocationRates.reactivatePricing(allocation, allocationRates.localDate(now), now.toISOString(), randomUUID())
      : pricing;
    const update = effectiveChanges(allocation, resumed, now);
    changed = Boolean(update);
    return update ?? (resumed !== pricing ? { pricing: resumed } : null);
  });
  return changed;
}

export function rateAdminRecipients(users) {
  return [...new Set(users
    .filter((user) => user.active === true && String(user.role).trim().toLowerCase() === 'admin')
    .map((user) => String(user.email || '').trim().toLowerCase())
    .filter((email) => /^[^\s,@;]+@[^\s,@;]+\.[^\s,@;]+$/.test(email)))];
}

function formatMoney(value) {
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function noticeMessage(notice, db, to) {
  const client = db.clients.find((item) => item.id === notice.clientId)?.customerName ?? '—';
  const [year, month, day] = notice.startDate.split('-');
  return {
    to: to.join(','),
    subject: '[Alcateia] Valores da alocação atualizados',
    text: [
      'Os valores da alocação foram atualizados conforme a vigência cadastrada.',
      '',
      'Consultor: ' + notice.consultant,
      'Cliente: ' + client,
      'Início da vigência: ' + [day, month, year].join('/'),
      'Valor Hora: ' + formatMoney(notice.oldRates.hourlyRate) + ' → ' + formatMoney(notice.newRates.hourlyRate),
      'Valor Venda Hora: ' + formatMoney(notice.oldRates.saleHourlyRate) + ' → ' + formatMoney(notice.newRates.saleHourlyRate)
    ].join('\n')
  };
}

function smtpConfigured(config) {
  return Boolean(config.host && config.port && config.user && config.password && config.from);
}

async function deliverNotice(allocationId, noticeId, now, db, to, mutate, send) {
  const lease = randomUUID();
  const claim = await mutate(allocationId, (current) => {
    const notices = current.pricing?.notices ?? [];
    if (!notices.some((notice) => notice.id === noticeId && (!notice.retryAt || notice.retryAt <= now.toISOString()))) {
      return null;
    }
    return { pricing: { ...current.pricing, notices: notices.map((notice) => notice.id === noticeId ? {
      ...notice, lease, retryAt: new Date(now.getTime() + retryInterval).toISOString()
    } : notice) } };
  });
  const notice = claim?.pricing?.notices?.find((item) => item.id === noticeId && item.lease === lease);
  if (!notice) return false;
  try {
    await send(noticeMessage(notice, db, to));
  } catch (cause) {
    console.warn('[allocated-rates] Aviso pendente de nova tentativa:', cause.message);
    return false;
  }
  await mutate(allocationId, (current) => ({
    pricing: {
      ...current.pricing,
      notices: current.pricing.notices.filter((item) => item.id !== noticeId || item.lease !== lease)
    }
  }));
  return true;
}

export async function runAllocatedRateCheck({
  now = new Date(), reconcile = true, allocationId = '', read = readDatabaseCollections,
  mutate = mutateAllocatedRecord, send
} = {}) {
  let { allocateds } = await read(['allocateds']);
  const relevant = (allocation) => (!allocationId || allocation.id === allocationId) && allocation.pricing;
  let changed = 0;
  if (reconcile) {
    for (const { id } of allocateds.filter(relevant)) {
      if (await reconcileAllocation(id, now, mutate)) changed += 1;
    }
    if (changed) ({ allocateds } = await read(['allocateds']));
  }
  const due = allocateds.filter((allocation) => relevant(allocation)
    && allocation.pricing.notices?.some((notice) => !notice.retryAt || notice.retryAt <= now.toISOString()));
  if (!due.length) return { changed, notified: 0 };
  const db = await read(['users', 'clients']);
  const to = rateAdminRecipients(db.users);
  if (!to.length) return { changed, notified: 0 };
  if (!send) {
    const config = getSmtpConfigFromEnv();
    if (!smtpConfigured(config)) return { changed, notified: 0 };
    send = (message) => sendMail({ ...config, ...message });
  }
  let notified = 0;
  for (const allocation of due) {
    for (const notice of allocation.pricing.notices) {
      if (notice.retryAt && notice.retryAt > now.toISOString()) continue;
      if (await deliverNotice(allocation.id, notice.id, now, db, to, mutate, send)) notified += 1;
    }
  }
  return { changed, notified };
}

export function startAllocatedRateScheduler() {
  if (process.env.NODE_ENV === 'test') return;
  let checkedOn = '';
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      const today = allocationRates.localDate(now);
      const dailyCheck = today !== checkedOn;
      const result = await runAllocatedRateCheck({ now, reconcile: dailyCheck });
      if (dailyCheck) {
        const { users } = await readDatabaseCollections(['users']);
        const smtpReady = smtpConfigured(getSmtpConfigFromEnv());
        const adminCount = rateAdminRecipients(users).length;
        lastDailyRateCheck = { date: today, notificationsReady: smtpReady && adminCount > 0 };
        console.info('[allocated-rates] Checagem diária concluída:', today, '(America/Sao_Paulo)',
          'SMTP configurado:', smtpReady, 'ADM ativos com e-mail:', adminCount);
      }
      checkedOn = today;
      if (result.changed || result.notified) {
        console.info('[allocated-rates] Valores corrigidos:', result.changed, 'Avisos enviados:', result.notified);
      }
    } catch (cause) {
      console.error('[allocated-rates] Falha na checagem:', cause.message);
    } finally {
      running = false;
    }
  };
  void tick();
  setInterval(tick, checkInterval).unref();
}
