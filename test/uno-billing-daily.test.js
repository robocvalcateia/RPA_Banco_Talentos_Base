import test from 'node:test';
import assert from 'node:assert/strict';
import {due,localClock,activeAdmins,summarize,buildMail} from '../uno-billing-daily.js';
const fixtures=()=>({schemaVersion:1,asOf:'2027-01-04',fromDate:'2026-12-01',cancelledExcluded:true,companies:[{company:'1',count:1,grossCents:10000,screenVerified:true},{company:'4',count:1,grossCents:20000,screenVerified:true}],invoices:[{company:'1',invoice:'10',series:'1',clientCode:'1',client:'Cliente A',date:'2026-12-20',grossCents:10000},{company:'4',invoice:'10',series:'1',clientCode:'1',client:'Cliente A',date:'2027-01-04',grossCents:20000}]});
test('09h Fortaleza every day, including weekends, and bounded restart catchup',()=>{
 assert.equal(due(new Date('2026-12-11T11:59:59Z'),true),false);
 assert.equal(due(new Date('2026-12-11T12:00:00Z'),true),true);
 assert.equal(due(new Date('2026-12-12T12:00:00Z'),true),true);
 assert.equal(due(new Date('2026-12-13T11:59:59Z'),true),false);
 assert.equal(due(new Date('2026-12-13T12:00:00Z'),true),true);
 assert.equal(due(new Date('2026-12-13T21:00:00Z'),true),false);
 assert.equal(due(new Date('2026-12-14T20:59:00Z'),true),true);
 assert.equal(due(new Date('2026-12-14T21:00:00Z'),true),false);
 assert.equal(due(new Date('2026-12-11T12:00:00Z'),false),false);
 assert.equal(localClock(new Date('2027-01-01T02:00:00Z')).date,'2026-12-31');
});
test('active Admin recipients only, no hardcoded mailing list or duplicates',()=>{
 const rows=[{role:'Admin',email:'a@empresa.com'},{role:'ADMIN',active:'sim',email:'B@empresa.com'},{role:'admin',email:'a@empresa.com'},{role:'Gestão',email:'g@empresa.com'},{role:'Admin',active:false,email:'c@empresa.com'},{role:'Admin',active:'false',email:'d@empresa.com'},{perfil:'Admin',ativo:0,email:'e@empresa.com'},{role:'Admin',email:'invalid'}];
 assert.deepEqual(activeAdmins(rows).map(x=>x.email),['a@empresa.com','b@empresa.com']);
});
test('year rollover, same invoice number in different companies, by-client totals',()=>{
 const s=summarize(fixtures(),'2027-01-04');
 assert.equal(s.previous,'2026-12');assert.equal(s.rows.length,1);
 assert.deepEqual(s.totals,{previousCents:10000,currentCents:20000,previousCount:1,currentCount:1});
});
test('missing company, stale date, duplicated invoice and mismatched evidence block sending',()=>{
 for(const change of [r=>r.companies.pop(),r=>r.asOf='2027-01-03',r=>r.invoices.push({...r.invoices[0]}),r=>r.companies[0].grossCents++,r=>r.invoices[0].date='2026-11-30',r=>r.cancelledExcluded=false,r=>r.companies[1].screenVerified=false]){const r=fixtures();change(r);assert.throws(()=>summarize(r,'2027-01-04'));}
});
test('clients billed in only one month and negative adjustments remain explicit',()=>{
 const r=fixtures();r.invoices[1].clientCode='2';r.invoices[1].client='Cliente B';r.invoices[1].grossCents=-20000;r.companies[1].grossCents=-20000;
 const s=summarize(r,'2027-01-04');assert.equal(s.rows.length,2);assert.equal(s.totals.currentCents,-20000);
});
test('mail labels full previous month vs MTD and contains two CSV attachments',()=>{
 const r=fixtures(),m=buildMail(summarize(r,'2027-01-04'),r,[{name:'Admin',email:'a@empresa.com'}],true);
 assert.match(m.subject,/\[TESTE\]/);assert.match(m.body.content,/mês completo e outro ainda em andamento/);assert.equal(m.attachments.length,2);assert.equal(m.toRecipients[0].emailAddress.address,'a@empresa.com');
 assert.match(m.body.content,/todos os dias às 09:00/);
});

