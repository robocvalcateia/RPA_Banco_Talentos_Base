(() => {
  const stages = Object.freeze([
    'Mapeada', 'Abordagem', 'Conversa', 'Diagnóstico', 'Proposta',
    'Piloto', 'Ganha', 'Recorrência', 'Perdida'
  ]);
  const scoreCriteria = Object.freeze([
    ['Aderência', 25], ['Evidência', 25], ['Acesso', 20], ['Potencial', 15], ['Momento', 15]
  ]);
  const activityTypes = Object.freeze(['Nota', 'Contato', 'Reunião', 'Pesquisa', 'Retorno concluído']);
  const kitStatuses = Object.freeze(['Em validação', 'Aprovado', 'Ajustar']);
  const kitTypes = Object.freeze({
    pdf: { label: 'PDF', extension: '.pdf', mime: 'application/pdf' },
    pptx: { label: 'PowerPoint', extension: '.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
    xlsx: { label: 'Planilha de abordagens', extension: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
  });
  const goalMetrics = Object.freeze([
    ['accounts', 'Contas mapeadas'], ['priority', 'Prioridade A'], ['Conversa', 'Conversas'],
    ['Diagnóstico', 'Diagnósticos'], ['Proposta', 'Propostas'], ['Piloto', 'Pilotos'],
    ['Recorrência', 'Recorrências'], ['partners', 'Parceiros ativos']
  ]);
  const today = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(now);
  const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/\s+/g, ' ');
  const hasValue = (value) => typeof value === 'number' && Number.isFinite(value);
  const score = (scores) => scores.length ? scores.reduce((sum, value) => sum + value, 0) : null;
  const live = (account) => account.stage !== 'Perdida';
  const won = (account) => ['Ganha', 'Recorrência'].includes(account.stage);
  const qualified = (account) => stages.indexOf(account.stage) >= 2 && stages.indexOf(account.stage) <= 5;
  const due = (account, date) => live(account) && Boolean(account.nextAction && account.due && account.due <= date);

  function priorityFor(scores, fallback) {
    const total = score(scores);
    if (total === null) return fallback;
    if (total >= 80) return 'A';
    return total >= 60 ? 'B' : 'C';
  }

  function summarize(accounts, date = today()) {
    const active = accounts.filter(live);
    const opportunities = active.filter(qualified);
    const valued = opportunities.filter((account) => hasValue(account.amount));
    const forecast = valued.filter((account) => hasValue(account.probability));
    const wonWithAmount = active.filter((account) => won(account) && hasValue(account.amount));
    return {
      accounts: accounts.length,
      contacts: accounts.reduce((sum, account) => sum + account.contacts.length, 0),
      active: active.length,
      priority: active.filter((account) => account.priority === 'A').length,
      pending: active.filter((account) => due(account, date)).length,
      qualified: opportunities.length,
      value: valued.length ? valued.reduce((sum, account) => sum + account.amount, 0) : null,
      forecast: forecast.length ? forecast.reduce((sum, account) => sum + account.amount * account.probability / 100, 0) : null,
      wonValue: wonWithAmount.length ? wonWithAmount.reduce((sum, account) => sum + account.amount, 0) : null
    };
  }

  function goalCount(accounts, metric, start, end = today()) {
    if (metric === 'accounts') return accounts.filter(live).length;
    if (metric === 'priority') return accounts.filter((account) => live(account) && account.priority === 'A').length;
    if (metric === 'partners') return accounts.filter((account) => live(account) && account.activePartner).length;
    return accounts.filter((account) => account.history.some((item) => item.stage === metric
      && (!start || item.date >= start) && item.date <= end)).length;
  }

  globalThis.AlcateiaCrmCore = Object.freeze({
    stages, scoreCriteria, activityTypes, kitStatuses, kitTypes, goalMetrics, today, normalize, score,
    live, won, qualified, due, priorityFor, summarize, goalCount
  });
})();
