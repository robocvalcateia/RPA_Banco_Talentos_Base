(() => {
  const core = globalThis.AlcateiaCrmCore;
  const panels = {
    overview: 'Visão executiva', accounts: 'Contas', funnel: 'Funil de vendas', agenda: 'Agenda',
    kits: 'Kits comerciais', contacts: 'Contatos', bulletins: 'Boletins', reports: 'Relatórios'
  };
  const detailTabs = { account: 'Conta', pipeline: 'Funil e ações', kit: 'Kit e mensagens', contacts: 'Contatos', history: 'Histórico' };
  const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const money = (value) => value == null ? '—' : currency.format(value);
  const dateLabel = (value) => value ? value.slice(0, 10).split('-').reverse().join('/') : '—';
  const choices = (items) => [...new Set(items.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const position = (account) => account.headquarters || [account.city, account.uf].filter(Boolean).join(' / ');

  window.bindAlcateiaCrm = function bindAlcateiaCrm({
    api, apiDownload, escapeHtml: esc, openSurfaceDialog, closeSurfaceDialog, navigate, userName
  }) {
    const root = document.getElementById('crm');
    const dialog = document.getElementById('crmDialog');
    const dialogTitle = dialog.querySelector('#crmDialogTitle');
    const dialogSummary = dialog.querySelector('#crmDialogSummary');
    const dialogBody = dialog.querySelector('#crmDialogContent');
    const dialogStatus = dialog.querySelector('#crmDialogStatus');
    const content = root.querySelector('#crmContent');
    const filtersArea = root.querySelector('#crmFilters');
    const navigation = root.querySelector('#crmNavigation');
    const toolbar = root.querySelector('#crmToolbar');
    const status = root.querySelector('#crmStatus');
    const count = root.querySelector('#crmCount');
    let data;
    let pendingLoad;
    let sessionVersion = 0;
    let panel = 'overview';
    let filters = {};
    let reportDates = {};
    let drill = '';
    let sorting = { column: 'priority', descending: false };
    let detail;
    let busy = false;
    let draggedAccount = '';

    const action = (label, command, attributes = '', style = 'secondary-action') =>
      `<button type="button" class="${style}" data-crm-action="${command}" ${attributes}>${esc(label)}</button>`;
    const badge = (label, variant = '') => `<span class="crm-badge ${variant}">${esc(label)}</span>`;
    const empty = (label) => `<p class="crm-empty">${esc(label)}</p>`;
    const accountAttrs = (id, tab = '') => `data-crm-account="${esc(id)}" data-crm-detail="${esc(tab)}"`;
    const accountLink = (account, tab = '') => action(account.name, 'account', accountAttrs(account.id, tab), 'crm-text-action');
    const accountById = (id) => data?.accounts.find((account) => account.id === id);
    const actualPanel = (name) => Object.hasOwn(panels, name) ? name : 'overview';
    const link = (label, url) => /^(https?:\/\/|mailto:|tel:)/i.test(url || '')
      ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : '';
    const box = (heading, body, controls = '') =>
      `<section class="crm-box"><div class="crm-box-heading"><h3>${esc(heading)}</h3>${controls}</div>${body}</section>`;
    const numberCard = (label, value, name, caption = '') =>
      `<button type="button" class="crm-stat" data-crm-action="drill" data-crm-drill="${name}">
        <span>${esc(label)}</span><strong>${esc(value)}</strong>${caption ? `<small>${esc(caption)}</small>` : ''}
      </button>`;
    const labels = { active: 'Contas ativas', priority: 'Prioridade A', qualified: 'Oportunidades qualificadas',
      pending: 'Retornos pendentes', won: 'Contratos ganhos', all: 'Todas as contas' };

    function select(name, label, values, selected = '', placeholder = '') {
      return `<label>${esc(label)}<select name="${name}">
        ${placeholder ? `<option value="">${esc(placeholder)}</option>` : ''}
        ${values.map((value) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(value)}</option>`).join('')}
      </select></label>`;
    }

    function input(name, label, value = '', type = 'text', attributes = '') {
      const field = type === 'textarea'
        ? `<textarea name="${name}" rows="3" ${attributes}>${esc(value ?? '')}</textarea>`
        : `<input name="${name}" type="${type}" value="${esc(value ?? '')}" ${attributes}>`;
      return `<label${type === 'textarea' ? ' class="full"' : ''}>${esc(label)}${field}</label>`;
    }

    function renderFilters() {
      const accounts = data.accounts;
      filtersArea.innerHTML = `<form class="crm-filter-form" data-crm-form="filters">
        ${input('query', 'Buscar', filters.query, 'search', 'placeholder="Empresa, profissional ou cidade"')}
        ${select('stage', 'Etapa', core.stages, filters.stage, 'Todas')}
        ${select('owner', 'Responsável', choices(accounts.map((account) => account.owner)), filters.owner, 'Todos')}
        ${select('sector', 'Setor', choices(accounts.map((account) => account.sector)), filters.sector, 'Todos')}
        ${select('uf', 'UF', choices(accounts.map((account) => account.uf)), filters.uf, 'Todas')}
        ${select('priority', 'Prioridade', ['A', 'B', 'C'], filters.priority, 'Todas')}
        <div class="crm-actions"><button type="submit" class="primary-action">Aplicar filtros</button>
        ${action('Limpar filtros', 'clear')}</div>
      </form>`;
    }

    function selectedAccounts() {
      const query = core.normalize(filters.query);
      const today = core.today();
      const predicates = {
        active: core.live, priority: (a) => core.live(a) && a.priority === 'A', qualified: core.qualified,
        pending: (a) => core.due(a, today), won: core.won, all: () => true
      };
      const matcher = predicates[drill];
      return data.accounts.filter((account) => {
        if (matcher && !matcher(account)) return false;
        if (['stage', 'owner', 'sector', 'uf', 'priority'].some((key) => filters[key] && account[key] !== filters[key])) return false;
        if (!query) return true;
        const text = core.normalize([
          account.name, account.headquarters, account.city, account.offer, account.sector, account.owner,
          ...account.contacts.map((contact) => contact.name + ' ' + contact.role + ' ' + contact.area)
        ].join(' '));
        return query.split(' ').every((word) => text.includes(word));
      });
    }

    function sortAccounts(accounts) {
      const column = sorting.column;
      return [...accounts].sort((a, b) => {
        let difference = 0;
        if (column === 'priority') difference = a.priority.localeCompare(b.priority) || (core.score(b.scores) ?? 0) - (core.score(a.scores) ?? 0);
        else if (column === 'amount') difference = (a.amount ?? -1) - (b.amount ?? -1);
        else if (column === 'stage') difference = core.stages.indexOf(a.stage) - core.stages.indexOf(b.stage);
        else difference = String(a[column] || (column === 'due' ? '9999' : '')).localeCompare(String(b[column] || (column === 'due' ? '9999' : '')), 'pt-BR');
        return (sorting.descending ? -difference : difference) || a.name.localeCompare(b.name, 'pt-BR');
      });
    }

    function table(columns, body, label) {
      return `<div class="crm-table-wrap" tabindex="0" role="region" aria-label="${esc(label)}">
        <table><thead><tr>${columns.map((column) => `<th scope="col">${column}</th>`).join('')}</tr></thead>
        <tbody>${body}</tbody></table></div>`;
    }

    function renderAccounts(accounts) {
      if (!accounts.length) return empty('Nenhuma empresa neste recorte.');
      const columns = [
        ['name', 'Empresa'], ['headquarters', 'Sede'], ['owner', 'Responsável'], ['priority', 'Prioridade'],
        ['stage', 'Etapa'], ['offer', 'Serviço'], ['amount', 'Valor'], ['due', 'Retorno']
      ].map(([key, label]) => action(label + (sorting.column === key ? sorting.descending ? ' ↓' : ' ↑' : ''), 'sort',
        `data-crm-column="${key}"`, 'crm-text-action'));
      const rows = sortAccounts(accounts).map((account) => `<tr>
        <td>${accountLink(account)}<small>${esc(account.sector)}</small></td><td>${esc(position(account)) || '—'}</td>
        <td>${esc(account.owner) || '—'}</td><td>${priorityBadge(account)}</td><td>${badge(account.stage)}</td>
        <td>${esc(account.offer) || '—'}</td><td class="crm-number">${money(account.amount)}</td><td>${dateLabel(account.due)}</td>
      </tr>`).join('');
      return box('Carteira comercial', table(columns, rows, 'Carteira comercial'), action('Exportar CSV', 'accounts-csv'));
    }

    function priorityBadge(account) {
      const score = core.score(account.scores);
      return badge(account.priority + (score == null ? '' : ' · ' + score), 'crm-priority-' + account.priority.toLowerCase());
    }

    function distribution(accounts, key, heading) {
      const counts = new Map();
      for (const account of accounts) {
        const value = account[key] || 'A identificar';
        counts.set(value, (counts.get(value) || 0) + 1);
      }
      const rows = key === 'stage' ? core.stages.map((stage) => [stage, counts.get(stage) || 0])
        : [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
      return box(heading, rows.length ? `<div class="crm-bars">${rows.map(([label, total]) => `<div>
        <span>${esc(label)}</span><progress value="${total}" max="${accounts.length || 1}" aria-label="${esc(label)}"></progress>
        <strong>${total}</strong></div>`).join('')}</div>` : empty('Sem dados no recorte.'));
    }

    function goals(accounts) {
      const { name, start, end, goals: targets } = data.settings;
      const today = core.today();
      const through = end && end < today ? end : today;
      const rows = core.goalMetrics.map(([key, label]) => {
        const value = core.goalCount(accounts, key, start, through);
        const target = targets[key];
        return `<div><span>${esc(label)}</span><progress value="${target ? Math.min(value, target) : 0}" max="${target || 1}" aria-label="${esc(label)}"></progress>
          <strong>${value}${target == null ? '' : ' / ' + target}</strong></div>`;
      }).join('');
      const period = name || start || end
        ? `<p class="crm-muted">${[name, start || end ? dateLabel(start) + ' a ' + dateLabel(end) : ''].filter(Boolean).map(esc).join(' · ')}</p>` : '';
      return box('Metas do ciclo', period + `<div class="crm-bars">${rows}</div>`, action('Editar metas', 'settings'));
    }

    function agendaItem(account, today) {
      const overdue = account.due && account.due < today;
      return `<article class="crm-entry"><div>${accountLink(account, 'pipeline')}<p>${esc(account.nextAction)}</p>
        <small>${esc(account.owner || '')}</small></div>
        ${badge(account.due ? dateLabel(account.due) : 'Sem data', overdue ? 'crm-overdue' : '')}
        ${action('Concluir retorno', 'complete-return', accountAttrs(account.id, 'pipeline'))}
      </article>`;
    }

    function renderOverview(accounts) {
      const totals = core.summarize(accounts);
      const today = core.today();
      const ordered = accounts.filter((account) => core.live(account) && account.nextAction)
        .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
      return `<div class="crm-stat-grid">
        ${numberCard('Contas ativas', totals.active, 'active', totals.contacts + ' contatos no recorte')}
        ${numberCard('Prioridade A', totals.priority, 'priority')}
        ${numberCard('Funil qualificado', money(totals.value), 'qualified', totals.qualified + ' oportunidades')}
        ${numberCard('Retornos pendentes', totals.pending, 'pending', 'Hoje e em atraso')}
      </div>
      <div class="crm-columns">${box('Próximas ações', ordered.slice(0, 5).map((account) => agendaItem(account, today)).join('')
        || empty('Nenhum retorno programado.'), action('Abrir agenda', 'navigate', 'data-crm-panel="agenda"'))}
      ${goals(accounts)}</div>
      <div class="crm-columns">${distribution(accounts, 'uf', 'Carteira por UF')}${distribution(accounts, 'stage', 'Carteira por etapa')}</div>`;
    }

    function renderFunnel(accounts) {
      const totals = core.summarize(accounts);
      const lanes = core.stages.map((stage) => {
        const items = sortAccounts(accounts.filter((account) => account.stage === stage));
        return `<section class="crm-lane" data-crm-stage="${esc(stage)}"><h3>${esc(stage)} ${badge(items.length)}</h3>
          ${items.map((account) => action(`${account.name}`, 'account',
            accountAttrs(account.id, 'pipeline') + ' draggable="true"', 'crm-account-card')
            + `<div class="crm-lane-context">${esc(account.offer) || '—'} <span>${money(account.amount)}</span></div>`).join('') || empty('Sem contas')}
        </section>`;
      }).join('');
      return `<div class="crm-stat-grid">
        ${numberCard('Oportunidades qualificadas', totals.qualified, 'qualified', 'Da conversa ao piloto')}
        ${numberCard('Valor em aberto', money(totals.value), 'qualified')}
        ${numberCard('Previsão ponderada', money(totals.forecast), 'qualified', 'Valor × probabilidade')}
        ${numberCard('Contratos ganhos', money(totals.wonValue), 'won')}
        </div><p class="crm-muted">Arraste uma conta para outra etapa ou abra a ficha para registrar a movimentação.</p>
        <div class="crm-board" tabindex="0" role="region" aria-label="Etapas do funil de vendas">${lanes}</div>`;
    }

    function renderAgenda(accounts) {
      const today = core.today();
      const items = accounts.filter((account) => core.live(account) && account.nextAction)
        .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
      const groups = [
        ['Em atraso', (a) => a.due && a.due < today], ['Hoje', (a) => a.due === today],
        ['Próximos retornos', (a) => a.due > today], ['Sem data', (a) => !a.due]
      ];
      return `<div class="crm-columns">${groups.map(([label, matcher]) => {
        const matched = items.filter(matcher);
        return box(label, matched.map((account) => agendaItem(account, today)).join('') || empty('Nenhum retorno nesta faixa.'), badge(matched.length));
      }).join('')}</div>`;
    }

    function renderContacts(accounts) {
      const rows = sortAccounts(accounts).flatMap((account) => account.contacts.map((contact) => `<tr>
        <td>${action(contact.name, 'account', accountAttrs(account.id, 'contacts') + ` data-crm-contact="${esc(contact.id)}"`, 'crm-text-action')}</td>
        <td>${accountLink(account)}</td><td>${esc(contact.role) || '—'}<small>${esc(contact.level)}</small></td>
        <td>${esc(contact.service) || '—'}</td><td>${link('LinkedIn', contact.linkedin) || '—'}</td>
        <td>${esc(contact.channelType) || '—'}</td>
        <td>${contact.message ? action('Copiar mensagem', 'copy', `data-crm-account="${esc(account.id)}" data-crm-contact="${esc(contact.id)}"`) : '—'}</td>
      </tr>`)).join('');
      return box('Contatos por empresa', rows ? table(['Profissional', 'Empresa', 'Cargo', 'Serviço', 'LinkedIn', 'Canal externo', 'Abordagem'], rows, 'Contatos')
        : empty('Nenhum contato neste recorte.'), action('Exportar CSV', 'contacts-csv'));
    }

    function renderKits(accounts) {
      const kits = sortAccounts(accounts.filter((account) => account.kit));
      return box('Materiais comerciais', kits.length ? `<div class="crm-kit-grid">${kits.map((account) => `<article class="crm-kit">
        ${badge(account.kit.status)}<h4>${esc(account.kit.title)}</h4>${accountLink(account)}<p>${esc(account.offer)}</p>
        ${action('Revisar kit', 'account', accountAttrs(account.id, 'kit'))}</article>`).join('')}</div>`
        : empty('Abra a ficha de uma conta para cadastrar o primeiro kit comercial.'), action('Ver contas', 'navigate', 'data-crm-panel="accounts"'));
    }

    function renderBulletins(accounts) {
      const byId = new Map(accounts.map((account) => [account.id, account]));
      const bulletins = [...data.bulletins].sort((a, b) => b.date.localeCompare(a.date));
      const rows = bulletins.filter((item) => item.accountIds.some((id) => byId.has(id))).map((item) => `<article class="crm-entry">
        <div><strong>${esc(item.title)}</strong><small>${dateLabel(item.date)} · ${esc(item.author)}</small>
        <p class="crm-preline">${esc(item.summary)}</p>
        <div class="crm-links">${item.accountIds.filter((id) => byId.has(id)).map((id) => accountLink(byId.get(id))).join('')}
        ${link('Abrir boletim original', item.url)}</div></div>
        ${action('Editar boletim', 'bulletin', `data-crm-bulletin="${esc(item.id)}"`)}</article>`).join('');
      return box('Histórico de boletins', rows || empty('Nenhum boletim vinculado às contas deste recorte.'), action('Novo boletim', 'bulletin'));
    }

    function reportHistory(accounts) {
      return accounts.flatMap((account) => account.history.map((item) => ({ ...item, company: account.name, accountId: account.id })))
        .filter((item) => (!reportDates.start || item.date >= reportDates.start) && (!reportDates.end || item.date <= reportDates.end))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    }

    function renderReports(accounts) {
      const history = reportHistory(accounts);
      const totals = core.summarize(accounts);
      const commercial = history.filter((item) => item.stage || ['Contato', 'Reunião', 'Retorno concluído'].includes(item.type));
      const rows = history.map((item) => `<tr><td>${dateLabel(item.date)}</td>
        <td>${accountLink(accountById(item.accountId), 'history')}</td><td>${esc(item.type)}</td>
        <td class="crm-preline">${esc(item.text)}</td><td>${esc(item.actor)}</td></tr>`).join('');
      return `<form data-crm-form="report-dates" class="crm-filter-form crm-report-period">
        ${input('start', 'Atividades a partir de', reportDates.start, 'date')}
        ${input('end', 'Atividades até', reportDates.end, 'date')}
        <div class="crm-actions"><button class="primary-action" type="submit">Consultar período</button>
          ${action('CSV de atividades', 'activities-csv')}${action('Imprimir ou salvar PDF', 'print')}</div>
        </form>
        <div class="crm-stat-grid">
          ${numberCard('Contas ativas', totals.active, 'active')}
          ${numberCard('Valor qualificado', money(totals.value), 'qualified')}
          ${numberCard('Previsão ponderada', money(totals.forecast), 'qualified')}
          <div class="crm-stat"><span>Atividades comerciais</span><strong>${commercial.length}</strong></div>
        </div>
        <div class="crm-columns">${distribution(accounts, 'stage', 'Posição por etapa')}${goals(accounts)}</div>
        ${box('Movimentações no período', rows ? table(['Data', 'Empresa', 'Tipo', 'Registro', 'Usuário'], rows, 'Movimentações') : empty('Nenhuma atividade registrada no período.'))}`;
    }

    const renderers = { overview: renderOverview, accounts: renderAccounts, funnel: renderFunnel, agenda: renderAgenda,
      contacts: renderContacts, kits: renderKits, bulletins: renderBulletins, reports: renderReports };

    function renderContent() {
      const accounts = selectedAccounts();
      count.textContent = accounts.length + ' de ' + data.accounts.length + ' empresas';
      const scope = drill ? `<div class="crm-drill">${badge(labels[drill])}${action('Remover recorte', 'undrill', '', 'crm-text-action')}</div>` : '';
      content.innerHTML = scope + renderers[panel](accounts);
    }

    function render() {
      navigation.innerHTML = Object.entries(panels).map(([key, label]) =>
        action(label, 'navigate', `data-crm-panel="${key}"${key === panel ? ' aria-current="page"' : ''}`, 'crm-tab')).join('');
      toolbar.innerHTML = action('Nova conta', 'new-account', '', 'primary-action')
        + (data.canImport ? action('Importar planilha', 'import') + action('Baixar backup', 'backup') : '')
        + action('Atualizar', 'refresh');
      renderFilters();
      renderContent();
    }

    const editorForm = (kind, fields, label) => `<form data-crm-form="${kind}" class="form-grid crm-editor">
      ${fields}<div class="crm-actions full"><button class="primary-action" type="submit">${esc(label)}</button></div></form>`;

    function accountFields(account = {}) {
      const value = (name, label, type = 'text', attributes = '') => input(name, label, account[name], type, attributes);
      const scores = core.scoreCriteria.map(([label, max], i) =>
        input('score' + i, label + ' / ' + max, account.scores?.[i], 'number', `min="0" max="${max}" step="1"`)).join('');
      return value('name', 'Empresa', 'text', 'required maxlength="160"') + value('owner', 'Responsável')
        + value('headquarters', 'Sede') + value('city', 'Cidade') + value('uf', 'UF', 'text', 'maxlength="2"')
        + value('sector', 'Setor') + value('size', 'Porte') + value('publishedScale', 'Escala publicada')
        + value('offer', 'Serviço sugerido') + value('area', 'Área de entrada') + value('relationship', 'Relacionamento')
        + select('priority', 'Prioridade', ['A', 'B', 'C'], account.priority || 'B')
        + `<label class="checkbox-field"><input type="checkbox" name="activePartner" ${account.activePartner ? 'checked' : ''}> Parceiro ativo</label>`
        + `<details class="full crm-details"><summary>Avaliação comercial</summary>
          <p class="crm-muted">Informe os cinco critérios. A partir de 80 pontos, a conta fica na classe A. De 60 a 79, B. Abaixo de 60, C.</p>
          <div class="crm-score-grid">${scores}</div></details>`
        + value('approach', 'Abordagem sugerida', 'textarea') + value('evidence', 'Evidências e contexto', 'textarea')
        + value('diagnosticQuestion', 'Pergunta de diagnóstico', 'textarea') + value('notes', 'Anotações', 'textarea')
        + value('source', 'Fonte da empresa') + value('sourceUrl', 'Link da fonte', 'url');
    }

    function pipelineFields(account) {
      const complete = detail.complete;
      return select('stage', 'Etapa atual', core.stages, detail.stageOverride || account.stage)
        + select('category', 'Tipo da atividade', core.activityTypes, complete ? 'Retorno concluído' : 'Nota')
        + input('date', 'Data da atividade', core.today(), 'date', `required max="${core.today()}"`)
        + input('owner', 'Responsável', account.owner)
        + input('amount', 'Valor da oportunidade (R$)', account.amount, 'number', 'min="0" step="0.01"')
        + input('probability', 'Probabilidade (%)', account.probability, 'number', 'min="0" max="100" step="any"')
        + input('expectedClose', 'Fechamento previsto', account.expectedClose, 'date')
        + input('firstContact', 'Primeiro contato', account.firstContact, 'date')
        + input('lastContact', 'Último contato', account.lastContact, 'date')
        + input('note', 'O que aconteceu?', complete ? 'Retorno concluído: ' + account.nextAction : '', 'textarea')
        + input('nextAction', 'Próxima ação', complete ? '' : account.nextAction, 'textarea')
        + input('due', 'Data de retorno', complete ? '' : account.due, 'date');
    }

    function contactFields(contact = {}) {
      const value = (name, label, type = 'text', attrs = '') => input(name, label, contact[name], type, attrs);
      return `<input type="hidden" name="id" value="${esc(contact.id ?? '')}">`
        + value('name', 'Profissional', 'text', 'required maxlength="180"') + value('role', 'Cargo', 'text', 'required')
        + value('level', 'Nível') + value('area', 'Área') + value('service', 'Serviço sugerido')
        + value('linkedin', 'LinkedIn', 'url') + value('email', 'E-mail profissional', 'email')
        + value('phone', 'Telefone corporativo', 'tel') + value('channelType', 'Tipo de contato externo')
        + value('channelUrl', 'Link do canal externo') + value('source', 'Fonte do contato') + value('sourceUrl', 'Link da fonte', 'url')
        + value('channel', 'Contato fora do LinkedIn', 'textarea') + value('approach', 'Abordagem sugerida', 'textarea')
        + value('message', 'Mensagem do LinkedIn', 'textarea');
    }

    function contactCards(account) {
      return account.contacts.map((contact) => `<article class="crm-entry crm-contact-entry"><div>
        <strong>${esc(contact.name)}</strong><small>${esc(contact.role)}</small>
        ${contact.channelType || contact.channel ? `<p>${esc(contact.channelType)}${contact.channel ? ' · ' + esc(contact.channel) : ''}</p>` : ''}
        <div class="crm-links">${link('LinkedIn', contact.linkedin)}${link('Canal externo', contact.channelUrl)}
          ${link('Fonte', contact.sourceUrl)}${contact.email ? link(contact.email, 'mailto:' + contact.email) : ''}</div>
        ${contact.message ? `<details class="crm-details"><summary>Mensagem preparada</summary><p class="crm-preline">${esc(contact.message)}</p>
         ${action('Copiar mensagem', 'copy', `data-crm-account="${esc(account.id)}" data-crm-contact="${esc(contact.id)}"`)}</details>` : ''}
        </div>${action('Editar contato', 'edit-contact', `data-crm-contact="${esc(contact.id)}"`)}</article>`).join('');
    }

    function kitFields(account) {
      const kit = account.kit ?? {};
      const fields = input('title', 'Título', kit.title) + select('status', 'Situação', core.kitStatuses, kit.status || 'Em validação')
        + input('link', 'Link do material comercial', kit.link, 'url')
        + input('brief', 'Abordagem e oferta', kit.brief || account.approach, 'textarea')
        + input('questions', 'Perguntas para a reunião', kit.questions, 'textarea')
        + input('feedback', 'Comentário da revisão', kit.feedback, 'textarea');
      const files = (kit.files ?? []).map((file) => `<article class="crm-entry">
        <div><strong>${esc(file.name)}</strong><small>${esc(core.kitTypes[file.kind].label)} · ${dateLabel(file.insertedAt)}</small></div>
        ${action('Baixar arquivo', 'download-kit', `data-crm-file="${esc(file.id)}"`)}</article>`).join('');
      const upload = editorForm('kit-file', '<label>Documento do kit<input type="file" name="file" accept=".pdf,.pptx,.xlsx" required></label>', 'Anexar arquivo');
      return editorForm('kit', fields, 'Salvar revisão') + box('Documentos do kit', files + upload)
        + (kit.link ? `<div class="crm-links">${link('Abrir material comercial', kit.link)}</div>` : '')
        + (account.contacts.length ? box('Mensagens dos contatos', contactCards(account)) : '');
    }

    function timeline(account) {
      const history = [...account.history].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
      const milestones = choices(history.map((item) => item.stage));
      const mentions = data.bulletins.filter((item) => item.accountIds.includes(account.id));
      return box('Marcos registrados', milestones.length ? `<div class="crm-links">${milestones.map((stage) => badge(stage)).join('')}</div>`
        : empty('Nenhum marco comercial registrado.'))
        + (mentions.length ? box('Boletins vinculados', `<div class="crm-links">${mentions.map((item) =>
          link(item.title, item.url) || esc(item.title)).join('')}</div>`) : '')
        + box('Histórico de atividades', history.length ? history.map((item) => `<article class="crm-entry">
          <div><strong>${esc(item.type)}</strong><small>${dateLabel(item.date)} · ${esc(item.actor)}</small>
          <p class="crm-preline">${esc(item.text)}</p></div></article>`).join('') : empty('Nenhuma atividade registrada.'));
    }

    function accountDialog() {
      const account = accountById(detail.accountId);
      dialogTitle.textContent = account?.name ?? 'Nova conta';
      dialogSummary.textContent = account ? [position(account), account.stage, 'Prioridade ' + account.priority].filter(Boolean).join(' · ') : '';
      const tabs = account ? `<nav class="crm-navigation crm-detail-tabs" aria-label="Ficha da empresa">${Object.entries(detailTabs)
        .map(([key, label]) => action(key === 'contacts' ? label + ' (' + account.contacts.length + ')' : label, 'detail-tab',
          `data-crm-detail="${key}"${detail.tab === key ? ' aria-current="page"' : ''}`, 'crm-tab')).join('')}</nav>` : '';
      let body;
      if (!account || detail.tab === 'account') {
        body = editorForm('account', accountFields(account ?? { owner: userName() }), account ? 'Salvar alterações' : 'Cadastrar conta');
      } else if (detail.tab === 'pipeline') {
        body = editorForm('pipeline', pipelineFields(account), 'Registrar atividade');
      } else if (detail.tab === 'kit') {
        body = kitFields(account);
      } else if (detail.tab === 'contacts') {
        const person = account.contacts.find((contact) => contact.id === detail.contactId);
        body = box(person ? 'Editar contato' : 'Novo contato', editorForm('contact', contactFields(person), 'Salvar contato'))
          + (account.contacts.length ? box('Contatos cadastrados', contactCards(account)) : '');
      } else {
        body = timeline(account);
      }
      dialogBody.innerHTML = tabs + body;
    }

    function settingsDialog() {
      const { name, start, end, goals } = data.settings;
      const fields = input('name', 'Nome do ciclo', name) + input('start', 'Início', start, 'date') + input('end', 'Fim', end, 'date')
        + core.goalMetrics.map(([key, label]) => input('goal-' + key, label, goals[key], 'number', 'min="0" step="1"')).join('');
      dialogTitle.textContent = 'Metas do ciclo';
      dialogBody.innerHTML = editorForm('settings', fields, 'Salvar metas');
    }

    function bulletinDialog() {
      const item = data.bulletins.find((bulletin) => bulletin.id === detail.id) ?? {};
      const accountOptions = sortAccounts(data.accounts).map((account) => `<label class="checkbox-field">
        <input type="checkbox" name="accountIds" value="${esc(account.id)}" ${item.accountIds?.includes(account.id) ? 'checked' : ''}>
        <span>${esc(account.name)}</span></label>`).join('');
      const fields = input('title', 'Título', item.title, 'text', 'required') + input('date', 'Data', item.date || core.today(), 'date', 'required')
        + input('url', 'Link do boletim original', item.url, 'url') + input('summary', 'Resumo', item.summary, 'textarea')
        + `<fieldset class="full crm-bulletin-accounts"><legend>Contas vinculadas</legend><div>${accountOptions || empty('Cadastre uma conta para vincular ao boletim.')}</div></fieldset>`;
      dialogTitle.textContent = item.id ? 'Editar boletim' : 'Novo boletim';
      dialogBody.innerHTML = editorForm('bulletin', fields, 'Salvar boletim');
    }

    function importDialog() {
      const preview = detail.preview;
      const latest = data.imports[0];
      dialogTitle.textContent = 'Importar base comercial';
      const fields = `<label>Planilha com as abas Empresas e Contatos
        <input name="file" type="file" accept=".xlsx" ${detail.file ? '' : 'required'}></label>
        ${input('owner', 'Responsável pelas novas contas', detail.owner)}
        ${detail.file ? `<p class="full crm-muted">${esc(detail.file.name)}</p>` : ''}`;
      dialogBody.innerHTML = editorForm('import', fields, 'Analisar planilha')
        + (preview ? box('Prévia da carga', `<p><strong>${preview.companies} empresas e ${preview.contacts} contatos</strong></p>
          <p>${preview.createdCompanies} empresas e ${preview.createdContacts} contatos novos.
          ${preview.existingCompanies} empresas e ${preview.existingContacts} contatos já cadastrados.</p>
          ${preview.issues.length ? `<ul>${preview.issues.slice(0, 20).map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul>`
            : action('Confirmar carga', 'apply-import', '', 'primary-action')}`) : '')
        + (latest ? `<p class="crm-muted">Última carga: ${esc(latest.filename)} · ${dateLabel(latest.createdAt)}</p>` : '');
    }

    function renderDialog() {
      dialogSummary.textContent = '';
      if (detail.kind === 'account') accountDialog();
      else if (detail.kind === 'settings') settingsDialog();
      else if (detail.kind === 'bulletin') bulletinDialog();
      else importDialog();
    }

    function canLeaveDialog() {
      return !busy && (!detail?.dirty || window.confirm('Sair sem salvar as alterações deste formulário?'));
    }

    function openDialog(next) {
      if (!canLeaveDialog()) return;
      detail = next;
      dialogStatus.textContent = '';
      renderDialog();
      if (dialog.classList.contains('hidden')) openSurfaceDialog(dialog);
    }

    function closeDialog() {
      if (!canLeaveDialog()) return;
      detail = null;
      closeSurfaceDialog(dialog);
    }

    function showAccount(accountId, tab = 'account', extra = {}) {
      if (accountId && !accountById(accountId)) return;
      openDialog({ kind: 'account', accountId, tab, ...extra });
    }

    function showMessage(message, alert = false) {
      const target = detail && !dialog.classList.contains('hidden') ? dialogStatus : status;
      target.classList.toggle('crm-error', alert);
      target.textContent = message;
    }

    async function withBusy(task, control) {
      if (busy) return;
      busy = true;
      if (control) control.disabled = true;
      dialogStatus.textContent = '';
      try {
        await task();
      } catch (error) {
        showMessage(error.message || 'Não foi possível concluir a operação.', true);
      } finally {
        if (control) control.disabled = false;
        busy = false;
      }
    }

    function acceptPortfolio(result) {
      data = result.portfolio;
      render();
    }

    async function saveForm(kind, fields) {
      const version = sessionVersion;
      const values = Object.fromEntries(fields);
      if (kind === 'account') {
        values.scores = core.scoreCriteria.map((_, i) => fields.get('score' + i));
        values.activePartner = fields.has('activePartner');
      }
      if (kind === 'settings') values.goals = Object.fromEntries(core.goalMetrics.map(([key]) => [key, fields.get('goal-' + key)]));
      if (kind === 'bulletin') {
        values.id = detail.id;
        values.accountIds = fields.getAll('accountIds');
      }
      const result = await api('/api/crm/actions', {
        method: 'POST',
        body: JSON.stringify({ action: kind, accountId: detail.accountId, revision: data.revision, values })
      });
      if (version !== sessionVersion) return;
      acceptPortfolio(result);
      detail.dirty = false;
      if (result.accountId) {
        detail.accountId = result.accountId;
        detail.stageOverride = '';
        detail.complete = false;
        detail.contactId = '';
        renderDialog();
      } else if (kind === 'bulletin') {
        detail = null;
        closeSurfaceDialog(dialog);
      }
      showMessage(kind === 'pipeline' ? 'Atividade registrada.' : 'Alterações salvas.');
    }

    async function uploadKit(file) {
      const version = sessionVersion;
      const kind = Object.keys(core.kitTypes).find((key) => file.name.toLowerCase().endsWith(core.kitTypes[key].extension));
      if (!kind) throw new Error('Selecione um PDF, PowerPoint ou XLSX.');
      if (file.size > 10 * 1024 * 1024) throw new Error('O arquivo deve ter até 10 MB.');
      const result = await api('/api/crm/accounts/' + encodeURIComponent(detail.accountId) + '/kit-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name),
          'X-CRM-File-Kind': kind, 'X-CRM-Revision': String(data.revision) },
        body: file
      });
      if (version !== sessionVersion) return;
      detail.dirty = false;
      acceptPortfolio(result);
      renderDialog();
      showMessage('Arquivo anexado.');
    }

    async function importWorkbook(apply, fields) {
      const version = sessionVersion;
      if (fields) {
        const selected = fields.get('file');
        if (selected?.size) detail.file = selected;
        detail.owner = fields.get('owner')?.trim() || detail.owner;
      }
      if (!detail.file) throw new Error('Selecione a planilha do Cesar.');
      if (detail.file.size > 5 * 1024 * 1024) throw new Error('A planilha deve ter até 5 MB.');
      const params = new URLSearchParams({ owner: detail.owner });
      if (apply) {
        params.set('apply', '1');
        params.set('revision', detail.preview.revision);
      }
      const result = await api('/api/crm/import?' + params, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(detail.file.name) },
        body: detail.file
      });
      if (version !== sessionVersion) return;
      if (!apply) {
        detail.preview = result;
        renderDialog();
        return;
      }
      filters = {};
      drill = '';
      acceptPortfolio(result);
      const message = `Carga concluída. ${result.createdCompanies} empresas e ${result.createdContacts} contatos adicionados.`;
      detail = null;
      closeSurfaceDialog(dialog);
      navigate('accounts');
      showMessage(message);
    }

    function download(filename, bytes, type) {
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function csv(filename, headings, rows) {
      const cell = (value) => {
        let text = String(value ?? '');
        if (typeof value === 'string' && /^\s*[=+@-]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
      };
      const csvText = [headings, ...rows].map((row) => row.map(cell).join(';')).join('\r\n');
      download(filename, '\ufeff' + csvText, 'text/csv;charset=utf-8');
    }

    function exportCsv(command) {
      const accounts = sortAccounts(selectedAccounts());
      if (command === 'accounts-csv') {
        csv('CRM-Alcateia-Contas.csv', ['Empresa', 'Sede', 'Setor', 'Responsável', 'Prioridade', 'Etapa', 'Serviço', 'Valor', 'Probabilidade', 'Retorno'],
          accounts.map((a) => [a.name, position(a), a.sector, a.owner, a.priority, a.stage, a.offer, a.amount, a.probability, a.due]));
      } else if (command === 'contacts-csv') {
        csv('CRM-Alcateia-Contatos.csv', ['Empresa', 'Profissional', 'Cargo', 'Nível', 'Área', 'LinkedIn', 'Serviço',
          'Mensagem LinkedIn', 'Contato fora do LinkedIn', 'Tipo de contato', 'Fonte do contato'],
          accounts.flatMap((a) => a.contacts.map((c) => [a.name, c.name, c.role, c.level, c.area, c.linkedin,
            c.service, c.message, c.channel, c.channelType, c.sourceUrl || c.source])));
      } else {
        csv('CRM-Alcateia-Atividades.csv', ['Data', 'Empresa', 'Tipo', 'Registro', 'Usuário'],
          reportHistory(accounts).map((entry) => [entry.date, entry.company, entry.type, entry.text, entry.actor]));
      }
    }

    async function copyMessage(button) {
      const contact = accountById(button.dataset.crmAccount)?.contacts.find((item) => item.id === button.dataset.crmContact);
      if (!contact?.message) return;
      try {
        await navigator.clipboard.writeText(contact.message);
        showMessage('Mensagem copiada.');
      } catch {
        showMessage('Não foi possível copiar. Abra a ficha do contato para selecionar a mensagem.', true);
      }
    }

    function controlClick(event) {
      const button = event.target.closest('[data-crm-action]');
      if (!button) return;
      const command = button.dataset.crmAction;
      const { crmAccount, crmDetail, crmPanel, crmContact } = button.dataset;
      if (command === 'navigate') navigate(crmPanel);
      else if (command === 'new-account') showAccount('');
      else if (command === 'account') showAccount(crmAccount, crmDetail || 'account', { contactId: crmContact });
      else if (command === 'detail-tab') showAccount(detail.accountId, crmDetail);
      else if (command === 'edit-contact') showAccount(detail.accountId, 'contacts', { contactId: crmContact });
      else if (command === 'complete-return') showAccount(crmAccount, 'pipeline', { complete: true });
      else if (command === 'close') closeDialog();
      else if (command === 'settings') openDialog({ kind: 'settings' });
      else if (command === 'bulletin') openDialog({ kind: 'bulletin', id: button.dataset.crmBulletin });
      else if (command === 'import') openDialog({ kind: 'import', owner: 'Cesar' });
      else if (command === 'apply-import') withBusy(() => importWorkbook(true), button);
      else if (command === 'copy') copyMessage(button);
      else if (command === 'sort') {
        const column = button.dataset.crmColumn;
        sorting = { column, descending: sorting.column === column && !sorting.descending };
        renderContent();
      } else if (command === 'clear' || command === 'undrill') {
        if (command === 'clear') filters = {};
        drill = '';
        render();
      } else if (command === 'drill') {
        drill = button.dataset.crmDrill;
        navigate('accounts');
        renderContent();
      } else if (command === 'refresh') load(true);
      else if (command.endsWith('-csv')) exportCsv(command);
      else if (command === 'backup') download('CRM-Alcateia-' + core.today() + '.json', JSON.stringify(data, null, 2), 'application/json');
      else if (command === 'print') window.print();
      else if (command === 'download-kit') {
        withBusy(() => apiDownload('/api/crm/accounts/' + detail.accountId + '/kit-files/' + button.dataset.crmFile), button);
      }
    }

    function submit(event) {
      const kind = event.target.dataset.crmForm;
      if (!kind) return;
      event.preventDefault();
      const fields = new FormData(event.target);
      if (kind === 'filters') {
        filters = Object.fromEntries(fields);
        drill = '';
        renderContent();
      } else if (kind === 'report-dates') {
        const next = Object.fromEntries(fields);
        if (next.start && next.end && next.start > next.end) {
          showMessage('A data final deve ser igual ou posterior à data inicial.', true);
          return;
        }
        reportDates = next;
        renderContent();
      } else {
        const run = kind === 'import' ? () => importWorkbook(false, fields)
          : kind === 'kit-file' ? () => uploadKit(fields.get('file'))
          : () => saveForm(kind, fields);
        withBusy(run, event.submitter);
      }
    }

    async function load(force = false) {
      if (pendingLoad) return pendingLoad;
      if (data && !force) {
        render();
        return true;
      }
      const version = sessionVersion;
      status.textContent = 'Carregando carteira comercial…';
      status.classList.remove('crm-error');
      pendingLoad = api('/api/crm').then((portfolio) => {
        if (sessionVersion !== version) return false;
        data = portfolio;
        status.textContent = '';
        render();
        return true;
      }).catch((error) => {
        if (sessionVersion === version) showMessage(error.message || 'Não foi possível abrir o CRM.', true);
        return false;
      }).finally(() => { if (sessionVersion === version) pendingLoad = null; });
      return pendingLoad;
    }

    root.addEventListener('click', controlClick);
    root.addEventListener('submit', submit);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog();
      else controlClick(event);
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeDialog();
    });
    dialog.addEventListener('submit', submit);
    dialog.addEventListener('input', (event) => {
      if (!detail) return;
      if (detail.kind === 'import') {
        detail.preview = null;
        dialog.querySelector('[data-crm-action="apply-import"]')?.setAttribute('disabled', '');
        if (event.target.name === 'file' && event.target.files[0]) detail.file = event.target.files[0];
      } else {
        detail.dirty = true;
      }
    });
    root.addEventListener('dragstart', (event) => {
      draggedAccount = event.target.closest('[draggable="true"]')?.dataset.crmAccount || '';
      if (draggedAccount) event.dataTransfer.setData('text/plain', draggedAccount);
    });
    root.addEventListener('dragend', () => { draggedAccount = ''; });
    root.addEventListener('dragover', (event) => {
      if (draggedAccount && event.target.closest('[data-crm-stage]')) event.preventDefault();
    });
    root.addEventListener('drop', (event) => {
      const stage = event.target.closest('[data-crm-stage]')?.dataset.crmStage;
      const account = accountById(draggedAccount);
      draggedAccount = '';
      if (!stage || !account) return;
      event.preventDefault();
      if (stage !== account.stage) showAccount(account.id, 'pipeline', { stageOverride: stage });
    });

    return {
      open(next) {
        panel = actualPanel(next);
        return load();
      },
      reset() {
        sessionVersion += 1;
        data = null;
        pendingLoad = null;
        filters = {};
        reportDates = {};
        drill = '';
        sorting = { column: 'priority', descending: false };
        detail = null;
        if (!dialog.classList.contains('hidden')) closeSurfaceDialog(dialog);
        dialogBody.replaceChildren();
        dialogSummary.textContent = '';
        dialogTitle.textContent = '';
        dialogStatus.textContent = '';
        navigation.replaceChildren();
        toolbar.replaceChildren();
        filtersArea.replaceChildren();
        content.replaceChildren();
        count.textContent = '';
        status.textContent = '';
      }
    };
  };
})();
