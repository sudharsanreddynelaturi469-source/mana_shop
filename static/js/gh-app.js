/* Mana Shop — Standalone Static HTML/CSS/JS Edition for GitHub Pages (localStorage) */
(function () {
  "use strict";

  const STORAGE_KEY = "manashop_gh_v1";
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function nowIso() {
    const d = new Date();
    const h = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    const s = String(d.getSeconds()).padStart(2, "0");
    return `${todayIso()} ${h}:${min}:${s}`;
  }

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function num(val) {
    const n = parseFloat(val);
    return Number.isFinite(n) ? n : 0;
  }

  function fmtDmy(val) {
    if (!val) return "";
    const text = String(val).trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (!m) return text;
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function fmtDmyDt(val) {
    if (!val) return "";
    const text = String(val).trim();
    const d = fmtDmy(text);
    const rest = text.slice(10).replace(/^[T\s]+/, "");
    if (rest && !rest.startsWith("00:00")) {
      return `${d} ${rest.slice(0, 5)}`;
    }
    return d;
  }

  function fmtInr(val) {
    const n = Math.round(num(val) * 100) / 100;
    const sign = n < 0 ? "-" : "";
    const abs = Math.abs(n);
    const isWhole = Math.abs(abs - Math.round(abs)) < 0.005;
    const formatted = abs.toLocaleString("en-IN", {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2,
    });
    return `${sign}₹${formatted}`;
  }

  function fmtQty(val) {
    const v = num(val);
    if (Math.abs(v - Math.round(v)) < 1e-6) return String(Math.round(v));
    return v.toFixed(2).replace(/\.?0+$/, "");
  }

  function daysLeft(deletedAt) {
    if (!deletedAt) return 0;
    const d = new Date(String(deletedAt).replace(" ", "T"));
    if (isNaN(d.getTime())) return 30;
    const diffDays = (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24);
    return Math.max(0, Math.ceil(30 - diffDays));
  }

  /* ---------------- Telugu Phonetic & Number Helpers ---------------- */
  const TELUGU_TRANSLIT = {
    "అ": "a", "ఆ": "aa", "ఇ": "i", "ఈ": "ee", "ఉ": "u", "ఊ": "oo", "ఋ": "ru",
    "ఎ": "e", "ఏ": "e", "ఐ": "ai", "ఒ": "o", "ఓ": "o", "ఔ": "au",
    "క": "k", "ఖ": "kh", "గ": "g", "ఘ": "gh",
    "చ": "ch", "ఛ": "ch", "జ": "j", "ఝ": "jh",
    "ట": "t", "ఠ": "th", "డ": "d", "ఢ": "dh", "ణ": "n",
    "త": "t", "థ": "th", "ద": "d", "ధ": "dh", "న": "n",
    "ప": "p", "ఫ": "ph", "బ": "b", "భ": "bh", "మ": "m",
    "య": "y", "ర": "r", "ల": "l", "వ": "v", "శ": "sh", "ష": "sh", "స": "s", "హ": "h",
    "ళ": "l", "క్ష": "ksh", "ఱ": "r",
    "ా": "a", "ి": "i", "ీ": "ee", "ు": "u", "ూ": "oo", "ృ": "ru",
    "ె": "e", "ే": "e", "ై": "ai", "ొ": "o", "ో": "o", "ౌ": "au",
    "ం": "m", "ః": "h", "్": "",
  };
  const TELUGU_CONSONANTS = new Set("కఖగఘచఛజఝటఠడఢణతథదధనపఫబభమయరలవశషసహళఱ");
  const TELUGU_MATRAS = new Set("ాిీుూృెేైొోౌ్");
  const TELUGU_DIGITS = { "౦": "0", "౧": "1", "౨": "2", "౩": "3", "౪": "4", "౫": "5", "౬": "6", "౭": "7", "౮": "8", "౯": "9" };
  const NUM_WORDS = {
    "అర": 0.5, "ఒక": 1, "ఒకటి": 1, "oka": 1, "one": 1,
    "రెండు": 2, "rendu": 2, "two": 2, "మూడు": 3, "moodu": 3, "three": 3,
    "నాలుగు": 4, "naalugu": 4, "four": 4, "ఐదు": 5, "aidu": 5, "five": 5,
    "ఆరు": 6, "aaru": 6, "six": 6, "ఏడు": 7, "edu": 7, "seven": 7,
    "ఎనిమిది": 8, "enimidi": 8, "eight": 8, "తొమ్మిది": 9, "tommidi": 9, "nine": 9,
    "పది": 10, "padi": 10, "ten": 10, "ఇరవై": 20, "iravai": 20, "twenty": 20,
    "ముప్పై": 30, "muppai": 30, "thirty": 30, "నలభై": 40, "nalabhai": 40, "forty": 40,
    "యాభై": 50, "yabhai": 50, "fifty": 50, "అరవై": 60, "aravai": 60, "sixty": 60,
    "డెబ్బై": 70, "debbai": 70, "seventy": 70, "ఎనభై": 80, "enabhai": 80, "eighty": 80,
    "తొంభై": 90, "tombhai": 90, "ninety": 90,
    "వంద": 100, "వందలు": 100, "వందల": 100, "vanda": 100, "hundred": 100,
    "వెయ్యి": 1000, "వేలు": 1000, "వేల": 1000, "veyyi": 1000, "thousand": 1000,
  };
  const PRODUCT_ALIASES = {
    "బియ్యం": ["rice", "biyyam"], "పప్పు": ["dal", "pappu", "toor"],
    "నూనె": ["oil", "noone"], "చక్కెర": ["sugar", "chekkera"],
    "పంచదార": ["sugar", "panchadara"], "ఉప్పు": ["salt", "uppu"],
    "కారం": ["chilli", "mirchi", "karam"], "పసుపు": ["turmeric", "pasupu"],
    "సబ్బు": ["soap", "sabbu"], "టీ": ["tea", "chai"],
    "పాలు": ["milk", "paalu"], "గోధుమ": ["wheat", "atta"],
  };

  function transliterateTe(text) {
    if (!text) return "";
    const chars = Array.from(String(text));
    const out = [];
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (TELUGU_TRANSLIT[ch] !== undefined) {
        out.push(TELUGU_TRANSLIT[ch]);
        if (TELUGU_CONSONANTS.has(ch)) {
          const nxt = chars[i + 1] || "";
          if (!TELUGU_MATRAS.has(nxt)) out.push("a");
        }
      } else {
        out.push(TELUGU_DIGITS[ch] || ch);
      }
    }
    return out.join("").toLowerCase();
  }

  function normalizeForMatch(text) {
    let latin = transliterateTe(text || "");
    latin = latin.replace(/[^a-z0-9\s]/g, " ");
    latin = latin.replace(/z/g, "j").replace(/w/g, "v")
      .replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u")
      .replace(/sh/g, "s").replace(/kh/g, "k").replace(/gh/g, "g")
      .replace(/th/g, "t").replace(/dh/g, "d").replace(/bh/g, "b").replace(/ph/g, "p");
    return latin.replace(/\s+/g, " ").trim();
  }

  function matchesQuery(query, fields) {
    const qRaw = String(query || "").trim().toLowerCase();
    if (!qRaw) return true;
    const qNorm = normalizeForMatch(qRaw);
    const haystackRaw = fields.filter(Boolean).join(" ").toLowerCase();
    if (haystackRaw.includes(qRaw)) return true;
    const haystackNorm = normalizeForMatch(haystackRaw);
    if (qNorm && haystackNorm.includes(qNorm)) return true;
    // Check aliases
    for (const [k, aliases] of Object.entries(PRODUCT_ALIASES)) {
      if (qRaw.includes(k) || aliases.some((a) => qNorm.includes(a))) {
        if (aliases.some((a) => haystackNorm.includes(normalizeForMatch(a)))) return true;
      }
    }
    return false;
  }

  function extractSpokenNumbers(text) {
    let clean = Array.from(String(text || "")).map((c) => TELUGU_DIGITS[c] || c).join("");
    clean = clean.replace(/,/g, "");
    const nums = [];
    const re = /\d+(?:\.\d+)?/g;
    let m;
    while ((m = re.exec(clean)) !== null) {
      nums.push(parseFloat(m[0]));
    }
    if (nums.length > 0) return nums;
    const words = clean.toLowerCase().split(/\s+/);
    let total = 0;
    let cur = 0;
    let found = false;
    for (const w of words) {
      const val = NUM_WORDS[w];
      if (val !== undefined) {
        found = true;
        if (val >= 100) {
          cur = (cur || 1) * val;
          if (val >= 1000) {
            total += cur;
            cur = 0;
          }
        } else {
          cur += val;
        }
      }
    }
    if (found) nums.push(total + cur);
    return nums;
  }

  /* ---------------- Seed Demo State ---------------- */
  function createDemoState() {
    const t = todayIso();
    const dPrev1 = "2026-12-10";
    const dPrev2 = "2026-12-15";
    const dPrev3 = t;
    return {
      version: 1,
      settings: {
        lang: "both",
        shopName: "Lakshmi Kirana & General Store",
        ownerName: "Subba Rao",
        ownerPhone: "9848012345",
        ownerAddress: "Main Road, Gurazala",
        gstin: "",
        showHeaderShopDetails: false,
        demoMode: true,
      },
      seq: { product: 4, batch: 5, customer: 4, sale: 3, ledger: 5, deletedVillage: 0 },
      products: [
        { id: 1, itemNumber: "101", name: "Sona Masoori Rice (25kg)", nameTe: "సోనా మసూరి బియ్యం", unit: "bag", gstPct: 5, sellingPrice: 1250, lowStockThreshold: 5 },
        { id: 2, itemNumber: "102", name: "Toor Dal", nameTe: "కంది పప్పు", unit: "kg", gstPct: 5, sellingPrice: 145, lowStockThreshold: 10 },
        { id: 3, itemNumber: "103", name: "Sunflower Cooking Oil", nameTe: "వంట నూనె", unit: "liter", gstPct: 5, sellingPrice: 140, lowStockThreshold: 10 },
        { id: 4, itemNumber: "104", name: "Sugar", nameTe: "పంచదార", unit: "kg", gstPct: 5, sellingPrice: 48, lowStockThreshold: 15 },
      ],
      batches: [
        { id: 1, productId: 1, purchaseDate: dPrev1, qtyPurchased: 10, qtyRemaining: 6, exclTax: 900, gstPct: 5, inclTax: 945, prevExcl: null },
        { id: 2, productId: 1, purchaseDate: dPrev3, qtyPurchased: 10, qtyRemaining: 10, exclTax: 1000, gstPct: 5, inclTax: 1050, prevExcl: 900 },
        { id: 3, productId: 2, purchaseDate: dPrev1, qtyPurchased: 40, qtyRemaining: 32, exclTax: 115, gstPct: 5, inclTax: 120.75, prevExcl: null },
        { id: 4, productId: 3, purchaseDate: dPrev2, qtyPurchased: 30, qtyRemaining: 22, exclTax: 112, gstPct: 5, inclTax: 117.6, prevExcl: null },
        { id: 5, productId: 4, purchaseDate: dPrev2, qtyPurchased: 50, qtyRemaining: 45, exclTax: 38, gstPct: 5, inclTax: 39.9, prevExcl: null },
      ],
      customers: [
        { id: 1, serialNumber: "001", name: "Ramesh", nameTe: "రమేష్", careOf: "S/o Venkaiah", mobile: "9848011111", village: "Gurazala", address: "Near Temple", deletedAt: null },
        { id: 2, serialNumber: "002", name: "Suresh", nameTe: "సురేష్", careOf: "S/o Kotaiah", mobile: "9848022222", village: "Gurazala", address: "", deletedAt: null },
        { id: 3, serialNumber: "003", name: "Ravi", nameTe: "రవి", careOf: "", mobile: "9848033333", village: "Piduguralla", address: "Main Bazar", deletedAt: null },
        { id: 4, serialNumber: "004", name: "Lakshmi", nameTe: "లక్ష్మి", careOf: "W/o Narasimha", mobile: "9848044444", village: "Badvel", address: "", deletedAt: null },
      ],
      sales: [
        {
          id: 1,
          billNumber: "BILL-0001",
          saleDatetime: `${dPrev1} 10:30:00`,
          customerId: 1,
          items: [
            { productId: 1, name: "Sona Masoori Rice (25kg)", quantity: 2, unit: "bag", unitPrice: 1250, lineTotal: 2500, costExcl: 1800, taxAmount: 119.05, lineProfit: 580.95 },
          ],
          totalAmount: 2500,
          cashPaid: 500,
          upiPaid: 500,
          paidAmount: 1000,
          creditAmount: 1500,
          totalCost: 1800,
          totalTax: 119.05,
          totalProfit: 580.95,
          notes: "Monthly ration",
        },
        {
          id: 2,
          billNumber: "BILL-0002",
          saleDatetime: `${dPrev3} 09:15:00`,
          customerId: 1,
          items: [
            { productId: 2, name: "Toor Dal", quantity: 8, unit: "kg", unitPrice: 145, lineTotal: 1160, costExcl: 920, taxAmount: 55.24, lineProfit: 184.76 },
            { productId: 3, name: "Sunflower Cooking Oil", quantity: 6, unit: "liter", unitPrice: 140, lineTotal: 840, costExcl: 672, taxAmount: 40.0, lineProfit: 128.0 },
          ],
          totalAmount: 2000,
          cashPaid: 500,
          upiPaid: 0,
          paidAmount: 500,
          creditAmount: 1500,
          totalCost: 1592,
          totalTax: 95.24,
          totalProfit: 312.76,
          notes: "Grocery order",
        },
        {
          id: 3,
          billNumber: "BILL-0003",
          saleDatetime: `${dPrev3} 11:05:00`,
          customerId: 3,
          items: [
            { productId: 1, name: "Sona Masoori Rice (25kg)", quantity: 2, unit: "bag", unitPrice: 1250, lineTotal: 2500, costExcl: 1800, taxAmount: 119.05, lineProfit: 580.95 },
            { productId: 4, name: "Sugar", quantity: 5, unit: "kg", unitPrice: 48, lineTotal: 240, costExcl: 190, taxAmount: 11.43, lineProfit: 38.57 },
          ],
          totalAmount: 2740,
          cashPaid: 1740,
          upiPaid: 1000,
          paidAmount: 2740,
          creditAmount: 0,
          totalCost: 1990,
          totalTax: 130.48,
          totalProfit: 619.52,
          notes: "Full payment",
        },
      ],
      ledger: [
        { id: 1, customerId: 1, saleId: 1, entryDate: `${dPrev1} 10:30:00`, entryType: "CREDIT_SALE", cashAmount: 0, upiAmount: 0, amount: 2500, note: "Bill #BILL-0001 items" },
        { id: 2, customerId: 1, saleId: 1, entryDate: `${dPrev1} 10:30:00`, entryType: "INITIAL_PAYMENT", cashAmount: 500, upiAmount: 500, amount: 1000, note: "Paid on billing day" },
        { id: 3, customerId: 1, saleId: 1, entryDate: `${dPrev2} 16:00:00`, entryType: "PAYMENT", cashAmount: 300, upiAmount: 0, amount: 300, note: "Later partial payment" },
        { id: 4, customerId: 1, saleId: 2, entryDate: `${dPrev3} 09:15:00`, entryType: "CREDIT_SALE", cashAmount: 0, upiAmount: 0, amount: 2000, note: "Bill #BILL-0002 items" },
        { id: 5, customerId: 1, saleId: 2, entryDate: `${dPrev3} 09:15:00`, entryType: "INITIAL_PAYMENT", cashAmount: 500, upiAmount: 0, amount: 500, note: "Paid on billing day" },
      ],
      deletedVillages: [],
    };
  }

  function createEmptyState() {
    const s = createDemoState();
    s.settings.demoMode = false;
    s.seq = { product: 0, batch: 0, customer: 0, sale: 0, ledger: 0, deletedVillage: 0 };
    s.products = [];
    s.batches = [];
    s.customers = [];
    s.sales = [];
    s.ledger = [];
    s.deletedVillages = [];
    return s;
  }

  let state = loadState();
  let route = parseHash();
  let ui = {
    dashDate: todayIso(),
    reportDate: todayIso(),
    reportMonth: todayIso().slice(0, 7),
    reportYear: todayIso().slice(0, 4),
    customerQ: "",
    customerVillage: "",
    customerDebtorsOnly: false,
    villageQ: "",
    selectedVillage: "",
    villageDebtorsOnly: false,
    productQ: "",
    editingCustomer: false,
    editingBill: false,
    editingPaymentId: null,
    editingBatchId: null,
    renamingVillage: false,
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.settings) {
          return parsed;
        }
      }
    } catch (e) {
      // Fallback to demo state
    }
    const demo = createDemoState();
    saveState(demo);
    return demo;
  }

  function saveState(nextState) {
    const target = nextState || state;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(target));
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  function t(te, en) {
    const lang = state.settings.lang || "both";
    if (lang === "en") return en;
    if (lang === "te") return te;
    return te === en ? en : `${te} / ${en}`;
  }

  function showFlash(msg, type) {
    const area = document.getElementById("flash-area");
    if (!area) return;
    const div = document.createElement("div");
    div.className = `flash ${type === "error" ? "error" : "success"}`;
    div.textContent = msg;
    area.innerHTML = "";
    area.appendChild(div);
    setTimeout(() => {
      if (div.parentNode) div.remove();
    }, 5000);
  }

  /* ---------------- Derived Accounting Computations ---------------- */
  function activeCustomers() {
    return state.customers.filter((c) => !c.deletedAt);
  }

  function getCustomerSummary(customerId) {
    const c = state.customers.find((x) => x.id === Number(customerId));
    if (!c) return null;
    const rows = state.ledger.filter((l) => l.customerId === c.id);
    let totalCreditGiven = 0;
    let totalPaidOnCredit = 0;
    rows.forEach((r) => {
      if (r.entryType === "CREDIT_SALE" || (r.entryType === "ADJUSTMENT" && r.amount > 0)) {
        totalCreditGiven += num(r.amount);
      } else if (r.entryType === "INITIAL_PAYMENT" || r.entryType === "PAYMENT") {
        totalPaidOnCredit += num(r.amount);
      } else if (r.entryType === "ADJUSTMENT" && r.amount < 0) {
        totalPaidOnCredit += Math.abs(num(r.amount));
      }
    });
    const custSales = state.sales.filter((s) => s.customerId === c.id);
    const totalPurchases = custSales.reduce((acc, s) => acc + num(s.totalAmount), 0);
    const pendingBalance = Math.max(0, Math.round((totalCreditGiven - totalPaidOnCredit) * 100) / 100);
    return {
      ...c,
      totalPurchases,
      totalCreditGiven,
      totalPaid: totalPaidOnCredit,
      pendingBalance,
    };
  }

  function enrichSale(s) {
    const cust = s.customerId ? state.customers.find((c) => c.id === s.customerId) : null;
    const laterRows = state.ledger.filter(
      (l) => l.saleId === s.id && l.entryType === "PAYMENT"
    );
    const laterPaid = laterRows.reduce((acc, r) => acc + num(r.amount), 0);
    const billRemaining = Math.max(0, Math.round((num(s.creditAmount) - laterPaid) * 100) / 100);
    return {
      ...s,
      customer: cust,
      laterPayments: laterRows,
      laterPaid,
      billRemaining,
    };
  }

  function getBillTimeline(sale) {
    const rows = state.ledger
      .filter((l) => l.saleId === sale.id)
      .slice()
      .sort((a, b) => (a.entryDate > b.entryDate ? 1 : a.id - b.id));
    let running = 0;
    return rows.map((r) => {
      if (r.entryType === "CREDIT_SALE") running += num(r.amount);
      else if (r.entryType === "INITIAL_PAYMENT" || r.entryType === "PAYMENT") running -= num(r.amount);
      else running += num(r.amount);
      running = Math.max(0, Math.round(running * 100) / 100);
      return { ...r, balanceAfter: running };
    });
  }

  function getCustomerLedgerWithRunning(customerId) {
    const rows = state.ledger
      .filter((l) => l.customerId === Number(customerId))
      .slice()
      .sort((a, b) => (a.entryDate > b.entryDate ? 1 : a.id - b.id));
    let running = 0;
    return rows.map((r) => {
      if (r.entryType === "CREDIT_SALE") running += num(r.amount);
      else if (r.entryType === "INITIAL_PAYMENT" || r.entryType === "PAYMENT") running -= num(r.amount);
      else running += num(r.amount);
      running = Math.max(0, Math.round(running * 100) / 100);
      const sale = r.saleId ? state.sales.find((s) => s.id === r.saleId) : null;
      return { ...r, runningBalance: running, billNumber: sale ? sale.billNumber : "" };
    });
  }

  function getProductStats(product) {
    const batches = state.batches
      .filter((b) => b.productId === product.id)
      .slice()
      .sort((a, b) => (a.purchaseDate > b.purchaseDate ? 1 : a.id - b.id));
    const totalPurchased = batches.reduce((acc, b) => acc + num(b.qtyPurchased), 0);
    const remainingStock = batches.reduce((acc, b) => acc + num(b.qtyRemaining), 0);
    const qtySold = Math.max(0, totalPurchased - remainingStock);
    const fifoBatch = batches.find((b) => num(b.qtyRemaining) > 0) || batches[batches.length - 1] || null;
    const fifoExcl = fifoBatch ? num(fifoBatch.exclTax) : 0;
    const fifoIncl = fifoBatch ? num(fifoBatch.inclTax) : 0;
    const latestBatch = batches[batches.length - 1] || null;
    const prevBatch = batches.length >= 2 ? batches[batches.length - 2] : null;
    const sellingExcl = num(product.gstPct) > 0 ? num(product.sellingPrice) / (1 + num(product.gstPct) / 100) : num(product.sellingPrice);
    const profitPerItem = Math.round((sellingExcl - fifoExcl) * 100) / 100;
    const unsoldValue = batches.reduce((acc, b) => acc + num(b.qtyRemaining) * num(b.exclTax), 0);
    return {
      ...product,
      batches,
      totalPurchased,
      remainingStock,
      qtySold,
      fifoExcl,
      fifoIncl,
      profitPerItem,
      unsoldValue,
      latestBatch,
      prevBatch,
      isLowStock: remainingStock > 0 && remainingStock <= num(product.lowStockThreshold || 5),
    };
  }

  function getVillagesSummary() {
    const map = new Map();
    activeCustomers().forEach((c) => {
      const summary = getCustomerSummary(c.id);
      const vKey = (c.village || "Other").trim();
      if (!map.has(vKey)) {
        map.set(vKey, { village: vKey, customerCount: 0, debtorCount: 0, totalPending: 0 });
      }
      const entry = map.get(vKey);
      entry.customerCount += 1;
      if (summary.pendingBalance > 0.01) {
        entry.debtorCount += 1;
        entry.totalPending += summary.pendingBalance;
      }
    });
    return Array.from(map.values()).sort((a, b) => b.totalPending - a.totalPending || a.village.localeCompare(b.village));
  }

  function getDailyReport(dateStr) {
    const salesToday = state.sales
      .filter((s) => String(s.saleDatetime || "").startsWith(dateStr))
      .map(enrichSale);
    const totalSales = salesToday.reduce((a, s) => a + num(s.totalAmount), 0);
    const cashReceivedSales = salesToday.reduce((a, s) => a + num(s.paidAmount), 0);
    const cashSalesToday = salesToday.reduce((a, s) => a + num(s.cashPaid), 0);
    const upiSalesToday = salesToday.reduce((a, s) => a + num(s.upiPaid), 0);
    const newCredit = salesToday.reduce((a, s) => a + num(s.creditAmount), 0);
    const profitToday = salesToday.reduce((a, s) => a + num(s.totalProfit), 0);

    const paymentsToday = state.ledger
      .filter((l) => l.entryType === "PAYMENT" && String(l.entryDate || "").startsWith(dateStr))
      .map((l) => {
        const cust = state.customers.find((c) => c.id === l.customerId);
        return { ...l, customer: cust };
      })
      .filter((l) => l.customer && !l.customer.deletedAt);

    const oldCreditCollected = paymentsToday.reduce((a, p) => a + num(p.amount), 0);
    const totalCashIn = cashReceivedSales + oldCreditCollected;

    // Aggregate items sold today
    const itemMap = new Map();
    salesToday.forEach((s) => {
      (s.items || []).forEach((it) => {
        const k = it.name;
        if (!itemMap.has(k)) {
          itemMap.set(k, { name: it.name, unit: it.unit, qty: 0, revenue: 0, cost: 0, profit: 0 });
        }
        const row = itemMap.get(k);
        row.qty += num(it.quantity);
        row.revenue += num(it.lineTotal);
        row.cost += num(it.costExcl);
        row.profit += num(it.lineProfit);
      });
    });

    return {
      date: dateStr,
      salesToday,
      totalSales,
      cashReceivedSales,
      cashSalesToday,
      upiSalesToday,
      newCredit,
      oldCreditCollected,
      totalCashIn,
      profitToday,
      creditSalesToday: salesToday.filter((s) => num(s.creditAmount) > 0),
      paymentsToday,
      itemsSoldToday: Array.from(itemMap.values()),
    };
  }

  function summarizeSalesPeriod(salesList) {
    return salesList.reduce(
      (acc, s) => {
        acc.revenueIncl += num(s.totalAmount);
        acc.tax += num(s.totalTax);
        acc.revenueExcl += num(s.totalAmount) - num(s.totalTax);
        acc.costExcl += num(s.totalCost);
        acc.profit += num(s.totalProfit);
        acc.paid += num(s.paidAmount);
        acc.credit += num(s.creditAmount);
        return acc;
      },
      { revenueIncl: 0, revenueExcl: 0, tax: 0, costExcl: 0, profit: 0, paid: 0, credit: 0 }
    );
  }

  /* ---------------- Mutations ---------------- */
  function addProductWithBatch({ name, nameTe, itemNumber, unit, exclTax, gstPct, sellingPrice, qty, purchaseDate, lowStockThreshold }) {
    const cleanName = String(name || "").trim();
    if (!cleanName) throw new Error("Product name is required.");
    const ex = Math.max(0, num(exclTax));
    const gst = Math.max(0, num(gstPct));
    const incl = Math.round(ex * (1 + gst / 100) * 100) / 100;
    const sp = Math.max(0, num(sellingPrice));
    const q = Math.max(0, num(qty));
    const pid = ++state.seq.product;
    const prod = {
      id: pid,
      itemNumber: String(itemNumber || (100 + pid)).trim(),
      name: cleanName,
      nameTe: String(nameTe || "").trim(),
      unit: String(unit || "pcs").trim() || "pcs",
      gstPct: gst,
      sellingPrice: sp,
      lowStockThreshold: Math.max(0, num(lowStockThreshold || 5)),
    };
    state.products.push(prod);
    if (q > 0) {
      state.batches.push({
        id: ++state.seq.batch,
        productId: pid,
        purchaseDate: purchaseDate || todayIso(),
        qtyPurchased: q,
        qtyRemaining: q,
        exclTax: ex,
        gstPct: gst,
        inclTax: incl,
        prevExcl: null,
      });
    }
    saveState();
    return prod;
  }

  function addBatchToProduct(productId, { qty, exclTax, gstPct, purchaseDate, newSellingPrice }) {
    const prod = state.products.find((p) => p.id === Number(productId));
    if (!prod) throw new Error("Product not found.");
    const q = num(qty);
    if (q <= 0) throw new Error("Quantity must be greater than zero.");
    const stats = getProductStats(prod);
    const prevExcl = stats.latestBatch ? num(stats.latestBatch.exclTax) : null;
    const ex = Math.max(0, num(exclTax));
    const gst = gstPct !== undefined && gstPct !== "" ? Math.max(0, num(gstPct)) : num(prod.gstPct);
    const incl = Math.round(ex * (1 + gst / 100) * 100) / 100;
    if (newSellingPrice !== undefined && newSellingPrice !== "" && num(newSellingPrice) > 0) {
      prod.sellingPrice = num(newSellingPrice);
    }
    prod.gstPct = gst;
    state.batches.push({
      id: ++state.seq.batch,
      productId: prod.id,
      purchaseDate: purchaseDate || todayIso(),
      qtyPurchased: q,
      qtyRemaining: q,
      exclTax: ex,
      gstPct: gst,
      inclTax: incl,
      prevExcl,
    });
    saveState();
  }

  function consumeFifoForProduct(productId, qtyNeeded) {
    let remaining = num(qtyNeeded);
    const batches = state.batches
      .filter((b) => b.productId === Number(productId) && num(b.qtyRemaining) > 0)
      .sort((a, b) => (a.purchaseDate > b.purchaseDate ? 1 : a.id - b.id));
    const avail = batches.reduce((acc, b) => acc + num(b.qtyRemaining), 0);
    if (avail + 1e-6 < remaining) {
      const p = state.products.find((x) => x.id === Number(productId));
      throw new Error(`Insufficient stock for ${p ? p.name : "item"} (available: ${fmtQty(avail)})`);
    }
    let costExcl = 0;
    for (const b of batches) {
      if (remaining <= 1e-9) break;
      const take = Math.min(num(b.qtyRemaining), remaining);
      b.qtyRemaining = Math.round((num(b.qtyRemaining) - take) * 1000) / 1000;
      costExcl += take * num(b.exclTax);
      remaining -= take;
    }
    return Math.round(costExcl * 100) / 100;
  }

  function recordSale({ customerId, items, customItems, cashPaid, upiPaid, saleDatetime, notes }) {
    const lineItems = [];
    // Validate & price stock items
    for (const it of items || []) {
      const pid = Number(it.productId);
      const qty = num(it.quantity);
      if (!pid || qty <= 0) continue;
      const prod = state.products.find((p) => p.id === pid);
      if (!prod) continue;
      const unitPrice = it.unitPrice > 0 ? num(it.unitPrice) : num(prod.sellingPrice);
      const lineTotal = Math.round(qty * unitPrice * 100) / 100;
      const costExcl = consumeFifoForProduct(pid, qty);
      const gstPct = num(prod.gstPct);
      const lineExcl = gstPct > 0 ? lineTotal / (1 + gstPct / 100) : lineTotal;
      const taxAmount = Math.round((lineTotal - lineExcl) * 100) / 100;
      const lineProfit = Math.round((lineExcl - costExcl) * 100) / 100;
      lineItems.push({
        productId: pid,
        name: prod.name,
        quantity: qty,
        unit: prod.unit,
        unitPrice,
        lineTotal,
        costExcl,
        taxAmount,
        lineProfit,
      });
    }
    // Custom / uncataloged items
    for (const ci of customItems || []) {
      const name = String(ci.name || "").trim();
      const qty = Math.max(0.01, num(ci.quantity || 1));
      const unitPrice = num(ci.unitPrice);
      const lineTotal = ci.lineTotal > 0 ? num(ci.lineTotal) : Math.round(qty * unitPrice * 100) / 100;
      if (!name || lineTotal <= 0) continue;
      lineItems.push({
        productId: null,
        name,
        quantity: qty,
        unit: String(ci.unit || "pcs"),
        unitPrice: unitPrice > 0 ? unitPrice : Math.round((lineTotal / qty) * 100) / 100,
        lineTotal,
        costExcl: 0,
        taxAmount: 0,
        lineProfit: lineTotal,
      });
    }

    if (lineItems.length === 0) throw new Error("Add at least one item or amount to record a sale.");

    const totalAmount = Math.round(lineItems.reduce((a, x) => a + x.lineTotal, 0) * 100) / 100;
    const totalCost = Math.round(lineItems.reduce((a, x) => a + x.costExcl, 0) * 100) / 100;
    const totalTax = Math.round(lineItems.reduce((a, x) => a + x.taxAmount, 0) * 100) / 100;
    const totalProfit = Math.round(lineItems.reduce((a, x) => a + x.lineProfit, 0) * 100) / 100;

    let cash = Math.max(0, num(cashPaid));
    let upi = Math.max(0, num(upiPaid));
    if (cash + upi > totalAmount) {
      // Cap total paid at bill amount while preserving split ratio
      const ratio = totalAmount / (cash + upi);
      cash = Math.round(cash * ratio * 100) / 100;
      upi = Math.round((totalAmount - cash) * 100) / 100;
    }
    const paidAmount = Math.round((cash + upi) * 100) / 100;
    const creditAmount = Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100);
    if (creditAmount > 0.01 && !customerId) {
      throw new Error("Please select a customer for Appu / Credit bills.");
    }

    const sid = ++state.seq.sale;
    const billNumber = `BILL-${String(sid).padStart(4, "0")}`;
    const dt = saleDatetime && saleDatetime.length === 10 ? `${saleDatetime} 12:00:00` : (saleDatetime || nowIso());
    const sale = {
      id: sid,
      billNumber,
      saleDatetime: dt,
      customerId: customerId ? Number(customerId) : null,
      items: lineItems,
      totalAmount,
      cashPaid: cash,
      upiPaid: upi,
      paidAmount,
      creditAmount,
      totalCost,
      totalTax,
      totalProfit,
      notes: String(notes || "").trim(),
    };
    state.sales.push(sale);

    if (customerId) {
      state.ledger.push({
        id: ++state.seq.ledger,
        customerId: Number(customerId),
        saleId: sid,
        entryDate: dt,
        entryType: "CREDIT_SALE",
        cashAmount: 0,
        upiAmount: 0,
        amount: totalAmount,
        note: `Bill #${billNumber}`,
      });
      if (paidAmount > 0) {
        state.ledger.push({
          id: ++state.seq.ledger,
          customerId: Number(customerId),
          saleId: sid,
          entryDate: dt,
          entryType: "INITIAL_PAYMENT",
          cashAmount: cash,
          upiAmount: upi,
          amount: paidAmount,
          note: "Paid on billing day",
        });
      }
    }
    saveState();
    return sale;
  }

  function createCustomerRecord({ name, nameTe, careOf, village, mobile, address, initialBill }) {
    const cleanName = String(name || "").trim();
    const cleanVillage = String(village || "").trim();
    if (!cleanName || !cleanVillage) throw new Error("Customer name and village are required.");
    const cid = ++state.seq.customer;
    const cust = {
      id: cid,
      serialNumber: String(cid).padStart(3, "0"),
      name: cleanName,
      nameTe: String(nameTe || "").trim(),
      careOf: String(careOf || "").trim(),
      village: cleanVillage,
      mobile: String(mobile || "").trim(),
      address: String(address || "").trim(),
      deletedAt: null,
    };
    state.customers.push(cust);

    if (initialBill && ((initialBill.items && initialBill.items.length) || (initialBill.customItems && initialBill.customItems.length))) {
      try {
        recordSale({
          customerId: cid,
          items: initialBill.items,
          customItems: initialBill.customItems,
          cashPaid: initialBill.cashPaid,
          upiPaid: initialBill.upiPaid,
          saleDatetime: initialBill.saleDatetime,
          notes: "Initial items on registration",
        });
      } catch (err) {
        // Keep customer even if optional bill had no valid items, unless fatal
        saveState();
        throw err;
      }
    }
    saveState();
    return cust;
  }

  function recordPayment(customerId, { saleId, cashAmount, upiAmount, paymentDate, note }) {
    const cid = Number(customerId);
    const cash = Math.max(0, num(cashAmount));
    const upi = Math.max(0, num(upiAmount));
    const amt = Math.round((cash + upi) * 100) / 100;
    if (amt <= 0) throw new Error("Enter Cash or PhonePe amount greater than ₹0.");
    const dt = paymentDate ? `${paymentDate} 12:00:00` : nowIso();
    state.ledger.push({
      id: ++state.seq.ledger,
      customerId: cid,
      saleId: saleId ? Number(saleId) : null,
      entryDate: dt,
      entryType: "PAYMENT",
      cashAmount: cash,
      upiAmount: upi,
      amount: amt,
      note: String(note || "Later payment").trim(),
    });
    saveState();
  }

  function updatePaymentEntry(ledgerId, { cashAmount, upiAmount, paymentDate, note }) {
    const entry = state.ledger.find((l) => l.id === Number(ledgerId));
    if (!entry) throw new Error("Payment entry not found.");
    const cash = Math.max(0, num(cashAmount));
    const upi = Math.max(0, num(upiAmount));
    const amt = Math.round((cash + upi) * 100) / 100;
    if (amt <= 0) throw new Error("Amount must be greater than ₹0.");
    entry.cashAmount = cash;
    entry.upiAmount = upi;
    entry.amount = amt;
    if (paymentDate) {
      const timePart = String(entry.entryDate || "").slice(11) || "12:00:00";
      entry.entryDate = `${paymentDate} ${timePart}`;
    }
    if (note !== undefined) entry.note = String(note).trim();
    saveState();
  }

  function updateSaleBillRecord(saleId, { saleDate, cashPaid, upiPaid, customItems, notes }) {
    const sale = state.sales.find((s) => s.id === Number(saleId));
    if (!sale) throw new Error("Bill not found.");
    if (customItems && customItems.length > 0) {
      sale.items = customItems.map((it) => {
        const q = Math.max(0.01, num(it.quantity || 1));
        const up = num(it.unitPrice);
        const lt = it.lineTotal > 0 ? num(it.lineTotal) : Math.round(q * up * 100) / 100;
        return {
          productId: null,
          name: it.name,
          quantity: q,
          unit: it.unit || "pcs",
          unitPrice: up > 0 ? up : Math.round((lt / q) * 100) / 100,
          lineTotal: lt,
          costExcl: num(it.costExcl || 0),
          taxAmount: num(it.taxAmount || 0),
          lineProfit: it.costExcl > 0 ? lt - num(it.costExcl) : lt,
        };
      });
      sale.totalAmount = Math.round(sale.items.reduce((a, x) => a + x.lineTotal, 0) * 100) / 100;
    }
    let cash = Math.max(0, num(cashPaid));
    let upi = Math.max(0, num(upiPaid));
    if (cash + upi > sale.totalAmount) {
      const r = sale.totalAmount / (cash + upi);
      cash = Math.round(cash * r * 100) / 100;
      upi = Math.round((sale.totalAmount - cash) * 100) / 100;
    }
    sale.cashPaid = cash;
    sale.upiPaid = upi;
    sale.paidAmount = Math.round((cash + upi) * 100) / 100;
    sale.creditAmount = Math.max(0, Math.round((sale.totalAmount - sale.paidAmount) * 100) / 100);
    if (notes !== undefined) sale.notes = String(notes).trim();
    if (saleDate) {
      const timePart = String(sale.saleDatetime || "").slice(11) || "12:00:00";
      sale.saleDatetime = `${saleDate} ${timePart}`;
    }
    // Sync initial ledger entries for this bill
    const csRow = state.ledger.find((l) => l.saleId === sale.id && l.entryType === "CREDIT_SALE");
    if (csRow) {
      csRow.amount = sale.totalAmount;
      csRow.entryDate = sale.saleDatetime;
    }
    const initRow = state.ledger.find((l) => l.saleId === sale.id && l.entryType === "INITIAL_PAYMENT");
    if (initRow) {
      initRow.cashAmount = cash;
      initRow.upiAmount = upi;
      initRow.amount = sale.paidAmount;
      initRow.entryDate = sale.saleDatetime;
    } else if (sale.paidAmount > 0 && sale.customerId) {
      state.ledger.push({
        id: ++state.seq.ledger,
        customerId: sale.customerId,
        saleId: sale.id,
        entryDate: sale.saleDatetime,
        entryType: "INITIAL_PAYMENT",
        cashAmount: cash,
        upiAmount: upi,
        amount: sale.paidAmount,
        note: "Paid on billing day",
      });
    }
    saveState();
  }

  function softDeleteCustomer(customerId) {
    const c = state.customers.find((x) => x.id === Number(customerId));
    if (!c) return;
    c.deletedAt = nowIso();
    saveState();
  }

  function restoreCustomer(customerId) {
    const c = state.customers.find((x) => x.id === Number(customerId));
    if (!c || daysLeft(c.deletedAt) <= 0) throw new Error("30-day restore window expired.");
    c.deletedAt = null;
    saveState();
  }

  function softDeleteVillage(villageName) {
    const ts = nowIso();
    const matches = activeCustomers().filter((c) => c.village.toLowerCase() === villageName.toLowerCase());
    if (matches.length === 0) return;
    const ids = matches.map((c) => c.id);
    matches.forEach((c) => { c.deletedAt = ts; });
    state.deletedVillages.push({
      id: ++state.seq.deletedVillage,
      villageName,
      customerIds: ids,
      deletedAt: ts,
    });
    saveState();
  }

  function restoreVillage(dvId) {
    const dv = state.deletedVillages.find((x) => x.id === Number(dvId));
    if (!dv || daysLeft(dv.deletedAt) <= 0) throw new Error("30-day restore window expired.");
    state.customers.forEach((c) => {
      if (dv.customerIds.includes(c.id)) c.deletedAt = null;
    });
    state.deletedVillages = state.deletedVillages.filter((x) => x.id !== dv.id);
    saveState();
  }

  /* ---------------- Voice Assistant & Inline Mics ---------------- */
  let activeRec = null;
  let pendingVoiceAction = null;

  function speakText(text, langCode) {
    if (!("speechSynthesis" in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = langCode || (state.settings.lang === "en" ? "en-IN" : "te-IN");
      utter.rate = 0.95;
      window.speechSynthesis.speak(utter);
    } catch (e) { /* ignore */ }
  }

  function openVoiceModal(title, primary, secondary, onConfirm, navHash) {
    const modal = document.getElementById("voice-modal");
    if (!modal) return;
    document.getElementById("vm-title").textContent = title;
    document.getElementById("vm-te").textContent = primary || "";
    const sec = document.getElementById("vm-en");
    sec.textContent = secondary || "";
    sec.style.display = secondary ? "block" : "none";

    const confirmBtn = document.getElementById("vm-confirm");
    const goBtn = document.getElementById("vm-go");
    pendingVoiceAction = onConfirm || null;
    confirmBtn.style.display = onConfirm ? "inline-flex" : "none";
    confirmBtn.textContent = `✅ ${t("అవును, సేవ్ చేయి", "Yes, Save")}`;

    if (navHash) {
      goBtn.style.display = "inline-flex";
      goBtn.textContent = t("తెరవండి", "Open");
      goBtn.onclick = () => {
        closeVoiceModal();
        go(navHash);
      };
    } else {
      goBtn.style.display = "none";
      goBtn.onclick = null;
    }
    modal.classList.add("open");
  }

  function closeVoiceModal() {
    const modal = document.getElementById("voice-modal");
    if (modal) modal.classList.remove("open");
    pendingVoiceAction = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  function findCustomerFromSpeech(text) {
    const q = normalizeForMatch(text);
    let best = null;
    let bestScore = 0;
    for (const c of activeCustomers()) {
      const cNorm = normalizeForMatch(`${c.name} ${c.nameTe}`);
      if (!cNorm) continue;
      for (const word of cNorm.split(" ")) {
        if (word.length >= 3 && q.includes(word)) {
          if (word.length > bestScore) {
            best = c;
            bestScore = word.length;
          }
        }
      }
    }
    return best;
  }

  function findVillageFromSpeech(text) {
    const q = normalizeForMatch(text);
    for (const v of getVillagesSummary()) {
      const vNorm = normalizeForMatch(v.village);
      if (vNorm && (q.includes(vNorm) || vNorm.split(" ").some((w) => w.length >= 3 && q.includes(w)))) {
        return v.village;
      }
    }
    return null;
  }

  function processVoiceCommand(transcript) {
    const clean = String(transcript || "").trim();
    if (!clean) return;
    const inp = document.getElementById("voice-text-input");
    if (inp) inp.value = clean;

    const langPref = state.settings.lang === "en" ? "en" : "te";
    const norm = normalizeForMatch(clean);
    const numbers = extractSpokenNumbers(clean);
    const cust = findCustomerFromSpeech(clean);
    const village = findVillageFromSpeech(clean);

    // 1. Today's sales / profit query
    if (clean.includes("అమ్మకాలు") || norm.includes("today sale") || norm.includes("ammaka") || norm.includes("లాభం") || norm.includes("profit")) {
      const dr = getDailyReport(todayIso());
      const teMsg = `ఈరోజు (${fmtDmy(dr.date)}) మొత్తం అమ్మకాలు ${fmtInr(dr.totalSales)}, వచ్చిన డబ్బు ${fmtInr(dr.cashReceivedSales)}, కొత్త అప్పు ${fmtInr(dr.newCredit)}, లాభం ${fmtInr(dr.profitToday)}.`;
      const enMsg = `Today (${fmtDmy(dr.date)}): Sales ${fmtInr(dr.totalSales)}, Received ${fmtInr(dr.cashReceivedSales)}, New Appu ${fmtInr(dr.newCredit)}, Profit ${fmtInr(dr.profitToday)}.`;
      const msg = langPref === "en" ? enMsg : teMsg;
      openVoiceModal(t("ఈరోజు రిపోర్ట్", "Today's Report"), msg, langPref === "both" ? enMsg : "", null, "#dashboard");
      speakText(msg, langPref === "en" ? "en-IN" : "te-IN");
      return;
    }

    // 2. Village debtors query
    if (village && (clean.includes("అప్పు") || norm.includes("debtor") || norm.includes("appu") || clean.includes("గ్రామం") || norm.includes("village") || clean.includes("చూపించు"))) {
      ui.selectedVillage = village;
      ui.villageDebtorsOnly = true;
      const teMsg = `${village} గ్రామంలో అప్పు ఉన్న కస్టమర్లను చూపిస్తున్నాను.`;
      const enMsg = `Showing debtors in ${village} village.`;
      const msg = langPref === "en" ? enMsg : teMsg;
      openVoiceModal(t("గ్రామం అప్పుల జాబితా", "Village Debtors"), msg, "", null, "#villages");
      speakText(msg, langPref === "en" ? "en-IN" : "te-IN");
      go("#villages");
      return;
    }

    // 3. Customer pending balance check
    if (cust && (clean.includes("ఎంత అప్పు") || norm.includes("balance") || norm.includes("pending") || norm.includes("how much"))) {
      const sum = getCustomerSummary(cust.id);
      const teMsg = `${cust.name} (${cust.village}) కి ప్రస్తుతం ${fmtInr(sum.pendingBalance)} అప్పు ఉంది.`;
      const enMsg = `${cust.name} (${cust.village}) has ${fmtInr(sum.pendingBalance)} pending Appu.`;
      const msg = langPref === "en" ? enMsg : teMsg;
      openVoiceModal(t("అప్పు వివరాలు", "Pending Appu"), msg, "", null, `#customer/${cust.id}`);
      speakText(msg, langPref === "en" ? "en-IN" : "te-IN");
      return;
    }

    // 4. Customer payment: "రమేష్ 500 రూపాయలు ఇచ్చాడు" / "ramesh paid 500"
    if (cust && numbers.length >= 1 && (clean.includes("ఇచ్చాడు") || clean.includes("కట్టాడు") || norm.includes("paid") || norm.includes("ichadu") || norm.includes("pay")) && !clean.includes("వస్తువులు") && !norm.includes("item")) {
      const amt = numbers[0];
      const teMsg = `${cust.name} (${cust.village}) నుండి ₹${amt} అప్పు చెల్లింపు సేవ్ చేయాలా?`;
      const enMsg = `Save ₹${amt} Appu payment from ${cust.name} (${cust.village})?`;
      const msg = langPref === "en" ? enMsg : teMsg;
      openVoiceModal(
        t("సేవ్ చేసే ముందు నిర్ధారించండి", "Confirm Before Saving"),
        msg,
        state.settings.lang === "both" ? enMsg : "",
        () => {
          recordPayment(cust.id, { cashAmount: amt, upiAmount: 0, paymentDate: todayIso(), note: `Voice: ${clean}` });
          closeVoiceModal();
          showFlash(t(`✅ ${cust.name} నుండి ${fmtInr(amt)} వసూలు సేవ్ అయింది.`, `Saved ${fmtInr(amt)} payment from ${cust.name}.`));
          render();
        },
        `#customer/${cust.id}`
      );
      speakText(msg, langPref === "en" ? "en-IN" : "te-IN");
      return;
    }

    // 5. Customer credit sale: "రమేష్ కి 2000 రూపాయల వస్తువులు ఇచ్చాను"
    if (cust && numbers.length >= 1) {
      const total = numbers[0];
      const paid = numbers.length >= 2 ? Math.min(total, numbers[1]) : 0;
      const appu = Math.max(0, total - paid);
      const teMsg = `${cust.name} కి ${fmtInr(total)} వస్తువులు ఇచ్చారు. ${fmtInr(paid)} తీసుకున్నారు. ${fmtInr(appu)} అప్పు. సేవ్ చేయాలా?`;
      const enMsg = `Items worth ${fmtInr(total)} to ${cust.name}. Paid ${fmtInr(paid)}, Appu ${fmtInr(appu)}. Save now?`;
      const msg = langPref === "en" ? enMsg : teMsg;
      openVoiceModal(
        t("సేవ్ చేసే ముందు నిర్ధారించండి", "Confirm Before Saving"),
        msg,
        state.settings.lang === "both" ? enMsg : "",
        () => {
          const s = recordSale({
            customerId: cust.id,
            customItems: [{ name: clean, quantity: 1, unit: "bill", unitPrice: total }],
            cashPaid: paid,
            upiPaid: 0,
            saleDatetime: nowIso(),
            notes: `Voice: ${clean}`,
          });
          closeVoiceModal();
          showFlash(t(`✅ ${s.billNumber} సేవ్ అయింది!`, `Saved ${s.billNumber}!`));
          go(`#bill/${s.id}`);
        }
      );
      speakText(msg, langPref === "en" ? "en-IN" : "te-IN");
      return;
    }

    // Fallback help
    const helpTe = "ఉదాహరణ: 'రమేష్ కి 2000 వస్తువులు ఇచ్చాను', 'రమేష్ 500 ఇచ్చాడు', 'ఈరోజు అమ్మకాలు ఎంత?', లేదా 'రమేష్ కి ఎంత అప్పు ఉంది?' అని చెప్పండి.";
    const helpEn = "Try: 'Ramesh gave 2000 items', 'Ramesh paid 500', 'Today sales', or 'Gurazala debtors'.";
    openVoiceModal(t("అర్థం కాలేదు", "Not Understood"), langPref === "en" ? helpEn : helpTe, langPref === "both" ? helpEn : "");
  }

  function startGlobalMic() {
    if (!SpeechRecognition) {
      openVoiceModal(
        t("మైక్ అందుబాటులో లేదు", "Voice Unavailable"),
        t("ఈ బ్రౌజర్‌లో మైక్ సపోర్ట్ లేదు. Google Chrome ఉపయోగించండి లేదా కమాండ్ బాక్స్‌లో టైప్ చేయండి.", "Speech recognition works best in Google Chrome / Edge. You can type your command in the box."),
        ""
      );
      return;
    }
    if (activeRec) {
      activeRec.stop();
      activeRec = null;
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = state.settings.lang === "en" ? "en-IN" : "te-IN";
    rec.interimResults = false;
    activeRec = rec;
    document.querySelectorAll("[data-mic-btn]").forEach((b) => b.classList.add("listening"));
    rec.onresult = (ev) => {
      activeRec = null;
      document.querySelectorAll("[data-mic-btn]").forEach((b) => b.classList.remove("listening"));
      processVoiceCommand(ev.results[0][0].transcript);
    };
    rec.onerror = () => {
      activeRec = null;
      document.querySelectorAll("[data-mic-btn]").forEach((b) => b.classList.remove("listening"));
    };
    rec.onend = () => {
      activeRec = null;
      document.querySelectorAll("[data-mic-btn]").forEach((b) => b.classList.remove("listening"));
    };
    rec.start();
  }

  function attachInlineFieldMics(root) {
    const inputs = root.querySelectorAll(
      'input[type="text"]:not([data-no-mic]), input[type="search"]:not([data-no-mic]), input[type="number"]:not([data-no-mic]), input[type="tel"]:not([data-no-mic])'
    );
    inputs.forEach((inp) => {
      if (inp.closest(".voice-field-wrap") || inp.dataset.voiceReady === "1") return;
      inp.dataset.voiceReady = "1";
      const wrap = document.createElement("div");
      wrap.className = "voice-field-wrap";
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "voice-field-btn";
      btn.title = t("మాట్లాడి నింపండి", "Speak to fill");
      btn.textContent = "🎤";
      btn.addEventListener("click", () => {
        if (!SpeechRecognition) {
          showFlash(t("మైక్ Chrome/Edge లో పనిచేస్తుంది.", "Voice input requires Chrome or Edge."), "error");
          return;
        }
        const rec = new SpeechRecognition();
        rec.lang = state.settings.lang === "en" ? "en-IN" : "te-IN";
        btn.classList.add("listening");
        rec.onresult = (ev) => {
          btn.classList.remove("listening");
          const spoken = ev.results[0][0].transcript.trim();
          if (inp.type === "number" || inp.type === "tel") {
            const nums = extractSpokenNumbers(spoken);
            inp.value = inp.type === "tel"
              ? Array.from(spoken).map((c) => TELUGU_DIGITS[c] || c).join("").replace(/\D+/g, "")
              : (nums.length ? String(nums[0]) : spoken.replace(/[^\d.]/g, ""));
          } else {
            inp.value = spoken;
          }
          inp.dispatchEvent(new Event("input", { bubbles: true }));
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        };
        rec.onerror = () => btn.classList.remove("listening");
        rec.onend = () => btn.classList.remove("listening");
        rec.start();
      });
      wrap.appendChild(btn);
    });
  }

  /* ---------------- Routing ---------------- */
  function parseHash() {
    const raw = (window.location.hash || "#dashboard").replace(/^#/, "");
    const parts = raw.split("/").filter(Boolean);
    const page = parts[0] || "dashboard";
    const param = parts[1] || null;
    return { page, param };
  }

  function go(hash) {
    window.location.hash = hash;
  }

  let currentHashKey = window.location.hash || "#dashboard";
  const scrollPositions = {};

  function saveCurrentScroll() {
    const c = document.getElementById("main-content");
    if (c) scrollPositions[currentHashKey] = c.scrollTop;
  }

  window.addEventListener("hashchange", () => {
    saveCurrentScroll();
    currentHashKey = window.location.hash || "#dashboard";
    route = parseHash();
    ui.editingCustomer = false;
    ui.editingBill = false;
    ui.editingPaymentId = null;
    ui.editingBatchId = null;
    ui.renamingVillage = false;
    render({ restoreScroll: true });
  });

  /* ---------------- Shared UI Render Helpers ---------------- */
  function dotsMenuHtml(itemsHtml) {
    return `
      <div class="dots-menu no-print">
        <button type="button" class="dots-trigger" aria-label="More options">⋮</button>
        <div class="dots-dropdown">${itemsHtml}</div>
      </div>
    `;
  }

  function renderTopAndBottomNav() {
    const s = state.settings;
    const p = route.page;
    const isProducts = p === "products" || p === "product";
    const isSales = p === "sales" || p === "bill";
    const isCustomers = p === "customers" || p === "customer";
    const isMoreActive = p === "villages" || p === "reports" || p === "settings";

    document.getElementById("topbar").innerHTML = `
      <a href="#dashboard" class="brand">
        <span class="brand-logo" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l2-5h14l2 5"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8"/><path d="M9 21v-5h6v5"/></svg>
        </span>
        <span>
          ${s.showHeaderShopDetails ? `
            ${esc(s.shopName || "Mana Shop")}
            <small>${esc(s.ownerName || "")}${s.ownerPhone ? ` · ${esc(s.ownerPhone)}` : ""}</small>
          ` : esc(t("మన షాప్", "Mana Shop"))}
        </span>
      </a>
      <div class="header-right">
        <button type="button" class="header-icon-btn" id="quick-search-toggle" title="${esc(t("వెతకండి", "Search"))}" aria-label="Search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        </button>
        <button type="button" class="header-icon-btn header-mic-btn" data-mic-btn aria-label="Speak">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4M8 21h8"/></svg>
        </button>
        <div class="mobile-profile-wrap">
          <button type="button" class="header-icon-btn" id="mobile-profile-toggle" aria-expanded="false" aria-label="Profile">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/></svg>
          </button>
          <div class="mobile-profile-popover" id="mobile-profile-popover">
            <div class="mobile-profile-name">${esc(t("బ్రౌజర్ మోడ్", "Browser Saved"))}</div>
            <a href="#settings" class="dots-item">${esc(t("సెట్టింగ్స్", "Settings"))}</a>
            <a href="#settings" id="mobile-prof-backup" class="dots-item">${esc(t("బ్యాకప్ & రిస్టోర్", "Backup & Restore"))}</a>
          </div>
        </div>
        <span class="user-chip desktop-only" title="Saved locally in browser">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/></svg>
          ${t("బ్రౌజర్ మోడ్", "Browser Saved")}
        </span>
      </div>
    `;

    const icoHome = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>`;
    const icoSales = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>`;
    const icoCustomers = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/><circle cx="17.5" cy="8.5" r="2.5"/><path d="M18 14.5a5 5 0 0 1 4 5.5"/></svg>`;
    const icoProducts = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 3 7.5v9L12 21l9-4.5v-9z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>`;
    const icoVillages = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>`;
    const icoReports = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><path d="M7 20v-7M12 20V6M17 20v-10"/></svg>`;
    const icoSettings = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1z"/></svg>`;
    const icoBackup = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/></svg>`;
    const icoMore = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`;

    const sidebarEl = document.getElementById("app-sidebar");
    if (sidebarEl) {
      sidebarEl.innerHTML = `
        <nav class="sidebar-links" aria-label="Main Navigation">
          <div class="sidebar-section-label">${esc(t("షాప్ & అమ్మకాలు", "Shop"))}</div>
          <a href="#dashboard" class="${p === "dashboard" ? "active" : ""}"><span class="snav-ico">${icoHome}</span><span>${esc(t("హోమ్", "Home"))}</span></a>
          <a href="#sales" class="${isSales ? "active" : ""}"><span class="snav-ico">${icoSales}</span><span>${esc(t("అమ్మకాలు", "Sales"))}</span></a>
          <a href="#customers" class="${isCustomers ? "active" : ""}"><span class="snav-ico">${icoCustomers}</span><span>${esc(t("కస్టమర్లు", "Customers"))}</span></a>
          <a href="#products" class="${isProducts ? "active" : ""}"><span class="snav-ico">${icoProducts}</span><span>${esc(t("సరుకు", "Products"))}</span></a>
          <div class="sidebar-divider"></div>
          <div class="sidebar-section-label">${esc(t("రిపోర్టులు & సెట్టింగ్స్", "Insights & Admin"))}</div>
          <a href="#villages" class="${p === "villages" ? "active" : ""}"><span class="snav-ico">${icoVillages}</span><span>${esc(t("గ్రామాలు", "Villages"))}</span></a>
          <a href="#reports" class="${p === "reports" ? "active" : ""}"><span class="snav-ico">${icoReports}</span><span>${esc(t("లాభం", "Reports"))}</span></a>
          <a href="#settings" class="${p === "settings" ? "active" : ""}"><span class="snav-ico">${icoSettings}</span><span>${esc(t("సెట్టింగ్స్", "Settings"))}</span></a>
          <a href="#settings" id="sidebar-backup-link"><span class="snav-ico">${icoBackup}</span><span>${esc(t("బ్యాకప్ & రిస్టోర్", "Backup & Restore"))}</span></a>
        </nav>
      `;
      const sbBk = document.getElementById("sidebar-backup-link");
      if (sbBk) {
        sbBk.onclick = () => {
          setTimeout(() => {
            const sec = document.getElementById("sec-backup-restore");
            if (sec) sec.scrollIntoView({ behavior: "smooth" });
          }, 60);
        };
      }
    }

    const mobileNavEl = document.getElementById("mobile-bottom-nav");
    if (mobileNavEl) {
      mobileNavEl.innerHTML = `
        <a href="#dashboard" class="mnav-tab ${p === "dashboard" ? "active" : ""}">
          <span class="mnav-ico">${icoHome}</span>
          <span>${esc(t("హోమ్", "Home"))}</span>
        </a>
        <a href="#sales" class="mnav-tab ${isSales ? "active" : ""}">
          <span class="mnav-ico">${icoSales}</span>
          <span>${esc(t("అమ్మకాలు", "Sales"))}</span>
        </a>
        <a href="#customers" class="mnav-tab ${isCustomers ? "active" : ""}">
          <span class="mnav-ico">${icoCustomers}</span>
          <span>${esc(t("కస్టమర్లు", "Customers"))}</span>
        </a>
        <a href="#products" class="mnav-tab ${isProducts ? "active" : ""}">
          <span class="mnav-ico">${icoProducts}</span>
          <span>${esc(t("సరుకు", "Products"))}</span>
        </a>
        <button type="button" id="mobile-more-btn" class="mnav-tab ${isMoreActive ? "active" : ""}" aria-expanded="false" aria-controls="mobile-more-sheet">
          <span class="mnav-ico">${icoMore}</span>
          <span>${esc(t("మరిన్ని", "More"))}</span>
        </button>
      `;
    }

    const moreSheetEl = document.getElementById("mobile-more-sheet");
    if (moreSheetEl) {
      moreSheetEl.classList.remove("open");
      moreSheetEl.innerHTML = `
        <div class="more-sheet-card" role="dialog" aria-label="More Features">
          <div class="more-sheet-head">
            <strong>${esc(t("ఇతర విభాగాలు", "More Features"))}</strong>
            <button type="button" class="more-sheet-close" id="mobile-more-close" aria-label="Close">✖</button>
          </div>
          <div class="more-sheet-grid">
            <a href="#villages" class="more-sheet-item ${p === "villages" ? "active" : ""}">
              <span class="more-sheet-ico">${icoVillages}</span>
              <span>${esc(t("గ్రామాలు", "Villages"))}</span>
            </a>
            <a href="#reports" class="more-sheet-item ${p === "reports" ? "active" : ""}">
              <span class="more-sheet-ico">${icoReports}</span>
              <span>${esc(t("లాభం రిపోర్ట్", "Reports"))}</span>
            </a>
            <a href="#settings" class="more-sheet-item ${p === "settings" ? "active" : ""}">
              <span class="more-sheet-ico">${icoSettings}</span>
              <span>${esc(t("సెట్టింగ్స్", "Settings"))}</span>
            </a>
            <a href="#settings" id="more-backup-link" class="more-sheet-item">
              <span class="more-sheet-ico">${icoBackup}</span>
              <span>${esc(t("బ్యాకప్ & రిస్టోర్", "Backup & Restore"))}</span>
            </a>
          </div>
        </div>
      `;
      const moreBtn = document.getElementById("mobile-more-btn");
      const moreClose = document.getElementById("mobile-more-close");
      const setMore = (open) => {
        moreSheetEl.classList.toggle("open", open);
        if (moreBtn) moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
      };
      if (moreBtn) {
        moreBtn.onclick = (e) => {
          e.stopPropagation();
          setMore(!moreSheetEl.classList.contains("open"));
        };
      }
      if (moreClose) moreClose.onclick = () => setMore(false);
      moreSheetEl.onclick = (e) => {
        if (e.target === moreSheetEl) setMore(false);
      };
      moreSheetEl.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", () => {
          setMore(false);
          if (a.id === "more-backup-link") {
            setTimeout(() => {
              const sec = document.getElementById("sec-backup-restore");
              if (sec) sec.scrollIntoView({ behavior: "smooth" });
            }, 60);
          }
        });
      });
    }

    const profBtn = document.getElementById("mobile-profile-toggle");
    const profPop = document.getElementById("mobile-profile-popover");
    if (profBtn && profPop) {
      profBtn.onclick = (e) => {
        e.stopPropagation();
        const open = profPop.classList.toggle("open");
        profBtn.setAttribute("aria-expanded", open ? "true" : "false");
      };
      const profBk = document.getElementById("mobile-prof-backup");
      if (profBk) {
        profBk.onclick = () => {
          profPop.classList.remove("open");
          setTimeout(() => {
            const sec = document.getElementById("sec-backup-restore");
            if (sec) sec.scrollIntoView({ behavior: "smooth" });
          }, 60);
        };
      }
    }

    // Quick Search wiring
    const qsToggle = document.getElementById("quick-search-toggle");
    const qsModal = document.getElementById("quick-search-modal");
    const qsClose = document.getElementById("qs-close");
    const qsInput = document.getElementById("qs-input");
    const qsMic = document.getElementById("qs-mic");
    const qsRes = document.getElementById("qs-results");
    const qsTitle = document.getElementById("qs-title");
    if (qsTitle) qsTitle.textContent = `🔍 ${t("త్వరిత శోధన (కస్టమర్లు & వస్తువులు)", "Quick Search (Customers & Products)")}`;
    if (qsInput) qsInput.placeholder = t("పేరు, ఊరు, #001 లేదా వస్తువు...", "Search customers, villages, or products...");

    function renderQuickSearchResults(q) {
      if (!qsRes) return;
      const clean = (q || "").trim();
      if (!clean) {
        qsRes.innerHTML = `<p class="subtitle" style="margin:0;">${esc(t("వెతకడానికి టైప్ చేయండి లేదా మైక్ నొక్కండి.", "Type or tap mic to search customers & products."))}</p>`;
        return;
      }
      const hits = [];
      activeCustomers()
        .filter((c) => matchesQuery(clean, [c.serialNumber, c.name, c.nameTe, c.village, c.mobile]))
        .slice(0, 6)
        .forEach((c) => {
          const sum = getCustomerSummary(c.id);
          hits.push(`<a href="#customer/${c.id}" class="qs-result-item"><span>👥 <strong>#${esc(c.serialNumber)} ${esc(c.name)}</strong> <small>(${esc(c.village)})</small></span><span class="badge ${sum.pendingBalance > 0 ? "badge-red" : "badge-green"}">${fmtInr(sum.pendingBalance)}</span></a>`);
        });
      state.products
        .filter((pr) => matchesQuery(clean, [pr.itemNumber, pr.name, pr.nameTe]))
        .slice(0, 6)
        .forEach((pr) => {
          hits.push(`<a href="#product/${pr.id}" class="qs-result-item"><span>📦 <strong>${esc(pr.name)}</strong> <small>#${esc(pr.itemNumber)}</small></span><span class="badge badge-blue">${fmtInr(pr.sellingPrice)}</span></a>`);
        });
      qsRes.innerHTML = hits.length ? hits.join("") : `<p class="subtitle" style="margin:0;">${esc(t("ఫలితాలు లేవు.", "No matching results."))}</p>`;
    }

    if (qsToggle && qsModal) {
      qsToggle.onclick = () => {
        qsModal.classList.add("open");
        renderQuickSearchResults(qsInput ? qsInput.value : "");
        if (qsInput) setTimeout(() => qsInput.focus(), 40);
      };
      if (qsClose) qsClose.onclick = () => qsModal.classList.remove("open");
      qsModal.onclick = (e) => { if (e.target === qsModal) qsModal.classList.remove("open"); };
      if (qsInput) qsInput.oninput = () => renderQuickSearchResults(qsInput.value);
      if (qsRes) qsRes.onclick = (e) => { if (e.target.closest("a")) qsModal.classList.remove("open"); };
      if (qsMic && SpeechRecognition) {
        qsMic.onclick = () => {
          const rec = new SpeechRecognition();
          rec.lang = state.settings.lang === "en" ? "en-IN" : "te-IN";
          qsMic.classList.add("listening");
          rec.onresult = (ev) => {
            qsMic.classList.remove("listening");
            qsInput.value = ev.results[0][0].transcript.trim();
            renderQuickSearchResults(qsInput.value);
          };
          rec.onerror = () => qsMic.classList.remove("listening");
          rec.onend = () => qsMic.classList.remove("listening");
          rec.start();
        };
      }
    }

    document.querySelectorAll("[data-mic-btn]").forEach((btn) => {
      btn.onclick = startGlobalMic;
    });
  }

  /* ---------------- Page Renderers ---------------- */
  function renderDashboard(root) {
    const dr = getDailyReport(ui.dashDate);
    const totalPendingAll = activeCustomers().reduce((acc, c) => acc + getCustomerSummary(c.id).pendingBalance, 0);

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>${esc(t("ఈరోజు షాప్ రిపోర్ట్", "Today's Shop Report"))} (${esc(fmtDmy(dr.date))})</h1>
          <p class="subtitle">${esc(t("మొత్తం కస్టమర్ల బాకీ", "Total pending customer credit across shop"))}: <strong>${fmtInr(totalPendingAll)}</strong></p>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <input type="date" id="dash-date-input" value="${esc(dr.date)}" style="width:auto;">
        </div>
      </div>

      <div class="kpi-grid">
        <button type="button" class="kpi-card info kpi-clickable" id="gh-kpi-total-sales" aria-expanded="false">
          <div class="kpi-label">${esc(t("ఈరోజు మొత్తం అమ్మకాలు", "Total Sales Today"))}</div>
          <div class="kpi-value">${fmtInr(dr.totalSales)}</div>
          <div class="kpi-sub">${dr.salesToday.length} ${esc(t("బిల్లులు", "bills"))} · <span style="color:#0284c7; font-weight:700;">${esc(t("వివరాలు చూడండి ▾", "Tap to view ▾"))}</span></div>
        </button>
        <div class="kpi-card success">
          <div class="kpi-label">${esc(t("వచ్చిన నగదు + PhonePe", "Cash & UPI Received"))}</div>
          <div class="kpi-value">${fmtInr(dr.cashReceivedSales)}</div>
          <div class="kpi-sub">${fmtInr(dr.cashSalesToday)} · ${fmtInr(dr.upiSalesToday)} · ${esc(t("పాత", "Old"))}: ${fmtInr(dr.oldCreditCollected)}</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">${esc(t("ఈరోజు కొత్త అప్పు", "New Credit (Appu)"))}</div>
          <div class="kpi-value">${fmtInr(dr.newCredit)}</div>
          <div class="kpi-sub">${dr.creditSalesToday.length} ${esc(t("అప్పు బిల్లులు", "credit bills"))}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${esc(t("ఈరోజు లాభం (FIFO)", "Today's Profit"))}</div>
          <div class="kpi-value">${fmtInr(dr.profitToday)}</div>
          <div class="kpi-sub">${esc(t("అసలు కొన్న ఖర్చు తీసివేయగా", "After actual FIFO cost"))}</div>
        </div>
      </div>

      <div class="card" id="gh-todays-sales-card" style="display:none;">
        <div class="card-head">
          <div>
            <h2>${esc(t("ఈరోజు మొత్తం అమ్మకాలు", "Total Sales Today"))} (${esc(fmtDmy(dr.date))}) — ${fmtInr(dr.totalSales)}</h2>
            <p class="subtitle" style="margin:2px 0 0;">${dr.salesToday.length} ${esc(t("బిల్లులు నమోదయ్యాయి", "bills recorded on this date"))}</p>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <a href="#sales" class="btn btn-secondary btn-sm">${esc(t("అమ్మకాల పేజీ", "Open Sales"))}</a>
            <button type="button" class="btn btn-secondary btn-sm" id="gh-close-sales-card">✖</button>
          </div>
        </div>
        ${dr.salesToday.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>${esc(t("బిల్", "Bill #"))}</th><th>${esc(t("సమయం", "Date & Time"))}</th><th>${esc(t("కస్టమర్", "Customer"))}</th><th>${esc(t("వస్తువులు", "Items"))}</th><th class="num">${esc(t("మొత్తం", "Total"))}</th><th class="num">Cash</th><th class="num">UPI</th><th class="num">${esc(t("అప్పు", "Appu"))}</th></tr></thead>
            <tbody>
              ${dr.salesToday.map((st) => `
                <tr>
                  <td><a href="#bill/${st.id}" class="serial-pill">${esc(st.billNumber)}</a></td>
                  <td>${esc(fmtDmyDt(st.saleDatetime))}</td>
                  <td>${st.customer ? `<a href="#customer/${st.customer.id}"><span class="serial-pill">#${esc(st.customer.serialNumber)}</span> ${esc(st.customer.name)}</a>` : esc(t("నగదు కస్టమర్", "Walk-in"))}</td>
                  <td>${esc((st.items || []).map((x) => `${x.name} × ${fmtQty(x.quantity)} ${x.unit}`).join(", ") || st.notes || "-")}</td>
                  <td class="num"><strong>${fmtInr(st.totalAmount)}</strong></td>
                  <td class="num">${fmtInr(st.cashPaid)}</td>
                  <td class="num">${fmtInr(st.upiPaid)}</td>
                  <td class="num">${st.creditAmount > 0 ? `<span class="badge badge-amber">${fmtInr(st.creditAmount)}</span>` : `<span class="badge badge-green">₹0</span>`}</td>
                </tr>`).join("")}
            </tbody>
            <tfoot>
              <tr style="background:rgba(241,245,249,0.8); font-weight:800;">
                <td colspan="4">${esc(t("ఈరోజు మొత్తం అమ్మకాలు", "Total Sales Today"))} (${dr.salesToday.length} ${esc(t("బిల్లులు", "bills"))})</td>
                <td class="num">${fmtInr(dr.totalSales)}</td>
                <td class="num" colspan="2">${fmtInr(dr.cashReceivedSales)} ${esc(t("కట్టినది", "paid"))}</td>
                <td class="num">${fmtInr(dr.newCredit)}</td>
              </tr>
            </tfoot>
          </table>
        </div>` : `<p class="subtitle">${esc(t("ఈ తేదీన అమ్మకాలు నమోదు కాలేదు.", "No sales recorded for this date."))}</p>`}
      </div>

      <div class="quick-actions">
        <a href="#sales" class="action-tile"><span class="action-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg></span><span>${esc(t("కొత్త బిల్ / అమ్మకం", "New Sale / Bill"))}</span></a>
        <a href="#customers" class="action-tile"><span class="action-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/><circle cx="17.5" cy="8.5" r="2.5"/><path d="M18 14.5a5 5 0 0 1 4 5.5"/></svg></span><span>${esc(t("కస్టమర్ + అప్పు", "Customers & Appu"))}</span></a>
        <a href="#villages" class="action-tile"><span class="action-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg></span><span>${esc(t("గ్రామాల వారీ అప్పు", "Village Credit List"))}</span></a>
        <a href="#reports" class="action-tile"><span class="action-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16"/><path d="M7 20v-7M12 20V6M17 20v-10"/></svg></span><span>${esc(t("లాభం & GST రిపోర్ట్", "Profit & GST"))}</span></a>
      </div>

      <section class="voice-hero">
        <div class="voice-hero-top">
          <div>
            <h2 style="margin:0 0 4px;">${esc(t("మన షాప్ — వాయిస్ అసిస్టెంట్", "Mana Shop — Voice Assistant"))}</h2>
            <p class="subtitle" style="margin:0;">${esc(t("పైనున్న మైక్ బటన్ నొక్కి తెలుగులో లేదా ఇంగ్లీష్‌లో సహజంగా మాట్లాడండి. సేవ్ చేసే ముందు వివరాలు చదివి వినిపిస్తాము.", "Tap the mic at the top and speak naturally in Telugu or English. Readback confirmation appears before saving."))}</p>
          </div>
        </div>
        <div class="voice-text-row">
          <input type="text" id="voice-text-input" data-no-mic placeholder="${esc(t("ఉదా: రమేష్ కి 2000 రూపాయల వస్తువులు ఇచ్చాను...", "Type or speak command, e.g. Ramesh gave 2000 items..."))}">
          <button type="button" id="voice-run-btn" class="btn">${esc(t("చెప్పు / నడుపు", "Run Command"))}</button>
        </div>
        <div class="voice-chips">
          <button type="button" class="voice-chip" data-chip="రమేష్ కి 2000 రూపాయల వస్తువులు ఇచ్చాను">రమేష్ కి 2000 వస్తువులు</button>
          <button type="button" class="voice-chip" data-chip="రమేష్ 500 రూపాయలు ఇచ్చాడు">రమేష్ 500 ఇచ్చాడు</button>
          <button type="button" class="voice-chip" data-chip="ఈరోజు ఎంత అమ్మకాలు జరిగాయి?">ఈరోజు అమ్మకాలు?</button>
          <button type="button" class="voice-chip" data-chip="రమేష్ కి ఇంకా ఎంత అప్పు ఉంది?">రమేష్ అప్పు ఎంత?</button>
          <button type="button" class="voice-chip" data-chip="Gurazala గ్రామంలో అప్పులు ఉన్న వాళ్ళని చూపించు">Gurazala అప్పులు</button>
        </div>
      </section>

      <div class="grid-2">
        <div class="card">
          <h2>${esc(t("ఈరోజు అమ్మిన వస్తువులు", "Items Sold Today"))}</h2>
          ${dr.itemsSoldToday.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>${esc(t("వస్తువు", "Item"))}</th><th class="num">${esc(t("పరిమాణం", "Qty"))}</th><th class="num">${esc(t("అమ్మకం", "Sales"))}</th><th class="num">${esc(t("లాభం", "Profit"))}</th></tr></thead>
              <tbody>
                ${dr.itemsSoldToday.map((it) => `<tr><td><strong>${esc(it.name)}</strong></td><td class="num">${fmtQty(it.qty)} ${esc(it.unit)}</td><td class="num">${fmtInr(it.revenue)}</td><td class="num"><strong>${fmtInr(it.profit)}</strong></td></tr>`).join("")}
              </tbody>
            </table>
          </div>` : `<p class="subtitle">${esc(t("ఈ తేదీన అమ్మకాలు నమోదు కాలేదు.", "No sales recorded for this date."))}</p>`}
        </div>

        <div class="card">
          <h2>${esc(t("ఈరోజు అప్పు & వసూళ్లు", "Credit Given & Collected"))}</h2>
          ${dr.creditSalesToday.length ? `
            <h3 style="font-size:0.95rem;">${esc(t("అప్పు బిల్లులు", "Credit Given"))}</h3>
            <div class="table-wrap" style="margin-bottom:14px;">
              <table>
                <thead><tr><th>${esc(t("కస్టమర్", "Customer"))}</th><th>${esc(t("బిల్", "Bill"))}</th><th class="num">${esc(t("కట్టినది", "Paid"))}</th><th class="num">${esc(t("కొత్త అప్పు", "Appu"))}</th></tr></thead>
                <tbody>
                  ${dr.creditSalesToday.map((cs) => `
                    <tr>
                      <td><a href="#customer/${cs.customerId}"><span class="serial-pill">#${esc(cs.customer ? cs.customer.serialNumber : "")}</span> ${esc(cs.customer ? cs.customer.name : "")}</a></td>
                      <td><a href="#bill/${cs.id}" class="serial-pill">${esc(cs.billNumber)}</a></td>
                      <td class="num">${fmtInr(cs.paidAmount)}</td>
                      <td class="num"><span class="badge badge-amber">${fmtInr(cs.creditAmount)}</span></td>
                    </tr>`).join("")}
                </tbody>
              </table>
            </div>` : `<p class="subtitle">${esc(t("ఈరోజు కొత్త అప్పు లేదు.", "No new credit given on this date."))}</p>`}

          <h3 style="font-size:0.95rem;">${esc(t("పాత అప్పు వసూళ్లు", "Old Credit Collected"))}</h3>
          ${dr.paymentsToday.length ? `
            <div class="table-wrap">
              <table>
                <thead><tr><th>${esc(t("కస్టమర్", "Customer"))}</th><th class="num">${esc(t("వసూలు", "Paid"))}</th></tr></thead>
                <tbody>
                  ${dr.paymentsToday.map((p) => `<tr><td><a href="#customer/${p.customerId}"><span class="serial-pill">#${esc(p.customer.serialNumber)}</span> ${esc(p.customer.name)}</a></td><td class="num"><span class="badge badge-green">${fmtInr(p.amount)}</span></td></tr>`).join("")}
                </tbody>
              </table>
            </div>` : `<p class="subtitle">${esc(t("ఈరోజు పాత అప్పు వసూళ్లు లేవు.", "No old credit collected on this date."))}</p>`}
        </div>
      </div>
    `;

    const ghKpiSales = document.getElementById("gh-kpi-total-sales");
    const ghSalesCard = document.getElementById("gh-todays-sales-card");
    const ghCloseSales = document.getElementById("gh-close-sales-card");
    if (ghKpiSales && ghSalesCard) {
      ghKpiSales.onclick = () => {
        const open = ghSalesCard.style.display === "none";
        ghSalesCard.style.display = open ? "block" : "none";
        ghKpiSales.classList.toggle("active", open);
        ghKpiSales.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) ghSalesCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
    }
    if (ghCloseSales && ghSalesCard && ghKpiSales) {
      ghCloseSales.onclick = () => {
        ghSalesCard.style.display = "none";
        ghKpiSales.classList.remove("active");
        ghKpiSales.setAttribute("aria-expanded", "false");
      };
    }

    document.getElementById("dash-date-input").onchange = (e) => {
      ui.dashDate = e.target.value || todayIso();
      render();
    };
    document.getElementById("voice-run-btn").onclick = () => processVoiceCommand(document.getElementById("voice-text-input").value);
    document.getElementById("voice-text-input").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); processVoiceCommand(e.target.value); }
    };
    root.querySelectorAll("[data-chip]").forEach((ch) => {
      ch.onclick = () => processVoiceCommand(ch.getAttribute("data-chip"));
    });
  }

  function renderBillBuilderWidget(containerId, requireCustomer) {
    const custOpts = activeCustomers()
      .map((c) => `<option value="${c.id}">#${esc(c.serialNumber)} ${esc(c.name)} (${esc(c.village)})</option>`)
      .join("");
    const prodOpts = state.products
      .map((p) => {
        const st = getProductStats(p);
        return `<option value="${p.id}" data-price="${p.sellingPrice}" data-unit="${esc(p.unit)}">${esc(p.name)} — ${fmtInr(p.sellingPrice)} (${fmtQty(st.remainingStock)} ${esc(p.unit)} left)</option>`;
      })
      .join("");

    return `
      <form id="${containerId}-form">
        <div class="form-grid">
          ${requireCustomer !== false ? `
          <div class="form-group">
            <label>${esc(t("కస్టమర్ (అప్పు కోసం అవసరం)", "Customer (Required for Appu)"))}</label>
            <select name="customer_id" id="${containerId}-cust">
              <option value="">-- ${esc(t("నగదు / Walk-in", "Walk-in Cash Customer"))} --</option>
              ${custOpts}
            </select>
          </div>` : ""}
          <div class="form-group">
            <label>${esc(t("తేదీ", "Date"))}</label>
            <input type="date" name="sale_date" value="${esc(todayIso())}">
          </div>
          <div class="form-group">
            <label>${esc(t("💵 నగదు (Cash ₹)", "💵 Cash Paid (₹)"))}</label>
            <input type="number" step="0.01" min="0" name="cash_paid" id="${containerId}-cash" placeholder="0">
          </div>
          <div class="form-group">
            <label>${esc(t("📱 PhonePe / UPI (₹)", "📱 PhonePe / UPI (₹)"))}</label>
            <input type="number" step="0.01" min="0" name="upi_paid" id="${containerId}-upi" placeholder="0">
          </div>
        </div>

        <div class="bill-widget">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <strong>🛒 ${esc(t("వస్తువులు జోడించండి (స్టాక్ లేదా ఇతర వస్తువు)", "Add Items (Catalog Stock or Custom Item)"))}</strong>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="${containerId}-add-stock">+ ${esc(t("స్టాక్ వస్తువు", "Add Stock Item"))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="${containerId}-add-custom">+ ${esc(t("1 వరుస", "Add 1 Row"))}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="${containerId}-add-5">+ ${esc(t("5 వరుసలు", "Add 5 Rows"))}</button>
            </div>
          </div>
          <div id="${containerId}-rows" style="display:flex; flex-direction:column; gap:8px;"></div>
          <div id="${containerId}-preview" class="credit-preview">
            ${esc(t("మొత్తం", "Total"))}: ₹0 · ${esc(t("కట్టినది", "Paid"))}: ₹0 · ${esc(t("కొత్త అప్పు", "New Appu"))}: ₹0
          </div>
        </div>

        <div class="form-group" style="margin-top:12px;">
          <label>${esc(t("గమనిక", "Notes"))}</label>
          <input type="text" name="notes" placeholder="${esc(t("ఐచ్ఛిక గమనిక", "Optional bill note"))}">
        </div>
        <div style="margin-top:14px;">
          <button type="submit" class="btn">✅ ${esc(t("బిల్ సేవ్ చేయి", "Save Bill"))}</button>
        </div>
      </form>
      <template id="${containerId}-prod-opts">${prodOpts}</template>
    `;
  }

  function wireBillBuilder(containerId, onSubmitSale) {
    const form = document.getElementById(`${containerId}-form`);
    if (!form) return;
    const rowsEl = document.getElementById(`${containerId}-rows`);
    const previewEl = document.getElementById(`${containerId}-preview`);
    const cashIn = document.getElementById(`${containerId}-cash`);
    const upiIn = document.getElementById(`${containerId}-upi`);
    const prodOptsHtml = document.getElementById(`${containerId}-prod-opts`).innerHTML;

    function recalc() {
      let total = 0;
      rowsEl.querySelectorAll(".bw-row").forEach((r) => {
        if (r.dataset.kind === "stock") {
          const sel = r.querySelector(".bw-prod");
          const opt = sel.options[sel.selectedIndex];
          const price = num(r.querySelector(".bw-price").value || (opt ? opt.dataset.price : 0));
          const q = num(r.querySelector(".bw-qty").value || 0);
          total += q * price;
        } else {
          const q = num(r.querySelector(".bw-qty").value || 1);
          const p = num(r.querySelector(".bw-price").value || 0);
          total += q * p;
        }
      });
      const cash = Math.max(0, num(cashIn.value));
      const upi = Math.max(0, num(upiIn.value));
      const paid = Math.min(total, cash + upi);
      const appu = Math.max(0, total - paid);
      previewEl.textContent = `${t("మొత్తం", "Total")}: ${fmtInr(total)} · ${t("కట్టినది", "Paid")}: ${fmtInr(paid)} · ${t("కొత్త అప్పు", "New Appu")}: ${fmtInr(appu)}`;
    }

    function addStockRow() {
      const div = document.createElement("div");
      div.className = "bw-row form-grid";
      div.dataset.kind = "stock";
      div.style.cssText = "align-items:end; background:rgba(255,255,255,0.65); padding:10px; border-radius:12px; border:1px solid var(--border);";
      div.innerHTML = `
        <div class="form-group"><label>${esc(t("వస్తువు", "Product"))}</label><select class="bw-prod"><option value="">-- Select --</option>${prodOptsHtml}</select></div>
        <div class="form-group"><label>${esc(t("పరిమాణం", "Qty"))}</label><input type="number" step="0.01" min="0.01" class="bw-qty" value="1"></div>
        <div class="form-group"><label>${esc(t("ధర (₹)", "Rate (₹)"))}</label><input type="number" step="0.01" min="0" class="bw-price" placeholder="0"></div>
        <div><button type="button" class="btn btn-secondary btn-sm bw-del">🗑️</button></div>
      `;
      const sel = div.querySelector(".bw-prod");
      const priceIn = div.querySelector(".bw-price");
      sel.onchange = () => {
        const opt = sel.options[sel.selectedIndex];
        if (opt && opt.dataset.price) priceIn.value = opt.dataset.price;
        recalc();
      };
      div.querySelector(".bw-qty").oninput = recalc;
      priceIn.oninput = recalc;
      div.querySelector(".bw-del").onclick = () => { div.remove(); recalc(); };
      rowsEl.appendChild(div);
      attachInlineFieldMics(div);
      recalc();
    }

    function addCustomRow() {
      const div = document.createElement("div");
      div.className = "bw-row form-grid";
      div.dataset.kind = "custom";
      div.style.cssText = "align-items:end; background:rgba(255,255,255,0.65); padding:10px; border-radius:12px; border:1px solid var(--border);";
      div.innerHTML = `
        <div class="form-group"><label>${esc(t("వస్తువు పేరు", "Item Name"))}</label><input type="text" class="bw-name" placeholder="${esc(t("ఉదా: కిరాణా సామాను", "e.g. Rice / Groceries"))}"></div>
        <div class="form-group"><label>${esc(t("పరిమాణం", "Qty"))}</label><input type="number" step="0.01" min="0.01" class="bw-qty" value="1"></div>
        <div class="form-group"><label>${esc(t("ధర (₹)", "Rate (₹)"))}</label><input type="number" step="0.01" min="0" class="bw-price" placeholder="0"></div>
        <div><button type="button" class="btn btn-secondary btn-sm bw-del">🗑️</button></div>
      `;
      div.querySelector(".bw-qty").oninput = recalc;
      div.querySelector(".bw-price").oninput = recalc;
      div.querySelector(".bw-del").onclick = () => { div.remove(); recalc(); };
      rowsEl.appendChild(div);
      attachInlineFieldMics(div);
      recalc();
    }

    document.getElementById(`${containerId}-add-stock`).onclick = addStockRow;
    document.getElementById(`${containerId}-add-custom`).onclick = addCustomRow;
    const add5Btn = document.getElementById(`${containerId}-add-5`);
    if (add5Btn) add5Btn.onclick = () => { for (let i = 0; i < 5; i++) addCustomRow(); };
    cashIn.oninput = recalc;
    upiIn.oninput = recalc;
    for (let i = 0; i < 5; i++) addCustomRow();

    form.onsubmit = (e) => {
      e.preventDefault();
      const stockItems = [];
      const customItems = [];
      rowsEl.querySelectorAll(".bw-row").forEach((r) => {
        if (r.dataset.kind === "stock") {
          const pid = r.querySelector(".bw-prod").value;
          const q = num(r.querySelector(".bw-qty").value);
          const p = num(r.querySelector(".bw-price").value);
          if (pid && q > 0) stockItems.push({ productId: pid, quantity: q, unitPrice: p });
        } else {
          const nm = r.querySelector(".bw-name").value.trim();
          const q = num(r.querySelector(".bw-qty").value || 1);
          const p = num(r.querySelector(".bw-price").value);
          if (nm && p > 0) customItems.push({ name: nm, quantity: q, unit: "pcs", unitPrice: p });
        }
      });
      onSubmitSale({
        customerId: form.customer_id ? form.customer_id.value : null,
        saleDatetime: form.sale_date.value,
        cashPaid: cashIn.value,
        upiPaid: upiIn.value,
        notes: form.notes.value,
        items: stockItems,
        customItems,
      });
    };
  }

  function renderSales(root) {
    const recent = state.sales.slice().reverse().map(enrichSale);
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>🧾 ${esc(t("అమ్మకాలు & బిల్లింగ్", "Sales & Billing"))}</h1>
          <p class="subtitle">${esc(t("ఒకటి లేదా ఎక్కువ వస్తువులతో బిల్ తయారు చేసి నగదు, PhonePe, లేదా అప్పు నమోదు చేయండి.", "Create single or multi-item bills with Cash, PhonePe/UPI, or Appu."))}</p>
        </div>
      </div>

      <div class="card">
        <h2>➕ ${esc(t("కొత్త బిల్ నమోదు", "New Sale / Bill"))}</h2>
        ${renderBillBuilderWidget("sales-new", true)}
      </div>

      <div class="card">
        <h2>📋 ${esc(t("ఇటీవలి బిల్లులు", "Recent Bills"))} (${recent.length})</h2>
        ${recent.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${esc(t("బిల్", "Bill #"))}</th>
                <th>${esc(t("తేదీ", "Date"))}</th>
                <th>${esc(t("కస్టమర్", "Customer"))}</th>
                <th class="num">${esc(t("మొత్తం", "Total"))}</th>
                <th class="num">💵 Cash</th>
                <th class="num">📱 UPI</th>
                <th class="num">${esc(t("అప్పు", "Appu"))}</th>
                <th class="num">${esc(t("లాభం", "Profit"))}</th>
              </tr>
            </thead>
            <tbody>
              ${recent.map((s) => `
                <tr>
                  <td><a href="#bill/${s.id}" class="serial-pill">${esc(s.billNumber)}</a></td>
                  <td>${esc(fmtDmyDt(s.saleDatetime))}</td>
                  <td>${s.customer ? `<a href="#customer/${s.customer.id}">#${esc(s.customer.serialNumber)} ${esc(s.customer.name)}</a><div class="subtitle" style="font-size:0.76rem;">${esc(s.customer.village)}</div>` : esc(t("నగదు కస్టమర్", "Walk-in Cash"))}</td>
                  <td class="num"><strong>${fmtInr(s.totalAmount)}</strong></td>
                  <td class="num">${fmtInr(s.cashPaid)}</td>
                  <td class="num">${fmtInr(s.upiPaid)}</td>
                  <td class="num">${s.billRemaining > 0 ? `<span class="badge badge-amber">${fmtInr(s.billRemaining)}</span>` : `<span class="badge badge-green">₹0</span>`}</td>
                  <td class="num">${fmtInr(s.totalProfit)}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<p class="subtitle">${esc(t("ఇంకా అమ్మకాలు లేవు.", "No sales recorded yet."))}</p>`}
      </div>
    `;

    wireBillBuilder("sales-new", (payload) => {
      try {
        const s = recordSale(payload);
        showFlash(t(`✅ ${s.billNumber} సేవ్ అయింది!`, `Bill ${s.billNumber} saved!`));
        go(`#bill/${s.id}`);
      } catch (err) {
        showFlash(err.message, "error");
      }
    });
  }

  function renderBillDetail(root, billId) {
    const raw = state.sales.find((s) => s.id === Number(billId));
    if (!raw) {
      root.innerHTML = `<div class="card"><p>${esc(t("బిల్ కనబడలేదు.", "Bill not found."))}</p><a href="#sales" class="btn">← Back</a></div>`;
      return;
    }
    const bill = enrichSale(raw);
    const timeline = getBillTimeline(bill);
    const s = state.settings;
    const c = bill.customer;

    root.innerHTML = `
      <div class="page-header no-print">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${c ? `<a href="#customer/${c.id}" class="btn btn-secondary">← #${esc(c.serialNumber)} ${esc(c.name)}</a>` : `<a href="#sales" class="btn btn-secondary">← ${esc(t("అమ్మకాలు", "Sales"))}</a>`}
          <button type="button" class="btn btn-secondary" id="toggle-edit-bill">✏️ ${esc(t("బిల్ మార్చు", "Edit Bill"))}</button>
        </div>
        <button type="button" class="btn" onclick="window.print()">🖨️ ${esc(t("బిల్ ప్రింట్", "Print Bill"))}</button>
      </div>

      ${ui.editingBill ? `
      <div class="card no-print">
        <h2>✏️ ${esc(t("బిల్ వివరాలు మార్చు", "Edit Bill Details"))}</h2>
        <form id="edit-bill-form">
          <div class="form-grid">
            <div class="form-group"><label>${esc(t("తేదీ", "Date"))}</label><input type="date" name="sale_date" value="${esc(bill.saleDatetime.slice(0, 10))}"></div>
            <div class="form-group"><label>💵 Cash (₹)</label><input type="number" step="0.01" min="0" name="cash_paid" value="${bill.cashPaid}"></div>
            <div class="form-group"><label>📱 PhonePe / UPI (₹)</label><input type="number" step="0.01" min="0" name="upi_paid" value="${bill.upiPaid}"></div>
            <div class="form-group"><label>${esc(t("గమనిక", "Notes"))}</label><input type="text" name="notes" value="${esc(bill.notes)}"></div>
          </div>
          <div style="margin-top:12px;">
            <strong>${esc(t("వస్తువులు", "Items"))}</strong>
            <div id="eb-rows" style="display:flex; flex-direction:column; gap:8px; margin-top:8px;">
              ${(bill.items || []).map((it) => `
                <div class="form-grid eb-row" style="background:rgba(255,255,255,0.65); padding:10px; border-radius:10px; border:1px solid var(--border);">
                  <div class="form-group"><label>${esc(t("వస్తువు", "Item"))}</label><input type="text" class="eb-name" value="${esc(it.name)}"></div>
                  <div class="form-group"><label>${esc(t("పరిమాణం", "Qty"))}</label><input type="number" step="0.01" min="0.01" class="eb-qty" value="${it.quantity}"></div>
                  <div class="form-group"><label>${esc(t("ధర (₹)", "Rate (₹)"))}</label><input type="number" step="0.01" min="0" class="eb-price" value="${it.unitPrice}"></div>
                </div>`).join("")}
            </div>
          </div>
          <div style="margin-top:12px; display:flex; gap:8px;">
            <button type="submit" class="btn">💾 ${esc(t("మార్పులు సేవ్ చేయి", "Save Changes"))}</button>
            <button type="button" class="btn btn-secondary" id="cancel-edit-bill">${esc(t("రద్దు", "Cancel"))}</button>
          </div>
        </form>
      </div>` : ""}

      <div class="invoice-sheet">
        <div class="invoice-header">
          <div>
            <h1 style="margin:0;">🏪 ${esc(s.shopName)}</h1>
            ${s.ownerName ? `<div style="font-weight:700;">👤 ${esc(t("యజమాని", "Owner"))}: ${esc(s.ownerName)}${s.ownerPhone ? ` · 📞 ${esc(s.ownerPhone)}` : ""}</div>` : ""}
            ${s.ownerAddress ? `<div class="subtitle">${esc(s.ownerAddress)}</div>` : ""}
            ${s.gstin ? `<div class="subtitle">GSTIN: ${esc(s.gstin)}</div>` : ""}
          </div>
          <div style="text-align:right;">
            <div class="serial-pill" style="font-size:1rem; padding:4px 12px;">${esc(bill.billNumber)}</div>
            <div style="margin-top:6px; font-weight:700;">📅 ${esc(t("వస్తువులు తీసుకున్న తేదీ", "Date Taken"))}: ${esc(fmtDmyDt(bill.saleDatetime))}</div>
            <div style="margin-top:6px;">
              ${bill.billRemaining > 0
                ? `<span class="badge badge-red">${esc(t("ఈ బిల్లులో మిగిలిన బాకీ", "Remaining on This Bill"))}: ${fmtInr(bill.billRemaining)}</span>`
                : `<span class="badge badge-green">✅ ${esc(t("పూర్తిగా చెల్లించబడింది", "Bill Settled (₹0 Due)"))}</span>`}
            </div>
          </div>
        </div>

        <div class="invoice-parties">
          <div class="party-box">
            <h4>${esc(t("కస్టమర్ వివరాలు", "Customer Details"))}</h4>
            ${c ? `
              <div style="font-weight:800; font-size:1.05rem;"><span class="serial-pill">#${esc(c.serialNumber)}</span> ${esc(c.name)}</div>
              ${c.careOf ? `<div>${esc(t("సంరక్షకుడు", "C/o"))}: ${esc(c.careOf)}</div>` : ""}
              <div>📍 ${esc(c.village)}${c.address ? ` · ${esc(c.address)}` : ""}</div>
              ${c.mobile ? `<div>📞 ${esc(c.mobile)}</div>` : ""}
            ` : `<div style="font-weight:700;">${esc(t("నగదు కస్టమర్", "Walk-in Cash Customer"))}</div>`}
          </div>
          <div class="party-box">
            <h4>${esc(t("బిల్ సారాంశం", "Bill Summary"))}</h4>
            <div style="display:grid; grid-template-columns:1fr auto; gap:4px 12px;">
              <span>${esc(t("మొత్తం బిల్లు విలువ", "Total Bill Value"))}:</span><strong>${fmtInr(bill.totalAmount)}</strong>
              <span>${esc(t("ఆ రోజు కట్టినది", "Paid on Billing Day"))}:</span><strong>${fmtInr(bill.paidAmount)} (💵 ${fmtInr(bill.cashPaid)} + 📱 ${fmtInr(bill.upiPaid)})</strong>
              <span>${esc(t("ఆ రోజు మిగిలిన అప్పు", "Initial Appu on That Day"))}:</span><strong>${fmtInr(bill.creditAmount)}</strong>
              <span>${esc(t("తరువాత కట్టినది", "Later Payments Collected"))}:</span><strong style="color:var(--primary-hover);">${fmtInr(bill.laterPaid)}</strong>
              <span><strong>${esc(t("ఇప్పుడు మిగిలిన బాకీ", "Current Bill Remaining"))}:</strong></span><strong style="color:${bill.billRemaining > 0 ? "var(--danger)" : "var(--primary-dark)"};">${fmtInr(bill.billRemaining)}</strong>
            </div>
          </div>
        </div>

        <h3>🛒 ${esc(t("తీసుకున్న వస్తువులు", "Items Taken on"))} ${esc(fmtDmy(bill.saleDatetime))}</h3>
        <div class="table-wrap" style="margin-bottom:20px;">
          <table>
            <thead><tr><th>#</th><th>${esc(t("వస్తువు", "Item"))}</th><th class="num">${esc(t("పరిమాణం", "Qty"))}</th><th class="num">${esc(t("ధర", "Rate"))}</th><th class="num">${esc(t("మొత్తం", "Total"))}</th></tr></thead>
            <tbody>
              ${(bill.items || []).map((it, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td><strong>${esc(it.name)}</strong></td>
                  <td class="num">${fmtQty(it.quantity)} ${esc(it.unit)}</td>
                  <td class="num">${fmtInr(it.unitPrice)}</td>
                  <td class="num"><strong>${fmtInr(it.lineTotal)}</strong></td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>

        <h3>📒 ${esc(t("తేదీల వారీ చెల్లింపుల చరిత్ర", "Date-Wise Payment History on This Bill"))}</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>${esc(t("తేదీ", "Date"))}</th><th>${esc(t("లావాదేవీ", "Transaction"))}</th><th class="num">💵 Cash</th><th class="num">📱 UPI</th><th class="num">${esc(t("మొత్తం", "Amount"))}</th><th class="num">${esc(t("మిగిలినది", "Remaining After"))}</th><th class="no-print">${esc(t("మార్చు", "Edit"))}</th></tr></thead>
            <tbody>
              ${timeline.map((r) => `
                <tr>
                  <td>${esc(fmtDmyDt(r.entryDate))}</td>
                  <td>${r.entryType === "CREDIT_SALE" ? `<span class="badge badge-amber">${esc(t("వస్తువుల బిల్లు", "Bill Created"))}</span>` : `<span class="badge badge-green">${esc(t("చెల్లింపు", "Payment"))}</span>`}${r.note ? `<div class="subtitle" style="font-size:0.78rem;">${esc(r.note)}</div>` : ""}</td>
                  <td class="num">${fmtInr(r.cashAmount)}</td>
                  <td class="num">${fmtInr(r.upiAmount)}</td>
                  <td class="num"><strong>${fmtInr(r.amount)}</strong></td>
                  <td class="num"><strong>${fmtInr(r.balanceAfter)}</strong></td>
                  <td class="no-print">${r.entryType !== "CREDIT_SALE" ? `<button type="button" class="btn btn-secondary btn-sm pay-edit-btn" data-lid="${r.id}">✏️</button>` : "-"}</td>
                </tr>
                ${ui.editingPaymentId === r.id ? `
                <tr class="no-print"><td colspan="7">
                  <form class="inline-pay-edit-form form-grid" data-lid="${r.id}" style="background:rgba(248,250,252,0.95); padding:10px; border-radius:10px;">
                    <div class="form-group"><label>${esc(t("తేదీ", "Date"))}</label><input type="date" name="payment_date" value="${esc(r.entryDate.slice(0, 10))}"></div>
                    <div class="form-group"><label>💵 Cash</label><input type="number" step="0.01" min="0" name="cash_amount" value="${r.cashAmount}"></div>
                    <div class="form-group"><label>📱 UPI</label><input type="number" step="0.01" min="0" name="upi_amount" value="${r.upiAmount}"></div>
                    <div class="form-group"><label>${esc(t("గమనిక", "Note"))}</label><input type="text" name="note" value="${esc(r.note)}"></div>
                    <div style="display:flex; gap:6px; align-items:end;"><button type="submit" class="btn btn-sm">💾 Save</button><button type="button" class="btn btn-secondary btn-sm cancel-pay-edit">✖</button></div>
                  </form>
                </td></tr>` : ""}
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>

      ${c && bill.billRemaining > 0 ? `
      <div class="card no-print">
        <h2>💵 ${esc(t("ఈ బిల్లుకు ఇప్పుడు చెల్లింపు నమోదు", "Pay Against This Bill Now"))} (${esc(t("మిగిలింది", "Remaining"))}: ${fmtInr(bill.billRemaining)})</h2>
        <form id="bill-pay-form" class="form-grid">
          <div class="form-group"><label>${esc(t("తేదీ", "Payment Date"))}</label><input type="date" name="payment_date" value="${esc(todayIso())}"></div>
          <div class="form-group"><label>💵 Cash (₹)</label><input type="number" step="0.01" min="0" name="cash_amount" placeholder="0"></div>
          <div class="form-group"><label>📱 PhonePe / UPI (₹)</label><input type="number" step="0.01" min="0" name="upi_amount" placeholder="0"></div>
          <div class="form-group"><label>${esc(t("గమనిక", "Note"))}</label><input type="text" name="note" placeholder="${esc(t("చెల్లింపు వివరాలు", "Note"))}"></div>
          <div style="display:flex; align-items:end;"><button type="submit" class="btn">✅ ${esc(t("చెల్లింపు సేవ్ చేయి", "Save Payment"))}</button></div>
        </form>
      </div>` : ""}
    `;

    document.getElementById("toggle-edit-bill").onclick = () => {
      ui.editingBill = !ui.editingBill;
      render();
    };
    const cancelEb = document.getElementById("cancel-edit-bill");
    if (cancelEb) cancelEb.onclick = () => { ui.editingBill = false; render(); };

    const ebForm = document.getElementById("edit-bill-form");
    if (ebForm) {
      ebForm.onsubmit = (e) => {
        e.preventDefault();
        const items = [];
        ebForm.querySelectorAll(".eb-row").forEach((r) => {
          const nm = r.querySelector(".eb-name").value.trim();
          const q = num(r.querySelector(".eb-qty").value || 1);
          const p = num(r.querySelector(".eb-price").value);
          if (nm && p > 0) items.push({ name: nm, quantity: q, unitPrice: p });
        });
        updateSaleBillRecord(bill.id, {
          saleDate: ebForm.sale_date.value,
          cashPaid: ebForm.cash_paid.value,
          upiPaid: ebForm.upi_paid.value,
          notes: ebForm.notes.value,
          customItems: items,
        });
        ui.editingBill = false;
        showFlash(t("✅ బిల్ అప్‌డేట్ అయింది.", "Bill updated."));
        render();
      };
    }

    const payForm = document.getElementById("bill-pay-form");
    if (payForm) {
      payForm.onsubmit = (e) => {
        e.preventDefault();
        try {
          recordPayment(c.id, {
            saleId: bill.id,
            cashAmount: payForm.cash_amount.value,
            upiAmount: payForm.upi_amount.value,
            paymentDate: payForm.payment_date.value,
            note: payForm.note.value,
          });
          showFlash(t("✅ చెల్లింపు సేవ్ అయింది!", "Payment saved!"));
          render();
        } catch (err) {
          showFlash(err.message, "error");
        }
      };
    }

    root.querySelectorAll(".pay-edit-btn").forEach((b) => {
      b.onclick = () => { ui.editingPaymentId = Number(b.dataset.lid); render(); };
    });
    root.querySelectorAll(".cancel-pay-edit").forEach((b) => {
      b.onclick = () => { ui.editingPaymentId = null; render(); };
    });
    root.querySelectorAll(".inline-pay-edit-form").forEach((f) => {
      f.onsubmit = (e) => {
        e.preventDefault();
        try {
          updatePaymentEntry(f.dataset.lid, {
            paymentDate: f.payment_date.value,
            cashAmount: f.cash_amount.value,
            upiAmount: f.upi_amount.value,
            note: f.note.value,
          });
          ui.editingPaymentId = null;
          showFlash(t("✅ చెల్లింపు మార్చబడింది.", "Payment updated."));
          render();
        } catch (err) {
          showFlash(err.message, "error");
        }
      };
    });
  }

  function renderCustomers(root) {
    const villages = Array.from(new Set(activeCustomers().map((c) => c.village))).sort();
    const filtered = activeCustomers()
      .map((c) => getCustomerSummary(c.id))
      .filter((c) => {
        if (ui.customerVillage && c.village.toLowerCase() !== ui.customerVillage.toLowerCase()) return false;
        if (ui.customerDebtorsOnly && c.pendingBalance <= 0.01) return false;
        return matchesQuery(ui.customerQ, [c.serialNumber, c.name, c.nameTe, c.village, c.mobile, c.careOf]);
      });

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>👥 ${esc(t("కస్టమర్లు & అప్పుల ఖాతా", "Customers & Appu Ledger"))}</h1>
          <p class="subtitle">${esc(t("కస్టమర్ పేరు, సీరియల్ నంబర్, లేదా గ్రామం ద్వారా వెతకండి.", "Search by name, serial number, mobile, or village."))}</p>
        </div>
      </div>

      <div class="card">
        <h2>➕ ${esc(t("కొత్త కస్టమర్ (వస్తువులు + నగదు/PhonePe/అప్పుతో సహా)", "Add Customer (Optional Items + Cash/UPI/Appu)"))}</h2>
        <form id="add-cust-form">
          <div class="form-grid">
            <div class="form-group"><label>${esc(t("పేరు *", "Name *"))}</label><input type="text" name="name" required placeholder="e.g. Ramesh"></div>
            <div class="form-group"><label>${esc(t("తెలుగు పేరు", "Telugu Name"))}</label><input type="text" name="name_te" placeholder="ఉదా: రమేష్"></div>
            <div class="form-group"><label>${esc(t("గ్రామం *", "Village *"))}</label><input type="text" name="village" required placeholder="e.g. Gurazala"></div>
            <div class="form-group"><label>${esc(t("మొబైల్", "Mobile"))}</label><input type="tel" name="mobile" placeholder="98480..."></div>
            <div class="form-group"><label>${esc(t("సంరక్షకుడు", "C/o"))}</label><input type="text" name="care_of" placeholder="S/o ..."></div>
            <div class="form-group"><label>${esc(t("చిరునామా", "Address"))}</label><input type="text" name="address"></div>
          </div>
          <div id="cust-init-bill-wrap" style="margin-top:12px;">
            <details>
              <summary style="cursor:pointer; font-weight:700; color:var(--primary-hover);">🛒 ${esc(t("ఇప్పుడే వస్తువులు / అప్పు జోడించాలా? (ఐచ్ఛికం)", "Also add items taken & Cash/PhonePe/Appu right now? (Optional)"))}</summary>
              <div style="margin-top:12px;">
                ${renderBillBuilderWidget("cust-init", false).replace(/<form[^>]*>/, "").replace(/<\/form>/, "").replace(/<div style="margin-top:14px;">[\s\S]*?<\/div>\s*<template/, "<template")}
              </div>
            </details>
          </div>
          <div style="margin-top:14px;">
            <button type="submit" class="btn">✅ ${esc(t("కస్టమర్‌ను సేవ్ చేయి", "Save Customer"))}</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="search-bar">
          <input type="text" id="cust-search-q" value="${esc(ui.customerQ)}" placeholder="${esc(t("కస్టమర్ లేదా ఊరు వెతకండి...", "Search name, #001, mobile, village..."))}">
          <select id="cust-village-filter" style="max-width:200px;">
            <option value="">${esc(t("అన్ని గ్రామాలు", "All Villages"))}</option>
            ${villages.map((v) => `<option value="${esc(v)}" ${ui.customerVillage === v ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select>
          <button type="button" id="cust-debt-toggle" class="btn ${ui.customerDebtorsOnly ? "" : "btn-secondary"} btn-sm">${esc(t("అప్పు ఉన్నవారు మాత్రమే", "Debtors Only"))}</button>
        </div>

        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>${esc(t("కస్టమర్", "Customer"))}</th><th>${esc(t("గ్రామం", "Village"))}</th><th>${esc(t("మొబైల్", "Mobile"))}</th><th class="num">${esc(t("మొత్తం కొనుగోలు", "Purchases"))}</th><th class="num">${esc(t("బాకీ", "Pending Appu"))}</th><th class="no-print"></th></tr></thead>
            <tbody>
              ${filtered.map((c) => `
                <tr>
                  <td><span class="serial-pill">#${esc(c.serialNumber)}</span></td>
                  <td><a href="#customer/${c.id}"><strong>${esc(c.name)}</strong></a>${c.nameTe ? `<div class="subtitle" style="font-size:0.78rem;">${esc(c.nameTe)}</div>` : ""}</td>
                  <td>${esc(c.village)}</td>
                  <td>${esc(c.mobile || "-")}</td>
                  <td class="num">${fmtInr(c.totalPurchases)}</td>
                  <td class="num">${c.pendingBalance > 0 ? `<span class="badge badge-red">${fmtInr(c.pendingBalance)}</span>` : `<span class="badge badge-green">₹0</span>`}</td>
                  <td class="no-print" style="text-align:right;">
                    ${dotsMenuHtml(`
                      <a href="#customer/${c.id}" class="dots-item">✏️ ${esc(t("చూడు / మార్చు", "View / Edit"))}</a>
                      <button type="button" class="dots-item dots-item-danger del-cust-btn" data-cid="${c.id}" data-cname="${esc(c.name)}">🗑️ ${esc(t("తొలగించు", "Delete Customer"))}</button>
                    `)}
                  </td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Wire optional initial items widget manually inside add-cust-form
    const initRows = document.getElementById("cust-init-rows");
    const initCash = document.getElementById("cust-init-cash");
    const initUpi = document.getElementById("cust-init-upi");
    const initPreview = document.getElementById("cust-init-preview");
    const prodOptsHtml = document.getElementById("cust-init-prod-opts").innerHTML;

    function recalcInit() {
      let total = 0;
      initRows.querySelectorAll(".bw-row").forEach((r) => {
        total += num(r.querySelector(".bw-qty").value || 0) * num(r.querySelector(".bw-price").value || 0);
      });
      const paid = Math.min(total, num(initCash.value) + num(initUpi.value));
      initPreview.textContent = `${t("మొత్తం", "Total")}: ${fmtInr(total)} · ${t("కట్టినది", "Paid")}: ${fmtInr(paid)} · ${t("కొత్త అప్పు", "New Appu")}: ${fmtInr(Math.max(0, total - paid))}`;
    }
    document.getElementById("cust-init-add-stock").onclick = () => {
      const div = document.createElement("div");
      div.className = "bw-row form-grid";
      div.dataset.kind = "stock";
      div.style.cssText = "align-items:end; background:rgba(255,255,255,0.65); padding:10px; border-radius:12px;";
      div.innerHTML = `<div class="form-group"><label>${esc(t("వస్తువు", "Product"))}</label><select class="bw-prod"><option value="">-- Select --</option>${prodOptsHtml}</select></div><div class="form-group"><label>Qty</label><input type="number" step="0.01" min="0.01" class="bw-qty" value="1"></div><div class="form-group"><label>Rate (₹)</label><input type="number" step="0.01" min="0" class="bw-price" placeholder="0"></div><div><button type="button" class="btn btn-secondary btn-sm bw-del">🗑️</button></div>`;
      div.querySelector(".bw-prod").onchange = (ev) => {
        const opt = ev.target.options[ev.target.selectedIndex];
        if (opt && opt.dataset.price) div.querySelector(".bw-price").value = opt.dataset.price;
        recalcInit();
      };
      div.querySelector(".bw-qty").oninput = recalcInit;
      div.querySelector(".bw-price").oninput = recalcInit;
      div.querySelector(".bw-del").onclick = () => { div.remove(); recalcInit(); };
      initRows.appendChild(div);
      attachInlineFieldMics(div);
    };
    const addCustInitRow = () => {
      const div = document.createElement("div");
      div.className = "bw-row form-grid";
      div.dataset.kind = "custom";
      div.style.cssText = "align-items:end; background:rgba(255,255,255,0.65); padding:10px; border-radius:12px;";
      div.innerHTML = `<div class="form-group"><label>${esc(t("వస్తువు పేరు", "Item Name"))}</label><input type="text" class="bw-name" placeholder="Item name..."></div><div class="form-group"><label>Qty</label><input type="number" step="0.01" min="0.01" class="bw-qty" value="1"></div><div class="form-group"><label>Rate (₹)</label><input type="number" step="0.01" min="0" class="bw-price" placeholder="0"></div><div><button type="button" class="btn btn-secondary btn-sm bw-del">🗑️</button></div>`;
      div.querySelector(".bw-qty").oninput = recalcInit;
      div.querySelector(".bw-price").oninput = recalcInit;
      div.querySelector(".bw-del").onclick = () => { div.remove(); recalcInit(); };
      initRows.appendChild(div);
      attachInlineFieldMics(div);
    };
    document.getElementById("cust-init-add-custom").onclick = addCustInitRow;
    const custAdd5 = document.getElementById("cust-init-add-5");
    if (custAdd5) custAdd5.onclick = () => { for (let i = 0; i < 5; i++) addCustInitRow(); };
    for (let i = 0; i < 5; i++) addCustInitRow();
    initCash.oninput = recalcInit;
    initUpi.oninput = recalcInit;

    document.getElementById("add-cust-form").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const stockItems = [];
      const customItems = [];
      initRows.querySelectorAll(".bw-row").forEach((r) => {
        if (r.dataset.kind === "stock") {
          const pid = r.querySelector(".bw-prod").value;
          const q = num(r.querySelector(".bw-qty").value);
          const p = num(r.querySelector(".bw-price").value);
          if (pid && q > 0) stockItems.push({ productId: pid, quantity: q, unitPrice: p });
        } else {
          const nm = r.querySelector(".bw-name").value.trim();
          const q = num(r.querySelector(".bw-qty").value || 1);
          const p = num(r.querySelector(".bw-price").value);
          if (nm && p > 0) customItems.push({ name: nm, quantity: q, unit: "pcs", unitPrice: p });
        }
      });
      try {
        const cust = createCustomerRecord({
          name: f.name.value,
          nameTe: f.name_te.value,
          village: f.village.value,
          mobile: f.mobile.value,
          careOf: f.care_of.value,
          address: f.address.value,
          initialBill: { items: stockItems, customItems, cashPaid: initCash.value, upiPaid: initUpi.value, saleDatetime: f.sale_date.value },
        });
        showFlash(t(`✅ కస్టమర్ #${cust.serialNumber} ${cust.name} సేవ్ అయ్యారు!`, `Customer #${cust.serialNumber} ${cust.name} saved!`));
        go(`#customer/${cust.id}`);
      } catch (err) {
        showFlash(err.message, "error");
      }
    };

    const qInput = document.getElementById("cust-search-q");
    qInput.oninput = () => {
      const pos = qInput.selectionStart;
      ui.customerQ = qInput.value;
      render();
      const nextInp = document.getElementById("cust-search-q");
      if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
    };
    document.getElementById("cust-village-filter").onchange = (e) => { ui.customerVillage = e.target.value; render(); };
    document.getElementById("cust-debt-toggle").onclick = () => { ui.customerDebtorsOnly = !ui.customerDebtorsOnly; render(); };
    root.querySelectorAll(".del-cust-btn").forEach((b) => {
      b.onclick = () => {
        if (window.confirm(t(`"${b.dataset.cname}" ను తొలగించాలా? (30 రోజులలోపు Settings నుండి పునరుద్ధరించవచ్చు)`, `Delete "${b.dataset.cname}"? Can be restored within 30 days in Settings.`))) {
          softDeleteCustomer(b.dataset.cid);
          showFlash(t("🗑️ కస్టమర్ తొలగించబడింది (30 రోజులలోపు పునరుద్ధరించవచ్చు).", "Customer moved to 30-day Restore Bin."));
          render();
        }
      };
    });
  }

  function renderCustomerDetail(root, customerId) {
    const c = getCustomerSummary(customerId);
    if (!c || c.deletedAt) {
      root.innerHTML = `<div class="card"><p>${esc(t("కస్టమర్ కనబడలేదు.", "Customer not found."))}</p><a href="#customers" class="btn">← Back</a></div>`;
      return;
    }
    const sales = state.sales.filter((s) => s.customerId === c.id).slice().reverse().map(enrichSale);
    const ledger = getCustomerLedgerWithRunning(c.id).slice().reverse();

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1><span class="serial-pill">#${esc(c.serialNumber)}</span> ${esc(c.name)} ${c.nameTe ? `(${esc(c.nameTe)})` : ""}</h1>
          <p class="subtitle">📍 ${esc(c.village)}${c.careOf ? ` · ${esc(c.careOf)}` : ""}${c.mobile ? ` · 📞 ${esc(c.mobile)}` : ""}</p>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <a href="#customers" class="btn btn-secondary">← ${esc(t("కస్టమర్లు", "Customers"))}</a>
          ${dotsMenuHtml(`
            <button type="button" class="dots-item" id="toggle-edit-cust">✏️ ${esc(t("వివరాలు మార్చు", "Edit Details"))}</button>
            <button type="button" class="dots-item dots-item-danger" id="del-this-cust">🗑️ ${esc(t("కస్టమర్ తొలగించు", "Delete Customer"))}</button>
          `)}
        </div>
      </div>

      ${ui.editingCustomer ? `
      <div class="card">
        <h2>✏️ ${esc(t("కస్టమర్ వివరాలు మార్చు", "Edit Customer Details"))}</h2>
        <form id="edit-cust-form" class="form-grid">
          <div class="form-group"><label>${esc(t("పేరు *", "Name *"))}</label><input type="text" name="name" value="${esc(c.name)}" required></div>
          <div class="form-group"><label>${esc(t("తెలుగు పేరు", "Telugu Name"))}</label><input type="text" name="name_te" value="${esc(c.nameTe)}"></div>
          <div class="form-group"><label>${esc(t("గ్రామం *", "Village *"))}</label><input type="text" name="village" value="${esc(c.village)}" required></div>
          <div class="form-group"><label>${esc(t("మొబైల్", "Mobile"))}</label><input type="tel" name="mobile" value="${esc(c.mobile)}"></div>
          <div class="form-group"><label>C/o</label><input type="text" name="care_of" value="${esc(c.careOf)}"></div>
          <div class="form-group"><label>${esc(t("చిరునామా", "Address"))}</label><input type="text" name="address" value="${esc(c.address)}"></div>
          <div style="display:flex; gap:8px; align-items:end;"><button type="submit" class="btn">💾 Save</button><button type="button" class="btn btn-secondary" id="cancel-edit-cust">Cancel</button></div>
        </form>
      </div>` : ""}

      <div class="kpi-grid">
        <div class="kpi-card info"><div class="kpi-label">${esc(t("మొత్తం కొనుగోలు", "Total Purchases"))}</div><div class="kpi-value">${fmtInr(c.totalPurchases)}</div></div>
        <div class="kpi-card warn"><div class="kpi-label">${esc(t("మొత్తం అప్పు", "Total Credit"))}</div><div class="kpi-value">${fmtInr(c.totalCreditGiven)}</div></div>
        <div class="kpi-card success"><div class="kpi-label">${esc(t("కట్టిన మొత్తం", "Total Paid"))}</div><div class="kpi-value">${fmtInr(c.totalPaid)}</div></div>
        <div class="kpi-card ${c.pendingBalance > 0 ? "danger" : "success"}"><div class="kpi-label">${esc(t("ప్రస్తుత బాకీ", "Pending Balance"))}</div><div class="kpi-value">${fmtInr(c.pendingBalance)}</div></div>
      </div>

      <div class="card">
        <h2>💵 ${esc(t("అప్పు చెల్లింపు నమోదు", "Record Payment"))}</h2>
        <form id="cust-pay-form" class="form-grid">
          <div class="form-group">
            <label>${esc(t("బిల్ ఎంచుకోండి (ఐచ్ఛికం)", "Against Bill (Optional)"))}</label>
            <select name="sale_id">
              <option value="">-- ${esc(t("మొత్తం ఖాతాలో", "General Account Payment"))} --</option>
              ${sales.filter((s) => s.billRemaining > 0).map((s) => `<option value="${s.id}">${esc(s.billNumber)} (${esc(fmtDmy(s.saleDatetime))}) — ${fmtInr(s.billRemaining)} due</option>`).join("")}
            </select>
          </div>
          <div class="form-group"><label>${esc(t("తేదీ", "Payment Date"))}</label><input type="date" name="payment_date" value="${esc(todayIso())}"></div>
          <div class="form-group"><label>💵 Cash (₹)</label><input type="number" step="0.01" min="0" name="cash_amount" placeholder="0"></div>
          <div class="form-group"><label>📱 PhonePe / UPI (₹)</label><input type="number" step="0.01" min="0" name="upi_amount" placeholder="0"></div>
          <div class="form-group"><label>${esc(t("గమనిక", "Note"))}</label><input type="text" name="note"></div>
          <div style="display:flex; align-items:end;"><button type="submit" class="btn">✅ ${esc(t("వసూలు సేవ్ చేయి", "Save Payment"))}</button></div>
        </form>
      </div>

      <div class="card">
        <h2>🧾 ${esc(t("బిల్లులు", "Bills & Items Taken"))}</h2>
        ${sales.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>${esc(t("బిల్", "Bill #"))}</th><th>${esc(t("తేదీ", "Date"))}</th><th>${esc(t("వస్తువులు", "Items"))}</th><th class="num">${esc(t("మొత్తం", "Total"))}</th><th class="num">${esc(t("కట్టినది", "Paid"))}</th><th class="num">${esc(t("మిగిలింది", "Remaining"))}</th></tr></thead>
            <tbody>
              ${sales.map((s) => `
                <tr>
                  <td><a href="#bill/${s.id}" class="serial-pill">${esc(s.billNumber)}</a></td>
                  <td>${esc(fmtDmyDt(s.saleDatetime))}</td>
                  <td>${(s.items || []).map((it) => `${esc(it.name)} × ${fmtQty(it.quantity)}`).join(", ")}</td>
                  <td class="num"><strong>${fmtInr(s.totalAmount)}</strong></td>
                  <td class="num">${fmtInr(s.paidAmount)}</td>
                  <td class="num">${s.billRemaining > 0 ? `<span class="badge badge-red">${fmtInr(s.billRemaining)}</span>` : `<span class="badge badge-green">₹0</span>`}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<p class="subtitle">${esc(t("ఇంకా బిల్లులు లేవు.", "No bills yet."))}</p>`}
      </div>

      <div class="card">
        <h2>📒 ${esc(t("పూర్తి అప్పు ఖాతా (చెల్లింపు చరిత్ర)", "Complete Appu Ledger"))}</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>${esc(t("తేదీ", "Date"))}</th><th>${esc(t("లావాదేవీ", "Type"))}</th><th class="num">${esc(t("మొత్తం", "Amount"))}</th><th class="num">${esc(t("తరువాత బ్యాలెన్స్", "Balance After"))}</th><th>${esc(t("మార్చు", "Edit"))}</th></tr></thead>
            <tbody>
              ${ledger.map((r) => `
                <tr>
                  <td>${esc(fmtDmyDt(r.entryDate))}</td>
                  <td>${r.entryType === "CREDIT_SALE" ? `<span class="badge badge-amber">${esc(t("వస్తువులు", "Credit Bill"))}</span>` : `<span class="badge badge-green">${esc(t("చెల్లింపు", "Payment"))}</span>`} ${esc(r.billNumber)} ${r.note ? `<div class="subtitle" style="font-size:0.78rem;">${esc(r.note)}</div>` : ""}</td>
                  <td class="num"><strong>${fmtInr(r.amount)}</strong></td>
                  <td class="num"><strong>${fmtInr(r.runningBalance)}</strong></td>
                  <td>${r.entryType !== "CREDIT_SALE" ? `<button type="button" class="btn btn-secondary btn-sm pay-edit-btn" data-lid="${r.id}">✏️</button>` : "-"}</td>
                </tr>
                ${ui.editingPaymentId === r.id ? `
                <tr><td colspan="5">
                  <form class="inline-pay-edit-form form-grid" data-lid="${r.id}" style="background:rgba(248,250,252,0.95); padding:10px; border-radius:10px;">
                    <div class="form-group"><label>${esc(t("తేదీ", "Date"))}</label><input type="date" name="payment_date" value="${esc(r.entryDate.slice(0, 10))}"></div>
                    <div class="form-group"><label>💵 Cash</label><input type="number" step="0.01" min="0" name="cash_amount" value="${r.cashAmount}"></div>
                    <div class="form-group"><label>📱 UPI</label><input type="number" step="0.01" min="0" name="upi_amount" value="${r.upiAmount}"></div>
                    <div class="form-group"><label>${esc(t("గమనిక", "Note"))}</label><input type="text" name="note" value="${esc(r.note)}"></div>
                    <div style="display:flex; gap:6px; align-items:end;"><button type="submit" class="btn btn-sm">💾 Save</button><button type="button" class="btn btn-secondary btn-sm cancel-pay-edit">✖</button></div>
                  </form>
                </td></tr>` : ""}
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("toggle-edit-cust").onclick = () => { ui.editingCustomer = !ui.editingCustomer; render(); };
    const cancelEc = document.getElementById("cancel-edit-cust");
    if (cancelEc) cancelEc.onclick = () => { ui.editingCustomer = false; render(); };
    const ecForm = document.getElementById("edit-cust-form");
    if (ecForm) {
      ecForm.onsubmit = (e) => {
        e.preventDefault();
        const target = state.customers.find((x) => x.id === c.id);
        target.name = ecForm.name.value.trim();
        target.nameTe = ecForm.name_te.value.trim();
        target.village = ecForm.village.value.trim();
        target.mobile = ecForm.mobile.value.trim();
        target.careOf = ecForm.care_of.value.trim();
        target.address = ecForm.address.value.trim();
        saveState();
        ui.editingCustomer = false;
        showFlash(t("✅ కస్టమర్ వివరాలు అప్‌డేట్ అయ్యాయి.", "Customer details updated."));
        render();
      };
    }

    document.getElementById("del-this-cust").onclick = () => {
      if (window.confirm(t(`"${c.name}" ను తొలగించాలా? (30 రోజులలోపు పునరుద్ధరించవచ్చు)`, `Delete "${c.name}"? Can be restored within 30 days in Settings.`))) {
        softDeleteCustomer(c.id);
        showFlash(t("🗑️ కస్టమర్ తొలగించబడింది.", "Customer deleted (recoverable for 30 days)."));
        go("#customers");
      }
    };

    document.getElementById("cust-pay-form").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        recordPayment(c.id, {
          saleId: f.sale_id.value || null,
          cashAmount: f.cash_amount.value,
          upiAmount: f.upi_amount.value,
          paymentDate: f.payment_date.value,
          note: f.note.value,
        });
        showFlash(t("✅ చెల్లింపు సేవ్ అయింది!", "Payment recorded!"));
        render();
      } catch (err) {
        showFlash(err.message, "error");
      }
    };

    root.querySelectorAll(".pay-edit-btn").forEach((b) => {
      b.onclick = () => { ui.editingPaymentId = Number(b.dataset.lid); render(); };
    });
    root.querySelectorAll(".cancel-pay-edit").forEach((b) => {
      b.onclick = () => { ui.editingPaymentId = null; render(); };
    });
    root.querySelectorAll(".inline-pay-edit-form").forEach((f) => {
      f.onsubmit = (e) => {
        e.preventDefault();
        try {
          updatePaymentEntry(f.dataset.lid, {
            paymentDate: f.payment_date.value,
            cashAmount: f.cash_amount.value,
            upiAmount: f.upi_amount.value,
            note: f.note.value,
          });
          ui.editingPaymentId = null;
          showFlash(t("✅ చెల్లింపు మార్చబడింది.", "Payment updated."));
          render();
        } catch (err) {
          showFlash(err.message, "error");
        }
      };
    });
  }

  function renderVillages(root) {
    const allVillages = getVillagesSummary().filter((v) => matchesQuery(ui.villageQ, [v.village]));
    const selVillage = ui.selectedVillage || "";
    const selCustomers = selVillage
      ? activeCustomers()
          .filter((c) => c.village.toLowerCase() === selVillage.toLowerCase())
          .map((c) => getCustomerSummary(c.id))
          .filter((c) => !ui.villageDebtorsOnly || c.pendingBalance > 0.01)
      : [];

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>🏘️ ${esc(t("గ్రామాల వారీ కస్టమర్లు & అప్పులు", "Village-wise Customer & Credit List"))}</h1>
          <p class="subtitle">${esc(t("ఏదైనా గ్రామాన్ని ఎంచుకుంటే ఆ గ్రామ కస్టమర్లు పైన కనిపిస్తారు.", "Select any village to view its customers and pending Appu at the top."))}</p>
        </div>
        <a href="#customers" class="btn btn-secondary">+ ${esc(t("కస్టమర్ జోడించు", "Add Customer"))}</a>
      </div>

      ${selVillage ? `
      <div class="card" id="selected-village-card">
        <div class="card-head">
          <h2>📍 ${esc(selVillage)} — ${esc(t("కస్టమర్లు", "Customers"))} (${selCustomers.length})</h2>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <button type="button" class="btn ${!ui.villageDebtorsOnly ? "" : "btn-secondary"} btn-sm" id="v-all-btn">${esc(t("అందరు కస్టమర్లు", "All Customers"))}</button>
            <button type="button" class="btn ${ui.villageDebtorsOnly ? "" : "btn-secondary"} btn-sm" id="v-debt-btn">${esc(t("అప్పు ఉన్నవారు మాత్రమే", "Debtors Only"))}</button>
            <button type="button" class="btn btn-secondary btn-sm" id="v-close-btn">✖</button>
            ${dotsMenuHtml(`
              <button type="button" class="dots-item" id="v-rename-btn">✏️ ${esc(t("గ్రామం పేరు మార్చు", "Edit Village Name"))}</button>
              <button type="button" class="dots-item dots-item-danger" id="v-del-btn">🗑️ ${esc(t("గ్రామం తొలగించు", "Delete Village"))}</button>
            `)}
          </div>
        </div>
        ${ui.renamingVillage ? `
        <form id="v-rename-form" style="display:flex; flex-wrap:wrap; gap:10px; align-items:end; margin-bottom:14px; padding:12px; border-radius:12px; border:1px solid var(--border); background:rgba(255,255,255,0.75);">
          <div class="form-group" style="flex:1 1 220px;"><label>${esc(t("కొత్త గ్రామం పేరు", "New Village Name"))}</label><input type="text" name="new_village" value="${esc(selVillage)}" required></div>
          <button type="submit" class="btn btn-sm">💾 ${esc(t("మార్చు", "Save"))}</button>
          <button type="button" class="btn btn-secondary btn-sm" id="v-rename-cancel">✖</button>
        </form>` : ""}
        ${selCustomers.length ? `
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>${esc(t("పేరు", "Name"))}</th><th>${esc(t("మొబైల్", "Mobile"))}</th><th class="num">${esc(t("మొత్తం కొనుగోలు", "Purchases"))}</th><th class="num">${esc(t("ప్రస్తుత బాకీ", "Pending Appu"))}</th></tr></thead>
            <tbody>
              ${selCustomers.map((c) => `
                <tr>
                  <td><span class="serial-pill">#${esc(c.serialNumber)}</span></td>
                  <td><a href="#customer/${c.id}"><strong>${esc(c.name)}</strong></a></td>
                  <td>${esc(c.mobile || "-")}</td>
                  <td class="num">${fmtInr(c.totalPurchases)}</td>
                  <td class="num">${c.pendingBalance > 0 ? `<span class="badge badge-red">${fmtInr(c.pendingBalance)}</span>` : `<span class="badge badge-green">₹0</span>`}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>` : `<p class="subtitle">${esc(t("ఈ ఫిల్టర్‌లో కస్టమర్లు లేరు.", "No customers match this filter."))}</p>`}
      </div>` : ""}

      <div class="card">
        <div class="card-head"><h2>${esc(t("గ్రామాలు", "Villages"))} (${allVillages.length})</h2></div>
        <div class="search-bar">
          <input type="text" id="village-search-q" value="${esc(ui.villageQ)}" placeholder="${esc(t("గ్రామం పేరు చెప్పండి లేదా వెతకండి...", "Search or speak village name..."))}">
        </div>
        ${allVillages.length ? `
        <div class="village-grid">
          ${allVillages.map((v) => `
            <a href="#villages" class="village-card ${selVillage.toLowerCase() === v.village.toLowerCase() ? "active" : ""}" data-village="${esc(v.village)}">
              <div style="font-size:1.05rem; font-weight:800;">📍 ${esc(v.village)}</div>
              <div class="subtitle" style="margin-top:4px;">${esc(t("కస్టమర్లు", "Customers"))}: <strong>${v.customerCount}</strong> · ${esc(t("అప్పు ఉన్నవారు", "Debtors"))}: <strong>${v.debtorCount}</strong></div>
              <div style="margin-top:8px;">
                ${v.totalPending > 0 ? `<span class="badge badge-red">${esc(t("బాకీ", "Pending"))}: ${fmtInr(v.totalPending)}</span>` : `<span class="badge badge-green">${esc(t("బాకీ లేదు", "All Cleared"))} (₹0)</span>`}
              </div>
            </a>`).join("")}
        </div>` : `<p class="subtitle">${esc(t("గ్రామాలు లేవు.", "No villages found."))}</p>`}
      </div>
    `;

    root.querySelectorAll("[data-village]").forEach((card) => {
      card.onclick = (e) => {
        e.preventDefault();
        ui.selectedVillage = card.dataset.village;
        ui.villageDebtorsOnly = false;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      };
    });
    const vAll = document.getElementById("v-all-btn");
    if (vAll) vAll.onclick = () => { ui.villageDebtorsOnly = false; render(); };
    const vDebt = document.getElementById("v-debt-btn");
    if (vDebt) vDebt.onclick = () => { ui.villageDebtorsOnly = true; render(); };
    const vClose = document.getElementById("v-close-btn");
    if (vClose) vClose.onclick = () => { ui.selectedVillage = ""; ui.renamingVillage = false; render(); };
    const vRename = document.getElementById("v-rename-btn");
    if (vRename) vRename.onclick = () => { ui.renamingVillage = !ui.renamingVillage; render(); };
    const vRenameCancel = document.getElementById("v-rename-cancel");
    if (vRenameCancel) vRenameCancel.onclick = () => { ui.renamingVillage = false; render(); };
    const vRenameForm = document.getElementById("v-rename-form");
    if (vRenameForm) {
      vRenameForm.onsubmit = (e) => {
        e.preventDefault();
        const newV = vRenameForm.new_village.value.trim();
        if (!newV) return;
        state.customers.forEach((c) => {
          if (!c.deletedAt && c.village.toLowerCase() === selVillage.toLowerCase()) {
            c.village = newV;
          }
        });
        saveState();
        ui.selectedVillage = newV;
        ui.renamingVillage = false;
        showFlash(t(`✅ గ్రామం పేరు "${newV}" గా మార్చబడింది.`, `Village renamed to "${newV}".`));
        render();
      };
    }
    const vDel = document.getElementById("v-del-btn");
    if (vDel) {
      vDel.onclick = () => {
        if (window.confirm(t(`"${selVillage}" గ్రామాన్ని మరియు దాని కస్టమర్లను తొలగించాలా? (30 రోజులలోపు పునరుద్ధరించవచ్చు)`, `Delete village "${selVillage}" and its customers? Recoverable for 30 days in Settings.`))) {
          softDeleteVillage(selVillage);
          ui.selectedVillage = "";
          showFlash(t("🗑️ గ్రామం తొలగించబడింది (30 రోజులలోపు పునరుద్ధరించవచ్చు).", "Village deleted (recoverable for 30 days)."));
          render();
        }
      };
    }
    const vSearch = document.getElementById("village-search-q");
    vSearch.oninput = () => {
      const pos = vSearch.selectionStart;
      ui.villageQ = vSearch.value;
      render();
      const nx = document.getElementById("village-search-q");
      if (nx) { nx.focus(); nx.setSelectionRange(pos, pos); }
    };
  }

  function renderProducts(root) {
    const prods = state.products
      .map(getProductStats)
      .filter((p) => matchesQuery(ui.productQ, [p.itemNumber, p.name, p.nameTe]));

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>📦 ${esc(t("సరుకు & స్టాక్ నిర్వహణ (FIFO)", "Product & Stock Management (FIFO)"))}</h1>
          <p class="subtitle">${esc(t("కొత్త వస్తువులు లేదా ఉన్న వస్తువులకు కొత్త బ్యాచ్ స్టాక్ జోడించండి.", "Add new products or enter new stock purchase batches with old vs new price comparison."))}</p>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h2>➕ ${esc(t("కొత్త వస్తువు నమోదు", "Add New Product"))}</h2>
          <form id="add-prod-form" class="form-grid">
            <div class="form-group"><label>${esc(t("పేరు *", "Item Name *"))}</label><input type="text" name="name" required placeholder="e.g. Basmati Rice"></div>
            <div class="form-group"><label>${esc(t("తెలుగు పేరు", "Telugu Name"))}</label><input type="text" name="name_te"></div>
            <div class="form-group"><label>${esc(t("నంబర్", "Item #"))}</label><input type="text" name="item_number" placeholder="Auto"></div>
            <div class="form-group"><label>${esc(t("యూనిట్", "Unit"))}</label><input type="text" name="unit" value="kg"></div>
            <div class="form-group"><label>${esc(t("కొన్న ధర (Excl GST ₹)", "Purchase Excl Tax (₹)"))}</label><input type="number" step="0.01" min="0" name="excl_tax" required></div>
            <div class="form-group"><label>GST %</label><input type="number" step="0.01" min="0" name="gst_pct" value="5"></div>
            <div class="form-group"><label>${esc(t("అమ్మకం ధర (₹)", "Selling Price (₹)"))}</label><input type="number" step="0.01" min="0" name="selling_price" required></div>
            <div class="form-group"><label>${esc(t("కొన్న స్టాక్ పరిమాణం", "Initial Stock Qty"))}</label><input type="number" step="0.01" min="0" name="qty" value="10" required></div>
            <div class="form-group"><label>${esc(t("కొనుగోలు తేదీ", "Purchase Date"))}</label><input type="date" name="purchase_date" value="${esc(todayIso())}"></div>
            <div style="display:flex; align-items:end;"><button type="submit" class="btn">✅ ${esc(t("వస్తువు సేవ్ చేయి", "Save Product"))}</button></div>
          </form>
        </div>

        <div class="card">
          <h2>📥 ${esc(t("ఉన్న వస్తువుకు కొత్త స్టాక్ బ్యాచ్", "Add New Stock Batch (Old vs New Price)"))}</h2>
          <form id="add-batch-form" class="form-grid">
            <div class="form-group">
              <label>${esc(t("వస్తువు ఎంచుకోండి", "Select Product"))}</label>
              <select name="product_id" required>
                ${state.products.map((p) => `<option value="${p.id}">#${esc(p.itemNumber)} ${esc(p.name)}</option>`).join("")}
              </select>
            </div>
            <div class="form-group"><label>${esc(t("కొత్త పరిమాణం", "New Qty Purchased"))}</label><input type="number" step="0.01" min="0.01" name="qty" required></div>
            <div class="form-group"><label>${esc(t("కొత్త ధర (Excl GST ₹)", "New Purchase Excl Tax"))}</label><input type="number" step="0.01" min="0" name="excl_tax" required></div>
            <div class="form-group"><label>GST %</label><input type="number" step="0.01" min="0" name="gst_pct" placeholder="Same"></div>
            <div class="form-group"><label>${esc(t("కొత్త అమ్మకం ధర", "New Selling Price"))}</label><input type="number" step="0.01" min="0" name="selling_price" placeholder="Keep same"></div>
            <div class="form-group"><label>${esc(t("తేదీ", "Purchase Date"))}</label><input type="date" name="purchase_date" value="${esc(todayIso())}"></div>
            <div style="display:flex; align-items:end;"><button type="submit" class="btn btn-accent">📥 ${esc(t("కొత్త స్టాక్ జోడించు", "Add Stock Batch"))}</button></div>
          </form>
        </div>
      </div>

      <div class="card">
        <div class="search-bar">
          <input type="text" id="prod-search-q" value="${esc(ui.productQ)}" placeholder="${esc(t("వస్తువు పేరు లేదా నంబర్ వెతకండి...", "Search item name or number..."))}">
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>${esc(t("వస్తువు", "Item"))}</th><th class="num">${esc(t("కొన్నది", "Purchased"))}</th><th class="num">${esc(t("అమ్మింది", "Sold"))}</th><th class="num">${esc(t("మిగిలింది", "Remaining"))}</th><th class="num">${esc(t("ధర (Excl)", "Excl GST"))}</th><th class="num">${esc(t("ధర (Incl)", "Incl GST"))}</th><th class="num">${esc(t("అమ్మకం ధర", "Selling"))}</th><th class="num">${esc(t("లాభం/వస్తువు", "Profit/Item"))}</th></tr></thead>
            <tbody>
              ${prods.map((p) => `
                <tr>
                  <td><span class="serial-pill">${esc(p.itemNumber)}</span></td>
                  <td><a href="#product/${p.id}"><strong>${esc(p.name)}</strong></a>${p.nameTe ? `<div class="subtitle" style="font-size:0.78rem;">${esc(p.nameTe)}</div>` : ""}</td>
                  <td class="num">${fmtQty(p.totalPurchased)} ${esc(p.unit)}</td>
                  <td class="num">${fmtQty(p.qtySold)}</td>
                  <td class="num"><span class="badge ${p.remainingStock <= 0 ? "badge-red" : p.isLowStock ? "badge-amber" : "badge-green"}">${fmtQty(p.remainingStock)} ${esc(p.unit)}</span></td>
                  <td class="num">${fmtInr(p.fifoExcl)}</td>
                  <td class="num">${fmtInr(p.fifoIncl)}</td>
                  <td class="num"><strong>${fmtInr(p.sellingPrice)}</strong></td>
                  <td class="num"><strong>${fmtInr(p.profitPerItem)}</strong></td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("add-prod-form").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const p = addProductWithBatch({
          name: f.name.value,
          nameTe: f.name_te.value,
          itemNumber: f.item_number.value,
          unit: f.unit.value,
          exclTax: f.excl_tax.value,
          gstPct: f.gst_pct.value,
          sellingPrice: f.selling_price.value,
          qty: f.qty.value,
          purchaseDate: f.purchase_date.value,
        });
        showFlash(t(`✅ వస్తువు "${p.name}" సేవ్ అయింది!`, `Product "${p.name}" added!`));
        render();
      } catch (err) {
        showFlash(err.message, "error");
      }
    };

    document.getElementById("add-batch-form").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        addBatchToProduct(f.product_id.value, {
          qty: f.qty.value,
          exclTax: f.excl_tax.value,
          gstPct: f.gst_pct.value,
          newSellingPrice: f.selling_price.value,
          purchaseDate: f.purchase_date.value,
        });
        showFlash(t("✅ కొత్త స్టాక్ బ్యాచ్ జోడించబడింది!", "New stock batch added!"));
        render();
      } catch (err) {
        showFlash(err.message, "error");
      }
    };

    const pSearch = document.getElementById("prod-search-q");
    pSearch.oninput = () => {
      const pos = pSearch.selectionStart;
      ui.productQ = pSearch.value;
      render();
      const nx = document.getElementById("prod-search-q");
      if (nx) { nx.focus(); nx.setSelectionRange(pos, pos); }
    };
  }

  function renderProductDetail(root, productId) {
    const raw = state.products.find((p) => p.id === Number(productId));
    if (!raw) {
      root.innerHTML = `<div class="card"><p>Product not found.</p><a href="#products" class="btn">← Back</a></div>`;
      return;
    }
    const p = getProductStats(raw);
    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1><span class="serial-pill">#${esc(p.itemNumber)}</span> ${esc(p.name)} ${p.nameTe ? `(${esc(p.nameTe)})` : ""}</h1>
          <p class="subtitle">${esc(t("యూనిట్", "Unit"))}: ${esc(p.unit)} · GST: ${p.gstPct}% · ${esc(t("అమ్మకం ధర", "Selling Price"))}: ${fmtInr(p.sellingPrice)}</p>
        </div>
        <a href="#products" class="btn btn-secondary">← ${esc(t("సరుకు జాబితా", "All Stock"))}</a>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card info"><div class="kpi-label">${esc(t("మొత్తం కొన్నది", "Total Purchased"))}</div><div class="kpi-value">${fmtQty(p.totalPurchased)} ${esc(p.unit)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${esc(t("అమ్మింది", "Sold"))}</div><div class="kpi-value">${fmtQty(p.qtySold)} ${esc(p.unit)}</div></div>
        <div class="kpi-card success"><div class="kpi-label">${esc(t("మిగిలింది", "Remaining"))}</div><div class="kpi-value">${fmtQty(p.remainingStock)} ${esc(p.unit)}</div></div>
        <div class="kpi-card warn"><div class="kpi-label">${esc(t("ఒక్కో లాభం", "Profit / Item"))}</div><div class="kpi-value">${fmtInr(p.profitPerItem)}</div></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <h2>📥 ${esc(t("కొత్త స్టాక్ బ్యాచ్ జోడించు", "Add New Stock Batch"))}</h2>
          <form id="pd-add-batch-form" class="form-grid">
            <div class="form-group"><label>${esc(t("పరిమాణం *", "Quantity *"))}</label><input type="number" step="0.01" min="0.01" name="qty" required></div>
            <div class="form-group"><label>${esc(t("కొన్న ధర (Excl GST ₹) *", "Purchase Excl Tax *"))}</label><input type="number" step="0.01" min="0" name="excl_tax" required></div>
            <div class="form-group"><label>GST %</label><input type="number" step="0.01" min="0" name="gst_pct" value="${p.gstPct}"></div>
            <div class="form-group"><label>${esc(t("కొత్త అమ్మకం ధర", "New Selling Price"))}</label><input type="number" step="0.01" min="0" name="selling_price" placeholder="Keep same"></div>
            <div class="form-group"><label>${esc(t("తేదీ", "Purchase Date"))}</label><input type="date" name="purchase_date" value="${esc(todayIso())}"></div>
            <div style="display:flex; align-items:end;"><button type="submit" class="btn btn-accent">📦 ${esc(t("స్టాక్ సేవ్ చేయి", "Save Stock Batch"))}</button></div>
          </form>
        </div>

        <div class="card">
          <h2>✏️ ${esc(t("వస్తువు వివరాలు మార్చు", "Edit Product Details"))}</h2>
          <form id="pd-edit-prod-form" class="form-grid">
            <div class="form-group"><label>${esc(t("నంబర్", "Item #"))}</label><input type="text" name="item_number" value="${esc(p.itemNumber)}" required></div>
            <div class="form-group"><label>${esc(t("పేరు *", "Name *"))}</label><input type="text" name="name" value="${esc(p.name)}" required></div>
            <div class="form-group"><label>${esc(t("తెలుగు పేరు", "Telugu Name"))}</label><input type="text" name="name_te" value="${esc(p.nameTe)}"></div>
            <div class="form-group"><label>${esc(t("యూనిట్", "Unit"))}</label><input type="text" name="unit" value="${esc(p.unit)}" required></div>
            <div class="form-group"><label>GST %</label><input type="number" step="0.01" min="0" name="gst_pct" value="${p.gstPct}"></div>
            <div class="form-group"><label>${esc(t("అమ్మకం ధర (₹)", "Selling Price (₹)"))}</label><input type="number" step="0.01" min="0" name="selling_price" value="${p.sellingPrice}" required></div>
            <div class="form-group"><label>${esc(t("తక్కువ స్టాక్ అలర్ట్", "Low Stock Alert"))}</label><input type="number" step="0.1" min="0" name="low_stock_threshold" value="${p.lowStockThreshold}"></div>
            <div style="display:flex; align-items:end;"><button type="submit" class="btn">💾 ${esc(t("వివరాలు మార్చు", "Save Changes"))}</button></div>
          </form>
        </div>
      </div>

      <div class="card">
        <h2>📜 ${esc(t("పాత మరియు కొత్త కొనుగోలు ధరల చరిత్ర", "Purchase Batch History (Old vs New Prices)"))}</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>${esc(t("తేదీ", "Purchase Date"))}</th><th class="num">${esc(t("కొన్నది", "Purchased"))}</th><th class="num">${esc(t("మిగిలింది", "Remaining"))}</th><th class="num">Excl GST</th><th class="num">Incl GST</th><th class="num">${esc(t("పాత ధర", "Prev Cost"))}</th><th>${esc(t("మార్చు", "Edit"))}</th></tr></thead>
            <tbody>
              ${p.batches.map((b) => `
                <tr>
                  <td>${esc(fmtDmy(b.purchaseDate))}</td>
                  <td class="num">${fmtQty(b.qtyPurchased)}</td>
                  <td class="num"><span class="badge ${b.qtyRemaining > 0 ? "badge-green" : "badge-blue"}">${fmtQty(b.qtyRemaining)}</span></td>
                  <td class="num"><strong>${fmtInr(b.exclTax)}</strong></td>
                  <td class="num">${fmtInr(b.inclTax)}</td>
                  <td class="num">${b.prevExcl !== null ? fmtInr(b.prevExcl) : "-"}</td>
                  <td><button type="button" class="btn btn-secondary btn-sm batch-edit-btn" data-bid="${b.id}">✏️</button></td>
                </tr>
                ${ui.editingBatchId === b.id ? `
                <tr><td colspan="7">
                  <form class="inline-batch-edit-form form-grid" data-bid="${b.id}" style="background:rgba(248,250,252,0.95); padding:10px; border-radius:10px;">
                    <div class="form-group"><label>${esc(t("తేదీ", "Purchase Date"))}</label><input type="date" name="purchase_date" value="${esc(b.purchaseDate)}"></div>
                    <div class="form-group"><label>${esc(t("కొన్నది", "Qty Purchased"))}</label><input type="number" step="0.01" min="0.01" name="qty_purchased" value="${b.qtyPurchased}" required></div>
                    <div class="form-group"><label>${esc(t("మిగిలింది", "Qty Remaining"))}</label><input type="number" step="0.01" min="0" name="qty_remaining" value="${b.qtyRemaining}" required></div>
                    <div class="form-group"><label>${esc(t("ధర (Excl GST ₹)", "Excl Tax (₹)"))}</label><input type="number" step="0.01" min="0" name="excl_tax" value="${b.exclTax}" required></div>
                    <div class="form-group"><label>GST %</label><input type="number" step="0.01" min="0" name="gst_pct" value="${b.gstPct}"></div>
                    <div style="display:flex; gap:6px; align-items:end;"><button type="submit" class="btn btn-sm">💾 Save</button><button type="button" class="btn btn-secondary btn-sm cancel-batch-edit">✖</button></div>
                  </form>
                </td></tr>` : ""}
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("pd-add-batch-form").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        addBatchToProduct(raw.id, {
          qty: f.qty.value,
          exclTax: f.excl_tax.value,
          gstPct: f.gst_pct.value,
          newSellingPrice: f.selling_price.value,
          purchaseDate: f.purchase_date.value,
        });
        showFlash(t("✅ కొత్త స్టాక్ బ్యాచ్ జోడించబడింది!", "New stock batch added!"));
        render();
      } catch (err) {
        showFlash(err.message, "error");
      }
    };

    document.getElementById("pd-edit-prod-form").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      raw.itemNumber = f.item_number.value.trim() || raw.itemNumber;
      raw.name = f.name.value.trim() || raw.name;
      raw.nameTe = f.name_te.value.trim();
      raw.unit = f.unit.value.trim() || "pcs";
      raw.gstPct = Math.max(0, num(f.gst_pct.value));
      raw.sellingPrice = Math.max(0, num(f.selling_price.value));
      raw.lowStockThreshold = Math.max(0, num(f.low_stock_threshold.value));
      saveState();
      showFlash(t("✅ వస్తువు వివరాలు అప్‌డేట్ అయ్యాయి!", "Product details updated!"));
      render();
    };

    root.querySelectorAll(".batch-edit-btn").forEach((b) => {
      b.onclick = () => { ui.editingBatchId = Number(b.dataset.bid); render(); };
    });
    root.querySelectorAll(".cancel-batch-edit").forEach((b) => {
      b.onclick = () => { ui.editingBatchId = null; render(); };
    });
    root.querySelectorAll(".inline-batch-edit-form").forEach((f) => {
      f.onsubmit = (e) => {
        e.preventDefault();
        const batch = state.batches.find((x) => x.id === Number(f.dataset.bid));
        if (!batch) return;
        const qp = num(f.qty_purchased.value);
        const qr = num(f.qty_remaining.value);
        if (qp <= 0 || qr < 0 || qr > qp + 1e-6) {
          showFlash(t("పరిమాణం సరిగ్గా నమోదు చేయండి.", "Remaining quantity must be between 0 and purchased quantity."), "error");
          return;
        }
        const ex = Math.max(0, num(f.excl_tax.value));
        const g = Math.max(0, num(f.gst_pct.value));
        batch.purchaseDate = f.purchase_date.value || batch.purchaseDate;
        batch.qtyPurchased = qp;
        batch.qtyRemaining = qr;
        batch.exclTax = ex;
        batch.gstPct = g;
        batch.inclTax = Math.round(ex * (1 + g / 100) * 100) / 100;
        saveState();
        ui.editingBatchId = null;
        showFlash(t("✅ స్టాక్ బ్యాచ్ మార్చబడింది!", "Stock batch updated!"));
        render();
      };
    });
  }

  function renderReports(root) {
    const daySales = summarizeSalesPeriod(state.sales.filter((s) => s.saleDatetime.startsWith(ui.reportDate)));
    const monthSales = summarizeSalesPeriod(state.sales.filter((s) => s.saleDatetime.startsWith(ui.reportMonth)));
    const yearSales = summarizeSalesPeriod(state.sales.filter((s) => s.saleDatetime.startsWith(ui.reportYear)));
    const allSales = summarizeSalesPeriod(state.sales);

    const prods = state.products.map(getProductStats);
    const unsoldValue = prods.reduce((acc, p) => acc + p.unsoldValue, 0);
    const inputGstEligible = state.batches.reduce((acc, b) => acc + num(b.qtyPurchased) * (num(b.inclTax) - num(b.exclTax)), 0);

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>📊 ${esc(t("లాభం & GST నివేదికలు", "Profit, Tax & Inventory Reports"))}</h1>
          <p class="subtitle">${esc(t("రోజువారీ, నెలవారీ, వార్షిక మరియు ప్రారంభం నుండి మొత్తం లాభం (FIFO అసలు ఖర్చు ఆధారంగా).", "Daily, monthly, yearly, and all-time profit using actual FIFO cost and GST separation."))}</p>
        </div>
      </div>

      <div class="card">
        <div class="form-grid">
          <div class="form-group"><label>${esc(t("రోజు", "Day"))}</label><input type="date" id="rep-date" value="${esc(ui.reportDate)}"></div>
          <div class="form-group"><label>${esc(t("నెల", "Month"))}</label><input type="month" id="rep-month" value="${esc(ui.reportMonth)}"></div>
          <div class="form-group"><label>${esc(t("సంవత్సరం", "Year"))}</label><input type="number" id="rep-year" value="${esc(ui.reportYear)}" min="2020" max="2099"></div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card info"><div class="kpi-label">${esc(t("రోజు లాభం", "Daily Profit"))} (${esc(fmtDmy(ui.reportDate))})</div><div class="kpi-value">${fmtInr(daySales.profit)}</div><div class="kpi-sub">${esc(t("అమ్మకం", "Sales"))}: ${fmtInr(daySales.revenueIncl)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${esc(t("నెల లాభం", "Monthly Profit"))} (${esc(ui.reportMonth)})</div><div class="kpi-value">${fmtInr(monthSales.profit)}</div><div class="kpi-sub">${esc(t("అమ్మకం", "Sales"))}: ${fmtInr(monthSales.revenueIncl)}</div></div>
        <div class="kpi-card warn"><div class="kpi-label">${esc(t("వార్షిక లాభం", "Yearly Profit"))} (${esc(ui.reportYear)})</div><div class="kpi-value">${fmtInr(yearSales.profit)}</div><div class="kpi-sub">${esc(t("అమ్మకం", "Sales"))}: ${fmtInr(yearSales.revenueIncl)}</div></div>
        <div class="kpi-card success"><div class="kpi-label">${esc(t("మొత్తం లాభం (ప్రారంభం నుండి)", "All-Time Profit"))}</div><div class="kpi-value">${fmtInr(allSales.profit)}</div><div class="kpi-sub">${esc(t("అమ్మకం (Excl/Incl)", "Excl/Incl"))}: ${fmtInr(allSales.revenueExcl)} / ${fmtInr(allSales.revenueIncl)}</div></div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card info"><div class="kpi-label">${esc(t("వసూలైన Output GST", "Output GST Collected"))}</div><div class="kpi-value">${fmtInr(allSales.tax)}</div></div>
        <div class="kpi-card success"><div class="kpi-label">${esc(t("కొనుగోలు Input GST", "Eligible Input GST (Purchases)"))}</div><div class="kpi-value">${fmtInr(inputGstEligible)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${esc(t("మిగిలిన సరుకు విలువ", "Unsold Inventory Value"))}</div><div class="kpi-value">${fmtInr(unsoldValue)}</div></div>
      </div>

      <div class="card">
        <h2>⚖️ ${esc(t("పాత స్టాక్ vs కొత్త స్టాక్ ధరల పోలిక", "Old Stock vs New Stock Price Comparison"))}</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>${esc(t("వస్తువు", "Item"))}</th><th class="num">${esc(t("పాత ధర (Excl)", "Previous Excl"))}</th><th class="num">${esc(t("కొత్త ధర (Excl)", "Latest Excl"))}</th><th class="num">${esc(t("తేడా", "Diff"))}</th><th class="num">${esc(t("కొత్త ధర (Incl)", "Latest Incl"))}</th><th>${esc(t("కొనుగోలు తేదీ", "Purchase Date"))}</th></tr></thead>
            <tbody>
              ${prods.filter((p) => p.latestBatch).map((p) => {
                const diff = p.prevBatch ? (p.latestBatch.exclTax - p.prevBatch.exclTax) : null;
                return `
                  <tr>
                    <td><a href="#product/${p.id}"><strong>${esc(p.name)}</strong></a></td>
                    <td class="num">${p.prevBatch ? fmtInr(p.prevBatch.exclTax) : "-"}</td>
                    <td class="num"><strong>${fmtInr(p.latestBatch.exclTax)}</strong></td>
                    <td class="num">${diff !== null ? `<span class="badge ${diff > 0 ? "badge-red" : diff < 0 ? "badge-green" : "badge-blue"}">${diff > 0 ? "+" : ""}${fmtInr(diff)}</span>` : "-"}</td>
                    <td class="num">${fmtInr(p.latestBatch.inclTax)}</td>
                    <td>${esc(fmtDmy(p.latestBatch.purchaseDate))}</td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("rep-date").onchange = (e) => { ui.reportDate = e.target.value || todayIso(); render(); };
    document.getElementById("rep-month").onchange = (e) => { ui.reportMonth = e.target.value || todayIso().slice(0, 7); render(); };
    document.getElementById("rep-year").onchange = (e) => { ui.reportYear = e.target.value || todayIso().slice(0, 4); render(); };
  }

  function renderSettings(root) {
    const s = state.settings;
    const delCusts = state.customers.filter((c) => c.deletedAt && daysLeft(c.deletedAt) > 0);
    const delVills = state.deletedVillages.filter((v) => daysLeft(v.deletedAt) > 0);

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>⚙️ ${esc(t("సెట్టింగ్స్", "Settings"))}</h1>
          <p class="subtitle">${esc(t("షాప్ ప్రొఫైల్, భాష, భద్రత, కుటుంబ ఖాతాలు మరియు బ్యాకప్‌ను స్పష్టంగా వేర్వేరు విభాగాలలో నిర్వహించండి.", "Manage Shop Profile, Language, Security, Family Accounts, and Backup & Restore."))}</p>
        </div>
      </div>

      <div class="settings-subnav" role="tablist" aria-label="Settings Sections">
        <button type="button" class="settings-pill active" data-settings-filter="all">${esc(t("అన్నీ చూపించు", "All Sections"))}</button>
        <button type="button" class="settings-pill" data-settings-filter="sec-shop-profile">1. 🏪 ${esc(t("షాప్ ప్రొఫైల్", "Shop Profile"))}</button>
        <button type="button" class="settings-pill" data-settings-filter="sec-language">2. 🌐 ${esc(t("భాష", "Language"))}</button>
        <button type="button" class="settings-pill" data-settings-filter="sec-security">3. 🔐 ${esc(t("పాస్‌వర్డ్ & భద్రత", "Password & Security"))}</button>
        <button type="button" class="settings-pill" data-settings-filter="sec-family">4. 👨‍👩‍👧‍👦 ${esc(t("కుటుంబ ఖాతాలు", "Family Accounts"))}</button>
        <button type="button" class="settings-pill" data-settings-filter="sec-backup-restore">5. 💾 ${esc(t("బ్యాకప్ & రిస్టోర్", "Backup & Restore"))}</button>
      </div>

      <section class="card settings-section" id="sec-shop-profile" data-settings-sec="sec-shop-profile">
        <div class="settings-section-head">
          <span class="settings-num">1</span>
          <div>
            <h2>🏪 ${esc(t("షాప్ ప్రొఫైల్", "Shop Profile"))}</h2>
            <p class="subtitle" style="margin:2px 0 0;">${esc(t("షాప్ & యజమాని వివరాలు (బిల్లులపై కనిపిస్తాయి) మరియు హెడర్ టోగుల్.", "Shop & Owner details (editable and printed on bills) plus top-left header toggle."))}</p>
          </div>
        </div>
        <form id="shop-settings-form">
          <div class="form-grid">
            <div class="form-group"><label>${esc(t("షాప్ పేరు", "Shop Name"))}</label><input type="text" name="shopName" value="${esc(s.shopName)}" required></div>
            <div class="form-group"><label>${esc(t("యజమాని పేరు", "Owner Name"))}</label><input type="text" name="ownerName" value="${esc(s.ownerName)}"></div>
            <div class="form-group"><label>${esc(t("ఫోన్ నంబర్", "Owner Phone Number"))}</label><input type="tel" name="ownerPhone" value="${esc(s.ownerPhone)}"></div>
            <div class="form-group"><label>${esc(t("చిరునామా", "Address"))}</label><input type="text" name="ownerAddress" value="${esc(s.ownerAddress)}"></div>
            <div class="form-group"><label>GSTIN</label><input type="text" name="gstin" value="${esc(s.gstin)}"></div>
          </div>
          <div class="toggle-setting-row">
            <div>
              <strong>${esc(t("పై ఎడమవైపు షాప్ పేరు & ఫోన్ నంబర్ చూపించు", "Show Shop Name & Phone Number at Top-Left of App"))}</strong>
              <div class="subtitle" style="font-size:0.84rem; margin-top:2px;">
                ${esc(t("ఆన్ చేస్తే పై ఎడమవైపు షాప్ పేరు & ఫోన్ కనిపిస్తాయి. ఆఫ్ చేస్తే సాధారణ 'మన షాప్' మాత్రమే ఉంటుంది.", "Turn ON to display shop name & phone in the top-left header when starting the app; OFF hides them."))}
              </div>
            </div>
            <label class="switch-control">
              <input type="checkbox" name="showHeaderShopDetails" id="gh-header-toggle" ${s.showHeaderShopDetails ? "checked" : ""}>
              <span class="switch-slider"></span>
              <span class="switch-state" id="gh-header-toggle-label">${s.showHeaderShopDetails ? esc(t("ఆన్", "ON")) : esc(t("ఆఫ్", "OFF"))}</span>
            </label>
          </div>
          <button type="submit" class="btn" style="margin-top:14px;">💾 ${esc(t("సేవ్ చేయి", "Save Shop Profile"))}</button>
        </form>
      </section>

      <section class="card settings-section" id="sec-language" data-settings-sec="sec-language">
        <div class="settings-section-head">
          <span class="settings-num">2</span>
          <div>
            <h2>🌐 ${esc(t("భాష ఎంపికలు", "Language Preferences"))}</h2>
            <p class="subtitle" style="margin:2px 0 0;">${esc(t("యాప్ మరియు వాయిస్ అసిస్టెంట్ కోసం మీకు నచ్చిన భాషను ఎంచుకోండి.", "Choose your preferred language for labels and voice readback."))}</p>
          </div>
        </div>
        <form id="settings-lang-form" style="display:flex; gap:10px; flex-wrap:wrap; align-items:end;">
          <div class="form-group" style="flex:1 1 260px; max-width:420px;">
            <label>${esc(t("భాష", "Language"))}</label>
            <select name="lang" id="settings-lang-select">
              <option value="both" ${s.lang === "both" ? "selected" : ""}>🌐 Telugu + English (తెలుగు + English)</option>
              <option value="en" ${s.lang === "en" ? "selected" : ""}>🌐 English Only</option>
              <option value="te" ${s.lang === "te" ? "selected" : ""}>🌐 తెలుగు మాత్రమే (Telugu Only)</option>
            </select>
          </div>
          <button type="submit" class="btn">💾 ${esc(t("భాష సేవ్ చేయి", "Save Language"))}</button>
        </form>
      </section>

      <section class="card settings-section" id="sec-security" data-settings-sec="sec-security">
        <div class="settings-section-head">
          <span class="settings-num">3</span>
          <div>
            <h2>🔐 ${esc(t("పాస్‌వర్డ్ & భద్రత", "Password & Security"))}</h2>
            <p class="subtitle" style="margin:2px 0 0;">${esc(t("మీ డేటా మీ బ్రౌజర్‌లో మాత్రమే సురక్షితంగా ఉంటుంది.", "Privacy & local storage status for this browser edition."))}</p>
          </div>
        </div>
        <p class="subtitle" style="margin:0;">${esc(t("ఈ స్టాటిక్ GitHub Pages వెర్షన్ డేటాను మీ పరికరం బ్రౌజర్‌లో మాత్రమే సేవ్ చేస్తుంది (పబ్లిక్ సర్వర్‌కు పంపదు). పాస్‌వర్డ్-రక్షిత కుటుంబ లాగిన్ కోసం లోకల్ Flask యాప్ ఉపయోగించండి.", "This browser edition keeps all shop records privately on your device (localStorage). For password-protected multi-user access over Wi-Fi, run the local Python Flask app."))}</p>
      </section>

      <section class="card settings-section" id="sec-family" data-settings-sec="sec-family">
        <div class="settings-section-head">
          <span class="settings-num">4</span>
          <div>
            <h2>👨‍👩‍👧‍👦 ${esc(t("కుటుంబ ఖాతాలు", "Family Accounts"))}</h2>
            <p class="subtitle" style="margin:2px 0 0;">${esc(t("కుటుంబ సభ్యుల ఖాతాలు లోకల్ సర్వర్ మోడ్‌లో అందుబాటులో ఉంటాయి.", "Shared 2–3 family member logins are managed in the local Flask + SQLite app."))}</p>
          </div>
        </div>
        <p class="subtitle" style="margin:0;">${esc(t("ప్రతి కుటుంబ సభ్యునికి వేర్వేరు లాగిన్, భాష మరియు రోల్ ఇవ్వడానికి మీ కంప్యూటర్‌లో Flask యాప్ (app.py) నడపండి.", "Run the local Flask app (app.py) to create individual logins, assign Admin/Family roles, and set per-user languages."))}</p>
      </section>

      <section class="card settings-section" id="sec-backup-restore" data-settings-sec="sec-backup-restore">
        <div class="settings-section-head">
          <span class="settings-num">5</span>
          <div>
            <h2>💾 ${esc(t("బ్యాకప్ & రిస్టోర్", "Backup & Restore"))}</h2>
            <p class="subtitle" style="margin:2px 0 0;">${esc(t("JSON బ్యాకప్ మరియు 30 రోజులలోపు తొలగించిన గ్రామాలు/కస్టమర్ల పునరుద్ధరణ.", "Export/Import JSON backups and restore deleted villages or customers within 30 days."))}</p>
          </div>
        </div>

        <div style="margin-bottom:8px;">
          <h3 style="font-size:1.02rem; margin-bottom:6px;">${esc(t("డేటా బ్యాకప్ & డెమో నియంత్రణ", "JSON Backup & Shop Reset"))}</h3>
          <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:10px;">
            <button type="button" class="btn" id="export-json-btn">⬇️ ${esc(t("బ్యాకప్ డౌన్‌లోడ్ (JSON)", "Download Backup (.json)"))}</button>
            <label class="btn btn-secondary" style="cursor:pointer;">
              ⬆️ ${esc(t("బ్యాకప్ అప్‌లోడ్", "Import Backup (.json)"))}
              <input type="file" id="import-json-in" accept=".json" style="display:none;">
            </label>
            <button type="button" class="btn btn-secondary" id="load-demo-btn">🔄 ${esc(t("డెమో డేటా లోడ్", "Reset Demo Data"))}</button>
            <button type="button" class="btn btn-danger" id="clear-all-btn">🧹 ${esc(t("కొత్త ఖాళీ షాప్ ప్రారంభించు", "Start Empty Shop"))}</button>
          </div>
        </div>

        <hr class="settings-divider">

        <div id="restore-bin">
          <h3 style="font-size:1.02rem; margin-bottom:10px;">♻️ ${esc(t("30 రోజుల రిస్టోర్ బిన్ (తొలగించిన గ్రామాలు & కస్టమర్లు)", "30-Day Restore Bin (Deleted Villages & Customers)"))}</h3>
          <div class="grid-2">
            <div>
              <h4 style="font-size:0.95rem; margin:0 0 8px;">🏘️ ${esc(t("తొలగించిన గ్రామాలు", "Deleted Villages"))} (${delVills.length})</h4>
              ${delVills.length ? `
              <div class="table-wrap"><table><thead><tr><th>${esc(t("గ్రామం", "Village"))}</th><th>${esc(t("మిగిలిన రోజులు", "Days Left"))}</th><th></th></tr></thead><tbody>
                ${delVills.map((dv) => `<tr><td><strong>${esc(dv.villageName)}</strong><div class="subtitle" style="font-size:0.78rem;">${esc(fmtDmyDt(dv.deletedAt))}</div></td><td><span class="badge badge-amber">${daysLeft(dv.deletedAt)} days</span></td><td><button type="button" class="btn btn-sm restore-v-btn" data-dvid="${dv.id}">♻️ Restore</button></td></tr>`).join("")}
              </tbody></table></div>` : `<p class="subtitle">${esc(t("తొలగించిన గ్రామాలు లేవు.", "No deleted villages in the last 30 days."))}</p>`}
            </div>
            <div>
              <h4 style="font-size:0.95rem; margin:0 0 8px;">👥 ${esc(t("తొలగించిన కస్టమర్లు", "Deleted Customers"))} (${delCusts.length})</h4>
              ${delCusts.length ? `
              <div class="table-wrap"><table><thead><tr><th>${esc(t("కస్టమర్", "Customer"))}</th><th>${esc(t("మిగిలిన రోజులు", "Days Left"))}</th><th></th></tr></thead><tbody>
                ${delCusts.map((dc) => `<tr><td><span class="serial-pill">#${esc(dc.serialNumber)}</span> <strong>${esc(dc.name)}</strong><div class="subtitle" style="font-size:0.78rem;">${esc(dc.village)} · ${esc(fmtDmyDt(dc.deletedAt))}</div></td><td><span class="badge badge-amber">${daysLeft(dc.deletedAt)} days</span></td><td><button type="button" class="btn btn-sm restore-c-btn" data-cid="${dc.id}">♻️ Restore</button></td></tr>`).join("")}
              </tbody></table></div>` : `<p class="subtitle">${esc(t("తొలగించిన కస్టమర్లు లేవు.", "No deleted customers in the last 30 days."))}</p>`}
            </div>
          </div>
        </div>
      </section>
    `;

    root.querySelectorAll("[data-settings-filter]").forEach((pill) => {
      pill.onclick = () => {
        const target = pill.getAttribute("data-settings-filter");
        root.querySelectorAll("[data-settings-filter]").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        root.querySelectorAll("[data-settings-sec]").forEach((sec) => {
          sec.style.display = target === "all" || sec.getAttribute("data-settings-sec") === target ? "" : "none";
        });
      };
    });

    document.getElementById("settings-lang-form").onsubmit = (e) => {
      e.preventDefault();
      state.settings.lang = document.getElementById("settings-lang-select").value;
      saveState();
      showFlash(t("✅ భాష మార్చబడింది!", "Language updated!"));
      render();
    };

    const ghHeaderToggle = document.getElementById("gh-header-toggle");
    const ghHeaderLbl = document.getElementById("gh-header-toggle-label");
    if (ghHeaderToggle && ghHeaderLbl) {
      ghHeaderToggle.onchange = () => {
        ghHeaderLbl.textContent = ghHeaderToggle.checked ? t("ఆన్", "ON") : t("ఆఫ్", "OFF");
      };
    }

    document.getElementById("shop-settings-form").onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      state.settings.shopName = f.shopName.value.trim() || "Mana Shop";
      state.settings.ownerName = f.ownerName.value.trim();
      state.settings.ownerPhone = f.ownerPhone.value.trim();
      state.settings.ownerAddress = f.ownerAddress.value.trim();
      state.settings.gstin = f.gstin.value.trim();
      state.settings.showHeaderShopDetails = Boolean(f.showHeaderShopDetails && f.showHeaderShopDetails.checked);
      saveState();
      showFlash(t("✅ షాప్ వివరాలు సేవ్ అయ్యాయి!", "Shop settings saved!"));
      render();
    };

    root.querySelectorAll(".restore-v-btn").forEach((b) => {
      b.onclick = () => { restoreVillage(b.dataset.dvid); showFlash(t("♻️ గ్రామం పునరుద్ధరించబడింది!", "Village restored!")); render(); };
    });
    root.querySelectorAll(".restore-c-btn").forEach((b) => {
      b.onclick = () => { restoreCustomer(b.dataset.cid); showFlash(t("♻️ కస్టమర్ పునరుద్ధరించబడ్డారు!", "Customer restored!")); render(); };
    });

    document.getElementById("export-json-btn").onclick = () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `manashop_backup_${todayIso()}.json`;
      a.click();
    };

    document.getElementById("import-json-in").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || !parsed.settings || !Array.isArray(parsed.customers)) throw new Error("Invalid backup file.");
          state = parsed;
          saveState();
          showFlash(t("✅ బ్యాకప్ పునరుద్ధరించబడింది!", "Backup imported successfully!"));
          render();
        } catch (err) {
          showFlash(err.message, "error");
        }
      };
      reader.readAsText(file);
    };

    document.getElementById("load-demo-btn").onclick = () => {
      if (window.confirm(t("ప్రస్తుత డేటాను డెమో డేటాతో రీసెట్ చేయాలా?", "Reset browser data to sample demo data?"))) {
        state = createDemoState();
        saveState();
        showFlash(t("✅ డెమో డేటా లోడ్ అయింది.", "Demo data loaded."));
        render();
      }
    };

    document.getElementById("clear-all-btn").onclick = () => {
      if (window.confirm(t("అన్ని వస్తువులు, కస్టమర్లు, బిల్లులు తొలగించి ఖాళీ షాప్ ప్రారంభించాలా?", "Clear all sample records to start your own empty shop?"))) {
        state = createEmptyState();
        saveState();
        showFlash(t("✅ ఖాళీ షాప్ సిద్ధంగా ఉంది!", "Started fresh empty shop!"));
        render();
      }
    };
  }

  function wireDotsMenus(root) {
    root.querySelectorAll(".dots-menu").forEach((menu) => {
      const trig = menu.querySelector(".dots-trigger");
      if (!trig) return;
      trig.onclick = (e) => {
        e.stopPropagation();
        const wasOpen = menu.classList.contains("open");
        document.querySelectorAll(".dots-menu.open").forEach((m) => m.classList.remove("open"));
        if (!wasOpen) menu.classList.add("open");
      };
    });
  }

  document.addEventListener("click", (e) => {
    document.querySelectorAll(".dots-menu.open").forEach((m) => m.classList.remove("open"));
    if (!e.target.closest || !e.target.closest(".mobile-profile-wrap")) {
      const pop = document.getElementById("mobile-profile-popover");
      const btn = document.getElementById("mobile-profile-toggle");
      if (pop) pop.classList.remove("open");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });

  function render(opts) {
    const container = document.getElementById("main-content");
    const prevScroll = container ? container.scrollTop : 0;
    renderTopAndBottomNav();
    const root = document.getElementById("app-root");
    if (!root) return;
    if (route.page === "sales") renderSales(root);
    else if (route.page === "bill") renderBillDetail(root, route.param);
    else if (route.page === "customers") renderCustomers(root);
    else if (route.page === "customer") renderCustomerDetail(root, route.param);
    else if (route.page === "villages") renderVillages(root);
    else if (route.page === "products") renderProducts(root);
    else if (route.page === "product") renderProductDetail(root, route.param);
    else if (route.page === "reports") renderReports(root);
    else if (route.page === "settings") renderSettings(root);
    else renderDashboard(root);

    wireDotsMenus(root);
    attachInlineFieldMics(root);
    if (container) {
      if (opts && opts.restoreScroll) {
        container.scrollTop = scrollPositions[currentHashKey] || 0;
      } else {
        container.scrollTop = prevScroll;
      }
    }
  }

  document.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
    const v = (el.value || "").trim();
    if (v === "0" || v === "0.0" || v === "0.00") {
      if (!el.placeholder) el.placeholder = "0";
      el.value = "";
    }
  });
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
    if (/^0+\d/.test(el.value)) {
      el.value = el.value.replace(/^0+(?=\d)/, "");
    }
  });
  document.addEventListener(
    "wheel",
    (e) => {
      const el = e.target;
      if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
      if (document.activeElement === el) {
        e.preventDefault();
        const scroller = el.closest("#main-content") || document.scrollingElement;
        if (scroller) scroller.scrollTop += e.deltaY;
      }
    },
    { passive: false }
  );
  document.addEventListener("keydown", (e) => {
    const el = e.target;
    if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
    }
  });

  document.getElementById("vm-confirm").onclick = () => {
    if (typeof pendingVoiceAction === "function") pendingVoiceAction();
  };
  document.getElementById("vm-cancel").onclick = closeVoiceModal;
  document.getElementById("voice-modal").onclick = (e) => {
    if (e.target && e.target.id === "voice-modal") closeVoiceModal();
  };

  render();
})();
