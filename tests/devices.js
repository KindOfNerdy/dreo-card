// Made-up devices as the integrations describe them. Entities are named by the end of their id:
// { "fan": "on", "number.timer_on": 0 } stands for fan.demo and number.demo_timer_on.
const DEVICE = "demo-device";
const id = (key) => (key.includes(".") ? key.replace(".", ".demo_") : `${key}.demo`);
const states = (changes) => Object.fromEntries(Object.entries(changes).map(([key, value]) => [id(key), value]));

const number = (state, min, max, step) => ({ state, attributes: { min, max, step } });
const choice = (state, ...options) => ({ state, attributes: { options } });
const timers = { "number.timer_on": number(0, 0, 719, 1), "number.timer_off": number(0, 0, 719, 1) };
const switches = { "switch.child_lock": "off", "switch.display_auto_off": "off", "switch.panel_sound": "on" };
const angles = (left, right, up, down, h, v) => ({
  [left]: number(-15, -60, 60, 5),
  [right]: number(45, -60, 60, 5),
  [up]: number(40, -30, 90, 5),
  [down]: number(-5, -30, 90, 5),
  [h]: number(-20, -60, 60, 5),
  [v]: number(25, -30, 90, 5),
});
const light = {
  state: "on",
  attributes: {
    supported_color_modes: ["rgb"], effect_list: ["Constant", "Circle", "Breath"],
    effect: "Circle", brightness: 128, rgb_color: [255, 0, 0],
  },
};
const fan = (presets, more) => ({
  state: "on",
  attributes: { percentage: 44, percentage_step: 1, preset_mode: presets[0], preset_modes: presets, oscillating: true, supported_features: 59, ...more },
});

const DEVICES = {
  // hass-dreo: a switch per direction
  circulator: {
    model: "DR-HPF004S", // 9 speeds
    entities: {
      fan: fan(["normal", "natural", "sleep"], { temperature: 21.5 }),
      "switch.horizontally_oscillating": "on",
      "switch.vertically_oscillating": "on",
      ...angles(
        "number.horizontal_oscillation_angle_left", "number.horizontal_oscillation_angle_right",
        "number.vertical_oscillation_angle_top", "number.vertical_oscillation_angle_bottom",
        "number.horizontal_angle", "number.vertical_angle"
      ),
      "light.rgb_light": light,
      "select.rgb_effect_speed": choice("medium", "low", "medium", "high"),
      ...timers,
      ...switches,
      "switch.ionizer": { state: "off", attributes: { friendly_name: "Demo Ionizer" } }, // one the card has no text for
    },
  },
  // hass-dreoverse: one select for the direction, no timers; only the angles of the chosen mode have a value
  selectCirculator: {
    model: "DR-HPF004S",
    entities: {
      fan: fan(["Normal", "Sleep"], { supported_features: 57, oscillating: undefined }),
      "select.oscillation_direction": choice("Both", "Fixed", "Horizontal", "Vertical", "Both"),
      ...angles(
        "number.fan_oscrange_left", "number.fan_oscrange_right", "number.fan_oscrange_up", "number.fan_oscrange_down",
        "number.fan_angle_horizontal", "number.fan_angle_vertical"
      ),
      "number.fan_angle_horizontal": { state: "unavailable", attributes: { min: -60, max: 60, step: 5 } },
      "number.fan_angle_vertical": { state: "unavailable", attributes: { min: -30, max: 90, step: 5 } },
    },
  },
  // Swings or not, nothing else
  tower: { model: "DR-HAF004S", entities: { fan: fan(["normal", "auto"]), ...timers, ...switches } },
  humidifier: {
    model: "DR-HHM001S",
    entities: {
      humidifier: {
        state: "on",
        attributes: { mode: "auto", available_modes: ["normal", "auto", "sleep"], humidity: 55, current_humidity: 42, min_humidity: 30, max_humidity: 90 },
      },
      "number.fog_level": number(4, 0, 6, 1),
      "number.sleep_target_humidity": number(50, 30, 90, 1),
      "number.ambient_light_threshold_low": number(30, 15, 85, 1),
      "number.ambient_light_threshold_high": number(60, 15, 85, 1),
      "light.ambient_light": { state: "on", attributes: { supported_color_modes: ["brightness"], brightness: 255 } },
      "select.ambient_light_mode": choice("humidity", "humidity", "color"),
      "switch.warm_mist": "off",
      "binary_sensor.water_empty": "off",
      "sensor.target_humidity_reached": "no",
      "sensor.filter_life": 80,
      "sensor.filter_active": "active",
      "sensor.use_since_cleaning_hm": { state: 12, attributes: { unit_of_measurement: "h" } },
      "button.reset_filter": "unknown",
      ...timers,
      "switch.panel_sound": "on",
    },
  },
  // hass-dreoverse: in manual mode the target is the amount of mist
  plainHumidifier: {
    model: "DR-HHM001S",
    entities: {
      humidifier: {
        state: "on",
        attributes: { mode: "Manual", available_modes: ["Manual", "Auto"], humidity: 40, current_humidity: 42, min_humidity: 1, max_humidity: 100 },
      },
    },
  },
};
const TYPE = { circulator: "dreo-card", selectCirculator: "dreo-card", tower: "dreo-card", humidifier: "dreo-humidifier-card", plainHumidifier: "dreo-humidifier-card" };

// Everything unfolded, so that every control is there.
const OPEN = { open: ["angles", "care", "timer", "settings"] };

// Changes may name only what is different: { fan: { attributes: { percentage: 11 } } }.
const hass = (name, changes = {}, { platform = "dreo", device = {} } = {}) => {
  const { model, entities } = DEVICES[name];
  const full = (value) => (value !== null && typeof value === "object" ? value : { state: value });
  const all = { ...entities, ...changes };
  return {
    states: states(
      Object.fromEntries(
        Object.entries(all).map(([key, value]) => {
          const base = full(entities[key]);
          const own = full(value);
          return [key, { ...base, ...own, attributes: { ...base.attributes, ...own.attributes } }];
        })
      )
    ),
    entities: Object.fromEntries(Object.keys(all).map((key) => [id(key), { platform, device_id: DEVICE }])),
    devices: { [DEVICE]: { name: "Demo", model, ...device } },
  };
};

// Off: the fan keeps its values, the light goes with its own switch. Unavailable: nothing is left.
const off = (name) => ({ [name.toLowerCase().includes("humidifier") ? "humidifier" : "fan"]: "off" });
const unavailable = (name) => Object.fromEntries(Object.keys(DEVICES[name].entities).map((key) => [key, "unavailable"]));

module.exports = { DEVICE, DEVICES, OPEN, TYPE, hass, id, off, states, unavailable };
