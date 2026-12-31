import type { t } from "../i18n/strings";
import type { ReportReason } from "./api";

/** What can be wrong, in the order it is asked, with the name of its text. */
export const REASONS: readonly (readonly [ReportReason, Parameters<typeof t>[0]])[] = [
  ["over", "reportOver"], ["date", "reportDate"], ["place", "reportPlace"],
  ["price", "reportPrice"], ["children", "reportChildren"], ["other", "reportOther"],
];
