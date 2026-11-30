#!/usr/bin/env node
/* ============================================================================
   End-to-end check of the questionnaire in headless Google Chrome.
   No dependencies: Node 22+ (built-in WebSocket) and an installed Chrome.

     node test/run.mjs                  serve this folder locally and test it
     node test/run.mjs https://…/       test a deployed copy

   Nothing reaches Formspree: the page's requests to formspree.io are
   answered inside the page. Screenshots go to test/output/ (git-ignored),
   or to $OUT.
   ==========================================================================*/
import http from 'node:http';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.OUT || path.join(ROOT, 'test', 'output');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const REMOTE = process.argv[2] || '';
const NO_ANSWER = '— pas de réponse —';

const failures = [];
const notes = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { failures.push(msg); console.log('  ✗ ' + msg); };
const check = (ok, msg) => { if (ok) console.log('  ✓ ' + msg); else fail(msg); return ok; };

/* ------------------------------------------------------------ local server */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

function serve() {
  const server = http.createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, path.normalize(p));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    try {
      const body = await fsp.readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/* ------------------------------------------------------------------ chrome */
async function launchChrome() {
  const profile = await fsp.mkdtemp(path.join(os.tmpdir(), 'orderbloom-chrome-'));
  const args = [
    '--headless', '--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-sync', '--disable-component-update',
    '--disable-default-apps', '--mute-audio', '--hide-scrollbars', '--lang=fr-FR', 'about:blank'
  ];
  const proc = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not start within 20 s')), 20000);
    proc.stderr.on('data', d => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', code => { clearTimeout(timer); reject(new Error('Chrome exited with code ' + code)); });
  });
  return { proc, ws, profile };
}

class Browser {
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('CDP connection failed')); });
    return new Browser(ws);
  }
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map(); this.listeners = new Set();
    ws.onmessage = ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, method } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(method + ': ' + msg.error.message)); else resolve(msg.result);
      } else if (msg.method) {
        this.listeners.forEach(fn => fn(msg));
      }
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    this.ws.send(JSON.stringify(msg));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }));
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}

/* Runs before the page's own scripts: answers Formspree requests locally
   (window.__mode: ok | error | offline) and records what was sent. */
const initScript = (mode, brokenStorage) => `(() => {
  window.__mode = ${JSON.stringify(mode)};
  if (${brokenStorage ? 'true' : 'false'}) Storage.prototype.setItem = function () { throw new DOMException('Quota exceeded', 'QuotaExceededError'); };
  window.__sent = [];
  window.__copied = null;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opts = {}) => {
    if (!String(url).includes('formspree.io')) return realFetch(url, opts);
    const entries = [];
    if (opts.body && typeof opts.body.entries === 'function') {
      for (const [k, v] of opts.body.entries()) entries.push([k, typeof v === 'string' ? v : '[file]']);
    }
    window.__sent.push({ url: String(url), method: opts.method || 'GET', accept: (opts.headers || {}).Accept || '', mode: window.__mode, entries });
    await new Promise(r => setTimeout(r, 250));
    if (window.__mode === 'offline') throw new TypeError('Failed to fetch');
    if (window.__mode === 'error') return new Response(JSON.stringify({ errors: [{ message: 'Erreur de test' }] }), { status: 422, headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  if (navigator.clipboard) navigator.clipboard.writeText = async text => { window.__copied = text; };
})();`;

const OPEN_PAGES = [];

