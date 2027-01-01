// Changes that follow each other quickly all arrive, and in the right order.
const { test, expect } = require("card-tests");
const { OPEN, TYPE, hass, id, states } = require("./devices");
const { handle, keys, turn } = require("./hands");

const LEFT = "number.horizontal_oscillation_angle_left";
const RIGHT = "number.horizontal_oscillation_angle_right";
const names = (calls) => calls.map(({ service, data }) => `${service} ${data.entity_id}`);

test.beforeEach(({ page }) => page.clock.install());

// The integration sends nothing when a value is the one the device last reported.
test("changing something and right back waits for the report in between", async ({ card, page }) => {
  await card.mount("dreo-card", {}, hass("circulator"));
  await card.get("[data-preset='sleep']").click();
  await card.get("[data-preset='normal']").click();
  await page.clock.runFor(1000);
  expect((await card.calls()).map(({ data }) => data.preset_mode)).toEqual(["sleep"]);
  await expect(card.get("[data-preset='normal']")).toHaveAttribute("aria-pressed", "true");
  await card.set(states({ fan: { attributes: { preset_mode: "sleep" } } }));
  await page.clock.runFor(1000);
  expect((await card.calls()).map(({ data }) => data.preset_mode)).toEqual(["normal"]);
});

// The light knows only some levels and may report another one than was sent.
test("brighter and back: dimming waits until the light has moved", async ({ card, page }) => {
  const sent = async () => (await card.calls()).map(({ data }) => data.brightness);
  await card.mount("dreo-card", OPEN, hass("circulator"));
  await keys(card, "[data-slide='bright']", "End");
  await page.clock.runFor(1000);
  expect(await sent()).toEqual([255]);
  await keys(card, "[data-slide='bright']", "Home");
  await page.clock.runFor(1000);
  expect(await sent()).toEqual([]);
  await card.set(states({ "light.rgb_light": { attributes: { brightness: 230 } } }));
  await page.clock.runFor(1000);
  expect(await sent()).toEqual([13]);
});

test("off stays off: what still waits is dropped", async ({ card, page }) => {
  await card.mount("dreo-card", OPEN, hass("circulator"));
  await keys(card, "[data-slide='speed']", "ArrowRight");
  await card.get("[data-power]").click();
  await card.get("[data-preset='sleep']").click();
  await page.clock.runFor(5000);
  expect(names(await card.calls())).toEqual([`fan.turn_off ${id("fan")}`]);
});

// The integration works out the second switch from what the fan last reported.
test("another direction: first on, then off, each after the report of the other", async ({ card, page }) => {
  const [h, v] = [id("switch.horizontally_oscillating"), id("switch.vertically_oscillating")];
  await card.mount("dreo-card", {}, hass("circulator", { "switch.vertically_oscillating": "off" }));
  await card.get("[data-mode='vertical']").click();
  await page.clock.runFor(1000);
  expect(names(await card.calls())).toEqual([`switch.turn_on ${v}`]);
  await card.set({ [v]: "on" });
  await page.clock.runFor(1000);
  expect(names(await card.calls())).toEqual([`switch.turn_off ${h}`]);
  await card.set({ [h]: "off" });
  await page.clock.runFor(1000);
  await expect(card.get("[data-mode='vertical']")).toHaveAttribute("aria-pressed", "true");
  await card.expectRest();
});

// Both limits move to the other side while the first step is on its way: the left one must not
// overtake the right one.
test("two limits are written one after the other and keep their distance", async ({ card, page }) => {
  await card.mount("dreo-card", {}, hass("circulator", { [LEFT]: -60, [RIGHT]: -25 }));
  await turn(card, "left", 5);
  await turn(card, "right", 85);
  await turn(card, "left", 85);
  for (const [role, value] of [[LEFT, -55], [RIGHT, 60], [LEFT, 30]]) {
    await page.clock.runFor(1000);
    expect(await card.calls()).toEqual([{ service: "number.set_value", data: { entity_id: id(role), value } }]);
    await card.set(states({ [role]: value }));
  }
  await page.clock.runFor(1000);
  await card.expectRest();
});

// The integration writes a target to the mode the device last reported.
test("a target waits for the mode it is meant for", async ({ card, page }) => {
  await card.mount("dreo-humidifier-card", {}, hass("humidifier"));
  await card.get("[data-preset='sleep']").click();
  await expect(handle(card, "target")).toHaveAttribute("aria-valuenow", "50");
  await card.get("[data-step='1']").click();
  await page.clock.runFor(2000);
  expect((await card.calls()).map(({ service }) => service)).toEqual(["humidifier.set_mode"]);
  await card.set(states({ humidifier: { attributes: { mode: "sleep", humidity: 50 } } }));
  await page.clock.runFor(1000);
  expect(await card.calls()).toEqual([{ service: "humidifier.set_humidity", data: { entity_id: id("humidifier"), humidity: 51 } }]);
});

// A report may come between pressing and letting go.
const FLIPS = {
  "off while it goes off": ["circulator", "[data-power]", { fan: "off" }],
  "off for a switch that goes off": ["circulator", "[data-switch='light']", { "light.rgb_light": "off" }],
  "off while the humidifier goes off": ["humidifier", "[data-power]", { humidifier: "off" }],
  "the timer to turn off while it goes off": ["tower", "[data-timer='60']", { fan: "off" }, { hide: ["speed", "preset", "modes", "scales"] }],
};
for (const [what, [name, selector, change, config]] of Object.entries(FLIPS)) {
  test(`a tap never means the opposite of what was shown: ${what}`, async ({ card, page }) => {
    await card.mount(TYPE[name], { ...OPEN, ...config }, hass(name));
    await card.get(selector).hover();
    await page.mouse.down();
    await card.set(states(change));
    await page.mouse.up();
    await page.clock.runFor(1000);
    expect(await card.calls()).toEqual([]);
  });
}
