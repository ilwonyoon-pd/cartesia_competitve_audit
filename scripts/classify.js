#!/usr/bin/env node
// Classifies screenshots using rules first, then optionally AI (Claude Vision).
//   node scripts/classify.js          — fast rule-based classification
//   node scripts/classify.js --ai     — rule-based, then AI for 'other'
//   node scripts/classify.js --force  — reclassify all
//   node scripts/classify.js --ai --force

const fs   = require('fs');
const path = require('path');

const ROOT          = path.join(__dirname, '..');
const flowsJsonPath = path.join(ROOT, 'data', 'flows.json');
const useAI         = process.argv.includes('--ai');
const force         = process.argv.includes('--force');

// ── Taxonomy ───────────────────────────────────────────────────────────────
// Voice AI SaaS competitive benchmarking categories

const CATEGORIES = [
  // ── Voice AI — creation ────────────────────────────────────────────────
  'home',          // post-login dashboard, main landing
  'studio',        // main audio/TTS creation studio, project editor
  'tts',           // text-to-speech quick generator
  'voice-library', // browse voices, marketplace, voice selection
  'voice-model',   // custom voice training, cloning, fine-tuning
  'audio-tools',   // isolator, changer, sound effects, audio processing
  'stt',           // speech-to-text, transcription
  'dubbing',       // video dubbing, localization, translation
  'video-gen',     // video / image generation
  'music-gen',     // music generation

  // ── Voice AI Orchestration (Retell / Vapi / Bland) ─────────────────────
  'agent-builder', // visual conversation flow designer, prompt+LLM+voice config
  'call-logs',     // call history, transcripts, recordings, conversation replay
  'phone-numbers', // telephony number provisioning, SIP / PSTN config
  'knowledge-base',// RAG setup, document upload, agent context management

  // ── Shared agentic / workflow ──────────────────────────────────────────
  'agents',        // agent list/dashboard, automation configs, workflow runs
  'templates',     // template gallery / browser
  'library',       // projects, files, assets, history

  // ── Developer Platform ─────────────────────────────────────────────────
  'api-console',   // API playground, endpoint testing, interactive docs
  'api-keys',      // API key / token / credential management
  'monitoring',    // usage analytics, API logs, cost tracking, quota
  'deployment',    // deploy voice models/agents, environments, publishing
  'webhooks',      // webhook config, event handling, integrations
  'sandbox',       // test mode toggle, staging env (Stripe/Vapi pattern)
  'docs',          // in-app API reference browser, guide viewer

  // ── Developer Tools (Linear / Stripe / Vercel) ─────────────────────────
  'kanban',        // issue / sprint board (Linear)
  'data-table',    // customer / transaction / event data-heavy list views (Stripe)
  'pipeline',      // CI/CD build & deploy visualization (Vercel)

  // ── Account & monetization ─────────────────────────────────────────────
  'billing',       // pricing page, upgrade/upsell, subscription
  'settings',      // account settings, profile, preferences, team/workspace
  'invite-flow',   // team invite, member onboarding (distinct from settings)
  'notifications', // alert/notification center

  // ── Acquisition & setup ────────────────────────────────────────────────
  'onboarding',    // welcome, setup wizard, first-run guides
  'auth',          // login, signup, SSO, password reset

  // ── UI states ──────────────────────────────────────────────────────────
  'modal',         // dialog, overlay, popup
  'empty-state',   // zero-state, first-use empty screens
  'error',         // error page, 404, failed state
  'other',
];

// ── Description-based exact matches (product-agnostic) ─────────────────────
// Maps screen description → category. Works across competitors too.

