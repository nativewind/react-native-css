/* eslint-disable */
import type { Debugger } from "debug";
import type {
  ContainerSizeFeatureId,
  MediaFeatureId,
  TokenOrValue,
} from "lightningcss";

import { VAR_SYMBOL } from "../native/reactivity";

export interface CompilerOptions {
  filename?: string | undefined;
  projectRoot?: string | undefined;
  inlineRem?: number | false | undefined;
  inlineVariables?: false | InlineVariableOptions | undefined;
  selectorPrefix?: string | undefined;
  stylesheetOrder?: number | undefined;
  features?: FeatureFlagRecord | undefined;
  logger?: ((message: string) => void) | Debugger | undefined;
  hexColors?: boolean | undefined;
  colorPrecision?: number | undefined;
}

export interface InlineVariableOptions {
  exclude?: `--${string}`[] | undefined;
}

// A channel is absent when the compile recorded nothing on it
export interface CompilerWarnings {
  properties?: string[];
  values?: Record<string, string[]>;
  functions?: string[];
  // CSS lightningcss could not parse, which the author fixes in their stylesheet
  syntax?: string[];
}

/**
 * A `react-native-css` StyleSheet
 */
export interface ReactNativeCssStyleSheet {
  /** Feature flags */
  f?: FeatureFlagRecord;
  /** rem */
  r?: number;
  /** StyleRuleSets */
  s?: (readonly [string, StyleRuleSet])[];
  /** KeyFrames */
  k?: Animation[];
  /** Root Variables */
  vr?: RootVariables;
  /** Universal Variables */
  vu?: RootVariables;
  /** Registered Properties */
  vp?: PropertyRegistration[];
}

/********************************    Styles    ********************************/

/**
 * The JS representation of a style object
 *
 * This CSS rule is a single StyleRuleSet, made up of multiple StyleRules
 *
 * ```css
 * .my-class {
 *   color: red;
 * }
 * ```
 * Properties are split into normal and important properties, and then split
 * into different StyleRules depending on their specificity, conditions, etc
 */
export type StyleRuleSet = StyleRule[];

export interface StyleRule {
  /** Specificity */
  s: SpecificityArray;
  /** Declarations */
  d?: StyleDeclaration[];
  /** Variables */
  v?: VariableDescriptor[];
  /** Named Containers */
  c?: string[];

  /** Declarations use variables */
  dv?: number;

  // Target override
  target?: string | string[] | false;

  /**
   * Conditionals
   */

  /** MediaQuery */
  m?: MediaCondition[];
  /** PseudoClassesQuery */
  p?: PseudoClassesQuery;
  /** Container Query */
  cq?: ContainerQuery[];
  /** Attribute Conditions */
  aq?: AttributeQuery[];

  /**
   * Animations and Transitions
   */

  /** Animations */
  a?: boolean;
}

export type StyleDeclaration =
  /** This is a static style object */
  | Record<string, StyleDescriptor>
  /** A style that needs to be set  */
  | [StyleDescriptor, string | string[]]
  /** A value that can only be computed at runtime, and only after styles have been calculated */
  | [StyleDescriptor, string | string[], 1];

export type StyleDescriptor =
  | string
  | number
  | boolean
  | undefined
  | StyleFunction
  | StyleDescriptor[];

export type StyleFunction =
  | [
      Record<never, never>,
      string, // string
    ]
  | readonly [
      Record<never, never>,
      string, // string
    ]
  | [
      Record<never, never>,
      string, // string
      StyleDescriptor, // arguments
    ]
  | readonly [
      Record<never, never>,
      string, // string
      StyleDescriptor, // arguments
    ]
  | [
      Record<never, never>,
      string, // string
      StyleDescriptor, // arguments
      1, // Should process after styles have been calculated
    ]
  | readonly [
      Record<never, never>,
      string, // string
      StyleDescriptor, // arguments
      1, // Should process after styles have been calculated
    ];

// DeepReadonly<StyleDescriptor> exceeds TypeScript's instantiation depth, since it recurses through a tuple's elements
export type ReadonlyStyleDescriptor =
  | string
  | number
  | boolean
  | undefined
  | ReadonlyStyleFunction
  | readonly ReadonlyStyleDescriptor[];

export type ReadonlyStyleFunction =
  | readonly [Record<never, never>, string]
  | readonly [Record<never, never>, string, ReadonlyStyleDescriptor]
  | readonly [Record<never, never>, string, ReadonlyStyleDescriptor, 1];

/******************************    Variables    *******************************/

export type VariableDescriptor = [string, StyleDescriptor];
export type VariableRecord = Record<string, VariableValue[]>;
export type VariableValue =
  | [StyleDescriptor]
  | [StyleDescriptor, MediaCondition[]];

export type RootVariables = [string, VariableValue[]][];

export type PropertyRegistration = readonly [
  string, // name
  boolean, // inherits
  StyleDescriptor?, // initial value
];

export type InlineVariable = {
  [VAR_SYMBOL]: "inline";
  [key: string]: unknown | undefined;
};

