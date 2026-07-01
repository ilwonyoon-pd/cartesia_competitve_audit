const CATEGORIES = [
  // Voice AI creation
  'home', 'studio', 'tts', 'voice-library', 'voice-model',
  'audio-tools', 'stt', 'dubbing', 'video-gen', 'music-gen',
  // Voice AI orchestration
  'agent-builder', 'call-logs', 'phone-numbers', 'knowledge-base',
  // Shared agentic
  'agents', 'templates', 'library',
  // Developer platform
  'api-console', 'api-keys', 'monitoring', 'deployment', 'webhooks', 'sandbox', 'docs',
  // Developer tools
  'kanban', 'data-table', 'pipeline',
  // Account
  'billing', 'settings', 'invite-flow', 'notifications',
  // Acquisition
  'onboarding', 'auth',
  // UI states
  'modal', 'empty-state', 'error', 'other',
];


const state = {
  data: { screenshots: {} },
  screenshots: [],
  filter: { company: null, section: null, flow: null, category: null, viewport: 'desktop', search: '' },
  modalKey: null,
  filteredKeys: [],
};

// ── Data ───────────────────────────────────────────────────────────────────

async function init() {
  try {
    const res = await fetch('/api/flows');
    state.data = await res.json();
    state.screenshots = Object.entries(state.data.screenshots)
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) =>
        a.company.localeCompare(b.company) ||
        (a.section || '').localeCompare(b.section || '') ||
        a.flow.localeCompare(b.flow) ||
        a.sequence - b.sequence
      );
    render();
  } catch {
    document.getElementById('grid').innerHTML =
      `<div class="empty-state"><h3>Could not load data</h3><p>Make sure the server is running:<br><code>node scripts/serve.js</code></p></div>`;
  }
}

// ── Derived state ──────────────────────────────────────────────────────────

function getCompanies() {
  const map = {};
  for (const s of state.screenshots) {
    if (!map[s.company]) map[s.company] = { id: s.company, name: s.companyName || s.company, sections: {}, flows: new Map() };
    const co = map[s.company];
    if (s.section) {
      if (!co.sections[s.section]) co.sections[s.section] = { id: s.section, name: s.section, flows: new Map() };
      if (!co.sections[s.section].flows.has(s.flow)) co.sections[s.section].flows.set(s.flow, s.flowName || s.flow);
    } else {
      if (!co.flows.has(s.flow)) co.flows.set(s.flow, s.flowName || s.flow);
    }
  }
  return Object.values(map).map(c => ({
    ...c,
    sections: Object.values(c.sections).map(sec => ({
      ...sec,
      flows: [...sec.flows.entries()].map(([id, name]) => ({ id, name })),
    })),
    flows: [...c.flows.entries()].map(([id, name]) => ({ id, name })),
  }));
}

function getFiltered() {
  const { company, section, flow, category, viewport, search } = state.filter;
  const q = search.toLowerCase();
  return state.screenshots.filter(s => {
    if (company && s.company !== company) return false;
    if (section && s.section !== section) return false;
    if (flow && s.flow !== flow) return false;
    if (category && s.classification?.category !== category) return false;
    // viewport filter: treat missing viewport as 'desktop'
    if (viewport && (s.viewport || 'desktop') !== viewport) return false;
    if (q) {
      return [s.description, s.flowName, s.companyName, s.section, s.classification?.flowStep]
        .some(v => v?.toLowerCase().includes(q));
    }
    return true;
  });
}

// ── Render ─────────────────────────────────────────────────────────────────

function render() {
  renderSidebar();
  renderFilters();
  const filtered = getFiltered();
  state.filteredKeys = filtered.map(s => s.key);
  renderGrid(filtered);
}

