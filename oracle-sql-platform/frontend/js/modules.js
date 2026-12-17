/**
 * EcoPulse Operations Modules:
 * Dashboard + 8 Oracle 11g Entity Modules + Explorer/History/System Views
 */
window.EcoModules = (() => {
  let ctx = null;

  function init(appContext) {
    ctx = appContext;
  }

  function esc(v) {
    return ctx.escapeHtml(v ?? '');
  }

  function statusBadge(val) {
    const u = String(val || '').toUpperCase();
    if (['ACTIVE', 'COMPLETED', 'Y', 'NORMAL'].includes(u)) {
      return `<span class="badge badge-success">${esc(val)}</span>`;
    }
    if (['SCHEDULED', 'IN PROGRESS', 'MAINTENANCE', 'WARNING'].includes(u)) {
      return `<span class="badge badge-warn">${esc(val)}</span>`;
    }
    if (['INACTIVE', 'FAULTY', 'CRITICAL', 'N', 'CANCELLED'].includes(u)) {
      return `<span class="badge badge-danger">${esc(val)}</span>`;
    }
    return `<span class="badge badge-neutral">${esc(val)}</span>`;
  }

  function fillLevelCell(val) {
    const num = Number(val) || 0;
    const cls = num >= 80 ? 'critical' : num >= 50 ? 'warning' : 'normal';
    const label = num >= 80 ? 'Critical' : num >= 50 ? 'Warning' : 'Normal';
    return `
      <div class="fill-meter" title="${label} (${num}%)">
        <div class="fill-track"><div class="fill-bar ${cls}" style="width:${Math.min(100, Math.max(0, num))}%"></div></div>
        <span class="mono">${num}%</span>
        <span class="badge ${cls === 'critical' ? 'badge-danger' : cls === 'warning' ? 'badge-warn' : 'badge-success'}">${label}</span>
      </div>
    `;
  }

  function renderBars(rows, valueKey = 'VALUE', labelKey = 'LABEL') {
    if (!rows || rows.length === 0) {
      return '<div class="empty-hint">No records in Oracle 11g yet.</div>';
    }
    const max = Math.max(...rows.map((r) => Number(r[valueKey]) || 0), 1);
    return `
      <div class="bar-list">
        ${rows
          .map((r) => {
            const val = Number(r[valueKey]) || 0;
            const pct = Math.round((val / max) * 100);
            const lbl = String(r[labelKey] ?? '');
            const cls = lbl.includes('Critical') ? 'crit' : lbl.includes('Warning') ? 'warn' : '';
            return `
              <div class="bar-row">
                <div class="bar-meta">
                  <span>${esc(lbl)}</span>
                  <strong class="mono">${val}</strong>
                </div>
                <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  // ==================== DASHBOARD ====================
  async function renderDashboard(container) {
    container.innerHTML = '<div class="empty-state">Loading live Oracle 11g telemetry...</div>';
    const { ok, data } = await ctx.apiFetch('/api/dashboard');
    if (!ok) {
      container.innerHTML = `<div class="message-box error">${esc(
        data.error?.message || 'Sign in to view live Oracle 11g dashboard.'
      )}</div>`;
      return;
    }

    const k = data.kpis || {};
    const c = data.charts || {};

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Operations Overview</h1>
          <p class="page-desc">Live metrics queried directly from Oracle Database 11g XE (${esc(ctx.getSchema() || 'SYSTEM')})</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-nav="sql-studio">Open SQL Studio</button>
          <button class="btn btn-primary" data-nav="jobs">+ Manage Collection Jobs</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Zones</div><div class="kpi-value">${k.TOTAL_ZONES ?? 0}</div><div class="kpi-sub">Service areas</div></div>
        <div class="kpi-card"><div class="kpi-label">Collection Points</div><div class="kpi-value">${k.TOTAL_POINTS ?? 0}</div><div class="kpi-sub">Registered sites</div></div>
        <div class="kpi-card"><div class="kpi-label">Waste Categories</div><div class="kpi-value">${k.TOTAL_CATEGORIES ?? 0}</div><div class="kpi-sub">Configured streams</div></div>
        <div class="kpi-card"><div class="kpi-label">Active Sensors</div><div class="kpi-value">${k.ACTIVE_SENSORS ?? 0} <span class="panel-sub">/ ${k.TOTAL_SENSORS ?? 0}</span></div><div class="kpi-sub">Stored readings</div></div>
        <div class="kpi-card"><div class="kpi-label">Workers</div><div class="kpi-value">${k.TOTAL_WORKERS ?? 0}</div><div class="kpi-sub">Assigned staff</div></div>
        <div class="kpi-card"><div class="kpi-label">Vehicles</div><div class="kpi-value">${k.TOTAL_VEHICLES ?? 0}</div><div class="kpi-sub">Collection fleet</div></div>
        <div class="kpi-card"><div class="kpi-label">Collection Jobs</div><div class="kpi-value">${k.TOTAL_JOBS ?? 0}</div><div class="kpi-sub">${k.COMPLETED_JOBS ?? 0} Completed · ${k.SCHEDULED_JOBS ?? 0} Scheduled</div></div>
        <div class="kpi-card"><div class="kpi-label">Collected Volume</div><div class="kpi-value">${k.TOTAL_COLLECTED_KG ?? 0}</div><div class="kpi-sub">Completed job units</div></div>
      </div>

      <div class="charts-grid">
        <section class="panel"><div class="panel-header"><span class="panel-title">Collection Jobs by Status</span></div><div class="chart-body">${renderBars(c.jobsByStatus)}</div></section>
        <section class="panel"><div class="panel-header"><span class="panel-title">Waste Categories &amp; Recyclability</span></div><div class="chart-body">${renderBars(c.categoriesByRecyclable)}</div></section>
        <section class="panel"><div class="panel-header"><span class="panel-title">Sensor Fill-Level Distribution</span><span class="panel-sub">Stored DB readings</span></div><div class="chart-body">${renderBars(c.sensorFillRanges)}</div></section>
        <section class="panel"><div class="panel-header"><span class="panel-title">Collection Points by Zone</span></div><div class="chart-body">${renderBars(c.pointsByZone)}</div></section>
        <section class="panel"><div class="panel-header"><span class="panel-title">Collection Activity Over Time</span></div><div class="chart-body">${renderBars(c.jobsOverTime, 'JOB_COUNT', 'LABEL')}</div></section>
      </div>

      <section class="panel">
        <div class="panel-header">
          <span class="panel-title">Recent Collection Jobs</span>
          <button class="btn btn-secondary btn-sm" data-nav="jobs">View All Jobs</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>Job ID</th><th>Scheduled Date</th><th>Collection Point</th><th>Worker</th><th>Vehicle</th><th>Quantity</th><th>Status</th></tr>
            </thead>
            <tbody>
              ${
                (data.recentJobs || []).length === 0
                  ? '<tr><td colspan="7" class="empty-state">No collection jobs recorded yet.</td></tr>'
                  : data.recentJobs
                      .map(
                        (j) => `<tr>
                          <td class="mono">${esc(j.JOB_ID)}</td>
                          <td class="mono">${esc(j.SCHEDULED_DATE)}</td>
                          <td>${esc(j.POINT_NAME || '—')}</td>
                          <td>${esc(j.WORKER_NAME || '—')}</td>
                          <td class="mono">${esc(j.VEHICLE_NUMBER || '—')}</td>
                          <td class="mono">${esc(j.COLLECTED_QUANTITY)}</td>
                          <td>${statusBadge(j.JOB_STATUS)}</td>
                        </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </section>
    `;

    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => ctx.navigate(btn.getAttribute('data-nav')));
    });
  }

  // ==================== GENERIC CRUD MODULE RENDERER ====================
  async function renderEntityModule(container, config) {
    container.innerHTML = `<div class="empty-state">Loading ${esc(config.title)} from Oracle 11g...</div>`;

    const refs = {};
    if (config.loadRefs) {
      await config.loadRefs(refs);
    }

    const { ok, data } = await ctx.apiFetch(config.endpoint);
    if (!ok) {
      container.innerHTML = `<div class="message-box error">${esc(data.error?.message || 'Failed to load records.')}</div>`;
      return;
    }

    const allItems = data.items || [];
    let searchQuery = '';
    const filterValues = {};
    (config.filters || []).forEach((f) => {
      filterValues[f.key] = '';
    });

    container.innerHTML = `
      <div class="page-header">
        <div>
          <div style="display:flex;align-items:center;gap:10px;">
            <h1 class="page-title">${esc(config.title)}</h1>
            <span class="badge badge-neutral mono">${allItems.length} record${allItems.length === 1 ? '' : 's'}</span>
          </div>
          <p class="page-desc">${esc(config.subtitle)}</p>
        </div>
        <div class="page-actions">
          <button id="modRefreshBtn" class="btn btn-secondary">↻ Refresh</button>
          <button id="modAddBtn" class="btn btn-primary">+ ${esc(config.addLabel)}</button>
        </div>
      </div>

      <section class="panel">
        <div class="filter-bar">
          <input id="modSearchInput" type="text" class="input input-search" placeholder="${esc(config.searchPlaceholder || 'Search records...')}" />
          ${(config.filters || [])
            .map((f) =>
              f.type === 'date'
                ? `<input type="date" class="input mod-filter" data-filter-key="${esc(f.key)}" title="Filter by ${esc(f.label)}" />`
                : `<select class="select mod-filter" data-filter-key="${esc(f.key)}">
                    <option value="">All ${esc(f.label)}</option>
                    ${f.getOptions(allItems, refs)
                      .map((opt) => `<option value="${esc(opt.value)}">${esc(opt.label)}</option>`)
                      .join('')}
                  </select>`
            )
            .join('')}
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr>${config.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}<th>Actions</th></tr></thead>
            <tbody id="modTableBody"></tbody>
          </table>
        </div>
      </section>
    `;

    const tbody = document.getElementById('modTableBody');

    function renderRows() {
      const filtered = allItems.filter((item) => {
        if (searchQuery) {
          const hay = config.searchFields.map((k) => String(item[k] ?? '')).join(' ').toLowerCase();
          if (!hay.includes(searchQuery)) return false;
        }
        for (const f of config.filters || []) {
          const val = filterValues[f.key];
          if (val && String(item[f.field] ?? '') !== val) return false;
        }
        return true;
      });

      if (allItems.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${config.columns.length + 1}" class="empty-state">No records found. Add your first record.</td></tr>`;
        return;
      }

      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${config.columns.length + 1}" class="empty-state">No matching records found.</td></tr>`;
        return;
      }

      tbody.innerHTML = filtered
        .map((row, idx) => {
          const cells = config.columns
            .map((c) => `<td>${c.render ? c.render(row) : esc(row[c.key] ?? '—')}</td>`)
            .join('');
          return `
            <tr data-row-idx="${idx}">
              ${cells}
              <td>
                <div class="row-actions">
                  ${config.onDetail ? `<button class="btn btn-secondary btn-xs" data-act="detail">View</button>` : ''}
                  ${!config.noEdit ? `<button class="btn btn-secondary btn-xs" data-act="edit">Edit</button>` : ''}
                  <button class="btn btn-danger-outline btn-xs" data-act="delete">Delete</button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');

      tbody.querySelectorAll('tr[data-row-idx]').forEach((tr) => {
        const item = filtered[Number(tr.getAttribute('data-row-idx'))];
        tr.querySelector('[data-act="detail"]')?.addEventListener('click', () => config.onDetail(item));
        tr.querySelector('[data-act="edit"]')?.addEventListener('click', () =>
          openFormModal('edit', item, refs)
        );
        tr.querySelector('[data-act="delete"]')?.addEventListener('click', () =>
          ctx.openDeleteModal(config.deleteLabel(item), async () => {
            const url = config.deleteUrl(item);
            const res = await ctx.apiFetch(url, { method: 'DELETE' });
            if (!res.ok) {
              ctx.showToast(res.data.error?.message || 'Delete failed.', 'error');
              return false;
            }
            ctx.showToast('Record deleted from Oracle 11g.', 'success');
            renderEntityModule(container, config);
            return true;
          })
        );
      });
    }

    function openFormModal(mode, item, loadedRefs) {
      const fields = config.getFields(mode, item, loadedRefs);
      ctx.openCrudModal({
        title: mode === 'create' ? config.addLabel : `Edit ${config.singular}`,
        fields,
        initial: item || {},
        onSubmit: async (payload) => {
          const url = mode === 'create' ? config.endpoint : config.updateUrl(item);
          const method = mode === 'create' ? 'POST' : 'PUT';
          const res = await ctx.apiFetch(url, { method, body: JSON.stringify(payload) });
          if (!res.ok) {
            return res.data.error?.message || 'Operation failed.';
          }
          ctx.showToast(`${config.singular} ${mode === 'create' ? 'created' : 'updated'} in Oracle 11g.`, 'success');
          renderEntityModule(container, config);
          return null;
        },
      });
    }

    document.getElementById('modSearchInput').addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderRows();
    });

    container.querySelectorAll('.mod-filter').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        filterValues[sel.getAttribute('data-filter-key')] = e.target.value;
        renderRows();
      });
    });

    document.getElementById('modRefreshBtn').addEventListener('click', () => renderEntityModule(container, config));
    document.getElementById('modAddBtn').addEventListener('click', () => openFormModal('create', null, refs));

    renderRows();
  }

  // ==================== 8 ENTITY CONFIGS ====================
  const modules = {
    zones: {
      title: 'Zone Management',
      singular: 'Zone',
      addLabel: 'Add Zone',
      subtitle: 'Geographical waste collection zones (TABLE: ZONE)',
      endpoint: '/api/zones',
      updateUrl: (r) => `/api/zones/${encodeURIComponent(r.ZONE_ID)}`,
      deleteUrl: (r) => `/api/zones/${encodeURIComponent(r.ZONE_ID)}`,
      deleteLabel: (r) => `Zone ${r.ZONE_ID} (${r.ZONE_NAME})`,
      searchPlaceholder: 'Search by Zone ID, Name, or City...',
      searchFields: ['ZONE_ID', 'ZONE_NAME', 'AREA_NAME', 'CITY'],
      columns: [
        { key: 'ZONE_ID', label: 'Zone ID', render: (r) => `<span class="mono">${esc(r.ZONE_ID)}</span>` },
        { key: 'ZONE_NAME', label: 'Zone Name' },
        { key: 'AREA_NAME', label: 'Area Name' },
        { key: 'CITY', label: 'City' },
        { key: 'POINT_COUNT', label: 'Points', render: (r) => `<span class="mono">${r.POINT_COUNT ?? 0}</span>` },
        { key: 'WORKER_COUNT', label: 'Workers', render: (r) => `<span class="mono">${r.WORKER_COUNT ?? 0}</span>` },
      ],
      getFields: (mode) => [
        { name: 'zone_id', label: 'Zone ID', required: true, readonly: mode === 'edit', placeholder: 'e.g. Z04' },
        { name: 'zone_name', label: 'Zone Name', required: true, placeholder: 'e.g. East' },
        { name: 'area_name', label: 'Area Name', required: true, placeholder: 'e.g. East Area' },
        { name: 'city', label: 'City', required: true, placeholder: 'e.g. Belagavi' },
      ],
      onDetail: async (r) => {
        const { ok, data } = await ctx.apiFetch(`/api/zones/${encodeURIComponent(r.ZONE_ID)}`);
        if (!ok) return ctx.showToast(data.error?.message || 'Failed to load zone details.', 'error');
        ctx.openDetailModal(`Zone ${r.ZONE_ID} — ${r.ZONE_NAME}`, `
          <div class="detail-section">
            <h4>Collection Points (${data.points.length})</h4>
            ${data.points.length === 0 ? '<p class="empty-hint">No collection points assigned.</p>' : `
              <table class="data-table"><thead><tr><th>ID</th><th>Name</th><th>Location</th><th>Status</th></tr></thead>
              <tbody>${data.points.map((p) => `<tr><td class="mono">${esc(p.POINT_ID)}</td><td>${esc(p.POINT_NAME)}</td><td>${esc(p.LOCATION)}</td><td>${statusBadge(p.STATUS)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
          <div class="detail-section">
            <h4>Assigned Workers (${data.workers.length})</h4>
            ${data.workers.length === 0 ? '<p class="empty-hint">No workers assigned.</p>' : `
              <table class="data-table"><thead><tr><th>ID</th><th>Name</th><th>Role</th><th>Phone</th></tr></thead>
              <tbody>${data.workers.map((w) => `<tr><td class="mono">${esc(w.WORKER_ID)}</td><td>${esc(w.WORKER_NAME)}</td><td>${esc(w.ROLE)}</td><td class="mono">${esc(w.PHONE)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
        `);
      },
    },

    points: {
      title: 'Collection Point Management',
      singular: 'Collection Point',
      addLabel: 'Add Collection Point',
      subtitle: 'Waste deposit locations mapped to zones (TABLE: COLLECTION_POINT)',
      endpoint: '/api/collection-points',
      updateUrl: (r) => `/api/collection-points/${encodeURIComponent(r.POINT_ID)}`,
      deleteUrl: (r) => `/api/collection-points/${encodeURIComponent(r.POINT_ID)}`,
      deleteLabel: (r) => `Collection Point ${r.POINT_ID} (${r.POINT_NAME})`,
      searchPlaceholder: 'Search by Point ID, Name, or Location...',
      searchFields: ['POINT_ID', 'POINT_NAME', 'LOCATION', 'ZONE_NAME'],
      loadRefs: async (refs) => {
        const res = await ctx.apiFetch('/api/zones');
        refs.zones = res.data.items || [];
      },
      filters: [
        {
          key: 'status',
          label: 'Statuses',
          field: 'STATUS',
          getOptions: () => [
            { value: 'Active', label: 'Active' },
            { value: 'Inactive', label: 'Inactive' },
            { value: 'Maintenance', label: 'Maintenance' },
          ],
        },
        {
          key: 'zone',
          label: 'Zones',
          field: 'ZONE_ID',
          getOptions: (_items, refs) =>
            (refs.zones || []).map((z) => ({ value: z.ZONE_ID, label: `${z.ZONE_ID} · ${z.ZONE_NAME}` })),
        },
      ],
      columns: [
        { key: 'POINT_ID', label: 'Point ID', render: (r) => `<span class="mono">${esc(r.POINT_ID)}</span>` },
        { key: 'POINT_NAME', label: 'Point Name' },
        { key: 'LOCATION', label: 'Location' },
        { key: 'ZONE_NAME', label: 'Zone', render: (r) => esc(r.ZONE_NAME ? `${r.ZONE_NAME} (${r.ZONE_ID})` : '—') },
        { key: 'STATUS', label: 'Status', render: (r) => statusBadge(r.STATUS) },
        { key: 'CATEGORY_COUNT', label: 'Categories', render: (r) => `<span class="mono">${r.CATEGORY_COUNT ?? 0}</span>` },
        { key: 'SENSOR_COUNT', label: 'Sensors', render: (r) => `<span class="mono">${r.SENSOR_COUNT ?? 0}</span>` },
      ],
      getFields: (mode, _item, refs) => [
        { name: 'point_id', label: 'Point ID', required: true, readonly: mode === 'edit', placeholder: 'e.g. P104' },
        { name: 'point_name', label: 'Point Name', required: true, placeholder: 'e.g. Station Road Point' },
        { name: 'location', label: 'Location', required: true, placeholder: 'e.g. Station Road', full: true },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          required: true,
          options: [
            { value: 'Active', label: 'Active' },
            { value: 'Inactive', label: 'Inactive' },
            { value: 'Maintenance', label: 'Maintenance' },
          ],
        },
        {
          name: 'zone_id',
          label: 'Zone',
          type: 'select',
          required: true,
          options: (refs.zones || []).map((z) => ({ value: z.ZONE_ID, label: `${z.ZONE_ID} — ${z.ZONE_NAME}` })),
        },
      ],
      onDetail: async (r) => {
        const { ok, data } = await ctx.apiFetch(`/api/collection-points/${encodeURIComponent(r.POINT_ID)}`);
        if (!ok) return ctx.showToast(data.error?.message || 'Failed to load details.', 'error');
        ctx.openDetailModal(`Collection Point ${r.POINT_ID} — ${r.POINT_NAME}`, `
          <div class="detail-section">
            <h4>Accepted Waste Categories (${data.categories.length})</h4>
            ${data.categories.length === 0 ? '<p class="empty-hint">None mapped in ACCEPTS.</p>' : `
              <table class="data-table"><thead><tr><th>ID</th><th>Category</th><th>Recyclable</th></tr></thead>
              <tbody>${data.categories.map((c) => `<tr><td class="mono">${esc(c.CATEGORY_ID)}</td><td>${esc(c.CATEGORY_NAME)}</td><td>${statusBadge(c.IS_RECYCLABLE)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
          <div class="detail-section">
            <h4>Associated Sensors (${data.sensors.length})</h4>
            ${data.sensors.length === 0 ? '<p class="empty-hint">No sensors installed.</p>' : `
              <table class="data-table"><thead><tr><th>ID</th><th>Type</th><th>Fill Level</th><th>Status</th></tr></thead>
              <tbody>${data.sensors.map((s) => `<tr><td class="mono">${esc(s.SENSOR_ID)}</td><td>${esc(s.SENSOR_TYPE)}</td><td>${fillLevelCell(s.FILL_LEVEL)}</td><td>${statusBadge(s.SENSOR_STATUS)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
          <div class="detail-section">
            <h4>Collection History (${data.jobs.length})</h4>
            ${data.jobs.length === 0 ? '<p class="empty-hint">No collection jobs recorded.</p>' : `
              <table class="data-table"><thead><tr><th>Job ID</th><th>Date</th><th>Worker</th><th>Vehicle</th><th>Qty</th><th>Status</th></tr></thead>
              <tbody>${data.jobs.map((j) => `<tr><td class="mono">${esc(j.JOB_ID)}</td><td class="mono">${esc(j.SCHEDULED_DATE)}</td><td>${esc(j.WORKER_NAME || '—')}</td><td class="mono">${esc(j.VEHICLE_NUMBER || '—')}</td><td class="mono">${esc(j.COLLECTED_QUANTITY)}</td><td>${statusBadge(j.JOB_STATUS)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
        `);
      },
    },

    categories: {
      title: 'Waste Category Management',
      singular: 'Waste Category',
      addLabel: 'Add Waste Category',
      subtitle: 'Waste types & recyclability classification (TABLE: WASTE_CATEGORY)',
      endpoint: '/api/waste-categories',
      updateUrl: (r) => `/api/waste-categories/${encodeURIComponent(r.CATEGORY_ID)}`,
      deleteUrl: (r) => `/api/waste-categories/${encodeURIComponent(r.CATEGORY_ID)}`,
      deleteLabel: (r) => `Category ${r.CATEGORY_ID} (${r.CATEGORY_NAME})`,
      searchPlaceholder: 'Search by Category ID or Name...',
      searchFields: ['CATEGORY_ID', 'CATEGORY_NAME', 'DESCRIPTION'],
      filters: [
        {
          key: 'recyclable',
          label: 'Recyclability',
          field: 'IS_RECYCLABLE',
          getOptions: () => [
            { value: 'Y', label: 'Recyclable (Y)' },
            { value: 'N', label: 'Non-Recyclable (N)' },
          ],
        },
      ],
      columns: [
        { key: 'CATEGORY_ID', label: 'Category ID', render: (r) => `<span class="mono">${esc(r.CATEGORY_ID)}</span>` },
        { key: 'CATEGORY_NAME', label: 'Category Name' },
        { key: 'DESCRIPTION', label: 'Description' },
        { key: 'IS_RECYCLABLE', label: 'Recyclable', render: (r) => statusBadge(r.IS_RECYCLABLE) },
        { key: 'POINT_COUNT', label: 'Accepted At', render: (r) => `<span class="mono">${r.POINT_COUNT ?? 0} pts</span>` },
      ],
      getFields: (mode) => [
        { name: 'category_id', label: 'Category ID', required: true, readonly: mode === 'edit', placeholder: 'e.g. C04' },
        { name: 'category_name', label: 'Category Name', required: true, placeholder: 'e.g. E-Waste' },
        {
          name: 'is_recyclable',
          label: 'Recyclable (Y/N)',
          type: 'select',
          required: true,
          options: [
            { value: 'Y', label: 'Yes (Y)' },
            { value: 'N', label: 'No (N)' },
          ],
        },
        { name: 'description', label: 'Description', placeholder: 'Optional category description', full: true },
      ],
      onDetail: async (r) => {
        const { ok, data } = await ctx.apiFetch(`/api/waste-categories/${encodeURIComponent(r.CATEGORY_ID)}`);
        if (!ok) return ctx.showToast(data.error?.message || 'Failed to load details.', 'error');
        ctx.openDetailModal(`Category ${r.CATEGORY_ID} — ${r.CATEGORY_NAME}`, `
          <div class="detail-section">
            <h4>Collection Points Accepting This Category (${data.points.length})</h4>
            ${data.points.length === 0 ? '<p class="empty-hint">No collection points accept this category yet.</p>' : `
              <table class="data-table"><thead><tr><th>Point ID</th><th>Name</th><th>Location</th><th>Zone</th><th>Status</th></tr></thead>
              <tbody>${data.points.map((p) => `<tr><td class="mono">${esc(p.POINT_ID)}</td><td>${esc(p.POINT_NAME)}</td><td>${esc(p.LOCATION)}</td><td>${esc(p.ZONE_NAME || '—')}</td><td>${statusBadge(p.STATUS)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
        `);
      },
    },

    accepts: {
      title: 'Accepts Mapping (M:N)',
      singular: 'Mapping',
      addLabel: 'Assign Category to Point',
      subtitle: 'Composite-key relationship between COLLECTION_POINT and WASTE_CATEGORY (TABLE: ACCEPTS)',
      endpoint: '/api/accepts',
      noEdit: true,
      deleteUrl: (r) => `/api/accepts/${encodeURIComponent(r.POINT_ID)}/${encodeURIComponent(r.CATEGORY_ID)}`,
      deleteLabel: (r) => `Mapping (${r.POINT_ID} → ${r.CATEGORY_ID})`,
      searchPlaceholder: 'Search by Point Name, Point ID, or Category...',
      searchFields: ['POINT_ID', 'POINT_NAME', 'CATEGORY_ID', 'CATEGORY_NAME'],
      loadRefs: async (refs) => {
        const [pts, cats] = await Promise.all([
          ctx.apiFetch('/api/collection-points'),
          ctx.apiFetch('/api/waste-categories'),
        ]);
        refs.points = pts.data.items || [];
        refs.categories = cats.data.items || [];
      },
      filters: [
        {
          key: 'category',
          label: 'Categories',
          field: 'CATEGORY_ID',
          getOptions: (_items, refs) =>
            (refs.categories || []).map((c) => ({ value: c.CATEGORY_ID, label: `${c.CATEGORY_ID} · ${c.CATEGORY_NAME}` })),
        },
        {
          key: 'point',
          label: 'Collection Points',
          field: 'POINT_ID',
          getOptions: (_items, refs) =>
            (refs.points || []).map((p) => ({ value: p.POINT_ID, label: `${p.POINT_ID} · ${p.POINT_NAME}` })),
        },
      ],
      columns: [
        { key: 'POINT_ID', label: 'Point ID', render: (r) => `<span class="mono">${esc(r.POINT_ID)}</span>` },
        { key: 'POINT_NAME', label: 'Collection Point' },
        { key: 'ZONE_NAME', label: 'Zone' },
        { key: 'CATEGORY_ID', label: 'Category ID', render: (r) => `<span class="mono">${esc(r.CATEGORY_ID)}</span>` },
        { key: 'CATEGORY_NAME', label: 'Waste Category' },
        { key: 'IS_RECYCLABLE', label: 'Recyclable', render: (r) => statusBadge(r.IS_RECYCLABLE) },
      ],
      getFields: (_mode, _item, refs) => [
        {
          name: 'point_id',
          label: 'Collection Point',
          type: 'select',
          required: true,
          options: (refs.points || []).map((p) => ({ value: p.POINT_ID, label: `${p.POINT_ID} — ${p.POINT_NAME}` })),
        },
        {
          name: 'category_id',
          label: 'Waste Category',
          type: 'select',
          required: true,
          options: (refs.categories || []).map((c) => ({ value: c.CATEGORY_ID, label: `${c.CATEGORY_ID} — ${c.CATEGORY_NAME}` })),
        },
      ],
    },

    sensors: {
      title: 'Sensor Management',
      singular: 'Sensor',
      addLabel: 'Register Sensor',
      subtitle: 'Stored fill-level readings & operational status (TABLE: SENSOR · Manually updated / sample DB values)',
      endpoint: '/api/sensors',
      updateUrl: (r) => `/api/sensors/${encodeURIComponent(r.SENSOR_ID)}`,
      deleteUrl: (r) => `/api/sensors/${encodeURIComponent(r.SENSOR_ID)}`,
      deleteLabel: (r) => `Sensor ${r.SENSOR_ID} (${r.SENSOR_TYPE})`,
      searchPlaceholder: 'Search by Sensor ID, Type, or Collection Point...',
      searchFields: ['SENSOR_ID', 'SENSOR_TYPE', 'POINT_ID', 'POINT_NAME'],
      loadRefs: async (refs) => {
        const res = await ctx.apiFetch('/api/collection-points');
        refs.points = res.data.items || [];
      },
      filters: [
        {
          key: 'status',
          label: 'Statuses',
          field: 'SENSOR_STATUS',
          getOptions: () => [
            { value: 'Active', label: 'Active' },
            { value: 'Inactive', label: 'Inactive' },
            { value: 'Maintenance', label: 'Maintenance' },
          ],
        },
        {
          key: 'point',
          label: 'Collection Points',
          field: 'POINT_ID',
          getOptions: (_items, refs) =>
            (refs.points || []).map((p) => ({ value: p.POINT_ID, label: `${p.POINT_ID} · ${p.POINT_NAME}` })),
        },
      ],
      columns: [
        { key: 'SENSOR_ID', label: 'Sensor ID', render: (r) => `<span class="mono">${esc(r.SENSOR_ID)}</span>` },
        { key: 'SENSOR_TYPE', label: 'Type' },
        { key: 'POINT_NAME', label: 'Collection Point', render: (r) => esc(r.POINT_NAME ? `${r.POINT_NAME} (${r.POINT_ID})` : '—') },
        { key: 'FILL_LEVEL', label: 'Fill Level', render: (r) => fillLevelCell(r.FILL_LEVEL) },
        { key: 'INSTALLATION_DATE', label: 'Installed', render: (r) => `<span class="mono">${esc(r.INSTALLATION_DATE)}</span>` },
        { key: 'SENSOR_STATUS', label: 'Status', render: (r) => statusBadge(r.SENSOR_STATUS) },
      ],
      getFields: (mode, _item, refs) => [
        { name: 'sensor_id', label: 'Sensor ID', required: true, readonly: mode === 'edit', placeholder: 'e.g. S204' },
        { name: 'sensor_type', label: 'Sensor Type', required: true, placeholder: 'Ultrasonic / Load Cell' },
        { name: 'fill_level', label: 'Fill Level (%)', type: 'number', min: 0, max: 100, step: '0.01', required: true, placeholder: '0 - 100' },
        { name: 'installation_date', label: 'Installation Date', type: 'date', required: true },
        {
          name: 'sensor_status',
          label: 'Sensor Status',
          type: 'select',
          required: true,
          options: [
            { value: 'Active', label: 'Active' },
            { value: 'Inactive', label: 'Inactive' },
            { value: 'Maintenance', label: 'Maintenance' },
          ],
        },
        {
          name: 'point_id',
          label: 'Collection Point',
          type: 'select',
          required: true,
          options: (refs.points || []).map((p) => ({ value: p.POINT_ID, label: `${p.POINT_ID} — ${p.POINT_NAME}` })),
        },
      ],
    },

    workers: {
      title: 'Worker Management',
      singular: 'Worker',
      addLabel: 'Register Worker',
      subtitle: 'Field collectors, drivers, and supervisors assigned to zones (TABLE: WORKER)',
      endpoint: '/api/workers',
      updateUrl: (r) => `/api/workers/${encodeURIComponent(r.WORKER_ID)}`,
      deleteUrl: (r) => `/api/workers/${encodeURIComponent(r.WORKER_ID)}`,
      deleteLabel: (r) => `Worker ${r.WORKER_ID} (${r.WORKER_NAME})`,
      searchPlaceholder: 'Search by Worker ID, Name, or Phone...',
      searchFields: ['WORKER_ID', 'WORKER_NAME', 'PHONE', 'ROLE'],
      loadRefs: async (refs) => {
        const res = await ctx.apiFetch('/api/zones');
        refs.zones = res.data.items || [];
      },
      filters: [
        {
          key: 'role',
          label: 'Roles',
          field: 'ROLE',
          getOptions: (items) =>
            [...new Set(items.map((i) => i.ROLE).filter(Boolean))].map((v) => ({ value: v, label: v })),
        },
        {
          key: 'zone',
          label: 'Zones',
          field: 'ZONE_ID',
          getOptions: (_items, refs) =>
            (refs.zones || []).map((z) => ({ value: z.ZONE_ID, label: `${z.ZONE_ID} · ${z.ZONE_NAME}` })),
        },
      ],
      columns: [
        { key: 'WORKER_ID', label: 'Worker ID', render: (r) => `<span class="mono">${esc(r.WORKER_ID)}</span>` },
        { key: 'WORKER_NAME', label: 'Name' },
        { key: 'PHONE', label: 'Phone', render: (r) => `<span class="mono">${esc(r.PHONE)}</span>` },
        { key: 'ROLE', label: 'Role', render: (r) => `<span class="badge badge-neutral">${esc(r.ROLE)}</span>` },
        { key: 'ZONE_NAME', label: 'Zone', render: (r) => esc(r.ZONE_NAME ? `${r.ZONE_NAME} (${r.ZONE_ID})` : '—') },
        { key: 'JOB_COUNT', label: 'Jobs Assigned', render: (r) => `<span class="mono">${r.JOB_COUNT ?? 0}</span>` },
      ],
      getFields: (mode, _item, refs) => [
        { name: 'worker_id', label: 'Worker ID', required: true, readonly: mode === 'edit', placeholder: 'e.g. W304' },
        { name: 'worker_name', label: 'Worker Name', required: true, placeholder: 'Full name' },
        { name: 'phone', label: 'Phone', required: true, placeholder: '10-digit contact' },
        { name: 'role', label: 'Role', required: true, placeholder: 'Collector / Driver / Supervisor' },
        {
          name: 'zone_id',
          label: 'Assigned Zone',
          type: 'select',
          required: true,
          options: (refs.zones || []).map((z) => ({ value: z.ZONE_ID, label: `${z.ZONE_ID} — ${z.ZONE_NAME}` })),
        },
      ],
      onDetail: async (r) => {
        const { ok, data } = await ctx.apiFetch(`/api/workers/${encodeURIComponent(r.WORKER_ID)}`);
        if (!ok) return ctx.showToast(data.error?.message || 'Failed to load worker jobs.', 'error');
        ctx.openDetailModal(`Worker ${r.WORKER_ID} — ${r.WORKER_NAME}`, `
          <div class="detail-section">
            <h4>Assigned Collection Jobs (${data.jobs.length})</h4>
            ${data.jobs.length === 0 ? '<p class="empty-hint">No jobs assigned to this worker.</p>' : `
              <table class="data-table"><thead><tr><th>Job ID</th><th>Date</th><th>Point</th><th>Vehicle</th><th>Qty</th><th>Status</th></tr></thead>
              <tbody>${data.jobs.map((j) => `<tr><td class="mono">${esc(j.JOB_ID)}</td><td class="mono">${esc(j.SCHEDULED_DATE)}</td><td>${esc(j.POINT_NAME || '—')}</td><td class="mono">${esc(j.VEHICLE_NUMBER || '—')}</td><td class="mono">${esc(j.COLLECTED_QUANTITY)}</td><td>${statusBadge(j.JOB_STATUS)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
        `);
      },
    },

    vehicles: {
      title: 'Collection Vehicle Management',
      singular: 'Collection Vehicle',
      addLabel: 'Register Vehicle',
      subtitle: 'Fleet registration, carrying capacity, and availability (TABLE: COLLECTION_VEHICLE)',
      endpoint: '/api/collection-vehicles',
      updateUrl: (r) => `/api/collection-vehicles/${encodeURIComponent(r.VEHICLE_ID)}`,
      deleteUrl: (r) => `/api/collection-vehicles/${encodeURIComponent(r.VEHICLE_ID)}`,
      deleteLabel: (r) => `Vehicle ${r.VEHICLE_ID} (${r.VEHICLE_NUMBER})`,
      searchPlaceholder: 'Search by Vehicle ID or Registration Number...',
      searchFields: ['VEHICLE_ID', 'VEHICLE_NUMBER', 'VEHICLE_TYPE'],
      filters: [
        {
          key: 'type',
          label: 'Types',
          field: 'VEHICLE_TYPE',
          getOptions: (items) =>
            [...new Set(items.map((i) => i.VEHICLE_TYPE).filter(Boolean))].map((v) => ({ value: v, label: v })),
        },
        {
          key: 'status',
          label: 'Statuses',
          field: 'STATUS',
          getOptions: () => [
            { value: 'Active', label: 'Active' },
            { value: 'Maintenance', label: 'Maintenance' },
            { value: 'Inactive', label: 'Inactive' },
          ],
        },
      ],
      columns: [
        { key: 'VEHICLE_ID', label: 'Vehicle ID', render: (r) => `<span class="mono">${esc(r.VEHICLE_ID)}</span>` },
        { key: 'VEHICLE_NUMBER', label: 'Registration No.', render: (r) => `<span class="mono">${esc(r.VEHICLE_NUMBER)}</span>` },
        { key: 'VEHICLE_TYPE', label: 'Type' },
        { key: 'CAPACITY', label: 'Capacity', render: (r) => `<span class="mono">${esc(r.CAPACITY)}</span>` },
        { key: 'STATUS', label: 'Availability', render: (r) => statusBadge(r.STATUS) },
        { key: 'JOB_COUNT', label: 'Jobs', render: (r) => `<span class="mono">${r.JOB_COUNT ?? 0}</span>` },
      ],
      getFields: (mode) => [
        { name: 'vehicle_id', label: 'Vehicle ID', required: true, readonly: mode === 'edit', placeholder: 'e.g. V404' },
        { name: 'vehicle_number', label: 'Vehicle Number', required: true, placeholder: 'e.g. KA22GH1122' },
        { name: 'vehicle_type', label: 'Vehicle Type', required: true, placeholder: 'Compactor / Mini Truck / Tipper' },
        { name: 'capacity', label: 'Capacity', type: 'number', min: 1, step: '0.01', required: true, placeholder: 'e.g. 2500' },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          required: true,
          options: [
            { value: 'Active', label: 'Active' },
            { value: 'Maintenance', label: 'Maintenance' },
            { value: 'Inactive', label: 'Inactive' },
          ],
        },
      ],
      onDetail: async (r) => {
        const { ok, data } = await ctx.apiFetch(`/api/collection-vehicles/${encodeURIComponent(r.VEHICLE_ID)}`);
        if (!ok) return ctx.showToast(data.error?.message || 'Failed to load vehicle jobs.', 'error');
        ctx.openDetailModal(`Vehicle ${r.VEHICLE_ID} — ${r.VEHICLE_NUMBER}`, `
          <div class="detail-section">
            <h4>Assigned Collection Jobs (${data.jobs.length})</h4>
            ${data.jobs.length === 0 ? '<p class="empty-hint">No jobs assigned to this vehicle.</p>' : `
              <table class="data-table"><thead><tr><th>Job ID</th><th>Date</th><th>Point</th><th>Worker</th><th>Qty</th><th>Status</th></tr></thead>
              <tbody>${data.jobs.map((j) => `<tr><td class="mono">${esc(j.JOB_ID)}</td><td class="mono">${esc(j.SCHEDULED_DATE)}</td><td>${esc(j.POINT_NAME || '—')}</td><td>${esc(j.WORKER_NAME || '—')}</td><td class="mono">${esc(j.COLLECTED_QUANTITY)}</td><td>${statusBadge(j.JOB_STATUS)}</td></tr>`).join('')}</tbody></table>
            `}
          </div>
        `);
      },
    },

    jobs: {
      title: 'Collection Job Management',
      singular: 'Collection Job',
      addLabel: 'Create Collection Job',
      subtitle: 'Schedule, assign resources, and record waste collection quantities (TABLE: COLLECTION_JOB)',
      endpoint: '/api/collection-jobs',
      updateUrl: (r) => `/api/collection-jobs/${encodeURIComponent(r.JOB_ID)}`,
      deleteUrl: (r) => `/api/collection-jobs/${encodeURIComponent(r.JOB_ID)}`,
      deleteLabel: (r) => `Collection Job ${r.JOB_ID}`,
      searchPlaceholder: 'Search by Job ID, Point, Worker, or Vehicle...',
      searchFields: ['JOB_ID', 'POINT_NAME', 'WORKER_NAME', 'VEHICLE_NUMBER', 'ZONE_NAME'],
      loadRefs: async (refs) => {
        const [pts, wks, vehs] = await Promise.all([
          ctx.apiFetch('/api/collection-points'),
          ctx.apiFetch('/api/workers'),
          ctx.apiFetch('/api/collection-vehicles'),
        ]);
        refs.points = pts.data.items || [];
        refs.workers = wks.data.items || [];
        refs.vehicles = vehs.data.items || [];
      },
      filters: [
        {
          key: 'date',
          label: 'Scheduled Date',
          type: 'date',
          field: 'SCHEDULED_DATE',
        },
        {
          key: 'status',
          label: 'Statuses',
          field: 'JOB_STATUS',
          getOptions: () => [
            { value: 'Scheduled', label: 'Scheduled' },
            { value: 'In Progress', label: 'In Progress' },
            { value: 'Completed', label: 'Completed' },
          ],
        },
        {
          key: 'worker',
          label: 'Workers',
          field: 'WORKER_ID',
          getOptions: (_items, refs) =>
            (refs.workers || []).map((w) => ({ value: w.WORKER_ID, label: `${w.WORKER_ID} · ${w.WORKER_NAME}` })),
        },
        {
          key: 'vehicle',
          label: 'Vehicles',
          field: 'VEHICLE_ID',
          getOptions: (_items, refs) =>
            (refs.vehicles || []).map((v) => ({ value: v.VEHICLE_ID, label: `${v.VEHICLE_ID} · ${v.VEHICLE_NUMBER}` })),
        },
      ],
      columns: [
        { key: 'JOB_ID', label: 'Job ID', render: (r) => `<span class="mono">${esc(r.JOB_ID)}</span>` },
        { key: 'SCHEDULED_DATE', label: 'Date', render: (r) => `<span class="mono">${esc(r.SCHEDULED_DATE)}</span>` },
        { key: 'POINT_NAME', label: 'Collection Point', render: (r) => esc(r.POINT_NAME ? `${r.POINT_NAME} (${r.ZONE_NAME || ''})` : '—') },
        { key: 'WORKER_NAME', label: 'Worker' },
        { key: 'VEHICLE_NUMBER', label: 'Vehicle', render: (r) => `<span class="mono">${esc(r.VEHICLE_NUMBER || '—')}</span>` },
        { key: 'COLLECTED_QUANTITY', label: 'Quantity', render: (r) => `<span class="mono">${esc(r.COLLECTED_QUANTITY)}</span>` },
        { key: 'JOB_STATUS', label: 'Status', render: (r) => statusBadge(r.JOB_STATUS) },
      ],
      getFields: (mode, _item, refs) => [
        { name: 'job_id', label: 'Job ID', required: true, readonly: mode === 'edit', placeholder: 'e.g. J504' },
        { name: 'scheduled_date', label: 'Scheduled Date', type: 'date', required: true },
        { name: 'collected_quantity', label: 'Collected Quantity', type: 'number', min: 0, step: '0.01', required: true, placeholder: 'e.g. 500' },
        {
          name: 'job_status',
          label: 'Job Status',
          type: 'select',
          required: true,
          options: [
            { value: 'Scheduled', label: 'Scheduled' },
            { value: 'In Progress', label: 'In Progress' },
            { value: 'Completed', label: 'Completed' },
          ],
        },
        {
          name: 'point_id',
          label: 'Collection Point',
          type: 'select',
          required: true,
          options: (refs.points || []).map((p) => ({ value: p.POINT_ID, label: `${p.POINT_ID} — ${p.POINT_NAME}` })),
        },
        {
          name: 'worker_id',
          label: 'Assigned Worker',
          type: 'select',
          required: true,
          options: (refs.workers || []).map((w) => ({ value: w.WORKER_ID, label: `${w.WORKER_ID} — ${w.WORKER_NAME}` })),
        },
        {
          name: 'vehicle_id',
          label: 'Assigned Vehicle',
          type: 'select',
          required: true,
          options: (refs.vehicles || []).map((v) => ({ value: v.VEHICLE_ID, label: `${v.VEHICLE_ID} — ${v.VEHICLE_NUMBER} (${v.STATUS})` })),
        },
      ],
      onDetail: (r) => {
        ctx.openDetailModal(`Collection Job ${r.JOB_ID}`, `
          <div class="details-grid">
            <div class="detail-card"><div class="detail-label">Job ID</div><div class="detail-val">${esc(r.JOB_ID)}</div></div>
            <div class="detail-card"><div class="detail-label">Scheduled Date</div><div class="detail-val">${esc(r.SCHEDULED_DATE)}</div></div>
            <div class="detail-card"><div class="detail-label">Collection Point</div><div class="detail-val">${esc(r.POINT_NAME || '—')}</div></div>
            <div class="detail-card"><div class="detail-label">Assigned Zone</div><div class="detail-val">${esc(r.ZONE_NAME || '—')}</div></div>
            <div class="detail-card"><div class="detail-label">Assigned Worker</div><div class="detail-val">${esc(r.WORKER_NAME || '—')}</div></div>
            <div class="detail-card"><div class="detail-label">Assigned Vehicle</div><div class="detail-val">${esc(r.VEHICLE_NUMBER || '—')}</div></div>
            <div class="detail-card"><div class="detail-label">Collected Quantity</div><div class="detail-val">${esc(r.COLLECTED_QUANTITY)}</div></div>
            <div class="detail-card"><div class="detail-label">Job Status</div><div class="detail-val">${esc(r.JOB_STATUS)}</div></div>
          </div>
        `);
      },
    },
  };

  // ==================== DATABASE & SYSTEM VIEWS ====================
  async function renderExplorerView(container) {
    container.innerHTML = '<div class="empty-state">Loading Oracle 11g schema objects...</div>';
    const { ok, data } = await ctx.apiFetch('/api/tables');
    if (!ok) {
      container.innerHTML = `<div class="message-box error">${esc(data.error?.message || 'Sign in to inspect schema.')}</div>`;
      return;
    }
    const tables = data.tables || [];
    const views = data.views || [];
    container.innerHTML = `
      <div class="page-header">
        <div><h1 class="page-title">Database Explorer</h1><p class="page-desc">Live tables &amp; views in Oracle 11g schema ${esc(ctx.getSchema() || '')}</p></div>
        <div class="page-actions"><button class="btn btn-primary" id="expOpenSqlBtn">Open SQL Studio</button></div>
      </div>
      <section class="panel">
        <div class="panel-header"><span class="panel-title">Tables (${tables.length}) &amp; Views (${views.length})</span></div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Object Name</th><th>Type</th><th>Estimated Rows</th><th>Actions</th></tr></thead>
            <tbody>
              ${tables
                .map(
                  (t) => `<tr>
                    <td class="mono">${esc(t.TABLE_NAME)}</td>
                    <td><span class="badge badge-success">TABLE</span></td>
                    <td class="mono">${t.NUM_ROWS ?? '—'}</td>
                    <td>
                      <button class="btn btn-secondary btn-xs" data-exp-inspect="${esc(t.TABLE_NAME)}">Inspect Columns</button>
                      <button class="btn btn-primary btn-xs" data-exp-query="${esc(t.TABLE_NAME)}">Query in SQL Studio</button>
                    </td>
                  </tr>`
                )
                .join('')}
              ${views
                .map(
                  (v) => `<tr>
                    <td class="mono">${esc(v.VIEW_NAME)}</td>
                    <td><span class="badge badge-neutral">VIEW</span></td>
                    <td class="mono">—</td>
                    <td><button class="btn btn-primary btn-xs" data-exp-query="${esc(v.VIEW_NAME)}">Query in SQL Studio</button></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.getElementById('expOpenSqlBtn').addEventListener('click', () => ctx.navigate('sql-studio'));
    container.querySelectorAll('[data-exp-query]').forEach((b) => {
      b.addEventListener('click', () => {
        window.SqlEditor.setValue(`SELECT * FROM ${b.getAttribute('data-exp-query')};`);
        ctx.navigate('sql-studio');
      });
    });
    container.querySelectorAll('[data-exp-inspect]').forEach((b) => {
      b.addEventListener('click', async () => {
        const tbl = b.getAttribute('data-exp-inspect');
        const res = await ctx.apiFetch(`/api/table/${encodeURIComponent(tbl)}`);
        if (!res.ok) return ctx.showToast(res.data.error?.message || 'Failed.', 'error');
        ctx.openDetailModal(`Table Structure: ${tbl}`, `
          <table class="data-table mono-table">
            <thead><tr><th>Column</th><th>Type</th><th>Length / Precision</th><th>Nullable</th></tr></thead>
            <tbody>${(res.data.columns || []).map((c) => `<tr><td>${esc(c.COLUMN_NAME)}</td><td>${esc(c.DATA_TYPE)}</td><td>${esc(c.DATA_PRECISION ?? c.DATA_LENGTH ?? '')}</td><td>${c.NULLABLE === 'N' ? 'NOT NULL' : 'NULL'}</td></tr>`).join('')}</tbody>
          </table>
        `);
      });
    });
  }

  function renderHistoryView(container) {
    const history = ctx.getHistory();
    container.innerHTML = `
      <div class="page-header">
        <div><h1 class="page-title">Query History</h1><p class="page-desc">SQL statements executed in this browser session</p></div>
        <div class="page-actions"><button class="btn btn-secondary" id="histClearAllBtn">Clear History</button></div>
      </div>
      <section class="panel">
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Time</th><th>Status</th><th>Duration</th><th>SQL Statement</th><th>Action</th></tr></thead>
            <tbody>
              ${
                history.length === 0
                  ? '<tr><td colspan="5" class="empty-state">No queries executed yet.</td></tr>'
                  : history
                      .map(
                        (h, idx) => `<tr>
                          <td class="mono">${esc(h.at)}</td>
                          <td>${h.success ? '<span class="badge badge-success">OK</span>' : '<span class="badge badge-danger">ERR</span>'}</td>
                          <td class="mono">${h.timeMs !== null ? `${h.timeMs} ms` : '—'}</td>
                          <td class="mono">${esc(h.sql.replace(/\s+/g, ' ').slice(0, 110))}</td>
                          <td><button class="btn btn-secondary btn-xs" data-hist-idx="${idx}">Load in SQL Studio</button></td>
                        </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </section>
    `;
    document.getElementById('histClearAllBtn').addEventListener('click', () => {
      ctx.clearHistory();
      renderHistoryView(container);
    });
    container.querySelectorAll('[data-hist-idx]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = history[Number(b.getAttribute('data-hist-idx'))];
        if (item) {
          window.SqlEditor.setValue(item.sql);
          ctx.navigate('sql-studio');
        }
      });
    });
  }

  async function renderConnectionView(container) {
    container.innerHTML = '<div class="empty-state">Checking Oracle 11g connection pool...</div>';
    const { data } = await ctx.apiFetch('/api/connection-status');
    container.innerHTML = `
      <div class="page-header">
        <div><h1 class="page-title">Oracle 11g Connection Status</h1><p class="page-desc">Live Thick-mode Instant Client &amp; connection pool telemetry</p></div>
        <div class="page-actions"><button class="btn btn-primary" id="connRefreshPageBtn">↻ Re-test Connection</button></div>
      </div>
      <div class="details-grid panel" style="padding:16px;">
        <div class="detail-card"><div class="detail-label">Status</div><div class="detail-val">${data.connected ? 'CONNECTED' : 'DISCONNECTED'}</div></div>
        <div class="detail-card"><div class="detail-label">Driver Mode</div><div class="detail-val">${esc(data.mode || '—')}</div></div>
        <div class="detail-card"><div class="detail-label">Instant Client</div><div class="detail-val">${esc(data.oracleClientVersion || '—')}</div></div>
        <div class="detail-card"><div class="detail-label">Oracle Schema</div><div class="detail-val">${esc(data.schema || '—')}</div></div>
        <div class="detail-card"><div class="detail-label">Database Name</div><div class="detail-val">${esc(data.dbName || '—')}</div></div>
        <div class="detail-card"><div class="detail-label">Pool Usage</div><div class="detail-val">${data.pool ? `${data.pool.connectionsInUse} / ${data.pool.connectionsOpen} (max ${data.pool.poolMax})` : '—'}</div></div>
      </div>
      ${data.banner ? `<div class="message-box success"><div class="message-code">ORACLE BANNER</div><div>${esc(data.banner)}</div></div>` : ''}
      ${data.error ? `<div class="message-box error"><div class="message-code">${esc(data.error.code)}</div><div>${esc(data.error.message)}</div></div>` : ''}
    `;
    document.getElementById('connRefreshPageBtn').addEventListener('click', () => renderConnectionView(container));
  }

  function renderAboutView(container) {
    container.innerHTML = `
      <div class="page-header">
        <div><h1 class="page-title">Application Information</h1><p class="page-desc">EcoPulse — Smart Waste Collection &amp; Circular Economy System</p></div>
      </div>
      <div class="panel" style="padding:18px;">
        <div class="details-grid" style="padding:0;">
          <div class="detail-card"><div class="detail-label">Course</div><div class="detail-val">26ECSC201 — DBMS</div></div>
          <div class="detail-card"><div class="detail-label">Institution</div><div class="detail-val">KLE Technological University</div></div>
          <div class="detail-card"><div class="detail-label">Team</div><div class="detail-val">Team B09</div></div>
          <div class="detail-card"><div class="detail-label">Architecture</div><div class="detail-val">Browser → Express → Oracle 11g</div></div>
          <div class="detail-card"><div class="detail-label">Oracle Driver</div><div class="detail-val">node-oracledb Thick Mode (19c)</div></div>
          <div class="detail-card"><div class="detail-label">Schema</div><div class="detail-val">8 Normalized Relations (3NF/BCNF)</div></div>
        </div>
      </div>
    `;
  }

  async function renderView(viewName, container) {
    if (viewName === 'dashboard') return renderDashboard(container);
    if (modules[viewName]) return renderEntityModule(container, modules[viewName]);
    if (viewName === 'explorer') return renderExplorerView(container);
    if (viewName === 'history') return renderHistoryView(container);
    if (viewName === 'connection') return renderConnectionView(container);
    if (viewName === 'about') return renderAboutView(container);
  }

  return { init, renderView };
})();
