import { structuralConstants } from "./constants";
import { woodMaterials } from "./materials";
import { prices } from "./prices";
import { lumberDefaults, lumberStock } from "./stock";

export * from "./constants";
export * from "./hardware";
export * from "./materials";
export * from "./model-prices";
export * from "./model-tokens";
export * from "./prices";
export * from "./reference-loads";
export * from "./stock";

/** The built-in data that runChecks needs, apart from the design, brief and hardware. */
export const checkData = {
  materials: woodMaterials,
  stock: lumberStock,
  lumberDefaults,
  constants: structuralConstants,
  prices,
};
