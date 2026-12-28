import type { StyleDescriptor } from "react-native-css/compiler";
import { isStyleFunction } from "react-native-css/utilities";

import type { Getter } from "../reactivity";
import { resolveValue, type ResolveValueOptions } from "./resolve";
import { isEmptyValue } from "./variables";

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
  // These were all resolved once already, so what they depend on is known
  const unguarded = { ...options, renderGuards: undefined };
  return list.some((token) => {
    if (!isStyleFunction(token)) return false;
    const value: unknown = resolveValue(token, get, unguarded);
    if (value === undefined) return !isEmptyValue(token, unguarded);
    return Array.isArray(value) && value.length < 2;
  });
}

/** A length, keyword or colour, which may be an object such as PlatformColor. The `/` of an elliptical radius, or a ratio such as `2 / 3`, is none of these, but a colour can have one before its alpha */
function isSideValue(value: unknown): boolean {
  return typeof value === "object"
    ? value !== null && !Array.isArray(value)
    : typeof value === "number" ||
        (typeof value === "string" && !/^[-\d. ]*\//.test(value));
}

/** Writes two to four values onto the sides as CSS assigns them, and returns whether it did. A list the property can't take writes nothing */
export function splitBoxShorthand(
  target: Record<string, unknown>,
  prop: string | number,
  sides: readonly string[],
  values: readonly unknown[],
): boolean {
  if (values.length > sides.length || !values.every(isSideValue)) {
    return false;
  }

  // The compiler writes equal sides as one too, and Android's TextInput only reads the shorthand for an axis
  if (values.every((value) => value === values[0])) {
    target[prop] = values[0];
    return false;
  }

  sides.forEach((side, i) => {
    // A missing left takes the right's value, and any other missing side the first
    target[side] = values[i] ?? values[i === 3 ? 1 : 0];
  });
  return true;
}
