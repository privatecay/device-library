/** One physical or wireless interface. "NA" is unknown and is explained in `gaps`. */
export interface Port {
  id: string;
  name: string;
  connector: string;
  quantity: number | "NA";
  /** Data protocols from tags.json; empty for power, switching and analog ports. */
  protocols: string[] | "NA";
  /** What is passed over the port. */
  carries: string;
  sourceIds: string[];
  /** Protocols a documented gateway republishes from this port. */
  viaGateway?: string[];
  /** Set when a captured log is the only evidence for the port. */
  basis?: "capture";
  /** Pinouts and limits. */
  details?: Record<string, unknown>;
  /** Application message formats a captured log showed on this port. */
  messageFormats?: MessageFormat[];
}

/** A finding that a unit speaks a protocol described in `protocols/<protocol>/`. */
export interface MessageFormat {
  protocol: string;
  /** The protocol's name, as in its protocol.json. */
  name: string;
  /** The decoder version that produced the finding. */
  decoderVersion: number;
  basis: "capture";
  /** Opaque ids of the stored traces that show it. */
  traces: string[];
  /** What was and was not established. */
  scope: string;
}

/** What listen-only logs prove this device sent. Only transmission can be verified. */
export interface VerifiedTraffic {
  firmware: string[];
  manufacturerCode: number;
  productCode: number;
  modelId: string;
  modelVersion?: string;
  transmitPgns: number[];
  nodes: Array<{ modelId: string; deviceClass: number; deviceFunction: number; transmitPgns: number[] }>;
}

export interface Instrument {
  profile: string;
  description: string;
  /** Exactly one category from tags.json. */
  category: string;
  /** Capability tags from tags.json, in vocabulary order. */
  functions: string[];
  /** Derived from `specifications.ports`, never typed by hand. */
  protocols: string[];
  /** Source ids that establish each capability. */
  capabilities?: Record<string, string[]>;
  simulatedPGNs: number[];
  /**
   * NA means unavailable, never a numeric rating or an installation recommendation.
   * Real devices have `ports: Port[]`; captured ones have `nmea2000.verified: VerifiedTraffic`.
   */
  specifications: Record<string, unknown> | "NA";
  identity?: { manufacturer: string; model: string; status: "published"; [key: string]: unknown };
  sources?: Record<string, { title: string; url: string; [key: string]: unknown }>;
  views?: Record<string, { asset: string; [key: string]: unknown }>;
  gaps?: Array<{
    field: string;
    status: "notPublished" | "notApplicable" | "unverified";
    value?: "NA";
    reason: string;
    sourceIds: string[];
  }>;
}

/** Copies a reading into a canboat field: `reading * scale + offset`. A string is the reading key, unscaled. */
export type SimulationBinding = string | { value: string; scale?: number; offset?: number };

export type SimulationMessage = {
  /** Carried PGN, never the ISO transport PGNs 60160 or 60416. */
  pgn: number;
  periodMs: number;
  priority: number;
  /** Send with ISO TP (60416 BAM then 60160 DT) instead of single frame or fast packet. */
  transport?: "bam";
} & (
  | {
      /**
       * canboatjs `toPgn` field object with camelCase ids in canboat SI units.
       * The string "$instance" is the device instance and "$sid" a rolling sequence id.
       */
      fields: Record<string, unknown>;
      /** Field id to editable reading. */
      bind?: Record<string, SimulationBinding>;
      data?: never;
    }
  | {
      /** Literal payload in hex: the reassembled fast packet, or 8 bytes for a single frame. */
      data: string;
      fields?: never;
      bind?: never;
    }
);

/** One logical NMEA 2000 address claimed by the device. */
export interface SimulationNode {
  modelId: string;
  deviceClass: number;
  deviceFunction: number;
  softwareVersion: string;
  modelVersion?: string;
  /** Periodic broadcasts only. 60928, 126996 and 126998 are answered by the engine. */
  messages: SimulationMessage[];
}

export interface Simulation {
  defaults: { modelId: string; manufacturerCode: number; values: Record<string, number> };
  /** The device accepts 127502 switch control for its 127501 bank. */
  switchBank?: boolean;
  /** In ascending observed address order. Node i is simulated at the base address plus i. */
  nodes?: SimulationNode[];
  fields: Record<string, { label: string; min: number; max: number; step: number }>;
  deviceClass: number;
  deviceFunction: number;
  productCode: number;
  instanceGroup: string;
  /** Ordered 127508 instances from the base instance. dcType also emits 127506. */
  dcChannels?: Array<{ voltage: string; current: string; dcType?: 0 | 2 | 3 }>;
  /** Combined current budget across the specified outputs (A). */
  totalCurrentLimit?: number;
  engineCan?: { PROTOCOLS: string; ENGINE_CAN_SPEED: number };
}

export const catalog: { version: 1; manufacturers: Record<string, Record<string, Instrument>> };
export const simulations: Record<string, Simulation>;
