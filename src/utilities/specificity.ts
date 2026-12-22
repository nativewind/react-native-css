/* eslint-disable */
import type { SpecificityArray, StyleRule } from "../compiler/compiler.types";

type InlineStyleRecord = Record<string, unknown> & {
  // Used to differentiate between InlineStyleRecord and StyleRule
  s?: never;
};

export const Specificity = {
  Order: 0,
  ClassName: 1,
  Important: 2,
  Inline: 3,
  PseudoElements: 4,
  PseudoClass: 1,
  // Not specificity: the edge keys a rule writes and overrides (see edge-keys.ts). Kept in this array because the runtime
  // already reads it for every rule, while a property of their own made mounting distinct rule sets 2% slower on Hermes
  EdgeWrites: 5,
  EdgeOverrides: 6,
  // Id: 0, - We don't support ID yet
  // StyleSheet: 0, - We don't support multiple stylesheets
};

const Important = Specificity.Important;
const Inline = Specificity.Inline;
const PseudoElements = Specificity.PseudoElements;
const ClassName = Specificity.ClassName;
const Order = Specificity.Order;

export const inlineSpecificity: SpecificityArray = [];
inlineSpecificity[Specificity.Inline] = 1;

/**
 * Most significant slot first. An unset slot ranks as zero, whether it is a hole in memory or the `null` the sheet's
 * JSON transport writes for one. Written out slot by slot because it runs for every pair of rules an element sorts.
 */
export const specificityCompareFn = (
  a: StyleRule | InlineStyleRecord,
  b: StyleRule | InlineStyleRecord,
): number => {
  const aSpec = a.s || inlineSpecificity;
  const bSpec = b.s || inlineSpecificity;

  return (
    (aSpec[Important] || 0) - (bSpec[Important] || 0) ||
    (aSpec[Inline] || 0) - (bSpec[Inline] || 0) ||
    (aSpec[PseudoElements] || 0) - (bSpec[PseudoElements] || 0) ||
    (aSpec[ClassName] || 0) - (bSpec[ClassName] || 0) ||
    (aSpec[Order] || 0) - (bSpec[Order] || 0)
  );
};
