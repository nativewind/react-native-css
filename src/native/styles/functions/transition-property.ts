import {
  commaListItems,
  expandTransitionProperties,
  isCommaList,
} from "react-native-css/utilities";

import type { StyleFunctionResolver } from "../resolve";

export const transitionProperty: StyleFunctionResolver = (
  resolveValue,
  value,
) => {
  const resolved = resolveValue(value[2]);
  if (resolved === undefined || resolved === null) {
    return undefined;
  }

  let rawItems: unknown[];
  if (Array.isArray(resolved)) {
    if (!isCommaList(resolved)) {
      return undefined;
    }
    rawItems = commaListItems(resolved) as unknown[];
  } else {
    rawItems = [resolved];
  }

  const cssProperties: string[] = [];
  for (const item of rawItems) {
    if (typeof item !== "string") {
      return undefined;
    }
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    if (trimmed.includes(",")) {
      for (const part of trimmed.split(",")) {
        const name = part.trim();
        if (name) {
          cssProperties.push(name);
        }
      }
    } else {
      cssProperties.push(trimmed);
    }
  }

  if (cssProperties.length === 0) {
    return undefined;
  }

  return expandTransitionProperties(cssProperties).properties;
};
