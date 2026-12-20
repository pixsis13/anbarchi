const STORAGE_KEY = 'anbarchi-data-v1';
const THEME_KEY = 'anbarchi-theme';

// crypto.randomUUID() only exists in secure contexts (https or localhost).
// This app is usually opened on a phone through the LAN (http://192.168.x.x),
// where it is undefined and every "save" would throw. Fall back instead.
function uid() {
  const c = typeof crypto !== 'undefined' ? crypto : null;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function deepClone(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

// Values are injected into innerHTML and into the print fragment.
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

/* ==========================================================================
   Jalali (Persian / Shamsi) calendar
   Self-contained conversion (no library, no ICU dependency) so the packaged
   Android app behaves identically everywhere. Dates are stored as Gregorian
   ISO strings — the same format the app already saved — and every date the
   user sees or types is Jalali.
   ========================================================================== */

const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];
const JALALI_WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const JALALI_MIN_YEAR = 1300;
const JALALI_MAX_YEAR = 1500;

// Leap-year breakpoints of the 33-year cycle, as used by the standard
// Jalaali algorithm (Borkowski / jalaali-js).
const JALALI_BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181,
  1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178,
];

function div(a, b) {
  return Math.trunc(a / b);
}

function mod(a, b) {
  return a - Math.trunc(a / b) * b;
}

function jalaliCal(jy) {
  const bl = JALALI_BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = JALALI_BREAKS[0];
  let jump = 0;

  if (jy < jp || jy >= JALALI_BREAKS[bl - 1]) {
    throw new Error(`سال شمسی نامعتبر: ${jy}`);
  }

  for (let i = 1; i < bl; i += 1) {
    const jm = JALALI_BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;

  return { leap, gy, march };
}

function isLeapJalaliYear(jy) {
  return jalaliCal(jy).leap === 0;
}

function jalaliMonthLength(jy, jm) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaliYear(jy) ? 30 : 29;
}

// Gregorian date → Julian day number
function g2d(gy, gm, gd) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
    + div(153 * mod(gm + 9, 12) + 2, 5)
    + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

// Julian day number → Gregorian date
function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

