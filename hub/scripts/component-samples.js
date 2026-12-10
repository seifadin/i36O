// One example or more of every shared component (src/components.js), made by its real builder, for
// the components' inventory (scripts/list-components.js reads each component's class from its first
// example) and the catalogue page (tools/catalogue/build-catalogue.js shows them all, in every
// theme). A component without examples fails the tests (test/components-inventory.test.js), so a new
// builder or container can't be left out of either.
//
// Keyed like the inventory's rows: a builder's name, or `box:<kind>` for each container. Each example:
//   name     what it shows (a state or a variant)
//   args     the builder's input (a container: box(kind, args))
//   display  optional: the markup as the catalogue shows it — placed in a bar or a card, or with the
//            text its page script would fill in (the inventory always reads the builder's own markup)
import * as C from '../src/components.js';
import { svgFor } from './icons.js';

const icon = (meaning) => svgFor(meaning);
const chevrons = { closed: icon('collapsed'), open: icon('expanded') };

// A script-filled row (`data-target="x"`) given its text, as its page script would.
const fill = (html, texts) => Object.entries(texts).reduce(
  (out, [target, text]) => out.replace(new RegExp(`(data-target="${target}"[^>]*>)(?=</)`), `$1${text}`), html);
// Placed in a toolbar, with a button on each side where it sits between buttons.
const inBar = (html) => C.box('toolbar', { html: C.box('toolbarStart', { html }) });
const sampleButton = () => C.ghostButton({ icon: icon('search'), label: 'بحث' });
// Placed in a card, as on Daily Reflection.
const inCard = (html) => C.box('card', { tag: 'div', class: 'p-md', html });
const status = (html, text, retry) => html.replace(/ hidden>/, '>').replace('<span data-status-text></span>', `<span data-status-text>${text}</span>`)
  .replace('data-retry hidden></button>', retry ? `data-retry>${retry}</button>` : 'data-retry hidden></button>')
  .replace('class="i360-status', retry ? 'class="i360-status i360-banner' : 'class="i360-status');

