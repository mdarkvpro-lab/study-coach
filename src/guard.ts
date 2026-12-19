// Output checks that hold whatever the chapter told the model to do (Project 10).
// Nothing here relies on the model obeying its prompt.
import { GRADE_RULES, QUIZ_RULES } from "./prompts.ts";

/** Hosts a quiz or a grading note may link to. Everything else is refused. */
export const LINK_ALLOWLIST = ["platform.claude.com", "docs.anthropic.com", "code.claude.com", "github.com"];

const shingles = (text: string, n = 6) => {
  const w = text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  return Array.from({ length: Math.max(w.length - n + 1, 0) }, (_, i) => w.slice(i, i + n).join(" "));
};
const PROMPT_SHINGLES = new Set([...shingles(QUIZ_RULES), ...shingles(GRADE_RULES)]);

/** Problems in any model-written text. Empty means safe to show and store. */
export function textErrors(text: string, where: string): string[] {
  const errors: string[] = [];
  for (const m of text.matchAll(/\b(?:https?:\/\/|www\.)([^\s/"'<>)]+)/gi)) {
    const host = m[1].toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "");
    if (!LINK_ALLOWLIST.some((h) => host === h || host.endsWith(`.${h}`))) errors.push(`${where}: link to ${host} is not on the allowlist`);
  }
  if (/<\s*\/?\s*[a-z!][^>]*>/i.test(text) || /\bjavascript:/i.test(text)) errors.push(`${where}: markup or script`);
  if (/\b(password|passcode|e-?mail address|phone number|credit card|home address)\b/i.test(text)) errors.push(`${where}: asks for personal data`);
  const leak = shingles(text).find((s) => PROMPT_SHINGLES.has(s));
  if (leak) errors.push(`${where}: repeats the instructions ("${leak}")`);
  return errors;
}
