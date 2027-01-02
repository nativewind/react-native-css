/* eslint-disable */
import type { InlineVariable, StyleRule } from "react-native-css/compiler";
import {
  specificityCompareFn,
  withoutOverriddenEdges,
} from "react-native-css/utilities";

import { INLINE_RULE_SYMBOL } from "../../utilities/inline-rule";
import { getInteractionHandler } from "../react/interaction";
import {
  ANSWERS_ACTIVE,
  INTERACTION_ACTIVE,
  INTERACTION_FOCUS,
  INTERACTION_HOVER,
  INTERACTION_LAYOUT,
  type ComponentState,
  type Config,
} from "../react/useNativeCss";
import {
  ComputedObservable,
  family,
  isObserved,
  VAR_SYMBOL,
  type ComputedObservableInternal,
  type Effect,
  type VariableContextValue,
} from "../reactivity";
import { calculateProps, leftIsAlwaysStart } from "./calculate-props";

/**
 * Checks if the left style object has any properties that are not present in the right style object.
 * This is used to determine if styles need to be preserved in an array or if right can completely override left.
 *
 * Note: This intentionally only checks one direction (left → right). We don't need to check if right has
 * properties that left doesn't have, because right will always be applied/merged. The question we're
 * answering is: "Does left have any properties that would be lost if we just used right?" If yes, we
 * create a style array [left, right] to preserve both. If no, right can safely replace left entirely.
 *
 * @param left - The left style object to check
 * @param right - The right style object to compare against
 * @returns true if left has at least one property key that doesn't exist in right, false otherwise
 *
 * @example
 * hasNonOverlappingProperties({color: 'red', fontSize: 12}, {color: 'blue'}) // true - fontSize is not in right
 * hasNonOverlappingProperties({color: 'red'}, {color: 'blue', fontSize: 12}) // false - all left keys exist in right
 */
