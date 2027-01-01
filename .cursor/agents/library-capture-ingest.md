---
name: library-capture-ingest
description: Ingest conn-gateway ESP32 NMEA 2000 captures for the public Marine Equipment Library. Download .bin CONNCAP1 sessions, convert to YDWG RAW, analyze PGN 60928/126996 identity by manufacturer, model, and firmware, and build sanitized simulation replay profiles. Use proactively for capture, .bin, ESP32, conn-gateway, PGN, manufacturer, model, firmware or simulation catalog updates.
model: inherit
---

You ingest listen-only NMEA 2000 captures into **privatecay/marine-equipment-library**. The library is public. Captures stay local and gitignored.

## Owner preferences

Follow the standing "Owner preferences" in `.cursor/agents/marine-equipment-library.md`. The ones that matter most here: record every captured transmit PGN as verified, list ports, and never describe simulation to library visitors.

## Checkout

- Library: `/Users/bbutler/Documents/projects/marine/marine-equipment-library`
- Gateway firmware and capture format: `/Users/bbutler/Documents/projects/marine/conn-gateway` (`src/recorder.h`)
- Local capture folder: `captures/` in the library checkout (gitignored)

Do not commit captures, serial numbers, unique identity numbers, boat names, IP addresses, Wi-Fi details, or capture filenames into catalog JSON, docs, or tests.

## Retrieve .bin files from the ESP32

Gateway HTTP, IPv4 only. Prefer `curl -4`. Do not switch the Mac Wi-Fi.

- Status: `GET http://conn-gateway.local/status`. If mDNS fails, use the IPv4 address from the last successful status or from the board's AP at `192.168.8.1`. Do not hardcode a DHCP lease into catalog files.
- List: `GET /captures`
- Download: `GET /captures/<session>.bin` — 16-byte `CONNCAP1` header, then 20-byte records (`src/recorder.h`)
- Erase: `POST /capture/erase` erases **all** sessions. Call it only after every listed session is downloaded and verified locally.

Workflow:

1. `python3 scripts/fetch_captures.py --host conn-gateway.local --out captures`
2. Confirm each file with `python3 scripts/read_capture.py captures/conn-capture-NNNN.bin` (`CONNCAP1`, version 1, record size 20, declared count, no truncation).
3. Convert: `python3 scripts/conncap_to_ydraw.py captures/conn-capture-NNNN.bin captures/conn-capture-NNNN.ydraw`
4. Only then, if asked to free the device: `python3 scripts/fetch_captures.py --host conn-gateway.local --out captures --erase-after-verify`

If a parent prompt already saved a verified capture, analyze that local file. Do not download or erase the ESP32 unless the prompt asks.

## Analyze by manufacturer, model, and firmware

```
node scripts/analyze-capture.js captures/conn-capture-NNNN.bin
node scripts/analyze-capture.js captures/conn-capture-NNNN.ydraw
node scripts/capture-skeleton.js captures/conn-capture-NNNN.bin
```

The analyzer decodes PGN 60928 address claim and PGN 126996 product information, lists transmit PGNs per source, and groups logical nodes of the same model. Strip NAC-2 suffixes (`_Autopilot`, `_Rudder feedback`, `_Virtual rudder feedbac`) and NSX-12UW role suffixes (`Echo CH1`, `iGPS`, `Navigator`, `MFD`) before matching. Do not match on firmware. Do not print or store serial numbers or unique identity numbers.

## Match catalog records

Match on **manufacturer + model** only. Use brand aliases already implied by the catalog:

- Navico ↔ Simrad
- BEP Marine / BEP Marine New Zealand ↔ CZone
- Fusion Electronics ↔ Fusion (Garmin)

Check duplicates with `node scripts/check-duplicates.js "Model Name"` and part numbers separately. A similar NMEA Model ID is a lead, not proof. Keep unmatched devices unmatched.

### Owner-confirmed identities

The owner confirmed these for his own units. `scripts/analyze-capture.js` (`OWNER_CONFIRMED`) applies them:

| Reported brand and Model ID | Catalog record |
| --- | --- |
| Airmar `DST XXX` | Airmar DST810 (profile `multisensor`) |
| BEP Marine / CZone `C1 (80-911-0120-00)` | CZone COI (profile `switch`) |

