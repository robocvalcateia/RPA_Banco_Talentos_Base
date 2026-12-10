import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createEmailProcessingRuntimeStore,
  createEmailProcessingScheduler,
  summarizeEmailProcessingCycle
} from '../email-processing-runtime.js';

test('manual request is durable, shares the lease, retains the window and accumulates successful batches', async () => {
  const anchor = new Date('2026-12-10T10:00:00Z');
  const start = new Date('2026-12-10T12:00:00Z');
  const row = {
    id: 'inbox', status: 'success', enabled: true, lastSuccessAt: anchor,
    nextRunAt: new Date('2026-12-10T16:00:00Z')
  };
  const runs = [];
  function update({ $set = {}, $unset = {} }) {
    for (const [key, value] of Object.entries($set)) {
      if (key.startsWith('manual.')) row.manual[key.slice(7)] = value;
      else row[key] = value;
    }
    for (const key of Object.keys($unset)) delete row[key];
  }
  const collection = {
    createIndex: async () => {},
    findOne: async () => structuredClone(row),
    updateOne: async (_, values) => { update(values); },
    async findOneAndUpdate(query, values) {
      if (query['manual.status']?.$nin?.includes(row.manual?.status)) return null;
      if (query.$and) {
        const date = query.$and[0].$or[1].nextRunAt.$lte;
        const manualDue = query.$and[0].$or[2]?.['manual.status'] === row.manual?.status;
        if ((row.nextRunAt > date && !manualDue) || row.leaseExpiresAt > date) return null;
      }
      update(values);
      return structuredClone(row);
    }
  };
  const store = createEmailProcessingRuntimeStore({
    env: { MONGODB_URL: 'mongodb://fixture.test' },
    clientFactory: () => ({
      async connect() { return this; },
      db: () => ({ collection: (name) => name === 'emailProcessingRuntime' ? collection : {
        createIndex: async () => {}, updateMany: async () => {}, updateOne: async () => {},
        insertOne: async (run) => runs.push(run)
      } })
    })
  });
  const [first, duplicate] = await Promise.all([store.requestManual(start), store.requestManual(start)]);
  assert.equal(first.id, duplicate.id);
  assert.equal((await store.manualStatus()).manual.status, 'queued');
  const claim = await store.claim({ now: start, leaseMs: 60_000 });
  assert.equal(claim.lastSuccessAt, anchor.toISOString());
  assert.equal(runs[0].trigger, 'manual');
  assert.equal(runs[0].manualId, first.id);
  assert.equal(await store.claim({ now: start, leaseMs: 60_000 }), null);
  const since = '2026-12-10T08:00:00.000Z';
  await store.markJob(claim, 'job-1', start, { receivedSinceAt: since });
  assert.equal((await store.manualStatus()).manual.status, 'running');
  const firstFinished = new Date(+start + 3000);
  await store.finish(claim, {
    status: 'success', result: { success: true, stats: { emails_processados: 5 } },
    catchUp: true, successDelayMs: 2000, finishedAt: firstFinished
  });
  assert.deepEqual(row.lastSuccessAt, anchor);
  assert.equal(row.manual.status, 'waiting');
  assert.equal(row.manual.batches, 1);
  assert.equal(await store.claim({ now: new Date(+firstFinished + 1500) }), null);
  const lastClaim = await store.claim({ now: new Date(+firstFinished + 2100), leaseMs: 60_000 });
  assert.equal(lastClaim.resumeReceivedSinceAt, since);
  await store.finish(lastClaim, {
    status: 'success', result: { success: true, total_candidatos: 55, stats: { emails_processados: 2, novos_candidatos: 1 } },
    finishedAt: new Date(+start + 8000), intervalMs: 6 * 60 * 60 * 1000
  });
  assert.equal(row.manual.status, 'success');
  assert.equal(row.manual.batches, 2);
  assert.equal(row.manual.stats.emails_processados, 7);
  assert.equal(row.manual.stats.novos_candidatos, 1);
  assert.equal(row.manual.totalCandidates, 55);
  assert.equal(+row.lastSuccessAt, +start + 8000);
});

function createFakeStore() {
  const state = {
    due: true,
    leased: false,
    claims: [],
    jobs: [],
    finishes: [],
    defers: [],
    lastSuccessAt: null
  };
  return {
    state,
    async claim({ trigger }) {
      if (!state.due || state.leased) return null;
      const claim = {
        runId: `run-${state.claims.length + 1}`,
        owner: `owner-${state.claims.length + 1}`,
        trigger,
        ...(state.lastSuccessAt ? { lastSuccessAt: state.lastSuccessAt } : {})
      };
      state.leased = true;
      state.claims.push(claim);
      return claim;
    },
    async markJob(claim, jobId) {
      state.jobs.push({ claim, jobId });
    },
    async defer(claim, reason) {
      state.leased = false;
      state.defers.push({ claim, reason });
    },
    async finish(claim, outcome) {
      state.leased = false;
      state.due = false;
      state.finishes.push({ claim, outcome });
    }
  };
}

