const UNPROTECTED = [
  { upTo: 100, rate: 22.44, fixed: 0 },
  { upTo: 200, rate: 28.91, fixed: 0 },
  { upTo: 300, rate: 33.10, fixed: 0 },
  { upTo: 400, rate: 37.99, fixed: 200 },
  { upTo: 500, rate: 40.20, fixed: 400 },
  { upTo: 600, rate: 41.62, fixed: 600 },
  { upTo: 700, rate: 42.76, fixed: 800 },
  { upTo: Infinity, rate: 47.69, fixed: 1000 }
];
const PROTECTED = [
  { upTo: 100, rate: 10.54, fixed: 0 },
  { upTo: 200, rate: 13.01, fixed: 0 }
];
const LIFELINE = [
  { upTo: 50, rate: 3.95, fixed: 0 },
  { upTo: 100, rate: 7.74, fixed: 0 }
];

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const money = (n) => n === null ? "—" : "Rs " + Math.round(n).toLocaleString("en-US");
const pct = (n) => n === null ? "—" : (n * 100).toFixed(1) + "%";
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const localTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const monthLabel = (iso) => {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" }).format(d);
};
const nextMonth = (iso) => {
  const d = iso ? new Date(iso + "T12:00:00") : new Date();
  d.setMonth(d.getMonth() + 1);
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit" }).format(d).replace(" ", "-");
};
const fmtDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso + "T12:00:00");
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d);
};
const MONTH_INDEX = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const monthValue = (month) => {
  const m = /^([A-Za-z]{3})-(\d{2,4})$/.exec(String(month || ""));
  if (!m) return 0;
  const index = MONTH_INDEX[m[1].toLowerCase()];
  if (index === undefined) return 0;
  const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return Date.UTC(year, index, 1);
};
const dateValue = (bill) => {
  const dated = Date.parse(bill?.end || bill?.start || "");
  return Number.isFinite(dated) ? dated : monthValue(bill?.month);
};

function noSolar(units, tax, tariff = "Unprotected") {
  const u = Math.max(0, Number(units) || 0);
  let slabs = UNPROTECTED;
  let max = Infinity;
  if (tariff === "Lifeline" && u <= 100) { slabs = LIFELINE; max = 100; }
  else if (tariff === "Protected" && u <= 200) { slabs = PROTECTED; max = 200; }
  const slab = slabs.find((s) => u <= s.upTo) || slabs.at(-1);
  return u > max ? (u * UNPROTECTED.at(-1).rate + UNPROTECTED.at(-1).fixed) * (1 + tax) : (u * slab.rate + slab.fixed) * (1 + tax);
}

function calculate(data) {
  const tax = num(data?.system?.taxUplift) ?? 0.22;
  const solarStart = String(data?.system?.solarStart || "").trim();
  const bills = (data?.bills || [])
    .filter((b) => num(b.amount) !== null)
    .slice()
    .sort((a, b) => dateValue(a) - dateValue(b));
  const rows = bills.map((b) => {
    const estimate = noSolar(num(b.consumption) || num(b.units), tax, b.tariff || "Unprotected");
    const amount = num(b.amount) ?? 0;
    const saved = estimate - amount;
    const preSolar = !!solarStart && String(b.end || b.start || "") <= solarStart;
    return { ...b, noSolar: estimate, amount, saved, preSolar, tariff: b.tariff || "Unprotected" };
  });
  const postRows = rows.filter((b) => !b.preSolar);
  const totalSaved = postRows.reduce((a, b) => a + b.saved, 0);
  const cost = num(data?.system?.cost) ?? 1100000;
  const annual = postRows.length ? totalSaved / postRows.length * 12 : null;
  const pre = (data?.preSolar || []).reduce((a, b) => a + (num(b.amount) || 0), 0);
  const post = postRows.filter((b) => ["May-26", "Jun-26", "Jul-26", "Aug-26", "Sep-26", "Oct-26"].includes(b.month)).reduce((a, b) => a + b.amount, 0);
  const totalActual = postRows.reduce((a, b) => a + b.amount, 0);
  const totalNoSolar = postRows.reduce((a, b) => a + b.noSolar, 0);
  const range = postRows.length ? [monthLabel(postRows[0].start), monthLabel(postRows.at(-1).end)].filter(Boolean).join(" – ") : "";
  return {
    rows,
    postRows,
    totalSaved,
    totalActual,
    totalNoSolar,
    range,
    recovered: postRows.length && cost > 0 ? totalSaved / cost : null,
    annual,
    payback: annual && annual > 0 ? cost / annual : null,
    tenYear: annual === null ? null : annual * 10 - cost,
    cost,
    pre,
    post,
  };
}