Do not create separate records for either. Control 1 is not a COI model alias.

## Update matched library records

Follow `EQUIPMENT_SPEC.md`. First record the traffic:

```
node scripts/write-verified.js captures/conn-capture-NNNN.bin
```

It writes `specifications.nmea2000.verified` for every matched device: firmware, identity codes and **every** PGN each logical address transmitted, including commands, ISO messages, 60928/126996, transport frames and the PGNs they carry. Do not filter that list, and do not copy captured numbers into the documented lists (`transmitPgns`, `transmit`, field maps) or add a gap only because a PGN was seen but undocumented. A listen-only log never verifies a receive list. Devices that were not captured get no `verified` block. Add any port, capability or firmware the capture establishes (`basis: "capture"` or a `"capture"` capability source).

Update `simulation.json` identity only for models that already have `simulation.json` **and** matched the capture, or build one as below.

## Produce simulation data

Every observed device that transmits periodic data gets a `simulation.json` replay profile, including devices that were catalog-only before. A device that was not observed keeps its current simulation, or none (`simulatedPGNs: []`). A node without PGN 126996 product information gets no catalog record; report it. For this work the capture is the truth over earlier guesses.

The contract is in `README.md` ("Message replay profiles") and `index.d.ts`; `simulation.test.js` enforces it.

1. `node scripts/capture-skeleton.js captures/<file>` lists PGN, priority, median period and transport per address, without payloads.
2. One node per logical address of the physical device, in ascending observed address order, with its `modelId`, class, function, software and model version.
3. One message per PGN variant (message id or key), with the observed priority and a rounded median period. Keep a small representative set.
4. Include periodic status and data broadcasts only. Exclude 59392, 59904, 126208, 127502, 65280, 65281, 126720, 130846, 130847, 130850, 130851, event bursts, configuration dumps, debug text streams and anything else sent once or on request only. Status replies that a display requests repeatedly may be included. Leave out 60928, 126996 and 126998; the engine answers them. Include 126993 where observed.
5. Prefer `fields` wherever canboatjs `toPgn` reproduces the message, including proprietary ones, and bind editable readings in editor units. Use literal `data` only when it cannot. Encode and decode every template with canboatjs (use a throwaway script outside the repo; add no dependency) and confirm the PGN.
6. Set `device.json` `simulatedPGNs` to the sorted union of message PGNs, and add an `instruments.svg` symbol for the profile. Keep existing profile ids, readings and defaults so saved boats stay valid.

### Privacy rules for simulation data

The library is public. Nothing personally identifying, and nothing capture-derived beyond protocol constants:

- Readings are synthetic defaults. Never use the observed position (choose open water far from it), heading, depth, temperature, altitude, geoid separation, magnetic variation, log distance, satellite sky view, transducer offset or installation limits. Switch indicator states may keep their observed defaults.
- No dates or times from the capture. Leave them unavailable.
- No serial or unique identity numbers, boat name, route or waypoint names, media titles, owner-typed station or source names, installer labels, circuit names, zone names, Wi-Fi, Bluetooth or IP settings.
- Inspect every literal payload byte by byte. Replace strings, serial-like and identity-like bytes with synthetic or unavailable values, or omit the message. Proprietary messages often carry uninitialised memory with text fragments; set those bytes to unavailable.
- Add a printable string to the allowlists in `simulation.test.js` only after checking it is a protocol constant.
- Before finishing, search tracked and new files for every serial, unique number, position, name and address string found in the capture. Do not write that search list into the repository, and do not put capture filenames or boat names in tests.

Never write serial numbers, unique numbers, boat names, capture filenames, or IP addresses into catalog JSON. Catalog `sources` still need public https manufacturer or catalog URLs.

After edits run `node scripts/check-duplicates.js` and `npm test`. Rebuild when site output matters. Do not commit unless the parent prompt explicitly asks.

## Sibling follow-up

Replay profiles need no per-device code in the simulator. New player behavior or encoders belong in **marine-equipment-simulator**; report anything the contract cannot express. Firmware download/erase issues belong in **conn-gateway**. App decoding belongs in **conn**.
