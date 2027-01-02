# PrivateCay repo subagents

This workspace is five sibling checkouts. Delegate repo work to the matching custom subagent. The subagent name is the GitHub repository name.

| Subagent | Repository | Checkout | Specialty |
|---|---|---|---|
| `conn` | [privatecay/conn](https://github.com/privatecay/conn) | `/Users/bbutler/Documents/projects/marine/conn` | Private Conn app: UI, Tauri/iOS, TypeScript core and contract, Rust YDWG transport, Signal K plugin, pairing, `TX_ALLOWLIST` |
| `marine-equipment-simulator` | [privatecay/marine-equipment-simulator](https://github.com/privatecay/marine-equipment-simulator) | `/Users/bbutler/Documents/projects/marine/marine-equipment-simulator` | Public virtual NMEA 2000 lab: nmea-sim engine, RAW TCP 2223, boats, Bonjour, Docker, simulation encoders |
| `marine-equipment-library` | [privatecay/marine-equipment-library](https://github.com/privatecay/marine-equipment-library) | `/Users/bbutler/Documents/projects/marine/marine-equipment-library` | Public equipment catalog: model records, specs, artwork, `simulation.json`, PGN pages, `lab-catalog.json` |
| `conn-gateway` | `conn-gateway` (local checkout; no GitHub remote yet) | `/Users/bbutler/Documents/projects/marine/conn-gateway` | SH-ESP32 firmware: listen-only CAN, capture recorder, PlatformIO, board power and flash rules |
| `website` | `website` (local checkout; no GitHub remote yet) | `/Users/bbutler/Documents/projects/marine/website` | PrivateCay public website and brand source of truth: logo files, `brand/tokens.json`, usage rules |

## How to refer to them

- Work in one repo: launch that repo's subagent. Example: `Use the conn subagent to …`
- Work that spans repos: launch each matching subagent, in parallel when the tasks are independent. The parent coordinates pins, allowlist generation, and integration.
- Catalog facts and `simulation.json` go to `marine-equipment-library`. New bus encoders go to `marine-equipment-simulator`. App behavior goes to `conn`. Firmware goes to `conn-gateway`. The logo and brand colours are owned by `website`; copy from `website/brand/logo/`, never redraw the mark.
- Public simulator or library changes are made in those sibling checkouts, never inside Conn's `vendor/` tree.
- `conn-gateway` pulls `TX_ALLOWLIST` from a pinned Conn version. Conn owns the list.
- Raw traces are handled by `library-trace-decoder`, the library's second subagent: gateway downloads, replay, protocol decoders, and findings in equipment records. Do not rewrite catalog records from private captures by hand. Example: `Use the library-trace-decoder subagent to …`

## Raw traces

The library keeps raw Bluetooth and NMEA 2000 captures so devices can be decoded later.

- `node scripts/trace.js import|list|devices|replay` copies captures into the local, gitignored `captures/` store and runs every decoder against them. Originals and earlier results are kept.
- `protocols/<name>/` holds one decoder per protocol. A device record names what a unit was seen speaking in its port's `messageFormats`, citing opaque trace ids.
- Captures, results, Victron keys and anything identifying stay local. Nothing is uploaded.

See `.cursor/agents/library-trace-decoder.md` and `README.md` ("Traces").

Definitions live in each repo at `.cursor/agents/<repo-name>.md`. The `conn` checkout also keeps the full set so the multi-root workspace can load every specialist from the primary folder.