// Jalali date → Julian day number
function j2d(jy, jm, jd) {
  const r = jalaliCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

// 0-based day of year → Jalali month/day
function jalaliFromDayOfYear(jy, k) {
  if (k < 186) {
    return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
  }
  const k2 = k - 186;
  return { jy, jm: 7 + div(k2, 30), jd: mod(k2, 30) + 1 };
}

// Julian day number → Jalali date
function d2j(jdn) {
  let jy = d2g(jdn).gy - 621;
  let r = jalaliCal(jy);
  let firstDay = g2d(r.gy, 3, r.march);

  if (jdn < firstDay) {
    // the date belongs to the previous Jalali year
    jy -= 1;
    r = jalaliCal(jy);
    firstDay = g2d(r.gy, 3, r.march);
  }

  return jalaliFromDayOfYear(jy, jdn - firstDay);
}

function gregorianToJalali(gy, gm, gd) {
  try {
    return d2j(g2d(gy, gm, gd));
  } catch (error) {
    return null;
  }
}

function jalaliToGregorian(jy, jm, jd) {
  return d2g(j2d(jy, jm, jd));
}

function toFaDigits(value) {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

function toEnDigits(value) {
  return String(value)
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function toIsoDate(gy, gm, gd) {
  return `${String(gy).padStart(4, '0')}-${pad2(gm)}-${pad2(gd)}`;
}

// ISO date strings are parsed by hand: `new Date('2026-12-20')` is UTC midnight,
// which is the previous day for anyone west of Greenwich.
function parseIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!match) return null;

  const gy = Number(match[1]);
  const gm = Number(match[2]);
  const gd = Number(match[3]);
  if (gy < 1900 || gy > 2100 || gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;

  const probe = new Date(gy, gm - 1, gd);
  if (probe.getFullYear() !== gy || probe.getMonth() !== gm - 1 || probe.getDate() !== gd) {
    return null;
  }
  return { gy, gm, gd };
}

// Local calendar day, not UTC — the old toISOString() version reported the
// previous day between midnight and 03:30 in Tehran.
function getTodayDate() {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function todayJalali() {
  const now = new Date();
  return gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function formatJalaliNumeric(iso) {
  const parts = parseIsoDate(iso);
  const j = parts && gregorianToJalali(parts.gy, parts.gm, parts.gd);
  if (!j) return '—';
  return toFaDigits(`${j.jy}/${pad2(j.jm)}/${pad2(j.jd)}`);
}

function formatJalaliLong(iso) {
  const parts = parseIsoDate(iso);
  const j = parts && gregorianToJalali(parts.gy, parts.gm, parts.gd);
  if (!j) return '—';
  return `${toFaDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]} ${toFaDigits(j.jy)}`;
}

// 0 = شنبه … 6 = جمعه
function persianWeekdayIndex({ gy, gm, gd }) {
  return (new Date(gy, gm - 1, gd).getDay() + 1) % 7;
}

function weekdayNameOfIso(iso) {
  const parts = parseIsoDate(iso);
  if (!parts) return '';
  return JALALI_WEEKDAYS[persianWeekdayIndex(parts)];
}

// Accepts "۱۴۰۵/۰۹/۲۹", "1405/9/29", "۱۴۰۵-۰۹-۲۹" …
function parseJalaliInput(text) {
  const normalized = toEnDigits(String(text ?? ''))
    .trim()
    .replace(/[.\-،,]/g, '/')
    .replace(/\s+/g, '');
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(normalized);
  if (!match) return null;

  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  if (jy < JALALI_MIN_YEAR || jy > JALALI_MAX_YEAR) return null;
  if (jm < 1 || jm > 12) return null;
  if (jd < 1 || jd > jalaliMonthLength(jy, jm)) return null;

  return { jy, jm, jd };
}

function jalaliInputToIso(text) {
  const j = parseJalaliInput(text);
  if (!j) return null;
  const g = jalaliToGregorian(j.jy, j.jm, j.jd);
  return toIsoDate(g.gy, g.gm, g.gd);
}

const defaultState = {
  company: {
    storeName: 'نام فروشگاه شما',
    sellerName: 'نام فروشنده',
    phone: '',
    email: '',
    address: '',
    logo: '',
    currency: 'تومان',
    taxRate: 9,
  },
  products: [],
  invoices: [],
};

const state = loadState();
const ui = {
  navItems: document.querySelectorAll('.nav-item'),
  pagePanels: document.querySelectorAll('.page-panel'),
  pageTitle: document.getElementById('pageTitle'),
  productTableBody: document.getElementById('productTableBody'),
  productPriceHeader: document.getElementById('productPriceHeader'),
  inventorySearch: document.getElementById('inventorySearch'),
  productForm: document.getElementById('productForm'),
  productFormTitle: document.getElementById('productFormTitle'),
  productId: document.getElementById('productId'),
  productName: document.getElementById('productName'),
  productSku: document.getElementById('productSku'),
  productCategory: document.getElementById('productCategory'),
  productUnit: document.getElementById('productUnit'),
  productStock: document.getElementById('productStock'),
  productPrice: document.getElementById('productPrice'),
  productMinStock: document.getElementById('productMinStock'),
  productSupplier: document.getElementById('productSupplier'),
  productDescription: document.getElementById('productDescription'),
  cancelProductEdit: document.getElementById('cancelProductEdit'),
  invoiceForm: document.getElementById('invoiceForm'),
  invoiceFormTitle: document.getElementById('invoiceFormTitle'),
  invoiceNumber: document.getElementById('invoiceNumber'),
  invoiceDate: document.getElementById('invoiceDate'),
  invoiceDateDisplay: document.getElementById('invoiceDateDisplay'),
  invoiceDateError: document.getElementById('invoiceDateError'),
  datePickerTrigger: document.getElementById('datePickerTrigger'),
  calRoot: document.getElementById('jalaliCalendar'),
  calTitle: document.getElementById('calTitle'),
  calGrid: document.getElementById('calGrid'),
  customerName: document.getElementById('customerName'),
  customerPhone: document.getElementById('customerPhone'),
  customerAddress: document.getElementById('customerAddress'),
  invoiceStatus: document.getElementById('invoiceStatus'),
  invoiceNotes: document.getElementById('invoiceNotes'),
  itemProductSelect: document.getElementById('itemProductSelect'),
  itemQty: document.getElementById('itemQty'),
  itemDiscount: document.getElementById('itemDiscount'),
  addItemBtn: document.getElementById('addItemBtn'),
  invoiceItemsBody: document.getElementById('invoiceItemsBody'),
  subtotalValue: document.getElementById('subtotalValue'),
  discountValue: document.getElementById('discountValue'),
  taxValue: document.getElementById('taxValue'),
  grandTotalValue: document.getElementById('grandTotalValue'),
  invoiceTableBody: document.getElementById('invoiceTableBody'),
  invoiceTotalHeader: document.getElementById('invoiceTotalHeader'),
  printInvoiceBtn: document.getElementById('printInvoiceBtn'),
  newInvoiceResetBtn: document.getElementById('newInvoiceResetBtn'),
  newInvoiceBtn: document.getElementById('newInvoiceBtn'),
  resetDemoBtn: document.getElementById('resetDemoBtn'),
  settingsForm: document.getElementById('settingsForm'),
  storeName: document.getElementById('storeName'),
  sellerName: document.getElementById('sellerName'),
  storePhone: document.getElementById('storePhone'),
  storeEmail: document.getElementById('storeEmail'),
  storeAddress: document.getElementById('storeAddress'),
  storeLogoUrl: document.getElementById('storeLogoUrl'),
  storeLogoUpload: document.getElementById('storeLogoUpload'),
  storeLogoPreview: document.getElementById('storeLogoPreview'),
  currency: document.getElementById('currency'),
  taxRate: document.getElementById('taxRate'),
  themeToggle: document.getElementById('themeToggle'),
  lowStockBadge: document.getElementById('lowStockBadge'),
  totalProductsStat: document.getElementById('totalProductsStat'),
  inventoryValueStat: document.getElementById('inventoryValueStat'),
  invoiceCountStat: document.getElementById('invoiceCountStat'),
  lowStockStat: document.getElementById('lowStockStat'),
  summaryList: document.getElementById('summaryList'),
  salesChart: document.getElementById('salesChart'),
  monthlyRevenueLabel: document.getElementById('monthlyRevenueLabel'),
  mobilePageTitle: document.getElementById('mobilePageTitle'),
  todayChip: document.getElementById('todayChip'),
  todayLabel: document.getElementById('todayLabel'),
  printArea: document.getElementById('printArea'),
};

let currentInvoiceId = null;
let salesChartInstance = null;

const cal = {
  open: false,
  view: { jy: 1405, jm: 1 },
  focusDay: 1,
};

initialize();

function initialize() {
  setCurrentDraftItems([]);
  bindNavigation();
  bindProductForm();
  bindInvoiceForm();
  bindDateField();
  bindSettingsForm();
  bindSearch();
  bindResetDemo();
  bindThemeToggle();
  bindLogoUpload();
  populateSettings();
  populateItemSelect();
  renderToday();
  renderAll();
}

const PAGE_NAMES = {
  dashboard: 'داشبورد',
  inventory: 'کالاها',
  invoices: 'فاکتورها',
  settings: 'تنظیمات',
};

function bindNavigation() {
  // Sidebar and bottom tab bar share .nav-item, so both stay in sync through
  // switchToSection() instead of toggling on element identity.
  ui.navItems.forEach((button) => {
    button.addEventListener('click', () => switchToSection(button.dataset.target));
  });

  ui.newInvoiceBtn.addEventListener('click', () => {
    openInvoiceForm();
    switchToSection('invoices');
  });
}

function bindSearch() {
  ui.inventorySearch.addEventListener('input', renderProducts);
}

function bindProductForm() {
  ui.productForm.addEventListener('submit', (event) => {
    event.preventDefault();

    const productData = {
      id: ui.productId.value || uid(),
      name: ui.productName.value.trim(),
      sku: ui.productSku.value.trim(),
      category: ui.productCategory.value.trim() || 'متفرقه',
      unit: ui.productUnit.value.trim() || 'عدد',
      stock: Number(ui.productStock.value) || 0,
      price: Number(ui.productPrice.value) || 0,
      minStock: Number(ui.productMinStock.value) || 0,
      supplier: ui.productSupplier.value.trim(),
      description: ui.productDescription.value.trim(),
    };

    if (!productData.name || !productData.sku) {
      return;
    }

    const existingIndex = state.products.findIndex((product) => product.id === productData.id);
    if (existingIndex >= 0) {
      state.products[existingIndex] = productData;
    } else {
      state.products.unshift(productData);
    }

    saveState();
    resetProductForm();
    renderAll();
  });

  ui.cancelProductEdit.addEventListener('click', resetProductForm);
}

function bindInvoiceForm() {
  ui.invoiceForm.addEventListener('submit', (event) => {
    event.preventDefault();

    if (!invoiceDateIsValid()) {
      showDateError('تاریخ فاکتور را به شمسی وارد کنید — نمونه: ۱۴۰۵/۰۹/۲۹');
      ui.invoiceDateDisplay.focus();
      return;
    }

    const draft = collectInvoiceFromForm();
    if (!draft.customerName || !draft.invoiceNumber || draft.items.length === 0) {
      alert('لطفاً نام مشتری، شماره فاکتور و حداقل یک کالا را وارد کنید.');
      return;
    }

    const previousInvoice = currentInvoiceId
      ? state.invoices.find((invoice) => invoice.id === currentInvoiceId)
      : null;

    const invoicePayload = {
      id: currentInvoiceId || uid(),
      invoiceNumber: draft.invoiceNumber,
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      customerAddress: draft.customerAddress,
      invoiceDate: draft.invoiceDate,
      status: draft.status,
      notes: draft.notes,
      items: draft.items,
      totals: draft.totals,
    };

    if (previousInvoice) {
      adjustInventoryForInvoice(previousInvoice, invoicePayload);
      const existingIndex = state.invoices.findIndex((invoice) => invoice.id === currentInvoiceId);
      state.invoices[existingIndex] = invoicePayload;
    } else {
      adjustInventoryForInvoice(null, invoicePayload);
      state.invoices.unshift(invoicePayload);
    }

    saveState();
    renderAll();
    resetInvoiceForm();
  });

  ui.addItemBtn.addEventListener('click', () => {
    const productId = ui.itemProductSelect.value;
    const qty = Number(ui.itemQty.value) || 1;
    const discount = Number(ui.itemDiscount.value) || 0;

    if (!productId) {
      alert('لطفاً یک کالا را انتخاب کنید.');
      return;
    }

    const product = state.products.find((item) => item.id === productId);
    if (!product) return;

    const items = currentDraftItems();
    const existingItemIndex = items.findIndex((item) => item.productId === productId);

    if (existingItemIndex >= 0) {
      const existingItem = items[existingItemIndex];
      existingItem.qty += qty;
      existingItem.discount += discount;
    } else {
      items.push({
        id: uid(),
        productId,
        name: product.name,
        qty,
        price: product.price,
        discount,
      });
    }

    setCurrentDraftItems(items);
    ui.itemQty.value = 1;
    ui.itemDiscount.value = 0;
    refreshInvoiceItemsTable();
    refreshInvoiceTotals();
  });

  ui.printInvoiceBtn.addEventListener('click', () => {
    if (!invoiceDateIsValid()) {
      showDateError('تاریخ فاکتور را به شمسی وارد کنید — نمونه: ۱۴۰۵/۰۹/۲۹');
      ui.invoiceDateDisplay.focus();
      return;
    }

    const draft = collectInvoiceFromForm();
    if (!draft.customerName || draft.items.length === 0) {
      alert('برای چاپ، فاکتور باید حداقل یک کالا داشته باشد.');
      return;
    }

    printInvoice(draft);
  });

  ui.newInvoiceResetBtn.addEventListener('click', resetInvoiceForm);
}

/* ------------------------------------------------------- Jalali date field */

function bindDateField() {
  ui.datePickerTrigger.addEventListener('click', () => {
    if (cal.open) {
      closeCalendar();
    } else {
      openCalendar();
    }
  });

  ui.calGrid.addEventListener('click', (event) => {
    const day = event.target.closest('.cal-day');
    if (!day) return;
    setInvoiceDate(day.dataset.iso);
    closeCalendar();
    ui.datePickerTrigger.focus();
  });

  ui.calGrid.addEventListener('focusin', (event) => {
    const day = event.target.closest('.cal-day');
    if (day) cal.focusDay = Number(day.dataset.day);
  });

  ui.calGrid.addEventListener('keydown', (event) => {
    const day = event.target.closest('.cal-day');
    if (!day) return;

    const delta = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 7, ArrowUp: -7 }[event.key];
    if (delta) {
      event.preventDefault();
      moveFocusByDays(delta);
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      cal.focusDay = event.key === 'Home' ? 1 : jalaliMonthLength(cal.view.jy, cal.view.jm);
      focusCalendarDay(cal.focusDay);
      return;
    }

    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      shiftCalendarView(event.key === 'PageUp' ? -1 : 1, true);
    }
  });

  document.getElementById('calPrevMonth').addEventListener('click', () => shiftCalendarView(-1, false));
  document.getElementById('calNextMonth').addEventListener('click', () => shiftCalendarView(1, false));
  document.getElementById('calPrevYear').addEventListener('click', () => shiftCalendarView(-12, false));
  document.getElementById('calNextYear').addEventListener('click', () => shiftCalendarView(12, false));
  document.getElementById('calToday').addEventListener('click', () => {
    setInvoiceDate(getTodayDate());
    closeCalendar();
    ui.datePickerTrigger.focus();
  });
  document.getElementById('calClose').addEventListener('click', () => {
    closeCalendar();
    ui.datePickerTrigger.focus();
  });

  // typed input: keep the hidden ISO value in sync whenever the text parses
  ui.invoiceDateDisplay.addEventListener('input', () => {
    const text = ui.invoiceDateDisplay.value.trim();
    if (!text) {
      ui.invoiceDate.value = '';
      clearDateError();
      return;
    }

    const iso = jalaliInputToIso(text);
    if (iso) {
      ui.invoiceDate.value = iso;
      clearDateError();
    } else {
      showDateError('تاریخ معتبر نیست — نمونه: ۱۴۰۵/۰۹/۲۹');
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (!cal.open) return;
    if (ui.calRoot.contains(event.target) || ui.datePickerTrigger.contains(event.target)) return;
    closeCalendar();
  });

  document.addEventListener('keydown', (event) => {
    if (!cal.open || event.key !== 'Escape') return;
    closeCalendar();
    ui.datePickerTrigger.focus();
  });
}

function setInvoiceDate(iso) {
  ui.invoiceDate.value = iso || '';
  ui.invoiceDateDisplay.value = iso ? formatJalaliNumeric(iso) : '';
  clearDateError();
}

function invoiceDateIsValid() {
  return Boolean(ui.invoiceDate.value) && Boolean(parseJalaliInput(ui.invoiceDateDisplay.value));
}

function showDateError(message) {
  ui.invoiceDateError.textContent = message;
  ui.invoiceDateError.hidden = false;
  ui.invoiceDateDisplay.setAttribute('aria-invalid', 'true');
}

function clearDateError() {
  ui.invoiceDateError.textContent = '';
  ui.invoiceDateError.hidden = true;
  ui.invoiceDateDisplay.removeAttribute('aria-invalid');
}

function openCalendar() {
  const parts = parseIsoDate(ui.invoiceDate.value) || parseIsoDate(getTodayDate());
  const j = (parts && gregorianToJalali(parts.gy, parts.gm, parts.gd)) || todayJalali();

  cal.view = { jy: j.jy, jm: j.jm };
  cal.focusDay = j.jd;
  renderCalendar();

  ui.calRoot.hidden = false;
  cal.open = true;
  ui.datePickerTrigger.setAttribute('aria-expanded', 'true');
  focusCalendarDay(cal.focusDay);
}

function closeCalendar() {
  if (!cal.open) return;
  ui.calRoot.hidden = true;
  cal.open = false;
  ui.datePickerTrigger.setAttribute('aria-expanded', 'false');
}

function renderCalendar() {
  const { jy, jm } = cal.view;
  const monthName = JALALI_MONTHS[jm - 1];
  const length = jalaliMonthLength(jy, jm);
  const leading = persianWeekdayIndex(jalaliToGregorian(jy, jm, 1));
  const todayIso = getTodayDate();
  const selectedIso = ui.invoiceDate.value;

  ui.calTitle.textContent = `${monthName} ${toFaDigits(jy)}`;

  const cells = [];
  for (let i = 0; i < leading; i += 1) {
    cells.push('<span class="cal-pad" aria-hidden="true"></span>');
  }

  for (let day = 1; day <= length; day += 1) {
    const g = jalaliToGregorian(jy, jm, day);
    const iso = toIsoDate(g.gy, g.gm, g.gd);
    const isToday = iso === todayIso;
    const isSelected = iso === selectedIso;
    const label = `${toFaDigits(day)} ${monthName} ${toFaDigits(jy)}${isToday ? ' — امروز' : ''}`;
    cells.push(
      `<button type="button" class="cal-day${isToday ? ' is-today' : ''}" data-iso="${iso}" `
      + `data-day="${day}" aria-selected="${isSelected}" aria-label="${label}">${toFaDigits(day)}</button>`,
    );
  }

  ui.calGrid.innerHTML = cells.join('');
}

function focusCalendarDay(day) {
  const button = ui.calGrid.querySelector(`.cal-day[data-day="${day}"]`);
  if (button) button.focus();
}

function moveFocusByDays(delta) {
  const target = d2j(j2d(cal.view.jy, cal.view.jm, cal.focusDay) + delta);
  if (target.jy < JALALI_MIN_YEAR || target.jy > JALALI_MAX_YEAR) return;

  cal.view = { jy: target.jy, jm: target.jm };
  cal.focusDay = target.jd;
  renderCalendar();
  focusCalendarDay(target.jd);
}

function shiftCalendarView(months, keepFocus) {
  let { jy, jm } = cal.view;
  jm += months;
  while (jm > 12) {
    jm -= 12;
    jy += 1;
  }
  while (jm < 1) {
    jm += 12;
    jy -= 1;
  }
  if (jy < JALALI_MIN_YEAR || jy > JALALI_MAX_YEAR) return;

  cal.view = { jy, jm };
  cal.focusDay = Math.min(cal.focusDay, jalaliMonthLength(jy, jm));
  renderCalendar();
  if (keepFocus) focusCalendarDay(cal.focusDay);
}

/* --------------------------------------------------------------- settings */

function bindSettingsForm() {
  ui.settingsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    state.company = {
      storeName: ui.storeName.value.trim(),
      sellerName: ui.sellerName.value.trim(),
      phone: ui.storePhone.value.trim(),
      email: ui.storeEmail.value.trim(),
      address: ui.storeAddress.value.trim(),
      logo: ui.storeLogoUrl.value.trim() || '',
      currency: ui.currency.value.trim() || 'تومان',
      taxRate: Number(ui.taxRate.value) || 0,
    };
    saveState();
    renderLogoPreview();
    renderAll();
  });
}

function bindThemeToggle() {
  const stored = localStorage.getItem(THEME_KEY);
  // First run on a phone that is already in system dark mode should not flash white.
  const prefersDark = window.matchMedia
    && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = stored || (prefersDark ? 'dark' : 'light');
  document.body.classList.toggle('dark-mode', theme === 'dark');
  updateThemeButtonLabel();

  document.querySelectorAll('.theme-toggle').forEach((button) => {
    button.addEventListener('click', () => {
      const isDark = document.body.classList.toggle('dark-mode');
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
      updateThemeButtonLabel();
      // the chart reads its colours from the theme tokens
      renderChart();
    });
  });
}

function bindLogoUpload() {
  ui.storeLogoUrl.addEventListener('input', () => {
    renderLogoPreview();
  });

  ui.storeLogoUpload.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      ui.storeLogoUrl.value = result;
      renderLogoPreview();
    };
    reader.readAsDataURL(file);
  });
}

