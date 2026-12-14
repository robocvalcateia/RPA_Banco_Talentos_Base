import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const ZONE = 'America/Fortaleza';
const SENDER = 'robocv@alcateiaconsulting.com.br';
const SCHEDULE_HOUR = 9;
const CATCHUP_END_HOUR = 18;
const SCHEDULE_LABEL = `Todos os dias às ${String(SCHEDULE_HOUR).padStart(2, '0')}:00`;
const MAX_ATTEMPTS = 3;
const RETRY_MS = 15 * 60_000;
const LEASE_MS = 10 * 60_000;
const money = n => (n / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function localClock(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: p.weekday };
}
export function due(now = new Date(), enabled = process.env.UNO_BILLING_ENABLED === 'true') {
  const { hour } = localClock(now);
  return enabled && hour >= SCHEDULE_HOUR && hour < CATCHUP_END_HOUR;
}
export function activeAdmins(users) {
  const seen = new Set();
  return users.filter(u => {
    const role = String(u.role ?? u.perfil ?? '').trim().toLowerCase();
    const active = u.active ?? u.ativo ?? true;
    const email = String(u.email ?? '').trim().toLowerCase();
    if (role !== 'admin' || ![true,1,'1','true','sim','ativo'].includes(typeof active === 'string' ? active.trim().toLowerCase() : active) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.has(email)) return false;
    seen.add(email); return true;
  }).map(u => ({ name: String(u.name ?? u.nome ?? '').trim(), email: String(u.email).trim().toLowerCase() }));
}
export function summarize(report, expectedDate) {
  const current = expectedDate.slice(0,7);
  const d = new Date(`${current}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth()-1);
  const previous = d.toISOString().slice(0,7);
  if (report.schemaVersion !== 1 || report.asOf !== expectedDate || report.fromDate !== `${previous}-01` || report.cancelledExcluded !== true) throw Error('Período ou regras da coleta não conferem.');
  if (report.companies?.length !== 2 || report.companies.map(c=>c.company).sort().join(',') !== '1,4' || report.companies.some(c=>c.screenVerified !== true)) throw Error('Matriz e filial não foram conferidas.');
  if (!Array.isArray(report.invoices) || !report.invoices.length) throw Error('Coleta fiscal vazia.');
  const clients = new Map(), keys = new Set();
  for (const row of report.invoices) {
    const month = row.date?.slice(0,7), key = `${row.company}:${row.invoice}:${row.series}`;
    if (keys.has(key) || !['1','4'].includes(row.company) || ![current,previous].includes(month) || row.date > expectedDate || !Number.isSafeInteger(row.grossCents) || !row.clientCode || !row.client) throw Error('Nota duplicada, fora do período ou incompleta.');
    keys.add(key);
    const id = row.clientCode;
    const c = clients.get(id) || { code: id, client: row.client, previousCents: 0, currentCents: 0, previousCount: 0, currentCount: 0 };
    const slot = month === current ? 'current' : 'previous';
    c[`${slot}Cents`] += row.grossCents; c[`${slot}Count`]++; clients.set(id,c);
  }
  for (const c of report.companies) {
    const rows = report.invoices.filter(x=>x.company===c.company);
    if (rows.length !== c.count || rows.reduce((a,x)=>a+x.grossCents,0) !== c.grossCents) throw Error('Total da empresa difere das notas.');
  }
  const rows = [...clients.values()].sort((a,b)=>b.currentCents-a.currentCents || b.previousCents-a.previousCents);
  const totals = rows.reduce((t,r)=>{ for(const k of ['previousCents','currentCents','previousCount','currentCount']) t[k]+=r[k]; return t; }, { previousCents:0,currentCents:0,previousCount:0,currentCount:0 });
  return { current, previous, asOf: expectedDate, rows, totals, companies:report.companies };
}
function csv(rows) {
  return '\uFEFF' + rows.map(r=>r.map(v=>`"${String(v).replace(/^[=+@]/,"'").replace(/"/g,'""')}"`).join(';')).join('\r\n');
}
export function buildMail(summary, report, recipients, test = false) {
  const s = summary, br = d=>d.split('-').reverse().join('/');
  const subject = `${test ? '[TESTE] ' : ''}Alcateia | Faturamento Uno | ${br(s.asOf)} | ${s.current} x ${s.previous}`;
  const rows = s.rows.map(r=>`<tr><td>${escape(r.client)}</td><td>${money(r.previousCents)}</td><td>${money(r.currentCents)}</td><td>${money(r.currentCents-r.previousCents)}</td></tr>`).join('');
  const t=s.totals;
  const html = `<div style="font:14px Arial;color:#183f4d"><h2>Faturamento bruto por cliente</h2><p>${test?'Teste completo da rotina diária. ':''}Consulta atual ao Uno em ${br(s.asOf)} — matriz e filial.</p><p><b>Mês anterior completo: ${s.previous}.</b> Mês atual acumulado até ${br(s.asOf)}: ${s.current}. Valores por emissão da nota fiscal; notas canceladas excluídas. Não representa recebimentos bancários nem lucro.</p><table cellpadding="9" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#dae4e5"><tr style="background:#183f4d;color:white"><th>Cliente</th><th>${s.previous}</th><th>${s.current} até ${br(s.asOf)}</th><th>Diferença</th></tr>${rows}<tr style="background:#e5f4ef;font-weight:bold"><td>TOTAL</td><td>${money(t.previousCents)}</td><td>${money(t.currentCents)}</td><td>${money(t.currentCents-t.previousCents)}</td></tr></table><p>${t.previousCount} notas no mês anterior; ${t.currentCount} notas no mês atual. As notas e os totais de cada empresa foram conferidos entre a lista do Uno e o arquivo exportado.</p><p>A comparação usa um mês completo e outro ainda em andamento; a diferença não é uma projeção de fechamento. Clientes sem faturamento em um dos meses aparecem com zero.</p><p>Envio ${SCHEDULE_LABEL.toLowerCase()} no horário de Fortaleza, para administradores ativos do sistema.</p></div>`;
  const files = [
    {name:`Comparativo_Uno_${s.asOf}.csv`, text:csv([['Cliente','Código',s.previous,s.current,'Diferença'],...s.rows.map(r=>[r.client,r.code,(r.previousCents/100).toFixed(2).replace('.',','),(r.currentCents/100).toFixed(2).replace('.',','),((r.currentCents-r.previousCents)/100).toFixed(2).replace('.',',')]),['TOTAL','',(t.previousCents/100).toFixed(2).replace('.',','),(t.currentCents/100).toFixed(2).replace('.',','),((t.currentCents-t.previousCents)/100).toFixed(2).replace('.',',')]])},
    {name:`Notas_Uno_${s.asOf}.csv`,text:csv([['Empresa','NF','Série','Código cliente','Cliente','Emissão','Faturamento bruto'],...report.invoices.map(r=>[r.company,r.invoice,r.series,r.clientCode,r.client,br(r.date),(r.grossCents/100).toFixed(2).replace('.',',')])])}
  ];
  return {subject,body:{contentType:'HTML',content:html},toRecipients:recipients.map(r=>({emailAddress:{address:r.email,name:r.name}})),attachments:files.map(f=>({'@odata.type':'#microsoft.graph.fileAttachment',name:f.name,contentType:'text/csv',contentBytes:Buffer.from(f.text).toString('base64')}))};
}
const collectionReasons = {
  session_unavailable: 'O Uno informou sessão expirada ou login utilizado em outra estação',
  access_denied: 'O Uno recusou o acesso',
  terms_review_required: 'O Uno apresentou as Condições de Uso do Sistema. Revise as condições com a conta da rotina e conclua o Cadastro Inicial de Colaborador se o Uno abrir essa tela',
  account_setup_required: 'O Uno abriu o Cadastro Inicial de Colaborador. Conclua essa etapa com a conta da rotina no portal do Uno',
  login_unconfirmed: 'O Uno não confirmou o login na página de seleção de empresas',
  company_unavailable: 'A empresa esperada não foi localizada na seleção do Uno',
  company_unconfirmed: 'O Uno não confirmou a seleção da empresa',
  report_unavailable: 'O relatório fiscal VDW0004 não abriu',
  csv_unavailable: 'O Uno não apresentou um único arquivo CSV para exportação',
  invalid_csv_header: 'O cabeçalho da exportação fiscal difere do formato esperado',
  incomplete_invoice: 'A exportação contém um registro fiscal incompleto',
  unexpected_invoice_status: 'A exportação contém nota cancelada ou situação fiscal não reconhecida',
  invoice_outside_period: 'A exportação contém nota fora do período solicitado',
  invalid_amount: 'Foi encontrado valor fiscal em formato inválido',
  duplicate_invoice: 'Foi encontrada nota fiscal duplicada para a mesma empresa e série',
  reconciliation_mismatch: 'A listagem fiscal e o CSV exportado divergem',
  empty_report: 'A coleta retornou as duas empresas sem notas fiscais',
  unexpected_destination: 'O Uno apresentou um destino inesperado para a exportação',
  http_error: 'O Uno devolveu uma resposta HTTP de erro',
  connection_error: 'Falha de conexão com o Uno',
  request_timeout: 'O Uno excedeu o prazo de resposta para a etapa',
  unexpected_format: 'A etapa apresentou dados em formato inesperado',
  unexpected_error: 'Falha interna no coletor do Uno',
  process_timeout: 'O coletor do Uno excedeu o prazo máximo da execução',
  response_too_large: 'A resposta do coletor excedeu o tamanho máximo',
  python_unavailable: 'O servidor não conseguiu iniciar o Python do coletor',
  invalid_output: 'O coletor não retornou um relatório válido',
  collector_failed: 'O coletor encerrou sem informar a etapa da falha'
};
const collectionStages = {
  setup: 'preparação do período', open_login: 'abertura do Uno', login: 'autenticação',
  companies: 'consulta de empresas', company: 'seleção da empresa', menu: 'menu fiscal',
  filters: 'abertura do relatório', listing: 'consulta de notas fiscais', export: 'geração do CSV',
  download: 'leitura do CSV', parse: 'validação do CSV', reconcile: 'conferência entre lista e CSV'
};
const invoiceCountFields = ['listCount', 'exportCount', 'absentFromExport', 'absentFromList', 'differentDateOrAmount'];

export function collectionFailure(error) {
  const prefix = 'UNO_COLETA_FALHOU: ';
  const line = String(error?.stderr || '').split(/\r?\n/).find((value) => value.startsWith(prefix));
  let detail = {};
  if (line) {
    try { detail = JSON.parse(line.slice(prefix.length)) || {}; } catch { /* Older or malformed collector output. */ }
  }
  let code = typeof detail.code === 'string' && Object.hasOwn(collectionReasons, detail.code)
    ? detail.code : 'collector_failed';
  if (error?.code === 'ENOENT') code = 'python_unavailable';
  else if (error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') code = 'response_too_large';
  else if (error?.killed || error?.code === 'ETIMEDOUT') code = 'process_timeout';
  const diagnostic = { code };
  const parts = [collectionReasons[code]];
  if (typeof detail.stage === 'string' && Object.hasOwn(collectionStages, detail.stage)) {
    diagnostic.stage = detail.stage;
    parts.push('Etapa de ' + collectionStages[detail.stage]);
  }
  if (detail.company === '1' || detail.company === '4') {
    diagnostic.company = detail.company;
    parts.push(detail.company === '1' ? 'Alcateia Matriz' : 'Alcateia Filial Alphaville');
  }
  if (code === 'http_error' && Number.isInteger(detail.httpStatus) && detail.httpStatus >= 400 && detail.httpStatus <= 599) {
    diagnostic.httpStatus = detail.httpStatus;
    parts.push('HTTP ' + detail.httpStatus);
  }
  if (code === 'reconciliation_mismatch') {
    for (const field of invoiceCountFields) {
      if (Number.isSafeInteger(detail[field]) && detail[field] >= 0) diagnostic[field] = detail[field];
    }
    if (diagnostic.listCount !== undefined && diagnostic.exportCount !== undefined) {
      parts.push(diagnostic.listCount + ' notas na lista e ' + diagnostic.exportCount + ' no CSV');
    }
  }
  return Object.assign(new Error(parts.join('. ') + '.'), { collectionDiagnostic: diagnostic });
}

async function collect(date) {
  const python = process.env.PYTHON_EXECUTABLE || 'python3';
  let stdout;
  try {
    ({ stdout } = await exec(python, [fileURLToPath(new URL('./scripts/uno_billing_collect.py', import.meta.url))], {
      env: { ...process.env, UNO_REPORT_DATE: date }, timeout: 8 * 60_000, maxBuffer: 15 * 1024 * 1024, windowsHide: true
    }));
  } catch (error) {
    throw collectionFailure(error);
  }
  try {
    return JSON.parse(stdout.replace(/^\uFEFF/, ''));
  } catch {
    throw Object.assign(new Error(collectionReasons.invalid_output + '.'), { collectionDiagnostic: { code: 'invalid_output' } });
  }
}
async function token() {
  const p = new URLSearchParams({client_id:process.env.GRAPH_CLIENT_ID || '',client_secret:process.env.GRAPH_CLIENT_SECRET || '',scope:'https://graph.microsoft.com/.default',grant_type:'client_credentials'});
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(process.env.GRAPH_TENANT_ID || '')}/oauth2/v2.0/token`,{method:'POST',body:p,signal:AbortSignal.timeout(30_000)});
  if(!r.ok) throw Error(`Autenticação de e-mail recusada (${r.status}).`);
  return (await r.json()).access_token;
}
async function send(message) {
  const access=await token();
  const r=await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(SENDER)}/sendMail`,{method:'POST',headers:{Authorization:`Bearer ${access}`,'Content-Type':'application/json'},body:JSON.stringify({message,saveToSentItems:true}),signal:AbortSignal.timeout(45_000)});
  if(!r.ok) throw Error(`Envio de e-mail não confirmado (${r.status}).`);
  return {accepted:true,provider:'Microsoft Graph',status:r.status,sender:SENDER};
}
async function storage() {
  const { openMongoAppStorage } = await import('./db.js');
  const db=await openMongoAppStorage();
  if(!db) throw Error('Rotina Uno exige banco persistente.');
  return db;
}
export async function unoBillingStatus() {
  const db=await storage();
  const users=await db.collection('users').find({}, {projection:{name:1,nome:1,email:1,role:1,perfil:1,active:1,ativo:1}}).toArray();
  const runs=await db.collection('unoBillingDailyRuns').find({_id:{$ne:'execution-lease'}},{projection:{report:0}}).sort({startedAt:-1}).limit(8).toArray();
  return {enabled:process.env.UNO_BILLING_ENABLED==='true',configured:Boolean(process.env.UNO_USERNAME&&process.env.UNO_PASSWORD),schedule:SCHEDULE_LABEL,timeZone:ZONE,sender:SENDER,recipients:activeAdmins(users),runs};
}
export async function runUnoBilling({now=new Date(),manual=false,test=false,dryRun=false,dependencies={}}={}) {
  if(!manual && !due(now)) return {skipped:'outside_schedule'};
  const date=localClock(now).date, db=await (dependencies.storage || storage)(), runs=db.collection('unoBillingDailyRuns');
  const id=`daily:${date}`, owner=randomUUID();
  try {
    await runs.updateOne({_id:'execution-lease',expiresAt:{$lt:now}},{$set:{owner,expiresAt:new Date(now.getTime()+LEASE_MS)}},{upsert:true});
  } catch(e) {if(e.code===11000) return {skipped:'another_run_in_progress'}; throw e;}
  let sending=false;
  try {
    const existing=await runs.findOne({_id:id});
    if(['sent','sending','send_uncertain'].includes(existing?.status)) return {skipped:existing.status,id};
    if(!manual && existing && (existing.attempts>=MAX_ATTEMPTS || new Date(existing.retryAfter)>now)) return {skipped:'retry_pending_or_exhausted',id};
    const recipients=activeAdmins(await db.collection('users').find({},{projection:{name:1,nome:1,email:1,role:1,perfil:1,active:1,ativo:1}}).toArray());
    if (!dryRun) {
      await runs.updateOne({_id:id}, {
        $set: {status:'collecting',startedAt:now,recipients,test,owner},
        $unset: {collectionDiagnostic:''},
        $inc: {attempts:1}
      }, {upsert:true});
    }
    if(!process.env.UNO_USERNAME || !process.env.UNO_PASSWORD) throw Error('Credenciais Uno não configuradas.');
    if(!recipients.length) throw Error('Nenhum administrador ativo com e-mail válido.');
    const report=await (dependencies.collect || collect)(date), summary=summarize(report,date), message=buildMail(summary,report,recipients,test);
    if(dryRun) return {preview:true,recipients,summary,subject:message.subject};
    await runs.updateOne({_id:id,owner},{$set:{status:'sending',summary,report,subject:message.subject,sendingAt:new Date()}});
    sending=true;
    const delivery=await (dependencies.send || send)(message);
    await runs.updateOne({_id:id,owner},{$set:{status:'sent',sentAt:new Date(),delivery},$unset:{error:'',retryAfter:''}});
    console.log('UNO faturamento: envio aceito',date,recipients.length,summary.totals);
    return {id,status:'sent',recipients,summary,delivery};
  } catch(e) {
    const error = String(e.message || 'Falha na rotina fiscal.').slice(0,250);
    const collectionDiagnostic = e.collectionDiagnostic;
    if(!dryRun) await runs.updateOne({_id:id},{$set:{
      status:sending?'send_uncertain':'failed',error,failedAt:new Date(),retryAfter:new Date(Date.now()+RETRY_MS),
      ...(collectionDiagnostic ? {collectionDiagnostic} : {})
    }},{upsert:true});
    console.error('UNO faturamento:',error);
    if(!dryRun && !sending) {
      const failed=await runs.findOne({_id:id});
      if(failed?.attempts>=MAX_ATTEMPTS && !failed.failureNoticeAttemptedAt && failed.recipients?.length) {
        await runs.updateOne({_id:id},{$set:{failureNoticeAttemptedAt:new Date()}});
        try {await (dependencies.send || send)({subject:`Alcateia | Falha na consulta Uno | ${date}`,body:{contentType:'Text',content:`A rotina de faturamento não concluiu após ${MAX_ATTEMPTS} tentativas. Os dados exigem validação antes do envio do comparativo. ${error}`},toRecipients:failed.recipients.map(r=>({emailAddress:{address:r.email}}))});} catch {console.error('UNO: aviso de falha não confirmado.');}
      }
    }
    throw Object.assign(new Error(error), collectionDiagnostic ? { collectionDiagnostic } : {});
  } finally {await runs.deleteOne({_id:'execution-lease',owner});}
}
export function startUnoBillingScheduler() {
  if(process.env.UNO_BILLING_ENABLED!=='true') return;
  let busy=false;
  const tick=async()=>{if(busy)return;busy=true;try{await runUnoBilling();}catch(e){console.error('UNO diário:',e.message);}finally{busy=false;}};
  tick();const interval=setInterval(tick,60_000);interval.unref();return interval;
}