async function openPage(browser, { width = 390, height = 844, dark = false, mode = 'ok', brokenStorage = false } = {}) {
  // Each run gets its own private context, so runs never share saved progress.
  const { browserContextId } = await browser.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const page = { errors: [], warnings: [] };
  OPEN_PAGES.push(page);

  const off = browser.on(msg => {
    if (msg.sessionId !== sessionId) return;
    const p = msg.params || {};
    const args = () => (p.args || []).map(a => a.value ?? a.description).join(' ');
    if (msg.method === 'Runtime.exceptionThrown') page.errors.push('exception: ' + ((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text));
    if (msg.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert')) page.errors.push('console.' + p.type + ': ' + args());
    if (msg.method === 'Runtime.consoleAPICalled' && p.type === 'warning') page.warnings.push(args());
    if (msg.method === 'Log.entryAdded' && p.entry.level === 'error') page.errors.push('log: ' + p.entry.text + (p.entry.url ? ' ' + p.entry.url : ''));
    if (msg.method === 'Network.responseReceived' && p.response.status >= 400) page.errors.push('HTTP ' + p.response.status + ' ' + p.response.url);
    if (msg.method === 'Network.loadingFailed' && !p.canceled) page.errors.push('network: ' + p.errorText + ' (' + (p.type || '?') + ')');
    if (msg.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
  });

  await send('Page.enable');
  await send('Page.bringToFront');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  const mobile = width < 700;
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: initScript(mode, brokenStorage) });

  page.eval = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('in page: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
  page.waitFor = async (expression, ms = 8000) => {
    const t0 = Date.now();
    let last;
    while (Date.now() - t0 < ms) {
      try { if (await page.eval(expression)) return true; } catch (e) { last = e; }
      await sleep(50);
    }
    const seen = await page.eval(`[...document.querySelectorAll('#stage .screen')].map(n => n.className + ' [' + (n.dataset.id || n.dataset.type) + (n.dataset.seen ? ', seen' : '') + ']').join(' | ') + ' · button: ' + document.getElementById('btnNextLabel').textContent`).catch(e => e.message);
    throw new Error('timed out waiting for ' + expression.slice(0, 90) + '… On screen: ' + seen + (last ? ' (' + last.message + ')' : ''));
  };
  const ready = "!window.__old && document.readyState === 'complete' && !!document.querySelector('#stage .screen--in')";
  const mustBeVisible = async () => {
    const vis = await page.eval('document.visibilityState');
    if (vis !== 'visible') throw new Error('the test page is ' + vis + ', so timers and animations would not behave as on a phone');
  };
  page.goto = async url => { await send('Page.navigate', { url }); await page.waitFor(ready); await mustBeVisible(); };
  page.reload = async () => { await page.eval('window.__old = true'); await send('Page.reload', { ignoreCache: true }); await page.waitFor(ready); await mustBeVisible(); };
  // Headless Chrome draws no frames while idle, so CSS transitions and smooth
  // scrolling stand still. settle() keeps frames coming, as a real screen does.
  page.settle = (ms = 1100) => page.eval(`new Promise(r => { const t0 = performance.now(); setTimeout(r, ${ms} + 2000);
    let n = 0; const tick = () => (++n, performance.now() - t0 > ${ms} ? r(n) : requestAnimationFrame(tick)); requestAnimationFrame(tick); })`);
  page.shot = async name => {
    await page.settle();
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await fsp.writeFile(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
  };
  page.close = async () => {
    if (page.closed) return;
    page.closed = true;
    off();
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
    await browser.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  };
  return page;
}

/* ------------------------------------------------------------ page actions */
const CURRENT = `(() => { const n = document.querySelector('#stage .screen--in'); return n ? { type: n.dataset.type || '', id: n.dataset.id || '' } : null; })()`;
const markScreen = page => page.eval(`(() => { const n = document.querySelector('#stage .screen--in'); if (n) n.dataset.seen = '1'; return true; })()`);
const waitNewScreen = page => page.waitFor(`(() => { const n = document.querySelector('#stage .screen--in'); return !!n && n.dataset.seen !== '1'; })()`);
const clickSel = (page, sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('missing ' + ${JSON.stringify(sel)}); e.click(); return true; })()`);
const typeInto = (page, sel, text) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('missing ' + ${JSON.stringify(sel)}); e.focus(); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const buttonLabel = page => page.eval(`document.getElementById('btnNextLabel').textContent`);
const spec = (page, id) => page.eval(`(() => {
  const s = SCREENS.find(x => x.id === ${JSON.stringify(id)});
  return { id: s.id, type: s.type, num: s.num, allowOther: !!s.allowOther, exclusive: s.exclusive || [],
    options: (s.options || []).map(o => typeof o === 'string' ? o : o.value),
    fields: (s.fields || []).map(f => ({ id: f.id, type: f.type, options: f.options || [] })) };
})()`);
const expectedFor = answersExpr => `(() => {
  const a = ${answersExpr};
  return SCREENS.filter(s => ['text', 'longtext', 'choice', 'multi', 'group'].includes(s.type) && (!s.showIf || s.showIf(a)))
    .map(s => ({ id: s.id, num: s.num }));
})()`;

/* Layout and language checks, run on every screen */
const LAYOUT = `(() => {
  const issues = [];
  const vw = window.innerWidth;
  if (document.documentElement.scrollWidth > vw + 1) issues.push('page wider than the screen (' + document.documentElement.scrollWidth + 'px)');
  const meta = document.getElementById('meta');
  if (!meta.hidden) {
    const b = document.querySelector('.brand').getBoundingClientRect();
    const m = meta.getBoundingClientRect();
    if (m.left < b.right - 1) issues.push('top bar: progress overlaps the logo');
    if (m.right > vw + 1) issues.push('top bar: progress runs off the screen');
    if (m.height > 30) issues.push('top bar: progress wraps onto two lines');
  }
  const walker = document.createTreeWalker(document.getElementById('stage'), NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    for (const m of node.data.matchAll(/\\p{L}+-\\u2060\\p{L}+/gu)) {
      const r = document.createRange();
      r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length);
      const tops = new Set([...r.getClientRects()].map(x => Math.round(x.top)));
      if (tops.size > 1) issues.push('"' + m[0].replace('\\u2060', '') + '" is split across two lines');
    }
  }
  const text = document.body.innerText;
  if (/\\b(undefined|null|NaN)\\b/.test(text)) issues.push('"undefined", "null" or "NaN" visible');
  const english = text.match(/\\b(Continue|Back|Saved|Send my answers|Review|Other|Tell us|words|Optional|Recommended|remaining|of \\d+)\\b/);
  if (english) issues.push('English text visible: "' + english[0] + '"');
  return issues;
})()`;

/* Walks the questionnaire with a plan. hooks.before / hooks.after are keyed by
   screen id (or type); hooks.beforeSend runs on the submit screen. */
async function walk(page, plan, hooks = {}) {
  const visited = [];
  const layout = new Set();
  for (let step = 0; step < 160; step++) {
    const cur = await page.eval(CURRENT);
    if (!cur) throw new Error('no screen showing');
    const key = cur.id || cur.type;
    for (const issue of await page.eval(LAYOUT)) layout.add(key + ': ' + issue);
    if (hooks.before && hooks.before[key]) await hooks.before[key](page);

    if (cur.type === 'success') return { visited, layout: [...layout] };

    if (cur.type === 'submit') {
      if (hooks.beforeSend) await hooks.beforeSend(page);
      if (plan.stopAtSubmit) return { visited, layout: [...layout] };
      await markScreen(page);
      await clickSel(page, '#btnNext');
      await page.waitFor(`(() => { const n = document.querySelector('#stage .screen--in'); return n && n.dataset.type === 'success'; })()`);
      continue;
    }

    if (cur.type === 'welcome' || cur.type === 'statement') {
      await markScreen(page);
      await clickSel(page, '#stage .screen--in .btn--lg');
      await waitNewScreen(page);
      continue;
    }

    visited.push(cur.id);
    const s = await spec(page, cur.id);
    const answer = plan.answer(s);
    await markScreen(page);

    if (answer == null) {
      const label = await buttonLabel(page);
      if (label !== 'Passer') fail(cur.id + ': a blank question shows "' + label + '" instead of "Passer"');
      if (hooks.after && hooks.after[key]) await hooks.after[key](page);
      await clickSel(page, '#btnNext');
      await waitNewScreen(page);
      continue;
    }

    if (s.type === 'choice') {
      const idx = s.options.indexOf(answer);
      if (idx < 0) throw new Error(cur.id + ': no option "' + answer + '"');
      await clickSel(page, `#stage .screen--in label[for="${cur.id}__${idx}"]`);
      await waitNewScreen(page); // single choice moves on by itself
      continue;
    }

    if (s.type === 'multi') {
      const all = s.options.concat(s.allowOther ? ['Autre'] : []);
      for (const lab of answer.click) {
        const idx = all.indexOf(lab);
        if (idx < 0) throw new Error(cur.id + ': no option "' + lab + '"');
        await clickSel(page, `#stage .screen--in label[for="${cur.id}__${idx}"]`);
      }
      if (answer.other) await typeInto(page, '#stage .screen--in .other-field input', answer.other);
      if (answer.expect) {
        const ticked = await page.eval(`[...document.querySelectorAll('#stage .screen--in input[type=checkbox]')].filter(b => b.checked).map(b => b.value)`);
        check(JSON.stringify(ticked) === JSON.stringify(answer.expect), cur.id + ': "none of these" option unticks the others → ' + JSON.stringify(ticked));
      }
    } else if (s.type === 'text' || s.type === 'longtext') {
      const before = await buttonLabel(page);
      await typeInto(page, '#' + cur.id, answer);
      const after = await buttonLabel(page);
      if (before !== 'Passer' || !['Continuer', 'Terminer'].includes(after)) fail(cur.id + ': button reads "' + before + '" then "' + after + '"');
    } else if (s.type === 'group') {
      for (const f of s.fields) {
        const v = answer[f.id];
        if (v == null) continue;
        if (f.type === 'choice') await clickSel(page, `#stage .screen--in label[for="${cur.id}_${f.id}__${f.options.indexOf(v)}"]`);
        else await typeInto(page, '#' + cur.id + '_' + f.id, v);
      }
    }
    if (hooks.after && hooks.after[key]) await hooks.after[key](page);
    await clickSel(page, '#btnNext');
    await waitNewScreen(page);
  }
  throw new Error('walk did not reach the end');
}

