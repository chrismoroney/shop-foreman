import "server-only";
import { canonicalJson } from "@/approval/canonical-json";
import { PlanRequest, type FinalPlan } from "@/approval/final-plan";
import { hashRevision } from "@/approval/revision";
import { checkData, hardwareCatalog } from "@/data";
import { makeBuildPlan } from "@/domain/build-plan";
import type { Hardware } from "@/domain/schema";
import { boardName, totalUsd } from "@/domain/shopping-list";
import { errorResponse, readInput } from "./http";

/**
 * The browser may only send numbers as the user's own. A published source is
 * accepted for hardware in the catalog, exactly as it is there. Otherwise a
 * request could invent a manufacturer's rating.
 */
function hasHonestSources(hardware: Hardware): boolean {
  const known = hardwareCatalog.find(({ id }) => id === hardware.id);
  if (known) return canonicalJson(known) === canonicalJson(hardware);
  return Object.values(hardware).every(
    (value) => value === null || typeof value !== "object" || value.source.kind === "user",
  );
}

/**
 * The gate before anything is final. It runs every check again on what it was
 * sent, and that run alone decides. The hash only shows that what arrived is
 * what the approval screen showed.
 */
export async function handlePlan(request: Request): Promise<Response> {
  const read = await readInput(request, PlanRequest);
  if (!read.ok) return read.response;
  const { hash, ...revision } = read.input;
  const { brief, hardware, design } = revision;

  if ((await hashRevision(revision)) !== hash) {
    const message = "This isn't the revision that was approved. Look at it again and approve it.";
    return errorResponse(409, { code: "revision_changed", message });
  }
  if (hardware && !hasHonestSources(hardware)) {
    const message = "The hardware has a source that this app didn't give it.";
    return errorResponse(422, { code: "unknown_source", message });
  }

  const review = { ...checkData, design, brief, hardware: hardware ? [hardware] : [] };
  const { report, draft, documents } = makeBuildPlan(review);
  const { verdict, results } = report;
  // A pass always has documents. If that ever changed, this would still refuse.
  if (draft || !documents) {
    const labels = results
      .filter(({ id }) => verdict.failed.includes(id) || verdict.unverified.includes(id))
      .map(({ label }) => label);
    const problem = verdict.status === "fail" ? "doesn't pass its checks" : "can't be verified";
    const message = `The server checked this design again, and it ${problem}: ${labels.join("; ")}.`;
    return errorResponse(422, { code: "not_a_pass", message }, { verdict });
  }

  const { cutList, shoppingList, steps } = documents;
  const plan: FinalPlan = {
    hash,
    revision,
    results,
    kerfIn: review.lumberDefaults.kerfIn.value,
    boards: cutList.boards.map((board) => ({ name: boardName(board, review), board })),
    shoppingList,
    totalUsd: totalUsd(shoppingList),
    steps,
  };
  return Response.json({ plan }, { headers: { "cache-control": "no-store" } });
}
