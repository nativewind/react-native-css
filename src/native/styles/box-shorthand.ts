import type { StyleDescriptor } from "react-native-css/compiler";
import { isStyleFunction } from "react-native-css/utilities";

import type { Getter } from "../reactivity";
import { resolveValue, type ResolveValueOptions } from "./resolve";

/**
 * Whether a token of the list resolved to nothing, such as a variable that isn't set. CSS then ignores the whole
 * declaration, but the resolved list only leaves the token out, which would move the values after it to other sides
 */
export function hasMissingToken(
  list: StyleDescriptor,
  resolved: readonly unknown[],
  get: Getter,
  options: ResolveValueOptions,
): boolean {
  // One value on its own isn't a list, so the others are missing
  if (resolved.length < 2) return true;
  if (!Array.isArray(list) || isStyleFunction(list)) return false;
  return list.some((token) => {
    if (!isStyleFunction(token)) return false;
    const value: unknown = resolveValue(token, get, options);
    return value === undefined || (Array.isArray(value) && value.length === 0);
  });
}

/** A length, keyword or colour, which may be an object such as PlatformColor. The `/` of an elliptical radius is none of these */
function isSideValue(value: unknown): boolean {
  return typeof value === "object"
    ? value !== null && !Array.isArray(value)
    : typeof value === "number" || (typeof value === "string" && value !== "/");
}

/** Writes two to four values onto the sides as CSS assigns them. A list the property can't take writes nothing */
export function splitBoxShorthand(
  target: Record<string, unknown>,
  sides: readonly string[],
  values: readonly unknown[],
) {
  if (values.length > sides.length || !values.every(isSideValue)) {
    return;
  }

  sides.forEach((side, i) => {
    // A missing left takes the right's value, and any other missing side the first
    target[side] = values[i] ?? values[i === 3 ? 1 : 0];
  });
}
