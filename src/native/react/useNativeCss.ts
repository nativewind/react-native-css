/* eslint-disable */
import {
  createElement,
  use,
  useLayoutEffect,
  useState,
  type ComponentType,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";

import { VariableContext } from "react-native-css/native-internal";

import type { StyledConfiguration } from "../../runtime.types";
import {
  hasSpecialStyleEntry,
  testGuards,
  type RenderGuard,
} from "../conditions/guards";
import {
  cleanupEffect,
  ContainerContext,
  EMPTY_READS,
  observeReads,
  weakFamily,
  type ContainerContextValue,
  type Effect,
  type RenderReads,
  type VariableContextValue,
} from "../reactivity";
import { animatedComponentFamily } from "../reanimated";
import { getStyledProps, stylesFamily } from "../styles";
import { updateRules } from "./rules";

export type Config = {
  source: string;
  target: string[] | string | false;
  nativeStyleMapping?: Record<string, string> | undefined;
};

export const INTERACTION_HOVER = 1;
export const INTERACTION_ACTIVE = 2;
export const INTERACTION_FOCUS = 4;
export const INTERACTION_LAYOUT = 8;

const defaultConfigs: Config[] = [{ source: "className", target: "style" }];
const UNSTYLED_DEPS: readonly unknown[] = [null];

function noopLayoutEffect() {}

export type ComponentState = {
  /** The source/target for classNames */
  configs: Config[];

  /** Reactive tracking */
  ruleEffect: Effect;
  /** What the rule pass that produced this state read, for the commit to observe */
  ruleReads: RenderReads;
  styleEffect: Effect;

  /** The components props */
  currentProps?: Record<string, any> | undefined | null;

  /** An observable of the normal/important props */
  stylesObs?: ReturnType<typeof stylesFamily>;
  guards?: RenderGuard[] | undefined;

  /** Scalar guard fields for single-config shallow-target elements (avoids allocating guard arrays) */
  fastSource?: string | undefined;
  fastSourceValue?: any;
  fastStyleTarget?: string | undefined;

  variables?: VariableContextValue;
  containers?: ContainerContextValue;

  inheritedVariables: VariableContextValue;
  inheritedContainers: ContainerContextValue;

  animated?: boolean;
  pressable?: undefined | boolean;
  interactions?: number;
  /** True when this state was produced from a cached StaticClassPlan */
  isPlanState?: boolean | undefined;

  /** Cached layout effect callback & deps tuple owned by this exact state identity */
  _effectOwner?: ComponentState | undefined;
  _effectFn?: (() => (() => void) | void) | undefined;
  _effectDeps?: [ComponentState] | undefined;
  /** Last stylesObs.version observed while rendering this state */
  _readVersion?: number | undefined;
};

interface ControllerHolder {
  _c: CssControllerInternal | null;
}

const UNSTYLED_HOLDER: ControllerHolder = { _c: null };

interface CssControllerInternal extends ControllerHolder {
  _c: CssControllerInternal;
  committed: ComponentState | undefined;
  dispatch: Dispatch<SetStateAction<ControllerHolder>>;
  ruleEffect: Effect;
  styleEffect: Effect;
  pendingFromCommitted: ComponentState | undefined;
  pendingRuleState: ComponentState | undefined;
  forceRender(): void;
}

function CssController(this: CssControllerInternal) {
  this._c = this;
  this.committed = undefined;
  this.dispatch = undefined!;
  this.pendingFromCommitted = undefined;
  this.pendingRuleState = undefined;

  const controller = this;
  const ruleEffect: Effect = {
    observers: undefined,
    _reads: undefined,
    run: () => {
      // Not an updater: React computes one eagerly from its last rendered state, which a render it discards still writes
      const committed = controller.committed;
      if (committed === undefined) return;
      const next = updateRules(committed);
      if (next !== committed) {
        controller.pendingFromCommitted = committed;
        controller.pendingRuleState = next;
        controller.dispatch({ _c: controller });
      }
    },
  };

  this.ruleEffect = ruleEffect;
  this.styleEffect = {
    run: () => {
      controller.dispatch({ _c: controller });
    },
  };
}

CssController.prototype.forceRender = function forceRender(
  this: CssControllerInternal,
): void {
  this.dispatch({ _c: this });
};

function createController(): CssControllerInternal {
  return new (CssController as any)();
}

/**
 * Single toggling closure serving as both the layout effect setup and its
 * cleanup function — halves effect closure allocations per mounted view while
 * remaining safe under StrictMode double-effects and <Activity> replays.
 */
function createStateCommitEffect(
  controller: CssControllerInternal,
  state: ComponentState,
): () => (() => void) | void {
  let mounted = false;

  function effectToggle(): (() => void) | void {
    const ruleEffect = state.ruleEffect;
    const ruleReads = state.ruleReads;
    const styleEffect = state.styleEffect;
    const stylesObs = state.stylesObs;

    if (!mounted) {
      controller.committed = state;
      if (controller.pendingRuleState === state) {
        controller.pendingFromCommitted = undefined;
        controller.pendingRuleState = undefined;
      }

      if (
        ruleReads.length > 0 &&
        observeReads(ruleEffect, ruleReads) === "moved"
      ) {
        ruleEffect.run();
      } else if (ruleReads.length === 0 && ruleEffect._reads !== undefined) {
        cleanupEffect(ruleEffect);
      }

      if (stylesObs) {
        // React replays the latest render's effect (StrictMode, a re-shown <Activity>), so _readVersion is what it showed
        stylesObs.get(styleEffect);
        if (stylesObs.version !== state._readVersion) {
          styleEffect.run();
        }
      }

      if (ruleReads.length === 0 && !stylesObs) {
        return;
      }

      mounted = true;
      return effectToggle;
    }

    mounted = false;
    cleanupEffect(ruleEffect);
    stylesObs?.unsubscribe(styleEffect);
  }

  return effectToggle;
}

function stripSourceProp(
  props: Record<string, any>,
  source: string,
): Record<string, any> {
  const result: Record<string, any> = {};
  for (const key in props) {
    if (key === source) continue;
    const value = props[key];
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * useNativeCss is the native implementation of the useCssElement hook.
 */
export function useNativeCss(
  type: ComponentType<any>,
  originalProps: Record<string, any> | undefined | null,
  configs: Config[] = defaultConfigs,
) {
  // Detect unstyled single-config default views up front so mount allocates
  // zero controller/state/effect objects on unstyled views and zero wrapper
  // objects on styled views.
  let isUnstyled = false;
  let unstyledSource: string | undefined;
  if (configs.length === 1) {
    const config = configs[0]!;
    const target = config.target;
    if (
      target === "style" ||
      (Array.isArray(target) && target.length === 1 && target[0] === "style")
    ) {
      const source = originalProps?.[config.source];
      if (
        (source === undefined || source === "") &&
        originalProps?.style === undefined
      ) {
        isUnstyled = true;
        unstyledSource = config.source;
      }
    }
  }

  const holderHook = useState<ControllerHolder>(
    isUnstyled ? UNSTYLED_HOLDER : createController,
  );
  const holder = holderHook[0];
  let controller = holder._c;

  // Unstyled fast path: keep identical hook count (useState + useLayoutEffect)
  // while skipping context reads, controller/state/effect allocations, and cleanup.
  if (controller === null && isUnstyled) {
    useLayoutEffect(noopLayoutEffect, UNSTYLED_DEPS);
    if (type === View && originalProps?.onPress) {
      type = Pressable;
    }
    if (
      !originalProps ||
      (unstyledSource !== "style" && !(unstyledSource! in originalProps))
    ) {
      return createElement(type, originalProps);
    }
    return createElement(type, stripSourceProp(originalProps, unstyledSource!));
  }

  // React 19 `use(Context)` is allowed after early returns (unlike `useContext`),
  // so unstyled views skip both context reads without violating Rules of Hooks.
  const inheritedVariables = use(VariableContext);
  const inheritedContainers = use(ContainerContext);

  let upgradedFromUnstyled = false;
  if (controller === null) {
    // Rare transition: component mounted unstyled and later gained className or style
    controller = createController();
    controller.dispatch = holderHook[1];
    holderHook[1](controller);
    upgradedFromUnstyled = true;
  } else if (controller.dispatch === undefined) {
    controller.dispatch = holderHook[1];
  }

  const committed = controller.committed;
  let state: ComponentState;

  if (committed === undefined) {
    // Initial render (or retry of a discarded initial render; in dev, preserve
    // isRerender if the component previously rendered through the unstyled fast path)
    const wasUnstyled =
      process.env.NODE_ENV !== "production" && upgradedFromUnstyled;
    state = updateRules(
      {
        ruleEffect: controller.ruleEffect,
        ruleReads: EMPTY_READS,
        styleEffect: controller.styleEffect,
        configs,
        inheritedContainers,
        inheritedVariables,
        animated: wasUnstyled ? false : undefined,
        pressable: wasUnstyled || type === View ? false : undefined,
      },
      originalProps,
      inheritedVariables,
      inheritedContainers,
      false,
      wasUnstyled,
    );
  } else {
    // Reuse pendingRuleState if an external observable already computed it for this committed state
    const baseState =
      controller.pendingFromCommitted === committed &&
      controller.pendingRuleState !== undefined
        ? controller.pendingRuleState
        : committed;

    // Fast inline guard check for single-config scalar-guard elements
    let needsUpdate = false;
    if (baseState.fastSource !== undefined) {
      if (originalProps?.[baseState.fastSource] !== baseState.fastSourceValue) {
        needsUpdate = true;
      } else if (
        baseState.fastStyleTarget !== undefined &&
        hasSpecialStyleEntry(originalProps?.[baseState.fastStyleTarget])
      ) {
        needsUpdate = true;
      } else if (
        baseState.stylesObs !== undefined &&
        inheritedVariables !== baseState.inheritedVariables
      ) {
        needsUpdate = testGuards(
          baseState,
          originalProps,
          inheritedVariables,
          inheritedContainers,
        );
      }
    } else {
      needsUpdate = testGuards(
        baseState,
        originalProps,
        inheritedVariables,
        inheritedContainers,
      );
    }

    if (needsUpdate) {
      // Single-pass pure derived state: compute nextState and render immediately
      // instead of calling setState() during render and returning <Fragment />.
      state = updateRules(
        baseState,
        originalProps,
        inheritedVariables,
        inheritedContainers,
        true,
      );
    } else {
      state = baseState;
    }
  }

  let effectFn: () => (() => void) | void;
  let effectDeps: [ComponentState];
  if (state._effectOwner === state) {
    effectFn = state._effectFn!;
    effectDeps = state._effectDeps!;
  } else {
    effectFn = createStateCommitEffect(controller, state);
    effectDeps = [state];
    state._effectOwner = state;
    state._effectFn = effectFn;
    state._effectDeps = effectDeps;
  }

  useLayoutEffect(effectFn, effectDeps);

  let props = getStyledProps(
    state,
    originalProps,
    type === Image ? adaptImageProps : undefined,
  );
  state._readVersion = state.stylesObs?.version;

  if (type === View && props?.onPress) {
    type = Pressable;
  }

  if (state.animated) {
    type = animatedComponentFamily(type);
  }

  if (state.variables) {
    props = {
      value: state.variables,
      children: createElement(type, props),
    };
    type = VariableContext.Provider;
  }

  if (state.containers) {
    // Publish a new props snapshot even when this component's own rules did not
    // change. Descendants can depend on an ancestor attribute through a group.
    const weakKey = state.ruleEffect;
    const containers = Object.fromEntries(
      Object.entries(state.containers).map(([name, container]) => [
        name,
        container.key === weakKey
          ? { key: container.key, props: originalProps }
          : (inheritedContainers[name] ?? container),
      ]),
    );
    props = {
      value: containers,
      children: createElement(type, props),
    };
    type = ContainerContext.Provider;
  }

  return createElement(type, props);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((segment) => typeof segment === "string")
  );
}

// Returns undefined for anything but a plain object of `true` or string entries
function toNativeStyleMapping(
  mapping: unknown,
): Record<string, string> | undefined {
  // Also refuses null, arrays and boxed primitives, but keeps null-prototype objects
  if (Object.prototype.toString.call(mapping) !== "[object Object]") {
    return;
  }

  const result: Record<string, string> = {};
  for (const [property, path] of Object.entries(mapping as object)) {
    if (path === true) {
      result[property] = property;
    } else if (typeof path === "string") {
      result[property] = path;
    } else if (path !== undefined) {
      return;
    }
  }
  return result;
}

function invalidMapping(key: string, value: unknown): never {
  let shown: string;
  try {
    shown = String(value);
  } catch {
    // A null-prototype object has no toString
    shown = Object.prototype.toString.call(value);
  }
  throw new Error(`styled(): Invalid mapping for ${key}: ${shown}`);
}

// Derived once per mapping, since the resolved-style cache keys on the config array's identity
const configForMapping = weakFamily(function (
  mapping: StyledConfiguration<any>,
): Config[] {
  return Object.entries(mapping).flatMap(([key, value]): Config => {
    if (value === true) {
      return {
        source: key,
        target: key,
      };
    } else if (value === false) {
      return { source: key, target: false };
    } else if (typeof value === "string") {
      return { source: key, target: value.split(".") };
    } else if (isStringArray(value)) {
      return { source: key, target: value };
    } else if (typeof value === "object" && value !== null) {
      // Keep the declared deprecated alias working. The current spelling wins
      // when both are provided, including an intentionally empty or invalid mapping.
      const mapping =
        value.nativeStyleMapping !== undefined
          ? value.nativeStyleMapping
          : value.nativeStyleToProp;
      const nativeStyleMapping =
        mapping === undefined
          ? undefined
          : (toNativeStyleMapping(mapping) ?? invalidMapping(key, value));

      if ("target" in value) {
        if (value.target === false) {
          return { source: key, target: false, nativeStyleMapping };
        } else if (typeof value.target === "string") {
          const target = value.target.split(".");

          if (target.length === 1) {
            return { source: key, target: target[0]!, nativeStyleMapping };
          } else {
            return { source: key, target, nativeStyleMapping };
          }
        } else if (isStringArray(value.target)) {
          return { source: key, target: value.target, nativeStyleMapping };
        }
      }
    }

    return invalidMapping(key, value);
  });
});

// 2-slot cache covers alternating built-in components (e.g. View + Text) without WeakMap lookups
let lastMap0: StyledConfiguration<any> | undefined;
let lastCfg0: Config[] | undefined;
let lastMap1: StyledConfiguration<any> | undefined;
let lastCfg1: Config[] | undefined;

// Refused by name, since a primitive would otherwise fail inside the WeakMap with a message naming neither styled() nor the argument
export function mappingToConfig(mapping: StyledConfiguration<any>): Config[] {
  if (mapping === lastMap0 && lastCfg0 !== undefined) return lastCfg0;
  if (mapping === lastMap1 && lastCfg1 !== undefined) return lastCfg1;
  if (typeof mapping !== "object" || mapping === null) {
    throw new Error(
      `styled(): mapping must be an object, received ${mapping === null ? "null" : typeof mapping}`,
    );
  }

  const configs = configForMapping(mapping);
  lastMap1 = lastMap0;
  lastCfg1 = lastCfg0;
  lastMap0 = mapping;
  lastCfg0 = configs;
  return configs;
}

// Apply native Image fitting before normal, inline, and important props merge.
// The compiler's contentFit mapping remains available to Expo Image adapters.
function adaptImageProps(props: Record<string, any> | undefined) {
  if (!props || !("contentFit" in props)) return props;
  const { contentFit, style, ...rest } = props;
  return {
    ...rest,
    style: { ...StyleSheet.flatten(style), objectFit: contentFit },
  };
}
