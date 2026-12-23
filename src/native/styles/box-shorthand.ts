/** A length, keyword or colour, which may be an object such as PlatformColor. The `/` of an elliptical radius is none of these */
function isSideValue(value: unknown): boolean {
  return typeof value === "object"
    ? value !== null && !Array.isArray(value)
    : typeof value === "number" || (typeof value === "string" && value !== "/");
}

/** Writes one to four values onto the sides as CSS assigns them. A list the property can't take writes nothing */
export function splitBoxShorthand(
  target: Record<string, unknown>,
  sides: readonly string[],
  values: readonly unknown[],
) {
  if (
    values.length === 0 ||
    values.length > sides.length ||
    !values.every(isSideValue)
  ) {
    return;
  }

  sides.forEach((side, i) => {
    // A missing left takes the right's value, and any other missing side the first
    target[side] = values[i] ?? values[i === 3 && values.length > 1 ? 1 : 0];
  });
}
