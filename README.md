# Dreo Card

[![GitHub stars](https://img.shields.io/github/stars/KindOfNerdy/dreo-card?style=social)](https://github.com/KindOfNerdy/dreo-card)

> **Built with AI.** The code and docs of this card are written with AI. I test it on my own Dreo fans and humidifier.

Two Lovelace cards for Dreo devices: one for fans and air circulators, one for humidifiers. Everything the device can do in one place, from power and mode to light and timer. Colors, fonts and texts follow your Home Assistant theme and language (English and German included). Unofficial; not affiliated with or endorsed by Dreo, product names are trademarks of their respective owners.

<img src="docs/screenshot-en.png" alt="An air circulator with its angles as a graphic, one with sliders and the light on, and a fan that only swings sideways" width="640">

## The fan card

- **Only what your fan can do:** a simple fan gets speed, mode and oscillation on or off, an air circulator also its angles and its light.
- **Angles by dragging:** set the limits of the swing on two scales, or the direction while the fan stands still. Steps of 5°, at least 30° between two limits, just like the fan wants it. If you prefer it plain, show them as sliders.
- **Light:** color, white, brightness, effect and effect speed, also while the fan is off.
- **Timer:** switch off after a while, or on while the fan is off (with hass-dreo).
- **Settings:** child lock, display and button sounds.
- **Tidy:** angles, timer and settings fold, the light shows its controls only while it is on, and every part can be hidden. That also lets you split one fan over several cards.

## The humidifier card

<img src="docs/humidifier-en.png" alt="A humidifier in auto mode with its target as a handle on the picture of the device, and the same card with sliders and the light on" width="640">

- **The device as a gauge:** the strip on its front fills up to the humidity of the room, and the target sits on it as a handle to drag. The buttons next to it change it in steps of 1 %. A plain slider is there too.
- **What the mode needs:** a target in auto and sleep mode, each with its own value, the mist level in normal mode. Warm mist is a switch in the settings and shows in the picture.
- **Water and pauses:** tells you when the tank is empty and when the target is reached. The mist on the picture stops then, too.
- **Light:** brightness, and from which humidity on the color changes.
- **Care:** filter life with reset and the hours since the last cleaning. Timer and settings as with the fans.

In both cards a change shows right away and pulses until it is sent. If the device does not take it, the card says so.

## Requirements

- Home Assistant with one of the two Dreo integrations: [hass-dreo](https://github.com/JeffSteinbok/hass-dreo) (community) or [hass-dreoverse](https://github.com/dreo-team/hass-dreoverse) (official). The cards notice which one you use and show what it offers. For example, the timer comes with hass-dreo.
- The cards find the device and its entities by themselves, from the end of their unique IDs, so renaming the entities does not break them. With several fans or humidifiers, pick one with `device_id`.

## Installation

**Home Assistant 2026.11 and later (Marketplace):**

1. Add the repository (*Add from link*, `https://github.com/KindOfNerdy/dreo-card`):

   [![Open your Home Assistant instance and show your custom repositories in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repositories.svg)](https://my.home-assistant.io/redirect/marketplace_repositories/)

2. Install the cards:

   [![Open your Home Assistant instance and open this repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=KindOfNerdy&repository=dreo-card&category=plugin)

**Earlier versions:** add the repository in HACS as a custom repository of type *Dashboard*, then download it.

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=KindOfNerdy&repository=dreo-card&category=plugin)

## Usage

Add "Dreo Fan" or "Dreo Humidifier" from the card picker and set it up in the visual editor, or use YAML:

```yaml
type: custom:dreo-card
```

```yaml
type: custom:dreo-humidifier-card
```

## Options

### Fan: `custom:dreo-card`

| Option | Default | Description |
|---|---|---|
| `device_id` | first Dreo fan | The fan to show (the visual editor lets you pick it) |
| `name` | device name | Name shown in the card |
| `hide` | – | Parts to hide: `head`, `name`, `power`, `speed`, `preset` (mode), `modes` (oscillation), `scales` (angles), `light`, `timer`, `settings` |
| `angles` | `scale` | `scale` (graphic) or `slider` |
| `open` | `angles` | Sections open at first: `angles`, `timer`, `settings` |
| `speeds` | by model | Number of speeds, only if the card gets it wrong for your model |

### Humidifier: `custom:dreo-humidifier-card`

| Option | Default | Description |
|---|---|---|
| `device_id` | first Dreo humidifier | The humidifier to show (the visual editor lets you pick it) |
| `name` | device name | Name shown in the card |
| `hide` | – | Parts to hide: `head`, `name`, `power`, `preset` (mode), `humidity`, `target` (target and mist level), `water`, `light`, `care`, `timer`, `settings` |
| `humidity` | `picture` | `picture` (of the device) or `slider` |
| `open` | – | Sections open at first: `care`, `timer`, `settings` |

### Example

A card just for the light of a fan:

```yaml
type: custom:dreo-card
hide: [head, speed, preset, modes, scales, timer, settings]
```

## Good to know

- Mode, speed and the like would switch on a device that is off, so the cards only show them while it runs.
- Several angles changed in a row are sent one after the other, a moment apart. The integrations always write them together, and a second change too early would undo the first.
- Left and right are as seen from the front of the fan, the same as in the integrations.
- The fan card does not show where the fan is pointing while it swings, the integrations do not provide that.

## Support

Something does not work, or your Dreo device has no card yet? [Open an issue](https://github.com/KindOfNerdy/dreo-card/issues/new/choose).

If this saves you time, a ⭐ on GitHub helps others find the cards. And if you like, you can [buy me a coffee on Ko-fi](https://ko-fi.com/kindofnerdy) ☕
