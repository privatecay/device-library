---
name: New Device Request
about: Requesting new device to be added to the library
title: "[NEW DEVICE]"
labels: ''
assignees: wmbutler
type: Task

---

The fastest way to get your device added is to use this agent prompt with your favorite agent and then paste the results into this submission. Adds should happen pretty quickly. Thanks!

## Equipment Request
**Manufacturer:** <MANUFACTURER>
**Model Number:** <MODEL_NUMBER>

### Additional Information (Optional)
- Product name:
- Manufacturer product URL:
- Part number / SKU:
- Specific variant:
- Manual or datasheet URL:
- NMEA 2000 PGN table or firmware version, if known:
- Additional notes:
Please do not include serial numbers or private vessel information.
---

```
## Agent Instructions
Research, verify, and add the requested equipment to the device
library following the complete EQUIPMENT_SPEC.md standard.
### 1. Identify and Check for Duplicates
- Search the existing catalog for matching manufacturers, models,
  aliases, part numbers, SKUs and alternate product names.
- Confirm the exact product identity, generation and variant.
- Distinguish individual components from systems and bundled kits.
- If an existing record is found, critically review both the existing
  and newly discovered information.
- Merge verified improvements into the existing record, preserving
  its profile ID, simulation and previously verified information.
- Never create an unnecessary duplicate.
### 2. Research and Verify
Conduct comprehensive research using publicly available sources,
prioritizing:
- Official manufacturer product pages
- Technical specification sheets
- Installation and operating manuals
- Engineering drawings and CAD files
- Mounting and cutout templates
- Wiring diagrams and connector documentation
- Certification records
- Service bulletins and product revisions
- Authorized distributors where primary sources are unavailable
Collect every reliably documented specification available.
Do not limit research to marketing specifications.
Record source URLs, document revisions, page references and
applicable product variants. Associate every factual claim with
its supporting source.
### 3. Physical and Installation Specifications
Research all applicable details, including:
- Overall dimensions and weight
- Housing dimensions and materials
- Mounting methods and orientations
- Cutout dimensions and tolerances
- Mounting hole locations and fasteners
- Installation and service clearances
- Connector and cable clearances
- Environmental operating limits
- Waterproofing and ingress protection
- Certifications and safety requirements
Normalize measurements into the standard units defined in
EQUIPMENT_SPEC.md while preserving original published values
and measurement conditions.
### 4. Electrical and Connectivity Specifications
Where applicable, document:
- Nominal and allowable supply voltages
- Typical, maximum, standby and startup current
- Power consumption and output ratings
- Fuse and circuit breaker requirements
- Wire sizing and terminal requirements
- Grounding, isolation and protection
- Physical port count, location and purpose
- Connector types, dimensions, gender and pinouts
- Required cables, adapters and accessories
- Supported communication protocols
- NMEA 2000 connector, power and LEN
- NMEA 0183 sentences
- Ethernet, CAN, wireless and proprietary interfaces
- Firmware-dependent capabilities
Distinguish native device capabilities from gateway translations
and simulated behavior.
### 4a. Research NMEA 2000 PGNs for Every Submission
- Check the exact model and variant for native NMEA 2000 support
  or a required gateway, even if the submitter supplied no PGNs.
- Search manufacturer PGN tables, supported-data appendices,
  installation, operating and commissioning manuals, and firmware notes.
  If a table is missing, check older editions and archived manuals.
- Record native transmit and receive PGNs separately, including
  proprietary numbers, logical devices, fields and rates where published.
  Cite document revision, pages and firmware scope. Do not assume an
  older table applies to newer firmware.
- Follow EQUIPMENT_SPEC.md for structured PGN fields. Never infer
  support from CANboat, another model, a gateway or a simulator.
- Record unknowns as "NA" with sources checked in gaps. Explain
  confirmed non-applicability. Missing PGNs never block listing.
### 5. Equipment-Specific Specifications
Apply every relevant equipment-specific section of
EQUIPMENT_SPEC.md.
Capture the complete manufacturer specification for the
equipment type, including performance curves, operating limits,
compatibility, calibration, maintenance and safety requirements.
Examples include pump flow and pressure curves, battery charge
profiles, engine torque curves, sensor accuracy, display
characteristics and amplifier output ratings.
### 6. Product Imagery
- Locate a real, verified photograph of the exact model.
- Prefer official manufacturer photography.
- Never substitute a visually similar model without verification.
- Produce original, consistent, near-photorealistic illustrations
  based on verified references.
- The primary image must be a centered, head-on view of the
  most recognizable working face.
- Seek the following additional views:
  - Left
  - Right
  - Top
  - Bottom
  - Back
  - Axonometric / isometric
- Follow the catalog's SVG framing, normalization, transparency
  and styling requirements.
- Never invent hidden details, connectors or physical features.
- Record reference sources and distribution permissions.
### 7. Documentation
- Locate the official installation and operating manuals.
- Include local copies in the model's manuals directory when
  redistribution is permitted.
- Always record official document URLs when available.
- A missing manual does not prevent catalog inclusion.
### 8. Missing or Conflicting Information
- Never guess, fabricate or silently extrapolate specifications.
- Use "NA" for information that could not be located.
- Record missing information and sources checked in gaps.
- Mark conflicting or uncertain information as unverified.
- Preserve competing claims and their supporting evidence.
- Distinguish unavailable information from not-applicable fields.
- Never combine specifications from incompatible variants.
- Missing information must not prevent catalog inclusion.
### 9. Catalog Integration
Create or enrich the equipment record using:
manufacturers/<manufacturer>/<model>/
    device.json
    specifications.json
    simulation.json (when applicable)
    images/
    manuals/
- Always maintain separate manufacturer and model directories.
- Use lowercase, hyphenated directory names.
- Add equipment directly to the official catalog.
- Update the manufacturer index.
- Preserve existing stable identifiers.
- Keep manufacturer specifications independent of application,
  vessel configuration and simulation behavior.
- Do not require simulation support for catalog inclusion.
### 10. Validation
Before completing the request:
- Run the catalog duplicate checker.
- Run node --test.
- Verify JSON structure and source references.
- Check unit conversions and dimensional consistency.
- Verify electrical ratings and connection counts.
- Run npm run build and verify device-to-PGN links and backlinks,
  including transmit, receive and simulated roles where applicable.
- Review artwork against verified product references.
- Confirm that no private information has been included.
### Completion Summary
Report:
- Confirmed manufacturer and model
- Whether the record was created or enriched
- Catalog directory and files added or updated
- Primary sources consulted
- Specifications collected
- PGN research results, firmware scope and unresolved message coverage
- Available imagery and manuals
- Unresolved variants or conflicting information
- Missing specifications and research gaps
- Validation results
The objective is to produce the most comprehensive, accurate,
verifiable equipment record possible without inventing information
or delaying catalog inclusion.
```
