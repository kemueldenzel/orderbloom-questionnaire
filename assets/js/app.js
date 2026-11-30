/* ============================================================================
   OrderBloom — Questionnaire
   The interview engine: navigation, rendering, validation, autosave, submit.
   One question per screen. Everything the respondent sees is in French.
   ==========================================================================*/
(function () {
  'use strict';

  /* =========================================================================
     DOM references
     ====================================================================== */
  const dom = {
    stage:        document.getElementById('stage'),
    progressBar:  document.getElementById('progressbar'),
    progressFill: document.getElementById('progressFill'),
    meta:         document.getElementById('meta'),
    metaSection:  document.getElementById('metaSection'),
    metaCount:    document.getElementById('metaCount'),
    metaTime:     document.getElementById('metaTime'),
    saved:        document.getElementById('savedBadge'),
    navbar:       document.getElementById('navbar'),
    btnBack:      document.getElementById('btnBack'),
    btnNext:      document.getElementById('btnNext'),
    btnNextLabel: document.getElementById('btnNextLabel'),
    kbdHint:      document.getElementById('kbdHint'),
    resume:       document.getElementById('resumeOverlay'),
    resumeSpot:   document.getElementById('resumeSpot'),
    resumeWhen:   document.getElementById('resumeWhen'),
    btnResume:    document.getElementById('btnResume'),
    btnRestart:   document.getElementById('btnRestart'),
    sending:      document.getElementById('sendingOverlay'),
    sendingLabel: document.getElementById('sendingLabel'),
    gotcha:       document.getElementById('gotcha')
  };

  /* =========================================================================
     State
     ====================================================================== */
  const state = {
    i: 0,              // absolute index into SCREENS
    answers: {},       // id -> string | string[] | { subId: value }
    files: [],         // File objects — session only, never persisted
    nudged: {},        // ids already softly warned about (so we never nag twice)
    sent: false,
    sending: false,
    saveFailed: false  // true when this browser refuses to store anything
  };

  const IS_HOVER = window.matchMedia('(hover: hover)').matches;
  const PROSE_TYPES = ['text', 'longtext', 'choice', 'multi', 'group', 'files'];
  const MOD_KEY = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl';
  const OTHER = 'Autre';                    // the free-text option on multi-choice screens
  const NO_ANSWER = '— pas de réponse —';   // how a skipped question reads in the e-mail

  /* =========================================================================
     Small helpers
     ====================================================================== */
  const el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };

  const words = s => (s || '').trim().split(/\s+/).filter(Boolean).length;

  const escapeHtml = s => String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const stripTags = s => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  /** French typography, for display only (never the e-mail):
      - a narrow no-break space before ? ! ; : » and after «, so a lone "?"
        never wraps onto a line of its own;
      - an invisible word joiner after the hyphen of an inversion, so
        "notes-tu" or "aura-t-il" never splits across two lines. */
  const INVERSION = /(\p{L})-(?=(?:t-)?(?:je|tu|il|elle|on|nous|vous|ils|elles|ce|y|en|le|la|les|lui|leur|moi|toi)(?!\p{L}))/gu;
  const fr = s => String(s)
    .replace(/ ([?!;:»])/g, ' $1')
    .replace(/« /g, '« ')
    .replace(INVERSION, '$1-⁠');

  const debounce = (fn, ms) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const bytes = n => {
    if (n < 1024) return n + ' o';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' Ko';
    return (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  };

  const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);

  const icon = {
    check: '<svg viewBox="0 0 24 24" fill="none"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tick:  '<svg viewBox="0 0 24 24" fill="none"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info:  '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5M12 8h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M12 7v5l3.2 1.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    list:  '<svg viewBox="0 0 24 24" fill="none"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    lock:  '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="10" width="16" height="10" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    mic:   '<svg viewBox="0 0 24 24" fill="none"><rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    copy:  '<svg viewBox="0 0 24 24" fill="none"><rect x="8" y="8" width="12" height="12" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke="currentColor" stroke-width="1.7"/></svg>',
    upload:'<svg viewBox="0 0 24 24" fill="none"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    file:  '<svg viewBox="0 0 24 24" fill="none"><path d="M14 3v5h5" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M19 8v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    x:     '<svg viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  /* =========================================================================
     Screen visibility, numbering & time estimates
     ====================================================================== */
  const isVisible = s => {
    if (s.type === 'files' && !CONFIG.allowUploads) return false;
    return !s.showIf || !!s.showIf(state.answers);
  };
  const isQuestion = s => PROSE_TYPES.indexOf(s.type) !== -1;

  /** Every screen currently reachable, in order. */
  const visibleScreens = () => SCREENS.filter(isVisible);

  /** Every reachable *question* — this is the "Y" in "Question X sur Y". */
  const visibleQuestions = () => visibleScreens().filter(isQuestion);

  /** 1-based position of the current (or next upcoming) question. */
  function questionPosition() {
    const qs = visibleQuestions();
    const current = SCREENS[state.i];
    if (isQuestion(current)) return qs.indexOf(current) + 1;
    // On a statement/welcome screen, report the question that comes next.
    for (let j = state.i + 1; j < SCREENS.length; j++) {
      if (isVisible(SCREENS[j]) && isQuestion(SCREENS[j])) return qs.indexOf(SCREENS[j]) + 1;
    }
    return qs.length;
  }

  /**
   * Screen weights are minutes for someone who answers fully. PACE turns
   * them into a realistic estimate for someone typing on a phone. Raise it
   * towards 1 for a more cautious estimate.
   */
  const PACE = 0.85;

  /** Minutes of work still ahead, from the current screen onwards. */
  function minutesLeft() {
    let m = 0;
    const start = isQuestion(SCREENS[state.i]) ? state.i + 1 : state.i;
    for (let j = start; j < SCREENS.length; j++) {
      const s = SCREENS[j];
      if (isVisible(s) && isQuestion(s)) m += (s.weight || 0.5);
    }
    return Math.max(1, Math.round(m * PACE));
  }

  function totalMinutes() {
    return Math.round(visibleQuestions().reduce((m, s) => m + (s.weight || 0.5), 0) * PACE);
  }

  /* =========================================================================
     Persistence — localStorage autosave
     ====================================================================== */
  const flashSaved = debounce(() => {
    dom.saved.classList.add('is-visible');
    setTimeout(() => dom.saved.classList.remove('is-visible'), 1600);
  }, 120);

  function writeSave() {
    if (state.sent) return false;
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify({
        v: 1, i: state.i, answers: state.answers, nudged: state.nudged, at: Date.now()
      }));
      state.saveFailed = false;
    } catch (_) {
      state.saveFailed = true;   // storage blocked or full: we must not promise it is saved
    }
    return !state.saveFailed;
  }

  const save = debounce(() => { if (writeSave()) flashSaved(); }, 350);

  // Switching to WhatsApp or closing the tab must not lose the last few
  // keystrokes still waiting in the debounce.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') writeSave(); });
  window.addEventListener('pagehide', writeSave);

  function loadSaved() {
    try {
      const raw = localStorage.getItem(CONFIG.storageKey);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.answers || !Object.keys(data.answers).length) return null;
      return data;
    } catch (_) { return null; }
  }

  const clearSaved = () => { try { localStorage.removeItem(CONFIG.storageKey); } catch (_) {} };

  /* After sending, remember when, so reopening the link from WhatsApp says
     "already sent" instead of looking as if her answers were lost. */
  const SENT_KEY = CONFIG.storageKey + '.sent';
  const markSent = () => { try { localStorage.setItem(SENT_KEY, String(Date.now())); } catch (_) {} };
  const sentAt = () => { try { return Number(localStorage.getItem(SENT_KEY)) || 0; } catch (_) { return 0; } };

  const DEVICE = IS_HOVER ? 'cet ordinateur' : 'ce téléphone';

  function timeAgo(ts) {
    const mins = Math.round((Date.now() - ts) / 60000);
    if (mins < 1) return 'à l’instant';
    if (mins < 60) return 'il y a ' + plural(mins, 'minute', 'minutes');
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return 'il y a ' + plural(hrs, 'heure', 'heures');
    const days = Math.round(hrs / 24);
    return 'il y a ' + plural(days, 'jour', 'jours');
  }

  /* =========================================================================
     Chrome — progress rail, meta, navbar
     ====================================================================== */
  function updateChrome() {
    const screen = SCREENS[state.i];
    if (!screen) return;               // past the end: the success screen owns the chrome
    const qs = visibleQuestions();
    const pos = questionPosition();
    const isIntro = screen.type === 'welcome';
    const isEnd = screen.type === 'submit' || screen.type === 'success';

    // Progress: welcome = 0%, submit = 100%
    const pct = isIntro ? 0 : isEnd ? 100 : Math.round(((pos - 1) / qs.length) * 100);
    dom.progressFill.style.width = pct + '%';
    dom.progressBar.setAttribute('aria-valuenow', String(pct));

    // Meta
    if (isIntro || screen.type === 'success') {
      dom.meta.hidden = true;
    } else {
      dom.meta.hidden = false;
      dom.metaSection.textContent = screen.section || 'Dernière étape';
      if (isEnd) {
        dom.metaCount.textContent = 'Tout est prêt';
        dom.metaTime.textContent = 'Il ne reste qu’à envoyer';
      } else {
        const remaining = qs.length - pos;
        dom.metaCount.textContent = 'Question ' + pos + ' sur ' + qs.length;
        dom.metaTime.textContent = remaining > 0
          ? 'environ ' + minutesLeft() + ' min restantes'
          : 'Dernière question';
      }
    }

    // Navbar
    dom.navbar.hidden = screen.type === 'welcome' || screen.type === 'success';
    dom.navbar.dataset.first = String(firstVisibleIndex() === state.i);
    dom.stage.dataset.nav = dom.navbar.hidden ? 'off' : 'on';
    refreshNext();

    // Tell the truth about the keyboard: inside a textarea, Enter is a newline.
    dom.kbdHint.hidden = screen.type === 'files';
    dom.kbdHint.innerHTML = screen.type === 'longtext'
      ? '<kbd>' + MOD_KEY + '</kbd> + <kbd>Entrée</kbd> pour continuer'
      : 'Appuie sur <kbd>Entrée</kbd> pour continuer';
  }

  /** "Passer" while a question is blank, so skipping is obviously allowed. */
  function nextLabel(screen) {
    if (screen.type === 'submit') return 'Envoyer mes réponses';
    if (screen.type === 'statement') return 'Continuer';
    if (isQuestion(screen) && !answered(screen)) return 'Passer';
    return isLastQuestion() ? 'Terminer' : 'Continuer';
  }

  function refreshNext() {
    const screen = SCREENS[state.i];
    if (screen) dom.btnNextLabel.textContent = nextLabel(screen);
  }

  const firstVisibleIndex = () => SCREENS.findIndex(isVisible);

  function isLastQuestion() {
    const qs = visibleQuestions();
    return qs.length > 0 && qs[qs.length - 1] === SCREENS[state.i];
  }

  /* =========================================================================
     Rendering
     ====================================================================== */
  let seq = 0; // stagger counter, reset per screen

  /** Append a child and give it its animation delay slot. */
  function add(parent, node) {
    node.style.setProperty('--i', seq++);
    parent.appendChild(node);
    return node;
  }

  function render(reverse) {
    const screen = SCREENS[state.i];
    // A screen still fading out from a quick earlier tap goes at once, so the
    // one that fades out now is always the screen that was showing.
    dom.stage.querySelectorAll('.screen--out').forEach(n => n.remove());
    const old = dom.stage.querySelector('.screen');

    if (old) {
      old.classList.remove('screen--in');
      old.classList.add('screen--out');
      if (reverse) old.classList.add('is-reverse');
      setTimeout(() => old.remove(), 280);
    }

    seq = 0;
    const node = el('div', 'screen screen--in' + (reverse ? ' is-reverse' : ''));
    node.dataset.type = screen.type;
    if (screen.id) node.dataset.id = screen.id;

    const builders = {
      welcome: buildWelcome,
      statement: buildStatement,
      submit: buildSubmit
    };
    (builders[screen.type] || buildQuestion)(node, screen);

    dom.stage.appendChild(node);
    updateChrome();
    focusFirst(node);
    window.scrollTo(0, 0);
  }

  /** Move focus somewhere useful without ambushing mobile users with a keyboard. */
  function focusFirst(node) {
    if (!IS_HOVER) { dom.stage.focus({ preventScroll: true }); return; }
    const target = node.querySelector('input:not([type=radio]):not([type=checkbox]):not([type=file]), textarea');
    if (target) target.focus({ preventScroll: true });
    else dom.stage.focus({ preventScroll: true });
  }

  const arrow = '<svg viewBox="0 0 24 24" fill="none"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function ctaButton(label) {
    const cta = el('button', 'btn btn--primary btn--lg');
    cta.type = 'button';
    cta.innerHTML = '<span>' + escapeHtml(label) + '</span>' + arrow;
    cta.addEventListener('click', () => next());
    return cta;
  }

  /* ---------------------------------------------------------------- welcome */
  function buildWelcome(node, s) {
    if (s.eyebrow) add(node, el('span', 'eyebrow', escapeHtml(s.eyebrow)));
    add(node, el('h1', 'welcome__title', fr(s.title)));

    const already = sentAt();
    if (already) {
      const d = new Date(already);
      const when = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ' à ' +
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const box = el('div', 'welcome__sent');
      box.setAttribute('role', 'status');
      box.innerHTML = icon.check + '<span>' + fr('<strong>Tu as déjà envoyé tes réponses</strong>, le ' + when +
        '. Merci ! Pas besoin de recommencer. Si tu veux changer quelque chose, écris-moi sur WhatsApp.') + '</span>';
      add(node, box);
    }

    (s.body || []).forEach(p => add(node, el('p', 'welcome__lead', fr(escapeHtml(p)))));

    if (s.influences && s.influences.length) {
      const box = el('div', 'influences');
      box.appendChild(el('p', 'influences__title', escapeHtml(s.influencesTitle || '')));
      const ul = el('ul', 'influences__grid');
      s.influences.forEach(item => {
        const li = el('li');
        li.innerHTML = icon.tick + '<span>' + escapeHtml(item) + '</span>';
        ul.appendChild(li);
      });
      box.appendChild(ul);
      add(node, box);
    }

    (s.closing || []).forEach(p => add(node, el('p', 'welcome__lead', fr(escapeHtml(p)))));

    if (s.tip) {
      const tip = el('p', 'q-help welcome__tip');
      tip.innerHTML = '<span class="welcome__tip-icon" aria-hidden="true">' + icon.mic + '</span><span>' + fr(escapeHtml(s.tip)) + '</span>';
      add(node, tip);
    }

    const mins = totalMinutes();
    const facts = el('div', 'welcome__facts');
    facts.innerHTML =
      '<span class="fact">' + icon.clock + '<span>Environ <strong>' + mins + ' à ' + (mins + 5) + ' minutes</strong></span></span>' +
      '<span class="fact">' + icon.list + '<span><strong>Surtout des réponses à cocher</strong></span></span>' +
      '<span class="fact">' + icon.lock + '<span>S’enregistre au fur et à mesure</span></span>';
    add(node, facts);

    add(node, ctaButton(already ? 'Répondre à nouveau' : (s.cta || 'Commencer')));
  }

  /* -------------------------------------------------------------- statement */
  function buildStatement(node, s) {
    node.classList.add('statement');
    if (s.eyebrow) add(node, el('span', 'eyebrow', fr(escapeHtml(s.eyebrow))));
    add(node, el('h2', 'statement__title', fr(s.title)));
    add(node, el('p', 'statement__body', fr(escapeHtml(s.body))));
    add(node, ctaButton('Continuer'));
  }

  /* ----------------------------------------------------------------- submit */
  function buildSubmit(node, s) {
    const qs = visibleQuestions();
    const count = qs.filter(answered).length;

    add(node, el('span', 'eyebrow', 'Dernière étape'));
    add(node, el('h2', 'statement__title', fr(s.title)));
    add(node, el('p', 'statement__body', fr(escapeHtml(s.body))));

    const facts = el('div', 'welcome__facts');
    facts.innerHTML =
      '<span class="fact">' + icon.check + '<span>Tu as répondu à <strong>' + plural(count, 'question', 'questions') + ' sur ' + qs.length + '</strong></span></span>' +
      (state.files.length ? '<span class="fact">' + icon.file + '<span><strong>' + plural(state.files.length, 'fichier', 'fichiers') + '</strong> joints</span></span>' : '');
    add(node, facts);

    add(node, el('p', 'submit-note', fr(escapeHtml(s.note))));

    if (count < qs.length) {
      const left = qs.length - count;
      add(node, el('div', 'submit-warn', fr(
        'Tu as laissé ' + plural(left, 'question', 'questions') + ' sans réponse. Ce n’est pas grave ! ' +
        'Si l’une d’elles te semble importante, tu peux revenir en arrière.')));
    }
  }

  /* -------------------------------------------------------------- questions */
  function buildQuestion(node, s) {
    if (s.section) add(node, el('span', 'eyebrow', escapeHtml(s.section)));
    add(node, el('h2', 'q-title', fr(s.title)));
    if (s.desc) add(node, el('p', 'q-desc', fr(s.desc)));
    if (s.help) {
      const h = el('p', 'q-help');
      h.innerHTML = '<span>' + fr(s.help) + '</span>';
      add(node, h);
    }

    const field = el('div', 'field');
    add(node, field);

    const fieldBuilders = {
      text: fieldText,
      longtext: fieldLongtext,
      choice: fieldChoice,
      multi: fieldMulti,
      group: fieldGroup,
      files: fieldFiles
    };
    fieldBuilders[s.type](field, s);
  }

  /* ------------------------------------------------------------ field: text */
  function fieldText(field, s) {
    field.classList.add('field--line');
    const input = el('input', 'input-line');
    input.type = s.inputType || 'text';
    input.id = s.id;
    input.value = state.answers[s.id] || '';
    input.placeholder = s.placeholder || '';
    input.setAttribute('aria-label', stripTags(s.title));
    if (s.autocomplete) input.autocomplete = s.autocomplete;
    if (s.maxChars) input.maxLength = s.maxChars;
    field.appendChild(input);

    if (s.maxChars) {
      const foot = el('div', 'field-foot');
      const counter = el('span', 'counter');
      foot.appendChild(el('span', '', ''));
      foot.appendChild(counter);
      field.appendChild(foot);
      const paint = () => {
        const n = input.value.length;
        counter.textContent = n + ' / ' + s.maxChars;
        counter.classList.toggle('is-good', n > 20 && n <= s.maxChars);
      };
      paint();
      input.addEventListener('input', paint);
    }

    input.addEventListener('input', () => {
      state.answers[s.id] = input.value;
      clearNote(field);
      save();
    });
  }

  /* -------------------------------------------------------- field: longtext */
  function fieldLongtext(field, s) {
    const area = el('textarea', 'input-area');
    area.id = s.id;
    area.rows = 4;
    area.value = state.answers[s.id] || '';
    area.placeholder = s.placeholder || '';
    area.setAttribute('aria-label', stripTags(s.title));
    field.appendChild(area);

    // A word counter only where a length is suggested; elsewhere it reads as pressure.
    let paint = () => {};
    if (s.recommend || s.minWords) {
      const foot = el('div', 'field-foot');
      const left = el('span', '', s.recommend ? fr('Conseillé : ' + s.recommend[0] + ' à ' + s.recommend[1] + ' mots') : '');
      const counter = el('span', 'counter');
      foot.appendChild(left);
      foot.appendChild(counter);
      field.appendChild(foot);
      paint = () => {
        const n = words(area.value);
        counter.textContent = plural(n, 'mot', 'mots');
        if (s.recommend) {
          counter.classList.toggle('is-good', n >= s.recommend[0] && n <= s.recommend[1]);
          counter.classList.toggle('is-over', n > s.recommend[1] * 1.6);
        } else {
          counter.classList.toggle('is-good', n >= (s.minWords || 15));
        }
      };
    }

    const grow = () => {
      area.style.height = 'auto';
      area.style.height = area.scrollHeight + 'px';
    };

    area.addEventListener('input', () => {
      state.answers[s.id] = area.value;
      grow(); paint(); clearNote(field); save();
    });

    paint();
    requestAnimationFrame(grow);
  }

  /* ---------------------------------------------------------- field: choice */
  function fieldChoice(field, s) {
    const wrap = el('div', 'choices');
    wrap.setAttribute('role', 'radiogroup');
    wrap.setAttribute('aria-label', stripTags(s.title));

    normaliseOptions(s.options).forEach((opt, n) => {
      const id = s.id + '__' + n;
      const item = el('div', 'choice');

      const input = el('input');
      input.type = 'radio';
      input.name = s.id;
      input.id = id;
      input.value = opt.value;
      input.checked = state.answers[s.id] === opt.value;

      const label = el('label');
      label.setAttribute('for', id);
      label.innerHTML =
        '<span class="choice__key" aria-hidden="true">' + String.fromCharCode(65 + n) + '</span>' +
        '<span class="choice__text"><span class="choice__label">' + fr(escapeHtml(opt.label)) + '</span>' +
        (opt.hint ? '<span class="choice__hint">' + fr(escapeHtml(opt.hint)) + '</span>' : '') + '</span>' +
        '<span class="choice__tick" aria-hidden="true">' + icon.check + '</span>';

      input.addEventListener('change', () => {
        state.answers[s.id] = opt.value;
        clearNote(field);
        save();
        // A single choice needs no confirmation — move on, gently.
        clearTimeout(autoAdvanceTimer);
        autoAdvanceTimer = setTimeout(() => {
          if (SCREENS[state.i] === s) next();
        }, CONFIG.autoAdvanceDelay);
      });

      item.appendChild(input);
      item.appendChild(label);
      wrap.appendChild(item);
    });

    field.appendChild(wrap);
  }
  let autoAdvanceTimer = null;

  /* ----------------------------------------------------------- field: multi */
  /* Pills by default; variant 'list' draws stacked cards for long options.
     Options in `exclusive` ("Non, jamais", "Rien"…) untick everything else. */
  function fieldMulti(field, s) {
    const chosen = Array.isArray(state.answers[s.id]) ? state.answers[s.id].slice() : [];
    const asList = s.variant === 'list';
    const exclusive = s.exclusive || [];
    const wrap = el('div', asList ? 'choices' : 'chips');
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', stripTags(s.title));

    const options = s.options.slice();
    if (s.allowOther) options.push(OTHER);

    options.forEach((label, n) => {
      const id = s.id + '__' + n;
      const item = el('div', asList ? 'choice choice--multi' : 'chip');

      const input = el('input');
      input.type = 'checkbox';
      input.id = id;
      input.value = label;
      input.checked = chosen.indexOf(label) !== -1;

      const lab = el('label');
      lab.setAttribute('for', id);
      lab.innerHTML = asList
        ? '<span class="choice__key" aria-hidden="true">' + String.fromCharCode(65 + n) + '</span>' +
          '<span class="choice__text"><span class="choice__label">' + fr(escapeHtml(label)) + '</span></span>' +
          '<span class="choice__tick" aria-hidden="true">' + icon.check + '</span>'
        : '<span class="chip__dot" aria-hidden="true">' + icon.tick + '</span><span>' + fr(escapeHtml(label)) + '</span>';

      input.addEventListener('change', () => {
        let list = Array.isArray(state.answers[s.id]) ? state.answers[s.id].slice() : [];
        if (input.checked) {
          if (exclusive.indexOf(label) !== -1) list = [];                 // "none of these" clears the rest
          else list = list.filter(v => exclusive.indexOf(v) === -1);       // a real answer clears "none"
          if (list.indexOf(label) === -1) list.push(label);
        } else {
          list = list.filter(v => v !== label);
        }
        state.answers[s.id] = list;
        wrap.querySelectorAll('input[type=checkbox]').forEach(box => { box.checked = list.indexOf(box.value) !== -1; });
        clearNote(field);
        if (s.allowOther) toggleOther(field, s, list.indexOf(OTHER) !== -1);
        save();
      });

      item.appendChild(input);
      item.appendChild(lab);
      wrap.appendChild(item);
    });

    field.appendChild(wrap);
    if (s.allowOther) toggleOther(field, s, chosen.indexOf(OTHER) !== -1);
  }

  /** The free-text box that unfurls when "Autre" is picked. */
  function toggleOther(field, s, show) {
    const existing = field.querySelector('.other-field');
    if (!show) { if (existing) existing.remove(); return; }
    if (existing) return;

    const box = el('div', 'other-field field--line');
    const input = el('input', 'input-line');
    input.type = 'text';
    input.placeholder = 'Précise…';
    input.setAttribute('aria-label', 'Autre : précise');
    input.value = state.answers[s.id + '_other'] || '';
    input.addEventListener('input', () => {
      state.answers[s.id + '_other'] = input.value;
      save();
    });
    box.appendChild(input);
    field.appendChild(box);
    if (IS_HOVER) input.focus();
  }

  /* ----------------------------------------------------------- field: group */
  function fieldGroup(field, s) {
    const stored = state.answers[s.id] && typeof state.answers[s.id] === 'object' ? state.answers[s.id] : {};
    state.answers[s.id] = stored;

    const allUrls = s.fields.every(f => f.type === 'url');
    const wrap = el('div', 'group' + (allUrls ? ' group--split' : ''));

    s.fields.forEach(f => {
      if (f.type === 'choice') {
        const block = el('div', 'group__block');
        block.appendChild(el('p', 'group__legend', fr(escapeHtml(f.label))));
        const chips = el('div', 'chips');
        chips.setAttribute('role', 'radiogroup');
        chips.setAttribute('aria-label', f.label);

        f.options.forEach((opt, n) => {
          const id = s.id + '_' + f.id + '__' + n;
          const item = el('div', 'chip');
          const input = el('input');
          input.type = 'radio';
          input.name = s.id + '_' + f.id;
          input.id = id;
          input.checked = stored[f.id] === opt;
          const lab = el('label');
          lab.setAttribute('for', id);
          lab.innerHTML = '<span class="chip__dot" aria-hidden="true">' + icon.tick + '</span><span>' + fr(escapeHtml(opt)) + '</span>';
          input.addEventListener('change', () => { stored[f.id] = opt; save(); });
          item.appendChild(input);
          item.appendChild(lab);
          chips.appendChild(item);
        });

        block.appendChild(chips);
        wrap.appendChild(block);
        return;
      }

      // Floating-label text / url / textarea
      const box = el('div', 'float');
      const isArea = f.type === 'longtext';
      const input = el(isArea ? 'textarea' : 'input');
      if (!isArea) input.type = f.type === 'url' ? 'url' : 'text';
      input.id = s.id + '_' + f.id;
      input.placeholder = f.placeholder || ' ';
      input.value = stored[f.id] || '';

      const label = el('label', 'float__label', fr(escapeHtml(f.label)));
      label.setAttribute('for', input.id);

      const grow = () => { if (isArea) { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; } };
      input.addEventListener('input', () => { stored[f.id] = input.value; grow(); save(); });

      box.appendChild(input);
      box.appendChild(label);
      wrap.appendChild(box);
      if (isArea) { box.style.gridColumn = '1 / -1'; requestAnimationFrame(grow); }
    });

    field.appendChild(wrap);
  }

  /* ----------------------------------------------------------- field: files */
  function fieldFiles(field, s) {
    const drop = el('div', 'drop');
    drop.innerHTML =
      '<span class="drop__icon" aria-hidden="true">' + icon.upload + '</span>' +
      '<span class="drop__title">Glisse tes fichiers ici, ou touche pour choisir</span>' +
      '<span class="drop__sub">Photos, PDF, documents — jusqu’à ' + CONFIG.maxUploadMB + ' Mo chacun</span>';

    const input = el('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('aria-label', 'Ajouter des fichiers');
    drop.appendChild(input);
    field.appendChild(drop);

    const list = el('div', 'filelist');
    field.appendChild(list);

    const paint = () => {
      list.innerHTML = '';
      state.files.forEach((file, n) => {
        const row = el('div', 'fileitem');
        row.innerHTML =
          '<span class="fileitem__icon" aria-hidden="true">' + icon.file + '</span>' +
          '<span class="fileitem__meta"><span class="fileitem__name">' + escapeHtml(file.name) + '</span>' +
          '<span class="fileitem__size">' + bytes(file.size) + '</span></span>';
        const x = el('button', 'fileitem__x', icon.x);
        x.type = 'button';
        x.setAttribute('aria-label', 'Retirer ' + file.name);
        x.addEventListener('click', () => { state.files.splice(n, 1); paint(); });
        row.appendChild(x);
        list.appendChild(row);
      });
      if (state.files.length) {
        list.appendChild(el('p', 'submit-note', 'Les fichiers restent seulement dans cet onglet. Si tu le fermes avant d’envoyer, il faudra les ajouter à nouveau.'));
      }
    };

    const accept = files => {
      const rejected = [];
      Array.from(files).forEach(f => {
        if (f.size > CONFIG.maxUploadMB * 1048576) { rejected.push(f.name); return; }
        if (!state.files.some(x => x.name === f.name && x.size === f.size)) state.files.push(f);
      });
      paint();
      if (rejected.length) {
        note(field, '<strong>' + escapeHtml(rejected.join(', ')) + '</strong> ' +
          (rejected.length === 1 ? 'dépasse' : 'dépassent') + ' ' + CONFIG.maxUploadMB +
          ' Mo. Envoie-' + (rejected.length === 1 ? 'le' : 'les') + '-moi sur WhatsApp.');
      }
    };

    input.addEventListener('change', () => { accept(input.files); input.value = ''; });

    ['dragenter', 'dragover'].forEach(e =>
      drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach(e =>
      drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', ev => { if (ev.dataTransfer) accept(ev.dataTransfer.files); });

    paint();
  }

  function normaliseOptions(options) {
    return options.map(o => (typeof o === 'string' ? { value: o, label: o } : o));
  }

  /* =========================================================================
     Gentle validation
     ====================================================================== */
  function note(field, html) {
    clearNote(field);
    const n = el('div', 'field-note');
    n.setAttribute('role', 'status');
    n.innerHTML = icon.info + '<span>' + fr(html) + '</span>';
    field.appendChild(n);
  }

  function clearNote(field) {
    const n = field.querySelector('.field-note');
    if (n) n.remove();
  }

  const hasAnswer = id => {
    const v = state.answers[id];
    if (v == null) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') return Object.values(v).some(x => String(x || '').trim());
    return String(v).trim().length > 0;
  };

  const answered = s => (s.type === 'files' ? state.files.length > 0 : hasAnswer(s.id));

  /**
   * Returns true if we may advance.
   * Required fields hold the line once. Short answers are nudged once,
   * then respected — we encourage, we never trap.
   */
  function validate(s) {
    if (!isQuestion(s)) return true;
    if (s.type === 'files' || s.type === 'group') return true;

    const node = dom.stage.querySelector('.screen');
    const field = node && node.querySelector('.field');
    if (!field) return true;

    const value = state.answers[s.id];
    const filled = hasAnswer(s.id);

    // 1. Required
    if (s.required && !filled) {
      note(field, s.type === 'multi'
        ? 'Choisis au moins une réponse, s’il te plaît.'
        : 'J’ai besoin de cette réponse pour continuer.');
      focusField(field);
      return false;
    }

    // 2. An e-mail address must be usable
    if (s.inputType === 'email' && filled && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value).trim())) {
      note(field, 'Cette adresse e-mail ne semble pas complète. Tu peux vérifier ?');
      focusField(field);
      return false;
    }

    // 3. Soft nudge on thin answers — once, then we trust them
    if (s.minWords && filled && words(value) < s.minWords && !state.nudged[s.id]) {
      state.nudged[s.id] = true;
      save();
      note(field, 'Ta réponse est un peu courte. Tu veux ajouter un détail ? Sinon, appuie à nouveau sur <strong>Continuer</strong>.');
      focusField(field);
      return false;
    }

    return true;
  }

  function focusField(field) {
    const t = field.querySelector('input:not([type=radio]):not([type=checkbox]), textarea');
    if (t) t.focus({ preventScroll: true });
  }

  /* =========================================================================
     Navigation
     ====================================================================== */
  function next() {
    clearTimeout(autoAdvanceTimer);
    const current = SCREENS[state.i];
    if (!current) return;

    if (current.type === 'submit') { submit(); return; }
    if (!validate(current)) return;

    for (let j = state.i + 1; j < SCREENS.length; j++) {
      if (isVisible(SCREENS[j])) {
        state.i = j;
        save();
        render(false);
        return;
      }
    }
  }

  function back() {
    clearTimeout(autoAdvanceTimer);
    for (let j = state.i - 1; j >= 0; j--) {
      if (isVisible(SCREENS[j])) {
        state.i = j;
        save();
        render(true);
        return;
      }
    }
  }

  dom.btnNext.addEventListener('click', () => next());
  dom.btnBack.addEventListener('click', () => back());

  // Answer handlers run first, then these: keep "Passer"/"Continuer" honest.
  dom.stage.addEventListener('input', refreshNext);
  dom.stage.addEventListener('change', refreshNext);

  /* Keyboard: Enter advances; textareas keep Enter for newlines. */
  document.addEventListener('keydown', e => {
    if (state.sent || state.sending || !dom.resume.hidden || !dom.sending.hidden) return;

    const t = e.target;
    const isArea = t && t.tagName === 'TEXTAREA';
    const isButton = t && t.tagName === 'BUTTON';

    if (e.key === 'Enter') {
      if (isButton) return;                            // let the button do its job
      if (isArea && !(e.metaKey || e.ctrlKey)) return; // newline
      e.preventDefault();
      next();
      return;
    }

    // Alt + arrows step through the questionnaire from anywhere
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); next(); }
  });

  /* =========================================================================
     Submission
     ====================================================================== */

  /** The answers in order, as readable rows. Shared by the e-mail and the
      WhatsApp copy, so both always say the same thing. */
  function collectAnswers() {
    const rows = [];
    let n = 0;
    visibleQuestions().forEach(s => {
      n++;
      const num = s.num || String(n).padStart(2, '0');
      const base = { num: num, section: s.section || '', question: stripTags(s.title) };

      if (s.type === 'files') {
        rows.push(Object.assign({}, base, { value: state.files.length ? state.files.map(f => f.name).join(', ') : NO_ANSWER }));
        return;
      }

      if (s.type === 'group') {
        const g = state.answers[s.id] || {};
        const parts = s.fields
          .map(f => ({ sub: stripTags(f.label), value: String(g[f.id] || '').trim() }))
          .filter(p => p.value);
        if (!parts.length) rows.push(Object.assign({}, base, { value: NO_ANSWER }));
        parts.forEach(p => rows.push(Object.assign({}, base, p)));
        return;
      }

      let v = state.answers[s.id];
      if (Array.isArray(v)) {
        v = v.slice();
        const other = String(state.answers[s.id + '_other'] || '').trim();
        const at = v.indexOf(OTHER);
        if (at !== -1) v[at] = other ? OTHER + ' : ' + other : OTHER;
        v = v.join(', ');
      }
      rows.push(Object.assign({}, base, { value: String(v == null ? '' : v).trim() || NO_ANSWER }));
    });
    return rows;
  }

  /** Turn the answers into a readable, ordered payload for the inbox. */
  function buildPayload() {
    const fd = new FormData();
    fd.append('_subject', CONFIG.emailSubject);
    collectAnswers().forEach(r => {
      const key = r.num + '. [' + r.section + '] ' + r.question + (r.sub ? ' → ' + r.sub : '');
      fd.append(key, r.value);
    });
    state.files.forEach(f => fd.append('attachment', f, f.name));
    fd.append('Envoyé le', new Date().toLocaleString('fr-FR') + ' · ' + visibleQuestions().length + ' questions affichées');
    return fd;
  }

  /** Plain text for WhatsApp, used when sending fails. */
  function answersAsText() {
    const lines = ['Mes réponses au questionnaire OrderBloom', ''];
    collectAnswers().forEach(r => {
      lines.push(r.num + '. ' + r.question + (r.sub ? ' (' + r.sub + ')' : ''));
      lines.push('→ ' + r.value);
      lines.push('');
    });
    return lines.join('\n');
  }

  async function submit() {
    if (dom.gotcha.value) return;         // a bot filled the honeypot
    if (state.sent || state.sending) return;
    state.sending = true;
    writeSave();   // whatever happens next, the answers are on the device first

    dom.sending.hidden = false;
    dom.sendingLabel.textContent = state.files.length ? 'Envoi de tes fichiers…' : 'Envoi de tes réponses…';

    const payload = buildPayload();
    const configured = CONFIG.formspreeEndpoint && !/YOUR_FORM_ID/.test(CONFIG.formspreeEndpoint);

    try {
      if (!configured) {
        // Endpoint not yet set: run through the flow without pretending to send.
        console.warn('[OrderBloom] Formspree endpoint is not configured. Set CONFIG.formspreeEndpoint in assets/js/config.js.');
        console.info('[OrderBloom] Payload that would have been sent:', Object.fromEntries(payload.entries()));
        await sleep(1400);
        finish(true);
        return;
      }

      let res;
      try {
        res = await fetch(CONFIG.formspreeEndpoint, {
          method: 'POST',
          body: payload,
          headers: { Accept: 'application/json' }
        });
      } catch (_) {
        throw new Error('pas de connexion internet');   // fetch only rejects on network failure
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data.errors ? data.errors.map(e => e.message).join(', ') : 'le serveur a répondu ' + res.status;
        throw new Error(msg);
      }

      finish(false);
    } catch (err) {
      dom.sending.hidden = true;
      showSendError(err);
    } finally {
      state.sending = false;
    }
  }

  /** Nothing is lost on failure: say so, and offer a WhatsApp route. */
  function showSendError(err) {
    const screen = dom.stage.querySelector('.screen--in') || dom.stage.querySelector('.screen');
    if (!screen) return;
    const existing = screen.querySelector('.submit-warn.is-error');
    if (existing) existing.remove();

    const box = el('div', 'submit-warn is-error');
    box.setAttribute('role', 'alert');
    const kept = state.saveFailed
      ? 'Ne ferme pas cette page : tes réponses sont encore là.'
      : 'Rien n’est perdu : tout est enregistré sur ' + DEVICE + '.';
    box.innerHTML = fr(
      '<p>Tes réponses ne sont pas parties (<strong>' + escapeHtml(err.message) + '</strong>). ' + kept + '</p>' +
      '<p>Réessaie dans un moment avec <strong>Envoyer mes réponses</strong>, ou copie tes réponses et envoie-les-moi sur WhatsApp.</p>');

    const btn = el('button', 'btn btn--soft');
    btn.type = 'button';
    btn.innerHTML = icon.copy + '<span>Copier mes réponses</span>';
    btn.addEventListener('click', async () => {
      const text = answersAsText();
      if (await copyText(text)) {
        btn.querySelector('span').textContent = 'Copié ! Colle-les dans WhatsApp';
        btn.classList.add('is-done');
      } else {
        showManualCopy(box, text);
      }
    });
    box.appendChild(btn);
    screen.appendChild(box);

    // On a small phone the box can land below the fold, behind the bottom bar.
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* blocked: try the old way */ }
    try {
      const ta = el('textarea', 'copy-buffer');
      ta.value = text;
      ta.setAttribute('readonly', '');
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  /** Last resort: show the text so it can be copied by hand. */
  function showManualCopy(box, text) {
    if (box.querySelector('.copy-manual')) return;
    box.appendChild(el('p', '', fr('La copie automatique ne marche pas ici. Appuie longuement dans le cadre, choisis « Tout sélectionner », puis « Copier ».')));
    const ta = el('textarea', 'input-area copy-manual');
    ta.readOnly = true;
    ta.value = text;
    box.appendChild(ta);
  }

  function finish(dryRun) {
    state.sent = true;
    clearSaved();
    if (!dryRun) markSent();
    dom.sending.hidden = true;
    renderSuccess(dryRun);
  }

  /* -------------------------------------------------------------- success */
  function renderSuccess(dryRun) {
    const copy = (SCREENS.find(s => s.type === 'submit') || {}).success || {};
    state.i = SCREENS.length; // past the end
    dom.stage.querySelectorAll('.screen').forEach(n => n.remove());

    seq = 0;
    const node = el('div', 'screen screen--in success');
    node.dataset.type = 'success';

    const seal = el('div', 'success__seal');
    seal.innerHTML = '<svg viewBox="0 0 100 100" fill="none" aria-hidden="true">' +
      '<circle cx="50" cy="50" r="42" stroke="currentColor" stroke-width="3.5"/>' +
      '<path d="M32 51.5 44 63l25-26" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    add(node, seal);

    add(node, el('h1', 'success__title', fr(escapeHtml(copy.title || 'Merci !'))));
    (copy.body || ['J’ai bien reçu tes réponses.']).forEach(p => add(node, el('p', 'success__body', fr(escapeHtml(p)))));

    const meta = el('div', 'success__meta');
    meta.innerHTML = escapeHtml(copy.meta || '') +
      (dryRun ? '<br><br><strong>Developer note:</strong> no Formspree endpoint is configured, so nothing was sent. Set it in <code>assets/js/config.js</code>.' : '');
    add(node, meta);

    dom.stage.appendChild(node);
    dom.progressFill.style.width = '100%';
    dom.progressBar.setAttribute('aria-valuenow', '100');
    dom.navbar.hidden = true;
    dom.meta.hidden = true;
    dom.stage.dataset.nav = 'off';
    dom.stage.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  /* =========================================================================
     Resume dialog
     ====================================================================== */
  function offerResume(data) {
    const restore = () => {
      state.answers = data.answers || {};
      state.nudged = data.nudged || {};
      state.i = Math.min(data.i || 0, SCREENS.length - 1);
      while (state.i > 0 && !isVisible(SCREENS[state.i])) state.i--;
    };

    // Describe where they were, using the restored answers for conditionals.
    const snapshot = { answers: state.answers, i: state.i };
    restore();
    const screen = SCREENS[state.i];
    dom.resumeSpot.textContent = isQuestion(screen)
      ? 'la question ' + questionPosition() + ' sur ' + visibleQuestions().length
      : screen.type === 'submit' ? 'l’envoi de tes réponses'
      : screen.section ? fr('la partie « ' + screen.section + ' »')
      : 'l’introduction';
    dom.resumeWhen.textContent = timeAgo(data.at || Date.now());

    // Roll back until they choose.
    state.answers = snapshot.answers;
    state.i = snapshot.i;

    dom.resume.hidden = false;
    dom.btnResume.focus();

    dom.btnResume.addEventListener('click', () => {
      restore();
      dom.resume.hidden = true;
      render(false);
    }, { once: true });

    dom.btnRestart.addEventListener('click', () => {
      clearSaved();
      dom.resume.hidden = true;
      render(false);
    }, { once: true });
  }

  /* =========================================================================
     Boot
     ====================================================================== */
  function init() {
    if (!Array.isArray(SCREENS) || !SCREENS.length) return;

    // Warn the developer early, in the console only — never the respondent.
    if (/YOUR_FORM_ID/.test(CONFIG.formspreeEndpoint)) {
      console.warn('[OrderBloom] Add your Formspree endpoint to assets/js/config.js before going live.');
    }

    const saved = loadSaved();
    render(false);
    if (saved) offerResume(saved);

    // Answers are saved as she goes, so leaving is safe and needs no warning
    // (the browser's "changes may not be saved" would be untrue). Warn only
    // when this browser cannot save, or files would be lost.
    window.addEventListener('beforeunload', e => {
      if (state.sent || !Object.keys(state.answers).length) return;
      if (writeSave() && !state.files.length) return;
      e.preventDefault();
      e.returnValue = '';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
