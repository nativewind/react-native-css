/* eslint-disable */
import type {
  AttributeQuery,
  ContainerQuery,
  StyleDescriptor,
} from "react-native-css/compiler";
import { registeredInheritance } from "react-native-css/native-internal";

import { INLINE_RULE_SYMBOL } from "../../utilities/inline-rule";
import type { ComponentState } from "../react/useNativeCss";
import {
  VAR_SYMBOL,
  type ContainerContextValue,
  type VariableContextValue,
} from "../reactivity";
import { readAttribute } from "./attributes";
import { findContainer } from "./container-query";

export { INLINE_RULE_SYMBOL };
export const NO_SPECIAL_STYLE = Symbol("react-native-css.noSpecialStyle");

/**
 * What an inline style prop holds that the rules depend on: the prop itself for a CSS variable object (vars()) or a
 * passthrough inline rule, or else its `direction`. Plain RN style objects need no rule re-evaluation when their
 * object identity changes — getStyledProps merges them directly.
 */
export function specialStyleKey(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return NO_SPECIAL_STYLE;
  if (Array.isArray(value)) {
    let key: unknown = NO_SPECIAL_STYLE;
    for (let i = 0; i < value.length; i++) {
      const itemKey = specialStyleKey(value[i]);
      if (itemKey === NO_SPECIAL_STYLE) continue;
      if (typeof itemKey !== "string") return value;
      key = itemKey;
    }
    return key;
  }
  if (VAR_SYMBOL in value || INLINE_RULE_SYMBOL in value) return value;
  return "direction" in value ? String(value.direction) : NO_SPECIAL_STYLE;
}

export function hasSpecialStyleEntry(value: unknown): boolean {
  // Most elements have no inline style, and Hermes doesn't inline the call
  if (typeof value !== "object" || value === null) return false;
  return specialStyleKey(value) !== NO_SPECIAL_STYLE;
}

/** The `direction` of an inline style, which is "undefined" when the key is there without a value */
export function inlineDirection(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  if (Array.isArray(value)) {
    // As React Native flattens it, the last entry with the key wins, whatever its value
    for (let i = value.length - 1; i >= 0; i--) {
      const direction = inlineDirection(value[i]);
      if (direction !== undefined) return direction;
    }
    return undefined;
  }
  return "direction" in value ? String(value.direction) : undefined;
}

export type RenderGuard =
  | ["a", string, any]
  | ["s", string, any]
  | ["d", string, any]
  | ["v", string, StyleDescriptor]
  | ["n", string, StyleDescriptor]
  // A container publishes a new object on every render, so these hold only what a query reads from it
  | ["c", string, WeakKey | undefined]
  | ["ca", string, AttributeQuery, unknown]
  // The same for `.a` in `.a .b .x`, with the attribute last. Kept apart, as every group child tests the two above
  | ["cs", ContainerQuery, unknown, AttributeQuery?];

/** Whether two passes over an element's rules recorded the same guards */
export function sameGuards(
  a: RenderGuard[] | undefined,
  b: RenderGuard[] | undefined,
): boolean {
  const length = a?.length ?? 0;
  if (length !== (b?.length ?? 0)) return false;
  for (let i = 0; i < length; i++) {
    const x = a![i]!;
    const y = b![i]!;
    if (x[0] !== y[0] || x[1] !== y[1] || x[2] !== y[2] || x[3] !== y[3]) {
      return false;
    }
  }
  return true;
}

function testGuardList(
  guards: RenderGuard[] | undefined,
  currentProps: any,
  inheritedVariables: VariableContextValue,
  inheritedContainers: ContainerContextValue,
): boolean {
  if (!guards) return false;
  for (let i = 0; i < guards.length; i++) {
    const guard = guards[i]!;

    switch (guard[0]) {
      case "a":
        // Attribute
        if (currentProps?.[guard[1]] !== guard[2]) return true;
        break;
      case "s": {
        // Style target: only invalidate when a CSS variable / inline rule / direction enters or changes
        if (specialStyleKey(currentProps?.[guard[1]]) !== guard[2]) return true;
        break;
      }
      case "d":
        // DataSet
        if (currentProps?.dataSet?.[guard[1]] !== guard[2]) return true;
        break;
      case "v":
        // Variables
        if (inheritedVariables[guard[1]] !== guard[2]) return true;
        break;
      case "n":
        // A non-inheriting variable's value counts only once a later registration lets it inherit
        if (
          registeredInheritance(guard[1]).get() &&
          inheritedVariables[guard[1]] !== guard[2]
        ) {
          return true;
        }
        break;
      case "c":
        // Containers
        if (inheritedContainers[guard[1]]?.key !== guard[2]) return true;
        break;
      case "ca":
        // Container attributes
        if (
          readAttribute(guard[2], inheritedContainers[guard[1]]?.props) !==
          guard[3]
        ) {
          return true;
        }
        break;
      case "cs": {
        // Containers in a chain, or their attributes
        const container = findContainer(guard[1], inheritedContainers);
        const value = guard[3]
          ? readAttribute(guard[3], container?.props)
          : container?.key;
        if (value !== guard[2]) return true;
        break;
      }
      default:
        guard satisfies never;
    }
  }
  return false;
}

export function testGuards(
  state: ComponentState,
  currentProps: any,
  inheritedVariables: VariableContextValue,
  inheritedContainers: ContainerContextValue,
) {
  let keptStyles = false;
  if (state.fastSource !== undefined) {
    if (currentProps?.[state.fastSource] !== state.fastSourceValue) {
      return true;
    }
    if (
      state.fastStyleTarget !== undefined &&
      hasSpecialStyleEntry(currentProps?.[state.fastStyleTarget])
    ) {
      return true;
    }
  } else {
    if (
      testGuardList(
        state.guards,
        currentProps,
        inheritedVariables,
        inheritedContainers,
      )
    ) {
      return true;
    }
    keptStyles = Boolean(state.variables);
  }

  // calculateProps only records "v" and "n" guards (dependent on inheritedVariables
  // and registeredInheritance, which stylesObs already subscribes to directly).
  // An element that kept its styles (see keepStyles) made them from older inherited variables, so always compare those
  if (
    state.stylesObs &&
    (keptStyles || inheritedVariables !== state.inheritedVariables)
  ) {
    return testGuardList(
      state.stylesObs.get().guards,
      currentProps,
      inheritedVariables,
      inheritedContainers,
    );
  }

  return false;
}
