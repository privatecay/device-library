# Equipment catalog

All entries are part of the official catalog. `NA` means a fact or asset
could not be located. See `gaps` for open questions and `sources` for evidence.
`sourceIds` apply to the containing group unless a narrower citation is given.
Candidate ratings apply **only to the named variant**. Check the matching
manufacturer document before choosing protection, connecting power or cutting a panel.

## Power, switching and navigation

- [Epoch DP12300H](epoch/dp12300h/specifications.json) — Pro Series Group 8D,
  12.8 V, 300 Ah, 3,840 Wh **LiFePO₄**. The case is 500 × 267 × 248 mm;
  allow additional room for M8 terminals, boots and cables. The CAN Link
  sockets are not a direct NMEA 2000 connection. Check the communications box.
- [Victron Orion XS 12/12-50A](victron-energy/orion-xs-12-12-50/specifications.json)
  — likely match for the 50 A alternator charger. Confirm `ORI121217040`.
  Non-isolated, 700 W at 14 V and 50 A, 123.1 × 137.3 × 40 mm.
  The [head-on illustration](victron-energy/orion-xs-12-12-50/images/front.svg)
  uses the manufacturer's square-on view, not its angled “front” photo.
- [CZone Control 1](czone/control-1/specifications.json) — `80-911-0122-00`.
  Eight inputs and 16 outputs: four rated 25 A (OUT-H, outputs 1–4) and twelve
  rated 10 A (OUT-L, outputs 5–16, dimmable). The total is limited to 150 A at
  40 °C. The simulated bank has one channel per output, in the same order.
  Resolve 65 vs 68 mm depth before fitting.
- [Safiery STAR-Power](safiery/star-power/specifications.json) —
  `SDS-PWRM-1224-1`. Six 30 A on/off and six 10 A dimmable outputs, positive
  switching only, 100 A combined at the 12.6–24 V DC nameplate rating. Safiery's
  older manual and product page disagree on voltage, total current, supply fuse
  and the NMEA connector; check `gaps`. No PGN list is published. The simulation
  follows Victron's VE.Can digital switching registers (PGN 61184), which Venus OS
  uses for STAR controllers; its channel indexing and rates are assumptions.
- [Simrad NAC-2](simrad/nac-2/specifications.json) — `000-13249-001`, the
  computer only. 8 A continuous drive output. The installation guide says
  12 A peak while other Simrad documents say 16 A. Confirm the revision and
  drive requirements before selecting a pump. Navico documents 35 distinct
  PGNs for software 1.0 (21 transmit, 32 receive, 18 in both directions).
  The later commissioning manual omits this table.
- [Simrad Precision-9](simrad/precision-9/specifications.json) — `000-12607-001`,
  one NMEA 2000 Micro-C connection, 1 LEN. Heading and rate of turn at 20 Hz;
  attitude and heave at 10 Hz. Check the mounting template and magnetic
  separation, especially near speakers and high-current conductors.
- [Victron SmartSolar MPPT 100/30](victron-energy/smartsolar-mppt-100-30/specifications.json)
  — `SCC110030210`, built-in Bluetooth and VE.Direct. 100 V maximum PV
  open-circuit voltage and 30 A rated charge current. Terminal capacity is
  not a cable-sizing recommendation.
- [Victron Smart IP43 12/30 (3) 120–240 V](victron-energy/smart-ip43-12-30-3-120-240v/specifications.json)
  — `PSC123053095`. Three isolated outputs share **30 A total** and one
  charging algorithm. Resolve the 108 vs 116 mm depth before fitting.
- [Simrad NSX 3012UW](simrad/nsx-3012uw/specifications.json) — 12-inch
  ULTRAWIDE, 1920 × 720. The record covers the display, including connector
  pinouts and transmit/receive PGNs. The transducer and chart bundle depend
  on the package SKU.

## Audio

- [Fusion Apollo MS-RA770](fusion/ms-ra770/specifications.json) —
  `010-01905-00`, 4.3-inch touchscreen, four line-out zones, two internally
  amplified zones, Wi-Fi, Ethernet and NMEA 2000. The 192 × 82 mm face and
  166 × 52 mm template opening are different measurements.

## Engine controls

- [Glendinning EEC-4](glendinning/eec4/specifications.json) — propulsion
  control system, not a unique shifter. Record the processor part number
  including suffix, underside head code, number of levers and keypad layout.
  Do not use the processor dimensions for the helm cutout.

## Other instruments and propulsion

- [Airmar 220WX](airmar/220wx/specifications.json) and
  [DST810](airmar/dst810/specifications.json) — the DST810 shows the wet face
  of the original rounded paddlewheel, not the Gen2 insert.
- [Hyundai SeasAll S270](hyundai-seasall/s270/specifications.json) — S270P
  example, engine only. Drive-package dimensions are not established.
- [Yacht Devices YDEG-04](yacht-devices/ydeg-04/specifications.json) — engine
  and generator gateway. Choose YDEG-04N for NMEA 2000 Micro Male or YDEG-04R
  for direct SeaTalk NG connection. The engine interface needs separate power.
- [Simrad NSS evo3S 12](simrad/nss-evo3s-12/specifications.json) — 12-inch
  touchscreen and keypad with illustrative chart and sonar content.
- [Victron Energy SmartShunt 500A](victron-energy/smartshunt-500a/specifications.json)
  — standard model, illustrated from the front, top and back.
- Generic simulation fixtures: [Engine ECU](generic/engine-ecu/device.json)
  and [Tank sender](generic/tank-sender/device.json)

## Review workflow

Keep serials, QR codes, boat-specific wiring and installation photos out of
the public library. Use manufacturer model numbers or redacted evidence.
Reference photos and manuals are linked, not licensed for redistribution by
default. Run `node --test` from the repository root to check records and
internal citations. Use the [equipment checklist](../EQUIPMENT_SPEC.md)
to fill in gaps in place. Catalog membership does not imply simulation support.
