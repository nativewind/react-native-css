import type {
  MediaCondition,
  MediaFeatureComparison,
  MediaFeatureOperand,
  MediaRatioComparison,
  MediaRatioInterval,
} from "react-native-css/compiler";

import type { Getter } from "../reactivity";
import { resolveValue } from "../styles/resolve";
import {
  dimensionReads,
  restoreDimensionReads,
  viewportLength,
} from "../styles/units";
import { and, negate, or } from "./kleene";

export type MediaInterval = Extract<
  MediaCondition,
  readonly ["[]", ...unknown[]]
>;

export type MediaValueInterval = Exclude<MediaInterval, MediaRatioInterval>;

export type MediaComparison = Extract<
  MediaCondition,
  readonly [MediaFeatureComparison, ...unknown[]]
>;

export type MediaFeatureName = MediaComparison[1];

// undefined for a feature the runtime does not measure
export type MeasuredFeatureValue = number | string | undefined;

// A media query and a container query differ only in how a feature is read and compared; the context is what a reading needs, passed along so the walk over a condition's terms allocates nothing
export interface FeatureReader<Context> {
  readonly read: (
    name: MediaFeatureName,
    context: Context,
  ) => MeasuredFeatureValue;
  readonly compare: (
    condition: MediaComparison | MediaInterval,
    context: Context,
  ) => boolean | undefined;
}

export function evaluateCondition<Context>(
  condition: MediaCondition,
  reader: FeatureReader<Context>,
  context: Context,
): boolean | undefined {
  switch (condition[0]) {
    case "?":
      return undefined;
    case "!!":
      return isTruthyFeatureValue(reader.read(condition[1], context));
    case "!":
      return negate(evaluateCondition(condition[1], reader, context));
    // Evaluating a term subscribes to what it reads, so a decided conjunction or disjunction evaluates no further terms
    case "&": {
      let truth: boolean | undefined = true;
      for (const term of condition[1]) {
        truth = and(truth, evaluateCondition(term, reader, context));
        if (truth === false) {
          return false;
        }
      }
      return truth;
    }
    case "|": {
      let truth: boolean | undefined = false;
      for (const term of condition[1]) {
        truth = or(truth, evaluateCondition(term, reader, context));
        if (truth === true) {
          return true;
        }
      }
      return truth;
    }
    case "[]":
    case ">":
    case ">=":
    case "<":
    case "<=":
    case "=":
      return reader.compare(condition, context);
    default:
      condition satisfies never;
      return undefined;
  }
}

// Media and container queries share this, so each operator has one meaning; an unmeasured feature or an unresolved operand is unknown (MQ5 §3.1)
export function compareMediaFeature(
  operator: MediaFeatureComparison,
  left: MediaFeatureOperand | undefined,
  right: MediaFeatureOperand | undefined,
  get: Getter,
): boolean | undefined {
  if (
    left === undefined ||
    left === null ||
    right === undefined ||
    right === null
  ) {
    return undefined;
  }

  const leftValue =
    typeof left === "object" ? resolveMediaLength(left, get) : left;
  const rightValue =
    typeof right === "object" ? resolveMediaLength(right, get) : right;

  if (leftValue === undefined || rightValue === undefined) {
    return undefined;
  }

  // = also compares keywords such as landscape
  if (operator === "=") {
    return leftValue === rightValue;
  }

  if (typeof leftValue !== "number" || typeof rightValue !== "number") {
    return undefined;
  }

  switch (operator) {
    case ">":
      return leftValue > rightValue;
    case ">=":
      return leftValue >= rightValue;
    case "<":
      return leftValue < rightValue;
    case "<=":
      return leftValue <= rightValue;
    default:
      operator satisfies never;
      return undefined;
  }
}

// Chromium and Firefox compare an aspect ratio with a ratio by cross-multiplying, so a box of no height equals 1/0 and a box of no size equals every ratio
export function testAspectRatio(
  condition:
    | MediaRatioComparison<"aspect-ratio">
    | MediaRatioInterval<"aspect-ratio">,
  width: number,
  height: number,
  get: Getter,
): boolean | undefined {
  if (condition[0] === "[]") {
    const start = condition[2];
    const end = condition[4];

    return and(
      compareRatios(condition[3], start[0], start[1], width, height, get),
      compareRatios(condition[5], width, height, end[0], end[1], get),
    );
  }

  const ratio = condition[2];

  return compareRatios(condition[0], width, height, ratio[0], ratio[1], get);
}

function compareRatios(
  operator: MediaFeatureComparison,
  leftNumerator: number,
  leftDenominator: number,
  rightNumerator: number,
  rightDenominator: number,
  get: Getter,
): boolean | undefined {
  return compareMediaFeature(
    operator,
    leftNumerator * rightDenominator,
    rightNumerator * leftDenominator,
    get,
  );
}

// Guards against re-entering rootVariables("__rn-css-rem") when a @media rule
// itself defines `:root { font-size }` using a `rem` media feature operand.
let resolvingMediaRem = false;

export function withInitialMediaRem<T>(fn: () => T): T {
  const previous = resolvingMediaRem;
  resolvingMediaRem = true;
  try {
    return fn();
  } finally {
    resolvingMediaRem = previous;
  }
}

// A viewport or root-font-relative length resolves against the window or root; any other descriptor, such as an em or a calc(), has no value the runtime compares
function resolveMediaLength(
  descriptor: Extract<MediaFeatureOperand, object>,
  get: Getter,
): number | undefined {
  const unit = descriptor[1];
  const value = descriptor[2];

  if (typeof value !== "number") {
    return undefined;
  }

  if (unit === "vw" || unit === "vh") {
    return viewportLength(unit, value, get);
  }

  if (unit === "rem") {
    if (resolvingMediaRem) {
      return value * 14;
    }
    return withInitialMediaRem(() => {
      const readsBefore = dimensionReads;
      const resolved: unknown = resolveValue(descriptor, get, {});
      restoreDimensionReads(readsBefore);
      return typeof resolved === "number" ? resolved : undefined;
    });
  }

  return undefined;
}

// The compiler emits a range pair in source order: start, operator, value, operator, end; it is read by index, since Babel compiles a destructured tuple to a helper call that costs more than the comparisons
export function testMediaFeatureInterval(
  condition: MediaValueInterval,
  value: MeasuredFeatureValue,
  get: Getter,
): boolean | undefined {
  return and(
    compareMediaFeature(condition[3], condition[2], value, get),
    compareMediaFeature(condition[5], value, condition[4], get),
  );
}

// A feature in a boolean context is false for zero, none and the no-preference of a user preference, and true for every other value (MQ5 §2.4.2, §12)
export function isTruthyFeatureValue(
  value: MeasuredFeatureValue,
): boolean | undefined {
  switch (typeof value) {
    case "undefined":
      return undefined;
    case "number":
      return value !== 0 && !Number.isNaN(value);
    case "string":
      return value !== "none" && value !== "no-preference";
    default:
      value satisfies never;
      return undefined;
  }
}
