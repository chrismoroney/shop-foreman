import { describe, expect, it } from "vitest";
import { referenceLoads } from "@/data";
import {
  confirmReferenceLoad,
  DraftBrief,
  emptyDraft,
  finishBrief,
  missingEssentials,
  offerReferenceLoads,
  recordAnswers,
  type ReportedAnswers,
} from "@/domain/intake";

const said = <T>(...values: T[]) => ({
  values: values.map((value) => ({ value, quote: `said ${JSON.stringify(value)}` })),
  unknown: false,
});
const dontKnow = { values: [], unknown: true };
const load = (totalLb: number) =>
  said({ totalLb, distribution: "uniform" as const, basis: "user_stated" as const });

/** Records one message after another, starting from nothing. */
const draftFrom = (...messages: ReportedAnswers[]): DraftBrief =>
  messages.reduce(recordAnswers, emptyDraft);
const missingFields = (draft: DraftBrief) => missingEssentials(draft).map(({ field }) => field);

const complete: ReportedAnswers = {
  lengthIn: said(48),
  depthIn: said(11.25),
  load: load(160),
  studPositionsIn: said([8, 24, 40]),
  hardwareName: said("Acme rod"),
  loadRatingLb: said(100),
  ratingBasis: said("per_rod" as const),
  ratedDepthIn: said(12),
  ratedMomentLbIn: dontKnow,
  rodDiameterIn: said(0.75),
  rodLengthInsideShelfIn: said(6),
  tools: said(["drill" as const]),
  budgetUsd: said(120),
};

describe("missingEssentials", () => {
  it("asks for everything in a fixed order, with a question for each", () => {
    const missing = missingEssentials(emptyDraft);
    expect(missing.map(({ field }) => field)).toEqual([
      "lengthIn",
      "depthIn",
      "load",
      "studPositionsIn",
      "hardwareName",
      "tools",
      "budgetUsd",
    ]);
    for (const { question, reason } of missing) {
      expect(question).toContain("?");
      expect(reason).toBe("unanswered");
    }
  });

  it("keeps that order whatever order the answers came in", () => {
    const draft = draftFrom({ budgetUsd: said(120) }, { hardwareName: said("Acme") }, { depthIn: said(10) });
    expect(missingFields(draft)).toEqual([
      "lengthIn",
      "load",
      "studPositionsIn",
      "loadRatingLb",
      "ratedMomentLbIn",
      "rodDiameterIn",
      "rodLengthInsideShelfIn",
      "tools",
    ]);
  });

  it("finds nothing missing in a complete draft", () => {
    expect(missingEssentials(draftFrom(complete))).toEqual([]);
  });

  it("asks for a hardware detail only once the answer it depends on is known", () => {
    const named = draftFrom({ ...complete, loadRatingLb: dontKnow, ratingBasis: dontKnow });
    expect(missingFields(named)).toEqual([]);

    const { ratingBasis: _basis, ratedDepthIn: _depth, ...rated } = complete;
    expect(missingFields(draftFrom(rated))).toEqual(["ratingBasis", "ratedDepthIn"]);
    expect(missingFields(draftFrom({ ...complete, ratingBasis: said("per_pair" as const) }))).toEqual([
      "rodsPerBracket",
    ]);
    expect(missingFields(draftFrom({ ...complete, ratedMomentLbIn: said(400) }))).toEqual([
      "ratedMomentBasis",
    ]);
  });

  it("doesn't change the draft", () => {
    const draft = draftFrom(complete);
    const before = structuredClone(draft);
    missingEssentials(draft);
    recordAnswers(draft, { lengthIn: said(60) });
    expect(draft).toEqual(before);
  });
});

