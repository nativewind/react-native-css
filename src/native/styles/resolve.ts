/* eslint-disable */

import type {
  InlineVariable,
  StyleDescriptor,
  StyleFunction,
} from "react-native-css/compiler";
import {
  isCommaList,
  isStyleDescriptorArray,
  isStyleFunction,
} from "react-native-css/utilities";

import type { RenderGuard } from "../conditions/guards";
import { type Getter, type VariableContextValue } from "../reactivity";
import type { calculateProps } from "./calculate-props";
import { angleKeys, transformKeys } from "./defaults";
import * as functions from "./functions";
import { gradient } from "./functions/gradient";
import { lineHeight } from "./line-height";
import { scaleFactor } from "./scale-factor";
import * as shorthands from "./shorthands";
import {
  angleComponent,
  isAnimatedValue,
  isTransformComponent,
  isTranslateComponent,
  perspectiveDepth,
} from "./transform-component";
import {
  dimensionReads,
  em,
  isCssTime,
  missingTokens,
  readDimension,
  readTime,
  rem,
  restoreDimensionReads,
  skipMissingToken,
  timeReads,
  TimeSymbol,
  vh,
  vw,
} from "./units";
import { isEmptyValue, varResolver, type Absence } from "./variables";

export type SimpleResolveValue = (
  value: StyleDescriptor,
  castToArray?: boolean,
) => unknown;

export type StyleFunctionResolver = (
  resolveValue: SimpleResolveValue,
  value: StyleFunction,
  get: Getter,
  options: ResolveValueOptions,
) => unknown;

export type StyleResolver = (
  resolveValue: SimpleResolveValue,
  value: StyleDescriptor,
  get: Getter,
  options: ResolveValueOptions,
) => unknown;

// 0 = normal (common path), 1 = preserveTime (animation shorthand), 2 = trackOnly (nested non-calc function inside animation)
let timeMode = 0;
let nestedTimeResolved = false;

const resolveAnimation: StyleFunctionResolver = (
  _resolve,
  value,
  get,
  options,
) => {
  const prevInline = options.inlineVariables;
  const animOptions: ResolveValueOptions = {
    ...options,
    unsetVariables: undefined,
    inlineVariables: prevInline ? { ...prevInline } : undefined,
  };
  const resolveWithTime: SimpleResolveValue = (descriptor) => {
    const prevTimeMode = timeMode;
    timeMode = 1;
    try {
      return resolveValue(descriptor, get, animOptions);
    } finally {
      timeMode = prevTimeMode;
    }
  };

  return shorthands.animation(resolveWithTime, value, get, options);
};

// While a line height resolves, a length stays a "21px" string, as only there does a number mean something else
let keepLengths = false;

const resolveLineHeight: StyleFunctionResolver = (
  resolve,
  func,
  get,
  options,
) => {
  let value: unknown;
  keepLengths = true;
  try {
    value = resolveValue(func[2], get, options);
  } finally {
    keepLengths = false;
  }
  return lineHeight(value, resolve);
};

/** A variable's value can depend on a media query. Its length is a number even while a line height reads the variable, and isn't part of the variable's value */
export function resolveOutsideLineHeight(
  value: StyleDescriptor,
  get: Getter,
  options: ResolveValueOptions,
): unknown {
  const previous = keepLengths;
  const readsBefore = dimensionReads;
  keepLengths = false;
  try {
    return resolveValue(value, get, options);
  } finally {
    keepLengths = previous;
    restoreDimensionReads(readsBefore);
  }
}

/** Lengths and times are plain numbers by the time calc(), min(), max() and clamp() read them, so an angle beside one, or anything with a time, is worked out again with its units */
const resolveMath: StyleFunctionResolver = (resolve, func, get, options) => {
  const math = functions[func[1] as "calc" | "clamp" | "max" | "min"];
  const readsBefore = dimensionReads;
  const timesBefore = timeReads;
  const value: unknown = math(resolve, func, get, options);

  const isAngle = typeof value === "string" && value.endsWith("deg");

  if (
    dimensionReads === readsBefore ||
    (timeReads === timesBefore && !isAngle) ||
    (keepLengths && timeMode === 1)
  ) {
    return value;
  }

  // Variables cache what they resolve to, and only this function can use a <time> object
  const inlineVariables = options.inlineVariables;
  const typedOptions: ResolveValueOptions = {
    ...options,
    unsetVariables: undefined,
    inlineVariables: inlineVariables ? { ...inlineVariables } : undefined,
  };
  const previousKeepLengths = keepLengths;
  const previousTimeMode = timeMode;
  let typed: unknown;
  // Only beside an angle. A length can be a plain number already, such as one written in a calc() or set by vars()
  keepLengths ||= isAngle;
  timeMode = 1;
  try {
    typed = math(
      (descriptor) => resolveValue(descriptor, get, typedOptions),
      func,
      get,
      typedOptions,
    );
  } finally {
    keepLengths = previousKeepLengths;
    timeMode = previousTimeMode;
  }

  // Only a line height reads a length with its unit, and it takes no time
  if (keepLengths) return isCssTime(typed) ? undefined : typed;
  if (isCssTime(typed)) return typed[TimeSymbol];
  return typeof typed === "string" && typed.endsWith("px")
    ? parseFloat(typed)
    : typed;
};

