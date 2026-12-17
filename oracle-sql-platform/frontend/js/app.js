(() => {
  const STORAGE_TOKEN = 'ecopulse_oracle_token';
  const STORAGE_HISTORY = 'ecopulse_sql_history';
  const STORAGE_THEME = 'ecopulse_theme';

  const state = {
    token: localStorage.getItem(STORAGE_TOKEN) || null,
    user: null,
    schema: null,
    currentView: 'dashboard',
    explorerTab: 'tables',
    tables: [],
    views: [],
    history: loadHistory(),
    pendingDestructiveSql: null,
    crudSubmitHandler: null,
    deleteConfirmHandler: null,
  };

  const el = {
    connStatusPill: document.getElementById('connStatusPill'),
    connStatusText: document.getElementById('connStatusText'),
    schemaBadge: document.getElementById('schemaBadge'),

    dynamicView: document.getElementById('dynamicView'),
    sqlStudioView: document.getElementById('sqlStudioView'),

    schemaSearchInput: document.getElementById('schemaSearchInput'),
    schemaList: document.getElementById('schemaList'),
    historyList: document.getElementById('historyList'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),

    runQueryBtn: document.getElementById('runQueryBtn'),
    runAllBtn: document.getElementById('runAllBtn'),
    formatSqlBtn: document.getElementById('formatSqlBtn'),
    clearEditorBtn: document.getElementById('clearEditorBtn'),
    autoCommitToggle: document.getElementById('autoCommitToggle'),
    txControls: document.getElementById('txControls'),
    commitBtn: document.getElementById('commitBtn'),
    rollbackBtn: document.getElementById('rollbackBtn'),
    execIndicator: document.getElementById('execIndicator'),
    execStatusText: document.getElementById('execStatusText'),

    rowCountBadge: document.getElementById('rowCountBadge'),
    execTimeBadge: document.getElementById('execTimeBadge'),
    panelResults: document.getElementById('panelResults'),
    panelMessages: document.getElementById('panelMessages'),
    panelDetails: document.getElementById('panelDetails'),
    panelMetadata: document.getElementById('panelMetadata'),
    tableMetaTabBtn: document.getElementById('tableMetaTabBtn'),

    themeToggleBtn: document.getElementById('themeToggleBtn'),
    sidebarToggleBtn: document.getElementById('sidebarToggleBtn'),
    sidebar: document.getElementById('sidebar'),

    userProfileBadge: document.getElementById('userProfileBadge'),
    authActionBtn: document.getElementById('authActionBtn'),

    loginModal: document.getElementById('loginModal'),
    closeLoginModal: document.getElementById('closeLoginModal'),
    loginForm: document.getElementById('loginForm'),
    loginUsername: document.getElementById('loginUsername'),
    loginPassword: document.getElementById('loginPassword'),
    loginError: document.getElementById('loginError'),

    confirmModal: document.getElementById('confirmModal'),
    confirmReason: document.getElementById('confirmReason'),
    confirmSqlPreview: document.getElementById('confirmSqlPreview'),
    confirmCancelBtn: document.getElementById('confirmCancelBtn'),
    cancelConfirmBtn: document.getElementById('cancelConfirmBtn'),
    confirmProceedBtn: document.getElementById('confirmProceedBtn'),

    crudModal: document.getElementById('crudModal'),
    crudModalTitle: document.getElementById('crudModalTitle'),
    crudForm: document.getElementById('crudForm'),
    crudFormFields: document.getElementById('crudFormFields'),
    crudFormError: document.getElementById('crudFormError'),
    saveCrudBtn: document.getElementById('saveCrudBtn'),
    cancelCrudBtn: document.getElementById('cancelCrudBtn'),
    closeCrudModal: document.getElementById('closeCrudModal'),

    detailModal: document.getElementById('detailModal'),
    detailModalTitle: document.getElementById('detailModalTitle'),
    detailModalBody: document.getElementById('detailModalBody'),
    closeDetailModal: document.getElementById('closeDetailModal'),

    deleteModal: document.getElementById('deleteModal'),
    deleteModalMessage: document.getElementById('deleteModalMessage'),
    closeDeleteModal: document.getElementById('closeDeleteModal'),
    cancelDeleteBtn: document.getElementById('cancelDeleteBtn'),
    confirmDeleteBtn: document.getElementById('confirmDeleteBtn'),

    toastContainer: document.getElementById('toastContainer'),
  };

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory() {
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, 40)));
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 4200);
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function apiFetch(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }

    const res = await fetch(path, { ...options, headers });
    const data = await res.json().catch(() => ({}));

    if (res.status === 401 && state.token && !path.includes('/auth/login')) {
      setSignedOut();
      openLoginModal();
    }

    return { ok: res.ok, status: res.status, data };
  }

  // Navigation
  function navigate(viewName) {
    state.currentView = viewName;
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewName);
    });
    el.sidebar.classList.remove('open');

    if (viewName === 'sql-studio') {
      el.dynamicView.classList.add('hidden');
      el.sqlStudioView.classList.remove('hidden');
    } else {
      el.sqlStudioView.classList.add('hidden');
      el.dynamicView.classList.remove('hidden');
      window.EcoModules.renderView(viewName, el.dynamicView);
    }
  }

  // Theme
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_THEME, theme);
    window.SqlEditor.setTheme(theme);
  }

  function initTheme() {
    applyTheme(localStorage.getItem(STORAGE_THEME) || 'light');
  }

  // Auth
  async function checkSession() {
    if (!state.token) {
      setSignedOut();
      return false;
    }
    const { ok, data } = await apiFetch('/api/auth/me');
    if (ok && data.user) {
      setSignedIn(data.user);
      return true;
    }
    setSignedOut();
    return false;
  }

  function setSignedIn(user) {
    state.user = user;
    el.userProfileBadge.textContent = user.username;
    el.authActionBtn.textContent = 'Sign Out';
    loadSchemaObjects();
    if (state.currentView !== 'sql-studio') {
      window.EcoModules.renderView(state.currentView, el.dynamicView);
    }
  }

  function setSignedOut() {
    state.token = null;
    state.user = null;
    localStorage.removeItem(STORAGE_TOKEN);
    el.userProfileBadge.textContent = 'Guest';
    el.authActionBtn.textContent = 'Sign In';
    el.schemaList.innerHTML = '<div class="empty-hint">Sign in to browse tables and views.</div>';
    if (state.currentView !== 'sql-studio' && state.currentView !== 'connection' && state.currentView !== 'about') {
      el.dynamicView.innerHTML = `
        <div class="panel" style="padding:28px;max-width:520px;margin:32px auto;text-align:center;">
          <h2 style="font-size:17px;margin-bottom:6px;">EcoPulse Administration Console</h2>
          <p class="modal-desc">Sign in to manage Oracle 11g waste collection operations and run SQL queries.</p>
          <button class="btn btn-primary" id="promptSignInBtn">Sign In to Continue</button>
        </div>
      `;
      document.getElementById('promptSignInBtn')?.addEventListener('click', openLoginModal);
    }
  }

  function openLoginModal() {
    el.loginError.classList.add('hidden');
    el.loginModal.classList.remove('hidden');
    el.loginUsername.focus();
  }

  function closeLoginModal() {
    el.loginModal.classList.add('hidden');
  }

  // Modals for CRUD / Detail / Delete
  function openCrudModal({ title, fields, initial, onSubmit }) {
    el.crudModalTitle.textContent = title;
    el.crudFormError.classList.add('hidden');
    el.crudFormFields.innerHTML = fields
      .map((f) => {
        const val = initial?.[f.name] ?? initial?.[f.name.toUpperCase()] ?? '';
        const cls = f.full ? 'form-group full' : 'form-group';
        if (f.type === 'select') {
          return `
            <div class="${cls}">
              <label for="fld_${f.name}">${escapeHtml(f.label)}</label>
              <select id="fld_${f.name}" name="${escapeHtml(f.name)}" ${f.required ? 'required' : ''} ${f.readonly ? 'disabled' : ''}>
                <option value="">Select ${escapeHtml(f.label)}...</option>
                ${(f.options || [])
                  .map(
                    (o) =>
                      `<option value="${escapeHtml(o.value)}" ${
                        String(val) === String(o.value) ? 'selected' : ''
                      }>${escapeHtml(o.label)}</option>`
                  )
                  .join('')}
              </select>
            </div>
          `;
        }
        return `
          <div class="${cls}">
            <label for="fld_${f.name}">${escapeHtml(f.label)}</label>
            <input id="fld_${f.name}" name="${escapeHtml(f.name)}" type="${f.type || 'text'}"
              value="${escapeHtml(val)}"
              ${f.min !== undefined ? `min="${f.min}"` : ''}
              ${f.max !== undefined ? `max="${f.max}"` : ''}
              ${f.step ? `step="${f.step}"` : ''}
              ${f.required ? 'required' : ''}
              ${f.readonly ? 'readonly' : ''}
              placeholder="${escapeHtml(f.placeholder || '')}" />
          </div>
        `;
      })
      .join('');

    state.crudSubmitHandler = onSubmit;
    el.crudModal.classList.remove('hidden');
  }

  function closeCrudModal() {
    el.crudModal.classList.add('hidden');
    state.crudSubmitHandler = null;
  }

  function openDetailModal(title, html) {
    el.detailModalTitle.textContent = title;
    el.detailModalBody.innerHTML = html;
    el.detailModal.classList.remove('hidden');
  }

  function openDeleteModal(label, onConfirm) {
    el.deleteModalMessage.textContent = `Are you sure you want to permanently delete ${label}?`;
    state.deleteConfirmHandler = onConfirm;
    el.deleteModal.classList.remove('hidden');
  }

  function closeDeleteModal() {
    el.deleteModal.classList.add('hidden');
    state.deleteConfirmHandler = null;
  }

  // Connection Status
  async function refreshConnectionStatus() {
    el.connStatusPill.className = 'status-pill status-checking';
    el.connStatusText.textContent = 'Checking Oracle 11g...';

    try {
      const { data } = await apiFetch('/api/connection-status');
      if (data.connected) {
        state.schema = data.schema || 'SYSTEM';
        el.connStatusPill.className = 'status-pill status-connected';
        el.connStatusText.textContent = `Connected · ${state.schema}`;
        el.schemaBadge.textContent = state.schema;
      } else {
        state.schema = null;
        el.connStatusPill.className = 'status-pill status-error';
        el.connStatusText.textContent = 'Oracle Disconnected';
        el.schemaBadge.textContent = '—';
      }
    } catch (_) {
      el.connStatusPill.className = 'status-pill status-error';
      el.connStatusText.textContent = 'Backend Unreachable';
    }
  }

  // SQL Studio Schema Explorer
  async function loadSchemaObjects() {
    if (!state.token) return;
    el.schemaList.innerHTML = '<div class="empty-hint">Loading schema objects...</div>';
    const { ok, data } = await apiFetch('/api/tables');
    if (!ok) {
      el.schemaList.innerHTML = `<div class="empty-hint">${escapeHtml(
        data.error?.message || 'Could not load schema objects.'
      )}</div>`;
      return;
    }
    state.tables = data.tables || [];
    state.views = data.views || [];
    renderSchemaList();
  }

  function renderSchemaList() {
    const query = el.schemaSearchInput.value.trim().toUpperCase();
    const items =
      state.explorerTab === 'tables'
        ? state.tables.map((t) => t.TABLE_NAME)
        : state.views.map((v) => v.VIEW_NAME);

    const filtered = query ? items.filter((name) => name.includes(query)) : items;
    if (filtered.length === 0) {
      el.schemaList.innerHTML = `<div class="empty-hint">No ${state.explorerTab} found.</div>`;
      return;
    }

    el.schemaList.innerHTML = '';
    for (const name of filtered) {
      const row = document.createElement('div');
      row.className = 'object-item';
      row.innerHTML = `
        <span class="object-name">${escapeHtml(name)}</span>
        <span class="object-actions">
          <button class="mini-action" data-action="select">SQL</button>
          <button class="mini-action" data-action="inspect">Cols</button>
        </span>
      `;
      row.addEventListener('click', (e) => {
        if (e.target.getAttribute('data-action') === 'inspect') {
          inspectTable(name);
        } else {
          window.SqlEditor.setValue(`SELECT * FROM ${name};`);
        }
      });
      el.schemaList.appendChild(row);
    }
  }

  async function inspectTable(tableName) {
    const { ok, data } = await apiFetch(`/api/table/${encodeURIComponent(tableName)}`);
    if (!ok) {
      showToast(data.error?.message || 'Failed to inspect table.', 'error');
      return;
    }
    const pkCols = new Set(
      (data.constraints || []).filter((c) => c.CONSTRAINT_TYPE === 'P').map((c) => c.COLUMN_NAME)
    );
    const fkCols = new Set(
      (data.constraints || []).filter((c) => c.CONSTRAINT_TYPE === 'R').map((c) => c.COLUMN_NAME)
    );
    const rowsHtml = (data.columns || [])
      .map((col) => {
        const keys = [];
        if (pkCols.has(col.COLUMN_NAME)) keys.push('PK');
        if (fkCols.has(col.COLUMN_NAME)) keys.push('FK');
        return `<tr>
          <td>${escapeHtml(col.COLUMN_NAME)}</td>
          <td>${escapeHtml(col.DATA_TYPE)}</td>
          <td>${escapeHtml(col.DATA_PRECISION ?? col.DATA_LENGTH ?? '')}</td>
          <td>${col.NULLABLE === 'N' ? 'NOT NULL' : 'NULL'}</td>
          <td>${keys.join(', ') || '—'}</td>
        </tr>`;
      })
      .join('');
    el.panelMetadata.innerHTML = `
      <div class="table-scroll">
        <table class="data-table mono-table">
          <thead><tr><th>COLUMN_NAME</th><th>DATA_TYPE</th><th>LENGTH</th><th>NULLABLE</th><th>KEY</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
    el.tableMetaTabBtn.textContent = `Structure: ${data.tableName}`;
    el.tableMetaTabBtn.classList.remove('hidden');
    switchResultTab('metadata');
  }

  // SQL Studio Execution
  async function runQuery(confirmDestructive = false, overrideSql = null, mode = 'cursor') {
    if (!state.token) {
      openLoginModal();
      showToast('Please sign in first to execute SQL.', 'warning');
      return;
    }

    const sql =
      overrideSql ??
      (mode === 'all' ? window.SqlEditor.getValue() : window.SqlEditor.getStatementAtCursor());
    if (!sql || !sql.trim()) {
      showToast('Enter a SQL query to execute.', 'warning');
      return;
    }

    setExecuting(true);
    const autoCommit = el.autoCommitToggle.checked;

    try {
      const { ok, status, data } = await apiFetch('/api/execute', {
        method: 'POST',
        body: JSON.stringify({ sql, autoCommit, confirmDestructive }),
      });

      if (status === 409 && data.requiresConfirmation) {
        state.pendingDestructiveSql = sql;
        el.confirmReason.textContent = data.reason;
        el.confirmSqlPreview.textContent = sql;
        el.confirmModal.classList.remove('hidden');
        setExecuting(false);
        return;
      }

      if (!ok || !data.success) {
        renderErrorResult(sql, data);
        addHistory(sql, false, data.executionTimeMs);
        showToast(data.error?.message || 'Query execution failed.', 'error');
        return;
      }

      renderSuccessResult(sql, data);
      addHistory(sql, true, data.executionTimeMs);
      updateTransactionControls(Boolean(data.pendingTransaction));
      showToast(data.message || 'Query executed successfully.', 'success');

      if (['CREATE', 'ALTER', 'DROP', 'TRUNCATE'].includes(data.statementType)) {
        loadSchemaObjects();
      }
    } catch (_) {
      showToast('Network error communicating with backend.', 'error');
    } finally {
      setExecuting(false);
    }
  }

  function setExecuting(running) {
    el.runQueryBtn.disabled = running;
    el.runAllBtn.disabled = running;
    el.execIndicator.classList.toggle('running', running);
    el.execStatusText.textContent = running ? 'Executing...' : 'Ready';
  }

  function updateTransactionControls(hasPending) {
    el.txControls.classList.toggle('hidden', el.autoCommitToggle.checked && !hasPending);
  }

  function renderSuccessResult(sql, data) {
    el.execTimeBadge.textContent =
      typeof data.executionTimeMs === 'number' ? `${data.executionTimeMs} ms` : '';

    if (Array.isArray(data.columns) && Array.isArray(data.rows)) {
      el.rowCountBadge.textContent = data.rowCount;
      el.rowCountBadge.classList.remove('hidden');

      if (data.rows.length === 0) {
        el.panelResults.innerHTML =
          '<div class="empty-state"><p>Query executed successfully. <strong>0 rows returned.</strong></p></div>';
      } else {
        const thead = data.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
        const tbody = data.rows
          .map(
            (row) =>
              `<tr>${row
                .map((cell) =>
                  cell === null || cell === undefined
                    ? '<td><span class="null-chip">NULL</span></td>'
                    : `<td title="${escapeHtml(cell)}">${escapeHtml(cell)}</td>`
                )
                .join('')}</tr>`
          )
          .join('');
        el.panelResults.innerHTML = `
          <div class="table-scroll">
            <table class="data-table mono-table">
              <thead><tr>${thead}</tr></thead>
              <tbody>${tbody}</tbody>
            </table>
          </div>
        `;
      }
      switchResultTab('results');
    } else {
      el.rowCountBadge.classList.add('hidden');
      el.panelResults.innerHTML = `<div class="empty-state"><p>${escapeHtml(
        data.message || 'Statement executed.'
      )}</p></div>`;
      switchResultTab('messages');
    }

    el.panelMessages.innerHTML = `
      <div class="message-box success">
        <div class="message-code">${escapeHtml(data.statementType || 'SQL')} · SUCCESS</div>
        <div>${escapeHtml(data.message || 'Statement executed successfully.')}</div>
      </div>
    `;
    renderExecutionDetails(data, true);
  }

  function renderErrorResult(sql, data) {
    el.rowCountBadge.classList.add('hidden');
    el.execTimeBadge.textContent =
      typeof data.executionTimeMs === 'number' ? `${data.executionTimeMs} ms` : '';
    el.panelMessages.innerHTML = `
      <div class="message-box error">
        <div class="message-code">${escapeHtml(data.error?.code || 'ORACLE_ERROR')}</div>
        <div>${escapeHtml(data.error?.message || 'Execution failed.')}</div>
      </div>
    `;
    renderExecutionDetails(data, false);
    switchResultTab('messages');
  }

  function renderExecutionDetails(data, success) {
    const cards = [
      { label: 'Status', val: success ? 'SUCCESS' : 'FAILED' },
      { label: 'Statement Type', val: data.statementType || 'SQL' },
      { label: 'Execution Time', val: typeof data.executionTimeMs === 'number' ? `${data.executionTimeMs} ms` : '—' },
      {
        label: 'Rows',
        val:
          typeof data.rowCount === 'number'
            ? `${data.rowCount} retrieved`
            : typeof data.rowsAffected === 'number'
            ? `${data.rowsAffected} affected`
            : '—',
      },
      { label: 'Transaction Mode', val: data.autoCommit === false ? 'Manual (Session)' : 'Auto-Commit' },
      { label: 'Executed At', val: new Date().toLocaleTimeString() },
    ];
    el.panelDetails.innerHTML = `
      <div class="details-grid">
        ${cards.map((c) => `<div class="detail-card"><div class="detail-label">${escapeHtml(c.label)}</div><div class="detail-val">${escapeHtml(c.val)}</div></div>`).join('')}
      </div>
    `;
  }

  function switchResultTab(tabName) {
    document.querySelectorAll('.result-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-result-tab') === tabName);
    });
    el.panelResults.classList.toggle('active', tabName === 'results');
    el.panelMessages.classList.toggle('active', tabName === 'messages');
    el.panelDetails.classList.toggle('active', tabName === 'details');
    el.panelMetadata.classList.toggle('active', tabName === 'metadata');
  }

  function addHistory(sql, success, timeMs) {
    state.history.unshift({
      sql: sql.trim(),
      success,
      timeMs: typeof timeMs === 'number' ? timeMs : null,
      at: new Date().toLocaleTimeString(),
    });
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    if (state.history.length === 0) {
      el.historyList.innerHTML = '<div class="empty-hint">No queries executed yet.</div>';
      return;
    }
    el.historyList.innerHTML = '';
    for (const item of state.history) {
      const div = document.createElement('div');
      div.className = 'history-item';
      div.innerHTML = `
        <div class="history-sql">${escapeHtml(item.sql.replace(/\s+/g, ' '))}</div>
        <div class="history-meta">
          <span class="${item.success ? 'history-ok' : 'history-err'}">${item.success ? 'OK' : 'ERR'}${item.timeMs !== null ? ` · ${item.timeMs}ms` : ''}</span>
          <span>${escapeHtml(item.at)}</span>
        </div>
      `;
      div.addEventListener('click', () => window.SqlEditor.setValue(item.sql));
      el.historyList.appendChild(div);
    }
  }

  function bindEvents() {
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.getAttribute('data-view')));
    });

    el.runQueryBtn.addEventListener('click', () => runQuery(false, null, 'cursor'));
    el.runAllBtn.addEventListener('click', () => runQuery(false, null, 'all'));
    el.formatSqlBtn.addEventListener('click', () => window.SqlEditor.formatSql());
    el.clearEditorBtn.addEventListener('click', () => window.SqlEditor.setValue(''));
    el.autoCommitToggle.addEventListener('change', () => updateTransactionControls(false));

    el.commitBtn.addEventListener('click', async () => {
      const { ok, data } = await apiFetch('/api/commit', { method: 'POST' });
      showToast(data.message || 'Committed.', ok ? 'success' : 'error');
      updateTransactionControls(false);
    });

    el.rollbackBtn.addEventListener('click', async () => {
      const { ok, data } = await apiFetch('/api/rollback', { method: 'POST' });
      showToast(data.message || 'Rolled back.', ok ? 'warning' : 'error');
      updateTransactionControls(false);
    });

    el.connStatusPill.addEventListener('click', refreshConnectionStatus);
    el.schemaSearchInput.addEventListener('input', renderSchemaList);

    document.querySelectorAll('[data-explorer-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-explorer-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.explorerTab = btn.getAttribute('data-explorer-tab');
        renderSchemaList();
      });
    });

    document.querySelectorAll('.result-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchResultTab(btn.getAttribute('data-result-tab')));
    });

    document.querySelectorAll('.snippet-chip').forEach((chip) => {
      chip.addEventListener('click', () => window.SqlEditor.setValue(chip.getAttribute('data-sql')));
    });

    el.clearHistoryBtn.addEventListener('click', () => {
      state.history = [];
      saveHistory();
      renderHistory();
    });

    el.themeToggleBtn.addEventListener('click', () => {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    });

    el.sidebarToggleBtn.addEventListener('click', () => el.sidebar.classList.toggle('open'));

    el.authActionBtn.addEventListener('click', async () => {
      if (state.token) {
        await apiFetch('/api/auth/logout', { method: 'POST' });
        setSignedOut();
        showToast('Signed out.', 'info');
      } else {
        openLoginModal();
      }
    });

    el.closeLoginModal.addEventListener('click', closeLoginModal);
    el.loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      el.loginError.classList.add('hidden');
      const { ok, data } = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: el.loginUsername.value.trim(),
          password: el.loginPassword.value,
        }),
      });
      if (!ok || !data.token) {
        el.loginError.textContent = data.error?.message || 'Sign in failed.';
        el.loginError.classList.remove('hidden');
        return;
      }
      state.token = data.token;
      localStorage.setItem(STORAGE_TOKEN, data.token);
      setSignedIn(data.user);
      closeLoginModal();
      el.loginPassword.value = '';
      showToast(`Signed in as ${data.user.username}`, 'success');
    });

    // CRUD Form submit
    el.closeCrudModal.addEventListener('click', closeCrudModal);
    el.cancelCrudBtn.addEventListener('click', closeCrudModal);
    el.crudForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.crudSubmitHandler) return;
      el.crudFormError.classList.add('hidden');
      el.saveCrudBtn.disabled = true;
      el.saveCrudBtn.textContent = 'Saving...';
      const payload = {};
      new FormData(el.crudForm).forEach((v, k) => {
        payload[k] = v;
      });
      const errMsg = await state.crudSubmitHandler(payload);
      el.saveCrudBtn.disabled = false;
      el.saveCrudBtn.textContent = 'Save Record';
      if (errMsg) {
        el.crudFormError.textContent = errMsg;
        el.crudFormError.classList.remove('hidden');
      } else {
        closeCrudModal();
      }
    });

    // Detail & Delete modals
    el.closeDetailModal.addEventListener('click', () => el.detailModal.classList.add('hidden'));
    el.closeDeleteModal.addEventListener('click', closeDeleteModal);
    el.cancelDeleteBtn.addEventListener('click', closeDeleteModal);
    el.confirmDeleteBtn.addEventListener('click', async () => {
      if (!state.deleteConfirmHandler) return;
      el.confirmDeleteBtn.disabled = true;
      await state.deleteConfirmHandler();
      el.confirmDeleteBtn.disabled = false;
      closeDeleteModal();
    });

    // Destructive SQL confirmation
    const closeConfirm = () => {
      state.pendingDestructiveSql = null;
      el.confirmModal.classList.add('hidden');
    };
    el.confirmCancelBtn.addEventListener('click', closeConfirm);
    el.cancelConfirmBtn.addEventListener('click', closeConfirm);
    el.confirmProceedBtn.addEventListener('click', () => {
      const sqlToRun = state.pendingDestructiveSql;
      closeConfirm();
      if (sqlToRun) runQuery(true, sqlToRun, 'all');
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    window.SqlEditor.init('monacoContainer', {
      onRun: () => runQuery(false, null, 'cursor'),
      onRunAll: () => runQuery(false, null, 'all'),
    });
    window.EcoModules.init({
      apiFetch,
      escapeHtml,
      showToast,
      navigate,
      getSchema: () => state.schema,
      getHistory: () => state.history,
      clearHistory: () => {
        state.history = [];
        saveHistory();
      },
      openCrudModal,
      openDetailModal,
      openDeleteModal,
    });
    bindEvents();
    renderHistory();
    await refreshConnectionStatus();
    await checkSession();
  });
})();