describe("studs", () => {
  const { studPositionsIn: _positions, ...withoutStuds } = complete;
  const studs = (lengthIn: number, spacing: number, first: number) => {
    const draft = draftFrom({
      ...withoutStuds,
      lengthIn: said(lengthIn),
      studSpacingIn: said(spacing),
      firstStudIn: said(first),
    });
    const finished = finishBrief(draft);
    return finished.ok ? finished.brief.studPositionsIn : finished.missing;
  };

  it("come from a spacing plus the first stud", () => {
    // 8, 8 + 16 = 24, 24 + 16 = 40. The next, 56, is past the 48 in shelf.
    expect(studs(48, 16, 8)).toEqual([8, 24, 40]);
    // A stud exactly at the end counts: 0, 16, 32, 48.
    expect(studs(48, 16, 0)).toEqual([0, 16, 32, 48]);
  });

  it("need both halves", () => {
    expect(missingFields(draftFrom({ ...withoutStuds, studSpacingIn: said(16) }))).toEqual(["firstStudIn"]);
    expect(missingFields(draftFrom({ ...withoutStuds, firstStudIn: said(8) }))).toEqual(["studSpacingIn"]);
  });

  it("are asked for again if none is behind the shelf, and the new answer replaces the old", () => {
    expect(studs(48, 16, 50)).toMatchObject([{ field: "studPositionsIn", reason: "unusable" }]);
    expect(studs(48, 1e-9, 0)).toMatchObject([{ field: "studPositionsIn", reason: "unusable" }]);
    const draft = draftFrom({ ...complete, studPositionsIn: said([50]) }, { studPositionsIn: said([24, 8]) });
    expect(draft.studPositionsIn).toMatchObject({ status: "answered", value: [8, 24] });
  });

  it("contradict each other if the spacing doesn't fit the positions", () => {
    const fits = draftFrom({ studPositionsIn: said([8, 40]) }, { studSpacingIn: said(16) });
    expect(fits.studPositionsIn.status).toBe("answered");
    const clash = draftFrom({ studPositionsIn: said([8, 24]) }, { studSpacingIn: said(24) });
    expect(missingEssentials(clash).find(({ field }) => field === "studPositionsIn")).toMatchObject({
      reason: "conflict",
      question: expect.stringContaining("studs at 8, 24 in / studs 24 in apart"),
    });
  });
});

describe("don't know", () => {
  it("is an answer for studs, hardware and budget, and becomes null", () => {
    const finished = finishBrief(
      draftFrom({
        lengthIn: said(48),
        depthIn: said(11.25),
        load: load(160),
        studPositionsIn: dontKnow,
        hardwareName: dontKnow,
        tools: said([]),
        budgetUsd: dontKnow,
      }),
    );
    expect(finished).toMatchObject({
      ok: true,
      hardware: null,
      brief: { studPositionsIn: null, hardwareId: null, tools: [], budgetUsd: null },
    });
  });

  it("isn't enough for length, depth, load and tools", () => {
    const draft = draftFrom(complete);
    for (const field of ["lengthIn", "depthIn", "load", "tools"] as const) {
      const missing = missingEssentials({ ...draft, [field]: { status: "unknown" } });
      expect(missing).toMatchObject([{ field, reason: "needed" }]);
    }
  });

  it("gives way to a later answer", () => {
    const draft = draftFrom({ budgetUsd: dontKnow }, { budgetUsd: said(120) });
    expect(draft.budgetUsd).toMatchObject({ status: "answered", value: 120 });
  });
});

