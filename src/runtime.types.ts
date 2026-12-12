/* eslint-disable @typescript-eslint/no-explicit-any */
import type {
  ClassicComponentClass,
  ComponentClass,
  ComponentProps,
  ComponentPropsWithRef,
  ComponentType,
  ForwardRefExoticComponent,
  FunctionComponent,
  PropsWithoutRef,
  ReactElement,
} from "react";
import type {
  ColorSchemeName,
  ImageStyle,
  TextStyle,
  ViewStyle,
} from "react-native";

import type { DotNotation, ResolveDotPath } from "react-native-css/utilities";

/********************************     API      ********************************/

export type StyledReactElement<
  C extends ReactComponent,
  M extends StyledConfiguration<C>,
> = ReactElement<
  ComponentProps<C> & {
    [K in keyof M as K extends string
      ? M[K] extends undefined | false
        ? never
        : M[K] extends true | string | object
          ? K
          : never
      : never]?: string | undefined;
  }
>;

export type StyledProps<P, M extends StyledConfiguration<any>> = P & {
  [K in keyof M as K extends string
    ? M[K] extends undefined | false
      ? never
      : M[K] extends true | string | object
        ? K
        : never
    : never]?: string | undefined;
};

export interface Styled {
  <const C extends ReactComponent>(
    component: C,
    mapping?: undefined,
    options?: StyledOptions,
  ): ComponentType<
    ComponentPropsWithRef<C> & { className?: string | undefined }
  >;
  <const C extends ReactComponent, const M extends StyledConfiguration<C>>(
    component: C,
    mapping: M & StyledConfiguration<C>,
    options?: StyledOptions,
  ): StyledComponent<C, M>;
}

type StyledComponent<
  C extends ReactComponent,
  M extends StyledConfiguration<C>,
> = ComponentType<
  ComponentPropsWithRef<C> & {
    [K in keyof M as K extends string
      ? M[K] extends undefined | false
        ? never
        : M[K] extends true | string | object
          ? K
          : never
      : never]?: string | undefined;
  }
>;

export type StyledConfiguration<
  C extends ReactComponent,
  K extends string = string,
> = Record<
  K,
  | boolean
  | ComponentPropsDotNotation<C>
  | StyledConfigurationObject<C, ComponentPropsDotNotation<C> | false>
>;

interface StyledConfigurationObject<
  C extends ReactComponent,
  T extends ComponentPropsDotNotation<C> | false,
> {
  target: T;
  nativeStyleMapping?:
    | (T extends false
        ? NativeStyleMapping<string, PropsWithoutRef<ComponentProps<C>>>
        : NativeStyleMapping<
            ResolveDotPath<T, ComponentProps<C>>,
            PropsWithoutRef<ComponentProps<C>>
          >)
    | undefined;
  /** @deprecated Please use nativeStyleMapping */
  nativeStyleToProp?: StyledConfigurationObject<C, T>["nativeStyleMapping"];
}

type NativeStyleMapping<T, S> = T extends object
  ? {
      [K in keyof T as K extends string ? K : never]:
        | true
        | DotNotation<S>
        | undefined;
    } & {
      fill?: true | DotNotation<S> | undefined;
      stroke?: true | DotNotation<S> | undefined;
    }
  : Record<string, true | DotNotation<S> | undefined>;

export interface StyledOptions {
  passThrough?: boolean | undefined;
}

/***************************     React Helpers      ***************************/

export type ReactComponent<P = any> =
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  | ClassicComponentClass<P>
  | ComponentClass<P>
  | FunctionComponent<P>
  | ForwardRefExoticComponent<P>;

export type ComponentPropsDotNotation<C extends ReactComponent> = DotNotation<
  PropsWithoutRef<ComponentProps<C>>
>;

/********************************    Styles    ********************************/

export type InlineStyleRecord = Record<string, unknown> & {
  // Used to differentiate between InlineStyleRecord and StyleRule
  s?: never;
};

export type InlineStyle =
  | InlineStyleRecord
  | undefined
  | null
  | (Record<string, unknown> | undefined | null)[]
  | (() => unknown);

/*******************************    Variables    ******************************/

// The values both platforms honour; an array is a comma-separated list
export type CustomPropertyValue =
  | string
  | number
  | undefined
  | (string | number)[];

/*********************************    Misc    *********************************/

export type Props = Record<string, any> | undefined | null;
export type Callback = () => void;
export type RNStyle = ViewStyle & TextStyle & ImageStyle;

/********************************    Globals    ********************************/

export interface ColorScheme {
  get: () => ColorSchemeName | null | undefined;
  /**
   * @deprecated Use React Native's `Appearance.setColorScheme()` to choose a
   * scheme, `"unspecified"` to follow the system again, and `useColorScheme()`
   * from `react-native` to read it. This library follows `Appearance`.
   */
  set: (value: ColorSchemeName | null | undefined) => void;
}

export type ReducedMotionPreference = "no-preference" | "reduce";
