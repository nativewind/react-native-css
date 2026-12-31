import { toDegrees } from "./units";

// A number, or a dimension such as "45deg" or "-50%". A keyword such as none
// from a var() is not one: React Native throws on it, and the property is none
export function isTransformComponent(value: unknown): value is string | number {
  if (typeof value === "number") return true;
  if (typeof value !== "string") return false;

  const first = value.charCodeAt(0);
  return (
    (first >= 48 && first <= 57) || first === 45 || first === 43 || first === 46
  );
}

// React Native throws on an angle that isn't in deg or rad. A transform function also takes a plain 0 (css-transforms-1 §9)
export function angleComponent(value: unknown): string | null {
  if (value === 0) return "0deg";
  return typeof value === "string" &&
    isTransformComponent(value) &&
    toDegrees(value) !== undefined
    ? value
    : null;
}

// A length, which is a number by now, or a percentage: React Native throws on an angle here
export function isTranslateComponent(value: unknown): value is string | number {
  return (
    typeof value === "number" ||
    (typeof value === "string" &&
      value.endsWith("%") &&
      isTransformComponent(value))
  );
}

// A length, which is a number by now. css-transforms-2 §6.1 draws a depth under 1px as 1px, and React Native throws on 0
export function perspectiveDepth(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value >= 0 && value < 1 ? 1 : value;
}

// An Animated.Value is a class instance, and a Reanimated shared value a plain object with this marker. Any other
// object is what a nested function gives, such as { translateX: 3 }, which React Native throws on
export function isAnimatedValue(value: unknown): value is object {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) !== Object.prototype ||
      "_isReanimatedSharedValue" in value)
  );
}
