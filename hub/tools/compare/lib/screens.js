// How the comparison tools open each page (pixels.js, safe-area.js, sweep.js): for a version
// (versionFor), the addresses it serves (the page's own files and the fakes it reads), where it
// opens, what is done once it has loaded (prepare(page)), and whether the clock is fixed
// (DAY_CLOCK). The Reader opens the display test, or the book given as `readerBook`; the CSE
// searches «العلم» in the test library; the app opens its first science; the quran page shows the
// stand-in tanzil (lib/fakes.js quranService).
import { join } from 'node:path';
import { hubHosts, serveFile, SCIENCE_ROW } from './browser.js';
import { library, DISPLAY_TEST } from './fixtures.js';
import { baserow, dayServices, quranService } from './fakes.js';

export async function screens({ readerBook = DISPLAY_TEST } = {}) {
  const LIB = await library();
  return {
    reader: (v) => ({ hosts: hubHosts(v), url: 'https://i36o.web.app/md/', prepare: async (p) => { await p.setInputFiles('#file-input', readerBook); await p.waitForTimeout(2000); } }),
    cse: (v) => ({ hosts: { ...hubHosts(v), 'lib.i36o.workers.dev': (r, u) => serveFile(r, join(LIB, decodeURIComponent(u.pathname))) }, url: `https://i36o.web.app/cse/?q=${encodeURIComponent('العلم')}`, prepare: async (p) => { await p.waitForTimeout(1500); } }),
    day: (v) => ({ hosts: { ...hubHosts(v), ...dayServices }, url: 'https://i36o.web.app/day/', clock: true }),
    app: (v) => ({ hosts: { 'i36o.web.app': v.dist, 'theme.i36o.workers.dev': v.theme, 'api.baserow.io': baserow }, url: 'https://i36o.web.app/', prepare: async (p) => { await p.locator(SCIENCE_ROW).first().click(); await p.waitForTimeout(300); } }),
    quran: (v) => ({ hosts: { 'theme.i36o.workers.dev': v.theme, ...quranService(v) }, url: 'https://quran.i36o.workers.dev/i360/', prepare: async (p) => { await p.waitForTimeout(800); } })
  };
}