const DESC_MAP = {
  // Navigation / home
  'Home':                 'home',
  'Landing page':         'home',
  'Dashboard':            'home',

  // Voice AI core features
  'Studio':               'studio',
  'Text to Speech':       'tts',
  'Text-to-Speech':       'tts',
  'Voices':               'voice-library',
  'Voice Library':        'voice-library',
  'Voice Cloning':        'voice-library',
  'Voice Changer':        'audio-tools',
  'Voice Isolator':       'audio-tools',
  'Sound Effects':        'audio-tools',
  'Speech to Text':       'stt',
  'Transcription':        'stt',
  'Dubbing':              'dubbing',
  'Image & Video':        'video-gen',
  'Video':                'video-gen',
  'Music':                'music-gen',
  'Flows':                'agents',
  'Agents':               'agents',
  'Workflow':             'agents',
  'Templates':            'templates',
  'Assets':               'library',
  'Projects':             'library',
  'History':              'library',

  // Developer sub-sections
  'Developers':           'api-console',   // generic dev landing → treat as API console
  'API':                  'api-console',
  'API Playground':       'api-console',
  'API Reference':        'api-console',
  'API Console':          'api-console',
  'API Keys':             'api-keys',
  'API Key':              'api-keys',
  'Credentials':          'api-keys',
  'Usage':                'monitoring',
  'Usage & Cost':         'monitoring',
  'Analytics':            'monitoring',
  'Monitoring':           'monitoring',
  'Logs':                 'monitoring',
  'Webhooks':             'webhooks',
  'Webhook':              'webhooks',
  'Integrations':         'webhooks',
  'Deploy':               'deployment',
  'Deployment':           'deployment',
  'Environments':         'deployment',

  // Voice model training (distinct from library browsing)
  'Voice Cloning':        'voice-model',
  'Instant Voice Cloning':'voice-model',
  'Professional Voice Cloning': 'voice-model',
  'Create Voice':         'voice-model',
  'Train Voice':          'voice-model',

  // Voice AI orchestration
  'Agent Builder':        'agent-builder',
  'Flow Builder':         'agent-builder',
  'Conversation Designer':'agent-builder',
  'Prompt':               'agent-builder',
  'Call Logs':            'call-logs',
  'Call History':         'call-logs',
  'Transcripts':          'call-logs',
  'Calls':                'call-logs',
  'Phone Numbers':        'phone-numbers',
  'Numbers':              'phone-numbers',
  'Knowledge Base':       'knowledge-base',
  'Knowledge':            'knowledge-base',
  'Documents':            'knowledge-base',

  // Developer tools
  'Sandbox':              'sandbox',
  'Test Mode':            'sandbox',
  'Documentation':        'docs',
  'Docs':                 'docs',
  'Reference':            'docs',
  'Issues':               'kanban',
  'Board':                'kanban',
  'Roadmap':              'kanban',
  'Customers':            'data-table',
  'Transactions':         'data-table',
  'Payments':             'data-table',
  'Events':               'data-table',
  'Build':                'pipeline',
  'Deployments':          'pipeline',
  'Pipeline':             'pipeline',

  // Account
  'Notifications':        'notifications',
  'Alerts':               'notifications',
  'Invite':               'invite-flow',
  'Invite Team':          'invite-flow',
  'Members':              'invite-flow',

  // Account
  'Settings':             'settings',
  'Account':              'settings',
  'Profile':              'settings',
  'Team':                 'settings',
  'Workspace':            'settings',
  'Pricing page':         'billing',
  'Pricing':              'billing',
  'Plans':                'billing',
  'UpgradeUpgrade':       'billing',
  'Upgrade':              'billing',
};

// ── Rule-based inference ───────────────────────────────────────────────────

function inferCategory(e) {
  const desc  = (e.description || '').trim();
  const flow  = (e.flow  || '').toLowerCase();
  const url   = (e.url   || '').toLowerCase();
  const phase = e.phase  || '';

  // 1. Exact description match (most reliable)
  if (DESC_MAP[desc]) return DESC_MAP[desc];

  // 2. Phase: onboarding is unambiguous
  if (phase === 'onboarding' || flow === 'onboarding') return 'onboarding';

  // 3. Flow-name keywords
  if (/pricing/.test(flow) || url.includes('/pricing')) return 'billing';
  if (/auth|login|signin|signup|register|password/.test(flow)) return 'auth';
  if (/setting|account|profile|team|workspace|preference/.test(flow)) return 'settings';
  if (/billing|plan|subscription|upgrade/.test(flow)) return 'billing';
  if (/voice.?(librar|clone|changer|isolat)/.test(flow) || /voices/.test(flow)) return 'voice-library';
  if (/studio|tts|text.to.speech/.test(flow)) return 'studio';
  if (/agent|flow|workflow|automat/.test(flow)) return 'agents';
  if (/template/.test(flow)) return 'templates';
  if (/librar|asset|project|file/.test(flow)) return 'library';
  if (/api.key|credential|token.manage/.test(flow)) return 'api-keys';
  if (/api.play|api.console|api.ref|playground/.test(flow)) return 'api-console';
  if (/usage|monitor|analytic|log|quota|cost/.test(flow)) return 'monitoring';
  if (/deploy|environment|publish|release/.test(flow)) return 'deployment';
  if (/webhook|event|integrat/.test(flow)) return 'webhooks';
  if (/develo|api|sdk/.test(flow)) return 'api-console';
  if (/voice.clone|voice.train|voice.model|custom.voice/.test(flow)) return 'voice-model';
  if (/agent.build|flow.build|conversation.design|prompt.edit/.test(flow)) return 'agent-builder';
  if (/call.log|call.hist|transcript|recording/.test(flow)) return 'call-logs';
  if (/phone.num|number.provis|sip|pstn/.test(flow)) return 'phone-numbers';
  if (/knowledge|knowledgebase|document|rag/.test(flow)) return 'knowledge-base';
  if (/sandbox|test.mode|staging/.test(flow)) return 'sandbox';
  if (/\bdoc(s|umentation)?\b/.test(flow)) return 'docs';
  if (/kanban|sprint|issue|board|roadmap/.test(flow)) return 'kanban';
  if (/customer|transaction|payment|event.list/.test(flow)) return 'data-table';
  if (/pipeline|build|ci.cd/.test(flow)) return 'pipeline';
  if (/notif|alert/.test(flow)) return 'notifications';
  if (/invite|member.manage/.test(flow)) return 'invite-flow';
  if (/dubbing|dub/.test(flow)) return 'dubbing';
  if (/music/.test(flow)) return 'music-gen';
  if (/stt|speech.to.text|transcri/.test(flow)) return 'stt';
  if (/video|image.gen/.test(flow)) return 'video-gen';
  if (/sound.effect|audio.tool|isolat|changer/.test(flow)) return 'audio-tools';

  // 4. Phase context fallback
  if (phase === 'dashboard') return 'home';

  return 'other';
}

