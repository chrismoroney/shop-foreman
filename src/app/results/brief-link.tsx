import type { DraftField } from "@/domain/intake";
import { fieldInfo } from "@/workspace/fields";

/** Goes to the answer in the form. Its ID is set in brief-form.tsx. */
export const BriefLink = ({ field }: { field: DraftField }) => (
  <a href={`#brief-${field}`}>Go to “{fieldInfo[field].label}”</a>
);
