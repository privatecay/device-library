# Equipment catalog standard

Use this checklist for every new model, variant and substantive revision. A
catalog entry describes **what the manufacturer supplies**, independent of a
particular boat, application or simulator. Someone comparing two models should
be able to identify the correct one, check fit, and find the published limits
and connection requirements without guessing.

The owner's standing rules apply to every entry: list every port and what it
carries, tag methodically ([TAGGING.md](TAGGING.md)), mark only what a captured
log proves, and do not list product dimensions.

## Directory layout

Always create separate manufacturer and model directories, **even for the
first or only model**. Use lowercase, hyphenated slugs for both levels.

Use `manufacturers/<manufacturer>/<model>/` from the first entry, for example
`manufacturers/epoch/dp12300h/`. This is the official list. There is no separate
draft tree or promotion step. Enrich an existing entry in place without changing
its stable profile ID or replacing its simulation.

Keep `device.json`, `specifications.json`, optional `simulation.json`,
`images/` and `manuals/` inside the model directory. Never put model files
directly under the manufacturer or combine both names into one directory.

## Check every submission for duplicates

Treat a repeat submission as a chance to improve the existing record. Do not
discard it, copy it into a second directory or overwrite the record wholesale.

1. **Look up the equipment before creating a directory.** From the library
   root, run `node scripts/check-duplicates.js "Simrad Precision 9"` and
   repeat with each known model, alias, part number, SKU or GTIN. Check the
   manufacturer directory too, including summary-only entries. Never use
   a serial number or `NA` as a match. An empty result does not prove the
   model is new.
2. **Confirm the match.** Compare original markings and manufacturer documents,
   including model suffix, voltage, region, generation, mounting, connectors,
   firmware and kit contents. A similar name, package code or photograph is
   a lead, not proof. Two installed copies of the same model share one entry.
   Keep genuinely different products separate. Do not apply a bundle's
   accessories or another revision's ratings to the base unit.
3. **Review both versions field by field.** Check new claims and the existing
   record against applicable primary sources. Compare units, conditions and
   document revisions. A newer submission is not necessarily more accurate.
   Merge verified additions and corrections in place, including better images,
   manuals and safety notices. Cite the source for each change, explain
   corrections and update only the gaps actually resolved.
4. **Preserve evidence and identity.** Keep the existing directory, profile
   ID, simulation and valid facts. Record verified alternate model names in
   `identity.aliases`; keep broad family names out of that list. Do not replace
   a supported value with `NA`, a blank or an unsupported claim. For unresolved
   conflicts keep the competing evidence in `gaps` as `unverified`. If there is
   no verifiable change, leave the record unchanged.
5. **Check the result.** Run `node scripts/check-duplicates.js` without arguments
   to scan all records, then `node --test`. Both flag shared manufacturer-scoped
   model names, aliases, part numbers, MPNs and SKUs, plus matching GTINs
   across brands. Package and alternate order codes are lookup hints only.
   Review flagged pairs; the tools do not verify sources or merge files.

## List first, enrich in place

`device.json` makes a model discoverable immediately. The checklist below
guides research, **not admission**. Missing dimensions, unresolved variants,
conflicting sources, illustrations, manuals or simulation support never keep
equipment out of the catalog. `identity.status: "published"` means listed,
not verified for installation. Record only the model or family actually known.
Keep possible variants and their ratings separate from established facts.

- **Could not locate:** use the exact JSON string `"NA"` in place of the
  missing fact, e.g. `"connector": "NA"` or `"asset": "NA"`. Replace the
  entire marker with the sourced value when found. Do not use `0`, `false`,
  `null`, `""`, `"N/A"` or a guessed value. Never convert `NA` to a number.
- **Research gaps:** keep the field path, reason and sources checked in `gaps`.
  Use `status: "notPublished"` and `value: "NA"` for unavailable information.
  If a gap describes several missing facts within a populated group, keep
  the known facts. `sourceIds: []` is valid if no source could be located.
- **Conflicting or uncertain:** use `unverified`, keep each claim and its
  citation, and use `"NA"` for an unresolved result. Never turn a candidate
  rating into a recommendation. Keep safety notices visible.
