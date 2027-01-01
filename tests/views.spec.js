// What each card offers in each state of the device, and that it fits there.
const { test, expect } = require("card-tests");
const { OPEN, TYPE, hass, id, off, states, unavailable } = require("./devices");

// Controls that can be used: bars, handles, switches and sections by their name, the others by their kind.
const offered = (card) =>
  card.get(":is(button, [data-slide], [data-role]):not([disabled], [inert] *)").evaluateAll((all) => [
    ...new Set(all.map((el) => {
      const [kind, value] = Object.entries(el.dataset)[0];
      return ["slide", "role", "switch", "fold"].includes(kind) ? value.replace("switch.demo_", "") : kind;
    })),
  ].sort());
const SWITCHES = ["child_lock", "display_auto_off", "panel_sound"];
const LIMITS = ["left", "right", "up", "down"];
const LIGHT = ["light", "hue", "bright", "effect", "tempo"];

// [device, state, changes, controls]
const VIEWS = [
  ["circulator", "on", {}, ["power", "speed", "preset", "mode", "angles", ...LIMITS, ...LIGHT, "timer", "settings", ...SWITCHES, "ionizer"]],
  ["circulator", "on, swings horizontally", { "switch.vertically_oscillating": "off", "light.rgb_light": "off" },
    ["power", "speed", "preset", "mode", "angles", "left", "right", "light", "timer", "settings", ...SWITCHES, "ionizer"]],
  ["circulator", "on, fixed", { "switch.horizontally_oscillating": "off", "switch.vertically_oscillating": "off", "light.rgb_light": "off" },
    ["power", "speed", "preset", "mode", "angles", "angle_h", "angle_v", "light", "timer", "settings", ...SWITCHES, "ionizer"]],
  ["circulator", "off", off("circulator"), ["power", ...LIGHT, "timer", "settings", ...SWITCHES, "ionizer"]],
  ["circulator", "unavailable", unavailable("circulator"), []],
  ["selectCirculator", "on", {}, ["power", "speed", "preset", "mode", "angles", ...LIMITS]],
  ["selectCirculator", "off", off("selectCirculator"), ["power"]],
  ["selectCirculator", "unavailable", unavailable("selectCirculator"), []],
  ["tower", "on", {}, ["power", "speed", "preset", "swing", "timer", "settings", ...SWITCHES]],
  ["tower", "off", off("tower"), ["power", "timer", "settings", ...SWITCHES]],
  ["tower", "unavailable", unavailable("tower"), []],
  ["humidifier", "on", {}, ["power", "preset", "target", "step", "light", "glow", "shade", "low", "high", "care", "press", "timer", "settings", "warm", "panel_sound"]],
  ["humidifier", "on, without a target", { humidifier: { attributes: { mode: "normal" } }, "light.ambient_light": "off" },
    ["power", "preset", "mist", "light", "care", "press", "timer", "settings", "warm", "panel_sound"]],
  ["humidifier", "off", off("humidifier"), ["power", "light", "glow", "shade", "low", "high", "care", "press", "timer", "settings", "panel_sound"]],
  ["humidifier", "unavailable", unavailable("humidifier"), []],
  ["plainHumidifier", "on", {}, ["power", "preset", "mist"]],
  ["plainHumidifier", "off", off("plainHumidifier"), ["power"]],
  ["plainHumidifier", "unavailable", unavailable("plainHumidifier"), []],
];
// The text of a key that does not exist is the key itself, e.g. w_warm.
const rawKeys = (card) =>
  card.get("*").evaluateAll((all) =>
    all.flatMap((el) => [el.childElementCount ? "" : el.textContent, el.getAttribute("aria-label") || ""]).filter((text) => /^[a-z]+_\w+$/.test(text.trim()))
  );

for (const language of ["en", "de"]) {
  for (const [name, state, changes, controls] of VIEWS) {
    test(`${name} ${state} (${language})`, async ({ card }) => {
      await card.mount(TYPE[name], OPEN, { ...hass(name), language });
      await card.set(states(changes));
      expect(await offered(card)).toEqual([...controls].sort());
      expect(await rawKeys(card)).toEqual([]);
      await card.expectRest("fog");
      await card.expectFits();
    });
  }
}

for (const [name, look] of [["circulator", { angles: "slider" }], ["humidifier", { humidity: "slider" }]]) {
  test(`${name} as sliders offers the same handles and fits`, async ({ card }) => {
    await card.mount(TYPE[name], { ...OPEN, ...look }, hass(name));
    const roles = (await offered(card)).filter((control) => [...LIMITS, "target"].includes(control));
    expect(roles).toEqual(name === "circulator" ? [...LIMITS].sort() : ["target"]);
    await card.expectFits();
  });
}

test("a light that breathes has no brightness, a constant one no speed", async ({ card }) => {
  await card.mount("dreo-card", OPEN, hass("circulator"));
  for (const [effect, missing] of [["Breath", "bright"], ["Constant", "tempo"]]) {
    await card.set(states({ "light.rgb_light": { attributes: { effect } } }));
    const now = await offered(card);
    expect(LIGHT.filter((control) => !now.includes(control)), effect).toEqual([missing]);
  }
});

test("the number of speeds follows the model and the option", async ({ card }) => {
  const max = () => card.get("[data-slide='speed']").getAttribute("aria-valuemax");
  await card.mount("dreo-card", {}, hass("circulator"));
  expect(await max()).toBe("9");
  await card.page.evaluate(() => document.querySelector("dreo-card").setConfig({ type: "custom:dreo-card", speeds: 5 }));
  expect(await max()).toBe("5");
});

