import test from 'node:test';
import assert from 'node:assert/strict';
import {collectionFailure, runUnoBilling} from '../uno-billing-daily.js';
process.env.UNO_USERNAME='fixture';process.env.UNO_PASSWORD='fixture';
function database(){
 const docs=new Map();
 const match=(d,q)=>d&&Object.entries(q).every(([k,v])=>typeof v==='object'&&v?.$lt ? d[k]<v.$lt : d[k]===v);
 const runs={async updateOne(q,u,{upsert=false}={}){let d=docs.get(q._id);if(!match(d,q)){if(!upsert)return {matchedCount:0};if(d)throw Object.assign(Error('duplicate'),{code:11000});d={_id:q._id};docs.set(q._id,d);}Object.assign(d,u.$set);for(const[k,v]of Object.entries(u.$inc||{}))d[k]=(d[k]||0)+v;for(const k of Object.keys(u.$unset||{}))delete d[k];return {matchedCount:1};},async findOne(q){const d=docs.get(q._id);return d?structuredClone(d):null;},async deleteOne(q){if(match(docs.get(q._id),q))docs.delete(q._id);}};
 return {docs,collection:name=>name==='users'?{find:()=>({toArray:async()=>[{name:'Admin',role:'Admin',email:'admin@example.test',active:true}]})}:runs};
}
const now=new Date('2026-12-10T12:00:00Z');
const report=()=>({schemaVersion:1,asOf:'2026-12-10',fromDate:'2026-11-01',cancelledExcluded:true,companies:[{company:'1',screenVerified:true,count:1,grossCents:100},{company:'4',screenVerified:true,count:0,grossCents:0}],invoices:[{company:'1',invoice:'1',series:'2',clientCode:'1',client:'Example',date:'2026-12-10',grossCents:100}]});
test('persisted successful run prevents duplicate after restart/manual repeat',async()=>{const db=database();let sends=0;const dependencies={storage:async()=>db,collect:async()=>report(),send:async()=>{sends++;return{accepted:true};}};await runUnoBilling({now,manual:true,test:true,dependencies});const r=await runUnoBilling({now,manual:true,dependencies});assert.equal(sends,1);assert.equal(r.skipped,'sent');});
test('global persistent lease prevents concurrent collectors',async()=>{const db=database();let release;const dependencies={storage:async()=>db,collect:()=>new Promise(r=>release=()=>r(report())),send:async()=>({accepted:true})};const first=runUnoBilling({now,manual:true,dependencies});while(!release)await new Promise(r=>setImmediate(r));const second=await runUnoBilling({now,manual:true,dependencies});assert.equal(second.skipped,'another_run_in_progress');release();await first;});
test('collection failure never sends partial numbers',async()=>{const db=database();let sends=0;const dependencies={storage:async()=>db,collect:async()=>{throw Error('invalid export');},send:async()=>sends++};await assert.rejects(runUnoBilling({now,manual:true,dependencies}));assert.equal(sends,0);assert.equal(db.docs.get('daily:2026-12-10').status,'failed');assert.equal(db.docs.get('daily:2026-12-10').attempts,1);});
test('ambiguous mail response blocks automatic resending',async()=>{const db=database();let sends=0;const dependencies={storage:async()=>db,collect:async()=>report(),send:async()=>{sends++;throw Error('timeout');}};await assert.rejects(runUnoBilling({now,manual:true,dependencies}));assert.equal(db.docs.get('daily:2026-12-10').status,'send_uncertain');const r=await runUnoBilling({now,manual:true,dependencies});assert.equal(r.skipped,'send_uncertain');assert.equal(sends,1);});

test('collector failures expose only recognized stages and safe metadata', () => {
  const error = collectionFailure({
    stderr: 'server output must not leak\nUNO_COLETA_FALHOU: '
      + JSON.stringify({ code: 'http_error', stage: 'export', company: '4', httpStatus: 403, body: 'private result' })
  });
  assert.deepEqual(error.collectionDiagnostic, { code: 'http_error', stage: 'export', company: '4', httpStatus: 403 });
  assert.match(error.message, /geração do CSV.*Filial Alphaville.*HTTP 403/);
  assert.doesNotMatch(error.message, /server output|private result/);
  assert.equal(collectionFailure({ killed: true }).collectionDiagnostic.code, 'process_timeout');
  assert.equal(collectionFailure({ code: 'ENOENT' }).collectionDiagnostic.code, 'python_unavailable');
  const unknown = collectionFailure({ stderr: 'UNO_COLETA_FALHOU: {"code":"private","stage":"sensitive"}' });
  assert.deepEqual(unknown.collectionDiagnostic, { code: 'collector_failed' });
  const terms = collectionFailure({ stderr: 'UNO_COLETA_FALHOU: {"code":"terms_review_required","stage":"login"}' });
  assert.deepEqual(terms.collectionDiagnostic, { code: 'terms_review_required', stage: 'login' });
  assert.match(terms.message, /Condições de Uso do Sistema.*conta da rotina/);
});

test('preview leaves the failed run intact and the third attempt only sends the diagnostic', async () => {
  const db = database(), sent = [];
  const failure = collectionFailure({
    stderr: 'UNO_COLETA_FALHOU: {"code":"reconciliation_mismatch","stage":"reconcile","company":"4","listCount":22,"exportCount":21,"absentFromExport":1}'
  });
  const dependencies = {
    storage: async () => db,
    collect: async () => { throw failure; },
    send: async (message) => { sent.push(message); return { accepted: true }; }
  };
  await assert.rejects(runUnoBilling({ now, manual: true, dryRun: true, dependencies }), /listagem fiscal/);
  assert.equal(db.docs.has('daily:2026-12-10'), false);
  for (let index = 0; index < 3; index++) {
    await assert.rejects(runUnoBilling({ now, manual: true, dependencies }), /22 notas na lista e 21 no CSV/);
  }
  const run = db.docs.get('daily:2026-12-10');
  assert.equal(run.attempts, 3);
  assert.equal(run.status, 'failed');
  assert.equal(run.collectionDiagnostic.absentFromExport, 1);
  assert.equal(Object.hasOwn(run, 'report'), false);
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /Falha na consulta Uno/);
  assert.match(sent[0].body.content, /Filial Alphaville/);
  assert.equal(Object.hasOwn(sent[0], 'attachments'), false);
});