/** The functions that tell a length from a number among their own operands */
const typedFunctions = new Set(["calc", "clamp", "max", "min"]);

const functionResolvers = {
  ...shorthands,
  "animation": resolveAnimation,
  ...functions,
  "calc": resolveMath,
  "clamp": resolveMath,
  "max": resolveMath,
  "min": resolveMath,
  "linear-gradient": gradient,
  "radial-gradient": gradient,
  "lineHeight": resolveLineHeight,
  em,
  rem,
  vh,
  vw,
};

export type ResolveValueOptions = {
  castToArray?: boolean;
  inheritedVariables?: VariableContextValue;
  inlineVariables?: InlineVariable | undefined;
  renderGuards?: RenderGuard[];
  variableHistory?: Set<string>;
  variableCycles?: Set<string>;
  /** The variables found to have no value, and why. A copy that resolves times or lengths differently starts its own */
  unsetVariables?: Map<string, Absence>;
  /** Pass down to perform recursive calculations and avoid circular dependencies */
  calculateProps?: typeof calculateProps;
};

export function resolveValue(
  value: StyleDescriptor,
  get: Getter,
  options: ResolveValueOptions,
  /** The caller has already found value to be a style function */
  isFunction?: boolean,
): any {
  const { castToArray } = options;

  switch (typeof value) {
    case "bigint":
    case "symbol":
    case "undefined":
    case "function":
      // These types are not supported
      return;
    case "number":
    case "boolean":
      return value;
    case "string": {
      if (value === "unset") {
        return null;
      } else if (value.endsWith("px")) {
        // A custom property's length, or an inline vars() value with a px suffix
        return keepLengths ? value : readDimension(parseFloat(value));
      } else {
        return value;
      }
    }
    case "object": {
      if (!Array.isArray(value)) {
        if (timeMode === 2 && isCssTime(value)) {
          nestedTimeResolved = true;
          return value[TimeSymbol];
        }
        return value;
      }

      // A <time>, [{}, "time", ms], skips the list check and the function dispatch, as Tailwind's transition utilities read one on every render
      if (value[1] === "time") {
        const head: unknown = value[0];
        if (typeof head === "object" && head !== null && !Array.isArray(head)) {
          const ms = value[2];
          if (typeof ms !== "number") return;
          if (timeMode === 0) {
            readTime(ms);
            return castToArray ? [ms] : ms;
          }
          if (timeMode === 2) {
            nestedTimeResolved = true;
            return castToArray ? [ms] : ms;
          }
          const time = { [TimeSymbol]: ms };
          return castToArray ? [time] : time;
        }
      }

      if (!isFunction && isStyleDescriptorArray(value)) {
        return resolveList(value, get, options);
      }

      const name = (value as StyleFunction)[1];

      const simpleResolve: SimpleResolveValue = (value) => {
        return resolveValue(value, get, options);
      };

      if (name === "var") {
        return varResolver(simpleResolve, value as StyleFunction, get, options);
      } else if (name in functionResolvers) {
        const fn = functionResolvers[name as keyof typeof functionResolvers];

        if (typeof fn !== "function") {
          throw new Error(`Unknown function: ${name}`);
        }

        if (keepLengths && !typedFunctions.has(name)) {
          // The arguments are plain numbers to any other function, and a length among them makes its result one
          const readsBefore = dimensionReads;
          keepLengths = false;
          try {
            value = fn(
              simpleResolve,
              value as StyleFunction,
              get,
              options,
            ) as StyleDescriptor;
          } finally {
            keepLengths = true;
          }
          if (typeof value === "number" && dimensionReads !== readsBefore) {
            value = `${value}px`;
          }
        } else if (timeMode === 1 && !typedFunctions.has(name)) {
          // A function's arguments are plain numbers to it, and a <time> among them makes its result a <time>. The typed functions type their own
          const prevNestedTimeResolved = nestedTimeResolved;
          const prevInline = options.inlineVariables;
          const nestedOptions: ResolveValueOptions = {
            ...options,
            unsetVariables: undefined,
            inlineVariables: prevInline ? { ...prevInline } : undefined,
          };
          const nestedResolve: SimpleResolveValue = (descriptor) => {
            return resolveValue(descriptor, get, nestedOptions);
          };
          timeMode = 2;
          nestedTimeResolved = false;
          try {
            value = fn(
              nestedResolve,
              value as StyleFunction,
              get,
              nestedOptions,
            ) as StyleDescriptor;
            if (nestedTimeResolved && typeof value === "number") {
              value = { [TimeSymbol]: value } as unknown as StyleDescriptor;
            }
          } finally {
            timeMode = 1;
            nestedTimeResolved = prevNestedTimeResolved;
          }
        } else {
          value = fn(
            simpleResolve,
            value as StyleFunction,
            get,
            options,
          ) as StyleDescriptor;
        }
      } else if (transformKeys.has(name)) {
        // translate, rotate, scale, etc.
        const readsBefore = dimensionReads;
        const timesBefore = timeReads;
        const missingBefore = missingTokens;
        const resolved = simpleResolve(value[2], castToArray);
        // `5deg,` from a var(). The other functions here take it for 5deg
        if (
          missingTokens !== missingBefore &&
          (name === "rotateZ" || name === "perspective")
        ) {
          return null;
        }
        // No perspective, which adds nothing to the list. The other functions take no keyword
        if (name === "perspective" && resolved === "none") return [];
        // CSS scale percentages describe a factor, unlike translation percentages.
        // A keyword from a var() is no transform component, and React Native throws on it
        const component =
          name === "scaleX" || name === "scaleY" || name === "scale"
            ? scaleFactor(resolved)
            : isAnimatedValue(resolved)
              ? resolved
              : angleKeys.has(name)
                ? name === "rotateZ" &&
                  resolved === 0 &&
                  dimensionReads !== readsBefore
                  ? null // 0ms or 0px, which is no angle
                  : angleComponent(resolved)
                : name === "translateX" || name === "translateY"
                  ? isTranslateComponent(resolved)
                    ? resolved
                    : null
                  : name === "perspective"
                    ? // A <time> is a plain number by now too
                      timeReads === timesBefore
                      ? perspectiveDepth(resolved)
                      : null
                    : typeof resolved === "string" &&
                        !isTransformComponent(resolved)
                      ? null
                      : resolved;

        return component === undefined || component === null
          ? null
          : { [name]: component };
      } else {
        let args = simpleResolve(value[2], castToArray);

        if (args === undefined) {
          return;
        } else if (Array.isArray(args)) {
          const joinedArgs = isCommaList(args)
            ? args.map((item: readonly unknown[]) => item.join(" ")).join(", ")
            : args.join(" ");

          value = `${name}(${joinedArgs})`;
        } else {
          value = `${name}(${args})`;
        }
      }

      return castToArray && value && !Array.isArray(value) ? [value] : value;
    }
  }
}

