import { isCommaList } from "react-native-css/utilities";

import type { StyleFunctionResolver } from "../resolve";

// CSS Color 4 §12.1 <color-interpolation-method>:
// in [ <rectangular-color-space> | <polar-color-space> <hue-interpolation-method>? ]
const COLOR_INTERPOLATION_SPACE =
  "(?:srgb-linear|srgb|display-p3-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|oklab|lab|xyz-d50|xyz-d65|xyz|(?:oklch|lch|hsl|hwb)(?:\\s+(?:shorter|longer|increasing|decreasing)\\s+hue)?)";

// CSS Images 4 §3.2.1 & §3.3.1 place <color-interpolation-method> in the first
// comma-separated argument alone, before the geometry, or after it.
const LEADING_INTERPOLATION = new RegExp(
  `^in\\s+${COLOR_INTERPOLATION_SPACE}(?:\\s+|$)`,
  "i",
);

const TRAILING_INTERPOLATION = new RegExp(
  `\\s+in\\s+${COLOR_INTERPOLATION_SPACE}$`,
  "i",
);

/**
 * Strips a CSS Color 4 `<color-interpolation-method>` from the prelude of a
 * `linear-gradient()` or `radial-gradient()` argument list. React Native's
 * `processBackgroundImage` does not parse color-interpolation methods and
 * discards any gradient that still contains one.
 */
export function stripGradientInterpolation(args: string): string {
  const commaIndex = args.indexOf(",");
  if (commaIndex === -1) {
    return args;
  }

  const prelude = args.slice(0, commaIndex).trim();
  // Shortest valid method is 6 chars (e.g. "in lab", "in hsl", "in xyz")
  if (prelude.length < 6) {
    return args;
  }

  const leadMatch = LEADING_INTERPOLATION.exec(prelude);
  if (leadMatch) {
    const rest = prelude.slice(leadMatch[0].length);
    return rest.length === 0
      ? args.slice(commaIndex + 1).trimStart()
      : `${rest}${args.slice(commaIndex)}`;
  }

  const trailMatch = TRAILING_INTERPOLATION.exec(prelude);
  if (trailMatch) {
    return `${prelude.slice(0, trailMatch.index)}${args.slice(commaIndex)}`;
  }

  return args;
}

// Lengths resolve to bare numbers, but React Native only reads a stop position
// that ends in "px" or "%" and discards the whole gradient otherwise. NaN and
// Infinity get no unit, as React Native would read "NaNpx" as a position.
const joinTokens = (tokens: unknown[]) =>
  tokens
    .map((token) => (Number.isFinite(token) ? `${token as number}px` : token))
    .join(" ");

export const gradient: StyleFunctionResolver = (resolveValue, value) => {
  const args = resolveValue(value[2]);

  if (args === undefined) {
    return;
  }

  let joinedArgs: string;
  if (Array.isArray(args)) {
    if (isCommaList(args)) {
      joinedArgs = "";
      for (let i = 0; i < args.length; i++) {
        const item = args[i];
        if (item !== undefined) {
          if (i > 0) joinedArgs += ", ";
          joinedArgs += joinTokens(item);
        }
      }
    } else {
      joinedArgs = joinTokens(args);
    }
  } else if (
    typeof args === "string" ||
    typeof args === "number" ||
    typeof args === "boolean"
  ) {
    joinedArgs = `${args}`;
  } else {
    return;
  }

  return `${value[1]}(${stripGradientInterpolation(joinedArgs)})`;
};
