/* eslint-disable */
import { commaListItems, narrowFontFamily } from "react-native-css/utilities";

import { ShortHandSymbol } from "../native/styles/constants";

export function getDeepPath(source: any, paths: string | string[] | false) {
  if (!source) {
    return;
  }

  if (paths === false) {
    return undefined;
  }

  if (Array.isArray(paths)) {
    let target = source;

    for (const path of paths) {
      if (typeof target !== "object" || !target || !(path in target)) {
        return undefined;
      }

      target = target[path];
    }

    return target;
  } else {
    return source?.[paths];
  }
}

export function applyShorthand(value: any) {
  if (value === undefined) {
    return;
  }

  const target: Record<string, unknown> = { [ShortHandSymbol]: true };

  const values = value as [unknown, string][];

  for (const [value, prop] of values) {
    target[prop] = value;
  }

  return target;
}

// applyDeclarations parks { [prop]: true } on the target while a delayed value resolves
function isDelayedMarker(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function applyValue(
  target: Record<string, any>,
  prop: string,
  value: any,
) {
  // This is confusing.
  // An undefined value means "don't set anything" (something failed while parsing)
  // While a null value means "remove this value", which in React Native means "set to undefined"
  if (value === undefined) {
    return;
  } else if (value === null) {
    value = undefined;
  }

  if (typeof value === "object" && value) {
    if (ShortHandSymbol in value) {
      delete value[ShortHandSymbol];
      Object.assign(target, value);
      return;
    }

    // React Native's list props take a comma-separated list with one-token
    // items bare. Tested only here, for objects, so a string or number pays
    // nothing for it: applyValue runs for every dynamic declaration.
    if (Array.isArray(value[0])) {
      value = commaListItems(value);
    }
  }

  // React Native takes one family, and a var() value is the one stack the compiler could not narrow
  if (prop === "fontFamily" && value !== undefined && !isDelayedMarker(value)) {
    const narrowing = narrowFontFamily(value);

    if (narrowing.kind === "family") {
      target[prop] = narrowing.family;
    }
    return;
  }

  target[prop] = value;
}

export function setDeepPath(
  target: Record<string, any>,
  paths: string | string[] | readonly string[],
  value: any,
) {
  if (typeof paths === "string") {
    target[paths] = value;
    return target;
  }

  for (let i = 0; i < paths.length - 1; i++) {
    const path = paths[i]!;
    target[path] ??= {};
    target = target[path];
  }

  target[paths[paths.length - 1]!] = value;

  return target;
}