const SAMPLES = Object.freeze({
  ghostButton: [
    { name: 'أيقونة', args: { icon: icon('zoomIn'), label: 'تكبير' }, display: inBar },
    { name: 'مفعّل', args: { icon: icon('bookmark'), label: 'علامة', 'aria-pressed': 'true' }, display: inBar },
    { name: 'علامة مفعّلة بلون الشريط', args: { icon: icon('bookmark'), label: 'علامة', ribbon: true, 'aria-pressed': 'true' }, display: inBar },
    { name: 'حروف يرسمها النص', args: { label: 'تكبير النص', letter: true, drawn: true }, display: (html) => inBar(html.replace('></button>', '>أ<small>+</small></button>')) },
    { name: 'معطّل', args: { icon: icon('zoomOut'), label: 'تصغير', disabled: true }, display: inBar },
    { name: 'أيقونة ونص', args: { icon: icon('openFile'), text: 'فتح ملف' }, display: inBar },
    { name: 'يفتح قائمة', args: { menu: true, icon: icon('dropdown'), 'text-id': 'cat-lang-short', 'aria-controls': 'cat-lang-list', label: 'اللغة' },
      display: (html) => inBar(html.replace('id="cat-lang-short"></span>', 'id="cat-lang-short">ع</span>')) },
    { name: 'بجانب حقل', args: { icon: icon('resultNext'), label: 'التالي' },
      display: (html) => C.box('fieldBox', { class: 'px-md', html: C.field({ kind: 'search', 'in-box': true, placeholder: 'ابحث…' }) + html }) },
  ],
  settingsButtons: [
    { name: 'السمة والأرقام', args: {},
      display: (html) => inBar(html.replace('id="btn-theme"></button>', `id="btn-theme">${icon('theme.light')}</button>`)
        .replace('id="btn-numerals" class="i360-btn-ghost numerals-btn"></button>', 'id="btn-numerals" class="i360-btn-ghost numerals-btn">٤٥٦</button>')
        .replace(/ id="btn-(theme|numerals)"/g, '')) },
  ],
  toolbarTitle: [
    { name: 'عنوان الصفحة', args: { html: 'التأمل اليومي' },
      display: (html) => C.box('toolbar', { html: C.box('toolbarStart', { html: sampleButton() }) + html }) },
  ],
  divider: [
    { name: 'بين مجموعتين', args: {}, display: (html) => inBar(sampleButton() + html + sampleButton()) },
  ],
  chip: [
    { name: 'غير مفعّل', args: { text: 'كلمة كاملة' } },
    { name: 'مفعّل', args: { text: 'كلمة كاملة', 'aria-pressed': 'true' } },
    { name: 'يفتح قائمة', args: { text: 'كل العلوم', menu: true, icon: icon('dropdown') } },
    { name: 'يفتح قائمة، مُضيِّق', args: { text: 'علمان', menu: true, icon: icon('dropdown'), 'data-on': true } },
  ],
  field: [
    { name: 'بحث', args: { kind: 'search', 'aria-label': 'بحث', placeholder: 'ابحث…' } },
    { name: 'داخل صندوق حقل', args: { kind: 'search', 'in-box': true, placeholder: 'ابحث…' }, display: (html) => C.box('fieldBox', { class: 'px-md py-sm', html }) },
    { name: 'رقم', args: { kind: 'number', 'aria-label': 'السنة', placeholder: 'مثل 1448' } },
    { name: 'قائمة', args: { kind: 'select', 'aria-label': 'الشهر' },
      display: (html) => html.replace('></select>', '><option>1. محرم</option><option>2. صفر</option></select>') },
  ],
  button: [
    { name: 'محدّد', args: { text: 'المزيد' } },
    { name: 'أساسي', args: { text: 'بحث', primary: true } },
    { name: 'صغير', args: { text: 'إعادة المحاولة', small: true } },
    { name: 'أيقونة فقط', args: { icon: icon('expandAll'), label: 'فتح الكل' } },
    { name: 'أيقونة ونص', args: { icon: icon('search'), text: 'بحث', primary: true } },
    { name: 'في شريط', args: { icon: icon('exegesis'), text: 'تفسير' }, display: inBar },
    { name: 'معطّل', args: { text: 'المزيد', disabled: true } },
  ],
  listItem: [
    { name: 'زر', args: { text: 'العربية' } },
    { name: 'محدّد', args: { text: 'English', 'aria-selected': 'true' } },
    { name: 'رابط', args: { text: 'صفحة الكتاب', href: '#' } },
    { name: 'بأيقونة', args: { text: 'الفقه', icon: icon('search') } },
    { name: 'بعلامة', args: { text: 'القرآن', check: true, ticks: { off: icon('tickOff'), on: icon('tickOn'), mixed: icon('tickMixed') } } },
    { name: 'بعلامة جزئية', args: { text: 'الكل', check: 'mixed', ticks: { off: icon('tickOff'), on: icon('tickOn'), mixed: icon('tickMixed') } } },
    { name: 'بلا علامة', args: { text: 'الحديث', check: false, ticks: { off: icon('tickOff'), on: icon('tickOn'), mixed: icon('tickMixed') } } },
  ],
  progressRow: [
    { name: 'بنسبة', args: { id: 'cat-progress' },
      display: (html) => html.replace(' hidden>', ' aria-valuenow="42">').replace('data-progress-text></span>', 'data-progress-text>تجهيز الكتاب 42٪</span>').replace('data-progress-fill></span>', 'data-progress-fill style="width: 42%"></span>') },
    { name: 'بلا نسبة', args: { id: 'cat-progress-moving' },
      display: (html) => html.replace(' hidden>', '>').replace('class="i360-progress"', 'class="i360-progress i360-progress-indeterminate"').replace('data-progress-text></span>', 'data-progress-text>تنزيل الكتاب</span>') },
  ],
  floatingButton: [
    { name: 'في ركن', args: { icon: icon('exitReadingMode'), label: 'إنهاء وضع القراءة' },
      display: (html) => inCard(`<div class="relative" style="height: 4rem">${html.replace('class="i360-fab i360-fab-top-end"', 'class="i360-fab i360-fab-top-end" style="position: absolute"')}</div>`) },
  ],
  resultRow: [
    { name: 'نتيجة بحث', args: { href: '#', where: 'ص 12', more: 'مواضع: 3', snippet: { before: '…قال الشيخ: ', hit: 'العلم', after: ' نور يقذفه الله في القلب…' } } },
    { name: 'نتيجة بحث، زر', args: { where: 'ص 4', snippet: { before: 'باب ', hit: 'العلم', after: ' وفضله' } } },
    { name: 'فهرس', args: { layout: 'inline', level: 1, text: 'باب العلم', where: 'ص 1' } },
    { name: 'فهرس، مستوى ٣', args: { layout: 'inline', level: 3, text: 'فصل في آداب طالب العلم', where: 'ص 7' } },
    { name: 'علامة', args: { layout: 'inline', text: 'قال الشيخ رحمه الله…', where: 'ص 9' } },
  ],
  'box:card': [{ name: 'بطاقة', args: { tag: 'div', class: 'p-md', html: '<p>محتوى البطاقة</p>' } }],
  'box:inset': [{ name: 'صندوق داخلي', args: { class: 'p-md', html: '<p>محتوى داخلي</p>' } }],
  'box:popup': [{ name: 'قائمة منبثقة', args: { place: 'below', class: 'p-sm', html: C.listItem({ text: 'العربية' }) + C.listItem({ text: 'English' }) } }],
  'box:backdrop': [{ name: 'خلفية نافذة', args: { html: C.box('popup', { variant: 'dialog', html: '<p>نافذة</p>' }) } }],
  'box:banner': [{ name: 'تنبيه', args: { class: 'p-sm', html: 'تعذّر تحميل البيانات' } }],
  'box:toast': [{ name: 'رسالة عابرة', args: { class: 'px-md py-sm', html: 'تم النسخ' } }],
  'box:fieldBox': [{ name: 'حقل وأزراره', args: { class: 'gap-sm px-sm', html: C.ghostButton({ icon: icon('searchAuto'), label: 'وضع البحث' }) + C.field({ kind: 'search', 'in-box': true, placeholder: 'ابحث…' }) + C.ghostButton({ icon: icon('search'), label: 'بحث' }) } }],
  'box:toolbar': [
    { name: 'عادي', args: { html: C.box('toolbarStart', { html: sampleButton() }) } },
    { name: 'أعلى الصفحة', args: { variant: 'sticky', html: C.box('toolbarStart', { html: sampleButton() }) + C.toolbarTitle({ html: 'العنوان' }) } },
    { name: 'أسفل الصفحة', args: { variant: 'bottom', html: C.box('toolbarStart', { html: sampleButton() }) } },
  ],
  'box:toolbarStart': [{ name: 'بداية الشريط', args: { html: sampleButton() }, display: (html) => C.box('toolbar', { html }) }],
  'box:toolbarMain': [{ name: 'وسط الشريط', args: { html: sampleButton() }, display: (html) => C.box('toolbar', { html }) }],
  'box:toolbarEnd': [{ name: 'نهاية الشريط', args: { html: sampleButton() }, display: (html) => C.box('toolbar', { html }) }],
  'box:toolbarGroup': [{ name: 'مجموعة أزرار', args: { html: sampleButton() + sampleButton() }, display: inBar }],
  'box:toolbarMenu': [{ name: 'قائمة ⋮', args: { html: sampleButton() } }],
  'box:rows': [{ name: 'صفوف بينها خطوط', args: { html: '<p class="p-sm">صف</p><p class="p-sm">صف</p><p class="p-sm">صف</p>' } }],
  disclosure: [
    { name: 'علم، مغلق', args: { level: 1, icon: icon('verse'), text: 'العقيدة', chevrons } },
    { name: 'علم مفتوح وفرع فيه', args: { level: 1, icon: icon('verse'), text: 'العقيدة', chevrons, open: true,
      html: C.box('rows', { html: C.disclosure({ level: 2, icon: icon('hadith'), text: 'أصول الدين', chevrons, count: true, open: true, html: '<p class="px-md py-sm">نتائج الفرع</p>' }) }) },
      display: (html) => C.box('rows', { html: html.replace('data-disclosure-count></span>', 'data-disclosure-count>≈ 15</span>') }) },
    { name: 'مع العدد', args: { level: 1, text: 'الفقه', chevrons, count: true }, display: (html) => html.replace('data-disclosure-count></span>', 'data-disclosure-count>27</span>') },
    { name: 'داخل نص', args: { inline: true, 'text-i18n': 'refsLabel', chevrons, html: '<p>صحيح البخاري (1)</p>' },
      display: (html) => inCard(html.replace('data-i18n="refsLabel"></span>', 'data-i18n="refsLabel">المراجع</span>')) },
  ],
  cardHeader: Object.keys(C.CARD_TONES).map((tone) => ({
    name: tone,
    args: { tone, icon: icon({ quran: 'verse', hadith: 'hadith', prayer: 'prayerTimes', converter: 'converter', event: 'events' }[tone] || 'verse'),
      text: { quran: 'آية اليوم', hadith: 'الحديث الشريف', prayer: 'مواقيت الصلاة', converter: 'محوّل التاريخ', event: 'مناسبات' }[tone] || tone },
  })),
  cardFooter: [
    { name: 'الآية', args: { tone: 'quran', part: 'cat-quran', citation: true, reference: 'text', source: 'link', 'source-text': 'AlQuran.cloud', 'source-href': 'https://alquran.cloud/' },
      display: (html) => inCard(fill(html, { 'cat-quran-citation': 'سورة البقرة (2:186)', 'cat-quran-reference': 'تفسير الجلالين' }).replace('>Source<', '>المصدر<')) },
    { name: 'الحديث', args: { tone: 'hadith', part: 'cat-hadith', citation: true, reference: 'details', 'reference-i18n': 'refsLabel', chevrons, source: 'link', 'source-text': 'HadeethEnc.com', 'source-href': 'https://hadeethenc.com/' },
      display: (html) => inCard(fill(html, { 'cat-hadith-citation': 'الدرجة: صحيح · متفق عليه', 'cat-hadith-reference': 'صحيح البخاري (1)' })
        .replace('data-i18n="refsLabel"></span>', 'data-i18n="refsLabel">المراجع</span>').replace('>Source<', '>المصدر<')) },
    { name: 'المحوّل', args: { tone: 'converter', part: 'cat-conv', source: 'text' },
      display: (html) => inCard(fill(html, { 'cat-conv-source': 'تقويم حسابي تقريبي. قد يختلف التاريخ بيوم أو اثنين عن الفعلي.' })) },
    { name: 'صفوف فارغة تختفي', args: { tone: 'quran', part: 'cat-empty', citation: true, reference: 'text', source: 'link', 'source-text': 'AlQuran.cloud', 'source-href': 'https://alquran.cloud/' },
      display: (html) => inCard(html.replace('>Source<', '>المصدر<')) },
  ],
  // As setStatus() (page-chrome.js) shows it: its words, a retry button on a failure, the notice's look.
  statusLine: [
    { name: 'أثناء التحميل', args: { part: 'cat-status' }, display: (html) => inCard(status(html, 'جارٍ التحميل…')) },
    { name: 'بعد فشل', args: { part: 'cat-status' }, display: (html) => inCard(status(html, 'تعذّر التحميل', 'إعادة المحاولة')) },
    { name: 'بأيقونة', args: { id: 'cat-loading', keep: true, icon: icon('loading'), text: 'جارٍ التحميل…' }, display: inCard },
  ],
  announcer: [{ name: 'مخفي — للقارئ الصوتي وحده', args: { id: 'cat-announce' }, display: (html) => inCard(`${html}<span class="text-sm">(لا يظهر على الشاشة)</span>`) }],
  emptyState: [{ name: 'لا شيء بعد', args: { text: 'لا علامات بعد' }, display: inCard }],
  nativePicker: [{ name: 'تاريخ', args: { kind: 'date', id: 'cat-date' }, display: inCard }],
  tabs: [{ name: 'تبويبان', args: { tabs: [{ id: 'cat-tab-a', text: 'المحتويات', selected: true }, { id: 'cat-tab-b', text: 'العلامات' }] }, display: inCard }],
  toggleSwitch: [
    { name: 'خياران، بكلمة على كل جانب', args: { states: 2, position: 1, label: 'المذهب', sides: [{ text: 'الجمهور' }, { text: 'الحنفي' }] }, display: inCard },
    { name: 'خياران، المختار الأول', args: { states: 2, position: 0, label: 'المذهب', sides: [{ text: 'الجمهور' }, { text: 'الحنفي' }] }, display: inCard },
    { name: 'ثلاثة، الأوسط', args: { states: 3, position: 1, label: 'المحاكاة', icon: icon('search') }, display: inCard },
    { name: 'خياران، المختار وحده', args: { states: 2, position: 1, label: 'فتح المصادر', labels: 'chosen', sides: [{ icon: icon('search'), name: 'تطبيق' }, { icon: icon('web'), name: 'ويب' }] }, display: inBar },
    { name: 'خياران بأيقونتين في شريط (يضيق مع الشاشة)', args: { states: 2, position: 0, label: 'خدمات الجهاز', sides: [{ icon: icon('search'), name: 'جوجل' }, { icon: icon('web'), name: 'هواوي' }] }, display: inBar }
  ],
});

// The builder's own markup for one example (the inventory reads this).
function render(key, args) {
  if (key.startsWith('box:')) return C.box(key.slice(4), args);
  return C[key](args);
}

export { SAMPLES, render };
