(function () {
  const base = '/api/allocated-monthly';
  const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 6 });
  const time = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Fortaleza' });
  const sources = { manual: 'Manual', billing: 'Billing', import: 'Planilha' };
  const documentTypes = { invoice: 'Nota fiscal', contract: 'Contrato', renewal: 'Renovação' };

  function html(value = '') {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }

  function formatTime(value) {
    return value ? time.format(new Date(value)) : '';
  }

  function formatDate(value) {
    return value ? value.slice(0, 10).split('-').reverse().join('/') : '';
  }

  function formatHour(value) {
    return value == null || value === '' ? '—' : number.format(value);
  }

  function hourCell(field) {
    if (!field) return 'Pendente';
    const provenance = [sources[field.source], field.userName, formatTime(field.at)].filter(Boolean).join(' · ');
    return `<strong>${formatHour(field.value)}</strong><small>${html(provenance)}</small>`;
  }

  function statusLabel(row) {
    if (row.archivedAt) return 'Arquivado';
    return row.pending.length ? 'Pendente' : 'Pronto';
  }

  function closeButton() {
    return '<button class="surface-window-control surface-close-button" type="button" data-close-allocated-monthly aria-label="Fechar" title="Fechar"></button>';
  }

  function button(label, command, extra = '') {
    return `<button class="secondary-action compact-action" type="button" data-command="${command}" ${extra}>${label}</button>`;
  }

  function uploadOptions(file) {
    return { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) } };
  }

  window.bindAllocatedMonthly = function ({ api, apiDownload, openSurfaceDialog, closeSurfaceDialog }) {
    const launcher = document.querySelector('#allocatedMonthlyButton');
    if (!launcher || launcher.dataset.bound) return;
    launcher.dataset.bound = 'true';
    let modal;
    let content;
    let notice;
    let heading;
    let mode = 'list';
    let month = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: 'America/Fortaleza' }).format(new Date());
    let rows = [];
    let detail = null;
    let busy = false;
    let preview = [];
    let invoiceQueue = [];
    let nextFile = 0;
    const selection = new Set();

    const endpoint = (action = '', params = {}) => base + action + '?' + new URLSearchParams({ month, ...params });
    const request = (method, payload) => ({ method, body: JSON.stringify(payload) });

    function message(text, error = false) {
      notice.textContent = text;
      notice.hidden = !text;
      notice.classList.toggle('allocated-monthly-error', error);
    }

    async function run(action, trigger) {
      if (busy) return;
      busy = true;
      message('');
      if (trigger) trigger.disabled = true;
      content.setAttribute('aria-busy', 'true');
      try {
        await action();
      } catch (error) {
        message(error.message || 'Não foi possível concluir a operação.', true);
      } finally {
        busy = false;
        if (trigger?.isConnected) trigger.disabled = false;
        if (mode === 'list') updateSelection();
        content.removeAttribute('aria-busy');
      }
    }

    function setMode(value, title, text) {
      mode = value;
      content.dataset.mode = mode;
      heading.textContent = text || '';
      modal.querySelector('#allocatedMonthlyTitle').textContent = title;
      content.scrollTop = 0;
    }

    async function loadList() {
      const data = await api(endpoint());
      rows = data.rows;
      renderList();
    }

    function updateSelection() {
      const boxes = [...content.querySelectorAll('[data-choose]:enabled')];
      const selectAll = content.querySelector('[data-select-all]');
      const archive = content.querySelector('[data-command="archive"]');
      if (!selectAll || !archive) return;
      const count = boxes.filter((box) => box.checked).length;
      selectAll.disabled = !boxes.length;
      selectAll.checked = count > 0 && count === boxes.length;
      selectAll.indeterminate = count > 0 && count < boxes.length;
      archive.disabled = count === 0;
      content.querySelector('[data-selected-count]').textContent = count ? count + ' selecionada(s)' : '';
    }

    function renderList() {
      const ready = rows.filter((row) => statusLabel(row) === 'Pronto');
      const archived = rows.filter((row) => row.archivedAt);
      const readyIds = new Set(ready.map((row) => row.id));
      for (const id of selection) if (!readyIds.has(id)) selection.delete(id);
      const pending = rows.length - ready.length - archived.length;
      setMode('list', 'Fechamento mensal', rows.length + ' alocação(ões) · ' + ready.length + ' pronta(s) · '
        + pending + ' pendente(s) · ' + archived.length + ' arquivada(s)');
      content.innerHTML = `
        <div class="allocated-monthly-toolbar">
          <label>Competência<input data-month type="month" value="${html(month)}"></label>
          ${button('Importar horas', 'import')}
          ${button('Anexar notas em lote', 'invoices', rows.some((row) => !row.archivedAt) ? '' : 'disabled')}
          ${button('Baixar ZIP', 'zip', archived.length ? '' : 'disabled')}
          ${button('Atualizar', 'refresh')}
        </div>
        <div class="table-wrap allocated-monthly-table" data-horizontal-scroll tabindex="0" aria-label="Alocações da competência">
          <table>
            <thead><tr>
              <th><input type="checkbox" data-select-all aria-label="Selecionar todas as alocações prontas"></th>
              <th>Alocação</th><th>Consultor</th><th>Cliente</th>
              <th>Horas trabalhadas</th><th>Horas sem faturar</th><th>Notas fiscais</th>
              <th>Contrato ou renovação</th><th>Situação</th><th>Ações</th>
            </tr></thead>
            <tbody>${rows.length ? rows.map((row) => `<tr>
              <td><input type="checkbox" data-choose="${html(row.id)}" aria-label="Selecionar alocação de ${html(row.consultant)}"
                ${readyIds.has(row.id) ? '' : 'disabled'} ${selection.has(row.id) ? 'checked' : ''}></td>
              <td>${html(row.code || row.id)}</td>
              <td><strong>${html(row.consultant)}</strong></td><td>${html(row.client || '—')}</td>
              <td>${hourCell(row.fields.worked)}${row.difference === null ? '' :
                '<small class="allocated-monthly-warning">Billing atual: ' + formatHour(row.difference) + ' h</small>'}</td>
              <td>${hourCell(row.fields.unbilled)}</td>
              <td>${row.invoices.length ? row.invoices.length : (row.noInvoiceReason ? 'Dispensada' : 'Pendente')}</td>
              <td>${row.contracts.length || 'Pendente'}</td>
              <td><strong>${statusLabel(row)}</strong>${row.pending.length ? '<small>' + html(row.pending.join(', ')) + '</small>' : ''}</td>
              <td>${button('Abrir', 'detail', 'data-id="' + html(row.id) + '" aria-label="Abrir fechamento de ' + html(row.consultant) + '"')}</td>
            </tr>`).join('') : '<tr><td colspan="10">Nenhuma alocação nesta competência.</td></tr>'}</tbody>
          </table>
        </div>
        <div class="allocated-monthly-actions">
          ${button('Arquivar selecionados', 'archive', 'disabled')}<span data-selected-count aria-live="polite"></span>
        </div>`;
      updateSelection();
    }

    async function openDetail(id) {
      detail = await api(endpoint('', { allocation: id }));
      renderDetail();
    }

    function documentList(docs, canRemove) {
      if (!docs.length) return '<p class="muted">Nenhum documento anexado.</p>';
      return `<ul class="allocated-monthly-documents">${docs.map((doc) => {
        const attrs = 'data-id="' + html(doc.id) + '" data-type="' + html(doc.type) + '"';
        const validity = doc.validFrom ? formatDate(doc.validFrom) + ' a ' + (formatDate(doc.validTo) || 'vigência sem término') : '';
        return `<li><div><strong>${html(doc.name)}</strong>
            <small>${html([documentTypes[doc.type], validity, doc.userName, formatTime(doc.at)].filter(Boolean).join(' · '))}</small></div>
          ${button('Baixar', 'download-document', attrs)}
          ${canRemove ? button('Remover', 'remove-document', attrs) : ''}</li>`;
      }).join('')}</ul>`;
    }

    function manualInput(name, field, label) {
      const localValue = field && field.source !== 'billing' ? String(field.value).replace('.', ',') : '';
      return `<label>${label}<input name="${name}" inputmode="decimal" value="${html(localValue)}"
        ${field?.source === 'billing' ? 'placeholder="Billing: ' + formatHour(field.value) + '"' : ''}></label>`;
    }

    function billingDetails(row) {
      if (row.billing.total === null) return '<p class="muted">Sem lançamentos no Billing nesta competência.</p>';
      return `<details>
        <summary>Lançamentos do Billing · ${formatHour(row.billing.total)} h ·
          ${row.billing.finalizedAt ? 'Finalizado em ' + formatTime(row.billing.finalizedAt) : 'Em andamento'}</summary>
        <div class="table-wrap allocated-monthly-table-short" data-horizontal-scroll tabindex="0" aria-label="Lançamentos do Billing">
          <table>
            <thead><tr><th>Data</th><th>Horas</th><th>Projeto</th><th>Atividade</th><th>Observação</th></tr></thead>
            <tbody>${row.billingEntries.map((entry) => `<tr>
              <td>${formatDate(entry.date)}</td><td>${formatHour(entry.hours)}</td>
              <td>${html(entry.project)}</td><td>${html(entry.activity)}</td><td>${html(entry.observation)}</td>
            </tr>`).join('') || '<tr><td colspan="5">Nenhum lançamento diário.</td></tr>'}</tbody>
          </table>
        </div>
      </details>`;
    }

    function renderDetail() {
      const row = detail;
      setMode('detail', row.consultant, [row.code || row.id, row.client, month].filter(Boolean).join(' · '));
      const canEdit = !row.archivedAt;
      content.innerHTML = `
        <div class="allocated-monthly-toolbar">${button('Voltar', 'back')}
          <strong>${canEdit ? statusLabel(row) : 'Arquivado por ' + html(row.archivedBy) + ' em ' + html(formatTime(row.archivedAt))}</strong>
        </div>
        <section class="allocated-monthly-section">
          <h3>Horas e observação</h3>
          <div class="allocated-monthly-hours">
            <div>Horas trabalhadas ${hourCell(row.fields.worked)}</div>
            <div>Horas sem faturar ${hourCell(row.fields.unbilled)}</div>
          </div>
          ${row.difference === null ? '' : '<p class="allocated-monthly-warning">O Billing atual registra ' + formatHour(row.difference) + ' h trabalhadas.</p>'}
          ${canEdit ? `
            <form class="allocated-monthly-form" data-form="detail">
              ${manualInput('worked', row.fields.worked, 'Horas trabalhadas')}
              ${manualInput('unbilled', row.fields.unbilled, 'Horas sem faturar')}
              <p class="muted allocated-monthly-full">Limpe o campo manual para voltar ao valor do Billing, se houver. Informe 0 para confirmar zero horas.</p>
              <label class="allocated-monthly-full">Observação<textarea name="observation" rows="3">${html(row.observation)}</textarea></label>
              ${row.invoices.length ? '' : `<label class="allocated-monthly-full">Justificativa, caso não haja nota fiscal nesta competência
                <input name="noInvoiceReason" value="${html(row.noInvoiceReason)}"></label>`}
              <button class="primary-action compact-action" type="submit">Salvar lançamento</button>
            </form>` : `
            ${row.observation ? '<p class="allocated-monthly-observation">' + html(row.observation) + '</p>' : ''}
            ${row.noInvoiceReason ? '<p>Justificativa sem nota fiscal: ' + html(row.noInvoiceReason) + '</p>' : ''}`}
          ${billingDetails(row)}
        </section>
        <section class="allocated-monthly-section">
          <h3>Notas fiscais da competência</h3>
          ${documentList(row.invoices, canEdit)}
          ${canEdit ? `<form class="allocated-monthly-form" data-form="invoice">
            <label>Nota fiscal (PDF ou XML)<input type="file" name="file" accept=".pdf,.xml" required></label>
            <button class="primary-action compact-action" type="submit">Anexar nota fiscal</button>
          </form>` : ''}
        </section>
        <section class="allocated-monthly-section">
          <h3>${canEdit ? 'Contratos vigentes na competência' : 'Contratos do fechamento'}</h3>
          ${documentList(row.contracts, false)}
          <details ${row.contracts.length ? '' : 'open'}>
            <summary>Contratos e renovações da alocação</summary>
            ${documentList(row.contractHistory, true)}
            <form class="allocated-monthly-form" data-form="contract">
              <label>Documento<select name="type"><option value="contract">Contrato</option><option value="renewal">Renovação</option></select></label>
              <label>Início da vigência<input type="date" name="from" required></label>
              <label>Fim da vigência<input type="date" name="to"></label>
              <label>Arquivo assinado (PDF ou DOCX)<input type="file" name="file" accept=".pdf,.docx" required></label>
              <button class="primary-action compact-action" type="submit">Anexar documento</button>
            </form>
          </details>
        </section>`;
    }

    function renderImport() {
      setMode('import', 'Importar horas', month);
      const eligible = preview.filter((row) => !row.error && !row.saved);
      content.innerHTML = `
        <div class="allocated-monthly-toolbar">${button('Voltar', 'back')}${button('Baixar modelo CSV', 'template')}</div>
        <form class="allocated-monthly-toolbar" data-form="preview">
          <label>Planilha de horas (XLSX ou CSV)<input type="file" name="file" accept=".xlsx,.csv" required></label>
          <button class="primary-action compact-action" type="submit">Conferir planilha</button>
        </form>
        <p class="muted">Campos vazios preservam os valores existentes. Informe 0 para registrar zero horas.</p>
        ${preview.length ? `
          <div class="table-wrap allocated-monthly-table-short" data-horizontal-scroll tabindex="0" aria-label="Prévia da importação">
            <table><thead><tr><th>Linha</th><th>Alocação</th><th>Horas trabalhadas</th><th>Horas sem faturar</th><th>Observação</th><th>Resultado</th></tr></thead>
            <tbody>${preview.map((item) => `<tr>
              <td>${html(item.sheet)} · ${item.rowNumber}</td><td>${html(item.consultant || item.code || '—')}</td>
              <td>${html(item.fields.worked ?? '—')}</td><td>${html(item.fields.unbilled ?? '—')}</td>
              <td>${html(item.fields.observation ?? '—')}</td>
              <td class="${item.error ? 'allocated-monthly-warning' : ''}">${html(item.error || (item.saved ? 'Salvo' : 'Pronto para salvar'))}</td>
            </tr>`).join('')}</tbody></table>
          </div>
          <div class="allocated-monthly-actions">
            ${button('Salvar linhas válidas', 'apply-import', eligible.length ? '' : 'disabled')}
            <span>${eligible.length} linha(s) pronta(s)</span>
          </div>` : ''}`;
    }

    function addInvoices(files) {
      const newInvoices = Array.from(files).filter((file) => /\.(pdf|xml)$/i.test(file.name));
      for (const file of newInvoices) invoiceQueue.push({ key: ++nextFile, file, allocation: '' });
      renderInvoices();
      message(newInvoices.length < files.length ? 'Selecione apenas arquivos PDF ou XML.' : '', newInvoices.length < files.length);
    }

    function updateInvoiceButton() {
      content.querySelector('[data-command="upload-invoices"]').disabled =
        !invoiceQueue.length || invoiceQueue.some((item) => !item.allocation);
    }

    function renderInvoices() {
      setMode('invoices', 'Anexar notas em lote', month);
      const drafts = rows.filter((row) => !row.archivedAt);
      content.innerHTML = `
        <div class="allocated-monthly-toolbar">${button('Voltar', 'back')}</div>
        <label class="allocated-monthly-dropzone" data-dropzone>Selecione ou solte os arquivos PDF e XML aqui
          <input type="file" accept=".pdf,.xml" multiple data-invoice-files>
        </label>
        <div class="allocated-monthly-section">
          <ul class="allocated-monthly-documents">${invoiceQueue.map((item) => `<li>
            <div><strong>${html(item.file.name)}</strong>${item.error ? '<small class="allocated-monthly-warning">' + html(item.error) + '</small>' : ''}</div>
            <label>Alocação<select data-assign="${item.key}">
              <option value="">Selecione</option>${drafts.map((row) =>
                `<option value="${html(row.id)}" ${item.allocation === row.id ? 'selected' : ''}>${html(
                  [row.code, row.consultant, row.client].filter(Boolean).join(' · '))}</option>`).join('')}
            </select></label>
            ${button('Retirar da lista', 'remove-queued', 'data-key="' + item.key + '"')}
          </li>`).join('')}</ul>
        </div>
        <div class="allocated-monthly-actions">${button('Anexar notas', 'upload-invoices')}</div>`;
      updateInvoiceButton();
    }

    async function uploadInvoices() {
      let saved = 0;
      for (const item of invoiceQueue) {
        message('Anexando ' + item.file.name + '…');
        try {
          await api(endpoint('/document', { allocation: item.allocation, type: 'invoice' }), uploadOptions(item.file));
          delete item.error;
          item.saved = true;
          saved += 1;
        } catch (error) {
          item.error = error.message;
        }
      }
      invoiceQueue = invoiceQueue.filter((item) => !item.saved);
      if (invoiceQueue.length) renderInvoices();
      else await loadList();
      message(saved + ' nota(s) anexada(s).' + (invoiceQueue.length ? ' Confira os arquivos com falha.' : ''), invoiceQueue.length > 0);
    }

    async function applyImport() {
      const candidates = preview.filter((item) => !item.error && !item.saved);
      const { results } = await api(endpoint('/import'), request('POST', { items: candidates.map(({ id, revision, fields }) => ({ id, revision, fields })) }));
      results.forEach((result, index) => {
        candidates[index].saved = result.ok;
        candidates[index].error = result.error;
      });
      renderImport();
      const saved = results.filter((result) => result.ok).length;
      message(saved + ' linha(s) salva(s).', saved < results.length);
    }

    async function archive() {
      const selected = rows.filter((row) => selection.has(row.id));
      if (!selected.length || !window.confirm('Arquivar ' + selected.length + ' alocação(ões) na competência ' + month + '?')) return;
      const { results } = await api(endpoint('/archive'), request('POST', {
        items: selected.map(({ id, revision }) => ({ id, revision }))
      }));
      for (const result of results) if (result.ok) selection.delete(result.id);
      await loadList();
      const failures = results.filter((item) => item.error);
      message((results.length - failures.length) + ' alocação(ões) arquivada(s).' + failures.map((item) =>
        ' ' + (selected.find((row) => row.id === item.id)?.consultant || item.id) + ' — ' + item.error).join(''), failures.length > 0);
    }

    async function perform(command, control) {
      switch (command) {
        case 'back':
        case 'refresh':
          return loadList();
        case 'import':
          preview = [];
          return renderImport();
        case 'invoices':
          invoiceQueue = [];
          return renderInvoices();
        case 'template':
          return apiDownload(endpoint('/template'));
        case 'zip':
          return apiDownload(endpoint('/zip'));
        case 'detail':
          return openDetail(control.dataset.id);
        case 'apply-import':
          return applyImport();
        case 'archive':
          return archive();
        case 'remove-queued':
          invoiceQueue = invoiceQueue.filter((item) => String(item.key) !== control.dataset.key);
          return renderInvoices();
        case 'upload-invoices':
          return uploadInvoices();
        case 'download-document':
          return apiDownload(endpoint('/document', { allocation: detail.id, id: control.dataset.id, type: control.dataset.type }));
        case 'remove-document':
          if (!window.confirm('Remover este documento da alocação?')) return;
          await api(endpoint('/document', { allocation: detail.id, id: control.dataset.id, type: control.dataset.type }), { method: 'DELETE' });
          await openDetail(detail.id);
          message('Documento removido.');
      }
    }

    async function submit(form) {
      const fields = Object.fromEntries(new FormData(form));
      switch (form.dataset.form) {
        case 'preview':
          preview = [];
          try {
            preview = (await api(endpoint('/preview'), uploadOptions(fields.file))).rows;
          } finally {
            renderImport();
          }
          return;
        case 'detail': {
          const payload = { revision: detail.revision };
          for (const field of ['worked', 'unbilled']) {
            const input = fields[field].trim().replace(',', '.');
            const previous = detail.fields[field];
            if (input === '') {
              if (previous && previous.source !== 'billing') payload[field] = null;
            } else if (!previous || previous.source === 'billing' || Number(input) !== previous.value) {
              payload[field] = input;
            }
          }
          payload.observation = fields.observation;
          if (Object.hasOwn(fields, 'noInvoiceReason')) payload.noInvoiceReason = fields.noInvoiceReason;
          await api(endpoint('', { allocation: detail.id }), request('PATCH', payload));
          await openDetail(detail.id);
          message('Lançamento salvo.');
          return;
        }
        case 'invoice':
        case 'contract': {
          const params = { allocation: detail.id, type: fields.type || 'invoice' };
          if (fields.from) params.from = fields.from;
          if (fields.to) params.to = fields.to;
          await api(endpoint('/document', params), uploadOptions(fields.file));
          await openDetail(detail.id);
          message('Documento anexado.');
        }
      }
    }

    function createModal() {
      modal = document.createElement('div');
      modal.className = 'modal-backdrop hidden';
      modal.id = 'allocatedMonthlyModal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'allocatedMonthlyTitle');
      modal.innerHTML = `<section class="modal-card allocated-monthly-card">
        <div class="modal-heading"><div><h2 id="allocatedMonthlyTitle">Fechamento mensal</h2><span data-heading></span></div>${closeButton()}</div>
        <p class="allocated-monthly-notice" role="status" hidden></p>
        <div class="allocated-monthly-content"></div>
      </section>`;
      document.body.append(modal);
      content = modal.querySelector('.allocated-monthly-content');
      notice = modal.querySelector('.allocated-monthly-notice');
      heading = modal.querySelector('[data-heading]');
      modal.addEventListener('click', (event) => {
        if (busy) return;
        if (event.target === modal || event.target.closest('[data-close-allocated-monthly]')) {
          closeSurfaceDialog(modal);
          launcher.focus();
          return;
        }
        const control = event.target.closest('[data-command]');
        if (control) run(() => perform(control.dataset.command, control), control);
      });
      modal.addEventListener('submit', (event) => {
        event.preventDefault();
        run(() => submit(event.target), event.submitter);
      });
      modal.addEventListener('change', (event) => {
        if (busy) return;
        const field = event.target;
        if (field.matches('[data-month]')) {
          if (!field.value) { field.value = month; return; }
          const previous = month;
          month = field.value;
          selection.clear();
          run(async () => {
            try {
              await loadList();
            } catch (error) {
              month = previous;
              renderList();
              throw error;
            }
          }, field);
        } else if (field.matches('[data-select-all]')) {
          content.querySelectorAll('[data-choose]:enabled').forEach((box) => {
            box.checked = field.checked;
            if (box.checked) selection.add(box.dataset.choose);
            else selection.delete(box.dataset.choose);
          });
          updateSelection();
        } else if (field.matches('[data-choose]')) {
          if (field.checked) selection.add(field.dataset.choose);
          else selection.delete(field.dataset.choose);
          updateSelection();
        } else if (field.matches('[data-invoice-files]')) {
          addInvoices(field.files);
        } else if (field.matches('[data-assign]')) {
          const item = invoiceQueue.find((entry) => String(entry.key) === field.dataset.assign);
          item.allocation = field.value;
          updateInvoiceButton();
        }
      });
      modal.addEventListener('dragover', (event) => {
        if (event.target.closest('[data-dropzone]')) event.preventDefault();
      });
      modal.addEventListener('drop', (event) => {
        if (!event.target.closest('[data-dropzone]')) return;
        event.preventDefault();
        if (!busy && event.dataTransfer?.files.length) addInvoices(event.dataTransfer.files);
      });
    }

    launcher.addEventListener('click', () => {
      if (!modal) createModal();
      selection.clear();
      rows = [];
      renderList();
      openSurfaceDialog(modal);
      run(loadList);
    });
  };
})();