function renderSidebar() {
  const companies = getCompanies();
  const { company: selCo, section: selSec, flow: selFlow, viewport: selVp } = state.filter;

  document.getElementById('sidebar').innerHTML = `
    <div class="sidebar-nav">
      <a href="/" class="sidebar-nav-link active">Gallery</a>
      <a href="/ia.html" class="sidebar-nav-link">IA Map</a>
    </div>
    <div class="sidebar-vp">
      <button class="sidebar-vp-btn ${selVp === 'desktop' ? 'active-desktop' : ''}" data-vp-sidebar="desktop">🖥 Desktop</button>
      <button class="sidebar-vp-btn ${selVp === 'mobile'  ? 'active-mobile'  : ''}" data-vp-sidebar="mobile">📱 Mobile</button>
    </div>
    <div class="sidebar-header">Companies</div>
    <div class="company-item ${!selCo ? 'active' : ''}" data-company="">
      <span class="company-dot"></span>All
    </div>
    ${companies.map(c => `
      <div class="company-item ${selCo === c.id ? 'active' : ''}" data-company="${c.id}">
        <span class="company-dot"></span>${escHtml(c.name)}
      </div>
      ${selCo === c.id ? `
        ${c.sections.map(sec => `
          <div class="section-item ${selSec === sec.id ? 'active' : ''}" data-company="${c.id}" data-section="${escHtml(sec.id)}">
            ${escHtml(sec.name)}
          </div>
          ${(selSec === sec.id || !selSec) ? sec.flows.map(f => `
            <div class="flow-item ${selFlow === f.id ? 'active' : ''}" data-flow="${f.id}" style="padding-left:${sec ? 40 : 32}px">
              ${escHtml(f.name)}
            </div>
          `).join('') : ''}
        `).join('')}
        ${c.flows.map(f => `
          <div class="flow-item ${selFlow === f.id ? 'active' : ''}" data-flow="${f.id}">
            ${escHtml(f.name)}
          </div>
        `).join('')}
      ` : ''}
    `).join('')}
  `;

  document.getElementById('sidebar').querySelectorAll('[data-vp-sidebar]').forEach(el => {
    el.addEventListener('click', () => {
      state.filter.viewport = el.dataset.vpSidebar;
      render();
    });
  });

  document.getElementById('sidebar').querySelectorAll('.company-item').forEach(el => {
    el.addEventListener('click', () => {
      state.filter.company = el.dataset.company || null;
      state.filter.section = null;
      state.filter.flow = null;
      render();
    });
  });
  document.getElementById('sidebar').querySelectorAll('.section-item').forEach(el => {
    el.addEventListener('click', e => {
      e.stopPropagation();
      const sec = el.dataset.section || null;
      state.filter.section = state.filter.section === sec ? null : sec;
      state.filter.flow = null;
      render();
    });
  });
  document.getElementById('sidebar').querySelectorAll('.flow-item').forEach(el => {
    el.addEventListener('click', e => {
      e.stopPropagation();
      state.filter.flow = state.filter.flow === el.dataset.flow ? null : el.dataset.flow;
      render();
    });
  });
}

function renderFilters() {
  const { category: selCat, search } = state.filter;

  document.getElementById('toolbar').innerHTML = `
    <input class="search-input" id="search-input" placeholder="Search…" value="${escHtml(search)}">
    <span class="divider"></span>
    <span class="filter-label">Category</span>
    <span class="category-chip ${!selCat ? 'active' : ''}" data-cat="">All</span>
    ${CATEGORIES.map(c => `<span class="category-chip ${selCat === c ? 'active' : ''}" data-cat="${c}">${c}</span>`).join('')}
    <span class="count-badge" id="count-badge"></span>
  `;

  document.getElementById('search-input').addEventListener('input', e => {
    state.filter.search = e.target.value;
    render();
  });
  document.getElementById('toolbar').querySelectorAll('[data-cat]').forEach(el => {
    el.addEventListener('click', () => { state.filter.category = el.dataset.cat || null; render(); });
  });
}

function renderGrid(filtered) {
  document.getElementById('count-badge').textContent = `${filtered.length} screenshot${filtered.length !== 1 ? 's' : ''}`;

  if (filtered.length === 0) {
    document.getElementById('grid').innerHTML = `
      <div class="empty-state">
        <h3>No screenshots found</h3>
        <p>Adjust your filters, or run <code>node scripts/capture.js &lt;company&gt; &lt;flow&gt;</code></p>
      </div>`;
    return;
  }

  document.getElementById('grid').innerHTML = `<div class="grid">${filtered.map(s => {
    const cat  = s.classification?.category;
    const step = s.classification?.flowStep || s.description || s.filename;
    const vp   = s.viewport || 'desktop';
    return `
      <div class="screenshot-card${vp === 'mobile' ? ' mobile-card' : ''}" data-key="${escHtml(s.key)}">
        <img class="card-image" src="/${escHtml(s.path)}" loading="lazy" alt="${escHtml(step)}">
        <div class="card-meta">
          <div class="card-step">${escHtml(step)}</div>
          <div class="card-badges">
            <span class="badge badge-company">${escHtml(s.companyName || s.company)}</span>
            ${s.section ? `<span class="badge badge-section">${escHtml(s.section)}</span>` : ''}
            <span class="badge badge-flow">${escHtml(s.flowName || s.flow)}</span>
            <span class="badge badge-vp">${vp === 'mobile' ? '📱' : '🖥'}</span>
            ${cat ? `<span class="badge badge-category">${escHtml(cat)}</span>` : `<span class="badge badge-unclassified">unclassified</span>`}
          </div>
        </div>
      </div>`;
  }).join('')}</div>`;

  document.getElementById('grid').querySelectorAll('.screenshot-card').forEach(el => {
    el.addEventListener('click', () => openModal(el.dataset.key));
  });
}