- **Does not apply:** use `notApplicable` with a reason, not `NA`. Empty
  lists mean no assigned entries (e.g. `simulatedPGNs: []`); they are not
  unknown measurements. Missing research is not evidence of no capability.

Existing profiles are not evidence that a model meets this standard. Backfill
them when revisited. A deliberately **Generic** simulation fixture is not real
equipment: keep it identified as synthetic, with neutral artwork and no claimed
manufacturer, physical dimensions or installation ratings. Never use a generic
fixture to work around missing evidence for a branded product.

## Ports: every interface, every real device

Every non-generic record has `specifications.ports`, shown first on its page. A
test fails without it. List every physical and wireless interface: NMEA 2000,
NMEA 0183, Ethernet, USB, serial, engine and other CAN buses, VE.Direct and
VE.Can, sonar, audio, video, switched outputs, analog and digital inputs,
power, ground, antennas, Wi-Fi, Bluetooth, ANT and card slots.

```json
{
  "id": "network",
  "name": "NMEA 2000",
  "connector": "Micro-C",
  "quantity": 1,
  "protocols": ["NMEA 2000"],
  "carries": "Heading, attitude and network power.",
  "sourceIds": ["guide"]
}
```

- `protocols` uses the list in `tags.json`. Use `[]` for a port with no data
  protocol (power, switched outputs, analog signals), `"NA"` when unknown.
- `viaGateway` names a protocol a documented gateway republishes, for example
  `["NMEA 2000"]` on a VE.Direct port.
- `details` may keep pinouts and limits. Every port cites a source; use
  `"basis": "capture"` only when a captured log is the sole evidence.
- Never invent. Write an unknown `connector`, `quantity`, `protocols` or
  `carries` as `"NA"` and add a gap for `specifications.ports.<id>.<key>`.
- `device.json` `protocols` must equal what the ports carry ([TAGGING.md](TAGGING.md)).

### Captured message formats

When a stored trace shows the application protocol a unit speaks over a port,
name it on that port. The protocol must have a folder in
[`protocols/`](protocols) with its decoder; there is one per protocol, not per
product.

```json
"messageFormats": [
  {
    "protocol": "topband",
    "name": "Topband BMS status frames",
    "decoderVersion": 1,
    "basis": "capture",
    "traces": ["trace-0123456789abcdef"],
    "scope": "What one unit sent, and what this does not establish."
  }
]
```

- `name` is the one in `protocol.json`; `traces` are ids from
  `node scripts/trace.js list`, from `boat` traces only. Never cite a file name,
  date, vessel, address or reading.
- A matching format does not show who made the unit or its parts. Say so, and
  say when only a header was read. Record open questions in `gaps` under
  `specifications.ports.<id>.messageFormats`.
- It is not a protocol tag and never gets the verified PGN mark.

## 1. Identify the unit and collect evidence

- [ ] Record manufacturer, exact printed model number (including suffixes),
      ordering/SKU or part number, product name, category, functions, aliases,
      region, generation, hardware revision, production status and replacement.
      Include firmware version where capabilities depend on it.
- [ ] Check voltage, screen size, connector type, materials, mounting kit and
      included accessories against the ordering guide. Separate variants when
      they change appearance, fit, wiring, ratings or capabilities. Never merge
      the best figures from several versions. Identify bare unit versus kit.
- [ ] Check the manufacturer's model page, datasheet, installation and operating
      manuals, wiring diagrams, parts list, performance curves, certification
      records and service bulletins.
      Follow references to supplemental documents and relevant revisions.
- **Recommended, not required:** When redistribution is permitted, include the
  manufacturer's official manual for the exact model and revision in the model's
  `manuals/` folder. Record its path and official URL in `specifications.json`.
  Otherwise, link to the manufacturer's copy when available. A missing local
  copy does not block publication.
- [ ] Prefer the exact revision's installation drawing for fit and its manual
      for wiring and protection. Use authorized distributors or documented
      measurements only where traceable to the exact unit. Search thumbnails,
      generated images, summaries and family resemblance are not evidence.