/* ------------------------------------------------------------------- plans */
const FULL = {
  answer(s) {
    const choice = {
      q6_limite: 'Oui', q8_quand: 'Plus tard', q10_renvoi: 'Oui', q11_stock: 'Presque tout', q12_difference: 'Oui',
      q18_dettes: 'Oui', q19_prix: 'Une remise fixe sur le prix du catalogue', q24_declarer: 'Oui'
    };
    if (s.type === 'choice') return choice[s.id] || s.options[0];
    if (s.type === 'multi') {
      if (s.id === 'q4_marques') return { click: ['Yves Rocher', 'Stanhome'] };
      if (s.id === 'q13_sorties') return { click: ['Échantillons', 'Non, jamais', 'Échantillons', 'Autre'], other: 'Testeurs pour les clientes', expect: ['Échantillons', 'Autre'] };
      const real = s.options.filter(o => !s.exclusive.includes(o)).slice(0, 2);
      return s.allowOther ? { click: real.concat('Autre'), other: 'Autre réponse (' + s.id + ')' } : { click: real };
    }
    if (s.type === 'text') return 'Réponse courte ' + s.id;
    if (s.type === 'longtext') return 'Réponse longue pour ' + s.id + ' : la dernière fois, une cliente a payé « en espèces », en deux fois — accents é è à ç ô.';
    if (s.type === 'group') return Object.fromEntries(s.fields.map(f => [f.id, f.type === 'choice' ? f.options[0] : 'Texte ' + f.id]));
    return null;
  }
};
const SKIP = { answer: () => null };

