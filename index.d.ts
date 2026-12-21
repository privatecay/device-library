export interface Instrument {
  profile: string;
  description: string;
  functions: string[];
  protocols: string[];
  simulatedPGNs: number[];
  /** NA means unavailable, never a numeric rating or an installation recommendation. */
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

export interface Simulation {
  defaults: { modelId: string; manufacturerCode: number; values: Record<string, number> };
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
