const AC_POWER = "sensor.ac_smart_plug_power";
const WATER_HEATER = "water_heater.151732606824523_water_heater";
const WATER_HEATING = "binary_sensor.151732606824523_heating";
const WATER_POWER = "sensor.151732606824523_heating_power";
const WATER_TEMP = "sensor.151732606824523_current_temperature";
const FRIDGE_DOOR = "binary_sensor.zee_refrigerator_fridge_door";
const FREEZER_DOOR = "binary_sensor.zee_refrigerator_freezer_door";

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
const fmtSince = (iso) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? fmtDur(Date.now() - t) : "now";
};
const fmtClock = (ms) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));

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

function mideaSensors(hass) {
  const sensors = Object.values(hass?.states || {}).filter((entity) => entity.entity_id.startsWith("sensor."));
  const score = (entity) => {
    const blob = `${entity.entity_id} ${entity.attributes?.friendly_name || ""}`.toLowerCase();
    let rank = 0;
    if (blob.includes("midea")) rank += 4;
    if (blob.includes("breezeless")) rank += 2;
    if (/\bac\b|air.?cond/.test(blob)) rank += 1;
    if (blob.includes("water")) rank -= 8;
    return rank;
  };
  const find = (needles) => sensors
    .filter((entity) => {
      const blob = `${entity.entity_id} ${entity.attributes?.friendly_name || ""}`.toLowerCase();
      return needles.some((needle) => blob.includes(needle));
    })
    .sort((a, b) => score(b) - score(a))[0]?.entity_id || "";
  return {
    realtime: find(["realtime_power", "realtime power"]),
    compressor: find(["compressor_power", "compressor power"]),
    totalEnergy: find(["total_energy_consumption", "total energy consumption"]),
    currentEnergy: find(["current_energy_consumption", "current energy consumption"]),
    indoorTemp: find(["indoor_temperature", "indoor temperature"]),
    indoorAmbient: find(["indoor_ambient_temperature", "indoor ambient temperature"]),
  };
}