/* -------------------------------------------------------------------- runs */
async function runFull(browser, base, endpoint, subject) {
  console.log('\n1. Every question answered, follow-ups included (light, 390 × 844)');
  const page = await openPage(browser, { width: 390, height: 844 });
  await page.goto(base);
  check(await page.eval(`document.fonts.ready.then(() => document.fonts.check('600 16px Inter'))`), 'Inter font loads');
  notes.push('Welcome screen: ' + (await page.eval(`document.querySelector('.welcome__facts').innerText`)).replace(/\s+/g, ' '));
  notes.push('Questions shown at the start: ' + (await page.eval(`(${expectedFor('{}')}).length`)));
  await page.shot('light-01-welcome');
  await page.eval('window.scrollTo(0, document.documentElement.scrollHeight)');
  await page.shot('light-01b-welcome-end');
  await page.eval('window.scrollTo(0, 0)');

  let expected = null;
  const result = await walk(page, FULL, {
    before: {
      q5_facon: p => p.shot('light-04-choice'),
      q11_stock: async p => {
        await p.reload();
        check(await p.eval(`!document.getElementById('resumeOverlay').hidden`), 'reload half-way: the "Te revoilà !" dialog appears');
        const spot = await p.eval(`document.getElementById('resumeSpot').textContent`);
        check(/^la question \d+ sur \d+$/.test(spot), 'the dialog says where she was: "' + spot + '"');
        await p.shot('light-06-resume');
        await clickSel(p, '#btnResume');
        await p.waitFor(`document.getElementById('resumeOverlay').hidden`);
        check((await p.eval(CURRENT)).id === 'q11_stock', 'resuming returns to the same question');
        const kept = await p.eval(`JSON.stringify(JSON.parse(localStorage.getItem(CONFIG.storageKey)).answers.q1_outils)`);
        check(String(kept).includes('Dans un cahier'), 'earlier answers survive the reload: ' + kept);
      }
    },
    after: {
      q1_outils: p => p.shot('light-02-multi-other'),
      q1_probleme: p => p.shot('light-03-longtext'),
      q16_versements: p => p.shot('light-05-multi-list'),
      q28_en_cours: p => p.shot('light-07-group'),
      q29_pays: p => p.shot('light-08-group-text')
    },
    beforeSend: async p => {
      await sleep(500); // autosave is debounced
      expected = await p.eval(expectedFor(`JSON.parse(localStorage.getItem(CONFIG.storageKey)).answers`));
      await p.shot('light-09-submit');
    }
  });
  await page.shot('light-10-success');

  const sent = await page.eval('window.__sent');
  check(sent.length === 1, 'exactly one submission (' + sent.length + ')');
  const s0 = sent[0] || { entries: [] };
  check(s0.url === endpoint && s0.method === 'POST', 'POST to ' + s0.url);
  check(s0.accept === 'application/json', 'asks Formspree for a JSON reply');
  check(s0.entries[0] && s0.entries[0][0] === '_subject' && s0.entries[0][1] === subject, 'e-mail subject: ' + (s0.entries[0] || [])[1]);

  const nums = [];
  for (const [k] of s0.entries) { const m = k.match(/^(\d{2}[a-z]?)\. /); if (m && nums[nums.length - 1] !== m[1]) nums.push(m[1]); }
  check(JSON.stringify(result.visited) === JSON.stringify(expected.map(e => e.id)), 'screens shown match the follow-up rules (' + result.visited.length + ' questions)');
  check(JSON.stringify(nums) === JSON.stringify(expected.map(e => e.num)), 'e-mail lists those questions in order, by number');
  const have = new Set(nums.map(n => n.slice(0, 2)));
  const missing = [];
  for (let i = 1; i <= 31; i++) { const n = String(i).padStart(2, '0'); if (!have.has(n)) missing.push(n); }
  check(!missing.length, 'questions 01 to 30 (and 31) all present' + (missing.length ? ', missing: ' + missing.join(' ') : ''));
  const blanks = s0.entries.filter(e => e[1] === NO_ANSWER).map(e => e[0]);
  check(!blanks.length, 'no blank answers' + (blanks.length ? ': ' + blanks.join(' | ') : ''));
  const val = prefix => (s0.entries.find(e => e[0].startsWith(prefix)) || [])[1];
  check(val('01a.') === 'Dans un cahier, Sur Excel, Autre : Autre réponse (q1_outils)', '"Autre" text arrives: ' + val('01a.'));
  check(val('13.') === 'Échantillons, Autre : Testeurs pour les clientes', 'exclusive option left the right answer: ' + val('13.'));
  check(String(val('01b.')).includes('« en espèces »') && String(val('01b.')).includes('é è à ç ô'), 'accents and « » arrive intact');
  check(val('02. [Aujourd’hui] À peu près, combien de clients et de commandes ? → Combien de clients as-tu ?') === 'Moins de 10', 'group answers are labelled with their sub-question');
  check(s0.entries.some(e => e[0] === 'Envoyé le'), '"Envoyé le" timestamp included');
  check((await page.eval(`document.querySelector('#stage .success').innerText`)).includes('Merci'), 'thank-you screen shown');
  check(await page.eval(`localStorage.getItem(CONFIG.storageKey) === null`), 'saved progress cleared after sending');

  await page.reload();
  check(await page.eval(`document.getElementById('resumeOverlay').hidden`), 'reopening after sending: no resume dialog');
  const sentNote = await page.eval(`(document.querySelector('#stage .welcome__sent') || {}).innerText || ''`);
  check(/^Tu as déjà envoyé tes réponses, le \d{1,2} \S+ à \d{2}:\d{2}\. Merci/.test(sentNote), 'reopening after sending: "déjà envoyé" notice → "' + sentNote.slice(0, 70) + '…"');
  check((await page.eval(`document.querySelector('#stage .btn--lg').innerText`)).trim() === 'Répondre à nouveau', 'the start button then reads "Répondre à nouveau"');
  await page.shot('light-12-already-sent');

  await fsp.writeFile(path.join(OUT, 'payload-full.txt'), s0.entries.map(([k, v]) => k + '\n    → ' + v).join('\n') + '\n');
  return { page, layout: result.layout };
}