test("everything can be hidden", async ({ card, page }) => {
  for (const name of ["circulator", "humidifier"]) {
    const parts = await page.evaluate(async (type) => (await customElements.whenDefined(type)).PARTS, TYPE[name]);
    // without anything else the head stays, or the card would be empty
    await card.mount(TYPE[name], { ...OPEN, hide: parts }, hass(name));
    await expect(card.get(":is(button, [data-slide], [data-role])"), name).toHaveCount(0);
    await expect(card.get(".head"), name).toBeVisible();
  }
});

test("sections open and close", async ({ card }) => {
  await card.mount("dreo-card", {}, hass("circulator"));
  const timer = card.get("[data-fold='timer']");
  await expect(card.get("[data-timer]")).toHaveCount(0);
  await timer.click();
  await expect(card.get("[data-timer]")).not.toHaveCount(0);
  await timer.click();
  await expect(card.get("[data-timer]")).toHaveCount(0);
});

test("no water: the humidifier says so and makes no mist", async ({ card }) => {
  await card.mount("dreo-humidifier-card", {}, hass("humidifier"));
  await expect(card.get(".fog")).toHaveCount(1);
  await card.set(states({ "binary_sensor.water_empty": "on" }));
  await expect(card.get(".status")).toHaveText("Tank empty");
  await expect(card.get(".fog")).toHaveCount(0);
});

test.describe("which device", () => {
  test("found under both domains of hass-dreo", async ({ card }) => {
    for (const [name, platform] of [["circulator", "dreo"], ["circulator", "dreo_community"], ["humidifier", "dreo_community"]]) {
      await card.mount(TYPE[name], {}, hass(name, {}, { platform }));
      await expect(card.get("[data-power]"), `${name} ${platform}`).toBeEnabled();
      await card.page.evaluate((type) => document.querySelector(type).remove(), TYPE[name]);
    }
  });

  test("a renamed entity is found by its unique_id", async ({ card }) => {
    const data = hass("tower");
    const [was, now] = [id("number.timer_off"), "number.bedtime"];
    for (const part of [data.states, data.entities]) {
      part[now] = part[was];
      delete part[was];
    }
    await card.answer({ ws: { "config/entity_registry/get_entries": { [now]: { unique_id: "DEMO-Timer Off" } } } });
    await card.mount("dreo-card", OPEN, data);
    await card.get("[data-timer='60']").click();
    expect(await card.calls()).toEqual([{ service: "number.set_value", data: { entity_id: now, value: 60 } }]);
  });

  test("of two the one from the config", async ({ card }) => {
    const data = hass("tower");
    data.devices.second = { name: "Second", model: "DR-HAF004S" };
    data.states["fan.second"] = data.states[id("fan")];
    data.entities["fan.second"] = { platform: "dreo", device_id: "second" };
    await card.mount("dreo-card", { device_id: "second" }, data);
    await expect(card.get(".name")).toContainText("Second");
    await card.get("[data-power]").click();
    expect(await card.calls()).toEqual([{ service: "fan.turn_off", data: { entity_id: "fan.second" } }]);
  });

  test("another integration, another kind of device or none: the card says so", async ({ card }) => {
    const dry = hass("humidifier", { humidifier: { attributes: { device_class: "dehumidifier" } } });
    for (const [type, data] of [
      ["dreo-card", hass("circulator", {}, { platform: "other" })],
      ["dreo-card", hass("humidifier")],
      ["dreo-humidifier-card", dry],
      ["dreo-humidifier-card", { states: {} }],
    ]) {
      await card.mount(type, {}, data);
      await expect(card.get(".note")).toBeVisible();
      await expect(card.get("button")).toHaveCount(0);
      await card.page.evaluate((t) => document.querySelector(t).remove(), type);
    }
  });
});

test("whatever a device reports is text, not HTML", async ({ card }) => {
  const bad = `<b class="bad">x</b>`;
  const attributes = { preset_mode: bad, preset_modes: [bad, "sleep"] };
  const fan = { fan: { attributes }, "switch.ionizer": { attributes: { friendly_name: bad } }, "light.rgb_light": { attributes: { effect: bad, effect_list: [bad] } } };
  await card.mount("dreo-card", OPEN, hass("circulator", fan, { device: { name: bad } }));
  await expect(card.get(".name")).toContainText(bad);
  await expect(card.get(".bad")).toHaveCount(0);

  const humidifier = {
    humidifier: { attributes: { mode: bad, available_modes: [bad] } },
    "sensor.filter_life": bad,
    "sensor.use_since_cleaning_hm": { state: bad, attributes: { unit_of_measurement: bad } },
  };
  await card.mount("dreo-humidifier-card", OPEN, hass("humidifier", humidifier));
  await expect(card.get("[data-fold='care']")).toContainText(bad);
  await expect(card.get(".bad")).toHaveCount(0);
});

test("the editor has a text for everything", async ({ page, card }) => {
  await card.mount("dreo-card", {}, hass("circulator"));
  for (const type of ["dreo-card", "dreo-humidifier-card"]) {
    const labels = await page.evaluate((t) => {
      const { schema, computeLabel } = customElements.get(t).getConfigForm();
      return schema.flatMap((field) => [computeLabel(field), ...(field.selector.select?.options || []).map((option) => option.label)]);
    }, type);
    expect(labels.filter((label) => !label || /^[a-z]+_\w+$/.test(label)), type).toEqual([]);
  }
});