function bindResetDemo() {
  ui.resetDemoBtn.addEventListener('click', () => {
    const confirmed = window.confirm('آیا می‌خواهید داده‌های نمونه را بازنشانی کنید؟');
    if (!confirmed) return;
    localStorage.removeItem(STORAGE_KEY);
    const freshState = deepClone(defaultState);
    freshState.products = freshState.products.map((product) => ({
      ...product,
      id: uid(),
    }));
    freshState.invoices = freshState.invoices.map((invoice) => ({
      ...invoice,
      id: uid(),
      items: invoice.items.map((item) => ({
        ...item,
        id: uid(),
      })),
    }));
    Object.assign(state, freshState);
    saveState();
    openInvoiceForm();
    resetProductForm();
    populateSettings();
    renderAll();
  });
}

function switchToSection(target) {
  const pageName = PAGE_NAMES[target] || 'داشبورد';

  ui.navItems.forEach((item) => {
    const isActive = item.dataset.target === target;
    item.classList.toggle('active', isActive);
    if (isActive) {
      item.setAttribute('aria-current', 'page');
    } else {
      item.removeAttribute('aria-current');
    }
  });

  ui.pagePanels.forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== target);
    panel.classList.toggle('active', panel.id === target);
  });

  ui.pageTitle.textContent = pageName;
  if (ui.mobilePageTitle) {
    ui.mobilePageTitle.textContent = pageName;
  }
  window.scrollTo(0, 0);
}