test('persistent email scheduler checks immediately when the service starts', async () => {
  const store = createFakeStore();
  let processingOptions;
  const scheduler = createEmailProcessingScheduler({
    store,
    pollMs: 600000,
    startProcessing(options) {
      processingOptions = options;
      return 'job-1';
    },
    logger: { log() {}, error() {} }
  });

  const stop = scheduler.start();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  stop();

  assert.equal(store.state.claims.length, 1);
  assert.equal(store.state.claims[0].trigger, 'startup');
  assert.equal(store.state.jobs[0].jobId, 'job-1');
  assert.ok(processingOptions?.onSettled);

  await processingOptions.onSettled({ status: 'success', result: { success: true } });
  assert.equal(store.state.finishes.length, 1);
  assert.equal(store.state.finishes[0].outcome.status, 'success');
});

test('persistent claim prevents a restart from duplicating a run that is not due', async () => {
  const store = createFakeStore();
  let firstOptions;
  const first = createEmailProcessingScheduler({
    store,
    startProcessing(options) {
      firstOptions = options;
      return 'job-1';
    },
    logger: { log() {}, error() {} }
  });
  assert.equal((await first.tick('startup')).started, true);
  await firstOptions.onSettled({ status: 'success', result: { success: true } });

  const second = createEmailProcessingScheduler({
    store,
    startProcessing() {
      throw new Error('nao deve iniciar');
    },
    logger: { log() {}, error() {} }
  });
  const result = await second.tick('startup');

  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'not_due_or_leased');
  assert.equal(store.state.claims.length, 1);
});

test('timeout is persisted and sends one operational alert', async () => {
  const store = createFakeStore();
  const alerts = [];
  let processingOptions;
  const scheduler = createEmailProcessingScheduler({
    store,
    startProcessing(options) {
      processingOptions = options;
      return 'job-timeout';
    },
    notifyFailure: async (outcome) => alerts.push(outcome),
    logger: { log() {}, error() {} }
  });

  await scheduler.tick('startup');
  await processingOptions.onSettled({ status: 'timeout', error: 'prazo excedido' });

  assert.equal(store.state.finishes.length, 1);
  assert.equal(store.state.finishes[0].outcome.status, 'timeout');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].status, 'timeout');
});

test('busy processor releases the persistent lease for a safe retry', async () => {
  const store = createFakeStore();
  const scheduler = createEmailProcessingScheduler({
    store,
    isProcessing: () => true,
    startProcessing() {
      throw new Error('nao deve iniciar');
    },
    logger: { log() {}, error() {} }
  });

  const result = await scheduler.tick('startup');

  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'processor_busy');
  assert.equal(store.state.defers.length, 1);
  assert.equal(store.state.leased, false);
});

test('persistent-store outage raises one throttled operational alert', async () => {
  const alerts = [];
  const scheduler = createEmailProcessingScheduler({
    store: {
      async claim() { throw new Error('mongo indisponivel'); }
    },
    startProcessing() {
      throw new Error('nao deve iniciar');
    },
    notifyFailure: async (outcome) => alerts.push(outcome),
    logger: { log() {}, error() {} }
  });

  const first = await scheduler.tick('startup');
  const second = await scheduler.tick('schedule');

  assert.equal(first.started, false);
  assert.equal(second.started, false);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].error, /controle persistente/);
});

test('successful checkpoint is read with a two-hour overlap', async () => {
  const store = createFakeStore();
  store.state.lastSuccessAt = '2026-11-06T12:00:00.000Z';
  let processingOptions;
  const scheduler = createEmailProcessingScheduler({
    store,
    startProcessing(options) {
      processingOptions = options;
      return 'job-window';
    },
    logger: { log() {}, error() {} }
  });

  const result = await scheduler.tick('schedule');

  assert.equal(result.started, true);
  assert.equal(processingOptions.receivedSince, '2026-11-06T10:00:00.000Z');
});

test('first run falls back to a 48-hour safety window', async () => {
  const store = createFakeStore();
  let processingOptions;
  const before = Date.now();
  const scheduler = createEmailProcessingScheduler({
    store,
    startProcessing(options) {
      processingOptions = options;
      return 'job-first-window';
    },
    logger: { log() {}, error() {} }
  });

  await scheduler.tick('startup');
  const after = Date.now();
  const since = Date.parse(processingOptions.receivedSince);

  assert.ok(since >= before - 48 * 60 * 60 * 1000 - 1000);
  assert.ok(since <= after - 48 * 60 * 60 * 1000 + 1000);
});

test('catch-up run reuses the exact unfinished scan window', async () => {
  const store = createFakeStore();
  const originalClaim = store.claim;
  store.claim = async (options) => ({
    ...(await originalClaim(options)),
    resumeReceivedSinceAt: '2026-11-08T08:00:00.000Z'
  });
  let processingOptions;
  const scheduler = createEmailProcessingScheduler({
    store,
    startProcessing(options) {
      processingOptions = options;
      return 'job-resumed-window';
    },
    logger: { log() {}, error() {} }
  });

  await scheduler.tick('schedule');

  assert.equal(processingOptions.receivedSince, '2026-11-08T08:00:00.000Z');
});

