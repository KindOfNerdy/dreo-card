// The cards stay calm while the states change.
const { test, expect } = require("card-tests");
const { OPEN, TYPE, hass, id, states } = require("./devices");

// A change of every kind that leaves all the controls in place.
const CHANGES = {
  circulator: [
    { fan: { attributes: { percentage: 88 } } },
    { fan: { attributes: { preset_mode: "sleep", temperature: 22 } } },
    { "number.horizontal_oscillation_angle_left": -40, "number.timer_off": 30 },
    { "light.rgb_light": { attributes: { effect: "Breath", brightness: null } } },
    { "light.rgb_light": { attributes: { effect: "Constant", brightness: 255, rgb_color: [255, 255, 255] } } },
    { "switch.child_lock": "on" },
  ],
  tower: [{ fan: { attributes: { oscillating: false } } }],
  humidifier: [
    { humidifier: { attributes: { current_humidity: 48 } } },
    { humidifier: { attributes: { mode: "sleep", humidity: 50 } } },
    { "light.ambient_light": { attributes: { brightness: 127 } }, "sensor.filter_life": 79 },
  ],
};
const LOOKS = [
  ["circulator", {}],
  ["circulator", { angles: "slider" }],
  ["tower", {}],
  ["humidifier", {}],
  ["humidifier", { humidity: "slider" }],
];
for (const [name, look] of LOOKS) {
  const title = [name, ...Object.values(look)].join(" ");

  test(`${title}: changes update the elements instead of building them anew`, async ({ card }) => {
    await card.mount(TYPE[name], { ...OPEN, ...look }, hass(name));
    for (const change of CHANGES[name]) await card.expectKept("button, ha-icon, [data-slide], [data-role], .row", states(change));
  });

  test(`${title}: nothing moves`, async ({ card }) => {
    await card.mount(TYPE[name], { ...OPEN, ...look }, hass(name));
    await card.expectStill(".fold >> nth=-1", ...CHANGES[name].map(states));
  });

  test(`${title}: other devices do not matter`, async ({ card }) => {
    await card.mount(TYPE[name], { ...OPEN, ...look }, hass(name));
    await card.expectUntouched({ "light.other": "on" });
  });
}

test("a report does not take the handle from under the finger", async ({ card, page }) => {
  await card.mount("dreo-card", {}, hass("circulator"));
  const left = card.get("[data-role='left']");
  const box = await left.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 30, box.y, { steps: 5 });
  const held = await left.getAttribute("aria-valuenow");
  await card.expectKept("[data-role]", states({ fan: { attributes: { percentage: 11 } } }));
  await expect(left).toHaveAttribute("aria-valuenow", held);
  await page.mouse.up();
  expect((await card.calls()).map(({ data }) => String(data.value))).toEqual([held]);
});

test("the keyboard keeps its place when the card draws again", async ({ card }) => {
  await card.mount("dreo-card", OPEN, hass("circulator"));
  for (const selector of ["[data-preset='sleep']", "[data-role='left']", "[data-power]"]) {
    await card.get(selector).focus();
    await card.set(states({ "light.rgb_light": "off" }));
    await expect(card.get(selector)).toBeFocused();
    await card.set(states({ "light.rgb_light": "on" }));
  }
});

test("the keyboard stays at its switch when one above it goes away", async ({ card, page }) => {
  await card.mount("dreo-card", OPEN, hass("circulator"));
  const all = await card.get(".row [data-switch]").evaluateAll((els) => els.map((el) => el.dataset.switch));
  const second = card.get(`[data-switch='${all[1]}']`);
  await second.focus();
  await card.set({ [all[0].startsWith("switch.") ? all[0] : id(`switch.${all[0]}`)]: "unavailable" });
  await expect(card.get(".row [data-switch]")).toHaveCount(all.length - 1);
  await expect(second).toBeFocused();
});

test("what card-mod adds to the card stays", async ({ card }) => {
  await card.mount("dreo-card", OPEN, hass("circulator"));
  await card.get("ha-card").evaluate((el) => el.append(document.createElement("card-mod")));
  await card.expectKept("card-mod", states({ fan: "off" }));
});
