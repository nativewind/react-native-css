/* eslint-disable  */
import { useContext, useEffect, useState, type ComponentType } from "react";
import { Appearance, type ViewStyle } from "react-native";

import type { StyleDescriptor } from "react-native-css/compiler";
import { VariableContext } from "react-native-css/native-internal";
import { commaListItems } from "react-native-css/utilities";

import type {
  ColorScheme,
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
  requestedColorScheme,
  resolveColorScheme,
  toVariableRecord,
  VAR_SYMBOL,
  type Effect,
  type Getter,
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
    return resolveColorScheme((observable) => observable.get());
  },
  set(value) {
    const requested = value === "light" || value === "dark" ? value : null;
    Appearance.setColorScheme(
      (requested ?? "unspecified") as Parameters<
        typeof Appearance.setColorScheme
      >[0],
    );
    // Appearance answers null only without its native module, where nothing but this library holds the request
    requestedColorScheme.set(Appearance.getColorScheme() ?? requested);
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
  const [config] = useState(() => mappingToConfig(mapping));
  return useNativeCss(component, incomingProps, config);
};

export function useNativeVariable(name: string) {
  if (name.startsWith("--")) {
    name = name.slice(2);
  }

  const inheritedVariables = useContext(VariableContext);
  const [, forceUpdate] = useState(0);
  const [effect] = useState(() => {
    const effect: Effect = {
      observers: new Set(),
      run: () => forceUpdate((state) => state + 1),
    };

    const get: Getter = (observable) => observable.get(effect);

    return Object.assign(effect, { get });
  });

  useEffect(() => {
    // React StrictMode replays setup after cleanup without another render.
    if (effect.observers.size === 0) forceUpdate((state) => state + 1);
    return () => cleanupEffect(effect);
  }, [effect]);
  cleanupEffect(effect);
  return commaListItems(
    resolveValue([{}, "var", [name]], effect.get, { inheritedVariables }),
  );
}

/**
 * @deprecated Use `<VariableContextProvider />` instead.
 */
export function vars(variables: Record<string, StyleDescriptor>): ViewStyle {
  return Object.assign(
    { [VAR_SYMBOL]: "inline" },
    toVariableRecord(variables),
  ) as ViewStyle;
}