async function fetchBills(url) {
  const res = await fetch(url + "?v=" + Date.now(), { cache: "no-store" });
  if (!res.ok) throw new Error("Missing bills.json");
  return res.json();
}

const CARD_CSS = `
:host{display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box;color:var(--primary-text-color,#e7edf5);font-family:Nunito,ui-rounded,system-ui,sans-serif;--accent:var(--myhome-accent,#d5ab6c);--base:var(--card-background-color,#1b2430);--muted:var(--secondary-text-color,#9ca9b8)}
*{box-sizing:border-box}
.panel{position:relative;overflow:hidden;width:100%;max-width:100%;min-width:0;padding:18px;border-radius:24px;background:radial-gradient(ellipse at 0 0,color-mix(in srgb,var(--accent) 10%,transparent),transparent 70%),linear-gradient(125deg,color-mix(in srgb,var(--base) 86%,transparent),color-mix(in srgb,var(--base) 25%,transparent));border:1px solid color-mix(in srgb,var(--accent) 14%,transparent);box-shadow:0 12px 30px #0001}
.panel.hero:before{content:'';position:absolute;z-index:0;inset:-30px 40% auto -30px;height:150px;background:url('/local/zee-energy-card/images/myhome-dashboard-banners/energy-v2.png') center 30%/cover;opacity:.16;mask-image:linear-gradient(#000,transparent 85%);-webkit-mask-image:linear-gradient(#000,transparent 85%);pointer-events:none}
.panel>*{position:relative;z-index:1}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px}
.eyebrow{font-size:9px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent);font-weight:750}
h2{font-size:20px;margin:4px 0 0;font-weight:680;letter-spacing:-.4px}
small,.muted{color:var(--muted);font-size:10px}
.system{display:flex;flex-direction:column;align-items:flex-end;gap:3px;text-align:right;white-space:nowrap}
.system small{font-size:9px;text-transform:uppercase;letter-spacing:.08em}
.system strong{font-size:16px;color:var(--accent)}
.facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.fact{padding:11px;border-radius:14px;background:linear-gradient(115deg,color-mix(in srgb,var(--accent) 7%,var(--base)),transparent);border:1px solid #ffffff0b}
.fact small{display:block;margin-bottom:4px}
.fact strong{display:block;font-size:18px;font-weight:650}
.progress{height:7px;border-radius:8px;background:#ffffff0e;overflow:hidden;margin:12px 0 6px}
.progress i{display:block;height:100%;border-radius:8px;background:linear-gradient(90deg,var(--accent),#62d9b5)}
.summary-foot,.prepost{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:10px;color:var(--muted);margin-top:6px}
.prepost{margin-top:10px}.prepost b{color:var(--primary-text-color);font-weight:650}
.totals-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:14px;font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);font-weight:750}
.totals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:6px}
.totals div{padding:10px;border-radius:13px;background:#ffffff05;border:1px solid #ffffff08}
.totals small{display:block;margin-bottom:4px}
.totals b{display:block;font-size:14px;font-weight:650;white-space:nowrap}
.totals div:last-child b{color:#62d9b5}
@media(max-width:380px){.totals{grid-template-columns:repeat(2,minmax(0,1fr))}.totals div:last-child{grid-column:1/-1}}
.bill-list{display:flex;flex-direction:column;gap:8px;max-height:380px;overflow:auto;margin-top:10px;padding-right:2px}
.bill{padding:9px 10px;border-radius:13px;background:#ffffff05;border:1px solid #ffffff08}
.bill-head{display:flex;justify-content:space-between;gap:8px;font-size:10px}.bill-head b{font-size:11px}
.bill.pre-solar{opacity:.86}
.pre-tag{font-style:normal;font-size:7px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border:1px solid #ffffff14;border-radius:5px;padding:1px 4px;font-weight:650}
.bar{height:4px;border-radius:4px;background:#ffffff0e;margin-top:5px;overflow:hidden}.bar i{display:block;height:100%;border-radius:4px}
.bar.model i{background:#9ca9b8aa}.bar.actual i{background:#62d9b5}
.bill small{display:block;margin-top:5px}
.links{display:flex;gap:6px;margin-top:5px}.links button{font-size:9px;padding:3px 8px;border-radius:8px;border:1px solid #ffffff12;background:none;color:var(--muted);cursor:pointer}
.head{flex-wrap:wrap}
.chart-range{display:flex;flex-wrap:wrap;gap:3px;padding:2px;border:1px solid #ffffff10;border-radius:10px;background:#ffffff05}
.chart-range button{min-height:26px;padding:0 8px;border:0;border-radius:7px;background:none;color:var(--muted);font:inherit;font-size:9px;font-weight:650;cursor:pointer}
.chart-range button.on{background:color-mix(in srgb,var(--accent) 18%,transparent);color:var(--accent)}
.chart-frame{display:flex;align-items:flex-start;width:100%;max-width:100%;min-width:0;margin-top:8px}
.chart-axis{position:relative;flex:none;width:36px;height:190px;color:var(--muted);font-size:7px;pointer-events:none}
.chart-axis.right{width:42px}
.chart-axis span{position:absolute;transform:translateY(-50%);white-space:nowrap}
.chart-axis.left span{right:0}
.chart-axis.right span{left:0}
.chart-scroll{overflow-x:auto;overflow-y:hidden;flex:1 1 0;width:100%;max-width:100%;min-width:0;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--muted) 45%,transparent) transparent;cursor:grab;touch-action:pan-x pan-y;user-select:none;-webkit-overflow-scrolling:touch}
.chart-scroll.dragging{cursor:grabbing}
.chart-scroll::-webkit-scrollbar{height:6px}
.chart-scroll::-webkit-scrollbar-track{background:#ffffff08;border-radius:6px}
.chart-scroll::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--muted) 40%,transparent);border-radius:6px}
.chart-scroll svg{display:block;height:190px}
.chart-legend{display:flex;flex-wrap:wrap;gap:5px 12px;margin-top:8px;color:var(--muted);font-size:8px}
.chart-legend span{display:inline-flex;align-items:center;gap:4px}
.chart-legend i{width:9px;height:9px;border-radius:3px;display:inline-block}
.chart-note{font-size:9px;line-height:1.35;color:var(--muted);margin:8px 0 0}
.bar-group{cursor:pointer}
.bar-group .hit{fill:transparent;pointer-events:all}
.bar-group:focus{outline:none}
.bar-group.selected rect.billbar{stroke:var(--primary-text-color);stroke-width:1.3}
.bill-detail{margin-top:10px;padding:11px;border-radius:14px;background:#ffffff05;border:1px solid #ffffff0b}
.bill-detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.bill-detail-head b{font-size:12px;font-weight:680}
.bill-detail-head small{display:block;color:var(--muted);font-size:9px;margin-top:2px}
.bill-detail-head button{width:24px;height:24px;min-height:0;padding:0;border:0;border-radius:7px;background:#ffffff08;color:var(--muted);font:inherit;font-size:15px;line-height:1;cursor:pointer}
.bill-detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 12px;margin-top:9px}
.bill-detail-grid small{display:block;color:var(--muted);font-size:8px;text-transform:uppercase;letter-spacing:.05em;margin-bottom:2px}
.bill-detail-grid strong{display:block;font-size:10px;font-weight:650;line-height:1.25}
.detail-hint{font-size:9px;color:var(--muted);margin:8px 0 0}
.form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}
.form label{display:flex;flex-direction:column;gap:4px;font-size:9px;color:var(--muted)}
.form input,.form select,.form textarea{width:100%;min-height:36px;border:1px solid #ffffff12;border-radius:10px;background:#0c1117;color:inherit;padding:7px 8px;font:inherit;font-size:11px}
.form textarea{min-height:52px;resize:vertical}.form .wide{grid-column:1/-1}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.actions button{min-height:38px;border:1px solid #ffffff12;border-radius:11px;background:#ffffff08;color:inherit;font:inherit;font-size:11px;padding:0 12px;cursor:pointer}
.actions .primary{background:color-mix(in srgb,var(--accent) 18%,transparent);border-color:color-mix(in srgb,var(--accent) 40%,transparent);color:var(--accent)}
.status{font-size:10px;color:var(--muted);min-height:16px;margin-top:8px}
details summary{cursor:pointer;color:var(--accent);font-size:11px;margin-top:8px}
`;

class SavingsCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.data = null;
    this.status = "";
    this.error = "";
    this.visible = false;
    this.loaded = false;
  }
  setConfig(c) {
    this.config = c || {};
    if (!this.shadowRoot.querySelector(".panel")) this.shell(`<section class="panel"><div class="head"><div><div class="eyebrow">Solar / Savings</div><h2>Loading…</h2></div></div></section>`);
  }
  set hass(h) { this._hass = h; if (this.visible) this.load(); }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }
  connectedCallback() {
    this.io = new IntersectionObserver((e) => {
      this.visible = e[0].isIntersecting;
      if (this.visible) this.load();
    }, { rootMargin: "120px" });
    this.io.observe(this);
    this._billsHandler = () => this.load(true);
    window.addEventListener("zee-bills-changed", this._billsHandler);
  }
  disconnectedCallback() {
    this.io?.disconnect();
    window.removeEventListener("zee-bills-changed", this._billsHandler);
  }
  async load(force = false) {
    if (!this.visible || (!force && this.loaded)) return;
    this.loaded = true;
    try {
      this.data = await fetchBills(this.config?.data_url || "/local/zee-energy-card/data/bills.json");
      this.error = "";
      this.render();
    } catch (e) {
      this.error = "Could not load data/bills.json. Check the deployed file.";
      this.shell(`<div class="head"><div><div class="eyebrow">Solar / Savings</div><h2>Savings</h2></div></div><p class="muted">${esc(this.error)}</p><div class="actions"><button type="button" id="retry">Retry</button></div>`);
      this.shadowRoot.querySelector("#retry")?.addEventListener("click", () => this.load(true));
    }
  }
  shell(body, extra = "") {
    this.shadowRoot.innerHTML = `<style>${CARD_CSS}${extra}</style>${body}`;
  }
}

