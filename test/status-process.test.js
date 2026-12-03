import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createStatusReportOutlookDraft, statusReportDraftPlan } from '../status-report-drafts.js';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
function fn(source, name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.ok(start >= 0);
  const next = source.slice(start + 1).search(/\n(?:async )?function /);
  return source.slice(start, next < 0 ? undefined : start + 1 + next);
}
test('closed reference month is missing, submitted or saved reports remain saved', () => {
  const ctx = vm.createContext({currentStatusReportMonthKey: ()=>'2026-09'});
  vm.runInContext(fn(app,'statusReportDeliveryStatus'),ctx);
  assert.equal(ctx.statusReportDeliveryStatus({referenceMonth:'2026-08'}),'Sem Entrega');
  assert.equal(ctx.statusReportDeliveryStatus({referenceMonth:'2026-09'}),'Pendente');
  assert.equal(ctx.statusReportDeliveryStatus({referenceMonth:'2026-08',consultantSubmittedAt:'2026-09-02'}),'Salvo');
  assert.equal(ctx.statusReportDeliveryStatus({referenceMonth:'2026-08',deliveryStatus:'Salvo'}),'Salvo');
});
test('late delivery belongs only to the reference month', () => {
  const ctx = vm.createContext({monthKeyFromValue: v=>String(v||'').slice(0,7)});
  vm.runInContext(fn(app,'statusReportMatchesDeliveryMonth'),ctx);
  const report={referenceMonth:'2026-08',consultantSubmittedAt:'2026-09-02'};
  assert.equal(ctx.statusReportMatchesDeliveryMonth(report,'2026-08'),true);
  assert.equal(ctx.statusReportMatchesDeliveryMonth(report,'2026-09'),false);
});
test('missing records are derived only for allocations covering selected closed month', () => {
  const state={statusReportFilter:{month:'2026-08'},statusReports:[],clients:[],allocateds:[
    {id:'a',active:true,startDate:'2026-07-01'},
    {id:'future',active:true,startDate:'2026-09-01'},
    {id:'ended',active:false,startDate:'2026-01-01',endDate:'2026-07-31'},
    {id:'unknown',active:true}
  ]};
  const ctx=vm.createContext({state,currentStatusReportMonthKey:()=>'2026-09',formatMonthLabel:x=>x});
  vm.runInContext(fn(app,'statusReportsWithMissingDeliveries'),ctx);
  assert.equal(ctx.statusReportsWithMissingDeliveries().length,1);
  assert.equal(state.statusReports.length,0);
  state.statusReports.push({allocatedId:'a',referenceMonth:'2026-08'});
  assert.equal(ctx.statusReportsWithMissingDeliveries().length,1);
});
function draftFixture() {
  const manager = { manager: 'Gestora QA', managerEmail: 'gestora@example.test' };
  return {
    clients: [{ id: 'a', customerName: 'Cliente A' }, { id: 'b', customerName: 'Cliente B' }],
    allocateds: [
      { id: 'a1', clientId: 'a', ...manager },
      { id: 'a2', clientId: 'a', ...manager },
      { id: 'b1', clientId: 'b', ...manager },
      { id: 'b2', clientId: 'b' }
    ],
    statusReports: [
      { id: 'r1', clientId: 'a', allocatedId: 'a1', consultantName: 'Consultora QA' },
      { id: 'r2', clientId: 'a', allocatedId: 'a2', consultantName: 'Consultora QA' },
      { id: 'r3', clientId: 'b', allocatedId: 'b1', consultantName: 'Consultor B' },
      { id: 'r4', clientId: 'b', allocatedId: 'b2', consultantName: 'Consultor sem gestor' }
    ].map((report) => ({ ...report, referenceMonth: '2026-08', deliveryStatus: 'Salvo', updatedAt: '2026-09-01' }))
  };
}

test('rascunhos agrupam status finalizados por gestor e cliente no mês escolhido', () => {
  const db = draftFixture();
  db.statusReports.push({ ...db.statusReports[0], id: 'pendente', deliveryStatus: 'Pendente' });
  const plan = statusReportDraftPlan(db, '2026-08');
  assert.deepEqual(plan.groups.map(({ clientName, reports }) => [clientName, reports.length]), [['Cliente A', 2], ['Cliente B', 1]]);
  assert.deepEqual(plan.missing, ['Consultor sem gestor']);
  assert.equal(statusReportDraftPlan(db, '2026-09').groups.length, 0);
  assert.notEqual(plan.groups[0].id, plan.groups[1].id);
});

