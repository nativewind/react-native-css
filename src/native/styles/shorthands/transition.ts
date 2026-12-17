import {
  expandTransitionProperties,
  isCommaList,
  timingFunctionValue,
} from "react-native-css/utilities";

import { ShortHandSymbol } from "../constants";
import type { StyleFunctionResolver } from "../resolve";
import {
  easingListResolver,
  keywordListResolver,
  readEasing,
  readTime,
  timeListResolver,
} from "./_lists";

/** `transition-behavior`'s keywords (CSS Transitions 2 §2.5), which `<single-transition>` takes beside the others. */
const BEHAVIOR_KEYWORDS: ReadonlySet<string> = new Set([
  "normal",
  "allow-discrete",
]);

/** An ident sequence (css-syntax-3), the shape a property name must have. */
const IDENTIFIER = /^(?:--|-?[a-z_\u0080-\uffff])[\w\u0080-\uffff-]*$/i;

/** One `<single-transition>` (CSS Transitions 2 §2.6). */
interface SingleTransition {
  readonly property: string;
  readonly duration: number;
  readonly delay: number;
  readonly timingFunction: unknown;
  readonly behavior: string | undefined;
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
  let behavior: string | undefined;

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

    const keyword = token.toLowerCase();
    if (BEHAVIOR_KEYWORDS.has(keyword)) {
      if (behavior !== undefined) return;
      behavior = keyword;
    } else {
      if (property !== undefined) return;
      property = keyword;
    }
  }

  return {
    property: property ?? "all",
    duration: duration ?? 0,
    delay: delay ?? 0,
    timingFunction: timingFunction ?? "ease",
    behavior,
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
  const behaviors = transitions.some((single) => single.behavior)
    ? {
        transitionBehavior: aligned.map(
          (single) => single?.behavior ?? "normal",
        ),
      }
    : {};

  return {
    [ShortHandSymbol]: true,
    ...behaviors,
    transitionProperty: keys,
    transitionDuration: aligned.map((single) => single?.duration ?? 0),
    transitionDelay: aligned.map((single) => single?.delay ?? 0),
    transitionTimingFunction: timingFunctionValue(
      aligned.map((single) => single?.timingFunction ?? "ease"),
    ),
  };
};

export const transitionDuration = timeListResolver(false);

export const transitionDelay = timeListResolver(true);

export const transitionTimingFunction = easingListResolver;

export const transitionBehavior = keywordListResolver(BEHAVIOR_KEYWORDS);
