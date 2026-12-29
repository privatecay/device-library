# Marine Equipment Library

**[Browse the live device catalog](https://privatecay.github.io/marine-equipment-library/)** ·
[Search NMEA 2000 PGNs](https://privatecay.github.io/marine-equipment-library/pgns/)

This is the growing source catalog for
[Marine Equipment Simulator](https://github.com/privatecay/marine-equipment-simulator).
It supplies device records, illustrations and NMEA 2000 simulation profiles
for building virtual boats. Marine Equipment Simulator uses a pinned version of
the library, so a newly listed device may not yet be available to simulate.

You can search and compare equipment on the website without installing the
simulator. Each [model record](manufacturers) collects specifications, sources
and open questions. We list equipment as soon as it's identified and add
verified details over time. `NA` means we couldn't locate a value, not zero
or not applicable.

## Preview locally

Use Node 24 and npm. If you use nvm, run `nvm install` in the repository
root to select the same version as GitHub Actions. Run `npm run preview` and open
[the local library](http://127.0.0.1:4173/). No dependency installation,
simulator or Conn checkout is required. Run `npm run build` after edits
and refresh. The generated `dist/` directory can be served under any base path.

- Press `/` to search by model, alias, identifier, function, protocol or PGN.
  Filters and search terms are saved in the URL. The voltage filter uses
  documented supply ratings, not simulated readings.
- Select **Compare** on two to four devices. The comparison URL includes the
  selected profiles. Device permalinks use `devices/<profile>/`, so keep IDs stable.
- Metric/imperial display is a local preference. Converted quantities are
  rounded; original source text is preserved.
- The theme follows the system light or dark setting until you choose Light
  or Dark in the header; choose System to follow it again. The site shares its
  look and `site/theme.js` with Marine Equipment Simulator, so keep the two in step.
- Branded products use [reviewed model-specific artwork](EQUIPMENT_SPEC.md#2-produce-the-image-set)
  marked `status: "approved"` in `views`. Only `front` is a primary image.
  Without one, the site shows a category icon, never a simulator substitute.
  Only Generic fixtures use the simulator sprite. Remote photo references stay
  in the catalog records for research and are not published as site links.
  Off-site links open in a new window.

### NMEA 2000 PGNs

Open the [PGN directory](https://privatecay.github.io/marine-equipment-library/pgns/) to search by decimal or hexadecimal
number, name, field or device. Filter by native transmit/receive support,
gateway translation or simulator output. Each `pgns/<number>/` page links
back to the relevant devices. For example, [127508](https://privatecay.github.io/marine-equipment-library/pgns/127508/)
shows the Control 1's native battery voltage field and the SmartShunt's
gateway and simulated messages separately. **Reference only** links connect a
documented function to a related standard field when the model's PGNs are
unknown. They are excluded from device support counts and filters.

The site uses a local, reduced copy of [CANboat v10.0.0](https://github.com/canboat/canboat/tree/v10.0.0)
([Apache 2.0 and attribution](site/canboat-license.txt)), not the official NMEA
standard. Its field definitions and reference intervals are not evidence that a
device implements a particular variant, field or rate. New device records are
indexed at build time even if a PGN is absent from the reference.

To refresh the definitions, review the release and license, update the pinned
version in `scripts/import-pgns.js` and run `node scripts/import-pgns.js`
with `gh` and `curl`. Review the generated data, run `npm test` and rebuild.
Normal builds and previews require no downloads.

### GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) tests and builds pull requests.
After a successful build on `main`, GitHub Actions publishes only `dist/`
to the [live catalog](https://privatecay.github.io/marine-equipment-library/).
The workflow can also be run manually from `main`. The submission and correction
links use the repository's public [GitHub issue forms](.github/ISSUE_TEMPLATE).
Never commit private data or third-party assets without redistribution rights,
even if the site generator excludes them.

## Use the data

Pages publishes [lab-catalog.json](https://privatecay.github.io/marine-equipment-library/lab-catalog.json)
for Marine Equipment Simulator. This single offline snapshot contains `version: 1`,
the deployed Git `revision` (`local` in previews), and a `devices` array.
Each record includes the stable profile ID, public summary, specifications,
simulation definition or `null`, and approved artwork keyed by view with
`format` and base64 `data`. Reference photos, source URLs and local files
are not part of the feed. The client limits downloads to 8 MiB.
Keep this format compatible with deployed labs; test a new schema before
changing the version. The lab uses its own engine to determine availability.

The JSON files are the source of truth. Node 24+ can also load the whole
catalog with no build step or third-party dependencies:

```js
import { catalog, simulations } from "./index.js";

const sensor = catalog.manufacturers.Airmar.DST810;
console.log(sensor.functions, simulations[sensor.profile].fields);

const battery = catalog.manufacturers["Epoch Batteries"].DP12300H;
console.log(battery.specifications.dimensions, battery.gaps);
```

`instruments.svg` contains original illustrations indexed by profile ID, each
with a `0 0 200 120` viewBox. They are illustrative, not installation drawings.
The loader combines `device.json` with the optional `specifications.json`
fields (`identity`, `sources`, `views`, `specifications`, `gaps`). A summary
without a detailed record returns `specifications: "NA"`. View assets are
relative to the model folder or `NA`. `simulation.json` is loaded separately;
simulated readings may represent a gateway, not native capabilities.

### Victron charger examples

The SmartSolar MPPT 100/30 and Orion XS 12/12-50A profiles model Cerbo GX
output and input, in that order. The Smart IP43 12/30 (3) 120–240 V profile
models three outputs sharing 30 A. Each `dcChannels` entry occupies one
consecutive instance of PGN 127508. Where `dcType` is present, PGN 127506
also identifies the channel (0 battery, 2 converter, 3 solar cell).
This is a monitoring subset, not native NMEA support, proprietary veKonvert
130900, charger control or a model of charging physics.

Each model has a `test-data.json` with source IDs, sample values and synthetic
little-endian PGN payloads before fast-packet framing. These are not hardware
captures. Missing temperature, state of charge and time remaining are encoded
as unavailable. Sender product codes, timing, editor limits and initial
readings are lab fixtures, not manufacturer identifiers or installation limits.

## Add or update an instrument

First [check for duplicates](EQUIPMENT_SPEC.md#check-every-submission-for-duplicates).
Run `node scripts/check-duplicates.js "Precision 9"` with the submitted model,
then try any part numbers separately. For a confirmed match, compare both
records with the manufacturer's sources and merge verified updates into the
existing folder. Preserve its profile ID and simulation. An incoming `NA`
never replaces a known value.

Use `manufacturers/<manufacturer>/<model>/` from the start, even when the
manufacturer has only one model. There is no draft queue. See the
[directory layout](EQUIPMENT_SPEC.md#directory-layout).

1. Create or update `device.json` with display names, a unique stable profile ID,
   description, functions, protocols and simulated PGNs. For the summary format,
   see [DST810](manufacturers/airmar/dst810/device.json).
2. Follow the [equipment checklist](EQUIPMENT_SPEC.md) to add sources, artwork,
   normalized measurements and gaps. Mark unavailable facts and assets `"NA"`.
   Keep competing claims separate. Do not invent missing ratings or images.
3. [Research NMEA 2000 PGNs](EQUIPMENT_SPEC.md#research-nmea-2000-pgns-for-every-submission)
   for every submission, including catalog-only devices. Cite transmit and
   receive support by firmware revision, or document gaps or non-applicability.
4. For a catalog-only entry omit `simulation.json` and use `simulatedPGNs: []`.
   For a simulator profile include editable fields, valid defaults and
   simulated sender information, plus a matching `instruments.svg` symbol.
   New message behavior belongs in
   [Marine Equipment Simulator](https://github.com/privatecay/marine-equipment-simulator).
5. Run `node --test` (includes the catalog-wide duplicate check) and review
   the facts and artwork provided.

Do not contribute boat exports, real serial numbers, network addresses,
customer captures or artwork you do not have permission to share.