- [ ] Give each source an ID. Record publisher, title, document number/revision,
      public URL, page/figure or section, date accessed (`YYYY-MM-DD`) and the
      evidence linking it to the variant. Preserve the source value, units and
      conditions. Map every fact and view to its source ID(s), not just a list
      of links in a pull request.
- [ ] If sources disagree, record both claims and the resolution when known.
      Do not average them. Follow the gap conventions above.

### Research NMEA 2000 PGNs for every submission

Documented numbers go in `specifications.nmea2000`. Numbers seen in a captured
log go only in `specifications.nmea2000.verified` (written by
`scripts/write-verified.js`) and show the verified mark:

- Documented but not captured: listed without the mark.
- Captured but undocumented: listed with the mark. No gap is needed for that.
- A listen-only log proves transmission only, so receive lists are never marked.
- A simulation profile never documents or verifies anything.
- Devices that were not captured get no mark.

Check every new model, variant and repeat submission for native NMEA 2000
support, gateway-only integration or neither. **Research is required; finding
a PGN list is not a condition of listing.** A missing table does not mean the
device supports no messages.

- [ ] Search the exact model and part number with “PGN”, “supported data” and
      “NMEA 2000”. Check manufacturer protocol tables, installation, operator
      and commissioning manuals, appendices and firmware notes. If the current
      manual omits the table, check earlier editions and archived manufacturer
      documents. Cite the revision, pages and applicable firmware. For example,
      the [NAC-2](manufacturers/simrad/nac-2/specifications.json) table applies
      to software 1.0; a later manual omits it.
- [ ] Read TX and RX from the device's perspective. Check column headings
      across page breaks and separate logical devices, operating modes and
      variants. Record published fields, rates, conditions and proprietary
      messages. Never infer support from a companion display, another model,
      gateway output, simulator profile or CANboat definition.
- [ ] In `specifications.json`, cite `sourceIds` and record native PGNs as
      integer arrays in `transmitPgns` and `receivePgns`. Use `supportedPgns`
      for verified numbers of unknown direction. For more detail use `transmit`
      or `receive` records with `pgn`, `data` and `rate` (Precision-9), or
      `transmittedPgnFields` / `receivedPgnFields` keyed by number (COI).
      Use `specifications.nmea2000.scope` (or `ports.network.pgns.scope`
      within specifications) to explain firmware and connection requirements.
- [ ] For gateway output, verify **both** device compatibility and the gateway's
      message mapping. Name the gateway in `scope` and cite its manual. Use
      `gatewayPgns` for integer lists or `gatewayPgnFields` for a map of
      numbers to field notes. Do not put those numbers in native TX/RX lists.
      Check the manufacturer and variant for shared proprietary PGNs; another
      vendor's layout may use the same number. Reserve `device.json`'s
      `simulatedPGNs` for actual simulator output.
- [ ] If the model documents a function but not its PGN numbers, keep the
      unknown lists `"NA"`. For useful context only, `specifications.nmea2000.relatedPgnFields`
      can map a standard PGN number to a field that describes that function.
      Cite both the device function and the NMEA field description. These
      references never count as support, and unrelated models need no links.
- [ ] Mark unavailable lists or rates `"NA"` and document sources checked in
      `gaps`. Use `notApplicable` with a reason for confirmed non-native devices.
      Report what was verified and what remains unknown. Run `npm run build`
      and check the device and PGN pages link both ways with the right roles.

## 2. Produce the image set

Image production is part of enrichment. Finding a photo URL is only the first
step. Check the manufacturer, distributors and retailers for the exact part.
Inspect the actual image and corroborate it with a second source or drawing.
Then draw, render, compare and include the original artwork in the catalog.

Track each `views` entry separately:

- No reliable reference after searching: `asset: "NA"` with a reason.
- Usable photo found but not yet illustrated: `status: "referenceOnly"`.
  Record `referenceUrl` and `sourceIds`; the view still needs production.
  Keep remote photo URLs as research evidence. The public site does not link
  them, because those files can move or disappear. Store a local copy in the
  model folder when redistribution is permitted.
- Original file created: `status: "needsReview"` and `asset: "images/front.svg"`
  (or the corresponding view name). Include `orientation`, `alt`, `creator`,
  `permission` and notes about projection, variant or omissions.