export type UniqueVarInfo = {
  value: TokenOrValue[] | undefined;
  flat?: true;
};

/******************************   Animations  ******************************/

export type Animation = [string, AnimationKeyframes[]];
export type AnimationRecord = Record<string, AnimationKeyframes[]>;
export type AnimationKeyframes = [string | number, StyleDeclaration[]];

/******************************    Conditions    ******************************/

export type MediaCondition =
  // Unknown (MQ5 §3.1): a term the compiler cannot decide, such as a value outside its feature's syntax or a container style() query
  | readonly ["?"]
  // Boolean
  | readonly ["!!", MediaFeatureName]
  // Not
  | readonly ["!", MediaCondition]
  // And
  | readonly ["&", readonly MediaCondition[]]
  // Or
  | readonly ["|", readonly MediaCondition[]]
  // Comparison
  | readonly [
      MediaFeatureComparison,
      MediaValueFeatureName,
      MediaFeatureOperand,
    ]
  | MediaRatioComparison
  // [Start, End]
  | readonly [
      "[]",
      MediaValueFeatureName,
      MediaFeatureOperand, // Start
      MediaFeatureComparison, // Start comparison
      MediaFeatureOperand, // End
      MediaFeatureComparison, // End comparison
    ]
  | MediaRatioInterval;

// The features lightningcss parses in a media or container query, and this library's dir and platform; the compiler leaves any other name an unknown term
export type MediaFeatureName =
  | MediaFeatureId
  | ContainerSizeFeatureId
  | "dir"
  | "platform";

// The features whose value is a <ratio>
export type MediaRatioFeatureName = "aspect-ratio" | "device-aspect-ratio";

export type MediaValueFeatureName = Exclude<
  MediaFeatureName,
  MediaRatioFeatureName
>;

// A variant for each ratio feature, so a reader that answers one ratio feature must answer the other
export type MediaRatioComparison<
  Name extends MediaRatioFeatureName = MediaRatioFeatureName,
> = Name extends MediaRatioFeatureName
  ? readonly [MediaFeatureComparison, Name, MediaFeatureRatio]
  : never;

export type MediaRatioInterval<
  Name extends MediaRatioFeatureName = MediaRatioFeatureName,
> = Name extends MediaRatioFeatureName
  ? readonly [
      "[]",
      Name,
      MediaFeatureRatio, // Start
      MediaFeatureComparison, // Start comparison
      MediaFeatureRatio, // End
      MediaFeatureComparison, // End comparison
    ]
  : never;

// JSON writes undefined in an array as null, so null is what a device reads for a value the compiler could not resolve
export type MediaFeatureOperand =
  | number
  | string
  | ReadonlyStyleFunction
  | null;

// A <ratio>'s two numbers, which Chromium and Firefox compare by cross-multiplying
export type MediaFeatureRatio = readonly [
  numerator: number,
  denominator: number,
];

export type MediaFeatureComparison = "=" | ">" | ">=" | "<" | "<=";

export interface PseudoClassesQuery {
  /** Hover */
  h?: 1;
  /** Active */
  a?: 1;
  /** Focus */
  f?: 1;
}

type AttributeQueryType =
  | "a" // Attribute
  | "d"; // Data-Attribute

export type AttributeQuery =
  | [AttributeQueryType, string] // Exists
  | [AttributeQueryType, string, "!"] // Falsy
  | [AttributeQueryType, string, AttrSelectorOperator, string] // Use operator
  | [AttributeQueryType, string, AttrSelectorOperator, string, "i" | "s"]; // Case sensitivity

export type AttrSelectorOperator = "=" | "~=" | "|=" | "^=" | "$=" | "*=";

/******************************    Containers    *****************************/

export interface ContainerQuery {
  /** Name */
  n?: string | null;
  m?: MediaCondition;
  p?: PseudoClassesQuery;
  a?: AttributeQuery[];
}

/******************************    Specificity    *****************************/

/**
 * https://drafts.csswg.org/selectors/#specificity-rules
 *
 * This array is sorted by most common values when parsing a StyleSheet
 */
export type SpecificityArray = SpecificityValue[];
/** `null` is what a native runtime reads for an unset slot, because the sheet reaches it as JSON. */
export type SpecificityValue = number | null | undefined;

/******************************    Compiler    ********************************/

type FeatureFlags = never;
export type FeatureFlagRecord = Partial<Record<FeatureFlags, boolean>>;

/** @internal */
export type PathTokens = string | string[];
/** @internal */
export type StyleRuleMapping = Record<string, PathTokens>;

/**
 * @internal
 */
export type LoggerOptions = {
  logger: (message: string) => void;
};

/**
 * @internal
 */
export interface CompilerCollection extends CompilerOptions {
  features: FeatureFlagRecord;
  rules: Map<string, StyleRule[]>;
  keyframes: Map<string, AnimationKeyframes[]>;
  darkMode?: string | null;
  rootVariables: VariableRecord;
  universalVariables: VariableRecord;
  selectorPrefix?: string;
  appearanceOrder: number;
  rem?: number | boolean;
  varUsageCount: Map<string, number>;
}
