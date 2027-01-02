import { lumberStock, woodMaterials } from "@/data";
import type { CheckResult, Design, MountingPoint, Part } from "@/domain/schema";
import { formatComparison, statusWords } from "@/format";

/** What a revision is made of: the design, and what the checks made of it. */
export interface Revision {
  design: Design;
  results: readonly CheckResult[];
  verdict: { status: CheckResult["status"] };
}

/** Values are ready to show. The unit is empty if they have none, or if each has its own. */
export interface FieldChange {
  field: string;
  before: string;
  after: string;
  unit: string;
}

/** Something that has an ID. Only a changed one has changes. */
export interface ItemChange {
  id: string;
  kind: "changed" | "added" | "removed";
  changes: FieldChange[];
}

export interface CheckChange extends ItemChange {
  label: string;
  statusChanged: boolean;
}

export interface RevisionDiff {
  /** Null if the verdict is the same. */
  verdict: FieldChange | null;
  slab: FieldChange[];
  parts: ItemChange[];
  joints: ItemChange[];
  rods: ItemChange[];
  checks: CheckChange[];
}

/** A field's text and unit. Design numbers are shown in full, so a small change is never hidden. */
type Shown = Record<string, readonly [text: string, unit: string]>;

function compareFields(before: Shown, after: Shown): FieldChange[] {
  return Object.keys({ ...before, ...after }).flatMap((field): FieldChange[] => {
    const [textBefore, unitBefore] = before[field] ?? ["none", ""];
    const [textAfter, unitAfter] = after[field] ?? ["none", ""];
    if (textBefore === textAfter && unitBefore === unitAfter) return [];
    return [{ field, before: textBefore, after: textAfter, unit: unitAfter || unitBefore }];
  });
}

/** Matches by ID, so putting the items in another order isn't a change. */
function compareItems<T extends { id: string }>(
  before: readonly T[],
  after: readonly T[],
  show: (item: T) => Shown,
): ItemChange[] {
  const ids = [...new Set([...before, ...after].map(({ id }) => id))];
  return ids.flatMap((id): ItemChange[] => {
    const old = before.find((item) => item.id === id);
    const now = after.find((item) => item.id === id);
    if (!old) return [{ id, kind: "added", changes: [] }];
    if (!now) return [{ id, kind: "removed", changes: [] }];
    const changes = compareFields(show(old), show(now));
    return changes.length > 0 ? [{ id, kind: "changed", changes }] : [];
  });
}

const inches = (value: number) => [String(value), "in"] as const;
const words = (text: string) => [text, ""] as const;

const showSlab = ({ lengthIn, depthIn, thicknessIn }: Design["slab"]): Shown => ({
  length: inches(lengthIn),
  depth: inches(depthIn),
  thickness: inches(thicknessIn),
});

const showPart = (part: Part): Shown => ({
  role: words(part.role === "slab" ? "whole slab" : "strip"),
  wood: words(woodMaterials.find(({ id }) => id === part.materialId)?.name ?? part.materialId),
  board: words(lumberStock.find(({ id }) => id === part.stockId)?.nominalName ?? part.stockId),
  length: inches(part.lengthIn),
  width: inches(part.widthIn),
  thickness: inches(part.thicknessIn),
  grain: words(part.grain === "along_length" ? "along the length" : "across the length"),
  quantity: words(String(part.quantity)),
});

const showJoint = ({ type, partIds }: Design["joints"][number]): Shown => ({
  type: words(type === "edge_glue" ? "edge glue" : type),
  parts: words([...partIds].sort().join(", ")),
});

const showRod = ({ xIn, hardwareId }: MountingPoint): Shown => ({
  position: inches(xIn),
  hardware: words(hardwareId),
});

/** Adds digits where needed, so two different numbers never look the same. */
function compareNumbers(
  field: string,
  before: { value: number; unit: string } | null,
  after: { value: number; unit: string } | null,
): FieldChange[] {
  const alone = (side: { value: number; unit: string } | null): string =>
    side
      ? formatComparison({ actual: side.value, limit: side.value, unit: side.unit }).actual
      : "not calculated";
  if (!before || !after || before.unit !== after.unit) {
    return before || after
      ? [{ field, before: alone(before), after: alone(after), unit: "" }]
      : [];
  }
  if (before.value === after.value) return [];
  const text = formatComparison({ actual: before.value, limit: after.value, unit: "" });
  return [{ field, before: text.actual, after: text.limit, unit: after.unit }];
}

const measured = (result: CheckResult, key: "actual" | "limit") =>
  result.status === "cannot_verify" ? null : { value: result[key], unit: result.unit };

const missingFrom = (result: CheckResult): string =>
  result.status === "cannot_verify" ? result.missing.join("; ") : "nothing";

function compareChecks(
  before: readonly CheckResult[],
  after: readonly CheckResult[],
): CheckChange[] {
  const ids = [...new Set([...before, ...after].map(({ id }) => id))];
  return ids.flatMap((id): CheckChange[] => {
    const old = before.find((result) => result.id === id);
    const now = after.find((result) => result.id === id);
    const label = (now ?? old)?.label ?? id;
    if (!old) return [{ id, label, kind: "added", statusChanged: true, changes: [] }];
    if (!now) return [{ id, label, kind: "removed", statusChanged: true, changes: [] }];
    const changes = [
      ...compareFields(
        { status: words(statusWords[old.status]) },
        { status: words(statusWords[now.status]) },
      ),
      ...compareNumbers("actual", measured(old, "actual"), measured(now, "actual")),
      ...compareNumbers("limit", measured(old, "limit"), measured(now, "limit")),
      ...compareFields({ missing: words(missingFrom(old)) }, { missing: words(missingFrom(now)) }),
    ];
    return changes.length > 0
      ? [{ id, label, kind: "changed", statusChanged: old.status !== now.status, changes }]
      : [];
  });
}

/** What is different in `after`. Shows results, and never decides one. */
export function diffRevisions(before: Revision, after: Revision): RevisionDiff {
  const [verdict = null] = compareFields(
    { verdict: words(statusWords[before.verdict.status]) },
    { verdict: words(statusWords[after.verdict.status]) },
  );
  return {
    verdict,
    slab: compareFields(showSlab(before.design.slab), showSlab(after.design.slab)),
    parts: compareItems(before.design.parts, after.design.parts, showPart),
    joints: compareItems(before.design.joints, after.design.joints, showJoint),
    rods: compareItems(before.design.mountingPoints, after.design.mountingPoints, showRod),
    checks: compareChecks(before.results, after.results),
  };
}

/** For example "thickness 0.75 → 1.5 in". */
export const describeChange = ({ field, before, after, unit }: FieldChange): string =>
  `${field} ${before} → ${after}${unit ? ` ${unit}` : ""}`;
