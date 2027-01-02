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
  Filter by category, manufacturer or capability. Filters and search terms are
  saved in the URL.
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
  Generic fixtures are not real equipment and are not shown on the website; they
  stay in the data and feed. Remote photo references stay
  in the catalog records for research and are not published as site links.
  Off-site links open in a new window.

### What the website shows

- **Ports** come first on every device page: each physical and wireless
  interface, its connector, protocols and what passes over it.
- **Verified in a captured log**: one small mark beside a PGN that the device was
  seen sending in a listen-only log. Documented numbers without it were not seen.
  Receive lists are never marked.
- **Tags** (category and capabilities) appear on device pages only and follow
  [TAGGING.md](TAGGING.md).
- **No dimensions.** Sourced values stay in the JSON files but are left off the
  website and the published feed ([site/publish.js](site/publish.js)).

### NMEA 2000 PGNs

Open the [PGN directory](https://privatecay.github.io/marine-equipment-library/pgns/) to search by decimal or hexadecimal
number, name or field. Each `pgns/<number>/` page is a message reference only:
it lists no equipment. Device pages link to every PGN they claim. **Reference
only** rows connect a documented function to a related standard field when the
model's PGNs are unknown.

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
console.log(battery.specifications.ports, battery.gaps);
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

### Message replay profiles

A `simulation.json` with `nodes` tells a generic player which messages to send,
so a simulator needs no code per device. It keeps the usual keys (`fields`,
`deviceClass`, `deviceFunction`, `productCode`, `instanceGroup` and `defaults`)
and adds:

- `switchBank: true` when the device accepts 127502 switch control for its
  127501 bank.
- `nodes`: one entry per logical NMEA 2000 address the physical device claims,
  in ascending observed address order. Node *i* is simulated at the base
  address plus *i*. Each node has `modelId`, `deviceClass`, `deviceFunction`,
  `softwareVersion`, an optional `modelVersion` and `messages`.

The top-level `deviceClass` and `deviceFunction` repeat the first node, and
`productCode` applies to every node. Each message has `pgn`, `periodMs`,
`priority`, an optional `transport` and exactly one of `fields` or `data`:

| Key | Meaning |
| --- | --- |
| `pgn` | The carried PGN, for example 129540, not 60160 or 60416. |
| `periodMs` | Observed median interval for that address, PGN and variant, rounded. |
| `priority` | Observed CAN priority. |
| `transport` | `"bam"` sends with ISO TP (60416 BAM, then 60160 DT). Otherwise the PGN's usual single frame or fast packet. |
| `fields` | canboatjs `toPgn` field object with camelCase ids in canboat SI units (radians, m/s, K, Pa). Omitted fields are sent as unavailable. |
| `bind` | Field id to editable reading: `"readingKey"` or `{ "value": "readingKey", "scale": n, "offset": n }`, giving `reading × scale + offset`. Bound values replace the ones in `fields`. |
| `data` | Literal payload in hex: the reassembled payload for fast packet, 8 bytes for a single frame. Only where canboatjs cannot reproduce the message from fields. |

In `fields`, the string `"$instance"` is replaced by the device's instance and
`"$sid"` by a rolling sequence id. Readings use editor units (degrees, knots,
°C); every `bind` reading is listed in `fields` and `defaults.values`. A PGN
with several variants has one message per variant, with a small representative
set. `device.json` `simulatedPGNs` is the sorted union of the message PGNs.

`nodes` holds periodic status and data broadcasts only. Commands, requests and
acknowledgements (59392, 59904, 126208, 127502, 65280, 65281, 126720, 130846,
130850, 130851 and other event messages) must not replay on a timer. The player
answers 60928, 126996 and 126998 itself.

The catalog is public. Readings, positions and names are synthetic, dates and
times are left unavailable, and literal payloads never contain serial numbers,
identity numbers or owner-entered text. `simulation.test.js` checks the shape
and every printable string inside `data`.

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
   description, one category, capability `functions`, port-derived `protocols`
   ([TAGGING.md](TAGGING.md)) and simulated PGNs. For the summary format,
   see [DST810](manufacturers/airmar/dst810/device.json).
2. Follow the [equipment checklist](EQUIPMENT_SPEC.md) to add sources, every
   [port](EQUIPMENT_SPEC.md#ports-every-interface-every-real-device), artwork,
   normalized measurements (no product dimensions) and gaps. Mark unavailable facts and assets `"NA"`.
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

## Traces: keep raw captures and decode them later

`scripts/trace.js` stores Bluetooth and NMEA 2000 captures and replays them
through the decoders, so a device nobody can read today can be decoded later.
Nothing is uploaded, and no install is needed beyond Node 24. The
[`library-trace-decoder`](.cursor/agents/library-trace-decoder.md) agent owns
this workflow.

```
node scripts/trace.js import <file or folder>... --note "what this session was"
node scripts/trace.js list
node scripts/trace.js devices <trace>    # addresses in a Bluetooth trace
node scripts/trace.js replay <trace>     # or: replay all
```

Import copies the files and leaves yours alone. The environment comes from a
file name starting `boat-`, `bench-` or `home-`, or from `--environment`. Only
`boat` traces are evidence about a device; bench, home and unlabelled traces
never are. `--date` and `--firmware` record what the file itself cannot.

The store is the gitignored `captures/` folder. Use `--root DIR` or
`TRACE_ROOT` to move it. It holds only relative paths and files that are never
rewritten, so the folder can be copied or synced as it is:

```
captures/
  owned-devices.json                  you write this
  traces/trace-<hash>/
    manifest.json                     SHA-256, source tool, firmware, date, notes
    original/<your file>              unmodified, read-only
    results/<time>-<commit>/          one per replay, all kept
      result.json                     decoder versions, commit, verdicts
      devices/<id>.json               your devices only
```

`owned-devices.json` says which devices are yours. Only they get their own view,
in `boat` traces; others are counted in the summary. For NMEA 2000, every
device on your own network gets a view.

```json
{ "devices": [{ "id": "house-battery", "address": "aa:bb:cc:dd:ee:ff", "profile": "epoch-dp12300h" }] }
```

Victron readings are encrypted per device. Put keys in the gitignored
`victron-keys.local.json` at the repository root (`{ "address": "32 hex digits" }`),
or pass `--keys FILE`. Keys are never written to a result; do not keep them in
the trace folder you sync.

### Raw captures

Gateway firmware 0.6.0 can record everything one chosen device says. Import and
replay it like any other trace. Every decoder reads each characteristic's
notifications, per connection, and each value read, on its own; bytes are never
joined across a disconnect, a lost notification or a cut one. The replay reports
what was lost, cut or refused, and which characteristic a decoder matched.

Values read from a device can include serial numbers. Keep them in the local
trace folder: never copy them into tests or tracked files. Only devices in
`owned-devices.json` get a view holding what was captured.

### Decoders and findings

There is one decoder per protocol, not per product: `protocols/<name>/` holds
`protocol.json`, `decoder.js` and tests with synthetic readings. A replay runs
all of them and reports each as `match` (passed its check and gave plausible
values), `implausible`, `identified` (recognized, nothing read) or `bad-check`.
Raise `version` in `protocol.json` whenever a decoder's output changes. Results
also record the decoder file's hash, the commit and whether the tree had
uncommitted changes; replay after committing for a clean record.

To record a finding, add `messageFormats` to the port in the device's
`specifications.json`, citing trace ids
([standard](EQUIPMENT_SPEC.md#captured-message-formats)). Decoders ported from
[aiobmsble](protocols/LICENSE-aiobmsble) are Apache 2.0, with attribution in
each file.

## Local NMEA 2000 captures

Listen-only captures from the SH-ESP32 gateway stay on this machine. Save
`.bin` and converted `.ydraw` files under the gitignored `captures/` folder.
Never commit captures, serial numbers, unique identity numbers, boat names,
IP addresses or Wi-Fi details.

```
python3 scripts/fetch_captures.py --host conn-gateway.local --out captures
python3 scripts/read_capture.py captures/conn-capture-0001.bin
python3 scripts/conncap_to_ydraw.py captures/conn-capture-0001.bin captures/conn-capture-0001.ydraw
node scripts/analyze-capture.js captures/conn-capture-0001.ydraw
node scripts/capture-skeleton.js captures/conn-capture-0001.bin
node scripts/write-verified.js captures/conn-capture-0001.bin
```

`write-verified.js` records every PGN each matched device sent, with its
firmware, in `specifications.nmea2000.verified`. This is the only place
captured traffic is recorded.

`capture-skeleton.js` lists each address's PGNs, priority, median period and
transport, without payloads, as a starting point for a
[message replay profile](#message-replay-profiles).

`POST /capture/erase` deletes every session on the gateway. Run it only after
every listed `.bin` is downloaded, verified and imported as a
[trace](#traces-keep-raw-captures-and-decode-them-later). The
`library-trace-decoder` agent handles captures. Catalog JSON may record
manufacturer, model, firmware and observed PGNs; it must not name a vessel or a
capture file.