function populateSettings() {
  ui.storeName.value = state.company.storeName;
  ui.sellerName.value = state.company.sellerName;
  ui.storePhone.value = state.company.phone;
  ui.storeEmail.value = state.company.email;
  ui.storeAddress.value = state.company.address;
  ui.storeLogoUrl.value = state.company.logo || '';
  ui.currency.value = state.company.currency;
  ui.taxRate.value = state.company.taxRate;
  renderLogoPreview();
}

function renderLogoPreview() {
  const src = ui.storeLogoUrl.value.trim();
  if (src) {
    ui.storeLogoPreview.src = src;
    ui.storeLogoPreview.style.display = 'block';
  } else {
    ui.storeLogoPreview.removeAttribute('src');
    ui.storeLogoPreview.style.display = 'none';
  }
}

function updateThemeButtonLabel() {
  const isDark = document.body.classList.contains('dark-mode');
  document.querySelectorAll('.theme-toggle').forEach((button) => {
    const icon = button.querySelector('use');
    if (icon) {
      icon.setAttribute('href', isDark ? '#i-sun' : '#i-moon');
    }
    const label = button.querySelector('span');
    if (label) {
      label.textContent = isDark ? 'تم روشن' : 'تم تاریک';
    }
    button.setAttribute('aria-pressed', String(isDark));
  });
}

function renderToday() {
  const iso = getTodayDate();
  const long = formatJalaliLong(iso);
  if (ui.todayChip) {
    ui.todayChip.textContent = `امروز · ${weekdayNameOfIso(iso)} ${long}`;
  }
  if (ui.todayLabel) {
    ui.todayLabel.textContent = `· ${long}`;
  }
}

function renderAll() {
  renderDashboard();
  renderProducts();
  renderInvoiceList();
  populateItemSelect();
  refreshInvoiceItemsTable();
  refreshInvoiceTotals();
}

