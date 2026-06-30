// IA Flow Graph — infinite canvas, pan + zoom, SVG bezier connections

const NODE_W    = 150;
const NODE_H    = 128;  // thumb(94) + label(34)
const THUMB_H   = 94;
const STEP_W    = 220;  // horizontal gap between steps
const LANE_H    = 280;  // vertical gap between flow lanes
const MOD_GAP   = 56;   // gap from node to its modal below
const PAD       = 80;   // canvas padding

const state = {
  companies:     [],
  activeCompany: null,
  viewport:      'desktop',
  allCards:      [],
  lbIdx:         -1,
  layout:        null,  // { nodes, edges, width, height }
  pan:           { x: PAD, y: PAD },
  zoom:          1,
  dragging:      false,
  lastMouse:     { x: 0, y: 0 },
  didDrag:       false,
};

// ── Bootstrap ──────────────────────────────────────────────────────────────

async function init() {
  const emptyEl = document.getElementById('graph-empty');
  emptyEl.style.display = 'flex';
  emptyEl.textContent = 'Loading…';

  try {
    const res  = await fetch('/api/ia');
    const data = await res.json();
    state.companies = data.companies || [];
  } catch {
    emptyEl.textContent = 'Could not load data. Is the server running?';
    return;
  }

  if (!state.companies.length) {
    emptyEl.textContent = 'No screenshots yet. Run capture.js first.';
    return;
  }

  emptyEl.style.display = 'none';
  buildCompanySelect();
  setupViewportToggle();
  setupPanZoom();
  setupControls();
  selectCompany(state.companies[0].id);
}

// ── Company + viewport ─────────────────────────────────────────────────────

function buildCompanySelect() {
  const sel = document.getElementById('company-select');
  sel.innerHTML = state.companies.map(c =>
    `<option value="${c.id}">${esc(c.name)}</option>`
  ).join('');
  sel.addEventListener('change', () => selectCompany(sel.value));
}

function selectCompany(id) {
  state.activeCompany = id;
  const co = state.companies.find(c => c.id === id);
  if (!co) return;
  state.layout = buildLayout(co);
  renderGraph();
  fitToScreen();
}

function setupViewportToggle() {
  document.querySelectorAll('.ia-vp-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.viewport = btn.dataset.vp;
      document.querySelectorAll('.ia-vp-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.vp === state.viewport)
      );
      const co = state.companies.find(c => c.id === state.activeCompany);
      if (co) { state.layout = buildLayout(co); renderGraph(); }
    });
  });
}

// ── Layout: assign x/y to every node ──────────────────────────────────────

function buildLayout(co) {
  const nodes = [];
  const edges = [];

  co.sections.forEach((sec, flowIdx) => {
    const baseY   = flowIdx * LANE_H;
    const pages   = sec.pages;

    // Lane label (stored as metadata, rendered as SVG text)
    const laneLabel = {
      type:  'lane',
      name:  sec.name,
      count: pages.length,
      x:     0,
      y:     baseY,
    };
    nodes.push(laneLabel);

    pages.forEach((page, si) => {
      const x  = si * STEP_W;
      const y  = baseY + 28;  // offset below lane label
      const id = `${sec.id}||${page.sequence}`;

      const imgSrc = page.viewports?.[state.viewport]
                  || page.viewports?.desktop
                  || page.viewports?.mobile
                  || null;

      const node = {
        type:     'page',
        id,
        page,
        x, y,
        flowName: sec.name,
        stepNum:  si + 1,
        imgSrc,
        label:    page.description || page.flowName || `Step ${si + 1}`,
        url:      page.url || '',
      };
      nodes.push(node);

      // Arrow to next step
      if (si < pages.length - 1) {
        edges.push({ from: id, to: `${sec.id}||${pages[si + 1].sequence}`, type: 'step' });
      }

      // Modal children
      page.modals.forEach((modal, mi) => {
        const mx  = x;
        const my  = y + NODE_H + MOD_GAP + mi * (NODE_H + 20);
        const mid = `${id}||modal||${mi}`;

        const mImgSrc = modal.viewports?.[state.viewport]
                     || modal.viewports?.desktop
                     || modal.viewports?.mobile
                     || null;

        nodes.push({
          type:    'modal',
          id:      mid,
          page:    modal,
          x: mx, y: my,
          imgSrc:  mImgSrc,
          label:   modal.modalName || modal.description || 'Modal',
          url:     '',
        });

        edges.push({ from: id, to: mid, type: 'modal' });
      });
    });
  });

  // Compute canvas bounding box
  const pageNodes = nodes.filter(n => n.type === 'page' || n.type === 'modal');
  const width  = pageNodes.length ? Math.max(...pageNodes.map(n => n.x + NODE_W)) + PAD : 800;
  const height = pageNodes.length ? Math.max(...pageNodes.map(n => n.y + NODE_H)) + PAD : 600;

  return { nodes, edges, width, height, byId: Object.fromEntries(nodes.filter(n=>n.id).map(n=>[n.id,n])) };
}