class ZeeSavingsSummary extends SavingsCard {
  render() {
    const m = calculate(this.data);
    const progress = Math.min(100, (m.recovered || 0) * 100);
    this.shell(`<section class="panel hero">
      <div class="head"><div><div class="eyebrow">Solar / ROI</div><h2>Savings</h2><small>${m.postRows.length} billing cycles${m.range ? ` · ${esc(m.range)}` : ""}</small></div><div class="system"><small>System cost</small><strong>${money(m.cost)}</strong></div></div>
      <div class="facts">
        <div class="fact"><small>Saved to date</small><strong>${money(m.totalSaved)}</strong></div>
        <div class="fact" title="Saved to date ÷ system cost"><small>ROI</small><strong>${pct(m.recovered)}</strong></div>
        <div class="fact"><small>Annualised savings</small><strong>${money(m.annual)}</strong></div>
        <div class="fact"><small>Simple payback</small><strong>${m.payback === null ? "—" : m.payback.toFixed(1) + " yr"}</strong></div>
      </div>
      <div class="totals-head"><span>Since installation</span><span>${m.postRows.length} cycles</span></div>
      <div class="totals">
        <div><small>Actual bills</small><b>${money(m.totalActual)}</b></div>
        <div><small>Without solar (est.)</small><b>${money(m.totalNoSolar)}</b></div>
        <div><small>Saved</small><b>${money(m.totalSaved)}</b></div>
      </div>
      <div class="progress"><i style="width:${progress}%"></i></div>
      <div class="summary-foot"><span>10-year net <b>${money(m.tenYear)}</b></span><span>Recovered <b>${pct(m.recovered)}</b> of system cost</span></div>
      ${m.pre ? `<div class="prepost"><span>Same season · May–Oct 2025 <b>${money(m.pre)}</b></span><span>May–Oct 2026 <b>${money(m.post)}</b></span><span>Saved <b>${money(m.pre - m.post)}</b></span></div>` : ""}
    </section>`);
  }
}

class ZeeBillHistory extends SavingsCard {
  render() {
    const m = calculate(this.data);
    const max = Math.max(1, ...m.rows.map((b) => Math.max(b.noSolar, b.amount)));
    const rows = m.rows.slice(-60).reverse().map((b) => `<div class="bill${b.preSolar ? " pre-solar" : ""}">
      <div class="bill-head"><b>${esc(b.month)}${b.preSolar ? ' <em class="pre-tag">Pre-solar</em>' : ""}</b><span>${money(b.amount)} · ${esc(b.tariff)}</span></div>
      ${b.preSolar ? "" : `<div class="bar model"><i style="width:${Math.min(100, b.noSolar / max * 100)}%"></i></div>`}
      <div class="bar actual"><i style="width:${Math.min(100, b.amount / max * 100)}%"></i></div>
      <small>${b.preSolar ? `Pre-solar bill · ${money(b.amount)}` : `Est. no-solar ${money(b.noSolar)} · saved ${money(b.saved)} (${b.noSolar ? (b.saved / b.noSolar * 100).toFixed(1) : "—"}%)`}</small>
      <div class="links"><button type="button" data-edit="${esc(b.month)}">Edit</button></div>
    </div>`).join("");
    this.shell(`<section class="panel">
      <div class="head"><div><div class="eyebrow">Bills</div><h2>Monthly bills</h2><small>Estimated no-solar vs actual</small></div></div>
      <div class="bill-list">${rows || '<small>No bills yet.</small>'}</div>
    </section>`);
    this.shadowRoot.querySelectorAll("[data-edit]").forEach((b) => {
      b.onclick = () => {
        const bill = m.rows.find((x) => x.month === b.dataset.edit);
        if (bill) window.dispatchEvent(new CustomEvent("zee-bill-edit", { detail: bill }));
      };
    });
  }
}

function niceMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const n = value / power;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * power;
}

function shortMoney(value) {
  return value >= 1000 ? (value / 1000).toFixed(value % 1000 ? 1 : 0) + "k" : String(Math.round(value));
}

