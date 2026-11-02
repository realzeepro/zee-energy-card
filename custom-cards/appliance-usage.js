const AC_POWER = "sensor.ac_smart_plug_power";
const WATER_HEATER = "water_heater.151732606824523_water_heater";
const WATER_HEATING = "binary_sensor.151732606824523_heating";
const WATER_POWER = "sensor.151732606824523_heating_power";
const FRIDGE_DOOR = "binary_sensor.zee_refrigerator_fridge_door";
const FREEZER_DOOR = "binary_sensor.zee_refrigerator_freezer_door";
const FRIDGE_TEMP = "sensor.zee_refrigerator_fridge_temperature";
const FREEZER_TEMP = "sensor.zee_refrigerator_freezer_temperature";
const FRIDGE_TARGET = "sensor.zee_refrigerator_fridge_target_temperature";
const FREEZER_TARGET = "sensor.zee_refrigerator_freezer_target_temperature";

const AC_ACTIVE_W = 25;
const WATER_ACTIVE_W = 100;
const OFF = new Set(["off", "unavailable", "unknown", "none", ""]);
const STEP = 5 * 60 * 1000;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const stateOf = (hass, id) => (id ? hass?.states?.[id] : null);
const numState = (hass, id) => {
  const n = Number(stateOf(hass, id)?.state);
  return Number.isFinite(n) ? n : null;
};
const powerNow = (hass, id) => {
  const n = numState(hass, id);
  if (n === null) return null;
  const unit = String(stateOf(hass, id)?.attributes?.unit_of_measurement || "W").toLowerCase();
  return unit === "kw" ? n * 1000 : n;
};
const isOn = (state) => state && !OFF.has(String(state.state).toLowerCase());

const stamp = (value) => {
  if (value === null || value === undefined) return NaN;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  const n = Date.parse(value);
  return Number.isNaN(n) ? NaN : n;
};
const pointState = (point) => String(point?.s ?? point?.state ?? "unknown");
const pointTime = (point) => stamp(point?.lc ?? point?.lu ?? point?.last_changed ?? point?.last_updated);

const fmtPower = (watts) => {
  if (!Number.isFinite(watts)) return "—";
  const w = Math.abs(watts);
  return w >= 1000 ? (w / 1000).toFixed(2) + " kW" : Math.round(w) + " W";
};
const fmtDur = (ms) => {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const mins = Math.round(ms / 60000);
  if (mins < 1) return "<1m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? h + "h" + (m ? " " + m + "m" : "") : m + "m";
};
const fmtClock = (ts) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ts));
const fmtTemp = (hass, id) => {
  const s = stateOf(hass, id);
  const n = Number(s?.state);
  return s && Number.isFinite(n) ? n.toFixed(1) + "°C" : "—";
};
const fmtSince = (iso) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? fmtDur(Date.now() - t) : "now";
};

function findMidea(hass) {
  const climates = Object.values(hass?.states || {}).filter((entity) => entity.entity_id.startsWith("climate."));
  const score = (entity) => {
    const blob = `${entity.entity_id} ${entity.attributes?.friendly_name || ""}`.toLowerCase();
    let rank = 0;
    if (blob.includes("midea")) rank += 4;
    if (/\bac\b|air.?cond/.test(blob)) rank += 3;
    if (blob.includes("water")) rank -= 6;
    return rank;
  };
  climates.sort((a, b) => score(b) - score(a));
  return climates[0] || null;
}

