import assert from 'node:assert/strict';
import test from 'node:test';
import { startIntakeQa } from '../test-support/intake-http-fixture.js';
import { curriculumSearchMatcher, pageCurriculums } from '../workspace-bootstrap.js';

test('busca por identidade e termos técnicos considera todos os termos sem exigir acentos', () => {
  const curriculum = {
    id: 'controle-938',
    nome: 'Érica Rodrigues',
    email: 'erica@example.test',
    telefone: '5511999991234',
    linkedin: 'https://www.linkedin.com/in/erica-rodrigues',
    experiencia_profissional: [{ empresa: 'Teste', atividades: ['Implantação de Datasul', 'Benefícios sociais'] }]
  };
  assert.ok(curriculumSearchMatcher('938 erica@example.test', 'implantacao / benefícios')(curriculum));
  assert.ok(curriculumSearchMatcher('erica rodrigues 1234', 'datasul; beneficios')(curriculum));
  assert.equal(curriculumSearchMatcher('erica silva', 'datasul')(curriculum), false);
  assert.equal(curriculumSearchMatcher('erica', 'datasul oracle')(curriculum), false);
});

test('paginação encerra a leitura assim que encontra mais um resultado', async () => {
  let read = 0;
  let closed = false;
  async function* rows() {
    try {
      for (let id = 1; id <= 500; id += 1) {
        read += 1;
        yield { id, skills: 'Datasul' };
      }
    } finally {
      closed = true;
    }
  }
  const result = await pageCurriculums(rows(), { skills: 'datasul', page: 2, pageSize: 25 });
  assert.equal(read, 51);
  assert.equal(closed, true);
  assert.equal(result.hasNext, true);
  assert.deepEqual(result.items.map(({ id }) => id), Array.from({ length: 25 }, (_, index) => index + 26));
});

test('a última alocação inativada bloqueia novo login e encerra a sessão do consultor', async (t) => {
  const qa = await startIntakeQa({ intakeOnly: false, data: {
    allocateds: ['um', 'dois'].map((id) => ({
      id, code: id, clientId: 'dtt', consultant: 'Consultor QA',
      consultantEmail: 'consultor@example.test', active: true
    }))
  } });
  t.after(() => qa.stop());
  const token = await qa.login('gerson@alcateiaconsulting.com.br');
  const consultant = await qa.login('consultor@example.test');
  assert.equal((await qa.request('/api/allocateds/um', { token, method: 'PATCH', body: { active: false } })).status, 200);
  assert.equal((await qa.request('/api/bootstrap', { token: consultant })).status, 200);
  assert.equal((await qa.request('/api/allocateds/dois', { token, method: 'PATCH', body: { active: false } })).status, 200);
  assert.equal((await qa.request('/api/bootstrap', { token: consultant })).status, 403);
  assert.equal((await qa.request('/api/login', {
    method: 'POST', body: { email: 'consultor@example.test', password: qa.password }
  })).status, 403);
  const users = (await qa.request('/api/bootstrap?view=users', { token })).body.users;
  assert.equal(users.find((user) => user.email === 'consultor@example.test').active, false);
});