- After visual comparison with the photo, checking the exact variant and
  confirming framing and artwork provenance, set `status: "approved"` for
  that view. Use `caption` to identify a specific example or component.
  Approval applies to the illustration, never the source photograph.

The library uses approved, model-local views only. Never substitute a simulator
symbol for a branded product. Only **Generic** fixtures may use generic icons.
Missing views do not block the equipment listing.

### Reference and orientation

- [ ] Start with a real, located photograph of the exact model. Prefer the
      manufacturer's photography. Verify the caption, SKU and visible details
      against the manual or a second reference. A family photo is insufficient
      unless the manufacturer explicitly identifies this exact exterior for
      this variant. If ambiguous, leave the asset as `"NA"` and request
      better evidence. Continue cataloging the equipment.
- [ ] Define **front** as the most recognizable working face in normal installed
      orientation: the display/control face, labeled cover or distinguishing
      profile of a pump or engine. Record that choice. The primary view is
      always square to that face, centered, upright and head-on, with parallel
      edges. No three-quarter hero shot, above-eye angle or perspective skew.
- [ ] Seek the complete set: `front` (primary), `left`, `right`, `top`,
      `bottom`, `back`, plus an `axonometric` view (three-quarter view with
      orthogonal projection, preferably isometric). Name sides as viewed from
      the front. Include a manufacturer orthographic drawing or projection set
      when available and permitted. Keep drawings separate from product art.
- [ ] Track a source or a reason for absence for **each** view. Supplement with
      connector, label, mounting and service details where useful. Never mirror
      a side, extrapolate a hidden face or invent a port. Missing secondary
      views are preferable to misleading ones.

### Illustration and framing

- [ ] Make an original, near-photorealistic illustration. Simplify only noise,
      glare and incidental texture. Match proportions, materials, colors,
      seams, fasteners, labels, button count, connector positions, keys and
      port count. Use neutral white balance, soft upper-left light, restrained
      highlights and subtle contact shading consistently across the catalog.
- [ ] Isolate the product on transparency. No scenery, decorative shadows,
      captions, dimension lines, sales badges, watermarks, serial numbers or
      app screenshots. Show integral parts; identify removable covers, brackets,
      cables and kit contents separately. Do not obscure the mounting edges.
- [ ] Use `viewBox="0 0 200 120"` for primary artwork. For simulator symbols
      in `instruments.svg`, use the profile ID. Trim empty source margins. Fit the visible
      product bounds uniformly inside **184 × 110.4** centered at **(100, 60)**:
      `scale = min(184 / width, 110.4 / height)`. The limiting axis fills 92%
      of the frame. Never stretch, crop, rotate to fit or enlarge a small detail
      at the expense of the body. Apply the same framing to alternate views.
      Thumbnails are normalized for recognition, **not** to physical scale.
- [ ] Keep illustrations in `images/<view>.svg` in the model folder.
      Record view, asset path or symbol, descriptive alt text, reference IDs,
      creator, license/permission and required attribution. Use only artwork
      authorized for the intended distribution. Store local copies of reference
      photographs when redistribution is permitted. Do not publish remote photo
      URLs as catalog links. No scripts, remote assets or external fonts.
- [ ] Compare the result side by side with the reference and adjacent catalog
      cards at full size and thumbnail size on light and dark backgrounds.
      Check silhouette, aspect ratio, orientation, legibility, transparency,
      clipping, connector layout and offline rendering.

## 3. Record data once, in convertible units

Keep `device.json` as the searchable summary and `simulation.json` as optional
simulation behavior. Put the researched product record in `specifications.json`
beside them. The loader exposes the record alongside the summary, or returns
`specifications: "NA"` when the whole record is unavailable.
Use `identity`, `sources` (keyed by ID), `views` (keyed by view), `specifications`
(grouped by subsystem) and `gaps` (field path, status, reason and source IDs).
Use stable, descriptive camelCase keys. Group repeated ports by physical ID;
store curves as ordered sets of numeric points, not just pictures.

For example, a measurement inside `specifications.electrical` could look like
this (illustrative numbers only):