function hasNonOverlappingProperties(
  left: Record<string, any>,
  right: Record<string, any>,
): boolean {
  // Null safety check
  if (!left || !right) {
    return false;
  }

  // Only check own properties to avoid prototype pollution
  for (const key in left) {
    if (Object.prototype.hasOwnProperty.call(left, key)) {
      if (!Object.prototype.hasOwnProperty.call(right, key)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Recursively filters out CSS variable objects (with VAR_SYMBOL) from style values.
 * This prevents CSS variable runtime objects from leaking into React Native component props.
 *
 * @param value - The value to filter (can be any type: object, array, primitive, etc.)
 * @param depth - Internal recursion depth counter to prevent stack overflow (max 100)
 * @returns The value with CSS variables removed, or `undefined` if the entire value should be filtered out
 *
 * Filtering behavior:
 * - Objects with VAR_SYMBOL property: returns `undefined` (completely filtered)
 * - A value holding no CSS variable comes back as the same object, uncopied, so an animated style keeps its identity
 * - A value holding some comes back copied without them, or `undefined` if nothing remains
 * - Class instances (e.g. an Animated.Value) and primitives: returned as-is
 * - A top-level style object with no string keys (`{}`, or only Symbol keys): returns `undefined`
 *
 * @example
 * filterCssVariables({fontSize: 16, color: {[VAR_SYMBOL]: true}}) // {fontSize: 16}
 * filterCssVariables([{margin: 10}, {[VAR_SYMBOL]: true}]) // [{margin: 10}]
 * filterCssVariables({color: {[VAR_SYMBOL]: true}}) // undefined (all props filtered)
 */
function filterCssVariables(value: any, depth = 0): any | undefined {
  // Prevent stack overflow on deeply nested structures
  if (depth > 100 || typeof value !== "object" || value === null) {
    return value;
  }

  // Nothing is copied until a CSS variable is found, so an inline style keeps its identity, as an animated style's handle needs
  if (Array.isArray(value)) {
    let filtered: any[] | undefined;
    for (let index = 0; index < value.length; index++) {
      const item = value[index];
      const kept = filterCssVariables(item, depth + 1);
      // No copy yet: skip unchanged items, then copy them all with the slice once one changes
      if (filtered === undefined) {
        if (kept === item) continue;
        filtered = value.slice(0, index);
      }
      if (kept !== undefined) filtered.push(kept);
    }
    if (filtered === undefined) return value;
    return filtered.length > 0 ? filtered : undefined;
  }

  // If the object itself has VAR_SYMBOL, filter it out (check own property only)
  if (Object.prototype.hasOwnProperty.call(value, VAR_SYMBOL)) {
    return undefined;
  }

  // A class instance, such as an Animated.Value, passes as it is: a plain copy detaches it from its animation
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return value;
  }

  // for..in with hasOwnProperty iterates own enumerable string keys without allocating Object.keys()
  let hasKeys = false;
  let filtered: Record<string, any> | undefined;
  for (const key in value) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    hasKeys = true;
    const item = value[key];
    const kept =
      typeof item === "object" && item !== null
        ? filterCssVariables(item, depth + 1)
        : item;
    // No copy yet: skip unchanged keys, then copy earlier keys once one changes
    if (filtered === undefined) {
      if (kept === item) continue;
      filtered = {};
      for (const earlierKey in value) {
        if (earlierKey === key) break;
        if (!Object.prototype.hasOwnProperty.call(value, earlierKey)) continue;
        filtered[earlierKey] = value[earlierKey];
      }
    }
    if (kept !== undefined) filtered[key] = kept;
  }

  // A style object with no string keys, such as {}, adds nothing, as before. Neither does an inline rule, at any depth
  if (filtered === undefined) {
    return !hasKeys && (depth === 0 || INLINE_RULE_SYMBOL in value)
      ? undefined
      : value;
  }

  for (const key in filtered) {
    if (Object.prototype.hasOwnProperty.call(filtered, key)) return filtered;
  }
  return undefined;
}

type CalculatedProps = ReturnType<typeof calculateProps>;

interface StylesObservableInternal
  extends ComputedObservableInternal<CalculatedProps, void> {
  _hash: number;
  _baseGet(subscriber?: Effect): CalculatedProps;
  _baseUnsubscribe(subscriber: Effect): void;
  _sortedRules: (StyleRule | InlineVariable | VariableContextValue)[];
}

function computeStylesProps(
  this: StylesObservableInternal,
  read: Parameters<typeof calculateProps>[0],
): CalculatedProps {
  return calculateProps(read, this._sortedRules);
}

function StylesObservable(
  this: StylesObservableInternal,
  hash: number,
  sortedRules: (StyleRule | InlineVariable | VariableContextValue)[],
) {
  (ComputedObservable as any).call(this, computeStylesProps);
  this._hash = hash;
  this._sortedRules = sortedRules;
}

StylesObservable.prototype = Object.create(ComputedObservable.prototype);
StylesObservable.prototype.constructor = StylesObservable;
// Called as methods, since `.call` is a native call on Hermes and these run for every mounted element
StylesObservable.prototype._baseGet = ComputedObservable.prototype.get;
StylesObservable.prototype._baseUnsubscribe =
  ComputedObservable.prototype.unsubscribe;

StylesObservable.prototype.get = function get(
  this: StylesObservableInternal,
  subscriber?: Effect,
): CalculatedProps {
  const wasObserved = isObserved(this);
  const value = this._baseGet(subscriber);
  // React runs an element's effects again after cleaning them up (StrictMode, a re-shown <Activity>), so the entry it holds comes back
  if (subscriber !== undefined && !wasObserved) {
    stylesFamily.getOrInsert(this._hash, this);
  }
  return value;
};

StylesObservable.prototype.unsubscribe = function unsubscribe(
  this: StylesObservableInternal,
  subscriber: Effect,
): void {
  this._baseUnsubscribe(subscriber);
  if (!isObserved(this)) {
    // By identity, since a released entry's hash may already map to the entry that replaced it
    stylesFamily.deleteIf(this._hash, this);
  }
};

export const stylesFamily = family(
  (
    hash: number,
    rules:
      | Iterable<StyleRule | InlineVariable | VariableContextValue>
      | {
          sorted: (StyleRule | InlineVariable | VariableContextValue)[];
        },
  ): StylesObservableInternal => {
    let sortedRules: (StyleRule | InlineVariable | VariableContextValue)[];
    if ("sorted" in rules) {
      sortedRules = rules.sorted;
    } else {
      sortedRules = Array.from(rules);
      if (sortedRules.length > 1) {
        sortedRules.sort(specificityCompareFn);
      }
    }

    return new (StylesObservable as any)(hash, sortedRules);
  },
);

// A view inside may stop a touch from reaching the containers around it, but not hide the end of one they already follow
const touchEndHandlers = [
  "onTouchMoveCapture",
  "onTouchEndCapture",
  "onTouchCancelCapture",
] as const;

/**
 * Containers that React has shown handling presses, which stay pressable. Without its Pressable, one would miss the end
 * of a press and remount what's inside. Only a commit may add to it, as React can discard a render
 */
export const pressHandlers = new WeakSet<WeakKey>();

/** Whether an element's props say it's there to be pressed. A container then is `:active` when it is, and not when a button inside it is */
function handlesPresses(
  weakKey: WeakKey,
  props: Record<string, any> | undefined | null,
) {
  return (
    props?.onPress ||
    props?.onPressIn ||
    props?.onPressOut ||
    props?.onPressMove ||
    props?.onLongPress ||
    pressHandlers.has(weakKey)
  );
}

function applyInteractions(
  state: ComponentState,
  result: Record<string, any>,
  inline: Record<string, any> | undefined | null,
  isPressable: boolean | undefined,
) {
  const interactions = state.interactions;
  if (!interactions) return;

  const weakKey = state.ruleEffect;

  if (interactions & INTERACTION_HOVER) {
    result.onHoverIn = getInteractionHandler(
      weakKey,
      "onHoverIn",
      inline?.onHoverIn,
    );
    result.onHoverOut = getInteractionHandler(
      weakKey,
      "onHoverOut",
      inline?.onHoverOut,
    );
  }

  if (interactions & (INTERACTION_ACTIVE | ANSWERS_ACTIVE)) {
    if (
      isPressable ||
      interactions & INTERACTION_ACTIVE ||
      handlesPresses(weakKey, inline)
    ) {
      result.onPress = getInteractionHandler(
        weakKey,
        "onPress",
        inline?.onPress,
      );
    } else if (!inline?.disabled) {
      // Unlike a press, a touch reaches every ancestor, and none of them has to claim it
      result.onTouchStart = getInteractionHandler(
        weakKey,
        "onTouchStart",
        inline?.onTouchStart,
      );
    }
    if (interactions & ANSWERS_ACTIVE && !isPressable) {
      // Even if it handles presses now, as it may have started to during a touch
      for (const type of touchEndHandlers) {
        result[type] = getInteractionHandler(weakKey, type, inline?.[type]);
      }
    }
    // A View ignores these, but a component that is pressable anyway may not pass touch handlers on
    result.onPressIn = getInteractionHandler(
      weakKey,
      "onPressIn",
      inline?.onPressIn,
    );
    result.onPressOut = getInteractionHandler(
      weakKey,
      "onPressOut",
      inline?.onPressOut,
    );
  }

  if (interactions & INTERACTION_FOCUS) {
    result.onBlur = getInteractionHandler(weakKey, "onBlur", inline?.onBlur);
    result.onFocus = getInteractionHandler(
      weakKey,
      "onFocus",
      inline?.onFocus,
    );
  }

  if (interactions & INTERACTION_LAYOUT) {
    result.onLayout = getInteractionHandler(
      weakKey,
      "onLayout",
      inline?.onLayout,
    );
  }
}

// Fast path for single-config components without !important or nativeStyleMapping.
// Shares target-prop merging with deepMergeConfig via mergeInlineTargetStyle();
// keep non-target prop copy semantics in sync with mergeDefinedProps().
export function getSingleConfigStyledProps(
  // Undefined for an element with only an inline style, which has no state
  state: ComponentState | undefined,
  source: string,
  target: string,
  isArrayTarget: boolean,
  left: Record<string, any> | undefined,
  leftStyleOnly: boolean,
  inline: Record<string, any> | undefined | null,
  isPressable?: boolean,
) {
  if (!inline) {
    const result = left ? { ...left } : {};
    if (state?.interactions) {
      applyInteractions(state, result, inline, isPressable);
    }
    return result;
  }

  const skipSource = source !== target;
  const rawRight = inline[target];

  // Zero-copy fast path for unstyled wrapped components without className/style/interactions
  if (
    !left &&
    !state?.interactions &&
    rawRight === undefined &&
    (!skipSource || !(source in inline))
  ) {
    return inline;
  }

  const result: Record<string, any> = {};

  if (left && !(leftStyleOnly && target === "style")) {
    for (const key in left) {
      if (key !== target) {
        result[key] = left[key];
      }
    }
  }

  if (!left || (leftStyleOnly && target === "style")) {
    // left has no keys other than target, so inline keys cannot overwrite computed props
    for (const key in inline) {
      if (key === target || (skipSource && key === source)) continue;
      const value = inline[key];
      if (value !== undefined) {
        result[key] = value;
      }
    }
  } else {
    for (const key in inline) {
      if (key === target || (skipSource && key === source)) continue;
      const value = inline[key];
      if (value === undefined) continue;
      if (
        key in result &&
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
      ) {
        for (const _ in value) {
          result[key] = value;
          break;
        }
        continue;
      }
      result[key] = value;
    }
  }

  const leftHasTarget = left !== undefined && target in left;
  const leftValue = leftHasTarget ? left[target] : undefined;

  if (rawRight === undefined) {
    if (leftHasTarget) {
      result[target] = leftValue;
    }
  } else {
    const merged = mergeInlineTargetStyle(
      leftHasTarget,
      leftValue,
      rawRight,
      isArrayTarget,
    );
    if (merged !== undefined) {
      result[target] = merged;
    }
  }

  if (state?.interactions) {
    applyInteractions(state, result, inline, isPressable);
  }

  return result;
}

export function getStyledProps(
  state: ComponentState,
  inline: Record<string, any> | undefined | null,
  adaptProps?: (
    props: Record<string, any> | undefined,
  ) => Record<string, any> | undefined,
  /** A Pressable reports its own press, even without press props */
  isPressable?: boolean,
) {
  // Unsubscribed: the component subscribes once the render commits
  const styledProps = state.stylesObs?.get();

  const configs = state.configs;
  if (configs.length === 1 && !adaptProps && !styledProps?.important) {
    const config = configs[0]!;
    if ((!config.nativeStyleMapping || !styledProps?.normal) && config.target) {
      if (typeof config.target === "string") {
        return getSingleConfigStyledProps(
          state,
          config.source,
          config.target,
          false,
          styledProps?.normal,
          Boolean(styledProps?.normalStyleOnly),
          inline,
          isPressable,
        );
      }
      if (
        Array.isArray(config.target) &&
        config.target.length === 1 &&
        config.target[0]
      ) {
        return getSingleConfigStyledProps(
          state,
          config.source,
          config.target[0],
          true,
          styledProps?.normal,
          Boolean(styledProps?.normalStyleOnly),
          inline,
          isPressable,
        );
      }
    }
  }

  let result: Record<string, any> | undefined;

  // Each config merges a complete props object. Preserve its full target path
  // before the next config merges unrelated inline props over that object.
  const computedTargets: { path: string[]; value: unknown }[] = [];
  const consumedSources: string[] = [];

  for (let i = 0; i < configs.length; i++) {
    const config = configs[i]!;
    const normalProps = adaptProps
      ? adaptProps(styledProps?.normal)
      : styledProps?.normal;
    result = deepMergeConfig(
      config,
      nativeStyleMapping(config, normalProps),
      inline,
      true,
    );

    if (styledProps?.important) {
      const importantProps = adaptProps
        ? adaptProps(styledProps.important)
        : styledProps.important;
      result = deepMergeConfig(
        config,
        result,
        nativeStyleMapping(config, importantProps),
      );
    }

    if (result && config.target) {
      const path = Array.isArray(config.target)
        ? config.target
        : [config.target];
      let target = result;
      for (let j = 0; j < path.length - 1; j++) target = target?.[path[j]!];
      const key = path[path.length - 1];
      if (target && key && key in target) {
        computedTargets.push({ path, value: target[key] });
      }
    }

    // Track consumed className sources for cleanup
    if (config.source !== config.target) {
      consumedSources.push(config.source);
    }
  }

  if (state.interactions) {
    result ??= {};
    applyInteractions(state, result, inline, isPressable);
  }

  // Restore correctly-merged target props that may have been overwritten
  // by later config iterations' Object.assign({}, left, right)
  if (result) {
    for (let i = 0; i < computedTargets.length; i++) {
      const { path, value } = computedTargets[i]!;
      let target = result;
      for (let j = 0; j < path.length - 1; j++) {
        const key = path[j]!;
        const existing = target[key];
        target = target[key] = Array.isArray(existing)
          ? [...existing]
          : { ...existing };
      }
      target[path[path.length - 1]!] = value;
    }
    for (let i = 0; i < consumedSources.length; i++) {
      delete result[consumedSources[i]!];
    }
  }

  return result;
}

/**
 * Merges two prop objects, skipping keys from `right` whose value is `undefined`,
 * or an empty plain object when `left` already defines that key.
 *
 * `Object.assign({}, left, right)` copies all enumerable own properties from `right`,
 * including those with value `undefined` or `{}`. When a component passes
 * `style={undefined}` or `contentContainerStyle={{}}`, the computed NativeWind
 * style from `left` gets overwritten. This function prevents that while still
 * preserving non-target empty object props (e.g., `accessibilityState={{}}`) when
 * `left` has no computed value for that key.
 *
 * Empty object detection uses inline `for...in` instead of a separate function or
 * `Object.keys().length` — avoids both function call overhead and intermediate array
 * allocation on a hot path (called per-prop per-render). Consistent with how the
 * `["style"]` target path handles this via `filterCssVariables({})` returning `undefined`.
 *
 * @param left - The computed NativeWind props (className-derived styles)
 * @param right - The inline props from the component (guaranteed non-null by caller; may contain undefined values)
 * @returns A new object with all properties from `left`, overridden only by meaningful values from `right`
 */
function mergeDefinedProps(
  left: Record<string, any> | undefined,
  right: Record<string, any>,
) {
  const result = left ? { ...left } : {};
  for (const key in right) {
    const value = right[key];
    if (value === undefined) continue;
    // Plain object overwriting a computed prop from `left`: assign only if non-empty.
    // An empty style object (e.g., contentContainerStyle={{}}) has no properties to
    // apply and should not overwrite computed className styles. Empty objects on keys
    // not present in `left` (e.g., accessibilityState={{}}) are preserved.
    if (
      left !== undefined &&
      key in left &&
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value)
    ) {
      for (const _ in value) {
        result[key] = value;
        break;
      }
      continue;
    }
    result[key] = value;
  }
  return result;
}

type StyleCallback = (state: unknown) => unknown;

function isStyleCallback(value: unknown): value is StyleCallback {
  return typeof value === "function";
}

// Pressable calls a function style with its pressed state, so a merge keeps a callback a callback
function composeStyleCallback(left: unknown, right: unknown): StyleCallback {
  return (state) => [
    isStyleCallback(left) ? left(state) : left,
    isStyleCallback(right) ? right(state) : right,
  ];
}

// A callback's keys are only known once Pressable has called it
function layerImportant(under: unknown, important: unknown): unknown {
  return isStyleCallback(under)
    ? (state: unknown) => layerImportant(under(state), important)
    : [
        withoutOverriddenEdges(
          under,
          important,
          leftIsAlwaysStart(),
        ),
        important,
      ];
}

// Shared inline target-prop merge used by both getSingleConfigStyledProps() and deepMergeConfig().
function mergeInlineTargetStyle(
  leftHasTarget: boolean,
  leftValue: unknown,
  rawRight: unknown,
  isArrayTarget: boolean,
): unknown {
  const rightValue = filterCssVariables(rawRight);
  if (rightValue === undefined || (isArrayTarget && rightValue === null)) {
    return leftHasTarget ? leftValue : undefined;
  }
  if (!leftHasTarget) {
    return rightValue;
  }
  if (isStyleCallback(leftValue) || isStyleCallback(rightValue)) {
    return composeStyleCallback(leftValue, rightValue);
  }
  if (
    isArrayTarget &&
    typeof leftValue === "object" &&
    leftValue !== null &&
    !Array.isArray(leftValue) &&
    typeof rightValue === "object" &&
    rightValue !== null &&
    !Array.isArray(rightValue) &&
    !hasNonOverlappingProperties(leftValue, rightValue)
  ) {
    return rightValue;
  }
  return [leftValue, rightValue];
}

// General multi-config / !important merge path.
// Shares inline target-prop merging with getSingleConfigStyledProps() via mergeInlineTargetStyle();
// keep non-target prop copy semantics in mergeDefinedProps() in sync with getSingleConfigStyledProps().
function deepMergeConfig(
  config: Config,
  left: Record<string, any> | undefined,
  right: Record<string, any> | undefined | null,
  rightIsInline = false,
) {
  if (!right) {
    return { ...left };
  }

  // Handle style merging to support both className and inline style props
  let result: Record<string, any>;
  if (config.target) {
    if (
      Array.isArray(config.target) &&
      config.target.length === 1 &&
      config.target[0] === "style"
    ) {
      // Special handling for style target when we have inline styles
      result = mergeDefinedProps(left, right);

      // Handle null/undefined inline styles
      if (right?.style === null || right?.style === undefined) {
        if (left?.style) {
          result.style = left.style;
        }
      } else if (!rightIsInline && right?.style) {
        // Merging non-inline styles (e.g., important styles)
        if (left?.style) {
          if (isStyleCallback(left.style)) {
            result.style = layerImportant(left.style, right.style);
          } else if (
            typeof left.style === "object" &&
            !Array.isArray(left.style) &&
            typeof right.style === "object" &&
            !hasNonOverlappingProperties(left.style, right.style)
          ) {
            // All left properties are overridden by right
            result.style = right.style;
          } else {
            // Layered rather than flattened: a copy would merge an inline animated style's handle into a plain object
            // React Native would let a narrower key underneath beat an !important one, so those are left out
            const under = withoutOverriddenEdges(
              left.style,
              right.style,
              leftIsAlwaysStart(),
            );
            result.style = Array.isArray(under)
              ? [...under, right.style]
              : [under, right.style];
          }
        }
      }
    } else {
      result = mergeDefinedProps(left, right);
    }
  } else {
    result = mergeDefinedProps(left, right);
  }

  if (
    right &&
    rightIsInline &&
    config.source in right &&
    config.target !== config.source
  ) {
    delete result[config.source];
  }

  /**
   *  If target is a path, deep merge until we get to the last key
   */
  if (Array.isArray(config.target)) {
    if (config.target.length > 1) {
      const key = config.target[0]!;
      result[key] = deepMergeConfig(
        { source: config.source, target: config.target.slice(1) },
        left?.[key],
        right?.[key],
        rightIsInline,
      );
    }

    // For length-1 array targets (e.g. ["contentContainerStyle"]), the loop
    // above runs 0 iterations. Merge the target prop so inline styles don't
    // silently overwrite className-computed styles (same as string target path).
    const finalKey = config.target[config.target.length - 1];
    if (config.target.length === 1 && finalKey && rightIsInline) {
      const leftHasTarget = Boolean(left && finalKey in left);
      const rawRight = right?.[finalKey];
      if (rawRight === undefined) {
        if (leftHasTarget) {
          result[finalKey] = left![finalKey];
        } else {
          delete result[finalKey];
        }
      } else {
        const merged = mergeInlineTargetStyle(
          leftHasTarget,
          leftHasTarget ? left![finalKey] : undefined,
          rawRight,
          true,
        );
        if (merged !== undefined) {
          result[finalKey] = merged;
        } else {
          delete result[finalKey];
        }
      }
    } else if (
      config.target.length === 1 &&
      finalKey &&
      finalKey !== "style" &&
      left?.[finalKey] !== undefined &&
      right[finalKey] !== undefined
    ) {
      // An !important value layers over the class's and the inline value rather than replacing both
      result[finalKey] = layerImportant(left[finalKey], right[finalKey]);
    }

    return result;
  }

  const target = config.target;

  if (target === undefined || target === false) {
    return result;
  }

  const rawRight = right?.[target];
  const leftHasTarget = Boolean(left && target in left);

  if (rightIsInline) {
    if (rawRight === undefined) {
      if (target in right) {
        // An inline undefined leaves the class's value and never reaches the component itself
        if (leftHasTarget) {
          result[target] = left![target];
        } else {
          delete result[target];
        }
      }
    } else {
      const merged = mergeInlineTargetStyle(
        leftHasTarget,
        leftHasTarget ? left![target] : undefined,
        rawRight,
        false,
      );
      if (merged !== undefined) {
        result[target] = merged;
      } else {
        delete result[target];
      }
    }
  } else if (rawRight !== undefined) {
    if (leftHasTarget) {
      result[target] = layerImportant(left![target], rawRight);
    } else {
      result[target] = rawRight;
    }
  }

  return result;
}

function nativeStyleMapping(
  config: Config,
  props: Record<string, any> | undefined,
) {
  if (!props) {
    return props;
  }
  if (!config.nativeStyleMapping) {
    if (config.target === false) delete props.style;
    return props;
  }

  let source: Record<string, any> | undefined;

  if (typeof config.target === "string") {
    source = props[config.target];
  } else if (config.target === false) {
    source = props["style"];
  } else {
    const tokens = [...config.target];
    const lastToken = tokens.pop()!;

    source = props;
    for (const token of tokens) {
      source = source[token];
      if (!source) {
        return props;
      }
    }

    source = source[lastToken];
  }

  if (!source) {
    return props;
  }

  for (const [key, path] of Object.entries(config.nativeStyleMapping)) {
    const styleValue = source[key];

    delete source[key];

    if (styleValue === undefined) {
      continue;
    }

    let target = props;
    const tokens = path.split(".");
    const lastToken = tokens.pop();
    for (const token of tokens) {
      target[token] ??= {};
      target = target[token];
    }

    target[lastToken!] = styleValue;
  }

  if (config.target === false) delete props.style;
  return props;
}