const CARD_CSS = `
:host{display:block;color:var(--primary-text-color,#e7edf5);font-family:Nunito,ui-rounded,system-ui,sans-serif;--accent:var(--myhome-accent,#d5ab6c);--base:var(--card-background-color,#1b2430);--muted:var(--secondary-text-color,#9ca9b8);--good:#62d9b5;--warn:#f0b45a}
*{box-sizing:border-box}
.panel{position:relative;overflow:hidden;padding:18px;border-radius:24px;background:radial-gradient(ellipse at 0 0,color-mix(in srgb,var(--accent) 10%,transparent),transparent 70%),linear-gradient(125deg,color-mix(in srgb,var(--base) 86%,transparent),color-mix(in srgb,var(--base) 25%,transparent));border:1px solid color-mix(in srgb,var(--accent) 14%,transparent);box-shadow:0 12px 30px #0001}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px}
.eyebrow{font-size:9px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent);font-weight:750}
h2{font-size:20px;margin:4px 0 0;font-weight:680;letter-spacing:-.4px}
small,.muted{color:var(--muted);font-size:10px}
.range{display:flex;align-items:center;gap:5px;padding:5px 8px;border-radius:10px;background:#ffffff08;border:1px solid #ffffff10;color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:.08em}
.dot{width:5px;height:5px;border-radius:50%;background:var(--good);box-shadow:0 0 0 3px color-mix(in srgb,var(--good) 18%,transparent)}
.now{display:flex;flex-wrap:wrap;gap:6px;min-height:24px;margin:2px 0 10px}
.chip{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border-radius:9px;border:1px solid #ffffff10;background:#ffffff06;color:var(--muted);font-size:9px;font-weight:650}
.chip.active{color:var(--good);border-color:color-mix(in srgb,var(--good) 30%,transparent);background:color-mix(in srgb,var(--good) 9%,transparent)}
.chip.idle{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 24%,transparent)}
.chip.warn{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 30%,transparent);background:color-mix(in srgb,var(--warn) 8%,transparent)}
.chip.quiet{color:var(--muted)}
.axis{display:flex;justify-content:space-between;color:var(--muted);font-size:8px;letter-spacing:.04em;margin:2px 0 3px}
.usage-row{padding:7px 0;border-top:1px solid #ffffff08}
.usage-row:first-of-type{border-top:0}
.row-meta{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:4px}
.row-meta b{font-size:11px;font-weight:680;display:flex;align-items:center;gap:5px}
.row-meta span{font-size:9px;color:var(--muted);text-align:right;line-height:1.3}
.badge{font-style:normal;font-size:7px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border:1px solid #ffffff14;border-radius:5px;padding:1px 4px;font-weight:650}
.track{position:relative;height:13px;border-radius:5px;background:#ffffff07;overflow:hidden}
.track i{position:absolute;top:0;bottom:0;border-radius:2px}
.track i.grid{width:1px;background:#ffffff0d;top:0;bottom:0;border-radius:0}
.track i.on{background:color-mix(in srgb,var(--accent) 26%,transparent)}
.track i.active{background:linear-gradient(90deg,var(--good),#9aebd3)}
.track i.door{background:var(--warn);min-width:2px;top:-2px;bottom:-2px;box-shadow:0 0 0 1px color-mix(in srgb,var(--warn) 28%,transparent)}
.legend{display:flex;flex-wrap:wrap;gap:5px 12px;margin-top:9px;color:var(--muted);font-size:8px}
.legend span{display:inline-flex;align-items:center;gap:4px}
.legend i{width:12px;height:5px;border-radius:3px;display:inline-block}
.legend i.on{background:color-mix(in srgb,var(--accent) 30%,transparent)}
.legend i.active{background:var(--good)}
.legend i.door{background:var(--warn)}
.note{font-size:9px;line-height:1.35;color:var(--muted);margin:9px 0 0}
.error{color:var(--warn)}
@media(max-width:380px){.row-meta{flex-direction:column;align-items:flex-start;gap:2px}.row-meta span{text-align:left}}
`;

