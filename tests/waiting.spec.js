// A change shows at once, and when it fails or never arrives, the old state is back and everything works again.
const { test, expect } = require("card-tests");
const { OPEN, TYPE, hass, id, states } = require("./devices");

const PRESSED = "aria-pressed";
const CHECKED = "aria-checked";
// [device, control, its state attribute, what the device reports]
const CONTROLS = {
  power: ["circulator", "[data-power]", PRESSED, { fan: "off" }],
  preset: ["circulator", "[data-preset='sleep']", PRESSED, { fan: { attributes: { preset_mode: "sleep" } } }],
  "oscillation as two switches": ["circulator", "[data-mode='horizontal']", PRESSED, { "switch.vertically_oscillating": "off" }],
  "oscillation as a select": ["selectCirculator", "[data-mode='Horizontal']", PRESSED, { "select.oscillation_direction": "Horizontal" }],
  swing: ["tower", "[data-swing='off']", PRESSED, { fan: { attributes: { oscillating: false } } }],
  effect: ["circulator", "[data-effect='Breath']", PRESSED, { "light.rgb_light": { attributes: { effect: "Breath", brightness: null } } }],
  timer: ["circulator", "[data-timer='60']", PRESSED, { "number.timer_off": 60 }],
  setting: ["circulator", `[data-switch='${id("switch.child_lock")}']`, CHECKED, { "switch.child_lock": "on" }],
  "mode of the humidifier": ["humidifier", "[data-preset='sleep']", PRESSED, { humidifier: { attributes: { mode: "sleep", humidity: 50 } } }],
};
for (const [what, [name, selector, attribute, report]] of Object.entries(CONTROLS)) {
  const opposite = { true: "false", false: "true" };

  test(`${what}: shows at once and stays when the device reports it`, async ({ card, page }) => {
    await page.clock.install();
    await card.mount(TYPE[name], OPEN, hass(name));
    const control = card.get(selector);
    const before = await control.getAttribute(attribute);
    await control.click();
    await expect(control).toHaveAttribute(attribute, opposite[before]);
    await page.clock.runFor(1000);
    await card.set(states(report));
    await page.clock.runFor(20000);
    await expect(control).toHaveAttribute(attribute, opposite[before]);
    await expect(card.get(".msg")).toHaveCount(0);
    await card.expectRest("fog");
  });

  test(`${what}: back to the old state after an error or without an answer`, async ({ card, page }) => {
    await page.clock.install();
    await card.mount(TYPE[name], OPEN, hass(name));
    const control = card.get(selector);
    const before = await control.getAttribute(attribute);
    await card.answer({ error: "Not now" });
    await control.click();
    await page.clock.runFor(500);
    await expect(card.get(".msg")).toContainText("Not now");
    await expect(control).toHaveAttribute(attribute, before);
    await card.expectRest("fog");
    expect(await card.calls()).toHaveLength(1);

    await card.answer({});
    await control.click();
    await expect(card.get(".msg")).toHaveCount(0);
    await expect(control).toHaveAttribute(attribute, opposite[before]);
    await page.clock.runFor(20000);
    await expect(card.get(".msg")).toBeVisible();
    await expect(control).toHaveAttribute(attribute, before);
    await card.expectRest("fog");
    expect(await card.calls()).toHaveLength(1);
    await page.clock.runFor(30000);
    await expect(card.get(".msg")).toHaveCount(0);
  });
}

test("a limit that does not arrive is sent once more, then the old one is back", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("dreo-card", {}, hass("circulator"));
  const left = card.get("[data-role='left']");
  await left.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(left).toHaveAttribute("aria-valuenow", "-20");
  await page.clock.runFor(30000);
  expect((await card.calls()).map(({ data }) => data.value)).toEqual([-20, -20]);
  await expect(card.get(".msg")).toBeVisible();
  await expect(left).toHaveAttribute("aria-valuenow", "-15");
  await card.expectRest();
});