test('login, módulos e busca de currículos disponibilizam somente os dados da tela solicitada', async (t) => {
  const originalText = 'Texto integral com ç e acentuação. '.repeat(2200).trim();
  const curriculums = Array.from({ length: 55 }, (_, index) => {
    const id = `talento-${String(index + 1).padStart(2, '0')}`;
    return {
      id, id_controle: id, nome: `Profissional de QA ${index + 1}`, email: `${id}@example.test`,
      experiencia_profissional: 'Implantação Datasul', skills: 'Datasul e Folha', texto_integral_original: originalText
    };
  });
  const qa = await startIntakeQa({ intakeOnly: false, data: {
    curriculums,
    clients: [{ id: 'dtt', customerName: 'DTT', usesTimesheet: true }],
    opportunities: [{ id: 'opp-qa', name: 'Consultoria Datasul', clientId: 'dtt', status: 'Open' }],
    allocateds: [
      { id: 'meu', clientId: 'dtt', consultant: 'Consultor QA', consultantEmail: 'consultor@example.test', active: true },
      { id: 'outro', clientId: 'dtt', consultantEmail: 'outro@example.test', active: true }
    ],
    workHours: [
      { id: 'minhas-horas', allocatedId: 'meu', clientId: 'dtt', date: '2026-11-25', hours: 8 },
      { id: 'horas-outro', allocatedId: 'outro', clientId: 'dtt', date: '2026-11-25', hours: 7 }
    ]
  } });
  t.after(() => qa.stop());

  const token = await qa.login('gerson@alcateiaconsulting.com.br');
  const dashboard = await qa.request('/api/bootstrap', { token });
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.currentUser.role, 'Admin');
  assert.equal(dashboard.body.opportunities.length, 1);
  assert.ok(dashboard.body.indicators);
  assert.equal('curriculums' in dashboard.body, false);
  assert.equal('workHours' in dashboard.body, false);
  assert.ok(Buffer.byteLength(JSON.stringify(dashboard.body)) < 100000);

  const opportunities = await qa.request('/api/bootstrap?view=opportunities', { token });
  assert.equal(opportunities.status, 200);
  assert.equal(opportunities.body.curriculums.length, 55);
  assert.equal(opportunities.body.curriculums[0].email, 'talento-01@example.test');
  assert.equal('texto_integral_original' in opportunities.body.curriculums[0], false);
  assert.equal('skills' in opportunities.body.curriculums[0], false);

  const talent = await qa.request('/api/bootstrap?view=curriculums', { token });
  assert.equal(talent.status, 200);
  assert.equal(talent.body.talentStats.total_candidatos, 55);
  for (const key of ['opportunities', 'candidates', 'selectedCandidates', 'emailProcessing']) {
    assert.equal(Object.hasOwn(talent.body, key), false, key);
  }
  const options = await qa.request('/api/curriculums/selection/opportunities', { token });
  assert.equal(options.status, 200);
  assert.deepEqual(options.body.opportunities.map(({ id, status }) => ({ id, status })), [{ id: 'opp-qa', status: 'Open' }]);
  assert.equal(Object.hasOwn(options.body.opportunities[0], 'jobDescription'), false);
  assert.equal('curriculums' in talent.body, false);

  const firstPage = (await qa.request('/api/curriculums?skills=implantacao+datasul', { token })).body;
  const secondPage = (await qa.request('/api/curriculums?skills=implantacao+datasul&page=2', { token })).body;
  const lastPage = (await qa.request('/api/curriculums?skills=implantacao+datasul&page=3', { token })).body;
  assert.deepEqual([firstPage.items.length, secondPage.items.length, lastPage.items.length], [25, 25, 5]);
  assert.deepEqual([firstPage.hasNext, secondPage.hasNext, lastPage.hasNext], [true, true, false]);
  assert.equal(secondPage.items[0].id_controle, 'talento-26');
  assert.equal(secondPage.items[0].skills, 'Datasul e Folha');
  assert.equal('texto_integral_original' in secondPage.items[0], false);

  const detail = await qa.request('/api/curriculums/talento-26', { token });
  assert.equal(detail.status, 200);
  assert.ok(detail.body.texto_integral_original === originalText, 'o texto integral é recuperado sob demanda');

  const consultant = await qa.login('consultor@example.test');
  const consultantDashboard = await qa.request('/api/bootstrap', { token: consultant });
  assert.equal(consultantDashboard.status, 200);
  assert.deepEqual(consultantDashboard.body.allocateds.map(({ id }) => id), ['meu']);
  assert.equal('opportunities' in consultantDashboard.body, false);
  const billing = await qa.request('/api/bootstrap?view=billingReport', { token: consultant });
  assert.equal(billing.status, 200);
  assert.deepEqual(billing.body.workHours.map(({ id }) => id), ['minhas-horas']);
  assert.equal((await qa.request('/api/bootstrap?view=curriculums', { token: consultant })).status, 403);
  assert.equal((await qa.request('/api/curriculums?name=talento-26', { token: consultant })).status, 403);
});