test('orphaned persistent run is recovered before a new claim', async () => {
  const store = createFakeStore();
  const calls = [];
  store.recoverOrphaned = async (options) => {
    calls.push(options);
    return { runId: 'run-orphaned' };
  };
  const scheduler = createEmailProcessingScheduler({
    store,
    startProcessing() { return 'job-after-recovery'; },
    logger: { log() {}, error() {} }
  });

  const result = await scheduler.tick('startup');

  assert.equal(result.started, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].staleAfterMs, 3 * 60 * 1000);
});

test('live processor is not reclaimed as an orphan', async () => {
  const store = createFakeStore();
  let recoveryCalls = 0;
  store.recoverOrphaned = async () => { recoveryCalls += 1; };
  const scheduler = createEmailProcessingScheduler({
    store,
    isProcessing: () => true,
    startProcessing() { throw new Error('nao deve iniciar'); },
    logger: { log() {}, error() {} }
  });

  await scheduler.tick('schedule');

  assert.equal(recoveryCalls, 0);
  assert.equal(store.state.defers.length, 1);
});

test('full successful batch schedules a short catch-up without advancing checkpoint', async () => {
  const store = createFakeStore();
  let processingOptions;
  const scheduler = createEmailProcessingScheduler({
    store,
    batchSize: 5,
    catchUpMs: 2 * 60 * 1000,
    startProcessing(options) {
      processingOptions = options;
      return 'job-full-batch';
    },
    logger: { log() {}, error() {} }
  });

  await scheduler.tick('schedule');
  await processingOptions.onSettled({
    status: 'success',
    result: { success: true, stats: { emails_processados: 5 } }
  });

  const finish = store.state.finishes[0].outcome;
  assert.equal(finish.catchUp, true);
  assert.equal(finish.successDelayMs, 2 * 60 * 1000);
});

test('scheduler records an immediate heartbeat for a claimed run', async () => {
  const store = createFakeStore();
  let heartbeatCalls = 0;
  let processingOptions;
  store.heartbeat = async () => {
    heartbeatCalls += 1;
    return true;
  };
  const scheduler = createEmailProcessingScheduler({
    store,
    startProcessing(options) {
      processingOptions = options;
      return 'job-heartbeat';
    },
    logger: { log() {}, error() {} }
  });

  await scheduler.tick('schedule');
  await processingOptions.onSettled({ status: 'success', result: { success: true } });

  assert.equal(heartbeatCalls, 1);
});

test('successful cycle starts idempotent fit reconciliation for the same scan window', async () => {
  const store = createFakeStore();
  let processingOptions;
  const successCalls = [];
  const scheduler = createEmailProcessingScheduler({
    store,
    onSuccess: async (details) => successCalls.push(details),
    startProcessing(options) {
      processingOptions = options;
      return 'job-fit-catch-up';
    },
    logger: { log() {}, error() {} }
  });

  const started = await scheduler.tick('schedule');
  await processingOptions.onSettled({
    status: 'success',
    result: { success: true, stats: { emails_processados: 0 } }
  });

  assert.equal(successCalls.length, 1);
  assert.equal(successCalls[0].runId, started.runId);
  assert.equal(successCalls[0].receivedSinceAt, started.receivedSinceAt);
});

test('cycle summary consolidates only successful batches from the same scan window', () => {
  const receivedSinceAt = '2026-11-10T03:48:17.157Z';
  const summary = summarizeEmailProcessingCycle([
    {
      status: 'success',
      receivedSinceAt,
      startedAt: '2026-11-10T11:48:41.863Z',
      finishedAt: '2026-11-10T11:50:37.871Z',
      result: {
        totalCandidates: 3690,
        stats: { emails_processados: 5, arquivos_processados: 5, novos_candidatos: 1, candidatos_atualizados: 4 }
      }
    },
    {
      status: 'success',
      receivedSinceAt,
      startedAt: '2026-11-10T11:52:43.555Z',
      finishedAt: '2026-11-10T11:54:24.153Z',
      result: {
        totalCandidates: 3692,
        stats: {
          emails_processados: 4,
          arquivos_processados: 2,
          novos_candidatos: 1,
          candidatos_atualizados: 1,
          gate_qualidade_reprovados: 2,
          erros: 2
        }
      }
    },
    {
      status: 'success',
      receivedSinceAt: '2026-11-09T21:31:14.182Z',
      result: { stats: { emails_processados: 99 } }
    },
    {
      status: 'failed',
      receivedSinceAt,
      result: { stats: { emails_processados: 99 } }
    }
  ], receivedSinceAt);

  assert.equal(summary.runCount, 2);
  assert.equal(summary.stats.emails_processados, 9);
  assert.equal(summary.stats.arquivos_processados, 7);
  assert.equal(summary.stats.novos_candidatos, 2);
  assert.equal(summary.stats.candidatos_atualizados, 5);
  assert.equal(summary.stats.gate_qualidade_reprovados, 2);
  assert.equal(summary.stats.erros, 2);
  assert.equal(summary.totalCandidates, 3692);
});