/**
 * Resolves a list descriptor. A comma-separated list holds each item as the
 * array of its tokens; anything else is a space-separated list of tokens.
 *
 * A token that resolves to a list is substituted by its tokens, as
 * css-variables-1 §3 substitutes a var(): a space-separated list joins the
 * current item, and a comma-separated one splits it.
 *
 * Resolved values are resolved again (variables cache them), so the result
 * keeps the same shape: a flat array for a space-separated list, an array of
 * arrays for a comma-separated one.
 */
function resolveList(
  list: StyleDescriptor[],
  get: Getter,
  options: ResolveValueOptions,
): unknown {
  // Classify the first entry once: a style function is a token, any other
  // array is an item of a comma-separated list. Only an array led by a plain
  // object needs isStyleFunction's Object.keys, and resolveValue is told the
  // answer so it does not pay for it twice.
  const first = list[0];
  let isCommaSeparated = false;
  let firstIsFunction = false;

  if (Array.isArray(first)) {
    const lead: unknown = first[0];
    if (
      typeof lead === "object" &&
      lead !== null &&
      !Array.isArray(lead) &&
      isStyleFunction(first)
    ) {
      firstIsFunction = true;
    } else {
      isCommaSeparated = true;
    }
  }

  if (!isCommaSeparated && list.length === 1) {
    // Fast path for a lone token: its list, if it resolves to one, is the value
    const resolved: unknown = resolveValue(
      first,
      get,
      options,
      firstIsFunction,
    );
    if (Array.isArray(resolved)) return resolved;
    if (resolved !== undefined) return [resolved];
    skipToken(first, options);
    return [];
  }

  // Allocated only once the list turns out to be comma-separated
  let items: unknown[][] | undefined = isCommaSeparated ? [] : undefined;
  let item: unknown[] = [];
  let hasEmptyItem = false;

  // Indexed loops and the inlined common case of appendList: this runs for
  // every list on every render, and Hermes pays for iterators and calls
  for (let index = 0; index < list.length; index++) {
    const entry = list[index];

    if (isCommaSeparated && (index === 0 || isItem(entry))) {
      const tokens = entry as StyleDescriptor[];

      // In a comma-separated list the item is empty here, as each entry closes it
      if (tokens.length === 1) {
        // Fast path for a one-token item, as most are: no item to build and reset
        const resolved: unknown = resolveValue(tokens[0], get, options);
        if (!Array.isArray(resolved)) {
          if (resolved !== undefined) items!.push([resolved]);
          else skipToken(tokens[0], options);
          continue;
        }
        item = appendList(resolved, item, (items ??= []));
      } else if (tokens.length === 0) {
        hasEmptyItem = true;
        skipMissingToken();
      } else {
        for (let tokenIndex = 0; tokenIndex < tokens.length; tokenIndex++) {
          const resolved: unknown = resolveValue(
            tokens[tokenIndex],
            get,
            options,
          );
          if (!Array.isArray(resolved)) {
            if (resolved !== undefined) item.push(resolved);
            else skipToken(tokens[tokenIndex], options);
          } else {
            item = appendList(resolved, item, (items ??= []));
          }
        }
      }
    } else {
      // A lone token in an item's place, or a space-separated list's token
      const resolved: unknown = resolveValue(
        entry,
        get,
        options,
        index === 0 && firstIsFunction,
      );
      if (!Array.isArray(resolved)) {
        if (resolved !== undefined) item.push(resolved);
        else skipToken(entry, options);
      } else {
        item = appendList(resolved, item, (items ??= []));
      }
    }

    if (isCommaSeparated && item.length > 0) {
      items!.push(item);
      item = [];
    }
  }

  if (items === undefined || items.length === 0) {
    return hasEmptyItem ? undefined : item;
  }

  if (item.length > 0) items.push(item);
  // `5deg,` reads as 5deg, not as a list of one
  if (hasEmptyItem && items.length === 1) {
    return items[0]!.length === 1 ? items[0]![0] : items[0];
  }
  return items;
}

