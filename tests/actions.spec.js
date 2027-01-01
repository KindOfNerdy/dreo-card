// Every control sends exactly the right command.
const { test, expect } = require("card-tests");
const { OPEN, TYPE, hass, id } = require("./devices");
const { handle, keys, move, tap, turn } = require("./hands");

const press = (selector) => (card) => card.get(selector).click();
const FIXED = { "switch.horizontally_oscillating": "off", "switch.vertically_oscillating": "off" };
const MANUAL = { humidifier: { attributes: { mode: "normal" } } };
const LEFT = "number.horizontal_oscillation_angle_left";
const UP = "number.vertical_oscillation_angle_top";

// [what, changes, what the user does, action, entity, its data]
const CASES = {
  circulator: [
    ["power off", {}, press("[data-power]"), "fan.turn_off", "fan"],
    ["power on", { fan: "off" }, press("[data-power]"), "fan.turn_on", "fan"],
    ["speed", {}, (card) => tap(card, "speed", 0.75), "fan.set_percentage", "fan", { percentage: 77 }],
    ["preset mode", {}, press("[data-preset='sleep']"), "fan.set_preset_mode", "fan", { preset_mode: "sleep" }],
    ["left limit", {}, (card) => turn(card, "left", -25), "number.set_value", LEFT, { value: -40 }],
    ["left limit, kept away from the right one", {}, (card) => turn(card, "left", 60), "number.set_value", LEFT, { value: 15 }],
    ["left limit, not beyond the scale", {}, (card) => turn(card, "left", -90), "number.set_value", LEFT, { value: -60 }],
    ["upper limit", {}, (card) => turn(card, "up", 20), "number.set_value", UP, { value: 60 }],
    ["direction", FIXED, (card) => turn(card, "angle_h", 50), "number.set_value", "number.horizontal_angle", { value: 30 }],
    ["light off", {}, press("[data-switch='light']"), "light.turn_off", "light.rgb_light"],
    ["light on", { "light.rgb_light": "off" }, press("[data-switch='light']"), "light.turn_on", "light.rgb_light"],
    ["brightness", {}, (card) => tap(card, "bright", 0.8), "light.turn_on", "light.rgb_light", { brightness: 204 }],
    ["white", {}, press("[data-hue='white']"), "light.turn_on", "light.rgb_light", { rgb_color: [255, 255, 255] }],
    ["effect", {}, press("[data-effect='Breath']"), "light.turn_on", "light.rgb_light", { effect: "Breath" }],
    ["speed of the effect", {}, press("[data-tempo='high']"), "select.select_option", "select.rgb_effect_speed", { option: "high" }],
    ["timer to turn off", {}, press("[data-timer='120']"), "number.set_value", "number.timer_off", { value: 120 }],
    ["timer to turn on", { fan: "off" }, press("[data-timer='60']"), "number.set_value", "number.timer_on", { value: 60 }],
    ["setting", {}, press(`[data-switch='${id("switch.child_lock")}']`), "switch.turn_on", "switch.child_lock"],
  ],
  selectCirculator: [
    ["oscillation", {}, press("[data-mode='Horizontal']"), "select.select_option", "select.oscillation_direction", { option: "Horizontal" }],
  ],
  tower: [
    ["oscillation", {}, press("[data-swing='off']"), "fan.oscillate", "fan", { oscillating: false }],
  ],
  humidifier: [
    ["power off", {}, press("[data-power]"), "humidifier.turn_off", "humidifier"],
    ["mode", {}, press("[data-preset='sleep']"), "humidifier.set_mode", "humidifier", { mode: "sleep" }],
    ["target on the picture", {}, (card) => move(card, "target", 0.1), "humidifier.set_humidity", "humidifier", { humidity: 65 }],
    ["mist", MANUAL, (card) => tap(card, "mist", 0.3), "number.set_value", "number.fog_level", { value: 2 }],
    ["warm mist", {}, press("[data-switch='warm']"), "switch.turn_on", "switch.warm_mist"],
    ["brightness", {}, press("[data-glow='low']"), "light.turn_on", "light.ambient_light", { brightness: 127 }],
    ["light color", {}, press("[data-shade='color']"), "select.select_option", "select.ambient_light_mode", { option: "color" }],
    ["lower limit of the light, kept away from the upper one", {}, (card) => move(card, "low", 0.5),
      "number.set_value", "number.ambient_light_threshold_low", { value: 55 }],
  ],
  plainHumidifier: [
    ["mist", {}, (card) => tap(card, "mist", 0.7), "humidifier.set_humidity", "humidifier", { humidity: 70 }],
  ],
};
for (const [name, cases] of Object.entries(CASES)) {
  for (const [what, changes, act, service, entity, data] of cases) {
    test(`${name}: ${what}`, async ({ card }) => {
      await card.mount(TYPE[name], OPEN, hass(name, changes));
      await act(card);
      expect(await card.calls()).toEqual([{ service, data: { entity_id: id(entity), ...data } }]);
    });
  }
}

