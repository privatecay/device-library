export interface Instrument {
  profile: string;
  description: string;
  functions: string[];
  protocols: string[];
  simulatedPGNs: number[];
}

export interface Simulation {
  defaults: { modelId: string; manufacturerCode: number; values: Record<string, number> };
  fields: Record<string, { label: string; min: number; max: number; step: number }>;
  deviceClass: number;
  deviceFunction: number;
  productCode: number;
  instanceGroup: string;
  engineCan?: { PROTOCOLS: string; ENGINE_CAN_SPEED: number };
}

export const catalog: { version: 1; manufacturers: Record<string, Record<string, Instrument>> };
export const simulations: Record<string, Simulation>;
