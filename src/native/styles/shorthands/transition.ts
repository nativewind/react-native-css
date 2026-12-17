import {
  expandTransitionProperties,
  isCommaList,
  round,
  timingFunctionValue,
} from "react-native-css/utilities";

import { ShortHandSymbol } from "../constants";
import type { StyleFunctionResolver } from "../resolve";

const EASING_KEYWORDS: ReadonlySet<string> = new Set([
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "step-start",
  "step-end",
]);

function isEasingKeyword(token: string): boolean {
  return EASING_KEYWORDS.has(token.toLowerCase());
}

/** An easing keyword in the case React Native reads, or a `cubic-bezier()` or `steps()` already resolved to Reanimated's easing object, which Reanimated knows by its `normalize`. */
function readEasing(token: unknown): unknown {
  if (typeof token === "string") {
    return isEasingKeyword(token) ? token.toLowerCase() : undefined;
  }

  return typeof token === "object" &&
    token !== null &&
    typeof (token as { readonly normalize?: unknown }).normalize === "function"
    ? token
    : undefined;
}

/** A time a script sets on a variable, `"300ms"` or `"0.3s"`, in milliseconds at the compiler's precision. */
function readTimeText(text: string): number | undefined {
  const time = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(ms|s)$/i.exec(
    text.trim(),
  );
  const [, amount, unit] = time ?? [];
  return amount === undefined
    ? undefined
    : round(Number(amount) * (unit?.toLowerCase() === "s" ? 1000 : 1));
}

/** A time in milliseconds, as the compiler writes one or a script sets one. */
function readTime(token: unknown): number | undefined {
  return typeof token === "string"
    ? readTimeText(token)
    : typeof token === "number"
      ? token
      : undefined;
}

/** An ident sequence (css-syntax-3), the shape a property name must have. */
const IDENTIFIER = /^(?:--|-?[a-z_\u0080-\uffff])[\w\u0080-\uffff-]*$/i;

/** One `<single-transition>` (CSS Transitions 1 §2.5). */
interface SingleTransition {
  readonly property: string;
  readonly duration: number;
  readonly delay: number;
  readonly timingFunction: unknown;
}

/**
 * One comma group's tokens, in any order, or nothing when a component repeats or a token is none of them.
 * The first time that can be a duration, one not negative, is the duration and the other the delay (CSS Transitions 1 §2.5).
 */
function readSingleTransition(
  tokens: readonly unknown[],
): SingleTransition | undefined {
  let property: string | undefined;
  let duration: number | undefined;
  let delay: number | undefined;
  let timingFunction: unknown;

  for (const token of tokens) {
    const time = readTime(token);
    if (time !== undefined) {
      if (duration === undefined && time >= 0) {
        duration = time;
      } else if (delay === undefined) {
        delay = time;
      } else {
        return;
      }
      continue;
    }

    const easing = readEasing(token);
    if (easing !== undefined) {
      if (timingFunction !== undefined) return;
      timingFunction = easing;
      continue;
    }

    if (typeof token !== "string" || !IDENTIFIER.test(token)) return;

    if (property !== undefined) return;
    property = token.toLowerCase();
  }

  return {
    property: property ?? "all",
    duration: duration ?? 0,
    delay: delay ?? 0,
    timingFunction: timingFunction ?? "ease",
  };
}

/** `transition` held in a variable, expanded into the longhands the compiler builds for a written one. */
export const transition: StyleFunctionResolver = (
  resolveValue,
  styleFunction,
) => {
  // The resolver splices a variable's list into the declaration's comma groups
  const resolved = resolveValue(styleFunction[2]);
  const groups = isCommaList(resolved)
    ? resolved
    : [Array.isArray(resolved) ? resolved : [resolved]];

  const transitions: SingleTransition[] = [];
  for (const group of groups) {
    const single = readSingleTransition(group);
    if (single === undefined) return;
    transitions.push(single);
  }

  const properties = transitions.map((single) => single.property);

  // `none` names no property only alone (CSS Transitions 1 §2.1), and Reanimated throws on one beside a property
  if (properties.length > 1 && properties.includes("none")) {
    return;
  }

  // The keys the compiler writes for the same names, each timing taken from its entry
  const { properties: keys, sourceIndices } =
    expandTransitionProperties(properties);
  const aligned = sourceIndices.map((index) => transitions[index]);

  return {
    [ShortHandSymbol]: true,
    transitionProperty: keys,
    transitionDuration: aligned.map((single) => single?.duration ?? 0),
    transitionDelay: aligned.map((single) => single?.delay ?? 0),
    transitionTimingFunction: timingFunctionValue(
      aligned.map((single) => single?.timingFunction ?? "ease"),
    ),
  };
};