// The other look of each card
for (const [name, config, role, share, service, entity, data] of [
  ["circulator", { angles: "slider" }, "left", -25 / 120, "number.set_value", LEFT, { value: -40 }],
  ["humidifier", { humidity: "slider" }, "target", 0.1, "humidifier.set_humidity", "humidifier", { humidity: 65 }],
]) {
  test(`${name} as slider: ${role}`, async ({ card }) => {
    await card.mount(TYPE[name], config, hass(name));
    await move(card, role, share);
    expect(await card.calls()).toEqual([{ service, data: { entity_id: id(entity), ...data } }]);
  });
}

// Home and End go as far as the device allows, several keys become one command.
const ENDS = {
  circulator: [
    ["[data-slide='speed']", ({ percentage }) => percentage, 11, 100],
    ["[data-slide='bright']", ({ brightness }) => brightness, 13, 255],
    ["[data-role='left']", ({ value }) => value, -60, 15],
    ["[data-role='right']", ({ value }) => value, 15, 60],
    ["[data-role='up']", ({ value }) => value, 25, 90],
    ["[data-role='down']", ({ value }) => value, -30, 10],
  ],
  humidifier: [
    ["[data-role='target']", ({ humidity }) => humidity, 30, 90],
    ["[data-role='low']", ({ value }) => value, 15, 55],
    ["[data-role='high']", ({ value }) => value, 35, 85],
  ],
};
for (const [name, cases] of Object.entries(ENDS)) {
  for (const [selector, value, min, max] of cases) {
    test(`${name}: keys on ${selector} stay within the limits`, async ({ card, page }) => {
      await page.clock.install();
      for (const [key, end] of [["Home", min], ["End", max]]) {
        await card.mount(TYPE[name], OPEN, hass(name));
        await keys(card, selector, key, key);
        await page.clock.runFor(1000);
        expect((await card.calls()).map(({ data }) => value(data)), key).toEqual([end]);
        await page.evaluate(() => document.querySelector("dreo-card, dreo-humidifier-card").remove());
      }
    });
  }
}

test("color: several keys become one command", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("dreo-card", OPEN, hass("circulator"));
  await keys(card, "[data-slide='hue']", ...Array(12).fill("ArrowRight"));
  await page.clock.runFor(1000);
  expect(await card.calls()).toEqual([{ service: "light.turn_on", data: { entity_id: id("light.rgb_light"), rgb_color: [0, 255, 0] } }]);
});

test("plus and minus change the target and stop at its limits", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("dreo-humidifier-card", {}, hass("humidifier", { humidifier: { attributes: { humidity: 88 } } }));
  for (let i = 0; i < 2; i++) await card.get("[data-step='1']").click();
  await expect(card.get("[data-step='1']")).toBeDisabled();
  await page.clock.runFor(1000);
  expect(await card.calls()).toEqual([{ service: "humidifier.set_humidity", data: { entity_id: id("humidifier"), humidity: 90 } }]);
});

test("resetting the filter needs a second tap within five seconds", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("dreo-humidifier-card", OPEN, hass("humidifier"));
  const reset = card.get("[data-press='reset']");
  const before = await reset.textContent();
  await reset.click();
  await expect(reset).not.toHaveText(before);
  await page.clock.runFor(5000);
  await expect(reset).toHaveText(before);
  await reset.click();
  expect(await card.calls()).toEqual([]);
  await reset.click();
  expect(await card.calls()).toEqual([{ service: "button.press", data: { entity_id: id("button.reset_filter") } }]);
});

test("a handle that is dragged sends nothing before it is let go", async ({ card, page }) => {
  await card.mount("dreo-card", OPEN, hass("circulator"));
  const box = await handle(card, "left").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 30, box.y, { steps: 5 });
  await expect(handle(card, "left")).not.toHaveAttribute("aria-valuenow", "-15");
  expect(await card.calls()).toEqual([]);
  await page.mouse.up();
  expect(await card.calls()).toHaveLength(1);
});

test("a held key presses a button once, plus and minus go on", async ({ card, page }) => {
  const hold = async (selector) => {
    await card.get(selector).focus();
    for (let i = 0; i < 4; i++) await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
  };
  await card.mount("dreo-humidifier-card", OPEN, hass("humidifier"));
  await hold("[data-press='reset']");
  expect(await card.calls()).toEqual([]);
  await hold("[data-power]");
  expect((await card.calls()).map(({ service }) => service)).toEqual(["humidifier.turn_off"]);

  await card.mount("dreo-humidifier-card", OPEN, hass("humidifier"));
  await hold("[data-step='1']");
  await expect(handle(card, "target")).toHaveAttribute("aria-valuenow", "59");
});
