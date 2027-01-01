# Changelog

## 0.2.5
- Ready for hass-dreo 3.0 and its new domain `dreo_community`
- Fixed: a tap while the device was switching on or off could do the opposite
- Fixed: holding Enter could confirm the filter reset

## 0.2.4
- Humidifiers: filter life and hours since cleaning are escaped before they are shown, like all other values

## 0.2.3
- The cards no longer flicker while you use them
- Brightness has a handle
- Brightness (while the light breathes) and effect speed (while it is constant) are grayed out, nothing jumps any more

## 0.2.2
- Fixed: with hass-dreo, changing something and right back again (on/off, mode, speed, light, switches, timer) could leave the device on the first choice

## 0.2.1
- Humidifiers: warm mist stands out in the picture, in the heating color of the theme

## 0.2.0
- New card for Dreo humidifiers (`custom:dreo-humidifier-card`): humidity and target, mode, mist level, warm mist, water level, light, care, timer and settings
- Fans: effect speed of the light with hass-dreo, once the integration offers it

## 0.1.0
- First version: power, speed, mode, oscillation with angles, light, timer and settings of Dreo fans and air circulators, with hass-dreo or hass-dreoverse
