import type {
  StyleDescriptor,
  StyleFunction,
} from "../compiler/compiler.types";

export function isStyleDescriptorArray(
  value: unknown,
): value is StyleDescriptor[] {
  return Array.isArray(value) && !isStyleFunction(value);
}

export function isStyleFunction(value: unknown): value is StyleFunction {
  if (!Array.isArray(value)) return false;
  const marker: unknown = value[0];
  return (
    marker !== null &&
    typeof marker === "object" &&
    !Array.isArray(marker) &&
    Object.keys(marker).length === 0 &&
    typeof value[1] === "string"
  );
}

/**
 * Whether a resolved value is a comma-separated list: an array of items, each
 * the array of its tokens. A resolved value holds no style functions, so an
 * array led by an array is one. For a descriptor, which can be led by a
 * function, test its first entry with isStyleDescriptorArray instead.
 */
export function isCommaList(value: unknown): value is unknown[][] {
  return Array.isArray(value) && Array.isArray(value[0]);
}

/**
 * A resolved comma-separated list with each one-token item unwrapped, the
 * form function arguments and React Native's list props take. Anything else
 * is returned as it is.
 */
export function commaListItems(value: unknown): unknown {
  if (!isCommaList(value)) return value;

  // push, not map() or new Array(n), which Hermes runs slower: React
  // Native's list props pass through here on every render
  const items: unknown[] = [];
  for (const item of value) {
    items.push(item.length === 1 ? item[0] : item);
  }
  return items;
}

export function postProcessStyleFunction(value: StyleDescriptor): [
  // Should it be delayed
  boolean,
  // Does it use variables
  boolean,
] {
  if (!Array.isArray(value)) {
    return [false, false];
  }

  if (isStyleDescriptorArray(value)) {
    let shouldDelay = false;
    let usesVariables = false;
    for (const v of value) {
      const [delayed, variables] = postProcessStyleFunction(v);
      shouldDelay ||= delayed;
      usesVariables ||= variables;
    }

    return [shouldDelay, usesVariables];
  }

  let [shouldDelay, usesVariables] = postProcessStyleFunction(value[2]);

  usesVariables ||=
    value[1] === "var" ||
    value[1] === "rem" ||
    // These read @keyframes, which can use variables too, and can come later or from another stylesheet
    value[1] === "animation" ||
    value[1] === "animationName";
  shouldDelay ||= value[3] === 1 || usesVariables;

  if (shouldDelay) {
    return [true, usesVariables];
  }

  return [false, false];
}

/**
 * The variable that holds `::selection { background-color }`, as written, until calculateProps knows the ::selection's
 * own color. That is what currentcolor means in it, even through other variables
 */
export const SELECTION_BACKGROUND = "__rn-css-selection-background";
