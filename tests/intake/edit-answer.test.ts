import { describe, expect, it } from "vitest";
import { referenceLoads } from "@/data";
import {
  blankHardware,
  confirmReferenceLoad,
  editAnswer,
  emptyDraft,
  finishBrief,
  hardwareIsUnknown,
  leaveHardwareBlank,
  missingEssentials,
  recordAnswers,
  type DraftBrief,
} from "@/domain/intake";

const answered = <T>(value: T, quote: string | null = null) => ({
  status: "answered" as const,
  value,
  quote,
});
const unknown = { status: "unknown" as const };
const blank = { status: "unanswered" as const, conflict: null };

describe("editAnswer", () => {
  it("replaces an answer, where the chat would report a conflict", () => {
    const draft = { ...emptyDraft, lengthIn: answered(48, "48 in") };
    expect(editAnswer(draft, "lengthIn", answered(60)).lengthIn).toEqual(answered(60));
    const reported = { lengthIn: { values: [{ value: 60, quote: "60 in" }], unknown: false } };
    expect(recordAnswers(draft, reported).lengthIn.status).toBe("unanswered");
  });

  it("settles a conflict", () => {
    const draft: DraftBrief = {
      ...emptyDraft,
      lengthIn: { status: "unanswered", conflict: ["48 in", "60 in"] },
    };
    expect(editAnswer(draft, "lengthIn", answered(48)).lengthIn).toEqual(answered(48));
  });

  it("keeps the user's words if the value is the same", () => {
    const draft = { ...emptyDraft, lengthIn: answered(48, "4 ft") };
    expect(editAnswer(draft, "lengthIn", answered(48))).toBe(draft);
  });

  it("rejects a value that the field can't hold", () => {
    expect(() => editAnswer(emptyDraft, "lengthIn", answered(-1))).toThrow();
    expect(() => editAnswer(emptyDraft, "tools", answered(48))).toThrow();
  });

  it("clears a reference load when the length changes, but not a load the user gave", () => {
    const sized = { ...emptyDraft, lengthIn: answered(48) };
    const reference = confirmReferenceLoad(sized, referenceLoads[0]!, 100)!;
    expect(reference.load.status).toBe("answered");
    expect(editAnswer(reference, "lengthIn", answered(24)).load).toEqual(blank);

    const load = { totalLb: 100, distribution: "uniform", basis: "user_stated" } as const;
    const stated = editAnswer(sized, "load", answered(load));
    expect(editAnswer(stated, "lengthIn", answered(24)).load).toEqual(answered(load));
  });

  it("never carries one product's details over to another", () => {
    const draft = { ...emptyDraft, hardwareName: answered("A"), loadRatingLb: answered(100) };
    expect(editAnswer(draft, "hardwareName", answered("B")).loadRatingLb).toEqual(blank);
    // Not in two steps either.
    const nameless = editAnswer(draft, "hardwareName", blank);
    expect(editAnswer(nameless, "hardwareName", answered("B")).loadRatingLb).toEqual(blank);
    // Naming hardware for the first time keeps details entered before it.
    const details = { ...emptyDraft, loadRatingLb: answered(100) };
    expect(editAnswer(details, "hardwareName", answered("A")).loadRatingLb).toEqual(answered(100));
  });

  it("lets one way of giving the studs replace the other", () => {
    const spaced = {
      ...emptyDraft,
      lengthIn: answered(48),
      studSpacingIn: answered(16),
      firstStudIn: answered(8),
    };
    const listed = editAnswer(spaced, "studPositionsIn", answered([6, 22]));
    expect(listed).toMatchObject({ studSpacingIn: blank, firstStudIn: blank });
    const again = editAnswer(listed, "studSpacingIn", answered(16));
    expect(again.studPositionsIn).toEqual(blank);
    expect(missingEssentials(again).map(({ field }) => field)).toContain("firstStudIn");
  });
});

describe("leaveHardwareBlank", () => {
  it("records unknown hardware if nothing is filled in", () => {
    const draft = leaveHardwareBlank(emptyDraft);
    expect(hardwareIsUnknown(draft)).toBe(true);
    expect(blankHardware(draft)).toEqual([]);
  });

  it("also settles the questions that open up, and keeps what was filled in", () => {
    const draft = leaveHardwareBlank({ ...emptyDraft, loadRatingLb: answered(100) });
    expect(draft).toMatchObject({
      hardwareName: unknown,
      loadRatingLb: answered(100),
      ratingBasis: unknown,
      ratedDepthIn: unknown,
      rodDiameterIn: unknown,
    });
    expect(blankHardware(draft)).toEqual([]);
  });

  it("leaves a contradiction for the user", () => {
    const draft: DraftBrief = {
      ...emptyDraft,
      hardwareName: answered("A"),
      rodDiameterIn: { status: "unanswered", conflict: ["0.5 in", "0.75 in"] },
    };
    expect(leaveHardwareBlank(draft).rodDiameterIn).toEqual(draft.rodDiameterIn);
    expect(finishBrief(leaveHardwareBlank(draft)).ok).toBe(false);
  });
});
