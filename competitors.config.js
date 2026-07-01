/**
 * Competitor audit config — 3-phase design audit
 *
 * Phase 1  onboarding   → AI agent completes the wizard (scripts/onboard.js)
 * Phase 2  dashboard    → nav scan per workspace section (scripts/capture.js)
 * Phase 3  features     → interactive, SPACE to capture (scripts/capture.js --interactive)
 *
 * Config is goal-driven: describe WHAT you want, not HOW to click.
 * Stagehand handles the interactions; Playwright handles the screenshots.
 */

module.exports = {
  companies: [
    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'elevenlabs',
      name: 'ElevenLabs',
      loginUrl: 'https://elevenlabs.io/sign-in',

      viewports: [
        { name: 'desktop', width: 1440, height: 900 },
        { name: 'mobile',  width: 390,  height: 844 },
      ],

      // Phase 1: AI agent completes onboarding wizard
      onboarding: {
        startUrl: 'https://elevenlabs.io/app/onboarding',
        goal: `Complete the ElevenLabs onboarding wizard and reach the main app dashboard.
- If you see a name field, enter "Alex Kim"
- If you see preference / role / use-case choice cards, pick any option
- If there is a Skip button, click it for optional screens
- Stop when the URL no longer contains "onboarding" or you see the main dashboard`,
      },

      // Phase 2: One entry per workspace section — nav scan auto-clicks every sidebar item
      dashboardSections: [
        {
          id: 'eleven-creative',
          name: 'ElevenCreative',
          startUrl: 'https://elevenlabs.io/app',
          // Default workspace — no switching needed
        },
        {
          id: 'eleven-agents',
          name: 'ElevenAgents',
          startUrl: 'https://elevenlabs.io/app',
          switchInstruction: 'Click the workspace switcher button (currently labeled "ElevenCreative") in the sidebar, then select "ElevenAgents" from the dropdown',
        },
        {
          id: 'eleven-api',
          name: 'ElevenAPI',
          startUrl: 'https://elevenlabs.io/app',
          switchInstruction: 'Click the workspace switcher button (currently labeled "ElevenCreative") in the sidebar, then select "ElevenAPI" from the dropdown',
        },
      ],

      // Phase 3: Interactive deep dive per section (SPACE to capture)
      featureSections: [
        { id: 'creative-features', name: 'ElevenCreative — Features', section: 'ElevenCreative', startUrl: 'https://elevenlabs.io/app' },
        { id: 'agents-features',   name: 'ElevenAgents — Features',   section: 'ElevenAgents',   startUrl: 'https://elevenlabs.io/app',
          switchInstruction: 'Click the workspace switcher and select "ElevenAgents"' },
        { id: 'api-features',      name: 'ElevenAPI — Features',      section: 'ElevenAPI',      startUrl: 'https://elevenlabs.io/app',
          switchInstruction: 'Click the workspace switcher and select "ElevenAPI"' },
      ],

      // Standalone URL captures
      urlCaptures: [
        { id: 'pricing', name: 'Pricing', url: 'https://elevenlabs.io/pricing' },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'playht',
      name: 'PlayHT',
      loginUrl: 'https://play.ht/sign-in',
      viewports: [
        { name: 'desktop', width: 1440, height: 900 },
        { name: 'mobile',  width: 390,  height: 844 },
      ],
      onboarding: {
        startUrl: 'https://play.ht/sign-up',
        goal: `Complete the PlayHT onboarding wizard and reach the main app dashboard.
- Fill name/company fields with "Alex Kim" / "Acme AI"
- For use-case/role questions, pick any option or skip
- Stop when you reach the studio or dashboard`,
      },
      dashboardSections: [
        { id: 'dashboard', name: 'Dashboard', startUrl: 'https://play.ht/studio' },
      ],
      featureSections: [
        { id: 'features', name: 'Features', startUrl: 'https://play.ht/studio' },
      ],
      urlCaptures: [
        { id: 'pricing', name: 'Pricing', url: 'https://play.ht/pricing' },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'murf',
      name: 'Murf AI',
      loginUrl: 'https://murf.ai/users/signin',
      viewports: [
        { name: 'desktop', width: 1440, height: 900 },
        { name: 'mobile',  width: 390,  height: 844 },
      ],
      onboarding: {
        startUrl: 'https://murf.ai/users/signup',
        goal: `Complete the Murf AI onboarding and reach the studio.
- Fill name/company with "Alex Kim" / "Acme AI"
- For preference questions, pick any option or skip
- Stop when you reach the main studio`,
      },
      dashboardSections: [
        { id: 'dashboard', name: 'Dashboard', startUrl: 'https://murf.ai/studio' },
      ],
      featureSections: [
        { id: 'features', name: 'Features', startUrl: 'https://murf.ai/studio' },
      ],
      urlCaptures: [
        { id: 'pricing', name: 'Pricing', url: 'https://murf.ai/pricing' },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'vapi',
      name: 'Vapi',
      loginUrl: 'https://dashboard.vapi.ai',

      viewports: [
        { name: 'desktop', width: 1440, height: 900 },
        { name: 'mobile',  width: 390,  height: 844 },
      ],

      onboarding: {
        startUrl: 'https://dashboard.vapi.ai',
        goal: `Complete the Vapi onboarding wizard and reach the main dashboard.
- Fill any name/company fields with "Alex Kim" / "Acme AI"
- For use-case or role questions, pick any option or skip
- Stop when you reach the main Vapi dashboard`,
      },

      dashboardSections: [
        { id: 'dashboard', name: 'Dashboard', startUrl: 'https://dashboard.vapi.ai' },
      ],

      featureSections: [
        { id: 'features', name: 'Features', startUrl: 'https://dashboard.vapi.ai' },
      ],

      urlCaptures: [
        { id: 'pricing', name: 'Pricing', url: 'https://vapi.ai/pricing' },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'heygen',
      name: 'HeyGen',
      loginUrl: 'https://app.heygen.com/login',
      viewports: [
        { name: 'desktop', width: 1440, height: 900 },
        { name: 'mobile',  width: 390,  height: 844 },
      ],
      onboarding: {
        startUrl: 'https://app.heygen.com/login',
        goal: `Complete the HeyGen onboarding wizard and reach the main dashboard.
- Fill any name/company fields with "Alex Kim" / "Acme AI"
- For use-case or role questions, pick any option or skip
- Stop when you reach the main product dashboard`,
      },
      dashboardSections: [
        { id: 'dashboard', name: 'Dashboard', startUrl: 'https://app.heygen.com/' },
      ],
      featureSections: [
        { id: 'features', name: 'Features', startUrl: 'https://app.heygen.com/' },
      ],
      urlCaptures: [
        { id: 'pricing', name: 'Pricing', url: 'https://www.heygen.com/pricing' },
      ],
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'cartesia',
      name: 'Cartesia',
      loginUrl: 'https://play.cartesia.ai/sign-in',

      viewports: [
        { name: 'desktop', width: 1440, height: 900 },
        { name: 'mobile',  width: 390,  height: 844 },
      ],

      onboarding: {
        startUrl: 'https://play.cartesia.ai/sign-up',
        goal: `Complete the Cartesia onboarding and reach the playground.
- Fill any name/company fields with "Alex Kim" / "Acme AI"
- For use-case or role questions, pick any option or skip
- Stop when you reach the main playground (URL no longer contains "onboarding")`,
      },

      dashboardSections: [
        { id: 'dashboard', name: 'Dashboard', startUrl: 'https://play.cartesia.ai' },
      ],

      featureSections: [
        { id: 'features', name: 'Features', startUrl: 'https://play.cartesia.ai' },
      ],

      urlCaptures: [
        { id: 'pricing', name: 'Pricing', url: 'https://cartesia.ai/pricing' },
      ],
    },
  ],
};
