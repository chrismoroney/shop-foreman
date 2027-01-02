"use client";

import { useId, useState, type ReactNode } from "react";
import { referenceLoads } from "@/data/reference-loads";
import {
  blankHardware,
  offerReferenceLoads,
  unanswered,
  type DraftField,
  type MissingEssential,
  type ReferenceLoadOffer,
} from "@/domain/intake";
import { RatingBasis, Tool } from "@/domain/schema";
import {
  basisNames,
  fieldInfo,
  readText,
  sourceWords,
  textFor,
  toolNames,
  type ChoiceField,
  type TextField,
} from "@/workspace/fields";
import type { Session } from "@/workspace/session";
import type { Workspace } from "@/workspace/store";
import styles from "./workspace.module.css";

interface BriefProps {
  workspace: Workspace;
  session: Session;
  missing: MissingEssential[];
  inDemo: boolean;
}
type FieldProps<F extends DraftField> = BriefProps & { field: F };

/** Also the target of the links to open questions. */
const inputId = (field: DraftField): string => `brief-${field}`;

/** Where the answer came from, and the code's question if the answer given isn't enough. */
function Source({ session, missing, inDemo, field }: FieldProps<DraftField>) {
  const open = missing.find((item) => item.field === field);
  const words = sourceWords(session.draft, field, { asked: open !== undefined, demo: inDemo });
  // The question for a conflict already lists the answers.
  const text = open && open.reason !== "unanswered" ? open.question : words;
  return (
    <p id={`${inputId(field)}-source`} className={open ? styles.open : styles.source}>
      {text}
    </p>
  );
}

function DontKnow({
  workspace,
  session,
  field,
  onChange,
}: FieldProps<DraftField> & { onChange?: () => void }) {
  return (
    <label className={styles.check}>
      <input
        type="checkbox"
        checked={session.draft[field].status === "unknown"}
        onChange={(event) => {
          onChange?.();
          workspace.edit(field, event.target.checked ? { status: "unknown" } : unanswered);
        }}
      />
      <span>
        I don&apos;t know<span className={styles.hidden}>: {fieldInfo[field].label}</span>
      </span>
    </label>
  );
}

function FieldText(props: FieldProps<TextField>) {
  const { workspace, session, field } = props;
  const { label, unit, help } = fieldInfo[field];
  const id = inputId(field);
  /** What was typed but isn't in the brief yet, or couldn't be read. Null shows the brief's answer. */
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clear = () => {
    setTyped(null);
    setError(null);
  };

  const answer = session.draft[field];
  // An answer from the chat replaces text that couldn't be read.
  const replaced = error !== null && answer.status !== "unanswered";
  const shown = typed === null || replaced ? textFor(session.draft, field) : typed;
  const problem = replaced ? null : error;

  const commit = () => {
    if (typed === null || replaced) return;
    if (typed === textFor(session.draft, field) && error === null) return clear();
    const read = readText(field, typed);
    // Clearing the box doesn't undo a "don't know".
    if (!(typed.trim() === "" && answer.status === "unknown")) workspace.edit(field, read.answer);
    setError(read.error);
    if (!read.error) setTyped(null);
  };

  return (
    <div className={styles.field}>
      <label htmlFor={id}>
        {label}
        {unit && <span className={styles.unit}> ({unit})</span>}
      </label>
      {help && (
        <p id={`${id}-help`} className={styles.hint}>
          {help}
        </p>
      )}
      <input
        id={id}
        type="text"
        autoComplete="off"
        maxLength={field === "hardwareName" ? 80 : 200}
        value={shown}
        aria-invalid={problem !== null}
        aria-describedby={`${help ? `${id}-help ` : ""}${id}-source${problem ? ` ${id}-error` : ""}`}
        onChange={(event) => {
          setTyped(event.target.value);
          setError(null);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
      {problem && (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {problem}
        </p>
      )}
      <DontKnow {...props} onChange={clear} />
      <Source {...props} />
    </div>
  );
}

function FieldChoice(props: FieldProps<ChoiceField>) {
  const { workspace, session, field } = props;
  const { label, help } = fieldInfo[field];
  const id = inputId(field);
  const answer = session.draft[field];
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <p id={`${id}-help`} className={styles.hint}>
        {help}
      </p>
      <select
        id={id}
        value={answer.status === "answered" ? answer.value : ""}
        aria-describedby={`${id}-help ${id}-source`}
        onChange={(event) => {
          const basis = RatingBasis.safeParse(event.target.value);
          workspace.edit(
            field,
            basis.success ? { status: "answered", value: basis.data, quote: null } : unanswered,
          );
        }}
      >
        <option value="">Choose one</option>
        {RatingBasis.options.map((basis) => (
          <option key={basis} value={basis}>
            {basisNames[basis]}
          </option>
        ))}
      </select>
      <DontKnow {...props} />
      <Source {...props} />
    </div>
  );
}

function Tools(props: BriefProps) {
  const { workspace, session } = props;
  const answer = session.draft.tools;
  const owned = answer.status === "answered" ? answer.value : [];
  const id = inputId("tools");
  const toggle = (tool: Tool, has: boolean) => {
    const value = Tool.options.filter((item) => (item === tool ? has : owned.includes(item)));
    // Unchecking the last one isn't the same as saying you have none.
    workspace.edit("tools", value.length > 0 ? { status: "answered", value, quote: null } : unanswered);
  };
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={`${id}-help ${id}-source`}>
      <legend>{fieldInfo.tools.label}</legend>
      <p id={`${id}-help`} className={styles.hint}>
        {fieldInfo.tools.help}
      </p>
      <div className={styles.checks}>
        {Tool.options.map((tool) => (
          <label key={tool} className={styles.check}>
            <input
              type="checkbox"
              checked={owned.includes(tool)}
              onChange={(event) => toggle(tool, event.target.checked)}
            />
            <span>{toolNames[tool]}</span>
          </label>
        ))}
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={answer.status === "answered" && owned.length === 0}
            onChange={(event) =>
              workspace.edit(
                "tools",
                event.target.checked ? { status: "answered", value: [], quote: null } : unanswered,
              )
            }
          />
          <span>I have none of these</span>
        </label>
        <DontKnow {...props} field="tools" />
      </div>
      <Source {...props} field="tools" />
    </fieldset>
  );
}

