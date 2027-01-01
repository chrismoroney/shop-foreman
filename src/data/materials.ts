import { WoodMaterial, type PublishedNumber } from "@/domain/schema";
import { parseCatalog } from "./catalog";

/** One row of the source table. Null is where the table gives no value. */
function wood(
  id: string,
  name: string,
  row: {
    specificGravity: number;
    modulusOfRupturePsi: number;
    modulusOfElasticityPsi: number;
    tensionPerpendicularPsi: number | null;
  },
): WoodMaterial {
  const cite = (value: number, column: string): PublishedNumber => ({
    value,
    source: {
      kind: "published",
      title: "USDA Forest Products Laboratory, Wood Handbook, FPL-GTR-282 (2021)",
      url: "https://research.fs.usda.gov/download/treesearch/62244.pdf",
      locator: `Chapter 5, Table 5-3b, ${name}, 12% moisture row, ${column}`,
    },
  });

  return {
    id,
    name,
    specificGravity: cite(row.specificGravity, "specific gravity"),
    modulusOfRupturePsi: cite(row.modulusOfRupturePsi, "modulus of rupture"),
    modulusOfElasticityPsi: cite(
      row.modulusOfElasticityPsi,
      "modulus of elasticity (printed in 10^6 psi)",
    ),
    tensionPerpendicularPsi:
      row.tensionPerpendicularPsi === null
        ? null
        : cite(row.tensionPerpendicularPsi, "tension perpendicular to grain"),
  };
}

export const woodMaterials = parseCatalog(WoodMaterial, [
  wood("yellow-poplar", "Yellow-poplar", {
    specificGravity: 0.42,
    modulusOfRupturePsi: 10_100,
    modulusOfElasticityPsi: 1_580_000,
    tensionPerpendicularPsi: 540,
  }),
  wood("oak-northern-red", "Oak, northern red", {
    specificGravity: 0.63,
    modulusOfRupturePsi: 14_300,
    modulusOfElasticityPsi: 1_820_000,
    tensionPerpendicularPsi: 800,
  }),
  wood("oak-white", "Oak, white", {
    specificGravity: 0.68,
    modulusOfRupturePsi: 15_200,
    modulusOfElasticityPsi: 1_780_000,
    tensionPerpendicularPsi: 800,
  }),
  wood("maple-red", "Maple, red", {
    specificGravity: 0.54,
    modulusOfRupturePsi: 13_400,
    modulusOfElasticityPsi: 1_640_000,
    tensionPerpendicularPsi: null,
  }),
  wood("maple-sugar", "Maple, sugar", {
    specificGravity: 0.63,
    modulusOfRupturePsi: 15_800,
    modulusOfElasticityPsi: 1_830_000,
    tensionPerpendicularPsi: null,
  }),
  wood("walnut-black", "Walnut, black", {
    specificGravity: 0.55,
    modulusOfRupturePsi: 14_600,
    modulusOfElasticityPsi: 1_680_000,
    tensionPerpendicularPsi: 690,
  }),
  wood("douglas-fir-coast", "Douglas-fir, coast", {
    specificGravity: 0.48,
    modulusOfRupturePsi: 12_400,
    modulusOfElasticityPsi: 1_950_000,
    tensionPerpendicularPsi: 340,
  }),
  wood("pine-eastern-white", "Pine, eastern white", {
    specificGravity: 0.35,
    modulusOfRupturePsi: 8_600,
    modulusOfElasticityPsi: 1_240_000,
    tensionPerpendicularPsi: 310,
  }),
  wood("pine-loblolly", "Pine, loblolly", {
    specificGravity: 0.51,
    modulusOfRupturePsi: 12_800,
    modulusOfElasticityPsi: 1_790_000,
    tensionPerpendicularPsi: 470,
  }),
]);