// ── Modal ──────────────────────────────────────────────────────────────────

function openModal(key) {
  state.modalKey = key;
  renderModal();
  document.getElementById('modal-overlay').classList.add('open');
  resetZoom();
}

function closeModal() {
  state.modalKey = null;
  document.getElementById('modal-overlay').classList.remove('open');
}

function navigateModal(dir) {
  const idx  = state.filteredKeys.indexOf(state.modalKey);
  const next = idx + dir;
  if (next >= 0 && next < state.filteredKeys.length) {
    state.modalKey = state.filteredKeys[next];
    renderModal();
  }
}

function findViewportPair(s) {
  const otherVp = (s.viewport || 'desktop') === 'desktop' ? 'mobile' : 'desktop';
  return state.screenshots.find(x =>
    x.company === s.company &&
    x.flow    === s.flow    &&
    x.sequence === s.sequence &&
    (x.viewport || 'desktop') === otherVp
  ) || null;
}

function renderModal() {
  const key = state.modalKey;
  const s   = state.data.screenshots[key];
  if (!s) return;

  const idx    = state.filteredKeys.indexOf(key);
  const cat    = s.classification?.category || '';
  const step   = s.classification?.flowStep || '';
  const desc   = s.classification?.description || s.description || '';
  const vp     = s.viewport || 'desktop';
  const pair   = findViewportPair(s);

  document.getElementById('modal-image').src = `/${s.path}`;

  document.getElementById('modal-meta').innerHTML = `
    <div class="modal-nav">
      <button class="nav-btn" id="prev-btn" ${idx === 0 ? 'disabled' : ''}>← Prev</button>
      <button class="nav-btn" id="next-btn" ${idx === state.filteredKeys.length - 1 ? 'disabled' : ''}>Next →</button>
      <span class="nav-counter">${idx + 1} / ${state.filteredKeys.length}</span>
    </div>

    <div class="modal-vp-switch">
      <button class="modal-vp-btn ${vp === 'desktop' ? 'active-desktop' : ''}" id="vp-desktop" ${vp === 'desktop' ? 'disabled' : (!pair ? 'disabled title="No desktop capture"' : '')}>🖥 Desktop</button>
      <button class="modal-vp-btn ${vp === 'mobile' ? 'active-mobile' : ''}" id="vp-mobile" ${vp === 'mobile' ? 'disabled' : (!pair ? 'disabled title="No mobile capture"' : '')}>📱 Mobile</button>
    </div>

    <div class="field-group">
      <div class="field-label">Company</div>
      <div class="field-value">${escHtml(s.companyName || s.company)}</div>
    </div>
    ${s.section ? `<div class="field-group">
      <div class="field-label">Section</div>
      <div class="field-value">${escHtml(s.section)}</div>
    </div>` : ''}
    <div class="field-group">
      <div class="field-label">Flow</div>
      <div class="field-value">${escHtml(s.flowName || s.flow)} · step ${s.sequence}</div>
    </div>
    <div class="field-group">
      <div class="field-label">Phase</div>
      <div class="field-value">${escHtml(s.phase || '—')}</div>
    </div>
    <div class="field-group">
      <div class="field-label">URL</div>
      <div class="field-url">${escHtml(s.url || '—')}</div>
    </div>

    <div class="field-group">
      <div class="field-label">Category</div>
      <select class="field-edit" id="edit-category">
        <option value="">— unclassified —</option>
        ${CATEGORIES.map(c => `<option value="${c}" ${cat === c ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
    </div>
    <div class="field-group">
      <div class="field-label">Flow Step</div>
      <input class="field-edit" id="edit-step" type="text" value="${escHtml(step)}" placeholder="e.g. Choose voice">
    </div>
    <div class="field-group">
      <div class="field-label">Description</div>
      <textarea class="field-edit" id="edit-desc">${escHtml(desc)}</textarea>
    </div>

    <div class="modal-footer">
      <button class="btn btn-primary" id="save-btn">Save</button>
      <button class="btn btn-secondary" id="close-modal-btn">Close</button>
      <span class="saved-indicator" id="saved-indicator"></span>
    </div>
  `;

  document.getElementById('prev-btn').addEventListener('click', () => navigateModal(-1));
  document.getElementById('next-btn').addEventListener('click', () => navigateModal(1));
  document.getElementById('close-modal-btn').addEventListener('click', closeModal);
  document.getElementById('save-btn').addEventListener('click', () => saveEdits(key));

  // Viewport switch: current is disabled (already showing it), other switches to pair
  if (pair) {
    const otherBtn = document.getElementById(vp === 'desktop' ? 'vp-mobile' : 'vp-desktop');
    otherBtn.addEventListener('click', () => {
      state.modalKey = pair.key;
      renderModal();
    });
  }
}

async function saveEdits(key) {
  const updates = {
    classification: {
      category:  document.getElementById('edit-category').value,
      flowStep:  document.getElementById('edit-step').value,
      description: document.getElementById('edit-desc').value,
    },
  };
  try {
    const res = await fetch(`/api/screenshots/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    if (!res.ok) throw new Error(await res.text());
    const updated = await res.json();
    state.data.screenshots[key] = updated;
    const i = state.screenshots.findIndex(s => s.key === key);
    if (i >= 0) state.screenshots[i] = { key, ...updated };

    document.getElementById('saved-indicator').textContent = 'Saved ✓';
    setTimeout(() => { const el = document.getElementById('saved-indicator'); if (el) el.textContent = ''; }, 2500);

    const filtered = getFiltered();
    state.filteredKeys = filtered.map(s => s.key);
    renderGrid(filtered);
  } catch (err) {
    alert('Save failed: ' + err.message);
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function escHtml(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Events ─────────────────────────────────────────────────────────────────

document.addEventListener('keydown', e => {
  if (!state.modalKey) return;
  if (e.key === 'Escape') closeModal();
  if (e.key === 'ArrowLeft') navigateModal(-1);
  if (e.key === 'ArrowRight') navigateModal(1);
});

document.getElementById('modal-close-float').addEventListener('click', closeModal);

document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeModal();
});

// ── Zoom ──────────────────────────────────────────────────────────────────────
const imagePanel = document.getElementById('modal-image-panel');
const imageWrap  = document.getElementById('modal-image-wrap');
const zoomBadge  = document.getElementById('zoom-badge');
let zoom = 1;
let fitWidth = 0;
let badgeTimer = null;

function showBadge() {
  zoomBadge.textContent = `${Math.round(zoom * 100)}%`;
  zoomBadge.classList.add('visible');
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => zoomBadge.classList.remove('visible'), 1200);
}

