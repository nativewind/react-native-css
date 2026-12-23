import {
  createElement,
  useMemo,
  type ComponentType,
  type PropsWithChildren,
} from "react";
import { Appearance } from "react-native";

import type {
  ColorScheme,
  Props,
  StyledConfiguration,
  StyledOptions,
} from "react-native-css";

import type {
  CustomPropertyValue,
  ReactComponent,
  Styled,
} from "../runtime.types";
import { assignStyle } from "./assign-style";

const defaultMapping: StyledConfiguration<ComponentType<{ style: unknown }>> = {
  className: "style",
};

export const styled: Styled = (
  baseComponent: ReactComponent,
  mapping: StyledConfiguration<ReactComponent> = defaultMapping,
  _options?: StyledOptions,
) => {
  return (props: Props) => {
    return useCssElement(baseComponent, props, mapping);
  };
};

export const useCssElement = <C extends ReactComponent>(
  component: C,
  incomingProps: Props,
  mapping: StyledConfiguration<C>,
  _keepProvider?: boolean,
) => {
  let props = { ...incomingProps };

  for (const [key, value] of Object.entries(mapping)) {
    const source: unknown = props[key];
    if (!source) {
      continue;
    }

    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete props[key];

    let target: string | boolean =
      typeof value === "object" ? value.target : value;

    if (typeof target === "boolean") {
      target = key;
    }

    props = assignStyle(
      { $$css: true, [key]: source },
      target.split("."),
      props,
    );
  }

  return createElement(component, props);
};

export const colorScheme: ColorScheme = {
  get() {
    return Appearance.getColorScheme();
  },
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the implementation of the deprecated member, which stays supported
  set(name) {
    Appearance.setColorScheme(
      name === "light" || name === "dark"
        ? name
        : // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- react-native 0.81's default types have no "unspecified"
          ("unspecified" as Parameters<typeof Appearance.setColorScheme>[0]),
    );
  },
};

/**
 * @deprecated Use `<VariableContextProvider />` instead.
 */
export function vars(variables: Record<string, CustomPropertyValue>) {
  const $variables: Record<string, string> = {};

  for (const [key, value] of Object.entries(variables)) {
    if (value === undefined) continue;

    if (key.startsWith("--")) {
      $variables[key] = value.toString();
    } else {
      $variables[`--${key}`] = value.toString();
    }
  }
  return $variables;
}

export function VariableContextProvider(
  props: PropsWithChildren<{
    value: Record<`--${string}`, CustomPropertyValue>;
  }>,
) {
  const style = useMemo(() => {
    return {
      display: "contents",
      ...Object.fromEntries(
        Object.entries(props.value).map(([key, value]) => [
          key.startsWith("--") ? key : `--${key}`,
          value,
        ]),
      ),
    };
  }, [props.value]);

  return <div style={style}>{props.children}</div>;
}

// The browser resolves variables in CSS, so web has no value to read, and a
// component written for both platforms renders without one, as in v4.
// any, as on native: through the root entry a caller reads the value with
// these types, and uses it directly as a style prop
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const useNativeVariable = (_name: string): any => undefined;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const useUnstableNativeVariable = (_name: string): any => undefined;
