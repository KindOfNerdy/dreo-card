// What a finger does on the cards.
const center = async (locator) => {
  const box = await locator.boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const drag = async (card, from, to) => {
  const { mouse } = card.page;
  await mouse.move(...from);
  await mouse.down();
  await mouse.move(...to, { steps: 8 });
  await mouse.up();
};

// Taps a bar at a share of its width.
const tap = async (card, role, share) => {
  const bar = card.get(`[data-slide='${role}']`);
  const { width, height } = await bar.boundingBox();
  await bar.click({ position: { x: width * share, y: height / 2 } });
};
const handle = (card, role) => card.get(`[data-role='${role}']`);

// Turns a handle of a round scale by some degrees around the fan in its middle, towards right or up.
const turn = async (card, role, degrees) => {
  const [x, y] = await center(handle(card, role));
  const [cx, cy] = await center(card.get(`svg:has([data-role='${role}']) .body`));
  const rad = (degrees * Math.PI) / 180;
  const to = [cx + (x - cx) * Math.cos(rad) + (y - cy) * Math.sin(rad), cy - (x - cx) * Math.sin(rad) + (y - cy) * Math.cos(rad)];
  await drag(card, [x, y], to);
};
// Moves a handle by a share of the scale it sits on: along a track, or up the front of the humidifier.
const move = async (card, role, share) => {
  const [x, y] = await center(handle(card, role));
  const track = card.get(`.track:has([data-role='${role}'])`);
  if (await track.count()) return drag(card, [x, y], [x + (await track.boundingBox()).width * share, y]);
  return drag(card, [x, y], [x, y - (await card.get(".strip").boundingBox()).height * share]);
};
const keys = async (card, selector, ...names) => {
  await card.get(selector).focus();
  for (const name of names) await card.page.keyboard.press(name);
};

module.exports = { handle, keys, move, tap, turn };