function chartRows(data, model) {
  const map = new Map();
  for (const bill of model.rows) map.set(bill.month, bill);
  for (const bill of data?.preSolar || []) {
    if (!map.has(bill.month) && num(bill.units) !== null && num(bill.amount) !== null) {
      map.set(bill.month, { ...bill, preSolar: true, noSolar: null, saved: null });
    }
  }
  return [...map.values()]
    .filter((bill) => num(bill.units) !== null && num(bill.amount) !== null)
    .sort((a, b) => monthValue(a.month) - monthValue(b.month));
}

class ZeeBillChart extends SavingsCard {
  constructor() {
    super();
    this.range = "all";
    this.selected = null;
    this.allRows = [];
  }

  render() {
    const model = calculate(this.data);
    const all = chartRows(this.data, model);
    this.allRows = all;
    const rows = this.range === "pre"
      ? all.filter((bill) => bill.preSolar)
      : this.range === "post"
        ? all.filter((bill) => !bill.preSolar)
        : all;
    if (this.selected && !rows.some((bill) => bill.month === this.selected)) this.selected = null;
    const buttons = [["all", "All"], ["pre", "Pre-solar"], ["post", "Post-solar"]]
      .map(([key, label]) => `<button type="button" data-range="${key}" class="${this.range === key ? "on" : ""}" aria-pressed="${this.range === key}">${label}</button>`)
      .join("");
    this.shell(`<section class="panel">
      <div class="head"><div><div class="eyebrow">Usage / cost</div><h2>Usage &amp; cost</h2><small>Billed units, total house use and actual bill amount</small></div><div class="chart-range">${buttons}</div></div>
      ${this.chart(rows)}
      <div class="bill-detail" id="bill-detail">${this.detailHtml(this.selected)}</div>
      <div class="chart-legend"><span><i style="background:var(--accent)"></i>Pre-solar billed</span><span><i style="background:#e46b6b"></i>Post-solar billed</span><span><i style="background:#62d9b5"></i>Solar-covered</span><span><i style="background:var(--primary-text-color);height:2px"></i>Bill amount</span></div>
    </section>`);
    this.bind();
  }

