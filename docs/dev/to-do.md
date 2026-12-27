# To-do

What we might do next. Nothing here is promised.
The aim is a better answer to "where is my Wi-Fi weak, and did my change
help?", not more screens. Older notes are in this file's git history.

## Try before deciding

- [ ] **Walls between points.** Draw walls, and let a reading count less on the
  other side. Don't subtract a loss: readings already include the walls. Hide
  some points in real surveys and keep this only if walls predict them better.
- [ ] **Walk survey without a floor plan** (@dpappo's `walk-survey` branch).
  Relies on an undocumented Apple sensor interface; talk to the author first.
- [ ] **Colour presets** such as Viridis, for colour-blind users.
- [ ] **Measuring without a mouse.** Taking a point needs a click on the plan.

## Remove

- [ ] The Windows `netsh` fallback
  ([#131](https://github.com/hnykda/wifi-heatmapper/pull/131)), once Windows
  users confirm the WLAN API works.

## Not planned

- **Predicting signal, or placing access points automatically:** without wall
  materials it is a convincing guess. Moving the router and measuring is better.
- **3D models, a channel planner, client reports:** other tools do these.
- **A native iPhone app** (#1): a second codebase.
- **Translations** (#173, #174), for now: every wording change would need
  translating.
