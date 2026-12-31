export function isStatusReportMonth(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function allocationCoversMonth(allocated, month, currentMonth) {
  const start = String(allocated.startDate || '').slice(0, 7);
  const end = String(allocated.endDate || '').slice(0, 7);
  if (start && start > month || end && end < month) return false;
  if (month === currentMonth && allocated.active === true) return true;
  return isStatusReportMonth(start) && (allocated.active === true || isStatusReportMonth(end));
}

export function pendingStatusReports(db, month, currentMonth) {
  const reportsByAllocation = new Map();
  for (const report of db.statusReports) {
    if (report.referenceMonth !== month) continue;
    const rows = reportsByAllocation.get(report.allocatedId) || [];
    rows.push(report);
    reportsByAllocation.set(report.allocatedId, rows);
  }

  const clientsById = new Map(db.clients.map((client) => [client.id, client]));
  return db.allocateds.flatMap((allocated) => {
    if (!allocationCoversMonth(allocated, month, currentMonth)) return [];
    const reports = reportsByAllocation.get(allocated.id) || [];
    if (reports.some((report) => report.consultantSubmittedAt || report.deliveryStatus?.trim().toLowerCase() === 'salvo')) return [];

    const email = String(allocated.consultantEmail || '').trim().toLowerCase();
    let phone = String(allocated.phone || '').replace(/\D/g, '');
    if (phone.length === 11) phone = `55${phone}`;
    return [{
      allocatedId: allocated.id,
      consultantName: allocated.consultant,
      clientName: clientsById.get(allocated.clientId)?.customerName || allocated.clientName || '',
      reportId: reports[0]?.id || '',
      email: /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ? email : '',
      phone: /^55[1-9]\d9\d{8}$/.test(phone) ? phone : ''
    }];
  }).sort((first, second) => first.consultantName.localeCompare(second.consultantName, 'pt-BR', { sensitivity: 'base' }));
}
