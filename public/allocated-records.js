(() => {
  function dateLabel(value) {
    return value ? value.slice(0, 10).split('-').reverse().join('/') : 'Em aberto';
  }

  function recordedLabel(value) {
    const date = new Date(value || '');
    return Number.isFinite(+date) ? date.toLocaleString('pt-BR') : '—';
  }

  window.bindAllocatedRecordTools = function bindAllocatedRecordTools({
    api, apiDownload, openSurfaceDialog, closeSurfaceDialog, escapeHtml, formatCurrency, selectedAllocation, updateAllocation, toast
  }) {
    const editor = document.getElementById('allocatedForm');
    const dialog = document.getElementById('allocatedRecordDialog');
    const title = document.getElementById('allocatedRecordTitle');
    const detail = document.getElementById('allocatedRecordSubtitle');
    const content = document.getElementById('allocatedRecordContent');
    const status = document.getElementById('allocatedRecordStatus');
    const actions = [...editor.querySelectorAll('[data-allocated-record-action]')];
    const rateFields = [editor.elements.hourlyRate, editor.elements.saleHourlyRate];
    const rates = globalThis.AlcateiaAllocationRates;
    const labels = { rates: 'Alterar valores', history: 'Histórico de vigências', documents: 'Documentos' };
    let allocation;
    let activeAction;
    let opener;
    let writing = false;
    let requestNumber = 0;
    let pendingFiles = [];

    function baseUrl() {
      return '/api/allocateds/' + encodeURIComponent(allocation.id);
    }

    function close() {
      if (writing) return;
      requestNumber += 1;
      closeSurfaceDialog(dialog);
      opener?.focus();
    }

    function refreshActions() {
      const editing = Boolean(selectedAllocation());
      actions.forEach((button) => { button.disabled = !editing; });
      rateFields.forEach((field) => {
        field.readOnly = editing;
        field.title = editing ? 'Use Alterar valores para registrar a nova vigência.' : '';
      });
    }
    window.updateAllocatedRecordActions = refreshActions;

    function rateForm() {
      content.innerHTML = [
        '<form id="allocatedRatePeriodForm" class="form-grid">',
        '<label>Data início vigência<input type="date" name="startDate" required></label>',
        '<label>Data fim da vigência<input type="date" name="endDate" readonly aria-describedby="allocatedRateEndHint">',
        '<small id="allocatedRateEndHint">Em aberto</small></label>',
        '<label>Valor Hora<input name="hourlyRate" type="number" min="0" step="0.01" inputmode="decimal" required></label>',
        '<label>Valor Venda Hora<input name="saleHourlyRate" type="number" min="0" step="0.01" inputmode="decimal" required></label>',
        '<button class="primary-action" type="submit">Salvar vigência</button>',
        '</form>'
      ].join('');
      content.querySelector('input[name="startDate"]').focus();
    }

    function previewEnd(form) {
      const start = rates.calendarDate(form.elements.startDate.value);
      const pricing = allocation.pricing;
      const same = pricing?.periods?.find((item) => item.startDate === start && !item.cancelledAt && !item.replacedAt);
      const end = start ? rates.endDateFor(start, pricing?.periods ?? [], same?.closedOn || pricing?.inactiveOn || '') : '';
      form.elements.endDate.value = end;
      content.querySelector('#allocatedRateEndHint').textContent = dateLabel(end);
    }

    function history() {
      const today = rates.localDate();
      const pricing = allocation.pricing;
      const initial = {
        initial: true,
        startDate: rates.calendarDate(allocation.startDate || allocation.createdAt),
        endDate: allocation.active ? '' : rates.calendarDate(allocation.endDate),
        ...rates.ratePair(allocation)
      };
      const rows = (pricing ? [...pricing.periods] : [initial]).sort((a, b) => (
        b.startDate.localeCompare(a.startDate) || String(b.recordedAt || '').localeCompare(String(a.recordedAt || ''))
      ));
      function situation(period) {
        if (period.cancelledAt) return 'Cancelada na inativação';
        if (period.replacedAt) return 'Substituída';
        if (period.startDate > today) return 'Agendada';
        if (period.endDate && period.endDate < today) return 'Encerrada';
        return allocation.active ? 'Vigente' : 'Encerrada';
      }
      const entries = rows.map((row) => [
        '<tr><td>', escapeHtml(row.startDate ? dateLabel(row.startDate) : '—'), '</td><td>',
        escapeHtml(row.cancelledAt && !row.endDate ? '—' : dateLabel(row.endDate)),
        '</td><td>', escapeHtml(formatCurrency(row.hourlyRate)), '</td><td>',
        escapeHtml(formatCurrency(row.saleHourlyRate)), '</td><td>', situation(row), '</td></tr>'
      ].join(''));
      content.innerHTML = '<div class="table-wrap allocated-monthly-table-short allocated-rate-history"><table><thead>'
        + '<tr><th>Data início vigência</th><th>Data fim da vigência</th><th>Valor Hora</th><th>Valor Venda Hora</th><th>Situação</th></tr>'
        + '</thead><tbody>' + (entries.join('') || '<tr><td colspan="5">Nenhuma vigência cadastrada.</td></tr>')
        + '</tbody></table></div>';
    }

    function renderDocumentList(list) {
      const tbody = content.querySelector('#allocatedRecordDocumentRows');
      tbody.innerHTML = list.map((item) => [
        '<tr><td>', escapeHtml(item.name), '</td><td>', escapeHtml(item.observation), '</td><td>',
        escapeHtml(recordedLabel(item.insertedAt)), '</td><td>',
        '<button class="secondary-action" type="button" data-download-allocation-document="', escapeHtml(item.id),
        '">Baixar</button></td></tr>'
      ].join('')).join('') || '<tr><td colspan="4">Nenhum documento anexado.</td></tr>';
    }

    function renderPendingFiles() {
      const list = content.querySelector('#allocatedRecordPendingFiles');
      list.replaceChildren(...pendingFiles.map((item, index) => {
        const label = document.createElement('label');
        label.className = 'full';
        label.textContent = 'Observação · ' + item.file.name;
        const input = document.createElement('textarea');
        input.name = 'observation-' + index;
        input.required = true;
        input.maxLength = 1000;
        input.rows = 2;
        input.value = item.observation;
        label.append(input);
        return label;
      }));
      content.querySelector('[data-upload-allocation-documents]').disabled = !pendingFiles.length;
    }

    function documentForm(documents) {
      content.innerHTML = [
        '<div class="table-wrap allocated-monthly-table-short allocated-attachment-list"><table><thead>',
        '<tr><th>Arquivo</th><th>Observação</th><th>Inserido em</th><th>Ações</th></tr>',
        '</thead><tbody id="allocatedRecordDocumentRows"></tbody></table></div>',
        '<form id="allocatedRecordDocumentForm" class="form-grid">',
        '<label class="full">Selecionar arquivos<input name="files" type="file" multiple></label>',
        '<div id="allocatedRecordPendingFiles" class="form-grid full"></div>',
        '<button class="primary-action" type="submit" data-upload-allocation-documents disabled>Anexar documentos</button>',
        '</form>'
      ].join('');
      renderDocumentList(documents);
    }

    async function open(button) {
      const selected = selectedAllocation();
      if (!selected || writing) return;
      const run = ++requestNumber;
      allocation = selected;
      opener = button;
      activeAction = button.dataset.allocatedRecordAction;
      pendingFiles = [];
      title.textContent = labels[activeAction];
      detail.textContent = selected.consultant + (selected.clientName ? ' · ' + selected.clientName : '');
      content.replaceChildren();
      status.textContent = 'Carregando…';
      openSurfaceDialog(dialog);
      dialog.querySelector('[data-allocation-record-back]').focus();

      try {
        const data = await api(baseUrl() + (activeAction === 'documents' ? '/documents' : '/rate-periods'));
        if (run !== requestNumber) return;
        status.textContent = '';
        if (activeAction === 'documents') {
          documentForm(data.documents);
        } else {
          allocation = data;
          updateAllocation(data);
          if (activeAction === 'rates') rateForm();
          else history();
        }
      } catch (error) {
        if (run === requestNumber) status.textContent = error.message || 'Não foi possível carregar os dados.';
      }
    }

    async function submitRates(form) {
      const { startDate, hourlyRate, saleHourlyRate } = Object.fromEntries(new FormData(form));
      const updated = await api(baseUrl() + '/rate-periods', {
        method: 'POST', body: JSON.stringify({ startDate, hourlyRate, saleHourlyRate })
      });
      updateAllocation(updated);
      writing = false;
      close();
      toast('Vigência registrada.');
    }

    async function uploadFiles(form) {
      for (const [index, item] of pendingFiles.entries()) {
        item.observation = form.elements['observation-' + index].value.trim();
        if (!item.observation) throw new Error('Informe uma observação para cada documento.');
        if (!item.file.size) throw new Error('O arquivo ' + item.file.name + ' está vazio.');
        if (item.file.size > 10 * 1024 * 1024) throw new Error('O limite é de 10 MB por arquivo.');
      }

      let uploaded = 0;
      try {
        while (pendingFiles.length) {
          const { file, observation } = pendingFiles[0];
          status.textContent = 'Anexando ' + file.name + '…';
          const result = await api(baseUrl() + '/documents', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name),
              'X-File-Observation': encodeURIComponent(observation)
            },
            body: file
          });
          uploaded += 1;
          pendingFiles.shift();
          renderDocumentList(result.documents);
        }
        status.textContent = uploaded + ' documento(s) anexado(s).';
      } catch (error) {
        throw new Error((uploaded ? uploaded + ' documento(s) anexado(s). ' : '') + (error.message || 'Falha no envio.'), { cause: error });
      } finally {
        renderPendingFiles();
      }
    }

    actions.forEach((button) => button.addEventListener('click', () => open(button)));
    dialog.addEventListener('click', async (event) => {
      if (event.target === dialog || event.target.closest('[data-allocation-record-back]')) close();
      const download = event.target.closest('[data-download-allocation-document]');
      if (download) {
        download.disabled = true;
        try {
          await apiDownload(baseUrl() + '/documents/' + encodeURIComponent(download.dataset.downloadAllocationDocument));
        } catch (error) {
          status.textContent = error.message || 'Não foi possível baixar o arquivo.';
        } finally {
          download.disabled = false;
        }
      }
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    });
    content.addEventListener('change', (event) => {
      if (event.target.name === 'startDate') previewEnd(event.target.form);
      if (event.target.name === 'files' && !writing) {
        pendingFiles = Array.from(event.target.files).map((file) => ({ file, observation: '' }));
        event.target.value = '';
        renderPendingFiles();
      }
    });
    content.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (writing) return;
      writing = true;
      const form = event.target;
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      status.textContent = '';
      try {
        if (form.id === 'allocatedRatePeriodForm') await submitRates(form);
        else await uploadFiles(form);
      } catch (error) {
        status.textContent = error.message || 'Não foi possível concluir a operação.';
      } finally {
        writing = false;
        submit.disabled = form.id === 'allocatedRecordDocumentForm' && !pendingFiles.length;
      }
    });
    refreshActions();
  };
})();
