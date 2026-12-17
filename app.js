const STORAGE_KEY = 'anbarchi-data-v1';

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
  printArea: document.getElementById('printArea'),
};

let currentInvoiceId = null;
let salesChartInstance = null;

initialize();

function initialize() {
  setCurrentDraftItems([]);
  bindNavigation();
  bindProductForm();
  bindInvoiceForm();
  bindSettingsForm();
  bindSearch();
  bindResetDemo();
  bindThemeToggle();
  bindLogoUpload();
  populateSettings();
  populateItemSelect();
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
    const draft = collectInvoiceFromForm();
    if (!draft.customerName || draft.items.length === 0) {
      alert('برای چاپ، فاکتور باید حداقل یک کالا داشته باشد.');
      return;
    }

    printInvoice(draft);
  });

  ui.newInvoiceResetBtn.addEventListener('click', resetInvoiceForm);
}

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
  const stored = localStorage.getItem('anbarchi-theme');
  // First run on a phone that is already in system dark mode should not flash white.
  const prefersDark = window.matchMedia
    && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = stored || (prefersDark ? 'dark' : 'light');
  document.body.classList.toggle('dark-mode', theme === 'dark');
  updateThemeButtonLabel();

  document.querySelectorAll('.theme-toggle').forEach((button) => {
    button.addEventListener('click', () => {
      const isDark = document.body.classList.toggle('dark-mode');
      localStorage.setItem('anbarchi-theme', isDark ? 'dark' : 'light');
      updateThemeButtonLabel();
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
    const icon = button.querySelector('i');
    if (icon) {
      icon.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    }
    const label = button.querySelector('span');
    if (label) {
      label.textContent = isDark ? 'تم روشن' : 'تم تاریک';
    }
    button.setAttribute('aria-pressed', String(isDark));
  });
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
    { label: 'پیشرفت موجودی', value: `${calculateStockPercent()}%` },
    { label: 'خروجی امروز', value: `${formatCurrency(getTodayRevenue())}` },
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

function renderProducts() {
  const query = ui.inventorySearch.value.trim().toLowerCase();
  const filteredProducts = state.products.filter((product) => {
    const haystack = `${product.name} ${product.sku} ${product.category}`.toLowerCase();
    return haystack.includes(query);
  });

  ui.productTableBody.innerHTML = filteredProducts
    .map((product) => {
      const statusClass = product.stock <= product.minStock ? 'low-stock' : '';
      const statusText = product.stock <= product.minStock ? 'کمبود' : 'پیشرفته';
      // data-label feeds the CSS card layout below 560px; cell-title/cell-actions
      // are the cells that render without a label prefix.
      return `
        <tr>
          <td class="cell-title">
            <strong>${esc(product.name)}</strong><br>
            <small>${esc(product.sku)}</small>
          </td>
          <td data-label="دسته">${esc(product.category)}</td>
          <td data-label="موجودی" class="${statusClass}">${formatNumber(product.stock)} ${esc(product.unit)}</td>
          <td data-label="قیمت">${formatCurrency(product.price)}</td>
          <td data-label="وضعیت"><span class="status-badge ${product.stock <= product.minStock ? 'status-pending' : 'status-paid'}">${statusText}</span></td>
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
  ui.invoiceTableBody.innerHTML = state.invoices
    .map(
      (invoice) => `
        <tr>
          <td class="cell-title">${esc(invoice.invoiceNumber)}</td>
          <td data-label="مشتری">${esc(invoice.customerName)}</td>
          <td data-label="تاریخ">${formatDate(invoice.invoiceDate)}</td>
          <td data-label="جمع">${formatCurrency(invoice.totals.total)}</td>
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
  ui.invoiceDate.value = getTodayDate();
  ui.invoiceStatus.value = 'draft';
  ui.invoiceFormTitle.textContent = 'ایجاد فاکتور جدید';
  refreshInvoiceItemsTable();
  refreshInvoiceTotals();
}

function openInvoiceForm() {
  ui.invoiceNumber.value = generateInvoiceNumber();
  ui.invoiceDate.value = getTodayDate();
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
  ui.invoiceDate.value = invoice.invoiceDate;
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

function chartIsNarrow() {
  return window.innerWidth < 640;
}

function applyResponsiveTicks(chart) {
  const narrow = chartIsNarrow();
  chart.options.scales.x.ticks.font = { size: narrow ? 10 : 12 };
  chart.options.scales.x.ticks.maxTicksLimit = narrow ? 4 : 12;
  chart.options.scales.y.ticks.font = { size: narrow ? 10 : 12 };
  chart.options.scales.y.ticks.maxTicksLimit = narrow ? 4 : 8;
}

function renderChart() {
  // Chart.js comes from a CDN; on flaky mobile data it can fail to load and
  // must not take the rest of the dashboard down with it.
  if (typeof Chart === 'undefined') {
    showChartFallback();
    return;
  }

  const revenueByMonth = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  state.invoices.forEach((invoice) => {
    const date = new Date(invoice.invoiceDate);
    const monthIndex = date.getMonth();
    if (!Number.isNaN(monthIndex)) {
      revenueByMonth[monthIndex] += Number(invoice.totals.total || 0);
    }
  });

  const labels = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  const currencyUnit = state.company.currency;

  if (salesChartInstance) {
    salesChartInstance.data.labels = labels;
    salesChartInstance.data.datasets[0].data = revenueByMonth;
    applyResponsiveTicks(salesChartInstance);
    salesChartInstance.update();
  } else {
    salesChartInstance = new Chart(ui.salesChart, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'درآمد ماهانه',
          data: revenueByMonth,
          backgroundColor: 'rgba(79, 70, 229, 0.3)',
          borderRadius: 10,
          borderSkipped: false,
          borderColor: 'rgba(79, 70, 229, 0.8)',
          borderWidth: 1,
        }],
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
              font: { size: 12 },
            },
          },
          y: {
            ticks: {
              maxTicksLimit: 8,
              font: { size: 12 },
              callback: (value) => formatCurrency(value).replace(currencyUnit, '').trim(),
            },
          },
        },
      },
    });
    applyResponsiveTicks(salesChartInstance);
  }

  ui.monthlyRevenueLabel.textContent = `${new Date().toLocaleDateString('fa-IR', { month: 'long' })} ${new Date().getFullYear()}`;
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
  body { margin: 0; padding: 24px; background: #fff; color: #111827;
         font-family: "Vazirmatn", "Segoe UI", Tahoma, sans-serif; }
  .print-invoice { max-width: 800px; margin: 0 auto; }
  .p-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
            border-bottom: 2px solid #e5e7eb; padding-bottom: 14px; margin-bottom: 16px; }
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
  .p-grand { border-top: 2px solid #e5e7eb; padding-top: 8px; font-size: 17px; font-weight: 800; }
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
        <div class="p-box"><strong>تاریخ:</strong> ${formatDate(invoice.invoiceDate)}</div>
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

function formatDate(dateString) {
  const parsed = dateString ? new Date(dateString) : new Date();
  return parsed.toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

window.addEventListener('DOMContentLoaded', () => {
  resetInvoiceForm();
  populateSettings();
  renderAll();
});

window.addEventListener('storage', () => {
  const nextState = loadState();
  Object.assign(state, nextState);
  renderAll();
});

function ensureProductReferenceValid() {
  state.invoices.forEach((invoice) => {
    invoice.items = invoice.items.filter((item) => item.productId && state.products.some((product) => product.id === item.productId) || !item.productId);
  });
}

ensureProductReferenceValid();