test('Outlook grava o rascunho e retoma anexos pendentes sem duplicar a mensagem', async () => {
  const group = statusReportDraftPlan(draftFixture(), '2026-08').groups[0];
  const contentBytes = Buffer.from('%PDF-1.4\n%%EOF').toString('base64');
  const files = group.reports.map(({ id }) => ({ reportId: id, contentBytes }));
  const existing = [];
  const attachments = [];
  let payload;
  let attachmentAttempts = 0;
  const fetcher = async (url, request) => {
    const { pathname } = new URL(url);
    assert.match(pathname, /users\/gerson%40alcateiaconsulting\.com\.br\//);
    if (pathname.endsWith('/mailFolders/drafts/messages')) {
      if (request.method === 'GET') return Response.json({ value: existing });
      assert.equal(existing.length, 0);
      payload = JSON.parse(request.body);
      const draft = { id: 'test-draft', webLink: 'https://outlook.office.com/mail/drafts/', isDraft: true };
      existing.push(draft);
      return Response.json(draft, { status: 201 });
    }
    assert.match(pathname, /\/messages\/test-draft\/attachments$/);
    if (request.method === 'GET') return Response.json({ value: attachments });
    if (++attachmentAttempts === 2) return Response.json({}, { status: 429 });
    const item = JSON.parse(request.body);
    attachments.push({ name: item.name });
    return Response.json(item, { status: 201 });
  };
  const options = { accessToken: 'qa-token', mailbox: 'gerson@alcateiaconsulting.com.br', group, files, fetcher };
  await assert.rejects(createStatusReportOutlookDraft(options), /Outlook retornou erro 429/);
  assert.equal(attachments.length, 1);
  assert.equal((await createStatusReportOutlookDraft(options)).attachmentCount, 2);
  assert.equal((await createStatusReportOutlookDraft(options)).attachmentCount, 2);
  assert.equal(existing.length, 1);
  assert.equal(attachments.length, 2);
  assert.notEqual(attachments[0].name, attachments[1].name);
  assert.equal(payload.subject, 'Status Consultores Alcateia');
  assert.match(payload.body.content, /^Prezado Gestora QA,/);
  assert.match(payload.body.content, /na Cliente A\./);
  assert.equal(payload.toRecipients[0].emailAddress.address, 'gestora@example.test');
});
test('Wapp uses same email body builder and endpoint is admin-only without sending', () => {
  const endpoint=server.slice(server.indexOf("pathname.split('/')[3]",server.indexOf("/whatsapp$"))-400,server.indexOf("if (request.method === 'POST' && pathname === '/api/status-reports')"));
  assert.match(endpoint,/requireAdmin/);
  assert.match(endpoint,/buildStatusReportConsultantMessage/);
  assert.doesNotMatch(endpoint,/sendMail\(/);
  assert.match(server,/const message = buildStatusReportConsultantMessage\(args\)/);
});

test('opening a managed status waits for the editor and then loads the selected report', async () => {
  const calls=[];
  const state={activeStatusReportPanel:''};
  const ctx=vm.createContext({
    state,
    toast:message=>calls.push(['toast',message]),
    showView:async view=>{
      calls.push(['view',view]);
      state.activeView=view;
      return true;
    },
    loadStatusReportForEdit:report=>calls.push(['load',report.id]),
    window:{scrollTo:options=>calls.push(['scroll',options.top])}
  });
  vm.runInContext(fn(app,'openStatusReportFromManagement'),ctx);
  const opening = ctx.openStatusReportFromManagement({id:'status-123'});
  assert.deepEqual(calls,[['view','statusReports']]);
  await opening;
  assert.equal(state.activeStatusReportPanel,'editor');
  assert.deepEqual(calls,[['view','statusReports'],['load','status-123'],['scroll',0]]);
});

test('shared message preserves personalized email body for WhatsApp', () => {
  const ctx=vm.createContext({
    buildStatusReportUrl:()=> 'https://example.test/status',
    monthLabelFromKey:x=>x,
    statusReportMessageForClient:()=>({body:'Olá {{consultor}}: {{periodo}}',subject:'Status'}),
    initialConsultantPassword:()=> 'test-fixture',
    applyStatusReportMessageTemplate:(text,context)=>text.replace('{{consultor}}',context.consultantName).replace('{{periodo}}',context.monthLabel),
    ensureStatusReportAccessInstructions:(text,context)=>`${text}\n${context.url}`
  });
  vm.runInContext(fn(server,'buildStatusReportConsultantMessage'),ctx);
  const result=ctx.buildStatusReportConsultantMessage({report:{period:'Agosto/2026'},allocated:{consultant:'Maria',consultantEmail:'m@example.test'},db:{}});
  assert.equal(result.text,'Olá Maria: Agosto/2026\nhttps://example.test/status');
  assert.equal(result.to,'m@example.test');
});
