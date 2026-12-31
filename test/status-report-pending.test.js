import test from 'node:test';
import assert from 'node:assert/strict';
import { isStatusReportMonth, pendingStatusReports } from '../status-report-pending.js';

const allocation = (id, overrides = {}) => ({
  id, consultant: id, clientId: 'client', active: true, startDate: '2026-09-01',
  consultantEmail: 'teste@example.invalid', phone: '(11) 99999-1234', ...overrides
});

test('pendências incluem mês sem formulário e excluem qualquer entrega da mesma alocação', () => {
  const db = {
    clients: [{ id: 'client', customerName: 'Cliente teste' }],
    allocateds: ['Em aberto', 'Entregue', 'Sem relatório', 'Mês anterior'].map((id) => allocation(id)),
    statusReports: [
      { id: 'relatorio-aberto', allocatedId: 'Em aberto', referenceMonth: '2026-12', deliveryStatus: 'Aberto' },
      { allocatedId: 'Entregue', referenceMonth: '2026-12', deliveryStatus: 'Aberto' },
      { allocatedId: 'Entregue', referenceMonth: '2026-12', consultantSubmittedAt: '2027-01-02' },
      { allocatedId: 'Mês anterior', referenceMonth: '2026-11', deliveryStatus: 'Salvo' }
    ]
  };
  const rows = pendingStatusReports(db, '2026-12', '2026-12');
  assert.deepEqual(rows.map(({ allocatedId, reportId }) => [allocatedId, reportId]), [
    ['Em aberto', 'relatorio-aberto'], ['Mês anterior', ''], ['Sem relatório', '']
  ]);
  assert.equal(rows[0].phone, '5511999991234');
});

test('alocações fora da competência não são cobradas e WhatsApp funciona sem e-mail', () => {
  const db = {
    clients: [], statusReports: [], allocateds: [
      allocation('Encerrado', { active: false, endDate: '2026-09-25' }),
      allocation('Saiu no mês', { active: false, endDate: '2026-10-07', consultantEmail: '', phone: '+55 (11) 99999-1234' }),
      allocation('Início futuro', { startDate: '2026-11-01' }),
      allocation('Inativo sem término', { active: false }),
      allocation('Sem data inicial', { startDate: '' })
    ]
  };
  const rows = pendingStatusReports(db, '2026-10', '2026-12');
  assert.deepEqual(rows.map(({ allocatedId, email, phone }) => [allocatedId, email, phone]), [
    ['Saiu no mês', '', '5511999991234']
  ]);
  assert.equal(isStatusReportMonth('2026-13'), false);
  assert.equal(isStatusReportMonth('2026-12'), true);
});
