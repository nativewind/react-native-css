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

export function testGuards(
  state: ComponentState,
  currentProps: any,
  inheritedVariables: VariableContextValue,
  inheritedContainers: ContainerContextValue,
) {
  return state.guards?.some((guard) => {
    let result = false;

    switch (guard[0]) {
      case "a":
        // Attribute
        result = currentProps?.[guard[1]] !== guard[2];
        break;
      case "d":
        // DataSet
        result = currentProps?.dataSet?.[guard[1]] !== guard[2];
        break;
      case "v":
        // Variables
        result = inheritedVariables[guard[1]] !== guard[2];
        break;
      case "n":
        // A non-inheriting variable's value counts only once a later registration lets it inherit
        result =
          registeredInheritance(guard[1]).get() &&
          inheritedVariables[guard[1]] !== guard[2];
        break;
      case "c":
        // Containers
        result = inheritedContainers[guard[1]] !== guard[2];
        break;
      default:
        guard satisfies never;
    }

    return result;
  });
}
