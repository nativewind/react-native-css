/* eslint-disable  */
import {
  useContext,
  useLayoutEffect,
  useState,
  type ComponentType,
} from "react";
import { Appearance, type ViewStyle } from "react-native";

import { VariableContext } from "react-native-css/native-internal";
import { commaListItems } from "react-native-css/utilities";

import type {
  ColorScheme,
  CustomPropertyValue,
  Props,
  ReactComponent,
  Styled,
  StyledConfiguration,
  StyledOptions,
} from "../runtime.types";
import { mappingToConfig, useNativeCss } from "./react/useNativeCss";
import { usePassthrough } from "./react/usePassthrough";
import {
  cleanupEffect,
  colorScheme as colorSchemeObs,
  observeReads,
  recordRead,
  toVariableRecord,
  VAR_SYMBOL,
  type Effect,
} from "./reactivity";
import { resolveValue } from "./styles/resolve";

export {
  StyleCollection,
  VariableContext,
  VariableContextProvider,
} from "react-native-css/native-internal";

export { useNativeCss };

const defaultMapping: StyledConfiguration<ComponentType<{ style: unknown }>> = {
  className: "style",
};

/**
 * Generates a new Higher-Order component the wraps the base component and applies the styles.
 * This is added to the `interopComponents` map so that it can be used in the `wrapJSX` function
 * @param baseComponent
 * @param mapping
 */
export const styled: Styled = (
  baseComponent: ReactComponent<any>,
  mapping: StyledConfiguration<any> = defaultMapping,
  options?: StyledOptions,
) => {
  let component: any;
  // const type = getComponentType(baseComponent);

  const configs = mappingToConfig(mapping);

  if (options?.passThrough) {
    component = (props: Record<string, any>) => {
      return usePassthrough(baseComponent, props, configs);
    };
  } else {
    component = (props: Record<string, any>) => {
      return useNativeCss(baseComponent, props, configs);
    };
  }

  const name = baseComponent.displayName ?? baseComponent.name ?? "unknown";
  component.displayName = `CssInterop.${name}`;
  return component;
};

export const colorScheme: ColorScheme = {
  get() {
    return colorSchemeObs.get() ?? Appearance.getColorScheme() ?? "light";
  },
  set(value) {
    const scheme = value === "light" || value === "dark" ? value : null;
    // No scheme means follow the system, so take the one Appearance reports
    colorSchemeObs.set(scheme ?? Appearance.getColorScheme());
  },
};

export const useUnstableNativeVariable = useNativeVariable;

export const useCssElement = <
  const C extends ReactComponent<any>,
  const M extends StyledConfiguration<C>,
>(
  component: C,
  incomingProps: Props,
  mapping: M,
) => {
  return useNativeCss(component, incomingProps, mappingToConfig(mapping));
};

// any, as in v4: the value is used directly as a style prop, which takes no
// one type, and unknown would make every such use a type error
export function useNativeVariable(name: string): any {
  if (name.startsWith("--")) {
    name = name.slice(2);
  }

  const inheritedVariables = useContext(VariableContext);
  const [, forceUpdate] = useState(0);
  const [effect] = useState<Effect>(() => ({
    run: () => forceUpdate((state) => state + 1),
  }));

  // Render only reads. A render React discards never runs the cleanup below,
  // so a subscription made here would keep this component's state alive.
  const reads: unknown[] = [];
  const value = commaListItems(
    resolveValue(
      [{}, "var", [name]],
      (observable) => recordRead(reads, observable),
      { inheritedVariables },
    ),
  );

  // Runs on every commit, as a render can read other variables for an equal value
  useLayoutEffect(() => {
    if (observeReads(effect, reads) === "moved") effect.run();
    return () => cleanupEffect(effect);
  });

  return value;
}

/**
 * @deprecated Use `<VariableContextProvider />` instead.
 */
export function vars(variables: Record<string, CustomPropertyValue>): ViewStyle {
  return Object.assign(
    { [VAR_SYMBOL]: "inline" },
    toVariableRecord(variables, true),
  ) as ViewStyle;
}
