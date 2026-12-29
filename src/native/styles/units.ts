import { vh as vhObs, vw as vwObs, type Getter } from "../reactivity";
import type { StyleFunctionResolver } from "./resolve";

/** How many lengths and times have resolved to a plain number, so calc() can tell whether an operand was one */
export let dimensionReads = 0;

export function readDimension(value: number): number {
  dimensionReads++;
  return value;
}

/** How many of those were times */
export let timeReads = 0;

export function readTime(value: number): number {
  timeReads++;
  return readDimension(value);
}

/** How many of a list's tokens had no value and were left out, so a function can tell that an argument is missing */
export let missingTokens = 0;

export function skipMissingToken() {
  missingTokens++;
}

/** Forgets the missing tokens since `count`, for a value that gave way to a fallback */
export function restoreMissingTokens(count: number) {
  missingTokens = count;
}

/** Forgets the reads since `count`, for a value worked out on the way that isn't part of the result */
export function restoreDimensionReads(count: number) {
  dimensionReads = count;
}

export const em: StyleFunctionResolver = (resolve, func) => {
  const value = func[2];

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

  return readDimension(round(value * emValue));
};

// A viewport length is a percentage of the window's width or height (css-values-4 §6.1.2)
export function viewportLength(
  unit: "vw" | "vh",
  percentage: number,
  get: Getter,
): number {
  return (percentage / 100) * get(unit === "vw" ? vwObs : vhObs);
}

export const vw: StyleFunctionResolver = (_, func, get) => {
  const value = func[2];

  if (typeof value !== "number") {
    return;
  }

  return readDimension(round(viewportLength("vw", value, get)));
};

export const vh: StyleFunctionResolver = (_, func, get) => {
  const value = func[2];

  if (typeof value !== "number") {
    return;
  }

  return readDimension(round(viewportLength("vh", value, get)));
};

export const rem: StyleFunctionResolver = (resolve, func) => {
  const value = func[2];

  if (typeof value !== "number") {
    return;
  }

  const remValue = resolve([{}, "var", ["__rn-css-rem", 14]]);

  if (typeof remValue === "number") {
    return readDimension(round(value * remValue));
  }

  return;
};

export const TimeSymbol = Symbol("react-native-css.time");

export interface CssTime {
  readonly [TimeSymbol]: number;
}

export function isCssTime(value: unknown): value is CssTime {
  return typeof value === "object" && value !== null && TimeSymbol in value;
}

// The compiler writes an <angle> as a string, "6deg" or "0.1rad"
export function toDegrees(token: string): number | undefined {
  const unit = token.slice(-3);
  if (token.length === 3 || (unit !== "deg" && unit !== "rad")) return;

  // Number() rejects the "g" that "10grad" leaves here
  const value = Number(token.slice(0, -3));
  if (!Number.isFinite(value)) return;

  return unit === "deg" ? value : (value * 180) / Math.PI;
}

function round(number: number) {
  return Math.round((number + Number.EPSILON) * 100) / 100;
}