const CARD_CSS = `
:host{display:block;color:var(--primary-text-color,#e7edf5);font-family:Nunito,ui-rounded,system-ui,sans-serif;--accent:var(--myhome-accent,#d5ab6c);--base:var(--card-background-color,#1b2430);--muted:var(--secondary-text-color,#9ca9b8);--good:#62d9b5;--warn:#f0b45a;--on:#7b8a9a}
*{box-sizing:border-box}
.panel{position:relative;overflow:hidden;padding:18px;border-radius:24px;background:radial-gradient(ellipse at 0 0,color-mix(in srgb,var(--accent) 10%,transparent),transparent 70%),linear-gradient(125deg,color-mix(in srgb,var(--base) 86%,transparent),color-mix(in srgb,var(--base) 25%,transparent));border:1px solid color-mix(in srgb,var(--accent) 14%,transparent);box-shadow:0 12px 30px #0001}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px;flex-wrap:wrap}
.eyebrow{font-size:9px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent);font-weight:750}
h2{font-size:20px;margin:4px 0 0;font-weight:680;letter-spacing:-.4px}
small,.muted{color:var(--muted);font-size:10px}
.day-nav{display:flex;align-items:center;gap:1px;padding:2px;border:1px solid #ffffff10;background:#ffffff06;border-radius:11px}
.day-nav button{width:26px;height:26px;min-height:0;padding:0;border:0;border-radius:8px;background:none;color:var(--muted);font:inherit;font-size:17px;line-height:1;cursor:pointer}
.day-nav button:hover{background:#ffffff08;color:var(--primary-text-color)}
.day-nav button:disabled{opacity:.3;cursor:default}
.day-nav .day-label{width:auto;min-width:72px;padding:0 6px;font-size:9px;font-weight:650;text-transform:uppercase;letter-spacing:.06em;color:var(--accent);white-space:nowrap}
.now{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:24px;margin:2px 0 10px}
.now-label{font-size:8px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);font-weight:750;margin-right:2px}
.now-chips{display:inline-flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border-radius:9px;border:1px solid #ffffff10;background:#ffffff06;color:var(--muted);font-size:9px;font-weight:650}
.chip.active{color:var(--good);border-color:color-mix(in srgb,var(--good) 30%,transparent);background:color-mix(in srgb,var(--good) 9%,transparent)}
.chip.idle{color:var(--accent);border-color:color-mix(in srgb,var(--accent) 24%,transparent)}
.chip.warn{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 30%,transparent);background:color-mix(in srgb,var(--warn) 8%,transparent)}
.chip.quiet{color:var(--muted)}
.axis{position:relative;display:flex;justify-content:space-between;color:var(--muted);font-size:8px;letter-spacing:.04em;margin:2px 0 3px}
.axis.today{padding-bottom:19px}
.axis-now-tick{position:absolute;top:11px;width:1px;height:4px;background:var(--good);transform:translateX(-50%);opacity:.9;pointer-events:none}
.axis-now-label{position:absolute;top:16px;color:var(--good);font-size:8px;font-weight:650;white-space:nowrap;pointer-events:none}
.usage-row{padding:7px 0;border-top:1px solid #ffffff08}
.usage-row:first-of-type{border-top:0}
.row-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}
.row-meta b{font-size:11px;font-weight:680;display:flex;align-items:center;gap:6px;white-space:nowrap}
.row-icon{width:18px;height:18px;display:grid;place-items:center;flex:none;color:var(--accent)}
.row-icon svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.row-stats{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:4px 5px}
.stat{display:inline-flex;align-items:center;gap:4px;padding:2px 6px;border-radius:7px;background:#ffffff05;border:1px solid #ffffff07;color:var(--muted);font-size:9px;line-height:1.2;white-space:nowrap;font-variant-numeric:tabular-nums}
.stat i{width:5px;height:5px;border-radius:50%;flex:none;background:var(--muted)}
.stat.on i{background:var(--on)}
.stat.active{color:var(--good)}
.stat.active i{background:var(--good)}
.stat.door{color:var(--warn)}
.stat.door i{background:var(--warn)}
.stat.temp{color:var(--accent)}
.stat.temp i{background:var(--accent)}
.track{position:relative;height:18px;border-radius:7px;background:#ffffff07;overflow:hidden}
.track i{position:absolute;top:3px;bottom:3px;border-radius:4px}
.track i.grid{width:1px;background:#ffffff0d;top:0;bottom:0;border-radius:0}
.track i.on{background:color-mix(in srgb,var(--on) 42%,transparent)}
.track i.active{background:linear-gradient(90deg,var(--good),#9aebd3)}
.track i.door{background:var(--warn);min-width:2px;top:1px;bottom:1px;border-radius:3px;box-shadow:0 0 0 1px color-mix(in srgb,var(--warn) 28%,transparent)}
.track i.nowline{width:1px;background:var(--primary-text-color);opacity:.65;border-radius:0;z-index:2;pointer-events:none}
.track i[data-tip]{cursor:pointer}
.usage-tip{position:absolute;z-index:5;max-width:230px;padding:6px 8px;border-radius:9px;background:var(--base);border:1px solid color-mix(in srgb,var(--accent) 35%,transparent);box-shadow:0 8px 20px #0006;color:var(--primary-text-color);font-size:9px;line-height:1.35;transform:translateX(-50%);pointer-events:none;white-space:normal}
.usage-tip[hidden]{display:none}
.legend{display:flex;flex-wrap:wrap;gap:5px 12px;margin-top:9px;color:var(--muted);font-size:8px}
.legend span{display:inline-flex;align-items:center;gap:4px}
.legend i{width:12px;height:5px;border-radius:3px;display:inline-block}
.legend i.on{background:color-mix(in srgb,var(--on) 72%,transparent)}
.legend i.active{background:var(--good)}
.legend i.door{background:var(--warn)}
.note{font-size:9px;line-height:1.35;color:var(--muted);margin:9px 0 0}
.error{color:var(--warn)}
@media(max-width:420px){.row-meta{flex-direction:column;align-items:flex-start;gap:4px}.row-stats{justify-content:flex-start}}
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
    this.energyStats = {};
    this.tempHistory = {};
    this.rows = [];
    this.historyError = false;
    this.acId = null;
    this.acPowerId = AC_POWER;
    this.acEnergyId = null;
    this.mideaRealtimeId = null;
    this.acTempId = null;
    this.lastTemps = {};
    this.tipSticky = false;
    this.tipStickyEl = null;
    this.powerCache = new Map();
    this.dayOffset = 0;
    this.seq = 0;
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

  dayWindow(offset = this.dayOffset) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const today = offset === 0;
    return { start: start.getTime(), end: end.getTime(), dataEnd: today ? Math.min(Date.now(), end.getTime()) : end.getTime(), today };
  }

  dayLabel() {
    if (this.dayOffset === 0) return "Today";
    if (this.dayOffset === -1) return "Yesterday";
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(this.dayWindow().start));
  }

  stepDay(delta) {
    const next = Math.min(0, this.dayOffset + delta);
    if (next === this.dayOffset) return;
    this.dayOffset = next;
    this.load();
  }

  jumpToday() {
    if (this.dayOffset === 0) return;
    this.dayOffset = 0;
    this.load();
  }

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
    this.shell(`<section class="panel"><div class="head"><div><div class="eyebrow">Appliances / usage</div><h2>Usage timeline</h2><small>Reading appliance history…</small></div></div><div class="now"><span class="chip quiet">Loading usage</span></div></section>`);
  }

  async load() {
    if (!this._hass) return;
    const seq = ++this.seq;
    this.loading = true;
    const day = this.dayWindow(this.dayOffset);
    const start = day.start;
    const end = day.dataEnd;
    const ac = findMidea(this._hass);
    const midea = mideaSensors(this._hass);
    this.acId = ac?.entity_id || null;
    this.acPowerId = midea.realtime || midea.compressor || (stateOf(this._hass, AC_POWER) ? AC_POWER : null);
    this.acEnergyId = midea.totalEnergy || null;
    this.mideaRealtimeId = midea.realtime || null;
    this.acTempId = midea.indoorTemp || midea.indoorAmbient || this.acId || null;
    this.powerCache.clear();
    this.energyStats = {};
    const stateIds = [
      this.acId,
      WATER_HEATER,
      WATER_HEATING,
      FRIDGE_DOOR,
      FREEZER_DOOR,
    ].filter(Boolean);
    const powerIds = [this.acPowerId, WATER_POWER].filter((id) => id && stateOf(this._hass, id));
    const energyIds = [this.acEnergyId].filter((id) => id && stateOf(this._hass, id));
    const tempIds = [this.acTempId, WATER_TEMP].filter((id) => id && this._hass.states?.[id]);
    try {
      const [history, statistics, energyStatistics, tempHistory] = await Promise.all([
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
        energyIds.length
          ? this._hass.callWS({
              type: "recorder/statistics_during_period",
              start_time: new Date(start).toISOString(),
              end_time: new Date(end).toISOString(),
              statistic_ids: energyIds,
              period: "5minute",
              types: ["change"],
            }).catch(() => ({}))
          : Promise.resolve({}),
        tempIds.length
          ? this._hass.callWS({
              type: "history/history_during_period",
              start_time: new Date(start - 7 * 24 * 60 * 60 * 1000).toISOString(),
              end_time: new Date(end).toISOString(),
              entity_ids: tempIds,
              minimal_response: true,
              no_attributes: true,
            }).catch(() => ({}))
          : Promise.resolve({}),
      ]);
      if (seq !== this.seq) return;
      this.history = history || {};
      this.power = statistics || {};
      this.energyStats = energyStatistics || {};
      this.tempHistory = tempHistory || {};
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
          if (seq !== this.seq) return;
          for (const id of missing) this.power[id] = this.bucketPower(extra?.[id], start, end);
        } catch (e) {
          // Statistics already failed; leave the row as state-only.
        }
      }
      this.historyError = false;
    } catch (e) {
      if (seq !== this.seq) return;
      this.history = {};
      this.power = {};
      this.energyStats = {};
      this.tempHistory = {};
      this.historyError = true;
    }
    this.window = day;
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
      .map((row) => [clamp(row.start, this.window.start, this.window.dataEnd), clamp(row.end, this.window.start, this.window.dataEnd)])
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
      const b = Math.min(row.end, this.window.dataEnd);
      if (b > a && Number.isFinite(row.mean)) wh += row.mean * (b - a) / 3600000;
    }
    return wh / 1000;
  }

  energyChange(id) {
    if (!id) return null;
    const unit = String(stateOf(this._hass, id)?.attributes?.unit_of_measurement || "kWh").toLowerCase();
    const scale = unit === "wh" ? 0.001 : unit === "mwh" ? 1000 : 1;
    let total = 0;
    let seen = false;
    for (const row of this.energyStats?.[id] || []) {
      const value = Number(row.change);
      if (!Number.isFinite(value)) continue;
      total += value;
      seen = true;
    }
    return seen ? total * scale : null;
  }

  lastFromHistory(id) {
    let result = null;
    for (const point of this.tempHistory?.[id] || []) {
      const value = Number(pointState(point));
      if (!Number.isFinite(value)) continue;
      const time = pointTime(point);
      result = { value, time: Number.isFinite(time) ? time : null };
    }
    return result;
  }

  currentTemp(id) {
    if (!id) return null;
    const state = stateOf(this._hass, id);
    if (state) {
      const value = Number(state.state);
      if (Number.isFinite(value)) {
        const time = Date.parse(state.last_updated || state.last_changed || "");
        return { value, time: Number.isFinite(time) ? time : Date.now() };
      }
    }
    if (this.acId && (id === this.acTempId || id === this.acId)) {
      const ac = stateOf(this._hass, this.acId);
      const value = Number(ac?.attributes?.current_temperature);
      if (Number.isFinite(value)) {
        const time = Date.parse(ac.last_updated || ac.last_changed || "");
        return { value, time: Number.isFinite(time) ? time : Date.now() };
      }
    }
    return null;
  }

  lastTemp(id) {
    if (!id) return null;
    const now = this.currentTemp(id);
    if (now) this.lastTemps[id] = now;
    const previous = this.lastTemps[id] ?? this.lastFromHistory(id);
    if (previous && Number.isFinite(previous.value)) {
      this.lastTemps[id] = previous;
      return previous;
    }
    return null;
  }

  buildRows() {
    const { start, dataEnd: end } = this.window;
    const acOn = this.intervals(this.history[this.acId], start, end, (s) => !OFF.has(s.toLowerCase()));
    const acActive = this.powerIntervals(this.acPowerId, AC_ACTIVE_W);
    const acLastTemp = this.lastTemp(this.acTempId);
    const waterLastTemp = this.lastTemp(WATER_TEMP);
    const whOn = this.intervals(this.history[WATER_HEATER], start, end, (s) => !OFF.has(s.toLowerCase()));
    const heating = this.intervals(this.history[WATER_HEATING], start, end, (s) => s === "on");
    const whPower = this.powerIntervals(WATER_POWER, WATER_ACTIVE_W);
    const whActive = this.mergeIntervals([...heating, ...whPower]);
    const fridgeDoor = this.intervals(this.history[FRIDGE_DOOR], start, end, (s) => s === "on");
    const freezerDoor = this.intervals(this.history[FREEZER_DOOR], start, end, (s) => s === "on");
    return [
      {
        name: "Midea AC",
        icon: "ac",
        on: acOn,
        active: acActive,
        activeLabel: "Active",
        kwh: this.acPowerId && this.acPowerId === this.mideaRealtimeId
          ? (this.energy(this.acPowerId) ?? this.energyChange(this.acEnergyId))
          : (this.energyChange(this.acEnergyId) ?? this.energy(this.acPowerId)),
        power: this.acPowerId,
        lastTemp: acLastTemp,
      },
      {
        name: "Water heater",
        icon: "heat",
        on: whOn,
        active: whActive,
        activeLabel: "Heating",
        kwh: this.energy(WATER_POWER),
        power: WATER_POWER,
        lastTemp: waterLastTemp,
      },
      {
        name: "Fridge",
        icon: "fridge",
        kind: "door",
        door: fridgeDoor,
      },
      {
        name: "Freezer",
        icon: "freezer",
        kind: "door",
        door: freezerDoor,
      },
    ];
  }

  chipsHtml() {
    const chips = [];
    const ac = stateOf(this._hass, this.acId);
    const acPowerId = this.acPowerId || AC_POWER;
    const acPower = powerNow(this._hass, acPowerId);
    const directAcPower = !!this.acPowerId && this.acPowerId !== AC_POWER;
    const heater = stateOf(this._hass, WATER_HEATER);
    const heating = stateOf(this._hass, WATER_HEATING);
    const heaterPower = powerNow(this._hass, WATER_POWER);
    if (ac && isOn(ac)) {
      if (acPower !== null && acPower >= AC_ACTIVE_W) chips.push(["active", `Midea AC · ${fmtPower(acPower)}`]);
      else chips.push(["idle", "Midea AC on · idle"]);
    } else if (acPower !== null && acPower >= AC_ACTIVE_W) {
      chips.push(["active", `${directAcPower ? "Midea AC" : "AC plug"} · ${fmtPower(acPower)}`]);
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
    const chips = this.shadowRoot?.querySelector("#now-chips");
    if (chips) chips.innerHTML = this.chipsHtml();
  }

  rowIcon(kind) {
    const icons = {
      ac: "M3 8h11a3 3 0 1 0-3-3M3 12h16a2 2 0 1 1-2 2M3 16h9",
      heat: "M12 3c2 3 4 5 4 8a4 4 0 0 1-8 0c0-1 .5-2 1-3 0 2 1 3 2 3 0-3 0-5 1-8Z",
      fridge: "M6 3h12v18H6ZM6 10h12M9 6v2M9 13v3",
      freezer: "M12 2v20M4 6l16 12M20 6 4 18",
    };
    return `<span class="row-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${icons[kind] || icons.ac}"/></svg></span>`;
  }

  segments(intervals, className, minWidth = 0.35, label = "") {
    const { start, end } = this.window;
    const span = end - start;
    return intervals.map(([a, b]) => {
      const left = clamp((a - start) / span * 100, 0, 100);
      const width = Math.max(minWidth, Math.min(100 - left, (b - a) / span * 100));
      const title = `${label} · ${fmtClock(a)}–${fmtClock(b)} · ${fmtDur(b - a)}`.replace(/^ · /, "");
      return `<i class="${className}" data-tip="${esc(title)}" tabindex="0" role="img" aria-label="${esc(title)}" style="left:${left.toFixed(3)}%;width:${width.toFixed(3)}%"></i>`;
    }).join("");
  }

  tempTimeLabel(ms) {
    if (!Number.isFinite(ms)) return "";
    const { start, end } = this.window || {};
    if (Number.isFinite(start) && Number.isFinite(end) && ms >= start && ms < end) return fmtClock(ms);
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  }

  tempTimeTitle(ms) {
    if (!Number.isFinite(ms)) return "";
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
  }

  rowStatsHtml(row) {
    if (row.kind === "door") {
      return `<span class="stat door"><i></i>Door ${fmtDur(this.total(row.door))}</span><span class="stat">${row.door.length ? `${row.door.length} open${row.door.length === 1 ? "" : "s"}` : "no opens"}</span>`;
    }
    const bits = [];
    if (row.on.length) bits.push(`<span class="stat on"><i></i>On ${fmtDur(this.total(row.on))}</span>`);
    if (row.active.length) bits.push(`<span class="stat active"><i></i>${esc(row.activeLabel)} ${fmtDur(this.total(row.active))}</span>`);
    if (row.kwh !== null) bits.push(`<span class="stat">${esc(row.kwh.toFixed(2))} kWh</span>`);
    if (row.lastTemp && Number.isFinite(row.lastTemp.value)) {
      const time = row.lastTemp.time ? this.tempTimeLabel(row.lastTemp.time) : "";
      const title = row.lastTemp.time ? `Last achieved temperature at ${this.tempTimeTitle(row.lastTemp.time)}` : "Last achieved temperature";
      bits.push(`<span class="stat temp" title="${esc(title)}"><i></i>${time ? `${esc(time)} ` : ""}${esc(Number(row.lastTemp.value).toFixed(1))}°C</span>`);
    }
    return bits.length ? bits.join("") : `<span class="stat">No activity</span>`;
  }

  usageRow(row) {
    const { start, end } = this.window;
    const now = this.window.today
      ? (this.nowPct ?? clamp((Date.now() - start) / (end - start) * 100))
      : null;
    const marker = now === null ? "" : `<i class="nowline" style="left:${now.toFixed(3)}%"></i>`;
    const ticks = [25, 50, 75].map((left) => `<i class="grid" style="left:${left}%"></i>`).join("");
    return `<div class="usage-row">
      <div class="row-meta"><b>${this.rowIcon(row.icon)}${esc(row.name)}</b><div class="row-stats">${this.rowStatsHtml(row)}</div></div>
      <div class="track">${ticks}${this.segments(row.on || [], "on", 0.35, `${row.name} · On`)}${this.segments(row.active || [], "active", 0.35, `${row.name} · ${row.activeLabel || "Active"}`)}${this.segments(row.door || [], "door", 0.7, `${row.name} · Door open`)}${marker}</div>
    </div>`;
  }

  bindDayNav() {
    const root = this.shadowRoot;
    root.querySelector("#prev-day")?.addEventListener("click", () => this.stepDay(-1));
    root.querySelector("#next-day")?.addEventListener("click", () => this.stepDay(1));
    root.querySelector("#day-label")?.addEventListener("click", () => this.jumpToday());
  }

  bindSegments() {
    const root = this.shadowRoot;
    const panel = root.querySelector(".panel");
    if (!panel) return;
    root.querySelectorAll("[data-tip]").forEach((segment) => {
      segment.addEventListener("pointerenter", () => this.showTip(segment));
      segment.addEventListener("pointerleave", () => this.hideTip());
      segment.addEventListener("focus", () => this.showTip(segment));
      segment.addEventListener("blur", () => this.hideTip());
      segment.addEventListener("click", (event) => {
        event.stopPropagation();
        this.showTip(segment, true);
      });
      segment.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        this.showTip(segment, true);
      });
    });
    panel.addEventListener("click", () => this.hideTip(true));
  }

  showTip(segment, sticky = false) {
    const tip = this.shadowRoot.querySelector("#usage-tip");
    const panel = this.shadowRoot.querySelector(".panel");
    if (!tip || !panel) return;
    if (this.tipSticky && !sticky && this.tipStickyEl && this.tipStickyEl !== segment) return;
    if (sticky) {
      this.tipSticky = true;
      this.tipStickyEl = segment;
    }
    const text = segment.dataset.tip || "";
    if (!text) return;
    tip.textContent = text;
    tip.hidden = false;
    const panelRect = panel.getBoundingClientRect();
    const rect = segment.getBoundingClientRect();
    const left = clamp(rect.left - panelRect.left + rect.width / 2, 76, Math.max(76, panelRect.width - 76));
    const top = rect.top - panelRect.top;
    tip.style.left = `${left}px`;
    tip.style.top = top > 50 ? `${top - 38}px` : `${rect.bottom - panelRect.top + 8}px`;
  }

  hideTip(force = false) {
    if (this.tipSticky && !force) return;
    const tip = this.shadowRoot.querySelector("#usage-tip");
    if (tip) tip.hidden = true;
    if (force) {
      this.tipSticky = false;
      this.tipStickyEl = null;
    }
  }

  render() {
    if (!this.window) { this.renderSkeleton(); return; }
    this.tipSticky = false;
    this.tipStickyEl = null;
    const axis = ["00:00", "06:00", "12:00", "18:00", "24:00"].map((time) => `<span>${time}</span>`).join("");
    const nowTime = this.window.today ? Date.now() : null;
    const nowPct = this.nowPct = nowTime === null ? null : clamp((nowTime - this.window.start) / (this.window.end - this.window.start) * 100, 0, 100);
    const nowAlign = nowPct === null ? "" : nowPct > 82 ? "translateX(-92%)" : nowPct < 18 ? "translateX(-8%)" : "translateX(-50%)";
    const axisNow = nowPct === null
      ? ""
      : `<i class="axis-now-tick" style="left:${nowPct.toFixed(3)}%"></i><span class="axis-now-label" style="left:${nowPct.toFixed(3)}%;transform:${nowAlign}">Now - ${esc(fmtClock(nowTime))}</span>`;
    const emptyDay = !this.window.today && !this.rows.some((row) => row.on?.length || row.active?.length || row.door?.length);
    const note = this.historyError
      ? (this.window.today ? "History is unavailable. Showing current states only." : "History is unavailable for this day.")
      : emptyDay
        ? "No recorded history for this day."
        : "Fridge and freezer have no power sensor; showing door activity only.";
    this.shell(`<section class="panel">
      <div class="head"><div><div class="eyebrow">Appliances / usage</div><h2>Usage timeline</h2><small>Daily activity</small></div><div class="day-nav"><button type="button" id="prev-day" aria-label="Previous day" title="Previous day">‹</button><button type="button" id="day-label" class="day-label" title="Back to today">${esc(this.dayLabel())}</button><button type="button" id="next-day" aria-label="Next day" title="Next day"${this.dayOffset === 0 ? " disabled" : ""}>›</button></div></div>
      ${this.window.today ? `<div class="now" id="now"><span class="now-label">In use now</span><span class="now-chips" id="now-chips">${this.chipsHtml()}</span></div>` : ""}
      <div class="axis${this.window.today ? " today" : ""}">${axis}${axisNow}</div>
      ${this.rows.map((row) => this.usageRow(row)).join("")}
      <div class="legend"><span><i class="on"></i>On</span><span><i class="active"></i>Active use</span><span><i class="door"></i>Door open</span></div>
      <p class="note${this.historyError ? " error" : ""}">${note}</p>
      <div class="usage-tip" id="usage-tip" role="status" hidden></div>
    </section>`);
    this.bindDayNav();
    this.bindSegments();
  }
}

if (!customElements.get("zee-appliance-usage")) customElements.define("zee-appliance-usage", ZeeApplianceUsage);
