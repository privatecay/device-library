# PrivateCay Device Library

Browse [manufacturers](manufacturers) for marine instruments, function tags,
protocols and simulated NMEA 2000 measurements. These profiles describe what
[Marine Instrument Lab](https://github.com/privatecay/marine-instrument-lab)
can reproduce, not the full specification of each product. A profile may
represent a gateway's output instead of a device directly on the bus.

## Use the data

The JSON files are the source of truth. Node 22+ can also load the whole
catalog with no build step or third-party dependencies:

```js
import { catalog, simulations } from "./index.js";

const sensor = catalog.manufacturers.Airmar.DST810;
console.log(sensor.functions, simulations[sensor.profile].fields);
```

`instruments.svg` contains original illustrations indexed by profile ID, each
with a `0 0 200 120` viewBox. They are illustrative, not installation drawings.

## Add an instrument

1. Copy [the DST810 example](manufacturers/airmar/dst810) to
   `manufacturers/<manufacturer>/<model>/` using lowercase, hyphenated slugs.
2. Set the display names, stable unique profile ID, description, functions,
   protocols and simulated PGNs in `device.json`. Add an original SVG symbol
   matching the profile ID. Include sources for factual changes in your PR.
3. For a catalog-only entry omit `simulation.json` and use `simulatedPGNs: []`.
   For a simulator profile include editable fields, valid defaults and
   simulated sender information. New message behavior belongs in Marine
   Instrument Lab, not this repository.
4. Run `node --test` and check the illustration in the simulator.

Do not contribute boat exports, real serial numbers, network addresses,
customer captures or artwork you do not have permission to share.