async function runSkip(browser, base) {
  console.log('\n2. Everything skipped (dark, 360 × 740)');
  const page = await openPage(browser, { width: 360, height: 740, dark: true });
  await page.goto(base);
  await page.shot('dark-01-welcome');
  await page.eval('window.scrollTo(0, document.documentElement.scrollHeight)');
  await page.shot('dark-01b-welcome-end');
  await page.eval('window.scrollTo(0, 0)');
  let warn = '';
  const result = await walk(page, SKIP, {
    before: {
      q1_outils: p => p.shot('dark-02-multi'),
      q5_facon: p => p.shot('dark-03-choice'),
      q16_versements: p => p.shot('dark-04-multi-list'),
      q30_appareils: p => p.shot('dark-05-group')
    },
    beforeSend: async p => {
      warn = await p.eval(`(document.querySelector('#stage .submit-warn') || {}).innerText || ''`);
      await p.shot('dark-06-submit');
    }
  });
  await page.shot('dark-07-success');
  check(/sans réponse/.test(warn), 'submit screen says how many were left blank: "' + warn.slice(0, 60) + '…"');
  const sent = await page.eval('window.__sent');
  const answers = (sent[0] || { entries: [] }).entries.filter(([k]) => /^\d{2}[a-z]?\. /.test(k));
  check(answers.length > 0 && answers.every(([, v]) => v === NO_ANSWER), 'every skipped question arrives as "' + NO_ANSWER + '" (' + answers.length + ')');
  const expected = await page.eval(expectedFor('{}'));
  check(JSON.stringify(result.visited) === JSON.stringify(expected.map(e => e.id)), 'with no answers, follow-up screens stay hidden (' + result.visited.length + ' questions)');
  return { page, layout: result.layout };
}

