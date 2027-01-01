import { LumberDefaults, LumberStock, type PublishedNumber } from "@/domain/schema";
import { parseCatalog } from "./catalog";

export const lumberDefaults: LumberDefaults = LumberDefaults.parse({
  kerfIn: {
    basis: "assumption",
    value: 0.125,
    note: "Assumes a saw kerf of 1/8 in. Change it to match your blade.",
  },
  soldLengthsIn: {
    basis: "assumption",
    value: [72, 96, 120, 144],
    note: "Assumes boards are sold in 6, 8, 10 and 12 ft lengths. Check what your store carries.",
  },
  assumptions: [
    "Actual sizes come from the softwood lumber standard. Hardwood boards sold surfaced on four sides are assumed to match.",
    "Only home-center boards are considered, with glue-ups only if you have clamps.",
  ],
} satisfies LumberDefaults);

const cite = (value: number, row: string): PublishedNumber => ({
  value,
  source: {
    kind: "published",
    title: "NIST Voluntary Product Standard PS 20-25, American Softwood Lumber Standard",
    url: "https://www.nist.gov/document/ps-20-25-final",
    locator: `Table 3, minimum dressed size, dry, ${row}`,
  },
});

const thicknesses = [
  { slug: "1", nominal: "1", actualIn: 0.75, item: "boards" },
  { slug: "1.25", nominal: "1-1/4", actualIn: 1, item: "boards" },
  { slug: "2", nominal: "2", actualIn: 1.5, item: "dimension" },
];

const widths = [
  { nominal: "4", actualIn: 3.5 },
  { nominal: "6", actualIn: 5.5 },
  { nominal: "8", actualIn: 7.25 },
  { nominal: "10", actualIn: 9.25 },
  { nominal: "12", actualIn: 11.25 },
];

/** The standard says every thickness comes in every width, so this is the full grid. */
export const lumberStock = parseCatalog(
  LumberStock,
  thicknesses.flatMap((thickness) =>
    widths.map((width) => ({
      id: `${thickness.slug}x${width.nominal}`,
      nominalName: `${thickness.nominal}x${width.nominal}`,
      actualThicknessIn: cite(
        thickness.actualIn,
        `${thickness.item}, nominal thickness ${thickness.nominal}`,
      ),
      actualWidthIn: cite(width.actualIn, `${thickness.item}, nominal width ${width.nominal}`),
      soldLengthsIn: lumberDefaults.soldLengthsIn,
    })),
  ),
);