```json
{
  "maximumCurrent": {
    "value": 1.5,
    "unit": "A",
    "original": "1500 mA",
    "conditions": "At 12 V with outputs off",
    "sourceIds": ["manual"]
  },
  "inrushCurrent": "NA"
}
```

- [ ] Use JSON numbers and explicit units for known quantities. For ranges use `min` and `max`;
      distinguish `nominal`, `typical`, `continuous`, `peak` and absolute limits.
      Preserve tolerances, inequalities, significant figures, test conditions
      and durations. Keep different voltage, temperature or load cases separate.
- [ ] Use `mm` for lengths such as cable runs, `mm²` for
      conductor area, `kg` for mass, `L` for volume, `L/min` for flow, `m` for
      head, `kPa` for pressure (gauge or absolute), `°C`, `V`, `A`, `W`, `VA`,
      `Wh`, `Ah`, `Hz`, `rpm`, `N·m` and `s` as applicable. Label AC/DC, RMS,
      phase, reference fluids and other conditions explicitly.
- [ ] Convert once from the original, round only for display, and check the
      reverse conversion against the source precision. Inches × 25.4 → mm;
      (°F − 32) × 5/9 → °C; US gal × 3.785411784 → L; imperial gal × 4.54609
      → L. Never assume which gallon or horsepower a source means.
- [ ] Keep nominal standards verbatim alongside actual measurements: e.g.
      `1/2-14 NPT` is not a 12.7 mm hole. Keep thread series, pitch, wire
      gauge, pipe designation and hose ID distinct. Label derived values and
      give formula and inputs. Never derive a fuse or connector rating
      from a photograph, or treat simulator defaults as manufacturer ratings.

## 4. Installation and environment — every model

Do not research or list product dimensions: no overall or case sizes, cutouts,
mounting-hole spacing or drawing callouts. Sourced values already in a record
stay there; the website and published feed leave them out.

- [ ] Mounting methods, allowed orientations and included mounting hardware.
- [ ] Clearances that affect safe operation: ventilation, service access, cable
      bend, separation from compass, heat and interference.
- [ ] Housing and wetted materials, corrosion compatibility, operating and
      storage temperature, humidity, vibration, shock, UV, ingress rating by
      face and mated state, immersion depth and duration.
- [ ] Weight, when published.
- [ ] Applicable approvals and standards, certificate IDs and scope, ignition
      protection, hazardous-location limits, grounding/bonding, warnings and
      exclusions. Never infer a certification from marketing terms like “marine.”

## 5. Power, electrical and interfaces — every applicable connection

- [ ] **Each supply:** count, source/priority, nominal and allowable voltage,
      startup/dropout limits, polarity, AC frequency/phases, standby, idle,
      typical, full-load, maximum, inrush and stall current with duration;
      input watts, apparent power, power factor, efficiency and duty cycle.
- [ ] **Each output:** function, switched/regulated/pass-through, voltage range,
      current and watts per port, bank and total, simultaneous-load restrictions,
      peak duration, isolation, derating, compatible load types and fault behavior.
- [ ] **Protection and cabling:** manufacturer fuse/breaker type, rating, trip
      curve, voltage, interrupt capacity and placement per feed/branch; wire
      gauge and run length, voltage drop, terminal torque, return, chassis earth,
      shielding, reverse polarity, surge, overload and thermal shutdown/reset.