async function runSendFailure(browser, base) {
  console.log('\n3. Sending fails, then works (light, 390 × 844)');
  const page = await openPage(browser, { width: 390, height: 844, mode: 'offline' });
  await page.goto(base);
  const result = await walk(page, Object.assign({ stopAtSubmit: true }, SKIP));
  const errorBox = `((document.querySelector('#stage .submit-warn.is-error') || {}).innerText || '')`;

  await clickSel(page, '#btnNext');
  await page.waitFor(`${errorBox}.length > 0`);
  const offline = await page.eval(errorBox);
  check(offline.includes('pas de connexion internet') && offline.includes('Rien n’est perdu'), 'offline: says there is no internet, and that nothing is lost');
  check(await page.eval(`document.getElementById('sendingOverlay').hidden`), 'the "Envoi…" overlay goes away after a failure');
  await page.eval(`window.__mode = 'error'`);
  await clickSel(page, '#btnNext');
  await page.waitFor(`${errorBox}.includes('Erreur de test')`);
  check(await page.eval(`document.querySelectorAll('#stage .submit-warn.is-error').length === 1`), 'server error: one error box, showing the message from Formspree');
  await clickSel(page, '#stage .submit-warn.is-error .btn--soft');
  await page.waitFor(`!!window.__copied`);
  const copied = await page.eval('window.__copied');
  check(copied.startsWith('Mes réponses au questionnaire OrderBloom') && copied.includes('\n01a. ') && copied.includes('→ ' + NO_ANSWER), '"Copier mes réponses" copies a WhatsApp-ready text');
  check((await page.eval(`document.querySelector('#stage .btn--soft').innerText`)).includes('Copié'), 'the button confirms the copy');
  await page.shot('light-11-send-error');
  const savedAfter = await page.eval(`localStorage.getItem(CONFIG.storageKey)`);
  check(savedAfter !== null && JSON.parse(savedAfter).i === (await page.eval(`SCREENS.findIndex(s => s.type === 'submit')`)), 'progress is saved, at the send screen, straight after the failures');
  check((await page.eval('window.__sent.length')) === 2, 'two failed attempts recorded');

  // She gives up for now, closes the page, and comes back later.
  await page.reload();
  check(await page.eval(`!document.getElementById('resumeOverlay').hidden`), 'reopening after a failed send offers to resume');
  const spot = await page.eval(`document.getElementById('resumeSpot').textContent`);
  check(spot === 'l’envoi de tes réponses', 'the dialog says she was at the sending step: "' + spot + '"');
  await clickSel(page, '#btnResume');
  await page.waitFor(`document.getElementById('resumeOverlay').hidden`);
  check((await page.eval(CURRENT)).type === 'submit', 'resuming lands on the send screen');
  await page.eval(`window.__mode = 'ok'`);
  await clickSel(page, '#btnNext');
  await page.waitFor(`(() => { const n = document.querySelector('#stage .screen--in'); return n && n.dataset.type === 'success'; })()`);
  check((await page.eval('window.__sent.length')) === 1, 'sending after resuming works');
  await fsp.writeFile(path.join(OUT, 'whatsapp-copy.txt'), copied);
  return { page, layout: result.layout };
}