  bind() {
    this.shadowRoot.querySelectorAll("[data-range]").forEach((button) => {
      button.onclick = () => {
        this.range = button.dataset.range;
        this.selected = null;
        this.render();
      };
    });
    this.shadowRoot.querySelectorAll("[data-month]").forEach((group) => {
      group.addEventListener("click", () => this.selectMonth(group.dataset.month));
      group.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        this.selectMonth(group.dataset.month);
      });
    });
    this.bindChartDrag();
  }

  bindChartDrag() {
    const scroller = this.shadowRoot.querySelector(".chart-scroll");
    if (!scroller) return;
    let pending = false;
    let dragging = false;
    let moved = false;
    let pointerId = null;
    let startX = 0;
    let startScroll = 0;
    scroller.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      pending = true;
      dragging = false;
      moved = false;
      pointerId = event.pointerId;
      startX = event.clientX;
      startScroll = scroller.scrollLeft;
    });
    scroller.addEventListener("pointermove", (event) => {
      if (!pending) return;
      const delta = event.clientX - startX;
      if (!moved && Math.abs(delta) <= 4) return;
      if (!dragging) {
        dragging = true;
        moved = true;
        scroller.classList.add("dragging");
        scroller.setPointerCapture?.(pointerId);
      }
      event.preventDefault();
      scroller.scrollLeft = startScroll - delta;
    });
    const stop = (event) => {
      if (dragging) {
        scroller.classList.remove("dragging");
        scroller.releasePointerCapture?.(pointerId);
      }
      pending = false;
      dragging = false;
    };
    scroller.addEventListener("pointerup", stop);
    scroller.addEventListener("pointercancel", stop);
    scroller.addEventListener("click", (event) => {
      if (!moved) return;
      event.preventDefault();
      event.stopPropagation();
      moved = false;
    }, true);
  }

  selectMonth(month) {
    this.selected = month;
    this.shadowRoot.querySelectorAll("[data-month]").forEach((group) => {
      group.classList.toggle("selected", group.dataset.month === month);
    });
    const detail = this.shadowRoot.querySelector("#bill-detail");
    if (detail) {
      detail.innerHTML = this.detailHtml(month);
      detail.querySelector("#detail-close")?.addEventListener("click", () => this.selectMonth(null));
    }
  }

  detailHtml(month) {
    if (!month) return `<p class="detail-hint">Tap a month to see bill and consumption details.</p>`;
    const bill = this.allRows.find((item) => item.month === month);
    if (!bill) return `<p class="detail-hint">No details for this month.</p>`;
    const units = num(bill.units);
    const total = num(bill.consumption) ?? units;
    const self = total !== null && units !== null ? Math.max(0, total - units) : null;
    const amount = num(bill.amount);
    const paid = num(bill.paid);
    const cycle = bill.start && bill.end ? `${fmtDate(bill.start)} – ${fmtDate(bill.end)}` : "Reading dates not recorded";
    const items = [
      ["Billed units", units === null ? "—" : units.toFixed(1) + " kWh"],
      ["Total house use", total === null ? "—" : total.toFixed(1) + " kWh"],
      ...(bill.preSolar ? [] : [
        ["Solar-covered (est.)", self === null ? "—" : self.toFixed(1) + " kWh"],
        ["Generation", num(bill.generation) === null ? "—" : num(bill.generation).toFixed(1) + " kWh"],
        ["Grid import", num(bill.import) === null ? "—" : num(bill.import).toFixed(1) + " kWh"],
        ["Grid export", num(bill.export) === null ? "—" : num(bill.export).toFixed(1) + " kWh"],
      ]),
      ["Bill amount", money(amount)],
      ["Paid", paid === null ? "—" : money(paid)],
      ["Reading date", bill.end ? fmtDate(bill.end) : "Not recorded"],
      ["Reading time", bill.endTime || "Not recorded"],
      ["Meter", bill.previousReading !== null && bill.previousReading !== undefined && bill.presentReading !== null && bill.presentReading !== undefined
        ? `${Math.round(bill.previousReading).toLocaleString("en-US")} → ${Math.round(bill.presentReading).toLocaleString("en-US")}`
        : "Not recorded"],
      ["Tariff", bill.tariff || "—"],
    ];
    return `<div class="bill-detail-head"><div><b>${esc(bill.month)}</b><small>${esc(cycle)}</small></div><button type="button" id="detail-close" aria-label="Close bill details">×</button></div>
      <div class="bill-detail-grid">${items.map(([label, value]) => `<div><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join("")}</div>`;
  }

  chart(rows) {
    if (!rows.length) return `<p class="chart-note">No bill data for this range.</p>`;
    const n = rows.length;
    const top = 18;
    const bottom = 34;
    const height = 190;
    const width = Math.max(560, n * (n > 18 ? 30 : 36));
    const slot = width / n;
    const plotH = height - top - bottom;
    const maxUnits = niceMax(Math.max(...rows.map((bill) => {
      const units = num(bill.units) || 0;
      return Math.max(units, num(bill.consumption) ?? units);
    })));
    const maxCost = niceMax(Math.max(...rows.map((bill) => num(bill.amount) || 0)));
    const barW = Math.min(20, slot * 0.5);
    const x = (index) => index * slot + slot / 2;
    const unitY = (value) => top + plotH - (value / maxUnits) * plotH;
    const costY = (value) => top + plotH - (value / maxCost) * plotH;
    const axisY = (fraction) => ({ y: top + plotH - plotH * fraction, value: fraction });
    const leftAxis = `<div class="chart-axis left">${[1, 0.5, 0].map((fraction) => {
      const item = axisY(fraction);
      return `<span style="top:${(item.y / height * 100).toFixed(2)}%">${Math.round(maxUnits * item.value)}</span>`;
    }).join("")}</div>`;
    const rightAxis = `<div class="chart-axis right">${[1, 0.5, 0].map((fraction) => {
      const item = axisY(fraction);
      return `<span style="top:${(item.y / height * 100).toFixed(2)}%">${shortMoney(maxCost * item.value)}</span>`;
    }).join("")}</div>`;
    const grid = [0, 0.5, 1].map((fraction) => {
      const y = top + plotH - plotH * fraction;
      return `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="#ffffff12"/>`;
    }).join("");
    const bars = rows.map((bill, index) => {
      const units = num(bill.units) || 0;
      const total = num(bill.consumption) ?? units;
      const self = Math.max(0, total - units);
      const amount = num(bill.amount) || 0;
      const paid = num(bill.paid);
      const totalY = unitY(total);
      const billedY = unitY(units);
      const selected = bill.month === this.selected;
      const title = `${bill.month}: ${units.toFixed(1)} kWh billed · ${total.toFixed(1)} kWh total${self > 0 ? ` · ${self.toFixed(1)} kWh solar-covered` : ""} · ${money(amount)}${paid !== null ? " · paid " + money(paid) : ""}`;
      return `<g class="bar-group${selected ? " selected" : ""}" data-month="${esc(bill.month)}" tabindex="0" role="button" aria-label="${esc(title)}">
        <title>${esc(title)}</title>
        <rect class="hit" x="${index * slot}" y="${top}" width="${slot}" height="${plotH}"/>
        ${self > 0 ? `<rect class="billbar" x="${x(index) - barW / 2}" y="${totalY}" width="${barW}" height="${Math.max(0, billedY - totalY)}" rx="2" style="fill:#62d9b5"/>` : ""}
        <rect class="billbar" x="${x(index) - barW / 2}" y="${billedY}" width="${barW}" height="${Math.max(0, top + plotH - billedY)}" rx="2" style="fill:${bill.preSolar ? "var(--accent)" : "#e46b6b"}"/>
      </g>`;
    }).join("");
    const points = rows.map((bill, index) => `${x(index)},${costY(num(bill.amount) || 0)}`).join(" ");
    const line = `<polyline points="${points}" fill="none" style="stroke:var(--primary-text-color)" stroke-width="1.4" opacity=".75"/>${rows.map((bill, index) => `<circle cx="${x(index)}" cy="${costY(num(bill.amount) || 0)}" r="2" style="fill:var(--primary-text-color)" opacity=".85"/>`).join("")}`;
    const firstPost = rows.findIndex((bill) => !bill.preSolar);
    const marker = firstPost > 0
      ? `<line x1="${firstPost * slot}" y1="${top}" x2="${firstPost * slot}" y2="${top + plotH}" stroke="#ffffff40" stroke-dasharray="3 3"/><text x="${firstPost * slot + 3}" y="${top - 5}" font-size="7" style="fill:var(--muted)">Solar</text>`
      : "";
    const labels = rows.map((bill, index) => `<text x="${x(index)}" y="${height - 11}" text-anchor="middle" font-size="7.5" style="fill:var(--muted)">${esc(bill.month)}</text>`).join("");
    return `<div class="chart-frame">${leftAxis}<div class="chart-scroll"><svg viewBox="0 0 ${width} ${height}" style="width:${width}px;height:${height}px" role="img" aria-label="Monthly billed units, total house use and bill amount">${grid}${marker}${bars}${line}${labels}</svg></div>${rightAxis}</div>`;
  }
}

class ZeeBillEntry extends SavingsCard {
  constructor() {
    super();
    this._pendingEdit = null;
  }
  connectedCallback() {
    super.connectedCallback();
    this._editHandler = (e) => {
      this._pendingEdit = e.detail;
      if (this.data) this.render();
      this.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    window.addEventListener("zee-bill-edit", this._editHandler);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("zee-bill-edit", this._editHandler);
  }
  render() {
    const m = calculate(this.data);
    const last = m.rows.at(-1);
    const edit = this._pendingEdit;
    this._pendingEdit = null;
    const start = edit ? (edit.start || "") : (last?.end || "");
    const end = edit ? (edit.end || "") : localDate();
    const endTime = edit ? (edit.endTime || "") : localTime();
    const month = edit?.month || nextMonth(start);
    const tariff = edit?.tariff || "Unprotected";
    this.shell(`<section class="panel">
      <div class="head"><div><div class="eyebrow">Bill entry</div><h2>Add bill</h2><small>Saves to data/bills.json</small></div></div>
      <div class="form">
        <label>Bill month<input id="f-month" value="${esc(month)}"></label>
        <label>Cycle start<input id="f-start" type="date" value="${esc(start)}"></label>
        <label>Reading date<input id="f-end" type="date" value="${esc(end)}"></label>
        <label>Reading time<input id="f-end-time" type="time" value="${esc(endTime)}"></label>
        <label>Previous reading<input id="f-prev" type="number" step="0.1" min="0" value="${num(edit?.previousReading) ?? ""}"></label>
        <label>Present reading<input id="f-present" type="number" step="0.1" min="0" value="${num(edit?.presentReading) ?? ""}"></label>
        <label>Units billed<input id="f-units" type="number" step="0.1" min="0" value="${num(edit?.units) ?? ""}"></label>
        <label>Bill payable (PKR)<input id="f-amount" type="number" step="1" min="0" value="${num(edit?.amount) ?? ""}"></label>
        <label>No-solar tariff<select id="f-tariff"><option ${tariff === "Unprotected" ? "selected" : ""}>Unprotected</option><option ${tariff === "Protected" ? "selected" : ""}>Protected</option><option ${tariff === "Lifeline" ? "selected" : ""}>Lifeline</option></select></label>
        <label>SEMS consumption<input id="f-consumption" type="number" step="0.1" min="0" value="${num(edit?.consumption) ?? ""}"></label>
        <label>Generation<input id="f-generation" type="number" step="0.1" min="0" value="${num(edit?.generation) ?? ""}"></label>
        <label>Grid import<input id="f-import" type="number" step="0.1" min="0" value="${num(edit?.import) ?? ""}"></label>
        <label>Grid export<input id="f-export" type="number" step="0.1" min="0" value="${num(edit?.export) ?? ""}"></label>
        <label>Self-consumed (est.)<input id="f-self" type="number" step="0.1" min="0" value="${num(edit?.selfConsumption) ?? ""}"></label>
        <label class="wide">Notes<input id="f-note" value="${esc(edit?.note || "")}"></label>
      </div>
      <div class="actions"><button type="button" id="ha-stats">Calculate from HA</button><button type="button" class="primary" id="save">Save bill</button></div>
      <div class="status" id="status">${esc(this.status || "Saves through shell_command.zee_save_bill.")}</div>
    </section>`);
    this.bind();
  }
  bind() {
    const q = (id) => this.shadowRoot.querySelector(id);
    q("#ha-stats").onclick = () => this.fromHA();
    q("#save").onclick = () => this.save();
  }
  async fromHA() {
    const q = (id) => this.shadowRoot.querySelector(id);
    const start = q("#f-start").value, end = q("#f-end").value, endTime = q("#f-end-time").value || "00:00", status = q("#status");
    if (!start || !end) { status.textContent = "Enter cycle start and reading date first."; return; }
    status.textContent = "Reading Home Assistant statistics…";
    const ids = {
      generation: "sensor.goodwe_today_s_pv_generation",
      consumption: "sensor.goodwe_today_load",
      import: "sensor.goodwe_today_import_meter_calculated",
      export: "sensor.goodwe_today_export_meter_calculated",
    };
    try {
      const data = await this._hass.callWS({
        type: "recorder/statistics_during_period",
        start_time: new Date(start + "T00:00:00").toISOString(),
        end_time: new Date(end + "T" + endTime + ":00").toISOString(),
        statistic_ids: Object.values(ids),
        period: "day",
        types: ["change"],
      });
      const sum = (id) => (data[id] || []).filter((r) => Number.isFinite(r.change) && r.change >= 0).reduce((a, r) => a + r.change, 0);
      const generation = sum(ids.generation), consumption = sum(ids.consumption), imp = sum(ids.import), exp = sum(ids.export);
      q("#f-generation").value = generation.toFixed(1);
      q("#f-consumption").value = consumption.toFixed(1);
      q("#f-import").value = imp.toFixed(1);
      q("#f-export").value = exp.toFixed(1);
      q("#f-self").value = Math.max(0, consumption - imp).toFixed(1);
      if (!consumption && !generation) status.textContent = "No statistics found for that period. Enter values manually.";
      else status.textContent = "Calculated from Home Assistant statistics. Review and save.";
    } catch (e) {
      status.textContent = "HA statistics unavailable for this period. Enter values manually.";
    }
  }
  b64(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    let binary = "";
    bytes.forEach((b) => { binary += String.fromCharCode(b); });
    return btoa(binary);
  }
  async save() {
    const q = (id) => this.shadowRoot.querySelector(id);
    const status = q("#status");
    const entry = {
      month: q("#f-month").value.trim(),
      start: q("#f-start").value,
      end: q("#f-end").value,
      endTime: q("#f-end-time").value || null,
      previousReading: num(q("#f-prev").value),
      presentReading: num(q("#f-present").value),
      units: num(q("#f-units").value),
      amount: num(q("#f-amount").value),
      tariff: q("#f-tariff").value,
      consumption: num(q("#f-consumption").value),
      generation: num(q("#f-generation").value),
      import: num(q("#f-import").value),
      export: num(q("#f-export").value),
      selfConsumption: num(q("#f-self").value),
      note: q("#f-note").value.trim(),
    };
    if (!entry.month || !entry.start || !entry.end || entry.units === null || entry.amount === null) {
      status.textContent = "Bill month, dates, units and payable amount are required.";
      return;
    }
    if (entry.start > entry.end) {
      status.textContent = "Cycle start must be before the reading date.";
      return;
    }
    status.textContent = "Saving…";
    try {
      await this._hass.callService("shell_command", "zee_save_bill", { payload: this.b64(entry) });
      this.status = "Saved.";
      window.dispatchEvent(new CustomEvent("zee-bills-changed"));
    } catch (e) {
      this.status = "Save failed. Check shell_command.zee_save_bill and file permissions.";
      status.textContent = this.status;
    }
  }
}

if (!customElements.get("zee-savings-summary")) customElements.define("zee-savings-summary", ZeeSavingsSummary);
if (!customElements.get("zee-bill-chart")) customElements.define("zee-bill-chart", ZeeBillChart);
if (!customElements.get("zee-bill-history")) customElements.define("zee-bill-history", ZeeBillHistory);
if (!customElements.get("zee-bill-entry")) customElements.define("zee-bill-entry", ZeeBillEntry);
