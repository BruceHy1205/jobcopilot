/**
 * A prompt is a pure function of its input.
 *
 * No IO, no model access, no storage — so every prompt can be called directly from a
 * test and diffed across versions. `version` is carried into AnalysisMeta on every
 * result; without it a bad output cannot be traced back to the wording that caused it.
 */
export interface PromptSpec<TInput> {
  version: string;
  system: string;
  buildUser(input: TInput): string;
}

/** Bump on any substantive edit and keep the previous version for eval comparison. */
export function promptVersion(name: string, n: number): string {
  return `${name}@${n}`;
}