const LEAVE = `(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`;

async function runNoStorage(browser, base) {
  console.log('\n5. A browser that cannot save, on a small phone (light, 375 × 667)');
  const page = await openPage(browser, { width: 375, height: 667, mode: 'offline', brokenStorage: true });
  await page.goto(base);
  await markScreen(page);
  await clickSel(page, '#stage .screen--in .btn--lg');
  await waitNewScreen(page);
  await clickSel(page, '#stage .screen--in label[for="q1_outils__0"]');
  await sleep(700);
  check(!(await page.eval(`document.getElementById('savedBadge').classList.contains('is-visible')`)), 'no "Enregistré" badge when nothing could be saved');
  check(await page.eval(LEAVE), 'closing the page warns her, because nothing is saved');
  await markScreen(page);
  await clickSel(page, '#btnNext');
  await waitNewScreen(page);
  const result = await walk(page, Object.assign({ stopAtSubmit: true }, SKIP));
  await clickSel(page, '#btnNext');
  const box = `((document.querySelector('#stage .submit-warn.is-error') || {}).innerText || '')`;
  await page.waitFor(`${box}.length > 0`);
  const text = await page.eval(box);
  check(text.includes('Ne ferme pas cette page') && !text.includes('enregistré'), 'failed send: tells her to keep the page open, not that it is saved');
  const frames = await page.settle(1000); // let the smooth scroll run
  const vis = await page.eval(`document.visibilityState + ', focus ' + document.hasFocus()`);
  const pos = await page.eval(`(() => { const b = document.querySelector('#stage .submit-warn.is-error').getBoundingClientRect();
    const nav = document.getElementById('navbar').getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), navTop: Math.round(nav.top) }; })()`);
  check(pos.top >= 0 && pos.bottom <= pos.navTop, 'the error box scrolls into view, above the bottom bar (' + pos.top + '–' + pos.bottom + ' px, bar at ' + pos.navTop + '; ' + frames + ' frames, ' + vis + ')');
  await page.shot('small-01-send-error');
  return { page, layout: result.layout };
}