function renderDashboard() {
  const totalProducts = state.products.length;
  const inventoryValue = state.products.reduce((sum, product) => sum + product.stock * product.price, 0);
  const lowStockItems = state.products.filter((product) => product.stock <= product.minStock).length;
  const invoiceCount = state.invoices.length;

  ui.totalProductsStat.textContent = formatNumber(totalProducts);
  ui.inventoryValueStat.textContent = `${formatCurrency(inventoryValue)}`;
  ui.invoiceCountStat.textContent = formatNumber(invoiceCount);
  ui.lowStockStat.textContent = formatNumber(lowStockItems);
  ui.lowStockBadge.textContent = `${formatNumber(lowStockItems)} مورد`;

  const summaryData = [
    { label: 'مجموع فروش', value: `${formatCurrency(getTotalRevenue())}` },
    { label: 'پیشرفت موجودی', value: `${formatNumber(calculateStockPercent())}٪` },
    { label: 'فروش امروز', value: `${formatCurrency(getTodayRevenue())}` },
    { label: 'کالاهای کم‌موجود', value: `${formatNumber(lowStockItems)} عدد` },
  ];

  ui.summaryList.innerHTML = summaryData
    .map(
      (item) => `
        <li>
          <span>${item.label}</span>
          <strong>${item.value}</strong>
        </li>
      `,
    )
    .join('');

  renderChart();
}

function emptyRow(colspan, icon, title, hint) {
  return `
    <tr>
      <td colspan="${colspan}" class="cell-empty">
        <div class="empty-state">
          <svg class="ico" aria-hidden="true"><use href="#i-${icon}"></use></svg>
          <strong>${title}</strong>
          <span>${hint}</span>
        </div>
      </td>
    </tr>
  `;
}

function renderProducts() {
  const query = ui.inventorySearch.value.trim().toLowerCase();
  const priceLabel = `قیمت (${state.company.currency})`;
  if (ui.productPriceHeader) ui.productPriceHeader.textContent = priceLabel;

  const filteredProducts = state.products.filter((product) => {
    const haystack = `${product.name} ${product.sku} ${product.category}`.toLowerCase();
    return haystack.includes(query);
  });

  if (!filteredProducts.length) {
    ui.productTableBody.innerHTML = state.products.length
      ? emptyRow(6, 'search', 'کالایی با این جستجو پیدا نشد', 'عبارت دیگری را امتحان کنید.')
      : emptyRow(6, 'box', 'هنوز کالایی ثبت نشده است', 'از فرم کنار، اولین کالا را اضافه کنید.');
    return;
  }

  ui.productTableBody.innerHTML = filteredProducts
    .map((product) => {
      const isLow = product.stock <= product.minStock;
      // data-label feeds the CSS card layout below 560px; cell-title/cell-actions
      // are the cells that render without a label prefix.
      return `
        <tr>
          <td class="cell-title">
            <strong>${esc(product.name)}</strong><br>
            <small>${esc(product.sku)}</small>
          </td>
          <td data-label="دسته">${esc(product.category)}</td>
          <td data-label="موجودی" class="${isLow ? 'low-stock' : ''}">${formatNumber(product.stock)} ${esc(product.unit)}</td>
          <td data-label="${esc(priceLabel)}">${formatAmount(product.price)}</td>
          <td data-label="وضعیت"><span class="status-badge ${isLow ? 'status-pending' : 'status-paid'}">${isLow ? 'کمبود' : 'موجود'}</span></td>
          <td class="cell-actions">
            <button class="mini-btn edit-product-btn" data-id="${esc(product.id)}">ویرایش</button>
            <button class="mini-btn danger delete-product-btn" data-id="${esc(product.id)}">حذف</button>
          </td>
        </tr>
      `;
    })
    .join('');

  ui.productTableBody.querySelectorAll('.edit-product-btn').forEach((button) => {
    button.addEventListener('click', () => editProduct(button.dataset.id));
  });

  ui.productTableBody.querySelectorAll('.delete-product-btn').forEach((button) => {
    button.addEventListener('click', () => deleteProduct(button.dataset.id));
  });
}

function renderInvoiceList() {
  const totalLabel = `جمع (${state.company.currency})`;
  if (ui.invoiceTotalHeader) ui.invoiceTotalHeader.textContent = totalLabel;

  if (!state.invoices.length) {
    ui.invoiceTableBody.innerHTML = emptyRow(
      6, 'invoice', 'هنوز فاکتوری صادر نشده است', 'با دکمه «فاکتور جدید» شروع کنید.',
    );
    return;
  }

  ui.invoiceTableBody.innerHTML = state.invoices
    .map(
      (invoice) => `
        <tr>
          <td class="cell-title">${esc(invoice.invoiceNumber)}</td>
          <td data-label="مشتری">${esc(invoice.customerName)}</td>
          <td data-label="تاریخ">${formatJalaliNumeric(invoice.invoiceDate)}</td>
          <td data-label="${esc(totalLabel)}">${formatAmount(invoice.totals.total)}</td>
          <td data-label="وضعیت">
            <span class="status-badge ${statusClass(invoice.status)}">${statusLabel(invoice.status)}</span>
          </td>
          <td class="cell-actions">
            <button class="mini-btn edit-invoice-btn" data-id="${esc(invoice.id)}">ویرایش</button>
            <button class="mini-btn danger delete-invoice-btn" data-id="${esc(invoice.id)}">حذف</button>
          </td>
        </tr>
      `,
    )
    .join('');

  ui.invoiceTableBody.querySelectorAll('.edit-invoice-btn').forEach((button) => {
    button.addEventListener('click', () => openInvoiceForEditing(button.dataset.id));
  });

  ui.invoiceTableBody.querySelectorAll('.delete-invoice-btn').forEach((button) => {
    button.addEventListener('click', () => deleteInvoice(button.dataset.id));
  });
}

function populateItemSelect() {
  ui.itemProductSelect.innerHTML = '<option value="">انتخاب کالا</option>' +
    state.products
      .map(
        (product) => `<option value="${esc(product.id)}">${esc(product.name)} (${formatNumber(product.stock)} موجود)</option>`,
      )
      .join('');
}

function currentDraftItems() {
  const existing = ui.invoiceItemsBody.dataset.items || '[]';
  try {
    return JSON.parse(existing);
  } catch (error) {
    return [];
  }
}

function setCurrentDraftItems(items) {
  ui.invoiceItemsBody.dataset.items = JSON.stringify(items);
}

