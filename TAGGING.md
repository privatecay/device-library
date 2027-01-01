# Tagging rules

Tags are closed and methodical. The vocabulary lives in [`tags.json`](tags.json),
with a definition for every category and capability. `rules.test.js` enforces
these rules. Tags appear on a device's detail page, never on listing cards.

## Category: exactly one

`device.json` `category` answers "what would someone shop for this as?". Pick
the device's main job, not everything it can do.

| Category | Use it for |
| --- | --- |
| Displays | Chartplotters and multifunction displays |
| Autopilots | Autopilot computers and drives |
| Sensors | Devices whose main job is measuring and reporting |
| Digital switching | Modules that switch DC circuits over a network |
| Power | Batteries, chargers, converters and battery monitors |
| Propulsion | Engines, engine controllers, throttle and shift controls |
| Gateways | Devices whose main job is translating between networks |
| Audio | Stereos and audio sources |

## Capabilities: every sourced one

`device.json` `functions` holds the capability tags (the key name stays for the
simulator). For each real device, `specifications.json` `capabilities` maps the
same names, in the same order, to the source ids that establish them. Use
`"capture"` when only a captured log establishes one.

Tag a capability when **all** of these are true:

1. It meets the definition in `tags.json`.
2. A manufacturer source, or a captured log of this unit, shows it. A similar
   model, a companion device or a PGN definition is not evidence.
3. The device as sold under this model number does it. An optional accessory or
   add-on module does not count. A sensor input that is built in and documented
   for the purpose does count.

Complete beats short: a multisensor that measures depth, speed, temperature,
attitude and distance gets all five. Follow these consistently:

- A charger reporting its own voltage and current is not **Battery monitoring**.
- A display gets **Depth**, **Sonar** and **Water temperature** for its built-in
  sounder, and one capability per documented integration (autopilot, radar,
  AIS, engine data, switching, audio).
- A gateway gets **Protocol translation** plus each kind of data it translates.

## Protocols: never typed by hand

`protocols` is derived from what the device's ports carry, including
`"… via gateway"` for a port's `viaGateway`. Fix the ports, then copy the result
of `portProtocols()` from `tags.js`; the test tells you when they differ.

## Adding a new device

1. Choose the one category.
2. Read its sources and go down the capability list in `tags.json` in order.
3. Record each capability with its sources, then derive `protocols` from ports.
4. Run `npm test`.

Only add a category or capability when nothing existing fits. Give it a
definition in `tags.json`, and check whether other devices now qualify.