/** An empty value is no token, so nothing is missing where one was */
function skipToken(token: StyleDescriptor, options: ResolveValueOptions) {
  if (!isEmptyValue(token, options)) skipMissingToken();
}

/**
 * Whether an entry after the first of a comma-separated list is an item, an
 * array of tokens, rather than a lone token in an item's place. Only a style
 * function, `[{}, name]`, is an array led by a plain object, so the full
 * check runs only for one of those or for a resolved item led by an object,
 * such as `[{ rotate }, "x"]`.
 */
function isItem(entry: StyleDescriptor): entry is StyleDescriptor[] {
  if (!Array.isArray(entry)) return false;
  const lead: unknown = entry[0];
  return (
    typeof lead !== "object" ||
    lead === null ||
    Array.isArray(lead) ||
    !isStyleFunction(entry)
  );
}

/**
 * Substitutes a resolved list into the current item and returns the item
 * later tokens join. A resolved value holds no style functions, so a list led
 * by an array is comma-separated: its first item continues the current one
 * and each later item starts its own. Any other list joins the current item.
 */
function appendList(
  resolved: unknown[],
  item: unknown[],
  items: unknown[][],
): unknown[] {
  if (!Array.isArray(resolved[0])) {
    for (let index = 0; index < resolved.length; index++) {
      item.push(resolved[index]);
    }
    return item;
  }

  for (let index = 0; index < resolved.length; index++) {
    if (index > 0) {
      items.push(item);
      item = [];
    }
    const group = resolved[index] as unknown[];
    for (let valueIndex = 0; valueIndex < group.length; valueIndex++) {
      item.push(group[valueIndex]);
    }
  }

  return item;
}
