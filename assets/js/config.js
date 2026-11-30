/* ============================================================================
   CONFIG — the only file you need to edit before going live.
   ==========================================================================*/

const CONFIG = {

  /* --------------------------------------------------------------------
     1. FORMSPREE ENDPOINT
     Answers are posted here. Formspree e-mails them to the account that
     owns the form and keeps them in its dashboard (last 30 days on Free).
     -------------------------------------------------------------------- */
  formspreeEndpoint: 'https://formspree.io/f/xaeogewd',

  /* --------------------------------------------------------------------
     2. Subject line of the e-mail that brings the answers
     -------------------------------------------------------------------- */
  emailSubject: 'Réponses au questionnaire OrderBloom',

  /* --------------------------------------------------------------------
     3. Behaviour
     -------------------------------------------------------------------- */
  storageKey: 'orderbloom.questionnaire.v1', // localStorage key used for autosave
  autoAdvanceDelay: 450,                     // ms pause after a single-choice pick
  allowUploads: false,                       // uploads need a paid Formspree plan; photos come by WhatsApp
  maxUploadMB: 20                            // per-file soft limit (only used when allowUploads is true)
};
