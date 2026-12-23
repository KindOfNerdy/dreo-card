/*
 * Dreo Card
 * Lovelace card for Dreo fans and air circulators connected through one of the
 * two Dreo integrations (dreo-team/hass-dreoverse or JeffSteinbok/hass-dreo):
 * power, speed, preset mode, oscillation, light, timer and settings. Fans that
 * can aim get their range on two scales, seen from above and from the side, set
 * by dragging. Finds the entities of the device by the end of their unique_id,
 * shows only what the model can do and takes colors and fonts only from the Home
 * Assistant theme.
 */

const CARD_VERSION = "0.1.0";

// Role → [domain, unique_id/entity_id endings, first match wins]. hass-dreoverse has
// one select for the oscillation mode, hass-dreo a switch per axis (swing_h, swing_v).
const ROLES = {
  mode: ["select", ["oscillation_direction"]],
  left: ["number", ["fan_oscrange_left", "fan_osc_range_left", "fan_oscrange_horizontal_left", "fan_osc_range_horizontal_left", "horizontal_oscillation_angle_left", "horizontal_osc_angle_left"]],
  right: ["number", ["fan_oscrange_right", "fan_osc_range_right", "fan_oscrange_horizontal_right", "fan_osc_range_horizontal_right", "horizontal_oscillation_angle_right", "horizontal_osc_angle_right"]],
  up: ["number", ["fan_oscrange_up", "fan_osc_range_up", "fan_oscrange_vertical_up", "fan_osc_range_vertical_up", "vertical_oscillation_angle_top", "vertical_osc_angle_top"]],
  down: ["number", ["fan_oscrange_down", "fan_osc_range_down", "fan_oscrange_vertical_down", "fan_osc_range_vertical_down", "vertical_oscillation_angle_bottom", "vertical_osc_angle_bottom"]],
  angle_h: ["number", ["fan_angle_horizontal", "horizontal_angle"]],
  angle_v: ["number", ["fan_angle_vertical", "vertical_angle"]],
  light: ["light", ["rgb_light", "light"]],
  tempo: ["select", ["rgb_speed"]],
  swing_h: ["switch", ["horizontally_oscillating", "horizontal_oscillation"]],
  swing_v: ["switch", ["vertically_oscillating", "vertical_oscillation"]],
  timer_on: ["number", ["timer_on"]],
  timer_off: ["number", ["timer_off"]],
};

// Switches with a translated name; any other switch of the device shows its own name.
const SWITCHES = {
  lock: ["childlock_switch", "child_lock"],
  display: ["led_switch", "display_auto_off"],
  screen: ["display_light"],
  sound: ["mute_switch", "panel_sound"],
};

// The two scales. `lo`/`hi` are the limits of the range, `angle` the fixed
// direction; `draw` turns a device angle into a drawing angle (0 = right,
// 90 = up), both run the same way. `min`/`max` stand in until the
// entities tell how far the model goes. The devices call left and right as seen
// from the front, so from above the fan blows down, towards the viewer.
const AXES = {
  h: { lo: "left", hi: "right", angle: "angle_h", min: -60, max: 60, cx: 150, cy: 20, r: 122, view: "0 4 300 176", draw: (d) => 270 + d },
  v: { lo: "down", hi: "up", angle: "angle_v", min: -30, max: 90, cx: 84, cy: 156, r: 116, view: "46 0 200 238", draw: (d) => d },
};
const AXIS_OF = {};
for (const [name, a] of Object.entries(AXES)) for (const role of [a.lo, a.hi, a.angle]) AXIS_OF[role] = name;

// Parts that can be hidden in the config.
const PARTS = ["head", "name", "power", "speed", "preset", "modes", "scales", "light", "timer", "settings"];

// Sections that fold, and those open at first unless the config says otherwise.
const FOLDS = ["angles", "timer", "settings"];
const OPEN = ["angles"];

// Bits of supported_features of a fan entity.
const CAN = { speed: 1, swing: 2, preset: 8 };

// What can be set only while the light is on.
const LIGHT = ["bright", "hue", "effect", "tempo"];
const WHITE_BELOW = 15; // percent of saturation up to which a color counts as white

const TIMES = [0, 60, 120, 240, 480]; // minutes to choose from for the timer

// Speeds per model. The integration reports a percentage_step of 1 whatever the
// model has, so they are taken from its list of supported devices.
const SPEEDS = {
  "DR-HAF001S": 4, "DR-HAF003S": 8, "DR-HAF004S": 9, "DR-HCF003S": 12, "DR-HPF001S": 8, "DR-HPF002S": 8,
  "DR-HPF004S": 9, "DR-HPF005S": 10, "DR-HPF007S": 10, "DR-HPF008S": 9, "DR-HPF010S": 8,
};

const PRESET_ICONS = { normal: "fan", natural: "leaf", sleep: "weather-night", auto: "fan-auto", turbo: "weather-windy", custom: "tune" };

// Used while an entity does not tell its limits.
const BOUNDS = { left: [-60, 30], right: [-30, 60], up: [0, 90], down: [-30, 60], angle_h: [-60, 60], angle_v: [-30, 90] };
const STEP = 5;
const MIN_SPAN = 30; // the fan needs this much between two limits

// Oscillation modes are spelled "both" or "Both" depending on the model.
const MODES = { fixed: [], horizontal: ["h"], vertical: ["v"], both: ["h", "v"] };

const OFF = ["unavailable", "unknown", undefined, null, ""];
const R0 = 34; // inner radius of the scales

// Both integrations write an angle together with the others they know at that
// moment, so a second write too early would undo the first. hass-dreo shows a new
// angle once the fan reports it. hass-dreoverse shows it at once and writes it in the
// background: there it takes a pause between two writes, and a value only counts as
// taken when it is still there after the next poll (15 s).
const GAP_MS = 3000;
const RESEND_MS = 6000;
const CONFIRM_MS = 16000;
const MAX_TRIES = 2;
const KEY_WAIT_MS = 700; // several arrow keys become one write
const SLIDE_PX = 6; // a finger has to move this far sideways to slide instead of scroll
const ERROR_MS = 30000; // how long a message stays

const TEXT = {
  en: {
    name: "Fan",
    no_device: "No Dreo fan found.",
    from_above: "From above",
    from_side: "From the side",
    m_fixed: "Fixed",
    m_horizontal: "Horizontal",
    m_vertical: "Vertical",
    m_both: "Both",
    modes: "Oscillation",
    s_off: "Fixed",
    s_on: "Oscillate",
    power: "Power",
    speed: "Speed",
    speed_of: "{n} of {max}",
    preset: "Mode",
    p_normal: "Normal",
    p_natural: "Natural",
    p_sleep: "Sleep",
    p_auto: "Auto",
    p_turbo: "Turbo",
    p_custom: "Custom",
    left: "left",
    right: "right",
    up: "up",
    down: "down",
    mid_h: "center",
    mid_v: "level",
    direction: "Direction",
    on: "On",
    off: "Off",
    offline: "Not reachable",
    level: "Speed {n}",
    fixed: "fixed",
    swings: "oscillating",
    swings_h: "oscillating {h}° horizontally",
    swings_v: "oscillating {v}° vertically",
    swings_hv: "oscillating {h}°\u00a0×\u00a0{v}°",
    limit_left: "Left limit",
    limit_right: "Right limit",
    limit_up: "Upper limit",
    limit_down: "Lower limit",
    limit_angle_h: "Horizontal direction",
    limit_angle_v: "Vertical direction",
    not_taken: "The fan did not take the change.",
    error: "Failed: {msg}",
    ed_name: "Name",
    ed_device_id: "Device",
    ed_hide: "Hide",
    ed_speeds: "Number of speeds (only if detected wrong)",
    ed_hide_name: "Name",
    ed_hide_power: "Power button",
    ed_hide_speed: "Speed",
    ed_hide_preset: "Mode",
    ed_hide_modes: "Oscillation",
    ed_hide_scales: "Angles",
    ed_angles: "Show angles as",
    ed_angles_scale: "Graphic",
    ed_angles_slider: "Slider",
    light: "Light",
    settings: "Settings",
    bright: "Brightness",
    hue: "Color",
    white: "White",
    effect: "Effect",
    e_constant: "Constant",
    e_circle: "Circle",
    e_breath: "Breathe",
    tempo: "Effect speed",
    t_low: "Slow",
    t_medium: "Medium",
    t_high: "Fast",
    w_lock: "Child lock",
    w_display: "Display turns off by itself",
    w_sound: "Button sounds",
    w_screen: "Display",
    timer: "Timer",
    timer_none: "Off",
    timer_after_on: "on after {t}",
    timer_after_off: "off after {t}",
    timer_label_on: "Turn on after",
    timer_label_off: "Turn off after",
    ed_open: "Open at first",
    ed_hide_head: "Header with status",
    ed_hide_light: "Light",
    ed_hide_timer: "Timer",
    ed_hide_settings: "Settings",
    angles: "Angles",
  },
  de: {
    name: "Ventilator",
    no_device: "Kein Dreo-Ventilator gefunden.",
    from_above: "Von oben",
    from_side: "Von der Seite",
    m_fixed: "Fest",
    m_horizontal: "Horizontal",
    m_vertical: "Vertikal",
    m_both: "Beide",
    modes: "Schwenken",
    s_off: "Fest",
    s_on: "Schwenken",
    power: "Ein/Aus",
    speed: "Geschwindigkeit",
    speed_of: "{n} von {max}",
    preset: "Betriebsart",
    p_normal: "Normal",
    p_natural: "Natürlich",
    p_sleep: "Schlaf",
    p_auto: "Auto",
    p_turbo: "Turbo",
    p_custom: "Eigene",
    left: "links",
    right: "rechts",
    up: "oben",
    down: "unten",
    mid_h: "Mitte",
    mid_v: "waagerecht",
    direction: "Richtung",
    on: "An",
    off: "Aus",
    offline: "Nicht erreichbar",
    level: "Stufe {n}",
    fixed: "fest",
    swings: "schwenkt",
    swings_h: "schwenkt {h}° horizontal",
    swings_v: "schwenkt {v}° vertikal",
    swings_hv: "schwenkt {h}°\u00a0×\u00a0{v}°",
    limit_left: "Linke Grenze",
    limit_right: "Rechte Grenze",
    limit_up: "Obere Grenze",
    limit_down: "Untere Grenze",
    limit_angle_h: "Richtung horizontal",
    limit_angle_v: "Richtung vertikal",
    not_taken: "Der Lüfter hat die Änderung nicht übernommen.",
    error: "Fehlgeschlagen: {msg}",
    ed_name: "Name",
    ed_device_id: "Gerät",
    ed_hide: "Ausblenden",
    ed_speeds: "Anzahl Geschwindigkeitsstufen (nur falls falsch erkannt)",
    ed_hide_name: "Name",
    ed_hide_power: "Ein/Aus-Knopf",
    ed_hide_speed: "Geschwindigkeit",
    ed_hide_preset: "Betriebsart",
    ed_hide_modes: "Schwenken",
    ed_hide_scales: "Winkel",
    ed_angles: "Winkel anzeigen als",
    ed_angles_scale: "Grafik",
    ed_angles_slider: "Regler",
    light: "Licht",
    settings: "Einstellungen",
    bright: "Helligkeit",
    hue: "Farbe",
    white: "Weiß",
    effect: "Effekt",
    e_constant: "Konstant",
    e_circle: "Kreis",
    e_breath: "Atmen",
    tempo: "Effekt-Tempo",
    t_low: "Langsam",
    t_medium: "Mittel",
    t_high: "Schnell",
    w_lock: "Kindersicherung",
    w_display: "Display schaltet sich ab",
    w_sound: "Tastentöne",
    w_screen: "Display",
    timer: "Timer",
    timer_none: "Aus",
    timer_after_on: "an nach {t}",
    timer_after_off: "aus nach {t}",
    timer_label_on: "Einschalten nach",
    timer_label_off: "Ausschalten nach",
    ed_open: "Anfangs aufgeklappt",
    ed_hide_head: "Kopf mit Status",
    ed_hide_light: "Licht",
    ed_hide_timer: "Timer",
    ed_hide_settings: "Einstellungen",
    angles: "Winkel",
  },
};

