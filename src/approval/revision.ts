import { z } from "zod";
import { Design, Hardware, ProjectBrief } from "@/domain/schema";
import { canonicalJson } from "./canonical-json";

/** What the user approves. A change to any part of it makes it another revision. */
export const Revision = z.strictObject({
  brief: ProjectBrief,
  /** Null if the user doesn't know it. Such a design can't pass. */
  hardware: Hardware.nullable(),
  design: Design,
});
export type Revision = z.infer<typeof Revision>;

/** SHA-256 as 64 lowercase hexadecimal digits. */
export const RevisionHash = z.string().regex(/^[0-9a-f]{64}$/, "must be a SHA-256 hash in hex");

/** False on a page opened over plain http from another machine, where browsers turn hashing off. */
export const canHash = (): boolean => globalThis.crypto?.subtle !== undefined;

/**
 * SHA-256 of the UTF-8 bytes of the revision's canonical JSON. It says which
 * revision was approved. It is not a signature: anyone can compute it. See
 * docs/decisions/0011-approval-and-the-revision-hash.md.
 */
export async function hashRevision({ brief, hardware, design }: Revision): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson({ brief, hardware, design }));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