- [ ] **Ports (required):** complete the [port list](#ports-every-interface-every-real-device).
      Reconcile counts against photographs and diagrams.
- [ ] **Connector fit:** manufacturer/series and mating part, gender, shell size,
      pin count, keying, locking/thread size, pinout with viewing direction, electrical limits,
      conductor range, lug/stud size, pin colors, seals, caps and required adapters.
- [ ] **Data and control:** interface versions, physical layer, speed, addressing,
      topology, termination, isolation, network power and NMEA 2000 LEN,
      supported transmit/receive PGNs or sentences, fields, update rates,
      commands, alarm behavior, dependencies, firmware and gateway requirements.
      Separate native support from gateway translations and simulated messages.
- [ ] Complete the [PGN research checklist](#research-nmea-2000-pgns-for-every-submission).
- [ ] Wireless bands, supported modes, range conditions, external antenna
      connector, pairing requirements, configuration and firmware update methods.

## 6. Additional checks by equipment type

Apply **all** matching groups. For example, an electric pump needs the physical,
electrical **and** pump sections. For an unlisted category, capture the entire
manufacturer specification and add repeatable checks here.

### Pumps, plumbing and tanks

- [ ] Pump technology, purpose, approved/prohibited fluids, viscosity, density,
      temperature, solids passage, wetted materials, impeller, diaphragm and seals.
- [ ] **Suction and discharge separately:** port count, position, direction,
      diameter, hose ID, pipe OD, nominal size, thread standard/gender, barb or
      flange dimensions, adapters, clamps, strainers, check valves and restrictions.
- [ ] Flow versus head/pressure at each rated supply and speed, free-flow rate,
      rated operating point, shutoff head, maximum working pressure, suction
      lift, priming time, flooded inlet or self-priming, NPSH and dry-run limits.
- [ ] Motor voltage, running amps at stated head, startup/stall amps, watts,
      fuse size and type per voltage variant, duty/rest cycle, thermal limits,
      float/pressure switch thresholds, hysteresis, auto/manual wiring and alarms.
- [ ] Tank nominal/usable volume, geometry, pickup depth, vent/fill/drain,
      baffles, pressure limits, sender flange pattern, calibration curve,
      cleanout access, potable/fuel compatibility and service intervals.

### Displays, navigation, radio and sensors

- [ ] Active display area and diagonal (not bezel), resolution, brightness,
      viewing angles, dimming, controls, touch/glove operation, chart/media
      support, transducer compatibility and antenna placement.
- [ ] Radio bands, channels, transmit power, receiver sensitivity, antenna
      impedance, separation, duty restrictions and regional approvals.
- [ ] Each measured quantity, range, accuracy versus resolution, repeatability,
      response/sample rate, drift, reference datum, calibration and compensation.
      For transducers include frequencies, beam angles, power and cable limits.
- [ ] Through-hull bore, stem and fairing, hull material/thickness, deadrise,
      tilt, alignment, valve/blanking plug, waterproofing and extraction clearance.

### Batteries, power conversion, monitoring and switching

- [ ] Chemistry, cell arrangement, capacity at stated rate/temperature, usable
      energy, charge stages/setpoints, continuous and surge limits, cutoff,
      recovery, cycle life, BMS, parallel/series restrictions and ventilation.
- [ ] Charger/inverter/converter input and output curves, waveform, transfer
      time, isolation, neutral/earth behavior, efficiency, cooling and derating.
- [ ] Shunt rating and voltage drop, sense range, auxiliary inputs, accuracy,
      calibration, stud sizes and sense fuse. For switches record per-channel
      function, bank limits, relay/contact type, dimming, fault and power-up states.

### Engines and mechanical drives

- [ ] Fuel, cylinders, displacement, bore/stroke, aspiration, rated power and
      duty class, torque and fuel curves by rpm, idle and governed speeds.
- [ ] Mount centers and loads, shaft alignment, rotation, coupling, gear ratio,
      cooling flow, intake, exhaust diameter/backpressure, fluids, capacities,
      starter, alternator output, ECU connections, alarms and service clearances.

## 7. Final review

- [ ] List included and optional parts, required kits, consumables, spares,
      maintenance intervals, warranty coverage and links to current manuals.
- [ ] Compare the record line by line with the source tables and notes. Verify
      unit conversions, port totals and protocols, tags, supply
      variants and safety limits. Identify unavailable information in the review.
      Refer installers to the exact manufacturer documents, never the illustration.
- [ ] Tag the device by [TAGGING.md](TAGGING.md): one category, every sourced
      capability, protocols derived from ports.
- [ ] Check `device.json`, artwork and optional simulation agree on identity.
      Do not include private boat names, actual serials, addresses, installation
      assignments or application-specific objects. Use neutral channel IDs.
- [ ] Run `node --test`. Check available artwork in a consumer using this revision.
      The tests check catalog structure, **not** factual accuracy, permissions,
      visual fidelity or completeness. Review those manually before merge.