function uiText(key) {
  const lang = (document.querySelector("home-assistant")?.hass?.language || navigator.language || "en").split("-")[0];
  return (TEXT[lang] || TEXT.en)[key] || TEXT.en[key] || key;
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// "…_oscillation direction" → "…_oscillation_direction"
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_");

// [r, g, b] ↔ hue in degrees, "white" for a color without one
const toHue = ([r, g, b]) => {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!max || (d / max) * 100 < WHITE_BELOW) return "white";
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(h * 60) % 360;
};
const toRgb = (hue) => {
  if (hue === "white") return [255, 255, 255];
  const f = (n) => Math.round(255 * Math.min(1, Math.max(0, Math.abs(((hue / 60 + n) % 6) - 3) - 1)));
  return [f(0), f(4), f(2)];
};

// ---- drawing helpers ---------------------------------------------------------

const point = (a, r, deg) => {
  const rad = (deg * Math.PI) / 180;
  return [a.cx + r * Math.cos(rad), a.cy - r * Math.sin(rad)];
};
const xy = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

// from/to are drawing angles, from < to
const arcPath = (a, r, from, to) => `M${xy(point(a, r, to))} A${r},${r} 0 0 1 ${xy(point(a, r, from))}`;
const sectorPath = (a, from, to) =>
  `${arcPath(a, a.r, from, to)} L${xy(point(a, R0, from))} A${R0},${R0} 0 0 0 ${xy(point(a, R0, to))} Z`;

class DreoCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sig = null;
    this._error = "";
    this._uids = null; // entity_id → unique_id, once read from the registry
    this._registry = null; // hass.entities the unique_ids were read for
    this._pending = {}; // role → { value, ready, sent, tries }: changes on their way to the fan
    this._calls = {}; // power, speed, preset, swing → { value, … }: calls to the fan entity on their way
    this._drag = null; // { role, value, … } while a handle or the speed is being dragged
    this._lastSent = 0;

    const root = this.shadowRoot;
    root.addEventListener("click", (e) => {
      const { mode, power, fold, switch: name, to, ...rest } = e.target.closest("button")?.dataset || {};
      if (fold) {
        this._open[fold] = !this._open[fold];
        this._refresh();
      } else if (mode) this._chooseMode(mode);
      else if (power) this._choose("power", power);
      else if (name) this._choose(name, to);
      else if (rest.timer) this._choose(this._timerRole, Number(rest.timer));
      else for (const role of ["preset", "swing", "effect", "tempo", "hue"]) if (rest[role]) this._choose(role, rest[role]);
    });
    // A drag on a handle belongs to the card alone: the page must not scroll and
    // a pop-up around the card must not take it as its swipe to close.
    root.addEventListener(
      "touchstart",
      (e) => {
        const handle = e.target.closest("[data-role]");
        if (!handle && !e.target.closest("[data-slide]")) return;
        e.stopPropagation();
        // the sliders lie across, so the page may still scroll from there
        if (handle && e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
    root.addEventListener("pointerdown", (e) => this._dragStart(e));
    root.addEventListener("pointermove", (e) => this._dragMove(e));
    root.addEventListener("pointerup", (e) => this._dragEnd(e, true));
    root.addEventListener("pointercancel", (e) => this._dragEnd(e, false));
    root.addEventListener("keydown", (e) => this._key(e));
  }

  // ---- Lovelace API ----------------------------------------------------------

  static getConfigForm() {
    return {
      schema: [
        { name: "device_id", selector: { device: { filter: { integration: "dreo" }, entity: { domain: "fan" } } } },
        { name: "name", selector: { text: {} } },
        {
          name: "hide",
          selector: { select: { multiple: true, mode: "list", options: PARTS.map((p) => ({ value: p, label: uiText(`ed_hide_${p}`) })) } },
        },
        {
          name: "angles",
          selector: { select: { mode: "dropdown", options: ["scale", "slider"].map((v) => ({ value: v, label: uiText(`ed_angles_${v}`) })) } },
        },
        {
          name: "open",
          selector: { select: { multiple: true, mode: "list", options: FOLDS.map((f) => ({ value: f, label: uiText(f) })) } },
        },
        { name: "speeds", selector: { number: { min: 1, max: 100, mode: "box" } } },
      ],
      computeLabel: (schema) => uiText(`ed_${schema.name}`),
    };
  }

  // Written out, so that the editor shows what a new card starts with.
  static getStubConfig() {
    return { angles: "scale", open: [...OPEN] };
  }

  getCardSize() {
    return 9;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  setConfig(config) {
    if (this._config && this._config.device_id !== config.device_id) {
      // what was meant for one fan must not reach the other
      this._pending = {};
      this._calls = {};
      this._drag = null;
      this._error = "";
    }
    // folded or not is up to the user until the page is loaded again
    if (!this._config || String(this._config.open) !== String(config.open)) {
      this._open = Object.fromEntries(FOLDS.map((f) => [f, (config.open || OPEN).includes(f)]));
    }
    this._config = { ...config };
    this._sig = null;
    if (this._hass) this._update();
  }

  set hass(hass) {
    this._hass = hass;
    if (hass.entities !== this._registry) this._readUniqueIds();
    this._update();
  }

  disconnectedCallback() {
    // no pointerup comes any more; changes already made are still sent
    this._drag = null;
  }

  connectedCallback() {
    this._refresh();
  }

  _refresh() {
    this._sig = null;
    if (this._hass) this._update();
  }

  _t(key, vars = {}) {
    const lang = (this._hass?.language || "en").split("-")[0];
    const table = TEXT[lang] || TEXT.en;
    return (table[key] ?? TEXT.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  }

  // ---- discovery -------------------------------------------------------------
  // The unique_id keeps its ending even when an entity is renamed. The frontend
  // registry has no unique_id, so it is read over the websocket whenever the registry
  // changes; until then (or without access) the entity_id stands in.

  async _readUniqueIds() {
    this._registry = this._hass.entities;
    try {
      const ids = Object.entries(this._hass.entities || {})
        .filter(([, r]) => r.platform === "dreo")
        .map(([id]) => id);
      if (!ids.length) return;
      const res = await this._hass.callWS({ type: "config/entity_registry/get_entries", entity_ids: ids });
      const uids = { ...this._uids };
      for (const [id, e] of Object.entries(res || {})) if (e?.unique_id) uids[id] = slug(e.unique_id);
      this._uids = uids;
      this._refresh();
    } catch (_) {
      /* no access: entity_ids it is */
    }
  }

  _entitiesOf(devId, domain) {
    return Object.entries(this._hass.entities || {}).filter(([id, r]) => r.device_id === devId && id.startsWith(`${domain}.`));
  }

  _endsWith(id, end) {
    return (this._uids?.[id] || id.split(".")[1]).endsWith(`_${end}`);
  }

  _findRole(devId, domain, ends) {
    const mine = this._entitiesOf(devId, domain);
    if (!ends) return mine[0]?.[0];
    for (const end of ends) {
      const hit = mine.find(([id]) => this._endsWith(id, end));
      if (hit) return hit[0];
    }
    return undefined;
  }

  // The switches of a device: [entity_id, key of the translated name], the known ones first.
  _findSwitches(devId, except) {
    const keys = Object.keys(SWITCHES);
    return this._entitiesOf(devId, "switch")
      .filter(([id, r]) => !r.hidden && !except.includes(id))
      .map(([id]) => [id, keys.find((k) => SWITCHES[k].some((end) => this._endsWith(id, end)))])
      .sort(([, a], [, b]) => (a ? keys.indexOf(a) : keys.length) - (b ? keys.indexOf(b) : keys.length));
  }

  // Searched again only when the registry, the unique_ids or the config change,
  // not on every state update.
  _discover() {
    const key = [this._hass.entities, this._uids, this._config];
    if (this._discKey && key.every((k, i) => k === this._discKey[i])) return this._discFound;
    this._discKey = key;
    this._discFound = this._search();
    return this._discFound;
  }

  _search() {
    const hass = this._hass;
    const wanted = this._config.device_id;
    const ids = wanted
      ? [wanted]
      : [...new Set(Object.values(hass.entities || {}).filter((r) => r.platform === "dreo" && r.device_id).map((r) => r.device_id))];
    for (const id of ids) {
      const e = { fan: this._findRole(id, "fan") };
      for (const [role, [domain, ends]] of Object.entries(ROLES)) e[role] = this._findRole(id, domain, ends);
      if (!e.fan) continue;
      const d = hass.devices?.[id];
      return {
        id,
        model: d?.model,
        name: this._config.name || d?.name_by_user || d?.name || this._t("name"),
        e,
        // a mode made of two switches; without angles swinging on and off is all there is
        pair: !e.mode && !!e.swing_h && !!e.swing_v && !!(e.left || e.up),
        switches: this._findSwitches(id, [e.swing_h, e.swing_v]),
      };
    }
    return null;
  }

  // ---- values ----------------------------------------------------------------

  _st(role) {
    // a switch goes by its entity_id
    const id = role.startsWith("switch.") ? role : this._dev?.e[role];
    return id ? this._hass.states[id] : undefined;
  }

  // What Home Assistant reports, null while the entity has no value.
  _reported(role) {
    const fan = this._st("fan");
    if (role === "power") return OFF.includes(fan?.state) ? null : fan.state;
    if (role in CAN) {
      if (this._power !== "on") return null;
      const { percentage, preset_mode, oscillating } = fan.attributes;
      if (role === "speed") return percentage ? Math.ceil((percentage * this._speeds) / 100) : null;
      if (role === "swing") return oscillating == null ? null : oscillating ? "on" : "off";
      return preset_mode ?? null;
    }
    if (role === "mode" && this._dev?.pair) {
      const [h, v] = ["swing_h", "swing_v"].map((r) => this._st(r)?.state);
      if (OFF.includes(h) || OFF.includes(v)) return null;
      return Object.keys(MODES)[(h === "on" ? 1 : 0) + (v === "on" ? 2 : 0)];
    }
    const state = this._st(role)?.state;
    if (["bright", "hue", "effect"].includes(role)) return this._lightValue(role);
    if (OFF.includes(state)) return null;
    if (["mode", "light", "tempo"].includes(role) || role.startsWith("switch.")) return state;
    const n = Number(state);
    return Number.isFinite(n) ? n : null;
  }

  // Null while the light is off. It has no brightness while it breathes.
  _lightValue(role) {
    const light = this._st("light");
    if (light?.state !== "on") return null;
    const { brightness, rgb_color, effect } = light.attributes;
    if (role === "bright") return brightness == null ? null : Math.min(100, Math.max(1, Math.round((brightness / 255) * 100)));
    if (role === "hue") return rgb_color ? toHue(rgb_color) : null;
    return effect ?? null;
  }

  // What the card shows: the handle under the finger, a change on its way, else the reported value.
  _value(role) {
    if (this._drag?.role === role) return this._drag.value;
    return this._calls[role]?.value ?? this._pending[role]?.value ?? this._reported(role);
  }

  get _power() {
    const state = this._st("fan")?.state;
    return OFF.includes(state) ? "offline" : state === "off" ? "off" : "on";
  }

  _can(what) {
    return !!((this._st("fan")?.attributes.supported_features || 0) & CAN[what]);
  }

  _shows(part) {
    return !(this._config.hide || []).includes(part);
  }

  // Number of speeds; 100 (a plain percentage) for a model that is not known.
  get _speeds() {
    const step = Number(this._st("fan")?.attributes.percentage_step);
    return Number(this._config.speeds) || SPEEDS[this._dev?.model] || (step > 1 ? Math.round(100 / step) : 100);
  }

  // The axis with the limits of this model.
  _axis(name) {
    const a = AXES[name];
    const ends = (key, roles, pick) => {
      const all = roles.map((r) => Number(this._st(r)?.attributes?.[key])).filter(Number.isFinite);
      return all.length ? pick(...all) : a[key];
    };
    return { ...a, min: ends("min", [a.lo, a.angle], Math.min), max: ends("max", [a.hi, a.angle], Math.max) };
  }

  // [min, max] a handle may take, next to its opposite limit.
  _range(role) {
    const attr = this._st(role)?.attributes || {};
    let [min, max] = [attr.min ?? BOUNDS[role][0], attr.max ?? BOUNDS[role][1]].map(Number);
    const a = AXES[AXIS_OF[role]];
    if (role === a.lo && this._value(a.hi) != null) max = Math.min(max, this._value(a.hi) - MIN_SPAN);
    if (role === a.hi && this._value(a.lo) != null) min = Math.max(min, this._value(a.lo) + MIN_SPAN);
    return [min, max];
  }

  _fit(role, raw) {
    const step = Number(this._st(role)?.attributes?.step) || STEP;
    const [min, max] = this._range(role);
    // + 0 turns -0 into 0
    return Math.min(max, Math.max(min, Math.round(raw / step) * step)) + 0;
  }

  // What one scale shows: { kind: "range", lo, hi } while it swings, { kind: "ray", at }
  // for a fixed direction, "still" when the other axis swings alone and the fan does
  // not tell where this one points, "none" without values (off, not reachable).
  _view(name) {
    const a = AXES[name];
    if (this._power !== "on") return { kind: "none" };
    const lo = this._value(a.lo);
    const hi = this._value(a.hi);
    const at = this._value(a.angle);
    const mode = this._value("mode");
    if (mode == null) return { kind: "none" };
    // a mode this card does not know: go by what has values
    const swings = MODES[mode.toLowerCase()]?.includes(name) ?? lo != null;
    if (swings) return lo != null && hi != null ? { kind: "range", lo, hi } : { kind: "none" };
    const other = !!MODES[mode.toLowerCase()]?.length;
    // hass-dreo tells the fixed direction all the time, it only counts when nothing swings
    if (at != null && !(this._dev.pair && other)) return { kind: "ray", at };
    return { kind: other ? "still" : "none" };
  }

  // ---- dragging --------------------------------------------------------------

  // Drawing angle of the pointer around the center of its scale, null too close to it.
  _pointerAngle(e, name) {
    const track = this.shadowRoot.querySelector(`.track[data-axis="${name}"]`);
    if (track) {
      const { min, max } = this._axis(name);
      const box = track.getBoundingClientRect();
      // not far beyond the ends: _dragMove takes a jump of more than half a turn for the other way round
      const part = Math.min(1.2, Math.max(-0.2, (e.clientX - box.left) / box.width));
      return min + part * (max - min);
    }
    const svg = this.shadowRoot.querySelector(`svg[data-axis="${name}"]`);
    const m = svg?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const dx = p.x - AXES[name].cx;
    const dy = AXES[name].cy - p.y;
    return Math.hypot(dx, dy) < 12 ? null : (Math.atan2(dy, dx) * 180) / Math.PI;
  }

  // [min, max, step] of the bars set by sliding across.
  _slideRange(role) {
    return { speed: [1, this._speeds, 1], bright: [5, 100, 5], hue: [0, 359, 1] }[role];
  }

  // The value under the pointer.
  _slideAt(e, bar) {
    const role = bar.dataset.slide;
    const [min, max, step] = this._slideRange(role);
    const box = bar.getBoundingClientRect();
    const raw = ((e.clientX - box.left) / box.width) * max;
    // a block of the speed counts as a whole
    return Math.min(max, Math.max(min, role === "speed" ? Math.ceil(raw) : Math.round(raw / step) * step));
  }

  _dragStart(e) {
    const bar = e.target.closest?.("[data-slide]");
    if (bar) {
      const role = bar.dataset.slide;
      if (this._drag || (role === "speed" && this._calls.power) || (e.pointerType === "mouse" && e.button !== 0)) return;
      bar.setPointerCapture?.(e.pointerId);
      const start = this._value(role);
      this._drag = { role, bar, id: e.pointerId, start, value: start, x: e.clientX, moving: false };
      this._error = "";
      return;
    }
    const handle = e.target.closest?.("[data-role]");
    if (!handle || this._drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    const { role } = handle.dataset;
    const value = this._value(role);
    if (value == null) return;
    const axis = AXIS_OF[role];
    handle.setPointerCapture?.(e.pointerId);
    handle.classList.add("drag");
    // the angle is followed step by step, so passing behind the fan does not make the handle jump to the other end
    this._drag = { role, axis, id: e.pointerId, start: value, value, turned: 0, last: this._pointerAngle(e, axis) };
    this._error = "";
  }

  _dragMove(e) {
    const d = this._drag;
    if (!d || e.pointerId !== d.id) return;
    if (d.bar) {
      if (!d.moving && Math.abs(e.clientX - d.x) < SLIDE_PX) return;
      d.moving = true;
      d.value = this._slideAt(e, d.bar);
      this._paintSlides();
      return;
    }
    const angle = this._pointerAngle(e, d.axis);
    if (angle == null) return;
    if (d.last != null) d.turned += (((angle - d.last) % 360) + 540) % 360 - 180;
    d.last = angle;
    const value = this._fit(d.role, d.start + d.turned);
    if (value === d.value) return;
    d.value = value;
    this._paint(d.axis);
  }

  _dragEnd(e, commit) {
    const d = this._drag;
    if (!d || e.pointerId !== d.id) return;
    this._drag = null;
    if (commit && d.bar) this._choose(d.role, d.moving ? d.value : this._slideAt(e, d.bar));
    else if (commit && d.value !== d.start) this._change(d.role, d.value);
    else this._refresh();
  }

  _key(e) {
    const role = e.target.closest?.("[data-role]")?.dataset.role || e.target.closest?.("[data-slide]")?.dataset.slide;
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 3, PageDown: -3, Home: -Infinity, End: Infinity }[e.key];
    if (!role || !dir || this._drag || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const now = this._value(role);
    const bar = this._slideRange(role);
    if (bar) {
      const [min, max, step] = bar;
      const by = role === "hue" ? 10 : step;
      this._choose(role, Math.min(max, Math.max(min, (Number(now) || 0) + dir * by)), KEY_WAIT_MS);
      return;
    }
    if (now == null) return;
    const step = Number(this._st(role)?.attributes?.step) || STEP;
    const [min, max] = this._range(role);
    const value = this._fit(role, Math.min(max, Math.max(min, now + dir * step)));
    if (value !== now) this._change(role, value, KEY_WAIT_MS);
  }

  _chooseMode(option) {
    if (this._power !== "on" || this._calls.power || option === this._value("mode")) return;
    this._change("mode", option);
  }

  _choose(role, value, wait = 0) {
    if (this._power === "offline" || value === this._value(role)) return this._refresh();
    // everything else would switch a fan or a light on that is off
    if (role in CAN && (this._power !== "on" || this._calls.power)) return this._refresh();
    if (LIGHT.includes(role) && (this._reported("light") !== "on" || this._calls.light)) return this._refresh();
    // the integration answers a brightness in this effect with a repair issue
    const breath = role === "effect" && this._isBreath(value);
    if (role === "bright" && this._isBreath(this._value("effect"))) return this._refresh();
    if (role === "power") this._pending = {};
    // nothing that still waits may switch it on again
    const drop = { power: [...Object.keys(CAN), "timer_on", "timer_off"], light: LIGHT }[role] || (breath ? ["bright"] : []);
    for (const r of drop) delete this._calls[r];
    this._call(role, value, wait);
  }

  // ---- calls to the fan, the light and the switches --------------------------
  // Unlike the angles these are done only when the cloud has them. They go out one
  // after the other, so that what was tapped last also arrives last; of several
  // values for the same thing only the latest is sent. The value stays on the card
  // until the device reports it.

  async _call(role, value, wait) {
    const running = this._calls[role];
    if (running && !running.done) {
      running.value = value;
      running.ready = Date.now() + wait;
      return this._refresh();
    }
    for (const [other, c] of Object.entries(this._calls)) if (c.done) delete this._calls[other];
    const call = (this._calls[role] = { value, ready: Date.now() + wait });
    const mine = () => this._calls[role] === call;
    const before = this._reported(role);
    const target = this._target(role);
    this._error = "";
    this._refresh();
    try {
      let sent;
      while (mine() && sent !== call.value) {
        const left = call.ready - Date.now();
        if (left > 0) {
          await sleep(left);
          continue;
        }
        if (this._sending) {
          await this._sending;
          continue;
        }
        sent = call.value;
        const [service, data] = this._service(role, sent);
        const run = this._hass.callService(target.split(".")[0], service, { entity_id: target, ...data });
        this._sending = run.then(() => {}, () => {}).then(() => (this._sending = null));
        await run;
      }
      call.done = true;
      this._update();
      const taken = () => {
        const now = this._reported(role);
        if (now === call.value) return true;
        // the device knows only some levels of brightness, so any change will do
        if (role === "bright") return now !== before;
        // the minutes may already be running
        if (role.startsWith("timer")) return call.value > 0 && now > 0 && now <= call.value && now !== before;
        return role === "hue" && Math.abs(((now - call.value + 540) % 360) - 180) <= 5;
      };
      for (let t = 0; t < CONFIRM_MS && mine() && !taken(); t += 250) await sleep(250);
      // off the page, or off in the meantime, the card cannot tell
      const known = role in CAN ? this._power === "on" : this._reported(role) != null;
      const visible = this.isConnected && known && role !== "bright";
      if (mine() && visible && !taken()) this._fail(this._t("not_taken"));
    } catch (err) {
      if (mine()) this._fail(this._t("error", { msg: err?.message || err }));
    }
    if (mine()) delete this._calls[role];
    this._update();
  }

  _target(role) {
    if (role.startsWith("switch.")) return role;
    if (role === "tempo" || role.startsWith("timer")) return this._dev.e[role];
    return role === "light" || LIGHT.includes(role) ? this._dev.e.light : this._dev.e.fan;
  }

  _service(role, value) {
    if (role === "light" || role.startsWith("switch.")) return [`turn_${value}`, {}];
    // rounded up: the integration rounds down to the next level
    if (role === "bright") return ["turn_on", { brightness: Math.ceil((value * 255) / 100) }];
    if (role === "hue") return ["turn_on", { rgb_color: toRgb(value) }];
    if (role === "effect") return ["turn_on", { effect: value }];
    if (role === "tempo") return ["select_option", { option: value }];
    if (role.startsWith("timer")) return ["set_value", { value }];
    if (role === "power") return [value === "on" ? "turn_on" : "turn_off", {}];
    if (role === "preset") return ["set_preset_mode", { preset_mode: value }];
    if (role === "swing") return ["oscillate", { oscillating: value === "on" }];
    // rounded down: the integration rounds up to the next speed
    return ["set_percentage", { percentage: Math.max(1, Math.floor((value * 100) / this._speeds)) }];
  }

  // ---- sending ---------------------------------------------------------------

  _change(role, value, wait = 0) {
    this._error = "";
    this._pending[role] = { value, ready: Date.now() + wait, sent: 0, tries: 0 };
    this._refresh();
    this._pump();
  }

  // Sends the pending changes one after the other and watches them until the fan has them.
  async _pump() {
    if (this._pumping) return;
    this._pumping = true;
    try {
      while (Object.keys(this._pending).length) {
        const role = this._nextRole();
        if (role) await this._send(role);
        else {
          await sleep(250);
          this._settle();
        }
        // draws only what changed: a full redraw on every round would swallow taps
        this._update();
      }
    } finally {
      this._pumping = false;
    }
  }

  // Angles first, a new mode last: it takes the entities of the old mode away.
  _nextRole() {
    const now = Date.now();
    const fresh = this._sync();
    for (const [role, p] of Object.entries(this._pending)) {
      // switched off in the meantime: choosing a mode would switch the fan on again
      const gone = this._power !== "on" || this._reported(role) == null || (role === "mode" && !fresh);
      if (!p.sent && gone) delete this._pending[role];
    }
    const open = Object.entries(this._pending).filter(([, p]) => !p.sent);
    const angles = open.filter(([role]) => role !== "mode");
    const ready = angles.filter(([, p]) => p.ready <= now).map(([role]) => role);
    // The integration pushes a limit away when it comes too close to the opposite one
    // it knows. If both change, one of the two orders always keeps the distance.
    const free = ready.find((role) => {
      const a = AXES[AXIS_OF[role]];
      if (role === a.angle) return true;
      const other = role === a.lo ? a.hi : a.lo;
      const p = this._pending[other];
      const there = p?.sent ? p.value : this._reported(other);
      const { value } = this._pending[role];
      return there == null || (role === a.lo ? there - value : value - there) >= MIN_SPAN;
    });
    if (free) return free;
    if (ready.length && ready.length === angles.length) return ready[0];
    return angles.length ? undefined : open[0]?.[0];
  }

  // Off the page (pop-up closed) the card gets no updates any more.
  _sync() {
    const fresh = this.isConnected ? this._hass : document.querySelector("home-assistant")?.hass;
    if (fresh) this._hass = fresh;
    return !!fresh;
  }

  // Waits until `test` holds, but not longer than `ms`.
  async _until(test, ms) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
      this._sync();
      if (test()) return true;
    }
    return false;
  }

  async _send(role) {
    const p = this._pending[role];
    const { e, pair } = this._dev;
    p.sent = this._lastSent = Date.now();
    p.tries += 1;
    try {
      if (role === "mode" && pair) await this._sendPair(p, e);
      else if (role === "mode") await this._hass.callService("select", "select_option", { entity_id: e.mode, option: p.value });
      else {
        await this._hass.callService("number", "set_value", { entity_id: e[role], value: p.value });
        if (pair) await this._until(() => this._reported(role) === p.value, GAP_MS);
        else await sleep(GAP_MS);
      }
    } catch (err) {
      this._fail(this._t("error", { msg: err?.message || err }));
      if (this._pending[role] === p) delete this._pending[role];
    }
  }

  // The mode as two switches. The integration works out the second from what the fan
  // last reported, so the first has to be back before. Switching on comes first: the
  // fan does not stop in between.
  async _sendPair(p, e) {
    const steps = ["h", "v"].map((axis) => [e[`swing_${axis}`], MODES[p.value].includes(axis) ? "on" : "off"]);
    for (const [id, want] of steps.sort(([, a], [, b]) => (a === b ? 0 : a === "on" ? -1 : 1))) {
      const there = () => this._hass.states[id]?.state === want;
      if (there()) continue;
      await this._hass.callService("switch", `turn_${want}`, { entity_id: id });
      if (!(await this._until(there, RESEND_MS))) return;
      // changed again or switched off in the meantime
      if (this._pending.mode !== p || this._power !== "on") return;
    }
  }

  _fail(msg) {
    this._error = msg;
    clearTimeout(this._errorTimer);
    this._errorTimer = setTimeout(() => {
      this._error = "";
      this._update();
    }, ERROR_MS);
  }

  _settle() {
    const now = Date.now();
    for (const [role, p] of Object.entries(this._pending)) {
      if (!p.sent) continue;
      const reported = this._reported(role);
      const age = now - p.sent;
      let over = false;
      // taken off the page (pop-up closed) or without a value: nothing left to watch
      if (!this.isConnected || (role !== "mode" && reported == null) || this._power !== "on") over = true;
      else if (reported === p.value) over = role === "mode" || this._dev.pair || now - this._lastSent >= CONFIRM_MS;
      else if (role !== "mode" && age >= RESEND_MS && p.tries < MAX_TRIES) p.sent = 0;
      else if (age >= CONFIRM_MS) {
        this._fail(this._t("not_taken"));
        over = true;
      }
      if (over) delete this._pending[role];
    }
  }

  // Not yet written, or written just now.
  _waiting(role) {
    if (this._calls[role]) return !this._calls[role].done;
    const p = this._pending[role];
    return !!p && (!p.sent || (role === "mode" || this._dev.pair ? this._reported(role) !== p.value : Date.now() - p.sent < GAP_MS));
  }

  // ---- rendering -------------------------------------------------------------

  _update() {
    if (!this._config || this._drag) return;
    const hass = this._hass;
    const dev = this._discover();
    this._dev = dev;
    const sig = JSON.stringify([
      dev && Object.values(dev.e).map((id) => id && [hass.states[id]?.state, hass.states[id]?.attributes?.options]),
      dev && ["percentage", "preset_mode", "preset_modes", "oscillating", "supported_features", "temperature"].map((k) => this._st("fan")?.attributes[k]),
      dev && ["brightness", "rgb_color", "effect", "effect_list", "supported_color_modes"].map((k) => this._st("light")?.attributes[k]),
      dev?.switches.map(([id]) => [id, hass.states[id]?.state]),
      Object.entries(this._calls).map(([role, c]) => [role, c.value, !!c.done]),
      dev?.name,
      Object.entries(this._pending).map(([role, p]) => [role, p.value, this._waiting(role)]),
      this._error,
      this._config,
      hass.language,
    ]);
    if (sig === this._sig) return;
    this._sig = sig;

    const css = `<style>${this._css()}</style>`;
    if (!dev) {
      this.shadowRoot.innerHTML = `${css}<ha-card><div class="note">${esc(this._t("no_device"))}</div></ha-card>`;
      return;
    }
    // keyboard users keep their place
    const focus = this.shadowRoot.activeElement?.dataset;
    const power = this._power;
    const on = power === "on";
    const err = this._error ? `<div class="msg" role="alert">${esc(this._error)}</div>` : "";
    // a fan that is off has no values and must not be switched on by a stray tap
    const axes = on && this._shows("scales") ? this._axes() : [];
    const draw = (axis) => (this._config.angles === "slider" ? this._slider(axis) : this._dial(axis));
    const angles = axes.length
      ? this._fold("angles", () => `<div class="axes ${axes.length > 1 ? "two" : ""}">${axes.map(draw).join("")}</div>`)
      : "";
    const parts = [
      on ? this._speed() + this._presets() + this._modes() : "",
      angles,
      power === "offline" ? "" : this._light() + this._timer() + this._settings(),
    ].join("");
    const head = this._shows("head") || !parts ? this._head(power) : "";
    this.shadowRoot.innerHTML = `${css}<ha-card>${head}${err}${parts}</ha-card>`;
    this._paintSlides();
    if (this._open.angles) for (const axis of axes) this._paint(axis);
    for (const key of ["role", "slide", "mode", "preset", "swing", "power", "fold", "switch", "effect", "tempo", "hue", "timer"]) {
      if (!focus?.[key]) continue;
      const all = [...this.shadowRoot.querySelectorAll(`[data-${key}]`)];
      (key === "power" ? all[0] : all.find((el) => el.dataset[key] === focus[key]))?.focus({ preventScroll: true });
    }
  }

  // Like the other cards of this family: picture, small name, large state, details.
  _head(power) {
    const warm = this._temperature();
    const name =
      this._shows("name") || warm
        ? `<div class="name">${this._shows("name") ? `<span>${esc(this._dev.name)}</span>` : ""}${warm ? `<i>${esc(warm)}</i>` : ""}</div>`
        : "";
    const on = this._value("power") === "on";
    const btn =
      this._shows("power") && power !== "offline"
        ? `<button class="power ${on ? "on" : ""} ${this._waiting("power") ? "wait" : ""}" data-power="${on ? "off" : "on"}" aria-pressed="${on}"
            aria-label="${esc(this._t("power"))}"><ha-icon icon="mdi:power"></ha-icon></button>`
        : "";
    return `<div class="head"><div class="dicon ${power}"><ha-icon icon="mdi:${power === "on" ? "fan" : "fan-off"}"></ha-icon></div>
      <div class="text">${name}<div class="status">${esc(this._status())}</div><div class="sub">${esc(this._detail())}</div></div>${btn}</div>`;
  }

  // The large line: the speed, or that the fan is off.
  _status() {
    if (this._power !== "on") return this._t(this._power);
    const now = this._value("speed");
    if (!now) return this._t("on");
    return this._speeds === 100 ? `${now} %` : this._t("level", { n: now });
  }

  // The line below: preset mode and how the fan swings.
  _detail() {
    if (this._power !== "on") return "";
    const span = {};
    for (const name of Object.keys(AXES)) {
      const view = this._view(name);
      if (view.kind === "range") span[name] = view.hi - view.lo;
    }
    const mode = this._value("mode") ?? { on: "swings", off: "fixed" }[this._value("swing")];
    const key = Object.keys(span).join("");
    const swing = key ? this._t(`swings_${key}`, span) : mode === "swings" || mode?.toLowerCase() === "fixed" ? this._t(mode.toLowerCase()) : "";
    const preset = this._value("preset");
    return [preset && this._presetName(preset), swing].filter(Boolean).join(" · ");
  }

  // What the fan measures, if it does.
  _temperature() {
    if (this._power === "offline") return "";
    const t = this._st("fan")?.attributes.temperature;
    if (typeof t !== "number") return "";
    return `${t.toLocaleString(this._hass.language, { maximumFractionDigits: 1 })}\u00a0${this._hass.config?.unit_system?.temperature || "°C"}`;
  }

  // While dragging, the head follows without a redraw.
  _paintHead() {
    if (!this.shadowRoot.querySelector(".head")) return;
    this.shadowRoot.querySelector(".status").textContent = this._status();
    this.shadowRoot.querySelector(".sub").textContent = this._detail();
  }

  _presetName(p) {
    const key = p.toLowerCase();
    return PRESET_ICONS[key] ? this._t(`p_${key}`) : p;
  }

  // One block per speed, a plain bar when there are too many of them.
  _speed() {
    if (!this._shows("speed") || !this._can("speed")) return "";
    const n = this._speeds;
    const blocks = n <= 12 ? "<i></i>".repeat(n) : `<i class="bar"></i>`;
    return this._bar("speed", "speedometer", blocks);
  }

  // A bar set by tapping or sliding across.
  _bar(role, icon, inner, after = "") {
    const [min, max] = this._slideRange(role);
    return `<div class="speed ${this._waiting(role) ? "wait" : ""}"><ha-icon icon="mdi:${icon}"></ha-icon>
      <div class="slide" data-slide="${role}" role="slider" tabindex="0" aria-label="${esc(this._t(role))}" aria-valuemin="${min}" aria-valuemax="${max}">${inner}</div>${after}</div>`;
  }

  // Puts the values into the bars, without a redraw while one is dragged.
  _paintSlides() {
    for (const bar of this.shadowRoot.querySelectorAll("[data-slide]")) {
      const role = bar.dataset.slide;
      const [min, max] = this._slideRange(role);
      const value = this._value(role);
      const now = Number(value) || 0;
      if (value == null || now < min || value === "white") bar.removeAttribute("aria-valuenow");
      else bar.setAttribute("aria-valuenow", now);
      const text =
        value == null ? "–" : value === "white" ? this._t("white") : role === "hue" ? `${now}°` : max === 100 ? `${now} %` : this._t("speed_of", { n: now, max });
      bar.setAttribute("aria-valuetext", text);
      const first = bar.firstElementChild;
      if (role === "hue") {
        first.hidden = value == null || value === "white";
        first.style.left = `${(now / max) * 100}%`;
        first.style.setProperty("--hue", now);
      } else if (first.classList.contains("bar")) first.style.width = `${(now / max) * 100}%`;
      else [...bar.children].forEach((el, i) => el.classList.toggle("on", i < now));
    }
    const info = this.shadowRoot.querySelector('[data-info="light"]');
    if (info) info.textContent = this._lightInfo();
    this._paintHead();
  }

  // ---- sections that fold ----------------------------------------------------

  // `inner` is a function, so that a closed section costs nothing.
  _fold(key, inner, info = "") {
    const open = this._open[key];
    return `<div class="fold"><button class="fold-toggle" data-fold="${key}" aria-expanded="${open}">${this._title(key, info)}<ha-icon icon="mdi:chevron-${
      open ? "up" : "down"
    }"></ha-icon></button>${open ? `<div class="fold-body">${inner()}</div>` : ""}</div>`;
  }

  _title(key, info) {
    return `<span class="title">${esc(this._t(key))}</span><span class="info" data-info="${key}">${esc(info)}</span>`;
  }

  _switch(role, label) {
    const on = this._value(role) === "on";
    return `<button class="switch ${on ? "on" : ""} ${this._waiting(role) ? "wait" : ""}" data-switch="${esc(role)}" data-to="${on ? "off" : "on"}"
      role="switch" aria-checked="${on}" aria-label="${esc(label)}"><span></span></button>`;
  }

  _known(prefix, value) {
    const key = `${prefix}_${String(value).toLowerCase()}`;
    return key in TEXT.en ? this._t(key) : value;
  }

  _lightInfo() {
    if (this._value("light") !== "on") return "";
    const effect = this._value("effect");
    const bright = this._bright;
    return [effect && this._known("e", effect), bright != null && `${bright} %`].filter(Boolean).join(" · ");
  }

  // While it breathes the light has no brightness to set.
  get _bright() {
    return this._isBreath(this._value("effect")) ? null : this._value("bright");
  }

  _isBreath(effect) {
    return String(effect).toLowerCase() === "breath";
  }

  _light() {
    if (!this._shows("light") || this._reported("light") == null) return "";
    const { effect_list, supported_color_modes } = this._st("light").attributes;
    const color = (supported_color_modes || []).some((m) => m.startsWith("rgb") || m === "hs" || m === "xy");
    const row = (role, list, prefix) =>
      `<div class="modes ${list.length > 5 ? "many" : "even"}" role="group" aria-label="${esc(this._t(role))}">${list
        .map((o) => this._button(role, o, this._known(prefix, o), o === this._value(role)))
        .join("")}</div>`;
    const white = () =>
      `<button class="white ${this._value("hue") === "white" ? "on" : ""}" data-hue="white" aria-pressed="${this._value("hue") === "white"}"
        aria-label="${esc(this._t("white"))}" title="${esc(this._t("white"))}"></button>`;
    const inner = () =>
      [
        color ? this._bar("hue", "palette", `<i class="thumb"></i>`, white()) : "",
        this._bright != null ? this._bar("bright", "brightness-6", `<i class="bar"></i>`) : "",
        effect_list?.length ? row("effect", effect_list, "e") : "",
        this._reported("tempo") != null ? row("tempo", this._st("tempo").attributes.options || [], "t") : "",
      ].join("");
    // does not fold: its controls are there while it is on, off there is nothing to set
    const lit = this._value("light") === "on";
    const open = lit && this._reported("light") === "on";
    return `<div class="fold"><div class="fold-toggle">${this._title("light", this._lightInfo())}
        <button class="power ${lit ? "on" : ""} ${this._waiting("light") ? "wait" : ""}" data-switch="light" data-to="${lit ? "off" : "on"}"
          role="switch" aria-checked="${lit}" aria-label="${esc(this._t("light"))}"><ha-icon icon="mdi:lightbulb${lit ? "" : "-outline"}"></ha-icon></button></div>
      ${open ? `<div class="fold-body">${inner()}</div>` : ""}</div>`;
  }

  // While the fan runs it can be switched off later, while it is off switched on.
  get _timerRole() {
    return this._power === "on" ? "timer_off" : "timer_on";
  }

  _timer() {
    const role = this._timerRole;
    const now = this._value(role);
    if (!this._shows("timer") || now == null) return "";
    const max = Number(this._st(role).attributes.max) || Infinity;
    const what = role.slice(6);
    const time = (m) => [m >= 60 && `${Math.floor(m / 60)} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(" ");
    const label = this._t(`timer_label_${what}`);
    const btn = (m) =>
      `<button data-timer="${m}" class="${m === now ? "on" : ""} ${m === now && this._waiting(role) ? "wait" : ""}" aria-pressed="${m === now}"><span>${esc(m ? time(m) : this._t("timer_none"))}</span></button>`;
    return this._fold(
      "timer",
      () => `<div class="label">${esc(label)}</div><div class="modes even" role="group" aria-label="${esc(label)}">${TIMES.filter((m) => m <= max).map(btn).join("")}</div>`,
      now > 0 ? this._t(`timer_after_${what}`, { t: time(now) }) : "",
    );
  }

  // The switches of the device that can be used at the moment.
  _settings() {
    if (!this._shows("settings")) return "";
    const list = this._dev.switches.filter(([id]) => this._reported(id) != null);
    if (!list.length) return "";
    const label = ([id, key]) => {
      if (key) return this._t(`w_${key}`);
      const name = this._st(id).attributes.friendly_name || id;
      const device = this._hass.devices?.[this._dev.id];
      const prefix = [device?.name_by_user, device?.name].find((n) => n && name.startsWith(`${n} `));
      return prefix ? name.slice(prefix.length + 1) : name;
    };
    return this._fold("settings", () =>
      list.map((sw) => `<div class="row"><span>${esc(label(sw))}</span>${this._switch(sw[0], label(sw))}</div>`).join(""),
    );
  }

  _presets() {
    const list = this._st("fan").attributes.preset_modes || [];
    if (!this._shows("preset") || !this._can("preset") || !list.length) return "";
    const current = this._value("preset");
    const btn = (p) => this._button("preset", p, this._presetName(p), p === current, PRESET_ICONS[p.toLowerCase()] || "fan");
    return `<div class="modes presets" role="group" aria-label="${esc(this._t("preset"))}">${list.map(btn).join("")}</div>`;
  }

  _button(kind, value, label, on, icon) {
    return `<button data-${kind}="${esc(value)}" class="${on ? "on" : ""} ${on && this._waiting(kind) ? "wait" : ""}" aria-pressed="${on}">${
      icon ? `<ha-icon icon="mdi:${icon}"></ha-icon>` : ""
    }<span>${esc(label)}</span></button>`;
  }

  // The axes to show: those this model has entities for, without one that stands still
  // and does not tell its direction.
  _axes() {
    return Object.keys(AXES).filter((name) => this._view(name).kind !== "still" && [AXES[name].lo, AXES[name].hi, AXES[name].angle].some((role) => this._dev.e[role]));
  }

  // The directions of an air circulator, just on and off for a fan that swings one way.
  _modes() {
    if (!this._shows("modes")) return "";
    const order = Object.keys(MODES);
    const rank = (o) => (order.includes(o.toLowerCase()) ? order.indexOf(o.toLowerCase()) : order.length);
    const options = [...(this._dev.pair ? order : this._st("mode")?.attributes?.options || [])].sort((x, y) => rank(x) - rank(y));
    const buttons = options.length
      ? options.map((o) => this._button("mode", o, rank(o) < order.length ? this._t(`m_${o.toLowerCase()}`) : o, o === this._value("mode")))
      : this._can("swing")
        ? ["off", "on"].map((o) => this._button("swing", o, this._t(`s_${o}`), o === this._value("swing")))
        : [];
    return buttons.length ? `<div class="modes ${options.length ? "" : "even"}" role="group" aria-label="${esc(this._t("modes"))}">${buttons.join("")}</div>` : "";
  }

  // Roles that can be set at the moment, from the lower to the upper limit.
  _handles(name, view, reverse) {
    const a = AXES[name];
    if (view.kind === "ray") return [a.angle];
    if (view.kind !== "range") return [];
    return reverse ? [a.hi, a.lo] : [a.lo, a.hi];
  }

  // The plain form of one axis: a straight track, left/down to right/up.
  _slider(name) {
    const a = this._axis(name);
    const view = this._view(name);
    const at = (d) => `${(((d - a.min) / (a.max - a.min)) * 100).toFixed(2)}%`;
    const nums = [];
    for (let d = Math.ceil(a.min / 30) * 30; d <= a.max; d += 30) nums.push(`<i style="left:${at(d)}">${Math.abs(d)}°</i>`);
    const handles = this._handles(name, view)
      .map(
        (role) => `<div class="grip ${this._waiting(role) ? "wait" : ""}" data-role="${role}" tabindex="0" role="slider"
          aria-label="${esc(this._t(`limit_${role}`))}"></div>`,
      )
      .join("");
    return `<div class="axis line is-${view.kind}" role="group" aria-label="${esc(this._t(name === "h" ? "m_horizontal" : "m_vertical"))}">
        <div class="cap"><span>${esc(this._t(name === "h" ? "m_horizontal" : "m_vertical"))}</span><div class="vals" data-vals="${name}"></div></div>
        <div class="track" data-axis="${name}"><div class="fill"></div>${handles}</div>
        <div class="nums" aria-hidden="true">${nums.join("")}</div>
      </div>`;
  }

  // The fixed parts of one scale; _paint() puts the values in.
  _dial(name) {
    const a = this._axis(name);
    const view = this._view(name);
    const ticks = [];
    for (let d = a.min; d <= a.max; d += 5) {
      const big = d % 30 === 0;
      const [x1, y1] = point(a, a.r + 4, a.draw(d));
      const [x2, y2] = point(a, a.r + (big ? 12 : 8), a.draw(d));
      ticks.push(`<line class="tick ${big ? "big" : ""}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
      if (d % 15 === 0) {
        // moved right by half a degree sign, so the digits sit on their tick
        const [x, y] = point(a, a.r + (big ? 25 : 21), a.draw(d));
        ticks.push(`<text class="num ${big ? "big" : ""}" x="${(x + 2).toFixed(1)}" y="${(y + (big ? 4 : 3)).toFixed(1)}">${Math.abs(d)}°</text>`);
      }
    }
    const ends = [a.draw(a.min), a.draw(a.max)].sort((p, q) => p - q);
    const zero = `M${xy(point(a, R0, a.draw(0)))} L${xy(point(a, a.r, a.draw(0)))}`;
    const fan =
      name === "h"
        ? `<rect class="body" x="${a.cx - 22}" y="${a.cy - 9}" width="44" height="18" rx="9"/><path class="front" d="M${a.cx - 16},${a.cy + 9} h32"/>`
        : `<path class="foot" d="M${a.cx},${a.cy + 22} v34 M${a.cx - 20},${a.cy + 56} h40"/>
           <rect class="body" x="${a.cx - 9}" y="${a.cy - 22}" width="18" height="44" rx="9"/><path class="front" d="M${a.cx + 9},${a.cy - 16} v32"/>`;
    const shape =
      view.kind === "range"
        ? `<path class="sector" data-p="sector"/><path class="arc" data-p="arc"/><text class="span" data-p="span"/>`
        : view.kind === "ray"
          ? `<path class="ray" data-p="ray"/>`
          : "";
    // tab order as on the screen: left before right, up before down
    const roles = this._handles(name, view, name === "v");
    const handles = roles
      .map(
        (role) => `<g class="handle ${this._waiting(role) ? "wait" : ""}" data-role="${role}" tabindex="0" role="slider"
          aria-label="${esc(this._t(`limit_${role}`))}"><circle class="hit" r="24"/><circle class="knob" r="13"/><circle class="dot" r="4"/></g>`,
      )
      .join("");
    return `<div class="axis is-${view.kind}" role="group" aria-label="${esc(this._t(name === "h" ? "from_above" : "from_side"))}">
        <svg data-axis="${name}" viewBox="${a.view}"><g aria-hidden="true"><path class="field" d="${sectorPath(a, ...ends)}"/>${ticks.join("")}<path class="zero" d="${zero}"/>
          ${shape}${fan}</g>${handles}</svg>
        <div class="vals" data-vals="${name}"></div>
      </div>`;
  }

  // Puts the current values into one scale. Runs on every step of a drag, so it
  // only touches attributes: the handle under the finger has to stay in the page.
  _paint(name) {
    const a = this._axis(name);
    const root = this.shadowRoot;
    const svg = root.querySelector(`[data-axis="${name}"]`);
    const vals = root.querySelector(`[data-vals="${name}"]`);
    if (!svg) return;
    this._paintHead();
    const view = this._view(name);
    // while a handle is held the page is not redrawn, even if the mode changes meanwhile
    if (!svg.closest(".axis").classList.contains(`is-${view.kind}`)) return;
    const line = svg.classList.contains("track");
    const share = (d) => ((d - a.min) / (a.max - a.min)) * 100;
    const part = (p) => svg.querySelector(`[data-p="${p}"]`);
    const place = (role, value) => {
      const g = svg.querySelector(`[data-role="${role}"]`);
      if (!g) return;
      const [x, y] = point(a, a.r, a.draw(value));
      const [min, max] = this._range(role);
      if (line) g.style.left = `${share(value)}%`;
      else g.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      g.setAttribute("aria-valuemin", min);
      g.setAttribute("aria-valuemax", max);
      g.setAttribute("aria-valuenow", value);
      g.setAttribute("aria-valuetext", this._where(name, value).join(" "));
    };
    const chip = (label, value, role) => `<span class="${this._waiting(role) ? "wait" : ""}"><i>${esc(label)}</i>${esc(value)}</span>`;

    if (view.kind === "range") {
      if (line) {
        const fill = svg.querySelector(".fill").style;
        fill.left = `${share(view.lo)}%`;
        fill.width = `${share(view.hi) - share(view.lo)}%`;
      } else {
        const [from, to] = [a.draw(view.lo), a.draw(view.hi)].sort((p, q) => p - q);
        part("sector").setAttribute("d", sectorPath(a, from, to));
        part("arc").setAttribute("d", arcPath(a, a.r, from, to));
        // a narrow sector has room for the number only further out
        const [x, y] = point(a, to - from < 45 ? 84 : 74, (from + to) / 2);
        part("span").setAttribute("x", (x + 3).toFixed(1));
        part("span").setAttribute("y", (y + 8).toFixed(1));
        part("span").textContent = `${view.hi - view.lo}°`;
      }
      place(a.lo, view.lo);
      place(a.hi, view.hi);
      const chips = [chip(...this._where(name, view.lo), a.lo), chip(...this._where(name, view.hi), a.hi)];
      // left before right, up before down (on the slider down is left)
      vals.innerHTML = (name === "h" || line ? chips : chips.reverse()).join("");
    } else if (view.kind === "ray") {
      if (!line) part("ray").setAttribute("d", `M${xy(point(a, R0, a.draw(view.at)))} L${xy(point(a, a.r, a.draw(view.at)))}`);
      place(a.angle, view.at);
      const [side, deg] = this._where(name, view.at);
      vals.innerHTML = chip(this._t("direction"), view.at === 0 ? side : `${deg} ${side}`, a.angle);
    } else {
      vals.innerHTML = `<span class="empty">–</span>`;
    }
  }

  // -15 → ["left", "15°"]
  _where(name, value) {
    const side = value === 0 ? `mid_${name}` : name === "h" ? (value < 0 ? "left" : "right") : value < 0 ? "down" : "up";
    return [this._t(side), `${Math.abs(value)}°`];
  }

  _css() {
    return `
      :host { display: block; container-type: inline-size; }
      ha-card { padding: 12px 14px; }
      .note { color: var(--secondary-text-color); }
      .head { display: grid; grid-template-columns: 56px minmax(0, 1fr) auto; column-gap: 14px; align-items: center; }
      .dicon { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; --mdc-icon-size: 32px;
        color: var(--secondary-text-color); background: var(--secondary-background-color); }
      .dicon.on { color: var(--accent-color, var(--primary-color));
        background: color-mix(in srgb, var(--accent-color, var(--primary-color)) 20%, transparent); }
      .dicon.offline { opacity: .5; }
      .text { display: flex; flex-direction: column; min-width: 0; }
      .name { display: flex; font-size: 14px; color: var(--secondary-text-color); line-height: 1.2; white-space: nowrap; }
      .name span { overflow: hidden; text-overflow: ellipsis; }
      .name i { font-style: normal; font-variant-numeric: tabular-nums; }
      .name span + i::before { content: "·"; margin: 0 5px; }
      .status { font-size: 22px; line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums; }
      .sub { font-size: 12px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
      /* every control keeps 44px to tap, what is drawn (::before) is flatter */
      .power, .modes button { all: unset; box-sizing: border-box; position: relative; isolation: isolate; min-height: 44px; cursor: pointer;
        color: var(--primary-text-color); -webkit-tap-highlight-color: transparent; }
      .power::before, .modes button::before, .modes::before { content: ""; position: absolute; z-index: -1; }
      .power { width: 44px; margin-right: -2px; display: grid; place-items: center; --mdc-icon-size: 22px; }
      .power::before { inset: 2px; border-radius: 50%; border: 1px solid var(--divider-color); background: var(--card-background-color); }
      .power.on { color: var(--text-primary-color); }
      .power.on::before { background: var(--primary-color); border-color: var(--primary-color); }
      .power:hover { filter: brightness(1.08); }
      .modes button.on::before { background: color-mix(in srgb, var(--primary-color) 24%, transparent); }
      .modes button.on ha-icon { color: var(--primary-color); }
      ha-card > * + * { margin-top: 4px; }

      .speed { display: flex; align-items: center; gap: 12px; }
      .speed ha-icon { flex: none; color: var(--secondary-text-color); --mdc-icon-size: 20px; }
      .slide { flex: 1; min-width: 0; height: 44px; display: flex; align-items: center; gap: 3px; cursor: pointer; border-radius: 8px;
        touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
      .slide i { flex: 1; height: 10px; border-radius: 2px; background: color-mix(in srgb, var(--primary-text-color) 14%, transparent); }
      .slide i:first-child { border-top-left-radius: 5px; border-bottom-left-radius: 5px; }
      .slide i:last-child { border-top-right-radius: 5px; border-bottom-right-radius: 5px; }
      .slide i.on, .slide i.bar { background: var(--primary-color); }
      .slide i.bar { flex: none; }
      /* the track behind a plain bar */
      .slide:has(.bar), .slide:has(.thumb) { position: relative; isolation: isolate; }
      .slide:has(.bar)::before, .slide:has(.thumb)::before { content: ""; position: absolute; z-index: -1; inset: 17px 0; border-radius: 5px;
        background: color-mix(in srgb, var(--primary-text-color) 14%, transparent); }
      .msg { font-size: 13px; color: var(--error-color); }

      .modes { display: flex; position: relative; isolation: isolate; padding: 0 1px; }
      .modes::before { inset: 4px 0; border: 1px solid var(--divider-color); border-radius: 12px; }
      .modes button { flex: 1 1 auto; min-width: 0; padding: 0 6px; display: flex; align-items: center; justify-content: center; font-size: 13px; }
      .modes button::before { inset: 5px 0; }
      .modes button + button::before { border-left: 1px solid var(--divider-color); }
      .modes button:first-child::before { border-radius: 11px 0 0 11px; }
      .modes button:last-child::before { border-radius: 0 11px 11px 0; }
      .modes button:not(.on):hover::before { background: color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
      .modes button.on { font-weight: 600; }
      .modes span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .modes button:focus-visible, .power:focus-visible, .slide:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; border-radius: 10px; }
      .presets button { flex: 1 1 0; flex-direction: column; gap: 1px; min-height: 52px; padding: 0 3px; font-size: 11px; }
      .presets span { max-width: 100%; }
      .presets ha-icon { --mdc-icon-size: 18px; color: var(--secondary-text-color); }
      .modes.even button { flex: 1 1 0; }
      /* a long list, such as the scenes of a light, wraps */
      .modes.many { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
      .modes.many button:nth-child(n)::before { border: 0; border-radius: 9px; inset: 5px 2px; }

      .fold { padding: 0 12px; border-radius: var(--ha-card-border-radius, 12px); background: var(--secondary-background-color);
        --ring: var(--secondary-background-color); }
      ha-card > .fold { margin-top: 8px; }
      .fold-toggle { all: unset; box-sizing: border-box; width: 100%; min-height: 44px; display: flex; align-items: center; gap: 10px; font-size: 14px;
        -webkit-tap-highlight-color: transparent; }
      button.fold-toggle { cursor: pointer; }
      .fold-toggle:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 6px; }
      .fold-toggle > ha-icon { flex: none; --mdc-icon-size: 20px; color: var(--secondary-text-color); }
      .info { flex: 1; min-width: 0; font-size: 12px; color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        font-variant-numeric: tabular-nums; }
      .fold .power { flex: none; margin-right: -6px; --mdc-icon-size: 18px; }
      .fold .power::before { inset: 6px; }
      .fold-body { padding-bottom: 12px; }
      .label { font-size: 13px; color: var(--secondary-text-color); }
      .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; font-size: 14px; }
      .switch { all: unset; box-sizing: border-box; flex: none; width: 44px; height: 44px; position: relative; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .switch::before { content: ""; position: absolute; inset: 10px 0; border-radius: 12px; background: color-mix(in srgb, var(--primary-text-color) 22%, transparent); }
      .switch span { position: absolute; top: 13px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--card-background-color); }
      .switch.on::before { background: var(--primary-color); }
      .switch.on span { left: 23px; background: var(--text-primary-color); }
      .switch:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -4px; border-radius: 14px; }
      /* the one place with colors of its own: they are what is being chosen */
      .slide:has(.thumb)::before { background: linear-gradient(to right, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%),
        hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%)); }
      .slide i.thumb { position: absolute; top: 10px; flex: none; width: 24px; height: 24px; margin-left: -12px; box-sizing: border-box; border-radius: 50%;
        background: hsl(var(--hue) 100% 50%); border: 3px solid var(--primary-text-color); }
      .slide i.thumb[hidden] { display: none; }
      .white { all: unset; box-sizing: border-box; flex: none; width: 44px; height: 44px; margin: 0 -10px 0 -6px; display: grid; place-items: center; cursor: pointer;
        -webkit-tap-highlight-color: transparent; }
      .white::before { content: ""; box-sizing: border-box; width: 24px; height: 24px; border-radius: 50%; background: white; border: 1px solid var(--secondary-text-color); }
      .white.on::before { border: 3px solid var(--primary-color); }
      .white:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -4px; border-radius: 14px; }

      .axes { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; padding-top: 6px; }
      .axis { display: flex; flex-direction: column; align-items: center; }
      /* both scales in the same size: their view boxes are 300 and 200 wide */
      svg { display: block; width: 100%; max-width: 330px; margin: auto; overflow: visible;
        user-select: none; -webkit-user-select: none; }
      svg[data-axis="v"] { width: 66.67%; max-width: 220px; }
      .vals { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 24px; margin-top: 10px; min-height: 24px; }
      .vals span { display: inline-flex; align-items: baseline; font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
      .vals i { font-style: normal; font-weight: 400; font-size: 13px; color: var(--secondary-text-color); margin-right: 8px; }
      .vals .empty { font-size: 13px; font-weight: 400; color: var(--secondary-text-color); }

      /* angles as sliders */
      .line { display: block; padding: 0 14px; }
      .cap { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 -14px; font-size: 14px; }
      .cap .vals { margin: 0; gap: 4px 16px; }
      .cap .vals span { font-size: 15px; }
      .track { position: relative; height: 44px; }
      .track::before, .fill { content: ""; position: absolute; top: 19px; height: 6px; border-radius: 3px; }
      .track::before { left: 0; right: 0; background: color-mix(in srgb, var(--primary-text-color) 14%, transparent); }
      .fill { background: var(--accent-color, var(--primary-color)); }
      .is-ray .fill { display: none; }
      .grip { position: absolute; top: 0; width: 44px; height: 44px; margin-left: -22px; display: grid; place-items: center; cursor: grab;
        touch-action: none; outline: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
      .grip::before { content: ""; box-sizing: border-box; width: 24px; height: 24px; border-radius: 50%; background: var(--primary-color);
        border: 3px solid var(--ring, var(--ha-card-background, var(--card-background-color))); transition: transform .15s ease; }
      .grip:hover::before, .grip.drag::before { transform: scale(1.15); }
      .grip.drag { cursor: grabbing; z-index: 1; }
      .grip:focus-visible::before { outline: 2px solid var(--primary-color); }
      .nums { position: relative; height: 14px; margin-top: -6px; font-size: 11px; color: var(--secondary-text-color); }
      .nums i { position: absolute; transform: translateX(-50%); font-style: normal; }

      .field { fill: color-mix(in srgb, var(--primary-text-color) 7%, transparent); }
      .tick { stroke: var(--secondary-text-color); stroke-width: 1.5; opacity: .5; }
      .tick.big { stroke-width: 2; opacity: 1; }
      .num { fill: var(--secondary-text-color); font-size: 9.5px; text-anchor: middle; }
      .num.big { font-size: 12px; }
      .zero { stroke: var(--secondary-text-color); stroke-dasharray: 4 4; opacity: .6; }
      .sector { fill: var(--accent-color, var(--primary-color)); opacity: .28; }
      .arc { fill: none; stroke: var(--accent-color, var(--primary-color)); stroke-width: 5; }
      .ray { stroke: var(--accent-color, var(--primary-color)); stroke-width: 7; stroke-linecap: round; }
      .span { fill: var(--primary-text-color); font-size: 24px; font-weight: 700; text-anchor: middle; font-variant-numeric: tabular-nums; }
      .body { fill: color-mix(in srgb, var(--primary-text-color) 20%, var(--card-background-color)); stroke: var(--secondary-text-color); }
      .front { stroke: var(--accent-color, var(--primary-color)); stroke-width: 3; }
      .foot { stroke: var(--secondary-text-color); stroke-width: 4; fill: none; stroke-linecap: round; }
      .is-none .front { stroke: var(--secondary-text-color); }
      .is-none svg { opacity: .55; }

      .handle { cursor: grab; touch-action: none; outline: none; -webkit-tap-highlight-color: transparent; }
      .handle.drag { cursor: grabbing; }
      .hit { fill: transparent; }
      .knob { fill: var(--primary-color); stroke: var(--ring, var(--ha-card-background, var(--card-background-color))); stroke-width: 3; transition: r .15s ease; }
      .dot { fill: var(--text-primary-color); }
      .handle:hover .knob, .handle.drag .knob { r: 15px; }
      .handle:focus-visible .hit { stroke: var(--primary-color); stroke-width: 2; r: 19px; }
      .wait { animation: wait 1s ease-in-out infinite alternate; }
      @keyframes wait { to { opacity: .45; } }

      @container (min-width: 520px) {
        .axes.two { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
        .axes.two:has(.line) { gap: 28px; }
      }
      @container (max-width: 400px) {
        .modes button { padding: 0 4px; }
        .presets button { padding: 0 2px; }
      }
      @container (max-width: 320px) {
        ha-card { padding: 10px; }
        .num { font-size: 11px; }
        .num.big { font-size: 13px; }
        .modes button { font-size: 12px; padding: 0 2px; }
        .head { grid-template-columns: 44px minmax(0, 1fr) auto; column-gap: 10px; }
        .dicon { width: 44px; height: 44px; --mdc-icon-size: 26px; }
        .status { font-size: 18px; }
        .presets { display: grid; grid-template-columns: repeat(3, 1fr); }
        .presets button:nth-child(n)::before { border: 0; border-radius: 9px; inset: 6px 2px; }
      }
      @media (prefers-reduced-motion: reduce) { .wait { animation: none; opacity: .6; } .knob, .grip::before { transition: none; } }
    `;
  }
}

customElements.define("dreo-card", DreoCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "dreo-card",
  name: "Dreo Fan",
  description: "Power, speed, mode, oscillation, light and timer of a Dreo fan or air circulator, with the swing range on readable scales, set by dragging.",
  preview: true,
});

console.info(`%c DREO-CARD %c ${CARD_VERSION} `, "font-weight: 700", "");