async function runDesktop(browser, base) {
  console.log('\n4. Desktop (light, 1280 × 800)');
  const page = await openPage(browser, { width: 1280, height: 800 });
  await page.goto(base);
  await page.shot('desktop-01-welcome');
  await markScreen(page);
  await clickSel(page, '#stage .screen--in .btn--lg');
  await waitNewScreen(page);
  await clickSel(page, '#stage .screen--in label[for="q1_outils__0"]');
  await page.shot('desktop-02-question');
  check(await page.eval(`!document.getElementById('kbdHint').hidden && getComputedStyle(document.getElementById('kbdHint')).display !== 'none'`), 'keyboard hint shown on a computer');
  await markScreen(page);
  await clickSel(page, '#btnNext');
  await waitNewScreen(page);
  await markScreen(page);
  await clickSel(page, '#btnBack');
  await waitNewScreen(page);
  check(await page.eval(`document.getElementById('q1_outils__0').checked`), '"Retour" goes back and keeps the answer');
  check(!(await page.eval(LEAVE)), 'closing the page asks nothing, because answers are saved');
  const layout = await page.eval(LAYOUT);
  return { page, layout: layout.map(l => 'desktop: ' + l) };
}

/* -------------------------------------------------------------------- main */
async function main() {
  await fsp.mkdir(OUT, { recursive: true });
  const server = REMOTE ? null : await serve();
  const base = REMOTE || `http://127.0.0.1:${server.address().port}/`;
  console.log('Testing ' + base);
  const chrome = await launchChrome();
  const browser = await Browser.connect(chrome.ws);

  const config = await fsp.readFile(path.join(ROOT, 'assets/js/config.js'), 'utf8');
  const endpoint = (config.match(/formspreeEndpoint:\s*'([^']+)'/) || [])[1];
  const subject = (config.match(/emailSubject:\s*'([^']+)'/) || [])[1];

  try {
    const runs = [runFull, runSkip, runSendFailure, runDesktop, runNoStorage].filter(r => !process.env.ONLY || r.name === process.env.ONLY);
    for (const run of runs) {
      try {
        const r = await run(browser, base, endpoint, subject);
        r.layout.forEach(l => fail('layout/language — ' + l));
      } catch (e) {
        fail(run.name + ' stopped: ' + e.message);
      }
      for (const p of OPEN_PAGES) await p.close().catch(() => {});  // one tab at a time, like a phone
    }
    console.log('\nConsole and network');
    const errors = OPEN_PAGES.flatMap(p => p.errors);
    check(!errors.length, 'no script errors, failed requests or 404s' + (errors.length ? ':\n      ' + [...new Set(errors)].join('\n      ') : ''));
    const warnings = [...new Set(OPEN_PAGES.flatMap(p => p.warnings))];
    if (warnings.length) notes.push('Console warnings: ' + warnings.join(' | '));
  } finally {
    for (const p of OPEN_PAGES) await p.close().catch(() => {});
    chrome.proc.kill();
    if (server) server.close();
    await sleep(300);
    await fsp.rm(chrome.profile, { recursive: true, force: true }).catch(() => {});
  }

  console.log('\nNotes');
  notes.forEach(n => console.log('  • ' + n));
  console.log('  • Screenshots and payload: ' + OUT);
  console.log(failures.length ? `\nFAILED: ${failures.length} problem(s)` : '\nALL CHECKS PASSED');
  process.exit(failures.length ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(2); });
