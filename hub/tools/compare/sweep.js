// Every page, old vs new, resized from 260 to 1800 px (every 10 px below 600, then every 20):
// does the page or its toolbar run off the side, which toolbar level is in use and what sits in ⋮,
// and for Daily Reflection the columns and the prayer rows; on the app's home screen, the title's size
// and the science list's three levels (a major and an intermediate opened), every 5 px below 600, and
// the rule that no level is bigger than the title. Pages: the Reader (a book open, in the
// browser and as inside the app), the CSE (with results), Daily Reflection, the app's home screen,
// the quran page.
// Besides old vs new, any sideways scrolling in the new version is listed on its own.
//   node sweep.js [--old <ref>] [--new <ref>] [--pages reader,cse,day,app,quran] [--out <folder>]
import { options, versionFor } from './lib/versions.js';
import { network, privacySeen, SCIENCE_ROW, CLOSED_SCIENCE_ROW } from './lib/browser.js';
import { books } from './lib/fixtures.js';
import { screens } from './lib/screens.js';
import { DAY_CLOCK } from './lib/fakes.js';
import { PAGES } from './lib/select.js';
import { oldVsNew } from './lib/report.js';

const opts = options();
const WANT = typeof opts.pages === 'string' ? opts.pages.split(',') : PAGES;
const widths = (fine) => { const out = []; for (let w = 260; w <= 1800; w += w < 600 ? fine : 20) out.push(w); return out; };
const WIDTHS = widths(10), APP_WIDTHS = widths(5);   // the app's title steps down by measurement: finer below 600

const measure = (scienceRow) => {
  const out = { overflow: document.documentElement.scrollWidth > window.innerWidth };
  if (scienceRow) {   // the app: the title and the three science levels
    const size = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : null);
    const rows = [...document.querySelectorAll(scienceRow)];
    out.title = size(document.querySelector('.shadow-toolbar') || document.querySelector('header'));
    out.major = size(rows.find((b) => !b.textContent.includes('فرع') && !b.textContent.includes('مصدر')));
    out.intermediate = size(rows.find((b) => b.textContent.includes('فرع')));
    out.minor = size([...document.querySelectorAll('main button')].find((b) => b.textContent.includes('مصدر')));
    out.biggerThanTitle = ['major', 'intermediate', 'minor'].filter((k) => out[k] > out.title);
  }
  const bar = document.querySelector('.toolbar');
  if (bar) {
    const shown = [...bar.querySelectorAll('button, .tb-title, .page-counter')].filter((e) => e.offsetParent && !e.closest('.more-menu, #more-menu'));
    out.barOverflow = bar.scrollWidth > bar.clientWidth + 1 || shown.some((e) => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > window.innerWidth + 0.5; });
    out.barLevel = [...bar.classList].filter((c) => c !== 'toolbar').join(' ');
    out.inMenu = document.querySelectorAll('#more-menu button').length;
  }
  const grid = document.querySelector('[data-target="prayer-grid"]');
  if (grid) {
    out.twoCols = document.body.classList.contains('two-cols');
    out.prayerRows = new Set([...grid.children].map((x) => x.offsetTop)).size;
    out.prayerBoxOverflow = [...grid.children].some((x) => x.scrollWidth > x.clientWidth);
  }
  return out;
};

const SCREENS = await screens({ readerBook: books().ar });
const sweepScreen = (name, inApp = false) => (b, v) => { const s = SCREENS[name](v); return sweepOne(b, s.hosts, s.url, s.prepare, inApp, !!s.clock); };
// The app: its screen with an intermediate opened too, finer widths, and the sizes read.
const sweepApp = (b, v) => {
  const s = SCREENS.app(v);
  const prepare = async (p) => { await s.prepare(p); await p.locator(CLOSED_SCIENCE_ROW).filter({ hasText: 'فرع' }).first().click(); await p.waitForTimeout(200); };
  return sweepOne(b, s.hosts, s.url, prepare, false, false, { widths: APP_WIDTHS, scienceRow: SCIENCE_ROW });
};
const CASES = {
  reader: sweepScreen('reader'),
  'reader in app': sweepScreen('reader', true),
  cse: sweepScreen('cse'),
  day: sweepScreen('day'),
  app: sweepApp,
  quran: sweepScreen('quran')
};

async function sweepOne(browser, hosts, url, prepare, inApp = false, clock = false, { widths = WIDTHS, scienceRow = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 800 }, ...(clock ? { timezoneId: DAY_CLOCK.timezoneId, locale: DAY_CLOCK.locale } : {}) });
  await network(ctx, hosts);
  await privacySeen(ctx);
  if (inApp) await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true }; });
  const p = await ctx.newPage();
  if (clock) await p.clock.install({ time: DAY_CLOCK.time });
  await p.goto(url); await p.waitForTimeout(1000);
  if (clock) await p.clock.runFor(2000);
  if (prepare) await prepare(p);
  const rows = [];
  for (const w of widths) {
    await p.setViewportSize({ width: w, height: 800 });
    // A page lays itself out again a frame or two after a resize (Daily Reflection's prayer
    // grid, oncePerFrame); after a big jump, on a busy machine, the first reading can come
    // before that. So read until two readings in a row agree (at most 6).
    let last = null, now = null;
    for (let i = 0; i < 6; i++) {
      await p.waitForTimeout(i ? 40 : 80);
      if (clock) await p.clock.runFor(100);
      now = await p.evaluate(measure, scienceRow);
      if (last && JSON.stringify(now) === JSON.stringify(last)) break;
      last = now;
    }
    rows.push([`${w}px`, now]);
  }
  await ctx.close();
  return rows;
}

async function run(browser, v) {
  const res = {};
  for (const name of Object.keys(CASES)) if (WANT.includes(name.split(' ')[0])) res[name] = await CASES[name](browser, v);
  return res;
}

const b = await oldVsNew('sweep', opts, versionFor(opts.old, WANT), versionFor(opts.new, WANT), run);
for (const [name, rows] of Object.entries(b)) {
  const bad = rows.filter(([, m]) => m.overflow || m.barOverflow || m.prayerBoxOverflow).map(([w]) => w);
  if (bad.length) { console.log(`  new ${name}: runs off the side at ${bad.join(', ')}`); process.exitCode = 1; }
  const big = rows.filter(([, m]) => m.biggerThanTitle?.length).map(([w]) => w);
  if (big.length) { console.log(`  new ${name}: a science level bigger than the title at ${big.join(', ')}`); process.exitCode = 1; }
}