function setZoom(z, pivotX, pivotY) {
  if (!fitWidth) fitWidth = imageWrap.offsetWidth;
  const oldScrollL = imagePanel.scrollLeft;
  const oldScrollT = imagePanel.scrollTop;
  const ratio = z / zoom;
  zoom = Math.min(Math.max(z, 0.25), 8);
  imageWrap.style.width = zoom === 1 ? '' : (fitWidth * zoom) + 'px';
  if (pivotX !== undefined) {
    imagePanel.scrollLeft = (oldScrollL + pivotX) * ratio - pivotX;
    imagePanel.scrollTop  = (oldScrollT + pivotY) * ratio - pivotY;
  }
  showBadge();
}

function resetZoom() {
  zoom = 1; fitWidth = 0;
  imageWrap.style.width = '';
  imagePanel.scrollTop = 0;
  imagePanel.scrollLeft = 0;
}

imagePanel.addEventListener('wheel', e => {
  if (!state.modalKey) return;
  e.preventDefault();
  const rect = imagePanel.getBoundingClientRect();
  setZoom(zoom + (e.deltaY > 0 ? -0.15 : 0.15), e.clientX - rect.left, e.clientY - rect.top);
}, { passive: false });

imagePanel.addEventListener('dblclick', e => {
  if (!state.modalKey) return;
  const rect = imagePanel.getBoundingClientRect();
  zoom === 1
    ? setZoom(2, e.clientX - rect.left, e.clientY - rect.top)
    : resetZoom();
});

init();
