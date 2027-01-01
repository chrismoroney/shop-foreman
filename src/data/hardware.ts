import { Hardware } from "@/domain/schema";
import { parseCatalog } from "./catalog";

/**
 * Empty on purpose. An entry needs a manufacturer spec that can be cited for
 * every rating and dimension, and anything the spec leaves out stays null.
 * Never add a product from memory, from a retailer listing, or by analogy with
 * a similar bracket. Until then, hardware comes from the user.
 */
export const hardwareCatalog = parseCatalog(Hardware, []);
