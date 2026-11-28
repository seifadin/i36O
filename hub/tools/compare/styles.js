// Every control's computed style, old vs new: what a screenshot can't show (the cursor, an element's
// typeface or line height where it draws no text, what it lets through to a tap) and the typography
// that pixels only show where text is on screen. Every control on every page — buttons, links,
// fields, list rows, a disclosure's heading, the shared components' elements — with the CSE's
// results opened and the Reader's panel drawn, so their rows are there too.
// 390 and 1280 px, light theme: each control one step.
//   node styles.js [--old <ref>] [--new <ref>] [--pages reader,cse,day,app,quran] [--out <folder>]
import { options, versionFor } from './lib/versions.js';
import { network, privacySeen, errorsOf } from './lib/browser.js';
import { screens } from './lib/screens.js';
import { DAY_CLOCK } from './lib/fakes.js';
import { PAGES } from './lib/select.js';
import { oldVsNew } from './lib/report.js';

const opts = options();
const WANT = typeof opts.pages === 'string' ? opts.pages.split(',') : PAGES;
const WIDTHS = [390, 1280];
const SCREENS = await screens();

const CONTROLS = 'button, a[href], input, select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"]), [class*="i360-"]';
const PROPS = ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-decoration-line',
  'cursor', 'user-select', 'pointer-events', 'touch-action', 'white-space', 'text-align'];

// Each control by a name that stays put between versions: its tag, id or first two classes, and
// its place among controls of that name.
const read = ([sel, props]) => {
  const seen = new Map(), out = [];
  for (const e of document.querySelectorAll(sel)) {
    if (e.closest('svg')) continue;   // an icon's parts: their style is page-chrome.css's svg rule
    const cls = [...e.classList].slice(0, 2).join('.');
    const base = e.tagName.toLowerCase() + (e.id ? '#' + e.id : cls ? '.' + cls : '');
    const n = (seen.get(base) || 0) + 1; seen.set(base, n);
    const cs = getComputedStyle(e);
    out.push([n > 1 ? `${base} (${n})` : base, props.map((k) => cs.getPropertyValue(k)).join(' | ')]);
  }
  return out;
};

async function run(browser, v) {
  const res = {};
  for (const name of Object.keys(SCREENS).filter((n) => WANT.includes(n))) {
    for (const w of WIDTHS) {
      const sc = SCREENS[name](v);
      const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, ...(sc.clock ? { timezoneId: DAY_CLOCK.timezoneId, locale: DAY_CLOCK.locale } : {}) });
      await network(ctx, sc.hosts);
      await privacySeen(ctx);
      await ctx.addInitScript(() => { try { localStorage.setItem('i360.theme', JSON.stringify('light')); } catch { /* storage blocked */ } });
      const p = await ctx.newPage(), errors = errorsOf(p);
      if (sc.clock) await p.clock.install({ time: DAY_CLOCK.time });
      await p.goto(sc.url); await p.waitForTimeout(1200);
      if (sc.clock) { await p.clock.runFor(2000); await p.waitForTimeout(300); }
      if (sc.prepare) await sc.prepare(p);
      // More of each page's controls: the CSE's results opened, the Reader's panel drawn.
      await p.evaluate(() => {
        document.querySelectorAll('#results details').forEach((d) => { d.open = true; });
        document.getElementById('btn-panel')?.click();
      });
      await p.waitForTimeout(600);
      res[`${name} ${w}px`] = [...await p.evaluate(read, [CONTROLS, PROPS]), ['errors', errors]];
      await ctx.close();
    }
  }
  return res;
}

await oldVsNew('styles', opts, versionFor(opts.old, WANT), versionFor(opts.new, WANT), run);