/** A typical load with its source. It counts only once the user picks a number and confirms it. */
function TypicalLoad({ workspace, offer }: { workspace: Workspace; offer: ReferenceLoadOffer }) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { reference, minLb, maxLb, question } = offer;
  const confirm = () => {
    const { answer } = readText("loadRatingLb", text);
    const total = answer.status === "answered" && typeof answer.value === "number" ? answer.value : NaN;
    if (!workspace.useReferenceLoad(reference, total)) {
      setError(
        `Enter a total from ${Number(minLb.toFixed(1))} to ${Number(maxLb.toFixed(1))} lb. For any other load, use the box above.`,
      );
    }
  };
  return (
    <div className={styles.offer}>
      <p id={`${id}-question`}>{question}</p>
      <p>
        <a href={reference.source.url}>Source: {reference.source.title}</a>
      </p>
      <label htmlFor={id}>Total you pick (lb)</label>
      <div className={styles.actions}>
        <input
          id={id}
          type="text"
          autoComplete="off"
          value={text}
          aria-invalid={error !== null}
          aria-describedby={`${id}-question${error ? ` ${id}-error` : ""}`}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") confirm();
          }}
        />
        <button type="button" onClick={confirm}>
          Use this total
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset>
    <legend>{title}</legend>
    {children}
  </fieldset>
);

const hardwareFields: (TextField | ChoiceField)[] = [
  "hardwareName",
  "loadRatingLb",
  "ratingBasis",
  "rodsPerBracket",
  "ratedDepthIn",
  "rodDiameterIn",
  "rodLengthInsideShelfIn",
  "ratedMomentLbIn",
  "ratedMomentBasis",
];

function HardwareForm(props: BriefProps) {
  const { workspace, session, inDemo } = props;
  const blank = blankHardware(session.draft);
  return (
    <Group title="Hardware">
      {inDemo && (
        <p className={styles.madeUp}>
          <strong>Made up for the demo.</strong> This isn&apos;t a real product, and its numbers
          aren&apos;t real ratings.
        </p>
      )}
      <p>
        Copy these from the packaging or the maker&apos;s website. The app never fills them in for
        you.
      </p>
      <p>
        <strong>If you leave one blank, the app can&apos;t verify the design.</strong> It will say so
        instead of guessing. The exceptions are the fields marked “only needed if”, and the rated
        moment when there is a load rating.
      </p>
      {hardwareFields.map((field) =>
        field === "ratingBasis" || field === "ratedMomentBasis" ? (
          <FieldChoice key={field} {...props} field={field} />
        ) : (
          <FieldText key={field} {...props} field={field} />
        ),
      )}
      <button
        type="button"
        aria-disabled={blank.length === 0}
        onClick={() => workspace.leaveHardwareBlank()}
      >
        I don&apos;t know the blank ones
      </button>
    </Group>
  );
}

export function BriefForm({
  locked,
  notice,
  ...props
}: BriefProps & {
  /** True while a message is being read or a design is running. */
  locked: boolean;
  notice: string | null;
}) {
  const { workspace, session } = props;
  const offers = offerReferenceLoads(session.draft, referenceLoads);
  return (
    <section aria-labelledby="brief-title">
      <h2 id="brief-title">Your brief</h2>
      <p>
        Answers from the chat appear here with your own words as the source. You can change any of
        them, or fill in everything here without the chat.
      </p>
      <p role="status" className={notice ? styles.banner : undefined}>
        {notice}
      </p>
      {locked && <p>The brief can&apos;t change while the app is working on it.</p>}
      <fieldset disabled={locked} className={styles.form}>
        <legend className={styles.hidden}>Brief</legend>
        <Group title="Shelf">
          <FieldText {...props} field="lengthIn" />
          <FieldText {...props} field="depthIn" />
          <FieldText {...props} field="load" />
          <div id="typical-load" tabIndex={-1}>
            {offers.map((offer) => (
              <TypicalLoad key={offer.reference.id} workspace={workspace} offer={offer} />
            ))}
          </div>
        </Group>
        <Group title="Wall studs">
          <p>Give the center of each stud, or the spacing and the first stud. One replaces the other.</p>
          <FieldText {...props} field="studPositionsIn" />
          <FieldText {...props} field="studSpacingIn" />
          <FieldText {...props} field="firstStudIn" />
        </Group>
        <HardwareForm {...props} />
        <Tools {...props} />
        <Group title="Money">
          <FieldText {...props} field="budgetUsd" />
        </Group>
      </fieldset>
    </section>
  );
}
