/* eslint-disable */
import type { StyleDescriptor } from "react-native-css/compiler";
import { registeredInheritance } from "react-native-css/native-internal";

import type { ComponentState } from "../react/useNativeCss";
import type {
  ContainerContextValue,
  VariableContextValue,
} from "../reactivity";

export type RenderGuard =
  | readonly ["a", string, any]
  | readonly ["d", string, any]
  | readonly ["v", string, StyleDescriptor]
  | readonly ["n", string, StyleDescriptor]
  | readonly ["c", string, ContainerContextValue[string] | undefined];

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
        if (inheritedContainers[guard[1]] !== guard[2]) return true;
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

  if (state.stylesObs) {
    return testGuardList(
      state.stylesObs.get().guards,
      currentProps,
      inheritedVariables,
      inheritedContainers,
    );
  }

  return false;
}
