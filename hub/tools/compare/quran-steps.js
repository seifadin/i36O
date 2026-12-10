// The quran page («القرآن الكريم», quran.i36o.workers.dev/i360/), old vs new, with the quran Worker
// and tanzil faked (lib/fakes.js quranService: the stand-in Navigator shows سورة يس 36:12, the
// exegesis index holds سورة يس only): loading, «تفسير» on that verse (a new tab on a computer, in
// place on a phone), on a verse with no exegesis, with no verse readable, back to rest after the
// flash, a blocked tab (computer), numerals and theme; then the Worker's data down (tanzil's
// official embed, «تفسير» off) and the exegesis index down.
// Computer (1280 px) and phone (390 px): 2 cases × 9 steps, then 2 × 1 for the failures.
//   node quran-steps.js [--old <ref>] [--new <ref>] [--out <folder>]
import { pages, options } from './lib/versions.js';
import { network, errorsOf } from './lib/browser.js';
import { quranService } from './lib/fakes.js';
import { oldVsNew } from './lib/report.js';

const opts = options();
const URL_PAGE = 'https://quran.i36o.workers.dev/i360/';
const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
// The button's sign stays the longer of the two versions' times (quran/main.js's 1500 ms until
// 2026-12-10, then the shared BRIEF_MS), so 'after the sign' is after it in both.
const FLASH_MS = 2000;

// What the page shows: «تفسير» (its state, icon, words, label), what screen readers heard, the
// frame's address, what was opened, the settings buttons, sideways scrolling.
const state = () => {
  const b = document.getElementById('btn-exegesis'), f = document.getElementById('tanzil');
  return {
    title: document.querySelector('.tb-title')?.textContent.trim() || null, theme: document.documentElement.dataset.theme,
    exegesis: { disabled: b.disabled, icon: b.querySelector('svg')?.dataset.lucide || null, text: b.textContent.trim(), label: b.getAttribute('aria-label'), title: b.title },
    announced: document.getElementById('announce').textContent.trim(),
    frame: f.src ? new URL(f.src).origin + new URL(f.src).pathname + new URL(f.src).search : null,
    opened: window.__opened || [],
    settings: ['btn-theme', 'btn-numerals'].map((id) => { const s = document.getElementById(id); return [s.querySelector('svg')?.dataset.lucide || s.textContent.trim(), s.title]; }),
    overflow: document.documentElement.scrollWidth > window.innerWidth
  };
};

// window.open recorded (and answered as a tab that opened, or as a blocked one), never acted on.
const recordOpen = () => {
  window.__opened = [];
  window.open = (url, target) => { window.__opened.push([url, target]); return window.__blockTabs ? null : { closed: false, opener: window }; };
};

// The verse the stand-in tanzil shows, changed from outside (as a tap on another verse would).
const showVerse = (p, curr, title) => p.evaluate(([c, t]) => {
  const w = document.getElementById('tanzil').contentWindow;
  w.curr = c; w.document.title = t;
}, [curr, title]);

async function run(browser, v) {
  const res = {};
  for (const [name, w, ua] of [['computer', 1280, null], ['phone', 390, PHONE]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, ...(ua ? { userAgent: ua, isMobile: true, hasTouch: true } : {}) });
    await network(ctx, { 'theme.i36o.workers.dev': v.theme, ...quranService(v) });
    await ctx.addInitScript(recordOpen);
    const p = await ctx.newPage(), errors = errorsOf(p), log = [];
    await p.clock.install();
    const snap = async (step) => { await p.waitForTimeout(150); log.push([step, await p.evaluate(state).catch((e) => 'ERROR ' + e.message.split('\n')[0])]); };
    const step = async (stepName, fn) => { try { await fn(); } catch (e) { log.push([stepName, 'ERROR ' + e.message.split('\n')[0]]); return; } await snap(stepName); };
    await p.goto(URL_PAGE); await p.clock.runFor(1500); await p.waitForTimeout(600);
    await snap('load');
    if (name === 'phone') {
      // In place on a phone: the page leaves for the exegesis (back returns); read where it went.
      try {
        await Promise.all([p.waitForURL('https://example.org/**', { timeout: 3000 }), p.click('#btn-exegesis')]);
        log.push(['«تفسير» on 36:12', { went: p.url() }]);
      } catch (e) { log.push(['«تفسير» on 36:12', 'ERROR ' + e.message.split('\n')[0]]); }
      await p.goto(URL_PAGE); await p.clock.runFor(1500); await p.waitForTimeout(600);
      await snap('back');
    } else {
      await step('«تفسير» on 36:12', () => p.click('#btn-exegesis'));
      await step('a blocked tab', async () => { await p.evaluate(() => { window.__blockTabs = true; }); await p.click('#btn-exegesis'); });
      await step('after the sign', async () => { await p.clock.runFor(FLASH_MS + 100); await p.evaluate(() => { window.__blockTabs = false; }); });
    }
    await step('a verse with no exegesis (112:1)', async () => { await showVerse(p, { sura: 112, aya: 1 }, 'Al-Ikhlas [112:1] - Tanzil'); await p.click('#btn-exegesis'); });
    await step('after the sign', () => p.clock.runFor(FLASH_MS + 100));
    await step('no verse readable', async () => { await showVerse(p, null, 'Tanzil - Quran Navigator'); await p.click('#btn-exegesis'); });
    await step('after the sign', () => p.clock.runFor(FLASH_MS + 100));
    await step('numerals', () => p.click('#btn-numerals'));
    await step('theme', () => p.click('#btn-theme'));
    log.push(['errors', errors]);
    res[name] = log;
    await ctx.close();
  }
  // The Worker's data down, then only the exegesis index: «تفسير» off with its sign.
  for (const down of ['health', 'exegesis']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await network(ctx, { 'theme.i36o.workers.dev': v.theme, ...quranService(v, { down }) });
    const p = await ctx.newPage(), errors = errorsOf(p);
    // fetchJson retries once, after a pause: waited out with the real clock.
    await p.goto(URL_PAGE); await p.waitForTimeout(2500);
    res[`${down} down`] = [['load', await p.evaluate(state).catch((e) => 'ERROR ' + e.message.split('\n')[0])], ['errors', errors]];
    await ctx.close();
  }
  return res;
}

await oldVsNew('quran-steps', opts, pages(opts.old), pages(opts.new), run);
