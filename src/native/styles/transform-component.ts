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
