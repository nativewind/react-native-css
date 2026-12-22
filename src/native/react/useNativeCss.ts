/* eslint-disable */
import {
  createElement,
  Fragment,
  useContext,
  useLayoutEffect,
  useState,
  type ComponentType,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";

import { VariableContext } from "react-native-css/native-internal";

import type { StyledConfiguration } from "../../runtime.types";
import { testGuards, type RenderGuard } from "../conditions/guards";
import {
  cleanupEffect,
  ContainerContext,
  EMPTY_READS,
  isObserved,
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
};

function shallowCopyState(state: ComponentState): ComponentState {
  return { ...state };
}

interface RuleEffectImpl extends Effect {
  committed: ComponentState;
  /** The state React was last given, which is newer than `committed` while an update is queued */
  latest: ComponentState;
  setState: Dispatch<SetStateAction<ComponentState>>;
}

function RuleEffectImpl(this: RuleEffectImpl) {
  this.observers = undefined;
  this._reads = undefined;
  this.committed = undefined!;
  this.latest = undefined!;
  this.setState = undefined!;
}

RuleEffectImpl.prototype.run = function run(this: RuleEffectImpl) {
  // Not an updater: React computes one eagerly from its last rendered state, which a render it discards still writes
  const next = updateRules(this.committed);
  // Going back to the committed state still has to replace an update that is queued
  if (next !== this.latest) {
    this.latest = next;
    // The queued state can depend on more than the committed one, so follow what it read until the commit does
    observeReads(this, next.ruleReads);
    this.setState(next);
  }
};

interface StyleEffectImpl extends Effect {
  setState: Dispatch<SetStateAction<ComponentState>>;
}

function StyleEffectImpl(this: StyleEffectImpl) {
  this.setState = undefined!;
}

StyleEffectImpl.prototype.run = function run(this: StyleEffectImpl) {
  this.setState(shallowCopyState);
};

const defaultConfigs: Config[] = [{ source: "className", target: "style" }];

/**
 * useNativeCss is the native implementation of the useCssElement hook.
 */
export function useNativeCss(
  type: ComponentType<any>,
  originalProps: Record<string, any> | undefined | null,
  configs: Config[] = defaultConfigs,
) {
  const inheritedVariables = useContext(VariableContext);
  const inheritedContainers = useContext(ContainerContext);

  let isInitialRender = false;
  const stateTuple = useState((): ComponentState => {
    isInitialRender = true;
    const ruleEffect: RuleEffectImpl = new (RuleEffectImpl as any)();
    const styleEffect: StyleEffectImpl = new (StyleEffectImpl as any)();

    const initialState = updateRules(
      {
        ruleEffect,
        ruleReads: EMPTY_READS,
        styleEffect,
        configs,
        inheritedContainers,
        inheritedVariables,
        pressable: type === View ? false : undefined,
      },
      originalProps,
      inheritedVariables,
      inheritedContainers,
      false,
      false,
    );
    ruleEffect.committed = initialState;
    ruleEffect.latest = initialState;
    return initialState;
  });
  const state = stateTuple[0];
  const setState = stateTuple[1];

  if (isInitialRender) {
    (state.ruleEffect as RuleEffectImpl).setState = setState;
    (state.styleEffect as StyleEffectImpl).setState = setState;
  }

  // React may discard a render, so a render subscribes nothing and one layout effect
  // subscribes both ruleEffect and styleEffect when a render commits.
  let readVersion: number | undefined;
  const { ruleEffect, ruleReads, styleEffect, stylesObs } = state;

  useLayoutEffect(() => {
    (ruleEffect as RuleEffectImpl).committed = state;
    (ruleEffect as RuleEffectImpl).latest = state;
    if (
      ruleReads.length > 0 &&
      observeReads(ruleEffect, ruleReads) === "moved"
    ) {
      ruleEffect.run();
    }
    if (stylesObs) {
      // React replays the latest render's effect (StrictMode, a re-shown <Activity>), so readVersion is what it showed
      stylesObs.get(styleEffect);
      if (stylesObs.version !== readVersion) {
        styleEffect.run();
      }
    }
    if (ruleReads.length === 0 && !stylesObs) {
      return;
    }
    return () => {
      cleanupEffect(ruleEffect);
      stylesObs?.unsubscribe(styleEffect);
    };
  }, [ruleReads, stylesObs]);

  // Check if our derived state has changed (e.g the className prop).
  // Skip on the initial mount render and on the immediate retry render after
  // updateRules() when props and contexts are identical to what updateRules
  // just evaluated.
  const canSkipGuards =
    isInitialRender ||
    (state.stylesObs !== undefined &&
      !isObserved(state.stylesObs) &&
      originalProps === state.currentProps &&
      inheritedVariables === state.inheritedVariables &&
      inheritedContainers === state.inheritedContainers);

  if (
    !canSkipGuards &&
    testGuards(state, originalProps, inheritedVariables, inheritedContainers)
  ) {
    /**
     * Get the new state
     * Note, this might result in the same styles, but the guards will now be different
     */
    setState(
      updateRules(
        state,
        originalProps,
        inheritedVariables,
        inheritedContainers,
        true,
      ),
    );

    // We can bail on rendering as the result of this render will be discarded
    return createElement(Fragment);
  }

  let props = getStyledProps(
    state,
    originalProps,
    type === Image ? adaptImageProps : undefined,
  );
  readVersion = stylesObs?.version;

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

// Refused by name, since a primitive would otherwise fail inside the WeakMap with a message naming neither styled() nor the argument
export function mappingToConfig(mapping: StyledConfiguration<any>): Config[] {
  if (typeof mapping !== "object" || mapping === null) {
    throw new Error(
      `styled(): mapping must be an object, received ${mapping === null ? "null" : typeof mapping}`,
    );
  }

  return configForMapping(mapping);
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