describe("contradictory answers", () => {
  const conflict = { status: "unanswered", conflict: ["48 in", "60 in"] };

  it("leave the field unanswered, in one message or over two", () => {
    expect(draftFrom({ lengthIn: said(48, 60) }).lengthIn).toEqual(conflict);
    const draft = draftFrom(complete, { lengthIn: said(60) });
    expect(draft.lengthIn).toEqual(conflict);
    expect(missingEssentials(draft)).toEqual([
      {
        field: "lengthIn",
        reason: "conflict",
        question: "You gave answers that don't agree: 48 in / 60 in. How long should the shelf be, in inches?",
      },
    ]);
    expect(finishBrief(draft).ok).toBe(false);
  });

  it("are settled by the next answer", () => {
    const draft = draftFrom({ lengthIn: said(48, 60) }, { lengthIn: said(60) });
    expect(draft.lengthIn).toMatchObject({ status: "answered", value: 60 });
  });

  it("include a value followed by 'don't know'", () => {
    expect(draftFrom({ budgetUsd: said(120) }, { budgetUsd: dontKnow }).budgetUsd).toEqual({
      status: "unanswered",
      conflict: ["$120", "don't know"],
    });
  });

  it("don't include a repeated answer", () => {
    expect(draftFrom({ lengthIn: said(48) }, { lengthIn: said(48) }).lengthIn.status).toBe("answered");
  });

  it("about the product clear its ratings, which may belong to the other one", () => {
    const draft = draftFrom(complete, { hardwareName: said("Other rod") });
    expect(draft.hardwareName).toEqual({ status: "unanswered", conflict: ["Acme rod", "Other rod"] });
    expect(draft.loadRatingLb).toEqual({ status: "unanswered", conflict: null });
  });

  it("don't include more tools, which add up", () => {
    const draft = draftFrom({ tools: said(["drill" as const]) }, { tools: said(["clamps" as const]) });
    expect(draft.tools).toMatchObject({ status: "answered", value: ["drill", "clamps"] });
  });
});

describe("hardware", () => {
  it("typed by the user has the source kind 'user' and their words", () => {
    const finished = finishBrief(draftFrom(complete));
    expect(finished).toMatchObject({
      ok: true,
      brief: { hardwareId: "user-hardware" },
      hardware: {
        name: "Acme rod",
        manufacturer: null,
        loadRatingLb: { value: 100, source: { kind: "user", note: 'You wrote: "said 100"' } },
        ratedMomentLbIn: null,
      },
    });
  });

  it("is kept if the user knows the details but not the name", () => {
    const finished = finishBrief(draftFrom({ ...complete, hardwareName: dontKnow }));
    expect(finished).toMatchObject({ ok: true, hardware: { loadRatingLb: { value: 100 } } });
  });
});

describe("reference loads", () => {
  const [books] = referenceLoads;
  const { load: _load, ...withoutLoad } = complete;
  const draft = draftFrom(withoutLoad);

  it("are offered for the shelf's length, without answering for the user", () => {
    // 48 in is 4 ft, so 20 to 40 lb per ft is 80 to 160 lb.
    expect(offerReferenceLoads(draft, referenceLoads)).toMatchObject([{ minLb: 80, maxLb: 160 }]);
    expect(missingFields(draft)).toEqual(["load"]);
  });

  it("aren't offered without a length, or once there is a load", () => {
    expect(offerReferenceLoads(emptyDraft, referenceLoads)).toEqual([]);
    expect(offerReferenceLoads(draftFrom(complete), referenceLoads)).toEqual([]);
  });

  it("count only once a total in the range is confirmed", () => {
    expect(confirmReferenceLoad(draft, books!, 79)).toBeNull();
    expect(confirmReferenceLoad(draft, books!, 161)).toBeNull();
    expect(confirmReferenceLoad(draft, books!, NaN)).toBeNull();
    const confirmed = confirmReferenceLoad(draft, books!, 120)!;
    expect(finishBrief(confirmed)).toMatchObject({
      ok: true,
      brief: { load: { totalLb: 120, basis: "reference_confirmed" } },
    });
  });

  it("have to be confirmed again if the length comes into question", () => {
    const confirmed = confirmReferenceLoad(draft, books!, 120)!;
    const changed = recordAnswers(confirmed, { lengthIn: said(96) });
    expect(missingFields(changed)).toEqual(["lengthIn", "load"]);
  });
});

describe("DraftBrief", () => {
  it("parses what this code makes, and nothing looser", () => {
    for (const draft of [emptyDraft, draftFrom(complete), draftFrom({ lengthIn: said(48, 60) })]) {
      expect(DraftBrief.parse(JSON.parse(JSON.stringify(draft)))).toEqual(draft);
    }
    const { lengthIn: _length, ...incomplete } = emptyDraft;
    expect(DraftBrief.safeParse(incomplete).success).toBe(false);
    const negative = { status: "answered", value: -48, quote: null };
    expect(DraftBrief.safeParse({ ...emptyDraft, lengthIn: negative }).success).toBe(false);
  });
});
