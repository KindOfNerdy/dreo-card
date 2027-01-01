/*
 * Dreo Card
 * Two Lovelace cards for Dreo devices connected through one of the two Dreo
 * integrations (dreo-team/hass-dreoverse or JeffSteinbok/hass-dreo).
 * dreo-card, for fans and air circulators: power, speed, preset mode, oscillation,
 * light, timer and settings. Fans that can aim get their range on two scales, seen
 * from above and from the side, set by dragging.
 * dreo-humidifier-card: humidity and target on a picture of the device, mode, mist,
 * light, timer, care and settings.
 * Both find the entities of the device by the end of their unique_id, show only what
 * the model can do and take colors and fonts only from the Home Assistant theme.
 */

const CARD_VERSION = "0.2.5";

// The integrations by their domain; hass-dreo moves from the first to the second with 3.0.
const PLATFORMS = ["dreo", "dreo_community"];

// Role → [domain, unique_id/entity_id endings, first match wins]. hass-dreoverse has
// one select for the oscillation mode, hass-dreo a switch per axis (swing_h, swing_v).
const FAN_ROLES = {
  mode: ["select", ["oscillation_direction"]],
  left: ["number", ["fan_oscrange_left", "fan_osc_range_left", "fan_oscrange_horizontal_left", "fan_osc_range_horizontal_left", "horizontal_oscillation_angle_left", "horizontal_osc_angle_left"]],
  right: ["number", ["fan_oscrange_right", "fan_osc_range_right", "fan_oscrange_horizontal_right", "fan_osc_range_horizontal_right", "horizontal_oscillation_angle_right", "horizontal_osc_angle_right"]],
  up: ["number", ["fan_oscrange_up", "fan_osc_range_up", "fan_oscrange_vertical_up", "fan_osc_range_vertical_up", "vertical_oscillation_angle_top", "vertical_osc_angle_top"]],
  down: ["number", ["fan_oscrange_down", "fan_osc_range_down", "fan_oscrange_vertical_down", "fan_osc_range_vertical_down", "vertical_oscillation_angle_bottom", "vertical_osc_angle_bottom"]],
  angle_h: ["number", ["fan_angle_horizontal", "horizontal_angle"]],
  angle_v: ["number", ["fan_angle_vertical", "vertical_angle"]],
  light: ["light", ["rgb_light", "light"]],
  tempo: ["select", ["rgb_speed", "rgb_effect_speed"]],
  swing_h: ["switch", ["horizontally_oscillating", "horizontal_oscillation"]],
  swing_v: ["switch", ["vertically_oscillating", "vertical_oscillation"]],
  timer_on: ["number", ["timer_on"]],
  timer_off: ["number", ["timer_off"]],
};

const HUMIDIFIER_ROLES = {
  mist: ["number", ["fog_level"]],
  sleep: ["number", ["sleep_target_humidity"]],
  low: ["number", ["ambient_light_threshold_low", "rgb_threshold_low"]],
  high: ["number", ["ambient_light_threshold_high", "rgb_threshold_high"]],
  light: ["light", ["ambient_light", "rgb_light", "light"]],
  shade: ["select", ["ambient_light_mode"]],
  warm: ["switch", ["warm_mist"]],
  humidity: ["sensor", ["humidity"]],
  empty: ["binary_sensor", ["water_empty"]],
  tank: ["sensor", ["water_level_percent"]],
  reached: ["sensor", ["target_humidity_reached"]],
  filter: ["sensor", ["filter_life"]],
  filter_on: ["sensor", ["filter_active"]],
  used: ["sensor", ["use_since_cleaning_hm"]],
  reset: ["button", ["reset_filter"]],
  timer_on: ["number", ["timer_on"]],
  timer_off: ["number", ["timer_off"]],
};

