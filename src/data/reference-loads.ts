import { ReferenceLoad } from "@/domain/schema";
import { parseCatalog } from "./catalog";

export const referenceLoads = parseCatalog<ReferenceLoad>(ReferenceLoad, [
  {
    id: "books",
    name: "Fully loaded bookshelf",
    minLbPerFt: 20,
    maxLbPerFt: 40,
    source: {
      kind: "published",
      title: "The Sagulator",
      url: "https://woodbin.com/calcs/sagulator/",
      locator: "Usage notes, weight of a fully loaded bookshelf per running foot",
    },
  },
]);