function inferFlowStep(e) {
  if (e.description && e.description !== e.flow) return e.description;
  const words = (e.flow || '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  return words || 'Step ' + e.sequence;
}

// ── AI classification (optional, for 'other' items) ───────────────────────

async function classifyWithAI(entry) {
  const Anthropic = require('@anthropic-ai/sdk');
  const client    = new Anthropic();

  const cats = CATEGORIES.join(' | ');
  const imgPath = path.join(ROOT, 'data', entry.path);
  if (!fs.existsSync(imgPath)) return null;

  const base64 = fs.readFileSync(imgPath).toString('base64');
  const res = await client.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 256,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: base64 } },
        { type: 'text', text: `Classify this Voice AI SaaS screenshot. Return JSON only:\n{"category":"<${cats}>","flowStep":"<short label>","description":"<1 sentence>"}` },
      ],
    }],
  });
  return JSON.parse(res.content[0].text.trim());
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  if (!fs.existsSync(flowsJsonPath)) {
    console.error('No flows.json found. Run capture.js first.');
    process.exit(1);
  }

  const data    = JSON.parse(fs.readFileSync(flowsJsonPath, 'utf8'));
  const entries = Object.entries(data.screenshots);
  const todo    = force ? entries : entries.filter(([, e]) => !e.classification?.category);

  if (todo.length === 0) {
    console.log('All screenshots already classified. Use --force to redo.');
    return;
  }

  console.log(`Classifying ${todo.length} screenshot(s)…\n`);

  let ruleCount = 0, aiCount = 0;

  for (const [key, e] of todo) {
    const category = inferCategory(e);
    const flowStep = inferFlowStep(e);

    if (useAI && category === 'other') {
      process.stdout.write(`  [AI] ${key} …`);
      try {
        const result = await classifyWithAI(e);
        if (!result) throw new Error('no result');
        data.screenshots[key].classification = {
          ...result, auto: true,
          classifiedAt: new Date().toISOString(), editedAt: null,
        };
        console.log(` ✓ [${result.category}] ${result.flowStep}`);
        aiCount++;
      } catch (err) {
        console.log(` ✗ ${err.message} — keeping 'other'`);
        data.screenshots[key].classification = {
          category, flowStep, description: e.description || '',
          auto: true, classifiedAt: new Date().toISOString(), editedAt: null,
        };
        ruleCount++;
      }
    } else {
      data.screenshots[key].classification = {
        category, flowStep, description: e.description || '',
        auto: true, classifiedAt: new Date().toISOString(), editedAt: null,
      };
      console.log(`  ${key.padEnd(52)} → ${category}`);
      ruleCount++;
    }
  }

  fs.writeFileSync(flowsJsonPath, JSON.stringify(data, null, 2));
  console.log(`\n✓ Done. Rule: ${ruleCount}  AI: ${aiCount}`);
}

main().catch(err => { console.error(err); process.exit(1); });
