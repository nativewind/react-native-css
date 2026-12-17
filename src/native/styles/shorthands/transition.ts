import type { StyleDescriptor } from "react-native-css/compiler";
import {
  expandTransitionProperties,
  isCommaList,
  isStyleDescriptorArray,
} from "react-native-css/utilities";

import { ShortHandSymbol } from "../constants";
import type { SimpleResolveValue, StyleFunctionResolver } from "../resolve";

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
    if (typeof token === "number") {
      if (duration === undefined && token >= 0) {
        duration = token;
      } else if (delay === undefined) {
        delay = token;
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
  const groups = resolveGroups(styleFunction[2], resolveValue);
  if (!groups) return;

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

  const timingFunctions = aligned.map(
    (single) => single?.timingFunction ?? "ease",
  );

  return {
    [ShortHandSymbol]: true,
    transitionProperty: keys,
    transitionDuration: aligned.map((single) => single?.duration ?? 0),
    transitionDelay: aligned.map((single) => single?.delay ?? 0),
    // One easing alone, as the compiler writes a written one
    transitionTimingFunction:
      timingFunctions.length === 1 ? timingFunctions[0] : timingFunctions,
  };
};

/**
 * The declaration's comma groups, each token resolved on its own so that one
 * resolving to nothing, such as an undefined variable, invalidates the whole
 * declaration (resolving the list at once would drop it). A variable's comma
 * list is spliced into the groups.
 */
function resolveGroups(
  descriptor: StyleDescriptor,
  resolveValue: SimpleResolveValue,
): unknown[][] | undefined {
  const entries = isStyleDescriptorArray(descriptor)
    ? descriptor
    : [descriptor];
  const commaSeparated = isStyleDescriptorArray(entries[0]);
  const groups: unknown[][] = [];
  let group: unknown[] = [];

  for (const entry of entries) {
    for (const token of commaSeparated && isStyleDescriptorArray(entry)
      ? entry
      : [entry]) {
      const resolved: unknown = resolveValue(token);
      if (resolved === undefined) return;
      const items = isCommaList(resolved)
        ? resolved
        : [Array.isArray(resolved) ? resolved : [resolved]];
      for (let i = 0; i < items.length; i++) {
        if (i > 0) {
          groups.push(group);
          group = [];
        }
        group.push(...(items[i] as unknown[]));
      }
    }
    if (commaSeparated) {
      groups.push(group);
      group = [];
    }
  }
  if (!commaSeparated) groups.push(group);

  return groups.every((tokens) => tokens.length > 0) ? groups : undefined;
}