// Switches with a translated name; any other switch of the device shows its own name.
const SWITCHES = {
  lock: ["childlock_switch", "child_lock"],
  display: ["led_switch", "display_auto_off"],
  screen: ["display_light"],
  sound: ["mute_switch", "panel_sound"],
  schedule: ["schedule"],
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

// Bits of supported_features of a fan entity.
const CAN = { speed: 1, swing: 2, preset: 8 };

// What can be set only while the light is on.
const LIGHT = ["bright", "hue", "effect", "tempo", "glow", "shade"];
const MAX_BLOCKS = 12; // a bar with more levels than this is plain
const WHITE_BELOW = 15; // percent of saturation up to which a color counts as white

const TIMES = [0, 60, 120, 240, 480]; // minutes to choose from for the timer

// Speeds per model. The integration reports a percentage_step of 1 whatever the
// model has, so they are taken from its list of supported devices.
const SPEEDS = {
  "DR-HAF001S": 4, "DR-HAF003S": 8, "DR-HAF004S": 9, "DR-HCF003S": 12, "DR-HPF001S": 8, "DR-HPF002S": 8,
  "DR-HPF004S": 9, "DR-HPF005S": 10, "DR-HPF007S": 10, "DR-HPF008S": 9, "DR-HPF010S": 8,
};

// Used while an entity does not tell its limits.
const BOUNDS = { left: [-60, 30], right: [-30, 60], up: [0, 90], down: [-30, 60], angle_h: [-60, 60], angle_v: [-30, 90] };
const MIN_SPAN = 30; // the fan needs this much between two limits

// Oscillation modes are spelled "both" or "Both" depending on the model.
const MODES = { fixed: [], horizontal: ["h"], vertical: ["v"], both: ["h", "v"] };

const OFF = ["unavailable", "unknown", undefined, null, ""];
const R0 = 34; // inner radius of the scales

const GLOW = { low: 127, high: 255 }; // brightness of a light with just two levels
const LIGHT_GAP = 5; // the integration refuses limits of the light that are closer
const ASK_MS = 5000; // how long "Sure?" stays
// The humidifier as a picture: the strip on its front that serves as the scale, and its mist.
const STRIP = { x: 57, w: 44, top: 108, bottom: 242 };
const stripY = (percent) => STRIP.bottom - ((STRIP.bottom - STRIP.top) * percent) / 100;
const FOG = ["M117,37 c-10,-10 10,-17 0,-29", "M97,40 c-10,-9 8,-15 -3,-26", "M137,40 c10,-9 -8,-15 3,-26"];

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
    fan: "Fan",
    no_fan: "No Dreo fan found.",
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
    not_taken: "The device did not take the change.",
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
    w_schedule: "Schedule",
    w_warm: "Warm mist",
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
    humidifier: "Humidifier",
    no_humidifier: "No Dreo humidifier found.",
    p_manual: "Manual",
    humidifies: "Humidifying",
    reached: "Target reached",
    empty: "Tank empty",
    refill: "Refill water",
    water_ok: "Enough water",
    tank: "Tank {n} %",
    humidity: "Humidity",
    target: "Target",
    up_to: "up to {n} %",
    less: "Lower target",
    more: "Higher target",
    mist: "Mist",
    mist_level: "mist level {n}",
    warm_mist: "warm mist",
    glow: "Brightness",
    g_low: "Dim",
    g_high: "Bright",
    shade: "Light color",
    a_humidity: "By humidity",
    a_color: "One color",
    shows_humidity: "The color changes with the humidity",
    below: "dry below {n} %",
    above: "humid above {n} %",
    limit_target: "Target humidity",
    limit_low: "Dry below",
    limit_high: "Humid above",
    care: "Care",
    filter: "Filter",
    not_in_use: "not in use",
    reset: "Reset",
    sure: "Sure?",
    since_cleaning: "In use since cleaning",
    ed_humidity: "Show humidity as",
    ed_humidity_picture: "Picture of the device",
    ed_humidity_slider: "Slider",
    ed_hide_humidity: "Humidity",
    ed_hide_target: "Target and mist level",
    ed_hide_water: "Water level",
    ed_hide_care: "Care",
  },
  de: {
    fan: "Ventilator",
    no_fan: "Kein Dreo-Ventilator gefunden.",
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
    not_taken: "Das Gerät hat die Änderung nicht übernommen.",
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
    w_schedule: "Zeitplan",
    w_warm: "Warmer Nebel",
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
    humidifier: "Luftbefeuchter",
    no_humidifier: "Kein Dreo-Luftbefeuchter gefunden.",
    p_manual: "Manuell",
    humidifies: "Befeuchtet",
    reached: "Ziel erreicht",
    empty: "Tank leer",
    refill: "Wasser nachfüllen",
    water_ok: "Genug Wasser",
    tank: "Tank {n} %",
    humidity: "Luftfeuchte",
    target: "Ziel",
    up_to: "bis {n} %",
    less: "Ziel senken",
    more: "Ziel erhöhen",
    mist: "Nebel",
    mist_level: "Nebelstufe {n}",
    warm_mist: "warmer Nebel",
    glow: "Helligkeit",
    g_low: "Schwach",
    g_high: "Hell",
    shade: "Lichtfarbe",
    a_humidity: "Nach Feuchte",
    a_color: "Eine Farbe",
    shows_humidity: "Die Farbe wechselt mit der Luftfeuchte",
    below: "trocken unter {n} %",
    above: "feucht über {n} %",
    limit_target: "Ziel-Luftfeuchte",
    limit_low: "Trocken unter",
    limit_high: "Feucht über",
    care: "Pflege",
    filter: "Filter",
    not_in_use: "nicht in Benutzung",
    reset: "Zurücksetzen",
    sure: "Wirklich?",
    since_cleaning: "Betrieb seit Reinigung",
    ed_humidity: "Luftfeuchte anzeigen als",
    ed_humidity_picture: "Bild des Geräts",
    ed_humidity_slider: "Regler",
    ed_hide_humidity: "Luftfeuchte",
    ed_hide_target: "Ziel und Nebelstufe",
    ed_hide_water: "Wasserstand",
    ed_hide_care: "Pflege",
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

// ---- redrawing ---------------------------------------------------------------

// card-mod puts its own element into the card
const drop = (el) => el.localName !== "card-mod" && el.remove();
const alike = (a, b) => a.nodeName === b.nodeName && a.getAttribute?.("key") === b.getAttribute?.("key");

// Makes the content of `box` the same as that of `next` and keeps every element that stays.
// Icons load each time they are created, so a card that is built anew on every change flickers.
const morph = (box, next) => {
  let old = box.firstChild;
  for (const el of [...next.childNodes]) {
    let hit = old;
    // text only counts right here: the spaces in front of a button must not skip that button
    while (hit && !alike(hit, el)) hit = el.nodeType === Node.ELEMENT_NODE ? hit.nextSibling : null;
    if (!hit) {
      box.insertBefore(el, old);
      continue;
    }
    while (old !== hit) {
      const gone = old;
      old = old.nextSibling;
      drop(gone);
    }
    old = hit.nextSibling;
    if (hit.nodeType !== Node.ELEMENT_NODE) {
      if (hit.nodeValue !== el.nodeValue) hit.nodeValue = el.nodeValue;
      continue;
    }
    // elements of Home Assistant may have added something of their own
    const foreign = el.localName.includes("-");
    if (!foreign) for (const { name } of [...hit.attributes]) if (!el.hasAttribute(name)) hit.removeAttribute(name);
    for (const { name, value } of el.attributes) if (hit.getAttribute(name) !== value) hit.setAttribute(name, value);
    if (!foreign || el.firstChild) morph(hit, el);
  }
  while (old) {
    const gone = old;
    old = old.nextSibling;
    drop(gone);
  }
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

// What every card shares: finding the entities, sending changes and the common parts.
// Each card says what kind of device it is for:
//   TYPE     domain of its main entity
//   ROLES    where its other entities are
//   PARTS    what can be hidden in the config
//   FOLDS    sections that fold, OPEN those open at first unless the config says otherwise
//   WATCH    attributes of the main entity the card draws from
//   RUNNING  what can be set only while the device is on: anything else would switch it on
//   KEEPS    changes that stay on the card until reported, whatever else is chosen meanwhile
//   LIVE     roles of readings that change by themselves: painted in, without a redraw
//   LOOK     the option for how the main part looks, and its values, the default first
//   STEP     step of a handle whose entity does not tell
//   ICONS    icon per preset mode
class DreoBase extends HTMLElement {
  static KEEPS = [];
  static LIVE = [];
  static SWITCHES = []; // roles that sit with the settings

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sig = null;
    this._error = "";
    this._uids = null; // entity_id → unique_id, once read from the registry
    this._registry = null; // hass.entities the unique_ids were read for
    this._calls = {}; // role → { value, … }: changes on their way to the device
    this._sent = {}; // role → { value, before, at, mode }: what went out last
    this._no = 0; // counts the changes, for their order
    this._drag = null; // { role, value, … } while a handle or a bar is being dragged
    this._pressed = null; // { button, data }: what a button meant when the finger went down

    const root = this.shadowRoot;
    root.innerHTML = `<style>${this._css()}</style><div></div>`;
    this._box = root.lastElementChild;
    root.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      // a report may turn "on" into "off" under the finger: what counts is what was there when it
      // went down. The keyboard and a screen reader click without it (detail 0).
      const seen = e.detail && this._pressed?.button === button ? this._pressed.data : button.dataset;
      this._pressed = null;
      this._click(seen);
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
    root.addEventListener("pointerdown", (e) => {
      const button = e.target.closest("button");
      if (e.isPrimary) this._pressed = button && { button, data: { ...button.dataset } };
      this._dragStart(e);
    });
    root.addEventListener("pointermove", (e) => this._dragMove(e));
    root.addEventListener("pointerup", (e) => this._dragEnd(e, true));
    root.addEventListener("pointercancel", (e) => this._dragEnd(e, false));
    root.addEventListener("keydown", (e) => this._key(e));
  }

  _click({ power, fold, switch: name, to, timer, ...rest }) {
    if (fold) {
      this._open[fold] = !this._open[fold];
      this._refresh();
    } else if (power) this._choose("power", power);
    else if (name) this._choose(name, to);
    else if (timer) this._choose(this._timerRole, Number(timer));
    else for (const [role, value] of Object.entries(rest)) this._choose(role, value);
  }

  // ---- Lovelace API ------------------------------------------------------------

  static getConfigForm() {
    const list = (values, prefix) => ({
      select: { multiple: true, mode: "list", options: values.map((v) => ({ value: v, label: uiText(prefix + v) })) },
    });
    const [look, ...looks] = this.LOOK;
    return {
      schema: [
        { name: "device_id", selector: { device: { filter: PLATFORMS.map((integration) => ({ integration })), entity: { domain: this.TYPE } } } },
        { name: "name", selector: { text: {} } },
        { name: "hide", selector: list(this.PARTS, "ed_hide_") },
        { name: look, selector: { select: { mode: "dropdown", options: looks.map((v) => ({ value: v, label: uiText(`ed_${look}_${v}`) })) } } },
        { name: "open", selector: list(this.FOLDS, "") },
      ],
      computeLabel: (schema) => uiText(`ed_${schema.name}`),
    };
  }

  // Written out, so that the editor shows what a new card starts with.
  static getStubConfig() {
    const [look, first] = this.LOOK;
    return { [look]: first, open: [...this.OPEN] };
  }

  getCardSize() {
    return 9;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  setConfig(config) {
    if (this._config && this._config.device_id !== config.device_id) {
      // what was meant for one device must not reach the other
      this._forget();
      this._drag = null;
      this._error = "";
    }
    // folded or not is up to the user until the page is loaded again
    if (!this._config || String(this._config.open) !== String(config.open)) {
      const { FOLDS, OPEN } = this.constructor;
      this._open = Object.fromEntries(FOLDS.map((f) => [f, (config.open || OPEN).includes(f)]));
    }
    this._config = { ...config };
    this._sig = null;
    if (this._hass) this._update();
  }

  _forget() {
    this._calls = {};
    this._sent = {};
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

  // ---- discovery ---------------------------------------------------------------

  // The unique_id keeps its ending even when an entity is renamed. The frontend
  // registry has no unique_id, so it is read over the websocket whenever the registry
  // changes; until then (or without access) the entity_id stands in.
  async _readUniqueIds() {
    this._registry = this._hass.entities;
    try {
      const ids = Object.entries(this._hass.entities || {})
        .filter(([, r]) => PLATFORMS.includes(r.platform))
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

  _endsWith(id, end) {
    return (this._uids?.[id] || id.split(".")[1]).endsWith(`_${end}`);
  }

  // `mine` are the entity_ids of one device.
  _findRole(mine, domain, ends = []) {
    const ids = mine.filter((id) => id.startsWith(`${domain}.`));
    return ends.length ? ends.map((end) => ids.find((id) => this._endsWith(id, end))).find(Boolean) : ids[0];
  }

  // The switches of a device: [entity_id, key of the translated name], the known ones first.
  // Those with a role have their own place on the card.
  _findSwitches(mine, taken) {
    const keys = Object.keys(SWITCHES);
    return mine
      .filter((id) => id.startsWith("switch.") && !this._hass.entities[id].hidden && !taken.includes(id))
      .map((id) => [id, keys.find((k) => SWITCHES[k].some((end) => this._endsWith(id, end)))])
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
      : [...new Set(Object.values(hass.entities || {}).filter((r) => PLATFORMS.includes(r.platform) && r.device_id).map((r) => r.device_id))];
    const { TYPE, ROLES } = this.constructor;
    for (const id of ids) {
      const mine = Object.keys(hass.entities || {}).filter((entity) => hass.entities[entity].device_id === id);
      const e = { main: this._findRole(mine, TYPE) };
      // a dehumidifier has the same domain
      if (!e.main || hass.states[e.main]?.attributes.device_class === "dehumidifier") continue;
      for (const [role, [domain, ends]] of Object.entries(ROLES)) e[role] = this._findRole(mine, domain, ends);
      const d = hass.devices?.[id];
      return {
        id,
        model: d?.model,
        name: this._config.name || d?.name_by_user || d?.name || this._t(TYPE),
        e,
        switches: this._findSwitches(mine, Object.values(e)),
      };
    }
    return null;
  }

  // ---- values ------------------------------------------------------------------

  _st(role) {
    // a switch goes by its entity_id
    const id = role.startsWith("switch.") ? role : this._dev?.e[role];
    return id ? this._hass.states[id] : undefined;
  }

  // What Home Assistant reports, null while the entity has no value: a number where it is one,
  // the options of a select always as they are.
  _reported(role) {
    if (["bright", "hue", "effect"].includes(role)) return this._lightValue(role);
    const entity = this._st(role === "power" ? "main" : role);
    if (OFF.includes(entity?.state)) return null;
    const n = entity.entity_id?.startsWith("select.") ? NaN : Number(entity.state);
    return Number.isFinite(n) ? n : entity.state;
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
    return this._calls[role]?.value ?? this._reported(role);
  }

  get _power() {
    const state = this._st("main")?.state;
    return OFF.includes(state) ? "offline" : state === "off" ? "off" : "on";
  }

  _shows(part) {
    return !(this._config.hide || []).includes(part);
  }

  // ---- dragging ----------------------------------------------------------------

  // [min, max, step] of a bar or a handle.
  _range(role) {
    return { bright: [5, 100, 5], hue: [0, 359, 1] }[role];
  }

  // The same for a number entity, with `min` and `max` in case it does not tell.
  _limits(role, min, max) {
    const attr = this._st(role)?.attributes || {};
    return [Number(attr.min ?? min), Number(attr.max ?? max), Number(attr.step) || this.constructor.STEP];
  }

  _fit(role, raw) {
    const [min, max, step] = this._range(role);
    // + 0 turns -0 into 0
    return Math.min(max, Math.max(min, Math.round(raw / step) * step)) + 0;
  }

  // The value under the pointer.
  _slideAt(e, bar) {
    const role = bar.dataset.slide;
    const [min, max, step] = this._range(role);
    const box = bar.getBoundingClientRect();
    const raw = ((e.clientX - box.left) / box.width) * max;
    // a block counts as a whole
    return Math.min(max, Math.max(min, step === 1 && role !== "hue" ? Math.ceil(raw) : Math.round(raw / step) * step));
  }

  _dragStart(e) {
    const bar = e.target.closest?.("[data-slide]");
    if (bar) {
      const role = bar.dataset.slide;
      if (this._drag || this._blocked(role) || (e.pointerType === "mouse" && e.button !== 0)) return;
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
    if (value == null || this._blocked(role)) return;
    handle.setPointerCapture?.(e.pointerId);
    handle.classList.add("drag");
    this._drag = { role, id: e.pointerId, start: value, value };
    this._grab(this._drag, e);
    this._error = "";
  }

  _dragMove(e) {
    const d = this._drag;
    if (!d || e.pointerId !== d.id) return;
    if (d.bar) {
      if (!d.moving && Math.abs(e.clientX - d.x) < SLIDE_PX) return;
      d.moving = true;
      const now = this._slideAt(e, d.bar);
      if (now === d.value) return;
      d.value = now;
      this._paintSlides();
      return;
    }
    const value = this._follow(d, e);
    if (value == null || value === d.value) return;
    d.value = value;
    this._paintHead();
    this._paintBody();
  }

  _dragEnd(e, commit) {
    const d = this._drag;
    if (!d || e.pointerId !== d.id) return;
    this._drag = null;
    if (commit && d.bar) this._choose(d.role, d.moving ? d.value : this._slideAt(e, d.bar));
    else if (commit && d.value !== d.start) this._choose(d.role, d.value);
    else this._refresh();
  }

  // Switching on or off is on its way.
  _blocked(role) {
    return this.constructor.RUNNING.includes(role) && !!this._calls.power;
  }

  _key(e) {
    // a held key presses a button once, else it would answer its own question; only plus and minus go on
    if (e.repeat && e.key === "Enter" && e.target.closest?.("button:not([data-step])")) e.preventDefault();
    const role = e.target.closest?.("[data-role]")?.dataset.role || e.target.closest?.("[data-slide]")?.dataset.slide;
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 3, PageDown: -3, Home: -Infinity, End: Infinity }[e.key];
    if (!role || !dir || this._drag || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    this._nudge(role, dir);
  }

  // Several of them become one write.
  _nudge(role, dir) {
    const now = this._value(role);
    // only a bar can be set without a value
    if (now == null && !this.shadowRoot.querySelector(`[data-slide="${role}"]`)) return;
    const step = role === "hue" ? 10 : this._range(role)[2];
    this._choose(role, this._fit(role, (Number(now) || 0) + dir * step), KEY_WAIT_MS);
  }

  // ---- calls to the device, its light and its switches -------------------------

  _choose(role, value, wait = 0) {
    if (this._power === "offline" || value === this._value(role)) return this._refresh();
    const { RUNNING } = this.constructor;
    // everything else would switch a device or a light on that is off
    if (RUNNING.includes(role) && (this._power !== "on" || this._calls.power)) return this._refresh();
    if (LIGHT.includes(role) && (this._reported("light") !== "on" || this._calls.light)) return this._refresh();
    // the integration answers a brightness in this effect with a repair issue
    const breath = role === "effect" && this._isBreath(value);
    if (role === "bright" && this._isBreath(this._value("effect"))) return this._refresh();
    // nothing that still waits may switch it on again
    const drop = { power: [...RUNNING, "timer_on", "timer_off"], light: LIGHT }[role] || (breath ? ["bright"] : []);
    for (const r of drop) delete this._calls[r];
    this._call(role, value, wait);
  }

  // They go out one after the other, so that what was tapped last also arrives last;
  // of several values for the same thing only the latest is sent. The value stays on
  // the card until the device reports it.
  async _call(role, value, wait) {
    const running = this._calls[role];
    if (running && !running.done) {
      running.value = value;
      running.ready = Date.now() + wait;
      running.no = ++this._no;
      return this._refresh();
    }
    for (const [other, c] of Object.entries(this._calls)) {
      if (!c.done || this.constructor.KEEPS.includes(other)) continue;
      // without it the card would show the old state again until the report is there
      if (this._unreported(other, RESEND_MS)) c.quiet = true;
      else delete this._calls[other];
    }
    const call = (this._calls[role] = { value, ready: Date.now() + wait, no: ++this._no, ...this._about(role) });
    const mine = () => this._calls[role] === call;
    const target = this._target(role);
    this._error = "";
    this._refresh();
    let out;
    try {
      while (mine() && out?.value !== call.value) {
        const left = call.ready - Date.now();
        if (left > 0) {
          await sleep(left);
          continue;
        }
        if (this._sending) {
          await this._sending;
          continue;
        }
        if (this._held(role) || this._behind(role, call)) {
          await sleep(100);
          this._sync();
          continue;
        }
        call.back = false;
        out = this._sent[role] = { value: call.value, before: this._reported(role), at: Date.now(), mode: call.mode };
        const [service, data] = this._service(role, out.value);
        const run = this._hass.callService(target.split(".")[0], service, { entity_id: target, ...data });
        this._sending = run.then(() => {}, () => {}).then(() => (this._sending = null));
        await run;
      }
      call.done = true;
      this._update();
      const taken = () => this._taken(role, out);
      for (let t = 0; t < CONFIRM_MS && mine() && !taken(); t += 250) await sleep(250);
      // off the page, or off in the meantime, the card cannot tell
      const known = this.constructor.RUNNING.includes(role) ? this._power === "on" : this._reported(role) != null;
      const visible = this.isConnected && known && !call.quiet && !this._loose(role) && !this._near(role, this._reported(role), call.value);
      if (mine() && taken()) delete this._sent[role];
      else if (mine() && visible) this._fail(this._t("not_taken"));
    } catch (err) {
      if (this._sent[role] === out) delete this._sent[role];
      if (mine()) this._failed(err);
    }
    if (mine()) delete this._calls[role];
    this._update();
  }

  // Off the page (pop-up closed) the card gets no updates any more.
  _sync() {
    const fresh = this.isConnected ? this._hass : document.querySelector("home-assistant")?.hass;
    if (fresh) this._hass = fresh;
    return !!fresh;
  }

  // What else to remember of a change.
  _about() {
    return {};
  }

  // Whether a change has to wait.
  _held(role) {
    return this._back(role);
  }

  // The integration sends nothing when a value is the one the device last reported. So the way
  // back waits until the device has reported what was sent before.
  _back(role) {
    const { value } = this._calls[role];
    const now = this._reported(role);
    if (!this._loose(role)) return (value === now || this._near(role, value, now)) && this._unreported(role, RESEND_MS);
    // Which level a brightness ends up at only the integration knows: it is no way back
    // as long as it moves on in the same direction.
    const sent = this._sent[role];
    return !!sent && (value - sent.value) * (sent.value - now) <= 0 && this._unreported(role, GAP_MS);
  }

  // What was chosen after a way back must not overtake it: a mode may bring its own speed.
  _behind(role, call) {
    const group = [this.constructor.RUNNING, LIGHT].find((roles) => roles.includes(role)) || [];
    return group.some((other) => {
      const c = this._calls[other];
      if (!c || c.done || c.no >= call.no) return false;
      c.back ||= this._back(other);
      return c.back;
    });
  }

  // Sent less than `ms` ago and not reported yet.
  _unreported(role, ms) {
    const sent = this._sent[role];
    return !!sent && Date.now() - sent.at < ms && !this._taken(role, sent);
  }

  // The color comes back rounded.
  _near(role, a, b) {
    return role === "hue" && Math.abs(((a - b + 540) % 360) - 180) <= 5;
  }

  _taken(role, { value, before }) {
    const now = this._reported(role);
    if (now === value) return true;
    if (this._loose(role)) return now !== before;
    // the minutes may already be running
    if (role.startsWith("timer")) return value > 0 && now > 0 && now <= value && now !== before;
    // a small step of the color is close enough from the start
    return this._near(role, now, value) && now !== before;
  }

  // The device knows only some levels, so any change will do.
  _loose(role) {
    return role === "bright";
  }

  _target(role) {
    if (role.startsWith("switch.")) return role;
    // a role with an entity of its own, the rest are attributes of the light or the device
    return this._dev.e[role] || (LIGHT.includes(role) ? this._dev.e.light : this._dev.e.main);
  }

  _service(role, value) {
    // rounded up: the integration rounds down to the next level
    if (role === "bright") return ["turn_on", { brightness: Math.ceil((value * 255) / 100) }];
    if (role === "hue") return ["turn_on", { rgb_color: toRgb(value) }];
    if (role === "effect") return ["turn_on", { effect: value }];
    const domain = this._target(role).split(".")[0];
    if (domain === "number") return ["set_value", { value }];
    if (domain === "select") return ["select_option", { option: value }];
    return [`turn_${value}`, {}];
  }

  _failed(err) {
    this._fail(this._t("error", { msg: err?.message || err }));
  }

  _fail(msg) {
    this._error = msg;
    clearTimeout(this._errorTimer);
    this._errorTimer = setTimeout(() => {
      this._error = "";
      this._update();
    }, ERROR_MS);
  }

  // Not yet written.
  _waiting(role) {
    return !!this._calls[role] && !this._calls[role].done;
  }

  // ---- rendering ---------------------------------------------------------------

  // What a card adds to the values that make it draw again.
  _extra() {
    return null;
  }

  // Runs after every redraw.
  _paintBody() {}

  // An element that may come or go tells with `key` which one it is.
  _draw(html) {
    const next = document.createElement("template");
    next.innerHTML = html;
    morph(this._box, next.content);
  }

  _update() {
    if (!this._config || this._drag) return;
    const hass = this._hass;
    const dev = this._discover();
    this._dev = dev;
    const { TYPE, WATCH, LIVE } = this.constructor;
    const sig = JSON.stringify([
      dev && Object.entries(dev.e).map(([role, id]) => id && !LIVE.includes(role) && [hass.states[id]?.state, hass.states[id]?.attributes?.options]),
      dev && WATCH.map((k) => this._st("main")?.attributes[k]),
      dev && ["brightness", "rgb_color", "effect", "effect_list", "supported_color_modes"].map((k) => this._st("light")?.attributes[k]),
      dev?.switches.map(([id]) => [id, hass.states[id]?.state]),
      Object.entries(this._calls).map(([role, c]) => [role, c.value, !!c.done]),
      dev?.name,
      this._extra(),
      this._error,
      this._config,
      hass.language,
    ]);
    const live = dev && LIVE.map((role) => this._value(role)).join();
    if (sig === this._sig) {
      if (live === this._live) return;
      this._live = live;
      this._paintHead();
      return this._paintBody();
    }
    this._sig = sig;
    this._live = live;

    if (!dev) {
      this._draw(`<ha-card><div class="note">${esc(this._t(`no_${TYPE}`))}</div></ha-card>`);
      return;
    }
    // keyboard users keep their place
    const focus = this.shadowRoot.activeElement?.dataset;
    const power = this._power;
    const err = this._error ? `<div class="msg" role="alert" key="msg">${esc(this._error)}</div>` : "";
    const parts = this._body(power);
    const head = this._shows("head") || !parts ? this._head(power) : "";
    this._draw(`<ha-card>${head}${err}${parts}</ha-card>`);
    this._paintSlides();
    this._paintBody();
    // the first data attribute tells what a control is for
    const [key, was] = Object.entries(focus || {})[0] || [];
    if (!key) return;
    const all = [...this.shadowRoot.querySelectorAll(`[data-${key}]`)];
    (key === "power" ? all[0] : all.find((el) => el.dataset[key] === was))?.focus({ preventScroll: true });
  }

  // Like the other cards of this family: picture, small name, large state, details.
  _head(power) {
    const reading = this._reading();
    const name =
      this._shows("name") || reading
        ? `<div class="name">${this._shows("name") ? `<span>${esc(this._dev.name)}</span>` : ""}${reading ? `<i>${esc(reading)}</i>` : ""}</div>`
        : "";
    const on = this._value("power") === "on";
    const btn =
      this._shows("power") && power !== "offline"
        ? `<button class="power ${on ? "on" : ""} ${this._waiting("power") ? "wait" : ""}" data-power="${on ? "off" : "on"}" aria-pressed="${on}"
            aria-label="${esc(this._t("power"))}"><ha-icon icon="mdi:power"></ha-icon></button>`
        : "";
    return `<div class="head"><div class="dicon ${power}"><ha-icon icon="mdi:${this.constructor.ICON}${power === "on" ? "" : "-off"}"></ha-icon></div>
      <div class="text">${name}<div class="status">${esc(this._status())}</div><div class="sub">${esc(this._detail())}</div></div>${btn}</div>`;
  }

  // While dragging, the head follows without a redraw.
  _paintHead() {
    if (!this.shadowRoot.querySelector(".head")) return;
    this.shadowRoot.querySelector(".status").textContent = this._status();
    this.shadowRoot.querySelector(".sub").textContent = this._detail();
    const reading = this.shadowRoot.querySelector(".name i");
    if (reading) reading.textContent = this._reading();
  }

  // A bar set by tapping or sliding across, one block per level unless there are too many.
  // `off` keeps its place while it has nothing to set.
  _bar(role, icon = "", after = "", off = false) {
    const [min, max] = this._range(role);
    const inner = role === "hue" ? `<i class="thumb"></i>` : max <= MAX_BLOCKS ? "<i></i>".repeat(max) : `<i class="bar"></i><i class="thumb"></i>`;
    return `<div class="speed ${this._waiting(role) ? "wait" : ""}" key="${role}" ${off ? "inert" : ""}>${icon && `<ha-icon icon="mdi:${icon}"></ha-icon>`}
      <div class="slide" data-slide="${role}" role="slider" tabindex="0" aria-label="${esc(this._t(role))}" aria-valuemin="${min}" aria-valuemax="${max}">${inner}</div>${after}</div>`;
  }

  // What makes an element a handle; _place() puts it where it belongs.
  _handle(role, orientation) {
    return `data-role="${role}" tabindex="0" role="slider" aria-label="${esc(this._t(`limit_${role}`))}"${orientation ? ` aria-orientation="${orientation}"` : ""}`;
  }

  _grip(role) {
    return `<div class="grip ${this._waiting(role) ? "wait" : ""}" ${this._handle(role)}></div>`;
  }

  // `at` is the place on a track in percent or, in a drawing, a point.
  _place(el, value, text, at) {
    const [min, max] = this._range(el.dataset.role);
    if (Array.isArray(at)) el.setAttribute("transform", `translate(${at.map((n) => n.toFixed(1)).join(" ")})`);
    else el.style.left = `${at}%`;
    el.setAttribute("aria-valuemin", min);
    el.setAttribute("aria-valuemax", max);
    el.setAttribute("aria-valuenow", value);
    el.setAttribute("aria-valuetext", text);
  }

  // Puts the values into the bars, without a redraw while one is dragged.
  _paintSlides() {
    for (const bar of this.shadowRoot.querySelectorAll("[data-slide]")) {
      const role = bar.dataset.slide;
      const [min, max] = this._range(role);
      const value = role === "bright" ? this._bright : this._value(role);
      const now = Number(value) || 0;
      if (value == null || now < min || value === "white") bar.removeAttribute("aria-valuenow");
      else bar.setAttribute("aria-valuenow", now);
      const text =
        value == null ? "–" : value === "white" ? this._t("white") : role === "hue" ? `${now}°` : max === 100 ? `${now} %` : this._t("speed_of", { n: now, max });
      bar.setAttribute("aria-valuetext", text);
      const thumb = bar.querySelector(".thumb");
      if (thumb) {
        const at = `${(now / max) * 100}%`;
        thumb.hidden = value == null || value === "white";
        thumb.style.left = at;
        if (role === "hue") thumb.style.setProperty("--hue", now);
        else bar.firstElementChild.style.width = at;
      } else [...bar.children].forEach((el, i) => el.classList.toggle("on", i < now));
    }
    const info = this.shadowRoot.querySelector('[data-info="light"]');
    if (info) info.textContent = this._lightInfo();
    this._paintHead();
  }

  _button(kind, value, label, on, icon) {
    return `<button key="${esc(value)}" data-${kind}="${esc(value)}" class="${on ? "on" : ""} ${on && this._waiting(kind) ? "wait" : ""}" aria-pressed="${on}">${
      icon ? `<ha-icon icon="mdi:${icon}"></ha-icon>` : ""
    }<span>${esc(label)}</span></button>`;
  }

  // ---- sections that fold ------------------------------------------------------

  // `inner` is a function, so that a closed section costs nothing.
  _fold(key, inner, info = "") {
    const open = this._open[key];
    return `<div class="fold" key="${key}"><button class="fold-toggle" data-fold="${key}" aria-expanded="${open}">${this._title(key, info)}<ha-icon icon="mdi:chevron-${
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

  _group(label, buttons, kind = "", off = false) {
    return `<div class="modes ${kind}" role="group" aria-label="${esc(label)}" key="${esc(label)}" ${off ? "inert" : ""}>${buttons.join("")}</div>`;
  }

  _presets(list) {
    if (!this._shows("preset") || !list.length) return "";
    const { ICONS, ICON } = this.constructor;
    const btn = (p) => this._button("preset", p, this._known("p", p), p === this._value("preset"), ICONS[p.toLowerCase()] || ICON);
    return this._group(this._t("preset"), list.map(btn), "presets");
  }

  // A row of buttons, one per option.
  _choice(role, list, prefix, off) {
    const buttons = list.map((o) => this._button(role, o, this._known(prefix, o), o === this._value(role)));
    return this._group(this._t(role), buttons, list.length > 5 ? "many" : "even", off);
  }

  // What can be set while the light is on.
  _lightRows() {
    const { effect_list, supported_color_modes } = this._st("light").attributes;
    // not every effect has a brightness or a speed
    const effect = this._value("effect");
    const breath = this._isBreath(effect);
    const still = String(effect).toLowerCase() === "constant";
    const color = (supported_color_modes || []).some((m) => m.startsWith("rgb") || m === "hs" || m === "xy");
    const white = () =>
      `<button class="white ${this._value("hue") === "white" ? "on" : ""}" data-hue="white" aria-pressed="${this._value("hue") === "white"}"
        aria-label="${esc(this._t("white"))}" title="${esc(this._t("white"))}"></button>`;
    return [
      color ? this._bar("hue", "palette", white()) : "",
      breath || this._bright != null ? this._bar("bright", "brightness-6", "", breath) : "",
      effect_list?.length ? this._choice("effect", effect_list, "e") : "",
      this._reported("tempo") != null ? this._choice("tempo", this._st("tempo").attributes.options || [], "t", still) : "",
    ].join("");
  }

  _light() {
    if (!this._shows("light") || this._reported("light") == null) return "";
    // does not fold: its controls are there while it is on, off there is nothing to set
    const lit = this._value("light") === "on";
    const open = lit && this._reported("light") === "on";
    return `<div class="fold" key="light"><div class="fold-toggle">${this._title("light", this._lightInfo())}
        <button class="power ${lit ? "on" : ""} ${this._waiting("light") ? "wait" : ""}" data-switch="light" data-to="${lit ? "off" : "on"}"
          role="switch" aria-checked="${lit}" aria-label="${esc(this._t("light"))}"><ha-icon icon="mdi:lightbulb${lit ? "" : "-outline"}"></ha-icon></button></div>
      ${open ? `<div class="fold-body">${this._lightRows()}</div>` : ""}</div>`;
  }

  // While the device runs it can be switched off later, while it is off switched on.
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
      () => `<div class="label">${esc(label)}</div>${this._group(label, TIMES.filter((m) => m <= max).map(btn), "even")}`,
      now > 0 ? this._t(`timer_after_${what}`, { t: time(now) }) : "",
    );
  }

  // The switches of the device that can be used at the moment.
  _settings() {
    if (!this._shows("settings")) return "";
    const own = this.constructor.SWITCHES.map((role) => [role, role]);
    const list = [...own, ...this._dev.switches].filter(([id]) => this._reported(id) != null);
    if (!list.length) return "";
    const label = ([id, key]) => {
      if (key) return this._t(`w_${key}`);
      const name = this._st(id).attributes.friendly_name || id;
      const device = this._hass.devices?.[this._dev.id];
      const prefix = [device?.name_by_user, device?.name].find((n) => n && name.startsWith(`${n} `));
      return prefix ? name.slice(prefix.length + 1) : name;
    };
    return this._fold("settings", () =>
      list.map((sw) => `<div class="row" key="${esc(sw[0])}"><span>${esc(label(sw))}</span>${this._switch(sw[0], label(sw))}</div>`).join(""),
    );
  }

  // ---- styles ------------------------------------------------------------------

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
      ha-card > .line, ha-card > .level { margin-top: 10px; }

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
      .slide:has(.thumb) { position: relative; isolation: isolate; }
      .slide:has(.thumb)::before { content: ""; position: absolute; z-index: -1; inset: 17px 0; border-radius: 5px;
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
      .slide[data-slide="hue"]::before { background: linear-gradient(to right, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%),
        hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%)); }
      .slide i.thumb { position: absolute; top: 10px; flex: none; width: 24px; height: 24px; margin-left: -12px; box-sizing: border-box; border-radius: 50%;
        background: var(--primary-color); border: 3px solid var(--primary-text-color); }
      .slide[data-slide="hue"] i.thumb { background: hsl(var(--hue) 100% 50%); }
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

      /* humidifier: the device next to what can be set */
      .main { display: grid; grid-template-columns: minmax(0, 46fr) minmax(0, 54fr); column-gap: 14px; row-gap: 4px; align-items: center; }
      .main > .modes { grid-column: 1 / -1; }
      .picture svg { max-width: 210px; }
      .controls { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
      .shell, .glass, .panel { stroke: color-mix(in srgb, var(--primary-text-color) 26%, var(--card-background-color)); }
      .shell { fill: color-mix(in srgb, var(--primary-text-color) 13%, var(--card-background-color)); }
      .glass { fill: color-mix(in srgb, var(--primary-text-color) 8%, var(--card-background-color)); }
      .panel { fill: var(--card-background-color); }
      .strip { fill: color-mix(in srgb, var(--primary-text-color) 12%, transparent); }
      .now { fill: var(--primary-text-color); font-size: 25px; font-weight: 700; text-anchor: middle; font-variant-numeric: tabular-nums; }
      .unit { font-size: 13px; font-weight: 400; }
      .lit { fill: url(#lit); }
      .lit-a { stop-color: var(--accent-color, var(--primary-color)); }
      .lit-b { stop-color: color-mix(in srgb, var(--accent-color, var(--primary-color)) 45%, transparent); }
      .edge { fill: var(--accent-color, var(--primary-color)); }
      .picture .tick { opacity: .8; }
      .picture .num { font-size: 13px; text-anchor: end; }
      .fluid { fill: color-mix(in srgb, var(--accent-color, var(--primary-color)) 35%, transparent); }
      .drop { fill: color-mix(in srgb, var(--primary-text-color) 30%, transparent); }
      .drop.empty { fill: none; stroke: var(--error-color); stroke-width: 2.5; }
      .cross { stroke: var(--error-color); stroke-width: 2.5; stroke-linecap: round; }
      .holes { fill: color-mix(in srgb, var(--primary-text-color) 34%, transparent); }
      .fog path { fill: none; stroke: color-mix(in srgb, var(--primary-text-color) 45%, transparent); stroke-width: 5; stroke-linecap: round; opacity: var(--much);
        animation: fog 3.6s ease-in-out infinite alternate; }
      .warm { --heat: var(--state-climate-heat-color, var(--orange-color)); }
      .warm .fog path, .heat { stroke: var(--heat); }
      .warm .glass { fill: color-mix(in srgb, var(--heat) 22%, var(--card-background-color)); stroke: color-mix(in srgb, var(--heat) 60%, transparent); }
      .warm .drop:not(.empty) { fill: var(--heat); }
      .heat { fill: none; stroke-width: 3; stroke-linecap: round; }
      .fog path:nth-child(2) { animation-delay: -1.2s; }
      .fog path:nth-child(3) { animation-delay: -2.4s; }
      @keyframes fog { from { transform: translateY(3px); } to { transform: translateY(-3px); opacity: calc(var(--much) * .55); } }
      .picture.off .lit, .picture.off .edge { opacity: .55; }
      .level-line { stroke: var(--primary-color); stroke-width: 3; }
      .arrows { fill: none; stroke: var(--text-primary-color); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .level.target { display: flex; align-items: center; justify-content: space-between; }
      .level .power { flex: none; margin: 0; }
      .level .power[disabled] { opacity: .35; cursor: default; }
      .goal { display: flex; flex-direction: column; align-items: center; min-width: 0; }
      .goal span, .level .cap span { font-size: 13px; color: var(--secondary-text-color); }
      .goal b { font-size: 26px; line-height: 1.15; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .level .cap { margin: 0; }
      .level .cap b, .row b { font-weight: 600; font-size: 14px; font-variant-numeric: tabular-nums; }
      .water { display: flex; align-items: center; gap: 8px; min-height: 28px; font-size: 13px; color: var(--secondary-text-color); --mdc-icon-size: 18px; }
      .water.empty { color: var(--error-color); font-weight: 600; }
      .limits { margin-top: 8px; }
      .ends { display: flex; justify-content: space-between; margin: -4px -14px 0; font-size: 13px; font-variant-numeric: tabular-nums; }
      .row b { margin-left: auto; }
      .act { all: unset; box-sizing: border-box; position: relative; isolation: isolate; flex: none; min-height: 44px; padding: 0 12px; display: grid; place-items: center;
        font-size: 13px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .act::before { content: ""; position: absolute; z-index: -1; inset: 6px 0; border: 1px solid var(--divider-color); border-radius: 10px; background: var(--card-background-color); }
      .act.sure { color: var(--error-color); font-weight: 600; }
      .act.sure::before { border-color: var(--error-color); }
      .act:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -4px; border-radius: 12px; }
      [inert] { opacity: .4; }
      .wait { animation: wait 1s ease-in-out infinite alternate; }
      @keyframes wait { to { opacity: .45; } }

      @container (min-width: 520px) {
        .main { grid-template-columns: 210px minmax(0, 1fr); column-gap: 28px; grid-template-rows: 1fr auto auto 1fr; }
        .main > .modes { grid-area: 2 / 2; }
        .main > .picture { grid-area: 1 / 1 / 5 / 2; }
        .main > .controls { grid-area: 3 / 2; }
        .main .level.target { justify-content: center; gap: 24px; }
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
        .goal b { font-size: 18px; }
        .presets { display: grid; grid-template-columns: repeat(3, 1fr); }
        .presets button:nth-child(n)::before { border: 0; border-radius: 9px; inset: 6px 2px; }
      }
      @media (prefers-reduced-motion: reduce) { .wait { animation: none; opacity: .6; } .knob, .grip::before { transition: none; } .fog path { animation: none; } }
    `;
  }
}

class DreoCard extends DreoBase {
  static TYPE = "fan";
  static ICON = "fan";
  static ROLES = FAN_ROLES;
  static PARTS = ["head", "name", "power", "speed", "preset", "modes", "scales", "light", "timer", "settings"];
  static FOLDS = ["angles", "timer", "settings"];
  static OPEN = ["angles"];
  static WATCH = ["percentage", "preset_mode", "preset_modes", "oscillating", "supported_features", "temperature"];
  static RUNNING = Object.keys(CAN);
  static LOOK = ["angles", "scale", "slider"];
  static STEP = 5;
  static ICONS = { normal: "fan", natural: "leaf", sleep: "weather-night", auto: "fan-auto", turbo: "weather-windy", custom: "tune" };

  constructor() {
    super();
    this._pending = {}; // role → { value, ready, sent, tries }: mode and angles on their way to the fan
    this._lastSent = 0;
  }

  // ---- Lovelace API ------------------------------------------------------------

  static getConfigForm() {
    const form = super.getConfigForm();
    form.schema.push({ name: "speeds", selector: { number: { min: 1, max: 100, mode: "box" } } });
    return form;
  }

  // ---- values ------------------------------------------------------------------

  _forget() {
    super._forget();
    this._pending = {};
  }

  _search() {
    const dev = super._search();
    // a mode made of two switches; without angles swinging on and off is all there is
    if (dev) dev.pair = !dev.e.mode && !!dev.e.swing_h && !!dev.e.swing_v && !!(dev.e.left || dev.e.up);
    return dev;
  }

  _reported(role) {
    if (role in CAN) {
      if (this._power !== "on") return null;
      const { percentage, preset_mode, oscillating } = this._st("main").attributes;
      if (role === "speed") return percentage ? Math.ceil((percentage * this._speeds) / 100) : null;
      if (role === "swing") return oscillating == null ? null : oscillating ? "on" : "off";
      return preset_mode ?? null;
    }
    if (role === "mode" && this._dev?.pair) {
      const [h, v] = ["swing_h", "swing_v"].map((r) => this._st(r)?.state);
      if (OFF.includes(h) || OFF.includes(v)) return null;
      return Object.keys(MODES)[(h === "on" ? 1 : 0) + (v === "on" ? 2 : 0)];
    }
    return super._reported(role);
  }

  _value(role) {
    const p = this._drag?.role === role ? null : this._pending[role];
    return p ? p.value : super._value(role);
  }

  _can(what) {
    return !!((this._st("main")?.attributes.supported_features || 0) & CAN[what]);
  }

  // Number of speeds; 100 (a plain percentage) for a model that is not known.
  get _speeds() {
    const step = Number(this._st("main")?.attributes.percentage_step);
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

  // A handle stops short of its opposite limit.
  _range(role) {
    if (role === "speed") return [1, this._speeds, 1];
    if (!AXIS_OF[role]) return super._range(role);
    let [min, max, step] = this._limits(role, ...BOUNDS[role]);
    const a = AXES[AXIS_OF[role]];
    if (role === a.lo && this._value(a.hi) != null) max = Math.min(max, this._value(a.hi) - MIN_SPAN);
    if (role === a.hi && this._value(a.lo) != null) min = Math.max(min, this._value(a.lo) + MIN_SPAN);
    return [min, max, step];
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

  // ---- dragging ----------------------------------------------------------------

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

  // The angle is followed step by step, so passing behind the fan does not make the handle jump to the other end.
  _grab(d, e) {
    d.axis = AXIS_OF[d.role];
    d.turned = 0;
    d.last = this._pointerAngle(e, d.axis);
  }

  _follow(d, e) {
    const angle = this._pointerAngle(e, d.axis);
    if (angle == null) return null;
    if (d.last != null) d.turned += (((angle - d.last) % 360) + 540) % 360 - 180;
    d.last = angle;
    return this._fit(d.role, d.start + d.turned);
  }

  // ---- sending -----------------------------------------------------------------

  _choose(role, value, wait) {
    // unlike the calls of the base, mode and angles are not done when the call returns
    if (role === "mode" || AXIS_OF[role]) {
      const blocked = role === "mode" && (this._power !== "on" || this._calls.power);
      if (blocked || value === this._value(role)) return this._refresh();
      return this._change(role, value, wait);
    }
    if (role === "power" && value !== this._value(role) && this._power !== "offline") this._pending = {};
    super._choose(role, value, wait);
  }

  _service(role, value) {
    if (role === "preset") return ["set_preset_mode", { preset_mode: value }];
    if (role === "swing") return ["oscillate", { oscillating: value === "on" }];
    // rounded down: the integration rounds up to the next speed
    if (role === "speed") return ["set_percentage", { percentage: Math.max(1, Math.floor((value * 100) / this._speeds)) }];
    return super._service(role, value);
  }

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
      this._failed(err);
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

  // ---- rendering ---------------------------------------------------------------

  // Not yet written, or written just now.
  _waiting(role) {
    const p = this._pending[role];
    if (!p) return super._waiting(role);
    return !p.sent || (role === "mode" || this._dev.pair ? this._reported(role) !== p.value : Date.now() - p.sent < GAP_MS);
  }

  _extra() {
    return Object.entries(this._pending).map(([role, p]) => [role, p.value, this._waiting(role)]);
  }

  _body(power) {
    const on = power === "on";
    // a fan that is off has no values and must not be switched on by a stray tap
    this._drawn = on && this._shows("scales") ? this._axes() : [];
    const draw = (axis) => (this._config.angles === "slider" ? this._slider(axis) : this._dial(axis));
    const angles = this._drawn.length
      ? this._fold("angles", () => `<div class="axes ${this._drawn.length > 1 ? "two" : ""}">${this._drawn.map(draw).join("")}</div>`)
      : "";
    return [
      on ? this._speed() + (this._can("preset") ? this._presets(this._st("main").attributes.preset_modes || []) : "") + this._modes() : "",
      angles,
      power === "offline" ? "" : this._light() + this._timer() + this._settings(),
    ].join("");
  }

  _paintBody() {
    if (this._open.angles) for (const axis of this._drawn) this._paint(axis);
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
    return [preset && this._known("p", preset), swing].filter(Boolean).join(" · ");
  }

  // What the fan measures, if it does.
  _reading() {
    if (this._power === "offline") return "";
    const t = this._st("main")?.attributes.temperature;
    if (typeof t !== "number") return "";
    return `${t.toLocaleString(this._hass.language, { maximumFractionDigits: 1 })}\u00a0${this._hass.config?.unit_system?.temperature || "°C"}`;
  }

  _speed() {
    if (!this._shows("speed") || !this._can("speed")) return "";
    return this._bar("speed", "speedometer");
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
    return buttons.length ? this._group(this._t("modes"), buttons, options.length ? "" : "even") : "";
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
    const handles = this._handles(name, view).map((role) => this._grip(role)).join("");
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
        (role) => `<g class="handle ${this._waiting(role) ? "wait" : ""}" ${this._handle(role)}><circle class="hit" r="24"/><circle class="knob" r="13"/><circle class="dot" r="4"/></g>`,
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
    const view = this._view(name);
    // while a handle is held the page is not redrawn, even if the mode changes meanwhile
    if (!svg.closest(".axis").classList.contains(`is-${view.kind}`)) return;
    const line = svg.classList.contains("track");
    const share = (d) => ((d - a.min) / (a.max - a.min)) * 100;
    const part = (p) => svg.querySelector(`[data-p="${p}"]`);
    const place = (role, value) => {
      const g = svg.querySelector(`[data-role="${role}"]`);
      if (g) this._place(g, value, this._where(name, value).join(" "), line ? share(value) : point(a, a.r, a.draw(value)));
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
}

class DreoHumidifierCard extends DreoBase {
  static TYPE = "humidifier";
  static ICON = "air-humidifier";
  static ROLES = HUMIDIFIER_ROLES;
  static PARTS = ["head", "name", "power", "preset", "humidity", "target", "water", "light", "care", "timer", "settings"];
  static FOLDS = ["care", "timer", "settings"];
  static OPEN = [];
  static LOOK = ["humidity", "picture", "slider"];
  static STEP = 1;
  static WATCH = ["mode", "available_modes", "humidity", "min_humidity", "max_humidity"];
  static LIVE = ["humidity"];
  static RUNNING = ["preset", "target", "mist", "warm"];
  static SWITCHES = ["warm"];
  // the mode stays until it is reported: which target counts depends on it
  static KEEPS = ["preset"];
  static ICONS = { normal: "weather-fog", manual: "weather-fog", auto: "water-percent", sleep: "weather-night" };

  // ---- values ------------------------------------------------------------------

  _click({ step, press, ...rest }) {
    if (step) this._nudge("target", Number(step));
    else if (press) this._press();
    else super._click(rest);
  }

  _forget() {
    super._forget();
    this._ask(false);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._ask(false);
  }

  _reported(role) {
    if (this.constructor.RUNNING.includes(role) && this._power !== "on") return null;
    if (role === "glow") return this._reported("bright") == null ? null : this._st("light").attributes.brightness > GLOW.low ? "high" : "low";
    const { mode, humidity, current_humidity } = this._st("main")?.attributes || {};
    if (role === "preset") return mode ?? null;
    if (role === "target") return this._manual(mode) ? null : (humidity ?? null);
    // hass-dreoverse has no entity for the mist, its target is the mist while the mode is manual
    if (role === "mist" && !this._dev.e.mist) return this._manual(mode) && this._st("main").attributes.max_humidity === 100 ? (humidity ?? null) : null;
    if (role === "humidity") return current_humidity ?? super._reported(role);
    return super._reported(role);
  }

  _value(role) {
    if (role !== "target" || this._drag?.role === role) return super._value(role);
    const mode = this._value("preset");
    const call = this._calls.target;
    if (call?.mode === mode) return call.value;
    const reported = this._reported("preset");
    if (mode === reported || this._manual(mode)) return this._manual(mode) ? null : this._reported("target");
    // The new mode is on its way and brings its own target.
    if (mode?.toLowerCase() === "sleep") return this._reported("sleep");
    return reported === "normal" ? this._st("main").attributes.humidity : null;
  }

  // Runs without a target.
  _manual(mode) {
    return ["normal", "manual"].includes(mode?.toLowerCase());
  }

  // Why it does not make mist although it is on: "empty", "reached" or nothing.
  get _paused() {
    if (this._reported("empty") === "on") return "empty";
    return !this._manual(this._value("preset")) && this._reported("reached") === "yes" ? "reached" : "";
  }

  // The two limits of the light keep their distance.
  _range(role) {
    const { min_humidity, max_humidity } = this._st("main")?.attributes || {};
    if (role === "target") return [min_humidity ?? 30, max_humidity ?? 90, 1];
    // level 0 is not one the device offers
    if (role === "mist") return this._dev.e.mist ? [1, this._limits(role, 0, 6)[1], 1] : [1, 100, 1];
    if (role !== "low" && role !== "high") return super._range(role);
    let [min, max, step] = this._limits(role, 15, 85);
    if (role === "low" && this._value("high") != null) max = Math.min(max, this._value("high") - LIGHT_GAP);
    if (role === "high" && this._value("low") != null) min = Math.max(min, this._value("low") + LIGHT_GAP);
    return [min, max, step];
  }

  // Goes out as the target of the humidifier entity, so it counts for one mode only.
  _aimed(role) {
    return role === "target" || (role === "mist" && !this._dev.e.mist);
  }

  // ---- dragging ----------------------------------------------------------------

  _dragStart(e) {
    super._dragStart(e);
    if (this._drag) this._drag.mode ??= this._value("preset");
  }

  _dragEnd(e, commit) {
    const d = this._drag;
    // the mode changed while the finger was down: the value was not meant for this one
    super._dragEnd(e, commit && (!d || !this._aimed(d.role) || d.mode === this._value("preset")));
  }

  // Humidity at the pointer: up the display of the device or along a plain track.
  _percentAt(e, role) {
    const track = this.shadowRoot.querySelector(`[data-role="${role}"]`)?.closest(".track");
    const box = (track || this.shadowRoot.querySelector(".strip"))?.getBoundingClientRect();
    if (!box) return null;
    return track ? ((e.clientX - box.left) / box.width) * 100 : ((box.bottom - e.clientY) / box.height) * 100;
  }

  _grab(d, e) {
    // taken off center the handle must not jump
    d.off = d.start - this._percentAt(e, d.role);
  }

  _follow(d, e) {
    const at = this._percentAt(e, d.role);
    return at == null ? null : this._fit(d.role, at + d.off);
  }

  // ---- sending -----------------------------------------------------------------

  _choose(role, value, wait) {
    // a value meant for another mode must not end up in this one
    if (this._aimed(role) && this._calls[role] && this._calls[role].mode !== this._value("preset")) delete this._calls[role];
    if (role === "power") delete this._sent.preset;
    super._choose(role, value, wait);
  }

  _about(role) {
    return this._aimed(role) ? { mode: this._value("preset") } : {};
  }

  // The integration writes a target to the mode the device last reported. So a target waits for
  // the mode it is meant for, and a new mode for the one sent before and for a target that still
  // belongs to the old one.
  // The limits of the light must never come closer than allowed, not even in between.
  _held(role) {
    const { preset, low, high } = this._calls;
    const now = this._reported("preset");
    if (this._aimed(role)) {
      if (this._calls[role].mode === now) return false;
      if (!preset) delete this._calls[role]; // the mode did not come
      return true;
    }
    if (role === "preset") {
      if (this._unreported(role, CONFIRM_MS)) return true;
      return Object.entries(this._calls).some(([other, c]) => this._aimed(other) && !c.done && c.mode === now);
    }
    if (role === "low" && high && !high.done && this._reported("high") - low.value < LIGHT_GAP) return true;
    if (role === "high" && low && !low.done && high.value - this._reported("low") < LIGHT_GAP) return true;
    return this._back(role);
  }

  // Targets are taken at once and go by their mode, not by the order.
  _back(role) {
    return !this._aimed(role) && super._back(role);
  }

  _behind(role, call) {
    return !this._aimed(role) && super._behind(role, call);
  }

  _taken(role, sent) {
    // gone with its mode, there is nothing left to compare
    return (this._aimed(role) && sent.mode !== this._reported("preset")) || super._taken(role, sent);
  }

  _loose(role) {
    // a percentage that stands for one of a few levels
    return super._loose(role) || (role === "mist" && !this._dev.e.mist);
  }

  _service(role, value) {
    if (role === "preset") return ["set_mode", { mode: value }];
    if (role === "glow") return ["turn_on", { brightness: GLOW[value] }];
    if (this._aimed(role)) return ["set_humidity", { humidity: value }];
    return super._service(role, value);
  }

  // Asks once more: the count cannot be brought back.
  async _press() {
    const sure = this._asked;
    this._ask(!sure);
    this._update();
    if (!sure) return;
    try {
      await this._hass.callService("button", "press", { entity_id: this._dev.e.reset });
    } catch (err) {
      this._failed(err);
      this._update();
    }
  }

  _ask(open) {
    clearTimeout(this._askTimer);
    this._asked = open;
    if (!open) return;
    this._askTimer = setTimeout(() => {
      this._asked = false;
      this._update();
    }, ASK_MS);
  }

  // ---- rendering ---------------------------------------------------------------

  _extra() {
    return [this._asked, this._value("humidity") == null];
  }

  _body(power) {
    if (power === "offline") return "";
    const on = power === "on";
    const modes = on && this._shows("preset") ? this._presets(this._st("main").attributes.available_modes || []) : "";
    const picture = this._shows("humidity") && this._value("humidity") != null ? (this._config.humidity === "slider" ? "slider" : "picture") : "";
    const controls = (on ? this._level(picture) : "") + this._water();
    const main =
      picture === "picture"
        ? `<div class="main">${modes}${this._picture(power)}<div class="controls">${controls}</div></div>`
        : `${modes}${picture ? this._track() : ""}${controls}`;
    return [main, this._light(), this._care(), this._timer(), this._settings()].join("");
  }

  _status() {
    if (this._power !== "on") return this._t(this._power);
    return this._t(this._paused || "humidifies");
  }

  _detail() {
    if (this._power === "off") return this._paused === "empty" ? this._t("empty") : "";
    if (this._power !== "on") return "";
    const preset = this._value("preset");
    const target = this._value("target");
    const mist = this._value("mist");
    let level = target != null && this._t("up_to", { n: target });
    if (this._manual(preset)) level = mist > 0 && (this._dev.e.mist ? this._t("mist_level", { n: mist }) : `${this._t("mist")} ${mist} %`);
    return [preset && this._known("p", preset), level, this._value("warm") === "on" && this._t("warm_mist")].filter(Boolean).join(" · ");
  }

  // The humidity, unless the card shows it further down.
  _reading() {
    const now = this._power === "offline" ? null : this._value("humidity");
    return now == null || this._shows("humidity") ? "" : `${now} %`;
  }

  // What the mode lets one set: the target or the amount of mist.
  _level(picture) {
    if (!this._shows("target")) return "";
    if (this._manual(this._value("preset"))) {
      const now = this._value("mist");
      if (now == null) return "";
      return `<div class="level"><div class="cap"><span>${esc(this._t("mist"))}</span><b data-info="mist"></b></div>${this._bar("mist")}</div>`;
    }
    const now = this._value("target");
    if (now == null) return "";
    // the slider has the target already
    if (picture === "slider") return "";
    const [min, max] = this._range("target");
    const btn = (dir, icon) =>
      `<button class="power" data-step="${dir}" ${(dir < 0 ? now <= min : now >= max) ? "disabled" : ""} aria-label="${esc(this._t(dir < 0 ? "less" : "more"))}"><ha-icon icon="mdi:${icon}"></ha-icon></button>`;
    return `<div class="level target" role="group" aria-label="${esc(this._t("target"))}">${btn(-1, "minus")}<div class="goal ${this._waiting("target") ? "wait" : ""}">
      <span>${esc(this._t("target"))}</span><b data-info="target" aria-live="polite"></b></div>${btn(1, "plus")}</div>`;
  }

  _water() {
    const empty = this._reported("empty");
    const tank = this._reported("tank");
    if (!this._shows("water") || (empty == null && tank == null)) return "";
    const text = empty === "on" ? this._t("refill") : tank != null ? this._t("tank", { n: tank }) : this._t("water_ok");
    return `<div class="water ${empty === "on" ? "empty" : ""}"><ha-icon icon="mdi:${empty === "on" ? "water-alert" : "water-check"}"></ha-icon><span>${esc(text)}</span></div>`;
  }

  // The handle of the target, where there is one to set.
  get _aims() {
    return this._shows("target") && this._value("target") != null;
  }

  // The device itself. The lit strip on its front is the scale: filled up to the humidity
  // of the room, with the target as a handle on it. _paintBody() puts the values in.
  _picture(power) {
    const on = power === "on";
    const { x, w, top, bottom } = STRIP;
    const marks = [30, 60, 90].map((n) => `<path class="tick" d="M${x - 24},${stripY(n)} h8"/><text class="num" x="${x - 28}" y="${stripY(n) + 4}">${n}</text>`).join("");
    const holes = [];
    for (let row = 0; row < 3; row++) for (let col = 0; col < 7 - (row % 2); col++) holes.push(`<circle cx="${117 + (row % 2) * 5 + col * 10}" cy="${224 + row * 8}" r="1.7"/>`);
    const fog = on && !this._paused;
    const warm = this._value("warm") === "on";
    const mist = this._value("mist");
    // only by hand is it known how much it makes
    const part = this._manual(this._value("preset")) && mist != null ? mist / this._range("mist")[1] : 0.6;
    const empty = this._reported("empty") === "on";
    const tank = this._reported("tank");
    const level = tank == null ? "" : `<rect class="fluid" x="118" y="${(206 - 1.26 * tank).toFixed(1)}" width="58" height="${(1.26 * tank).toFixed(1)}" rx="11"/>`;
    return `<div class="picture ${power} ${warm ? "warm" : ""}"><svg viewBox="10 ${fog ? 0 : 42} 184 ${fog ? 264 : 222}" role="group" aria-label="${esc(this._t("humidity"))}">
      <defs><linearGradient id="lit" x1="0" y1="1" x2="0" y2="0"><stop class="lit-a" offset="0"/><stop class="lit-b" offset="1"/></linearGradient>
        <clipPath id="strip"><rect x="${x}" y="${top}" width="${w}" height="${bottom - top}" rx="8"/></clipPath></defs>
      <g aria-hidden="true">
        ${fog ? `<g class="fog" style="--much:${(0.35 + 0.65 * part).toFixed(2)}">${FOG.slice(0, part > 0.34 ? 3 : 1).map((d) => `<path d="${d}"/>`).join("")}</g>` : ""}
        <path class="shell" d="M99,58 l5,-12 h26 l5,12 z"/>
        <rect class="shell" x="44" y="56" width="146" height="204" rx="30"/>
        <rect class="glass" x="116" y="74" width="62" height="134" rx="14"/>${level}
        ${tank == null || empty ? `<path class="drop ${empty ? "empty" : ""}" d="M147,124 c-9,12 -13,18 -13,25 a13,13 0 0 0 26,0 c0,-7 -4,-13 -13,-25 z"/>` : ""}
        ${empty ? `<path class="cross" d="M132,162 L162,122"/>` : ""}
        ${warm ? `<path class="heat" d="${[135, 147, 159].map((at) => `M${at},194 c-5,-5 5,-9 0,-14 c-3,-4 0,-6 0,-7`).join(" ")}"/>` : ""}
        <g class="holes">${holes.join("")}</g>
        <rect class="panel" x="${x - 6}" y="69" width="${w + 12}" height="${bottom - 69 + 6}" rx="14"/>
        <text class="now" x="${x + w / 2}" y="98"><tspan data-p="now"></tspan><tspan class="unit" dx="2">%</tspan></text>
        <rect class="strip" x="${x}" y="${top}" width="${w}" height="${bottom - top}" rx="8"/>
        <g clip-path="url(#strip)"><rect class="lit" x="${x}" width="${w}" data-p="lit"/><rect class="edge" x="${x}" width="${w}" height="2.5" data-p="edge"/></g>
        ${marks}
      </g>
      ${
        on && this._aims
          ? `<g class="handle aim ${this._waiting("target") ? "wait" : ""}" ${this._handle("target", "vertical")}><circle class="hit" r="29"/><path class="level-line" d="M${-w / 2},0 h${w}"/>
              <circle class="knob" r="13"/><path class="arrows" d="M-4,-2.5 l4,-4 l4,4 M-4,2.5 l4,4 l4,-4"/></g>`
          : ""
      }</svg></div>`;
  }

  // The plain form: a track with the humidity as a bar and the target as a handle.
  _track() {
    const aims = this._power === "on" && this._aims;
    return `<div class="line"><div class="cap"><span>${esc(this._t("humidity"))}</span><div class="vals"><span data-info="humidity"></span>${
      aims ? `<span class="${this._waiting("target") ? "wait" : ""}"><i>${esc(this._t("target"))}</i><b data-info="target"></b></span>` : ""
    }</div></div>
      <div class="track"><div class="fill" data-p="fill"></div>${aims ? this._grip("target") : ""}</div>
      <div class="nums" aria-hidden="true">${[0, 30, 60, 90].map((n) => `<i style="left:${n}%">${n}</i>`).join("")}</div></div>`;
  }

  _info(key, text) {
    for (const el of this.shadowRoot.querySelectorAll(`[data-info="${key}"]`)) el.textContent = text;
  }

  _paintSlides() {
    super._paintSlides();
    const n = this._value("mist");
    this._info("mist", this._dev.e.mist ? this._t("speed_of", { n, max: this._range("mist")[1] }) : `${n} %`);
  }

  // Puts the values in, without a redraw while a handle is dragged or the humidity changes.
  _paintBody() {
    const root = this.shadowRoot;
    const part = (p) => root.querySelector(`[data-p="${p}"]`);
    const now = this._value("humidity");
    if (part("lit")) {
      part("now").textContent = now;
      part("lit").setAttribute("y", stripY(now));
      part("lit").setAttribute("height", STRIP.bottom - stripY(now));
      part("edge").setAttribute("y", stripY(now));
    }
    if (part("fill")) part("fill").style.width = `${now}%`;
    this._info("humidity", `${now} %`);
    this._info("target", `${this._value("target")} %`);
    for (const el of root.querySelectorAll("[data-role]")) {
      const value = this._value(el.dataset.role);
      if (value != null) this._place(el, value, `${value} %`, el.closest("svg") ? [STRIP.x + STRIP.w / 2, stripY(value)] : value);
    }
    if (part("shade")) {
      const [low, high] = [this._value("low"), this._value("high")];
      part("shade").style.left = `${low}%`;
      part("shade").style.width = `${high - low}%`;
      this._info("low", this._t("below", { n: low }));
      this._info("high", this._t("above", { n: high }));
    }
  }

  // ---- light and care ----------------------------------------------------------

  // Knows two levels of brightness and no color of its own choosing.
  get _plainLight() {
    return String(this._st("light")?.attributes.supported_color_modes) === "brightness";
  }

  _lightInfo() {
    if (!this._plainLight) return super._lightInfo();
    const glow = this._value("light") === "on" && this._value("glow");
    return glow ? this._t(`g_${glow}`) : "";
  }

  _lightRows() {
    const rows = this._plainLight ? this._choice("glow", ["low", "high"], "g") : super._lightRows();
    const shade = this._reported("shade") != null ? this._choice("shade", this._st("shade").attributes.options || [], "a") : "";
    return rows + shade + this._shadeLimits();
  }

  // The color of the light tells the humidity. Where it changes is up to the user.
  _shadeLimits() {
    if (this._value("low") == null || this._value("high") == null || (this._value("shade") ?? "humidity") !== "humidity") return "";
    return `<div class="line limits"><div class="cap"><span class="label">${esc(this._t("shows_humidity"))}</span></div>
      <div class="track"><div class="fill" data-p="shade"></div>${this._grip("low")}${this._grip("high")}</div>
      <div class="ends"><span data-info="low"></span><span data-info="high"></span></div></div>`;
  }

  _care() {
    if (!this._shows("care")) return "";
    const filter = this._reported("filter");
    const used = this._reported("used");
    const { reset } = this._dev.e;
    const can = reset && filter < 100 && this._hass.states[reset]?.state !== "unavailable";
    const rows = [
      filter != null &&
        `<div class="row"><span>${esc(this._t("filter"))}</span><b>${esc(filter)} %${this._reported("filter_on") === "inactive" ? ` · ${esc(this._t("not_in_use"))}` : ""}</b>${
          can ? `<button class="act ${this._asked ? "sure" : ""}" data-press="reset"><span>${esc(this._t(this._asked ? "sure" : "reset"))}</span></button>` : ""
        }</div>`,
      used != null && `<div class="row"><span>${esc(this._t("since_cleaning"))}</span><b>${esc(used.toLocaleString(this._hass.language))} ${esc(this._st("used").attributes.unit_of_measurement || "h")}</b></div>`,
    ].filter(Boolean);
    return rows.length ? this._fold("care", () => rows.join(""), filter != null ? `${this._t("filter")} ${filter} %` : "") : "";
  }
}

customElements.define("dreo-card", DreoCard);
// another card uses the same name
if (!customElements.get("dreo-humidifier-card")) customElements.define("dreo-humidifier-card", DreoHumidifierCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "dreo-card",
  name: "Dreo Fan",
  description: "Power, speed, mode, oscillation, light and timer of a Dreo fan or air circulator, with the swing range on readable scales, set by dragging.",
  preview: true,
});
window.customCards.push({
  type: "dreo-humidifier-card",
  name: "Dreo Humidifier",
  description: "Humidity and target on a picture of a Dreo humidifier, with mode, mist, water level, light, timer and care.",
  preview: true,
});

console.info(`%c DREO-CARD %c ${CARD_VERSION} `, "font-weight: 700", "");