// ── Render graph ───────────────────────────────────────────────────────────

function renderGraph() {
  const { nodes, edges, width, height, byId } = state.layout;

  // Resize SVG
  const svg = document.getElementById('graph-svg');
  svg.setAttribute('width',  width);
  svg.setAttribute('height', height);
  svg.innerHTML = '';

  // Draw edges first (behind nodes)
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  defs.innerHTML = `
    <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
      <polygon points="0 0, 8 3, 0 6" fill="#52525b"/>
    </marker>
    <marker id="arrowhead-modal" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
      <polygon points="0 0, 8 3, 0 6" fill="#7c3aed" opacity="0.5"/>
    </marker>`;
  svg.appendChild(defs);

  edges.forEach(edge => {
    const a = byId[edge.from];
    const b = byId[edge.to];
    if (!a || !b) return;

    const isModal = edge.type === 'modal';

    let x1, y1, x2, y2, cx1, cy1, cx2, cy2;

    if (isModal) {
      // Vertical connector: bottom-center of parent → top-center of modal
      x1 = a.x + NODE_W / 2;  y1 = a.y + NODE_H;
      x2 = b.x + NODE_W / 2;  y2 = b.y;
      cx1 = x1;  cy1 = y1 + (y2 - y1) * 0.5;
      cx2 = x2;  cy2 = y2 - (y2 - y1) * 0.5;
    } else {
      // Horizontal connector: right-center of A → left-center of B
      x1 = a.x + NODE_W;  y1 = a.y + NODE_H / 2;
      x2 = b.x;           y2 = b.y + NODE_H / 2;
      const dx = (x2 - x1) * 0.5;
      cx1 = x1 + dx;  cy1 = y1;
      cx2 = x2 - dx;  cy2 = y2;
    }

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M${x1},${y1} C${cx1},${cy1} ${cx2},${cy2} ${x2},${y2}`);
    path.setAttribute('class', isModal ? 'graph-edge-modal' : 'graph-edge');
    path.setAttribute('marker-end', isModal ? 'url(#arrowhead-modal)' : 'url(#arrowhead)');
    svg.appendChild(path);
  });

  // Lane labels (SVG text above each lane)
  nodes.filter(n => n.type === 'lane').forEach(lane => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', 0);
    text.setAttribute('y', lane.y + 18);
    text.setAttribute('class', 'graph-lane-label');
    text.textContent = lane.name;
    const badge = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    badge.setAttribute('x', lane.name.length * 7.5 + 10);
    badge.setAttribute('y', lane.y + 18);
    badge.setAttribute('class', 'graph-lane-count');
    badge.textContent = `${lane.count} screens`;
    g.appendChild(text);
    g.appendChild(badge);
    svg.appendChild(g);
  });

  // Render node divs
  const layer = document.getElementById('graph-nodes-layer');
  layer.innerHTML = '';
  layer.style.width  = width  + 'px';
  layer.style.height = height + 'px';

  state.allCards = [];
  const clickableNodes = nodes.filter(n => n.type === 'page' || n.type === 'modal');

  clickableNodes.forEach((node, i) => {
    const div = document.createElement('div');
    div.className = 'gn-node' + (node.type === 'modal' ? ' gn-node-modal' : '');
    div.style.left = node.x + 'px';
    div.style.top  = node.y + 'px';
    div.setAttribute('tabindex', '0');

    const thumb = node.imgSrc
      ? `<img class="gn-thumb" src="${esc(node.imgSrc)}" loading="lazy" alt="${esc(node.label)}">`
      : `<div class="gn-thumb gn-thumb-empty"></div>`;

    const badge = node.type === 'modal'
      ? `<span class="gn-modal-badge">modal</span>`
      : `<span class="gn-seq">${node.stepNum}</span>`;

    div.innerHTML = `
      ${badge}
      ${thumb}
      <div class="gn-label">${esc(node.label)}</div>`;

    // Store card data for lightbox
    const cardData = {
      img:       node.imgSrc || '',
      label:     node.label,
      url:       node.url || '',
      modal:     String(node.type === 'modal'),
      modalName: node.type === 'modal' ? node.label : '',
      desc:      node.page?.description || '',
      sub:       node.url ? (() => { try { return new URL(node.url).pathname; } catch { return ''; } })() : '',
    };
    state.allCards.push(cardData);

    const idx = i;
    div.addEventListener('click', () => { if (!state.didDrag) openLightboxAt(idx); });
    div.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightboxAt(idx); }
    });

    layer.appendChild(div);
  });
}

// ── Pan + Zoom ─────────────────────────────────────────────────────────────

function setupPanZoom() {
  const vp = document.getElementById('graph-viewport');

  vp.addEventListener('mousedown', e => {
    if (e.target.closest('.gn-node')) return;
    state.dragging  = true;
    state.didDrag   = false;
    state.lastMouse = { x: e.clientX, y: e.clientY };
    vp.style.cursor = 'grabbing';
  });

  window.addEventListener('mousemove', e => {
    if (!state.dragging) return;
    const dx = e.clientX - state.lastMouse.x;
    const dy = e.clientY - state.lastMouse.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) state.didDrag = true;
    state.pan.x    += dx;
    state.pan.y    += dy;
    state.lastMouse = { x: e.clientX, y: e.clientY };
    applyTransform();
  });

  window.addEventListener('mouseup', () => {
    state.dragging = false;
    vp.style.cursor = 'grab';
  });

  vp.addEventListener('wheel', e => {
    e.preventDefault();
    const rect  = vp.getBoundingClientRect();
    const mx    = e.clientX - rect.left;
    const my    = e.clientY - rect.top;
    const delta = e.deltaY > 0 ? 0.88 : 1 / 0.88;
    const newZ  = Math.max(0.1, Math.min(3, state.zoom * delta));
    state.pan.x = mx - (mx - state.pan.x) * (newZ / state.zoom);
    state.pan.y = my - (my - state.pan.y) * (newZ / state.zoom);
    state.zoom  = newZ;
    applyTransform();
  }, { passive: false });
}

function applyTransform() {
  document.getElementById('graph-world').style.transform =
    `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
}

function fitToScreen() {
  if (!state.layout) return;
  const vp   = document.getElementById('graph-viewport');
  const vpW  = vp.clientWidth;
  const vpH  = vp.clientHeight;
  const { width, height } = state.layout;

  const zoom = Math.min(0.95, Math.min(vpW / (width + PAD), vpH / (height + PAD)));
  state.zoom  = zoom;
  state.pan.x = (vpW - width  * zoom) / 2;
  state.pan.y = (vpH - height * zoom) / 2;
  applyTransform();
}

// ── Controls ───────────────────────────────────────────────────────────────

function setupControls() {
  document.getElementById('ctrl-zoom-in').addEventListener('click', () => {
    state.zoom = Math.min(3, state.zoom * 1.25);
    applyTransform();
  });
  document.getElementById('ctrl-zoom-out').addEventListener('click', () => {
    state.zoom = Math.max(0.1, state.zoom / 1.25);
    applyTransform();
  });
  document.getElementById('ctrl-fit').addEventListener('click', fitToScreen);
}

// ── Lightbox ───────────────────────────────────────────────────────────────

function openLightboxAt(idx) {
  if (idx < 0 || idx >= state.allCards.length) return;
  state.lbIdx = idx;
  renderLightbox(state.allCards[idx]);
  document.getElementById('lightbox').classList.add('open');
}

function renderLightbox(d) {
  document.getElementById('lightbox-img').src = d.img || '';
  document.getElementById('lightbox-img').alt = d.label || '';

  const total = state.allCards.length;
  const idx   = state.lbIdx;

  document.getElementById('lightbox-meta').innerHTML = `
    <div class="ia-lb-nav">
      <button class="ia-lb-nav-btn" id="lb-prev" ${idx === 0 ? 'disabled' : ''}>← Prev</button>
      <button class="ia-lb-nav-btn" id="lb-next" ${idx === total - 1 ? 'disabled' : ''}>Next →</button>
      <span class="ia-lb-nav-counter">${idx + 1} / ${total}</span>
    </div>
    <div class="lm-field">
      <div class="lm-label">Screen</div>
      <div class="lm-value">${esc(d.label)}</div>
    </div>
    ${d.modal === 'true' ? `<div class="lm-field"><div class="lm-label">Modal</div><div class="lm-value">${esc(d.modalName || d.label)}</div></div>` : ''}
    ${d.url ? `<div class="lm-field"><div class="lm-label">URL</div><div class="lm-url">${esc(d.url)}</div></div>` : ''}
    ${d.desc && d.desc !== d.label ? `<div class="lm-field"><div class="lm-label">Description</div><div class="lm-value">${esc(d.desc)}</div></div>` : ''}
    <div class="ia-kb-hint">← → Navigate &nbsp;·&nbsp; Esc Close</div>
  `;

  document.getElementById('lb-prev').addEventListener('click', () => lbNavigate(-1));
  document.getElementById('lb-next').addEventListener('click', () => lbNavigate(1));
}

function lbNavigate(dir) {
  const next = state.lbIdx + dir;
  if (next >= 0 && next < state.allCards.length) openLightboxAt(next);
}

function closeLightbox() {
  document.getElementById('lightbox').classList.remove('open');
  state.lbIdx = -1;
}

document.getElementById('lightbox-bg').addEventListener('click', closeLightbox);
document.getElementById('lightbox-close').addEventListener('click', closeLightbox);

document.addEventListener('keydown', e => {
  if (document.getElementById('lightbox').classList.contains('open')) {
    if (e.key === 'Escape')     { e.preventDefault(); closeLightbox(); }
    if (e.key === 'ArrowLeft')  { e.preventDefault(); lbNavigate(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); lbNavigate(1); }
  }
});

// ── Util ───────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

init();
