import type { SimpleResolveValue } from "./resolve";

/** A length, "21px", is the line height itself. A number multiplies the font size */
export function lineHeight(value: unknown, resolve: SimpleResolveValue) {
  if (typeof value === "string" && value.endsWith("px")) {
    return parseFloat(value);
  }

  if (typeof value !== "number") {
    return;
  }

  let emValue = resolve([{}, "var", ["__rn-css-em"]]);

  if (typeof emValue !== "number") {
    emValue = resolve([{}, "var", ["__rn-css-rem", 14]]);
  }

  if (typeof emValue !== "number") {
    return;
  }

  return round(value * emValue);
}

function round(number: number) {
  return Math.round((number + Number.EPSILON) * 100) / 100;
}
