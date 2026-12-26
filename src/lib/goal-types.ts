/** Campaign goals as the campaign forms name them. */
export const GOAL_TYPE_LABELS: Record<string, string> = {
  visit: "Visits",
  signup: "Signups",
  sale: "Every sale (sent by API)",
};

export function goalTypeLabel(value: string | null): string {
  return GOAL_TYPE_LABELS[value ?? ""] ?? "Select a goal";
}