function refreshInvoiceItemsTable() {
  const items = currentDraftItems();
  if (!items.length) {
    ui.invoiceItemsBody.innerHTML = `
      <tr>
        <td colspan="6" class="cell-empty">هنوز کالایی اضافه نشده است.</td>
      </tr>
    `;
    return;
  }

  ui.invoiceItemsBody.innerHTML = items
    .map(
      (item) => `
        <tr>
          <td class="cell-title">${esc(item.name)}</td>
          <td data-label="تعداد">${formatNumber(item.qty)}</td>
          <td data-label="قیمت واحد">${formatCurrency(item.price)}</td>
          <td data-label="تخفیف">${formatCurrency(item.discount)}</td>
          <td data-label="جمع">${formatCurrency(item.qty * item.price - item.discount)}</td>
          <td class="cell-actions">
            <button class="mini-btn danger remove-item-btn" data-item-id="${esc(item.id)}">حذف</button>
          </td>
        </tr>
      `,
    )
    .join('');

  ui.invoiceItemsBody.querySelectorAll('.remove-item-btn').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.itemId;
      const updatedItems = currentDraftItems().filter((item) => item.id !== id);
      setCurrentDraftItems(updatedItems);
      refreshInvoiceItemsTable();
      refreshInvoiceTotals();
    });
  });
}

function refreshInvoiceTotals() {
  const items = currentDraftItems();
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const discount = items.reduce((sum, item) => sum + item.discount, 0);
  const taxRate = Number(state.company.taxRate || 0) / 100;
  const tax = (subtotal - discount) * taxRate;
  const total = subtotal - discount + tax;

  ui.subtotalValue.textContent = formatCurrency(subtotal);
  ui.discountValue.textContent = formatCurrency(discount);
  ui.taxValue.textContent = formatCurrency(tax);
  ui.grandTotalValue.textContent = formatCurrency(total);
}

function collectInvoiceFromForm() {
  const items = currentDraftItems();
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const discount = items.reduce((sum, item) => sum + item.discount, 0);
  const taxRate = Number(state.company.taxRate || 0) / 100;
  const tax = (subtotal - discount) * taxRate;
  const total = subtotal - discount + tax;

  return {
    invoiceNumber: ui.invoiceNumber.value.trim(),
    customerName: ui.customerName.value.trim(),
    customerPhone: ui.customerPhone.value.trim(),
    customerAddress: ui.customerAddress.value.trim(),
    invoiceDate: ui.invoiceDate.value || getTodayDate(),
    status: ui.invoiceStatus.value,
    notes: ui.invoiceNotes.value.trim(),
    items,
    totals: {
      subtotal,
      discount,
      tax,
      total,
    },
  };
}

function resetProductForm() {
  ui.productForm.reset();
  ui.productId.value = '';
  ui.productStock.value = 0;
  ui.productPrice.value = 0;
  ui.productMinStock.value = 0;
  ui.productUnit.value = 'عدد';
  ui.productFormTitle.textContent = 'افزودن کالا';
}

function resetInvoiceForm() {
  currentInvoiceId = null;
  setCurrentDraftItems([]);
  ui.invoiceForm.reset();
  setInvoiceDate(getTodayDate());
  ui.invoiceStatus.value = 'draft';
  ui.invoiceFormTitle.textContent = 'ایجاد فاکتور جدید';
  closeCalendar();
  refreshInvoiceItemsTable();
  refreshInvoiceTotals();
}

function openInvoiceForm() {
  ui.invoiceNumber.value = generateInvoiceNumber();
  setInvoiceDate(getTodayDate());
  ui.customerName.value = '';
  ui.customerPhone.value = '';
  ui.customerAddress.value = '';
  ui.invoiceStatus.value = 'draft';
  ui.invoiceNotes.value = '';
  setCurrentDraftItems([]);
  refreshInvoiceItemsTable();
  refreshInvoiceTotals();
}

function openInvoiceForEditing(invoiceId) {
  const invoice = state.invoices.find((item) => item.id === invoiceId);
  if (!invoice) return;

  currentInvoiceId = invoiceId;
  ui.invoiceNumber.value = invoice.invoiceNumber;
  setInvoiceDate(parseIsoDate(invoice.invoiceDate) ? invoice.invoiceDate : getTodayDate());
  ui.customerName.value = invoice.customerName;
  ui.customerPhone.value = invoice.customerPhone;
  ui.customerAddress.value = invoice.customerAddress;
  ui.invoiceStatus.value = invoice.status;
  ui.invoiceNotes.value = invoice.notes;
  setCurrentDraftItems(invoice.items.map((item) => ({ ...item })));
  ui.invoiceFormTitle.textContent = 'ویرایش فاکتور';
  refreshInvoiceItemsTable();
  refreshInvoiceTotals();
  switchToSection('invoices');
}

function editProduct(productId) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;

  ui.productId.value = product.id;
  ui.productName.value = product.name;
  ui.productSku.value = product.sku;
  ui.productCategory.value = product.category;
  ui.productUnit.value = product.unit;
  ui.productStock.value = product.stock;
  ui.productPrice.value = product.price;
  ui.productMinStock.value = product.minStock;
  ui.productSupplier.value = product.supplier;
  ui.productDescription.value = product.description;
  ui.productFormTitle.textContent = 'ویرایش کالا';
  switchToSection('inventory');
}

function deleteProduct(productId) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;

  const shouldDelete = window.confirm(`آیا می‌خواهید کالا ${product.name} را حذف کنید؟`);
  if (!shouldDelete) return;

  state.products = state.products.filter((item) => item.id !== productId);
  state.invoices = state.invoices.map((invoice) => ({
    ...invoice,
    items: invoice.items.filter((item) => item.productId !== productId),
  }));
  saveState();
  renderAll();
}

function deleteInvoice(invoiceId) {
  const invoice = state.invoices.find((item) => item.id === invoiceId);
  if (!invoice) return;

  const confirmed = window.confirm(`آیا می‌خواهید فاکتور ${invoice.invoiceNumber} را حذف کنید؟`);
  if (!confirmed) return;

  adjustInventoryForInvoice(invoice, null, true);
  state.invoices = state.invoices.filter((item) => item.id !== invoiceId);
  saveState();
  renderAll();
}

function adjustInventoryForInvoice(previousInvoice, nextInvoice, isDelete = false) {
  const inventoryMap = new Map(state.products.map((product) => [product.id, { ...product }]));

  if (previousInvoice && !isDelete) {
    previousInvoice.items.forEach((item) => {
      const product = inventoryMap.get(item.productId);
      if (product) product.stock += Number(item.qty || 0);
    });
  }

  if (isDelete && previousInvoice) {
    previousInvoice.items.forEach((item) => {
      const product = inventoryMap.get(item.productId);
      if (product) product.stock += Number(item.qty || 0);
    });
    return finalizeInventoryMap(inventoryMap);
  }

  if (nextInvoice) {
    nextInvoice.items.forEach((item) => {
      const product = inventoryMap.get(item.productId);
      if (product) product.stock -= Number(item.qty || 0);
    });
  }

  finalizeInventoryMap(inventoryMap);
}

function finalizeInventoryMap(inventoryMap) {
  state.products = Array.from(inventoryMap.values()).map((product) => ({
    ...product,
    stock: Math.max(product.stock, 0),
  }));
}

