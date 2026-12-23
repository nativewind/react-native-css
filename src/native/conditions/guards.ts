/* eslint-disable */
import type {
  AttributeQuery,
  StyleDescriptor,
} from "react-native-css/compiler";
import { registeredInheritance } from "react-native-css/native-internal";

import type { ComponentState } from "../react/useNativeCss";
import {
  VAR_SYMBOL,
  type ContainerContextValue,
  type VariableContextValue,
} from "../reactivity";
import { readAttribute } from "./attributes";

export const INLINE_RULE_SYMBOL = Symbol("react-native-css.inlineRule");
export const NO_SPECIAL_STYLE = Symbol("react-native-css.noSpecialStyle");

/**
 * Whether an inline style prop carries a CSS variable object (vars()) or a
 * passthrough inline rule. Plain RN style objects need no rule re-evaluation
 * when their object identity changes — getStyledProps merges them directly.
 */
export function hasSpecialStyleEntry(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (
        typeof item === "object" &&
        item !== null &&
        (VAR_SYMBOL in item || INLINE_RULE_SYMBOL in item)
      ) {
        return true;
      }
    }
    return false;
  }
  return VAR_SYMBOL in value || INLINE_RULE_SYMBOL in value;
}

export type RenderGuard =
  | ["a", string, any]
  | ["s", string, any]
  | ["d", string, any]
  | ["v", string, StyleDescriptor]
  | ["n", string, StyleDescriptor]
  | [
      "c",
      string,
      ContainerContextValue[string] | undefined,
      AttributeQuery[] | undefined,
    ];

/**
 * A container publishes a new object on every render, so compare only what the
 * query reads: which container it is, and the attributes it tests.
 */
function containerChanged(
  before: ContainerContextValue[string] | undefined,
  after: ContainerContextValue[string] | undefined,
  attributes: AttributeQuery[] | undefined,
): boolean {
  if (before === after) return false;
  if (before?.key !== after?.key) return true;
  if (!attributes) return false;
  for (const query of attributes) {
    if (
      readAttribute(query, before?.props) !== readAttribute(query, after?.props)
    ) {
      return true;
    }
  }
  return false;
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
        // Style target: only invalidate when a CSS variable / inline rule enters or changes
        const next = currentProps?.[guard[1]];
        if (
          guard[2] === NO_SPECIAL_STYLE
            ? hasSpecialStyleEntry(next)
            : next !== guard[2]
        ) {
          return true;
        }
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
        if (
          containerChanged(guard[2], inheritedContainers[guard[1]], guard[3])
        ) {
          return true;
        }
        break;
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
