/* eslint-disable @typescript-eslint/no-require-imports */

type CanonicalStepsModifier = "start" | "end" | "jump-none" | "jump-both";

const STEP_MODIFIERS = new Map<string, CanonicalStepsModifier>([
  ["start", "start"],
  ["jump-start", "start"],
  ["end", "end"],
  ["jump-end", "end"],
  ["jump-none", "jump-none"],
  ["jump-both", "jump-both"],
]);

export function createStepsEasing(
  count: unknown,
  rawModifier?: unknown,
): unknown {
  if (typeof count !== "number" || !Number.isInteger(count) || count <= 0) {
    return undefined;
  }

  let modifier: CanonicalStepsModifier = "end";
  if (rawModifier !== undefined) {
    if (typeof rawModifier !== "string") {
      return undefined;
    }
    const mapped = STEP_MODIFIERS.get(rawModifier.toLowerCase());
    if (mapped === undefined) {
      return undefined;
    }
    modifier = mapped;
  }

  const { steps } =
    require("react-native-reanimated") as typeof import("react-native-reanimated");
  return steps(count, modifier);
}

export function createCubicBezierEasing(
  x1: unknown,
  y1: unknown,
  x2: unknown,
  y2: unknown,
): unknown {
  if (
    typeof x1 !== "number" ||
    typeof y1 !== "number" ||
    typeof x2 !== "number" ||
    typeof y2 !== "number" ||
    !Number.isFinite(x1) ||
    !Number.isFinite(y1) ||
    !Number.isFinite(x2) ||
    !Number.isFinite(y2) ||
    x1 < 0 ||
    x1 > 1 ||
    x2 < 0 ||
    x2 > 1
  ) {
    return undefined;
  }

  const { cubicBezier } =
    require("react-native-reanimated") as typeof import("react-native-reanimated");
  return cubicBezier(x1, y1, x2, y2);
}