function generateInvoiceNumber() {
  const lastInvoice = [...state.invoices].sort((a, b) => Number(b.invoiceNumber.split('-')[1] || 0) - Number(a.invoiceNumber.split('-')[1] || 0))[0];
  const numeric = Number(lastInvoice?.invoiceNumber?.split('-')[1] || 1000) + 1;
  return `INV-${numeric}`;
}

/* ------------------------------------------------------------------ chart */

function chartIsNarrow() {
  return window.innerWidth < 640;
}

function applyResponsiveTicks(chart) {
  const narrow = chartIsNarrow();
  chart.options.scales.x.ticks.font = { size: narrow ? 11 : 12, family: 'Vazirmatn, sans-serif' };
  chart.options.scales.x.ticks.maxTicksLimit = narrow ? 4 : 12;
  chart.options.scales.y.ticks.font = { size: narrow ? 11 : 12, family: 'Vazirmatn, sans-serif' };
  chart.options.scales.y.ticks.maxTicksLimit = narrow ? 4 : 8;
}

function themeColor(name, fallback) {
  const value = getComputedStyle(document.body).getPropertyValue(name).trim();
  return value || fallback;
}

function withAlpha(hex, alpha) {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return hex;
  const int = parseInt(match[1], 16);
  return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
}

// The chart shows the twelve Jalali months of one year: the year of the most
// recent invoice, or the current year when nothing has been sold yet.
function chartJalaliYear() {
  let latest = '';
  state.invoices.forEach((invoice) => {
    const parts = parseIsoDate(invoice.invoiceDate);
    if (!parts) return;
    const iso = toIsoDate(parts.gy, parts.gm, parts.gd);
    if (iso > latest) latest = iso;
  });

  if (!latest) return todayJalali().jy;
  const parts = parseIsoDate(latest);
  return gregorianToJalali(parts.gy, parts.gm, parts.gd).jy;
}

function renderChart() {
  // Chart.js is vendored locally, but a broken file must not take the rest of
  // the dashboard down with it.
  if (typeof Chart === 'undefined') {
    showChartFallback();
    return;
  }

  const year = chartJalaliYear();
  const revenueByMonth = new Array(12).fill(0);
  state.invoices.forEach((invoice) => {
    const parts = parseIsoDate(invoice.invoiceDate);
    if (!parts) return;
    const j = gregorianToJalali(parts.gy, parts.gm, parts.gd);
    if (!j || j.jy !== year) return;
    revenueByMonth[j.jm - 1] += Number(invoice.totals?.total || 0);
  });

  const currencyUnit = state.company.currency;
  const amber = themeColor('--amber', '#ffb300');
  const amberDeep = themeColor('--amber-deep', '#d98c00');
  const ink = themeColor('--ink', '#141a22');
  const muted = themeColor('--muted', '#5f5747');
  const line = themeColor('--line', '#ddd2bc');

  const dataset = {
    label: 'درآمد ماهانه',
    data: revenueByMonth,
    backgroundColor: withAlpha(amber, 0.6),
    borderColor: amberDeep,
    borderWidth: 1.5,
    borderRadius: 6,
    borderSkipped: false,
  };

  if (salesChartInstance) {
    salesChartInstance.data.labels = JALALI_MONTHS;
    salesChartInstance.data.datasets[0] = dataset;
    salesChartInstance.options.scales.x.ticks.color = muted;
    salesChartInstance.options.scales.y.ticks.color = muted;
    salesChartInstance.options.scales.y.grid.color = line;
    applyResponsiveTicks(salesChartInstance);
    salesChartInstance.update();
  } else {
    salesChartInstance = new Chart(ui.salesChart, {
      type: 'bar',
      data: {
        labels: JALALI_MONTHS,
        datasets: [dataset],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        // Android shows/hides the URL bar while scrolling, which otherwise
        // fires a resize storm through Chart.js.
        resizeDelay: 150,
        plugins: {
          legend: { display: false },
          tooltip: { rtl: true, textDirection: 'rtl' },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              autoSkip: true,
              maxRotation: 0,
              color: muted,
              font: { size: 12, family: 'Vazirmatn, sans-serif' },
            },
          },
          y: {
            grid: { color: line },
            ticks: {
              maxTicksLimit: 8,
              color: muted,
              font: { size: 12, family: 'Vazirmatn, sans-serif' },
              callback: (value) => formatCurrency(value).replace(currencyUnit, '').trim(),
            },
          },
        },
      },
    });
    applyResponsiveTicks(salesChartInstance);
  }

  ui.monthlyRevenueLabel.textContent = `سال ${toFaDigits(year)}`;
}

function showChartFallback() {
  const canvas = ui.salesChart;
  if (!canvas || canvas.parentElement.querySelector('.chart-fallback')) {
    return;
  }
  const note = document.createElement('p');
  note.className = 'chart-fallback';
  note.textContent = 'نمودار فروش بارگذاری نشد؛ بقیه بخش‌های داشبورد کار می‌کنند.';
  canvas.style.display = 'none';
  canvas.parentElement.appendChild(note);
}

let chartResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(chartResizeTimer);
  chartResizeTimer = setTimeout(() => {
    if (salesChartInstance) {
      applyResponsiveTicks(salesChartInstance);
      salesChartInstance.update();
    }
  }, 200);
});

/* -------------------------------------------------------------- analytics */

function getTotalRevenue() {
  return state.invoices.reduce((sum, invoice) => sum + Number(invoice.totals.total || 0), 0);
}

function getTodayRevenue() {
  const today = getTodayDate();
  return state.invoices
    .filter((invoice) => invoice.invoiceDate === today)
    .reduce((sum, invoice) => sum + Number(invoice.totals.total || 0), 0);
}

function calculateStockPercent() {
  if (!state.products.length) return 0;
  const total = state.products.reduce((sum, product) => sum + product.stock, 0);
  const target = state.products.reduce((sum, product) => sum + (product.minStock || 0), 0);
  if (!target) return 100;
  return Math.min(100, Math.round((total / (target || 1)) * 100));
}

function statusClass(status) {
  return {
    paid: 'status-paid',
    pending: 'status-pending',
    draft: 'status-draft',
  }[status] || 'status-draft';
}

function statusLabel(status) {
  return {
    paid: 'پرداخت شده',
    pending: 'در انتظار پرداخت',
    draft: 'پیش‌نویس',
  }[status] || 'پیش‌نویس';
}

/* ------------------------------------------------------------------ print */

// Android's WebView has no print handler, so window.print() is a silent no-op
// inside the packaged app. There we write a self-contained invoice file and hand
// it to the system share sheet (Chrome -> Print, or any messaging/PDF app).
function nativeCapacitor() {
  return window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function'
    && window.Capacitor.isNativePlatform()
    ? window.Capacitor
    : null;
}