class ZeeApplianceUsage extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this.visible = false;
    this.loading = false;
    this.window = null;
    this.history = {};
    this.power = {};
    this.rows = [];
    this.historyError = false;
    this.acId = null;
    this.powerCache = new Map();
  }

  setConfig(config) {
    this.config = config || {};
    if (this.window && this.rows.length) this.render();
    else this.renderSkeleton();
  }

  set hass(hass) {
    this._hass = hass;
    this.updateLive();
    if (this.visible && !this.window && !this.loading) this.load();
  }

  getCardSize() { return 7; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }

  connectedCallback() {
    this.io = new IntersectionObserver((entries) => {
      this.visible = entries[0]?.isIntersecting || false;
      if (this.visible && (!this.window || Date.now() - (this.loadedAt || 0) > 300000)) this.load();
    }, { rootMargin: "140px" });
    this.io.observe(this);
    this.timer = setInterval(() => { if (this.visible) this.load(); }, 300000);
  }

  disconnectedCallback() {
    this.io?.disconnect();
    clearInterval(this.timer);
  }

  shell(body) {
    this.shadowRoot.innerHTML = `<style>${CARD_CSS}</style>${body}`;
  }

  renderSkeleton() {
    this.shell(`<section class="panel"><div class="head"><div><div class="eyebrow">Appliances / usage</div><h2>Usage timeline</h2><small>Reading appliance history…</small></div><div class="range"><i class="dot"></i>Live</div></div><div class="now"><span class="chip quiet">Loading usage</span></div></section>`);
  }

  async load() {
    if (!this._hass || this.loading) return;
    this.loading = true;
    const end = Date.now();
    const start = end - 24 * 60 * 60 * 1000;
    const ac = findMidea(this._hass);
    this.acId = ac?.entity_id || null;
    this.powerCache.clear();
    const stateIds = [
      this.acId,
      WATER_HEATER,
      WATER_HEATING,
      FRIDGE_DOOR,
      FREEZER_DOOR,
    ].filter(Boolean);
    const powerIds = [AC_POWER, WATER_POWER].filter((id) => stateOf(this._hass, id));
    try {
      const [history, statistics] = await Promise.all([
        this._hass.callWS({
          type: "history/history_during_period",
          start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(),
          entity_ids: stateIds,
          minimal_response: true,
          no_attributes: true,
        }),
        powerIds.length
          ? this._hass.callWS({
              type: "recorder/statistics_during_period",
              start_time: new Date(start).toISOString(),
              end_time: new Date(end).toISOString(),
              statistic_ids: powerIds,
              period: "5minute",
              types: ["mean", "max"],
            }).catch(() => ({}))
          : Promise.resolve({}),
      ]);
      this.history = history || {};
      this.power = statistics || {};
      const missing = powerIds.filter((id) => !Array.isArray(this.power[id]) || !this.power[id].length);
      if (missing.length) {
        try {
          const extra = await this._hass.callWS({
            type: "history/history_during_period",
            start_time: new Date(start).toISOString(),
            end_time: new Date(end).toISOString(),
            entity_ids: missing,
            minimal_response: true,
            no_attributes: true,
          });
          for (const id of missing) this.power[id] = this.bucketPower(extra?.[id], start, end);
        } catch (e) {
          // Statistics already failed; leave the row as state-only.
        }
      }
      this.historyError = false;
    } catch (e) {
      this.history = {};
      this.power = {};
      this.historyError = true;
    }
    this.window = { start, end };
    this.rows = this.buildRows();
    this.loadedAt = Date.now();
    this.loading = false;
    this.render();
  }

  bucketPower(points, start, end) {
    const bins = new Map();
    for (const point of points || []) {
      const t = pointTime(point);
      const value = Number(pointState(point));
      if (!Number.isFinite(t) || !Number.isFinite(value) || t < start || t > end) continue;
      const key = Math.floor((t - start) / STEP);
      const bin = bins.get(key) || { sum: 0, count: 0, max: -Infinity };
      bin.sum += value;
      bin.count += 1;
      bin.max = Math.max(bin.max, value);
      bins.set(key, bin);
    }
    return [...bins.entries()].map(([key, bin]) => ({
      start: start + key * STEP,
      end: Math.min(end, start + (key + 1) * STEP),
      mean: bin.sum / bin.count,
      max: bin.max,
    }));
  }

  powerRows(id) {
    if (!id) return [];
    if (this.powerCache.has(id)) return this.powerCache.get(id);
    const unit = String(stateOf(this._hass, id)?.attributes?.unit_of_measurement || "W").toLowerCase();
    const scale = unit === "kw" ? 1000 : 1;
    const rows = (this.power[id] || [])
      .map((row) => {
        const start = stamp(row.start);
        const rawMean = row.mean ?? row.max;
        const rawMax = row.max ?? row.mean;
        if (!Number.isFinite(start) || rawMean === null || rawMean === undefined) return null;
        const mean = Number(rawMean);
        const max = Number(rawMax);
        if (!Number.isFinite(mean)) return null;
        const end = stamp(row.end ?? (start + STEP));
        return { start, end: Number.isFinite(end) ? end : start + STEP, mean: mean * scale, max: (Number.isFinite(max) ? max : mean) * scale };
      })
      .filter(Boolean);
    this.powerCache.set(id, rows);
    return rows;
  }

  intervals(points, start, end, predicate) {
    const out = [];
    let previous = null;
    let from = start;
    for (const point of points || []) {
      const t = clamp(pointTime(point), start, end);
      if (!Number.isFinite(t)) continue;
      const state = pointState(point);
      if (previous !== null && t > from && predicate(previous)) out.push([from, t]);
      previous = state;
      from = t;
    }
    if (previous !== null && end > from && predicate(previous)) out.push([from, end]);
    return out;
  }

  powerIntervals(id, threshold) {
    return this.powerRows(id)
      .filter((row) => row.mean >= threshold)
      .map((row) => [clamp(row.start, this.window.start, this.window.end), clamp(row.end, this.window.start, this.window.end)])
      .filter(([a, b]) => b > a);
  }

  mergeIntervals(intervals) {
    const sorted = intervals.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [a, b] of sorted) {
      const last = out.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else out.push([a, b]);
    }
    return out;
  }

  total(intervals) {
    return intervals.reduce((sum, [a, b]) => sum + Math.max(0, b - a), 0);
  }

  energy(id) {
    if (!id) return null;
    const rows = this.powerRows(id);
    if (!rows.length) return null;
    let wh = 0;
    for (const row of rows) {
      const a = Math.max(row.start, this.window.start);
      const b = Math.min(row.end, this.window.end);
      if (b > a && Number.isFinite(row.mean)) wh += row.mean * (b - a) / 3600000;
    }
    return wh / 1000;
  }

  buildRows() {
    const { start, end } = this.window;
    const acOn = this.intervals(this.history[this.acId], start, end, (s) => !OFF.has(s.toLowerCase()));
    const acActive = this.powerIntervals(AC_POWER, AC_ACTIVE_W);
    const whOn = this.intervals(this.history[WATER_HEATER], start, end, (s) => !OFF.has(s.toLowerCase()));
    const heating = this.intervals(this.history[WATER_HEATING], start, end, (s) => s === "on");
    const whPower = this.powerIntervals(WATER_POWER, WATER_ACTIVE_W);
    const whActive = this.mergeIntervals([...heating, ...whPower]);
    const fridgeDoor = this.intervals(this.history[FRIDGE_DOOR], start, end, (s) => s === "on");
    const freezerDoor = this.intervals(this.history[FREEZER_DOOR], start, end, (s) => s === "on");
    return [
      {
        name: "Midea AC",
        on: acOn,
        active: acActive,
        activeLabel: "Active",
        kwh: this.energy(AC_POWER),
        power: AC_POWER,
      },
      {
        name: "Water heater",
        on: whOn,
        active: whActive,
        activeLabel: "Heating",
        kwh: this.energy(WATER_POWER),
        power: WATER_POWER,
      },
      {
        name: "Fridge",
        kind: "door",
        door: fridgeDoor,
        temp: fmtTemp(this._hass, FRIDGE_TEMP),
        target: fmtTemp(this._hass, FRIDGE_TARGET),
        badge: "door only",
      },
      {
        name: "Freezer",
        kind: "door",
        door: freezerDoor,
        temp: fmtTemp(this._hass, FREEZER_TEMP),
        target: fmtTemp(this._hass, FREEZER_TARGET),
        badge: "door only",
      },
    ];
  }

  chipsHtml() {
    const chips = [];
    const ac = stateOf(this._hass, this.acId);
    const acPower = powerNow(this._hass, AC_POWER);
    const heater = stateOf(this._hass, WATER_HEATER);
    const heating = stateOf(this._hass, WATER_HEATING);
    const heaterPower = powerNow(this._hass, WATER_POWER);
    if (ac && isOn(ac)) {
      if (acPower !== null && acPower >= AC_ACTIVE_W) chips.push(["active", `Midea AC · ${fmtPower(acPower)}`]);
      else chips.push(["idle", "Midea AC on · idle"]);
    } else if (acPower !== null && acPower >= AC_ACTIVE_W) {
      chips.push(["active", `AC plug · ${fmtPower(acPower)}`]);
    }
    if (heating?.state === "on") chips.push(["active", `Water heater · heating${heaterPower !== null ? " " + fmtPower(heaterPower) : ""}`]);
    else if (heater && isOn(heater)) chips.push(["idle", "Water heater on · idle"]);
    const fridgeDoor = stateOf(this._hass, FRIDGE_DOOR);
    if (fridgeDoor?.state === "on") chips.push(["warn", `Fridge door open · ${fmtSince(fridgeDoor.last_changed)}`]);
    const freezerDoor = stateOf(this._hass, FREEZER_DOOR);
    if (freezerDoor?.state === "on") chips.push(["warn", `Freezer door open · ${fmtSince(freezerDoor.last_changed)}`]);
    if (!chips.length) return `<span class="chip quiet">All quiet · no active appliances</span>`;
    return chips.map(([kind, text]) => `<span class="chip ${kind}">${esc(text)}</span>`).join("");
  }

  updateLive() {
    const now = this.shadowRoot?.querySelector("#now");
    if (now) now.innerHTML = this.chipsHtml();
  }

  segments(intervals, className, minWidth = 0.35) {
    const { start, end } = this.window;
    const span = end - start;
    return intervals.map(([a, b]) => {
      const left = clamp((a - start) / span * 100, 0, 100);
      const width = Math.max(minWidth, Math.min(100 - left, (b - a) / span * 100));
      return `<i class="${className}" style="left:${left.toFixed(3)}%;width:${width.toFixed(3)}%"></i>`;
    }).join("");
  }

  rowStats(row) {
    if (row.kind === "door") {
      const bits = [`Door ${fmtDur(this.total(row.door))}`, row.door.length ? `${row.door.length} open${row.door.length === 1 ? "" : "s"}` : "no opens"];
      if (row.temp !== "—") bits.push(`${row.temp}${row.target !== "—" ? " · target " + row.target : ""}`);
      return bits.join(" · ");
    }
    const bits = [];
    if (row.on.length) bits.push(`On ${fmtDur(this.total(row.on))}`);
    if (row.active.length) bits.push(`${row.activeLabel} ${fmtDur(this.total(row.active))}`);
    if (row.kwh !== null) bits.push(`${row.kwh.toFixed(2)} kWh`);
    return bits.length ? bits.join(" · ") : "No activity";
  }

  usageRow(row) {
    const { start, end } = this.window;
    const ticks = [25, 50, 75].map((left) => `<i class="grid" style="left:${left}%"></i>`).join("");
    return `<div class="usage-row">
      <div class="row-meta"><b>${esc(row.name)}${row.badge ? `<em class="badge">${esc(row.badge)}</em>` : ""}</b><span>${esc(this.rowStats(row))}</span></div>
      <div class="track">${ticks}${this.segments(row.on || [], "on")}${this.segments(row.active || [], "active")}${this.segments(row.door || [], "door", 0.7)}</div>
    </div>`;
  }

  render() {
    if (!this.window) { this.renderSkeleton(); return; }
    const { start, end } = this.window;
    const six = 6 * 60 * 60 * 1000;
    const axis = [start, start + six, start + 2 * six, start + 3 * six, end]
      .map((ts, index) => `<span>${index === 4 ? "Now" : fmtClock(ts)}</span>`).join("");
    this.shell(`<section class="panel">
      <div class="head"><div><div class="eyebrow">Appliances / usage</div><h2>Usage timeline</h2><small>Last 24 hours · on vs active use</small></div><div class="range"><i class="dot"></i>Live</div></div>
      <div class="now" id="now">${this.chipsHtml()}</div>
      <div class="axis">${axis}</div>
      ${this.rows.map((row) => this.usageRow(row)).join("")}
      <div class="legend"><span><i class="on"></i>On</span><span><i class="active"></i>Active use</span><span><i class="door"></i>Door open</span></div>
      <p class="note${this.historyError ? " error" : ""}">${this.historyError ? "History is unavailable. Showing current states only." : "Fridge and freezer have no power sensor; door activity and temperature only."}</p>
    </section>`);
  }
}

if (!customElements.get("zee-appliance-usage")) customElements.define("zee-appliance-usage", ZeeApplianceUsage);
