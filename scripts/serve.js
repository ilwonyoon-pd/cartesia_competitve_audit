#!/usr/bin/env node
// Gallery + IA sitemap server
// Usage: node scripts/serve.js

const express = require('express');
const fs = require('fs');
const path = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, '..');
const flowsJsonPath  = path.join(ROOT, 'data', 'flows.json');
const publicDir      = path.join(ROOT, 'public');
const screenshotsDir = path.join(ROOT, 'data', 'screenshots');

app.use(express.json());
app.use(express.static(publicDir));
app.use('/screenshots', express.static(screenshotsDir));

// ── Raw flows data ─────────────────────────────────────────────────────────
app.get('/api/flows', (req, res) => {
  if (!fs.existsSync(flowsJsonPath)) return res.json({ screenshots: {} });
  res.json(JSON.parse(fs.readFileSync(flowsJsonPath, 'utf8')));
});

// ── IA tree data: company → section → pages → modals ──────────────────────
app.get('/api/ia', (req, res) => {
  if (!fs.existsSync(flowsJsonPath)) return res.json({ companies: [] });
  const { screenshots } = JSON.parse(fs.readFileSync(flowsJsonPath, 'utf8'));

  // Index all entries
  const entries = Object.entries(screenshots).map(([key, val]) => ({ key, ...val }));

  // Build lookup: key → entry
  const byKey = {};
  for (const e of entries) byKey[e.key] = e;

  // Group: company → section → pages (deduplicated by URL, latest capture wins)
  const companyMap = {};

  for (const e of entries) {
    if (e.screenType === 'modal') continue;

    const co  = e.company;
    const sec = e.section || e.flow;
    const fl  = e.flow;

    if (!companyMap[co]) companyMap[co] = { id: co, name: e.companyName || co, sections: {} };
    const coNode = companyMap[co];

    if (!coNode.sections[sec]) coNode.sections[sec] = { id: fl, name: sec, pages: {} };
    const secNode = coNode.sections[sec];

    // Deduplicate by URL for nav scans (same page visited multiple runs)
    // Keep sequential keys for onboarding (all steps share the same URL)
    const isSequential = e.phase === 'onboarding';
    const urlKey = !isSequential && e.url
      ? `url__${e.url}`
      : `${fl}__${e.sequence}`;

    const existing = secNode.pages[urlKey];
    if (!existing || e.sequence > existing.sequence) {
      secNode.pages[urlKey] = {
        pageId:      urlKey,
        flow:        fl,
        flowName:    e.flowName || fl,
        sequence:    e.sequence,
        url:         e.url,
        description: e.description,
        phase:       e.phase,
        viewports:   {},
        modals:      existing?.modals || [],
      };
    }
    secNode.pages[urlKey].viewports[e.viewport || 'desktop'] = `/${e.path}`;
  }

  // Attach modals to their parent page
  for (const e of entries) {
    if (e.screenType !== 'modal' || !e.modalOf) continue;
    // Find parent page
    const parentEntry = byKey[e.modalOf];
    if (!parentEntry) continue;

    const co  = parentEntry.company;
    const sec = parentEntry.section || parentEntry.flow;
    const pageId = parentEntry.url && parentEntry.url !== ''
      ? `url__${parentEntry.url}`
      : `${parentEntry.flow}__${parentEntry.sequence}`;

    const secNode = companyMap[co]?.sections[sec];
    if (!secNode) continue;
    const pageNode = secNode.pages[pageId];
    if (!pageNode) continue;

    // Find or create modal entry in page.modals
    let modalNode = pageNode.modals.find(m => m.modalName === e.modalName);
    if (!modalNode) {
      modalNode = {
        modalName:   e.modalName || 'Modal',
        description: e.description,
        modalOf:     e.modalOf,
        viewports:   {},
      };
      pageNode.modals.push(modalNode);
    }
    modalNode.viewports[e.viewport || 'desktop'] = `/${e.path}`;
  }

  // Serialize to array form
  const companies = Object.values(companyMap).map(co => ({
    ...co,
    sections: Object.values(co.sections).map(sec => ({
      ...sec,
      pages: Object.values(sec.pages).sort((a, b) => a.sequence - b.sequence),
    })).sort((a, b) => a.name.localeCompare(b.name)),
  }));

  res.json({ companies });
});

// ── Update classification ──────────────────────────────────────────────────
app.patch('/api/screenshots/:key', (req, res) => {
  const key = decodeURIComponent(req.params.key);
  if (!fs.existsSync(flowsJsonPath)) return res.status(404).json({ error: 'flows.json not found' });
  const data = JSON.parse(fs.readFileSync(flowsJsonPath, 'utf8'));
  if (!data.screenshots[key]) return res.status(404).json({ error: 'Not found' });

  if (req.body.classification) {
    data.screenshots[key].classification = {
      ...data.screenshots[key].classification,
      ...req.body.classification,
      editedAt: new Date().toISOString(),
      auto: false,
    };
  }
  if (req.body.description !== undefined) data.screenshots[key].description = req.body.description;

  fs.writeFileSync(flowsJsonPath, JSON.stringify(data, null, 2));
  res.json(data.screenshots[key]);
});

app.listen(PORT, () => {
  console.log(`Gallery   → http://localhost:${PORT}`);
  console.log(`IA map    → http://localhost:${PORT}/ia.html`);
});