function printInvoice(invoice) {
  const markup = generateInvoiceHtml(invoice);
  const cap = nativeCapacitor();

  if (cap && cap.Plugins && cap.Plugins.Filesystem && cap.Plugins.Share) {
    shareInvoiceFile(cap.Plugins, markup, invoice);
    return;
  }

  if (!ui.printArea) {
    window.print();
    return;
  }

  ui.printArea.innerHTML = markup;
  ui.printArea.setAttribute('aria-hidden', 'false');
  window.print();
}

const INVOICE_PRINT_CSS = `
  body { margin: 0; padding: 24px; background: #fff; color: #141a22;
         font-family: "Vazirmatn", "Segoe UI", Tahoma, sans-serif; }
  .print-invoice { max-width: 800px; margin: 0 auto; }
  .p-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
            border-bottom: 2px solid #141a22; padding-bottom: 14px; margin-bottom: 16px; }
  .p-brand-wrap { display: flex; align-items: center; gap: 12px; }
  .p-logo { width: 84px; height: 60px; object-fit: contain; border: 1px solid #e5e7eb;
            border-radius: 10px; background: #f8fafc; display: grid; place-items: center;
            font-weight: 800; color: #334155; }
  .p-brand { font-size: 22px; font-weight: 800; }
  .p-meta { font-size: 12px; line-height: 1.8; color: #334155; text-align: left; }
  .p-boxes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
  .p-box { border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px 12px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th, td { border-bottom: 1px solid #e5e7eb; padding: 8px 6px; text-align: right; font-size: 13px; }
  th { background: #f8fafc; font-weight: 700; }
  .p-totals { margin-top: 14px; display: grid; gap: 6px; font-size: 13px; }
  .p-totals > div { display: flex; justify-content: space-between; }
  .p-grand { border-top: 2px solid #141a22; padding-top: 8px; font-size: 17px; font-weight: 800; }
`;

async function shareInvoiceFile(plugins, markup, invoice) {
  const number = invoice.invoiceNumber || 'draft';
  const doc = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8" />`
    + `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />`
    + `<title>فاکتور ${esc(number)}</title><style>${INVOICE_PRINT_CSS}</style></head>`
    + `<body>${markup}</body></html>`;

  try {
    const written = await plugins.Filesystem.writeFile({
      path: `anbarchi-invoice-${number}.html`,
      data: doc,
      directory: plugins.Filesystem.Directory.Cache,
    });

    await plugins.Share.share({
      title: `فاکتور ${number}`,
      text: 'برای چاپ، فایل را در Chrome باز کنید و Print را بزنید.',
      url: written.uri,
      dialogTitle: 'چاپ یا ارسال فاکتور',
    });
  } catch (error) {
    alert('ارسال فاکتور ناموفق بود: ' + (error && error.message ? error.message : error));
  }
}

window.addEventListener('afterprint', () => {
  if (ui.printArea) {
    ui.printArea.innerHTML = '';
    ui.printArea.setAttribute('aria-hidden', 'true');
  }
});

function generateInvoiceHtml(invoice) {
  const company = state.company;
  const logoMarkup = company.logo
    ? `<img class="p-logo" src="${esc(company.logo)}" alt="لوگوی فروشگاه" />`
    : `<div class="p-logo">${esc((company.storeName || 'فروشگاه').slice(0, 2))}</div>`;

  const itemRows = invoice.items
    .map(
      (item) => `
        <tr>
          <td>${esc(item.name)}</td>
          <td>${formatNumber(item.qty)}</td>
          <td>${formatCurrency(item.price)}</td>
          <td>${formatCurrency(item.discount)}</td>
          <td>${formatCurrency(item.qty * item.price - item.discount)}</td>
        </tr>
      `,
    )
    .join('');

  return `
    <div class="print-invoice" dir="rtl">
      <div class="p-head">
        <div class="p-brand-wrap">
          ${logoMarkup}
          <div>
            <div class="p-brand">${esc(company.storeName)}</div>
            <div>فروشنده: ${esc(company.sellerName)}</div>
          </div>
        </div>
        <div class="p-meta">
          <div>آدرس: ${esc(company.address) || '---'}</div>
          <div>تلفن: ${esc(company.phone) || '---'}</div>
          <div>ایمیل: ${esc(company.email) || '---'}</div>
        </div>
      </div>

      <div class="p-boxes">
        <div class="p-box"><strong>شماره فاکتور:</strong> ${esc(invoice.invoiceNumber)}</div>
        <div class="p-box"><strong>تاریخ:</strong> ${formatJalaliLong(invoice.invoiceDate)}</div>
        <div class="p-box"><strong>نام مشتری:</strong> ${esc(invoice.customerName)}</div>
        <div class="p-box"><strong>شماره تماس:</strong> ${esc(invoice.customerPhone) || '---'}</div>
      </div>

      <div class="p-box"><strong>آدرس:</strong> ${esc(invoice.customerAddress) || '---'}</div>
      ${invoice.notes ? `<div class="p-box" style="margin-top:10px"><strong>توضیحات:</strong> ${esc(invoice.notes)}</div>` : ''}

      <table>
        <thead>
          <tr>
            <th>کالا</th>
            <th>تعداد</th>
            <th>قیمت واحد</th>
            <th>تخفیف</th>
            <th>جمع</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>

      <div class="p-totals">
        <div><span>جمع جزء:</span><strong>${formatCurrency(invoice.totals.subtotal)}</strong></div>
        <div><span>تخفیف:</span><strong>${formatCurrency(invoice.totals.discount)}</strong></div>
        <div><span>مالیات:</span><strong>${formatCurrency(invoice.totals.tax)}</strong></div>
        <div class="p-grand"><span>جمع نهایی:</span><strong>${formatCurrency(invoice.totals.total)}</strong></div>
      </div>
    </div>
  `;
}

/* ------------------------------------------------------------- persistence */

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  try {
    const savedData = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!savedData) return deepClone(defaultState);
    return savedData;
  } catch (error) {
    return deepClone(defaultState);
  }
}

function formatCurrency(value) {
  // Using currency: 'IRR' rendered "… ریال" and then appended the configured
  // unit, so every amount read "۱۲۰٬۰۰۰ ریال تومان". Format the number only.
  const amount = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 })
    .format(Number(value || 0));
  return `${amount} ${state.company.currency}`;
}

function formatNumber(value) {
  return new Intl.NumberFormat('fa-IR').format(Number(value || 0));
}

// Table cells drop the currency unit — the unit lives in the column header so
// amounts stay on one line instead of wrapping under the number.
function formatAmount(value) {
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 })
    .format(Number(value || 0));
}

window.addEventListener('DOMContentLoaded', () => {
  resetInvoiceForm();
  populateSettings();
  renderToday();
  renderAll();
});

window.addEventListener('storage', () => {
  const nextState = loadState();
  Object.assign(state, nextState);
  renderAll();
});

function ensureProductReferenceValid() {
  state.invoices.forEach((invoice) => {
    invoice.items = invoice.items.filter((item) => !item.productId
      || state.products.some((product) => product.id === item.productId));
  });
}

ensureProductReferenceValid();
