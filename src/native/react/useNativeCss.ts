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
import { isDeepEqual } from "../../utilities/equality";
import { KEEPS_PROVIDER } from "../../utilities/keep-provider";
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
  readsAreCurrent,
  weakFamily,
  type ContainerContextValue,
  type ContainerRegistration,
  type Effect,
  type RenderReads,
  type VariableContextValue,
} from "../reactivity";
import { animatedComponentFamily } from "../reanimated";
import {
  getSingleConfigStyledProps,
  getStyledProps,
  stylesFamily,
} from "../styles";
import { useRemountWarning } from "./remount-warnings";
import { updateRules } from "./rules";
import { evictOldest, MAX_PLAN_CACHE } from "./static-plan";

export type Config = {
  source: string;
  target: string[] | string | false;
  nativeStyleMapping?: Record<string, string> | undefined;
  /** Always render the variable provider, as adding it later remounts the children */
  keepsProvider?: boolean;
};

export const INTERACTION_HOVER = 1;
export const INTERACTION_ACTIVE = 2;
export const INTERACTION_FOCUS = 4;
export const INTERACTION_LAYOUT = 8;
/** Not an interaction: an inline direction made this element a variable provider. Kept here as every render already reads these */
export const PROVIDES_DIRECTION = 16;
/** Not an interaction: a class of its own needs this element's presses */
export const TAKES_PRESSES = 32;
/**
 * Not an interaction: this became a Pressable as a container. It has to be one from the start, as becoming one later
 * re-mounts what's inside, but takes no presses until something inside turns out to need them
 */
export const PRESSABLE_FOR_CONTENT = 64;

const defaultConfigs: Config[] = [
  { source: "className", target: "style", keepsProvider: false },
];
const UNSTYLED_DEPS: readonly unknown[] = [null, undefined];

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
  /** The names this element is a container for. Empty while its container rules don't match */
  containers?: string[];

  inheritedVariables: VariableContextValue;
  inheritedContainers: ContainerContextValue;

  animated?: boolean;
  pressable?: undefined | boolean;
  interactions?: number;
  /** True when this state was produced from a cached StaticClassPlan */
  isPlanState?: boolean | undefined;
};

interface ControllerHolder {
  _c: CssController | null;
  /**
   * What a rule change derived, for the render that processes this update to show. React holds it
   * rather than the controller, so an urgent render can't show what a suspended transition queued
   */
  pending?: ComponentState | undefined;
  /** The controller's `commits` when `pending` was derived. It is out of date once that has moved */
  pendingAt?: number | undefined;
}

const UNSTYLED_HOLDER: ControllerHolder = { _c: null };

/**
 * One element's reactive state, which is also its rule effect.
 *
 * Besides `dispatch`, which never changes, a render may write only caches: `rendered`, the commit effect made for
 * it, and clearing a `pending` that can't be used again. React can discard any render, so reusing one must first
 * check everything it was derived from.
 * `committed`, `commits` and `latest` say what React shows or was given, so a render must never write them
 */
interface CssController extends ControllerHolder, Effect {
  dispatch: Dispatch<SetStateAction<ControllerHolder>>;
  styleEffect: Effect;
  committed: ComponentState | undefined;
  /** How many times `committed` has changed */
  commits: number;
  /** The state React was last given, which is newer than `committed` while an update is queued */
  latest: ComponentState | undefined;
  /** What the last render derived. A hidden <Activity> never runs layout effects, so it never becomes `committed` there */
  rendered: ComponentState | undefined;
  /** The stylesObs.version that render read, and the effect and deps made for it */
  renderedVersion: number | undefined;
  commitEffect: (() => (() => void) | void) | undefined;
  commitDeps: [ComponentState, Presses | undefined] | undefined;
  /** The `presses` that render had, and the ones React shows */
  renderedPresses: Presses | undefined;
  committedPresses: Presses | undefined;
  /** Whether something on screen has needed its presses */
  askedForPresses: boolean;
  /** Whether it was ever on screen without taking presses, which switching on has to undo */
  wasSwitchedOff: boolean;
  /** What this container last handed down, and what that was made from */
  published:
    | {
        names: string[];
        own: ContainerRegistration;
        containers: ContainerContextValue;
      }
    | undefined;
}

function CssController(this: CssController) {
  this._c = this;
  this.observers = undefined;
  this._reads = undefined;
  this.dispatch = undefined!;
  this.styleEffect = new (StyleEffect as any)(this);
  this.committed = undefined;
  this.commits = 0;
  this.latest = undefined;
  this.rendered = undefined;
  this.renderedVersion = undefined;
  this.commitEffect = undefined;
  this.commitDeps = undefined;
  this.renderedPresses = undefined;
  this.committedPresses = undefined;
  this.askedForPresses = false;
  this.wasSwitchedOff = false;
  this.published = undefined;
}

CssController.prototype.run = function run(this: CssController) {
  // Not an updater: React computes one eagerly from its last rendered state, which a render it discards still writes
  const committed = this.committed;
  if (committed === undefined) return;
  const next = updateRules(committed);
  // Going back to the committed state still has to replace an update that is queued
  if (next !== this.latest) {
    this.latest = next;
    // The queued state can depend on more than the committed one, so follow what it read until the commit does
    observeReads(this, next.ruleReads);
    this.dispatch({ _c: this, pending: next, pendingAt: this.commits });
  }
};

CssController.prototype.onAskedForPresses = function onAskedForPresses(
  this: CssController,
) {
  if (this.askedForPresses) return;
  this.askedForPresses = true;
  // No style depends on it, so what was last derived is rendered again. If it's only now going on screen, its commit does this
  if (this.committedPresses === "off") this.dispatch(copyHolder);
};

/**
 * For the classes of a container, whether something inside mostly needed its presses: above 0 if so. Finding out takes
 * a second render, which the next one with those classes, such as the next card in a list, mostly saves by guessing
 */
export const pressGuesses = new Map<string, number>();

function getGuessKey(state: ComponentState): string | undefined {
  const className = state.currentProps?.[state.configs[0]!.source];
  return typeof className === "string" ? className : undefined;
}

function learnPresses(state: ComponentState, asked: boolean) {
  const key = getGuessKey(state);
  if (key === undefined) return;
  const guess = pressGuesses.get(key) ?? 0;
  if (!pressGuesses.has(key) && pressGuesses.size >= MAX_PLAN_CACHE) {
    evictOldest(pressGuesses);
  }
  // Kept within 2, so it follows a change soon, but not a single exception
  pressGuesses.set(
    key,
    asked ? Math.min(guess + 1, 2) : Math.max(guess - 1, -2),
  );
}

/** Whether a container that is a Pressable for what's inside it takes presses. A guess is settled when it commits */
type Presses = "off" | "on" | "guessed";

function getPresses(
  controller: CssController,
  state: ComponentState,
  props: Record<string, any> | undefined | null,
): Presses {
  if (
    controller.askedForPresses ||
    state.interactions! & TAKES_PRESSES ||
    isOwnControl(props)
  ) {
    return "on";
  }
  const key = controller.committed ? undefined : getGuessKey(state);
  return key !== undefined && (pressGuesses.get(key) ?? 0) > 0
    ? "guessed"
    : "off";
}

interface StyleEffect extends Effect {
  _controller: CssController;
}

/** Rerenders, keeping what a queued rule change derived */
function copyHolder(holder: ControllerHolder): ControllerHolder {
  return {
    _c: holder._c,
    pending: holder.pending,
    pendingAt: holder.pendingAt,
  };
}

function StyleEffect(this: StyleEffect, controller: CssController) {
  this._controller = controller;
}

StyleEffect.prototype.run = function run(this: StyleEffect) {
  this._controller.dispatch(copyHolder);
};

function createController(): CssController {
  return new (CssController as any)();
}

/**
 * React may discard a render, so a render subscribes nothing and one layout effect
 * subscribes both ruleEffect and styleEffect when a render commits.
 *
 * readVersion is fixed per effect: a render that reads a newer version gets a new effect, so one
 * React discards can't change what the committed effect compares when React replays it
 * (StrictMode, a re-shown <Activity> or <Suspense>).
 */
function createCommitEffect(
  controller: CssController,
  state: ComponentState,
  readVersion: number | undefined,
  presses: Presses | undefined,
) {
  return () => {
    const { ruleEffect, styleEffect, stylesObs } = state;
    controller.committedPresses = presses;
    if (presses === "off") controller.wasSwitchedOff = true;
    // What's inside has committed by now, so whether it needs the presses is known
    if (presses === "off" || presses === "guessed") {
      const asked = controller.askedForPresses;
      if (controller.committed === undefined) learnPresses(state, asked);
      if (asked === (presses === "off")) controller.dispatch(copyHolder);
    }
    if (controller.committed !== state) {
      controller.committed = state;
      controller.commits++;
    }
    controller.latest = state;
    if (
      state.ruleReads.length > 0 &&
      observeReads(ruleEffect, state.ruleReads) === "moved"
    ) {
      ruleEffect.run();
    }
    if (stylesObs) {
      stylesObs.get(styleEffect);
      if (stylesObs.version !== readVersion) {
        styleEffect.run();
      }
    }
    if (state.ruleReads.length === 0 && !stylesObs) {
      return;
    }
    return () => {
      cleanupEffect(ruleEffect);
      stylesObs?.unsubscribe(styleEffect);
    };
  };
}

/**
 * Whether what the last render derived still holds, though it never committed. Deriving the
 * same state again would publish new variables, which every descendant then derives from.
 *
 * When you make a state depend on something new, always compare it here too, or a render can show stale styles.
 * `configs` is left out on purpose, as a mapping written inline is a new object on every render
 */
function canReuseRendered(
  controller: CssController,
  originalProps: Record<string, any> | undefined | null,
  inheritedVariables: VariableContextValue,
  inheritedContainers: ContainerContextValue,
): boolean {
  const rendered = controller.rendered;
  return (
    rendered !== undefined &&
    rendered !== controller.committed &&
    rendered.inheritedVariables === inheritedVariables &&
    rendered.inheritedContainers === inheritedContainers &&
    readsAreCurrent(rendered.ruleReads) &&
    !testGuards(
      rendered,
      originalProps,
      inheritedVariables,
      inheritedContainers,
    )
  );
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
  // objects on styled views. A plain inline style counts as unstyled, as no
  // rule applies to it; vars() and inline rules don't.
  // The className is tested first, so a styled element stops there.
  const config = configs[0];
  const source = config && originalProps?.[config.source];
  const isUnstyled =
    (source === undefined || source === "") &&
    configs.length === 1 &&
    !config!.keepsProvider &&
    (config!.target === "style" ||
      (Array.isArray(config!.target) &&
        config!.target.length === 1 &&
        config!.target[0] === "style")) &&
    !hasSpecialStyleEntry(originalProps?.style);

  const holderHook = useState<ControllerHolder>(
    isUnstyled ? UNSTYLED_HOLDER : createController,
  );
  const holder = holderHook[0];
  let controller = holder._c;

  // Unstyled fast path: keep identical hook count (useState + useLayoutEffect)
  // while skipping context reads, controller/state/effect allocations, and cleanup.
  if (controller === null && isUnstyled) {
    useLayoutEffect(noopLayoutEffect, UNSTYLED_DEPS);
    const component = type;
    if (type === View && originalProps?.onPress) {
      type = Pressable;
    }
    if (process.env.NODE_ENV !== "production") {
      useRemountWarning(
        configs,
        originalProps,
        undefined,
        component,
        type,
        originalProps,
      );
    }
    if (originalProps?.style !== undefined) {
      // Merged as usual, without any state: there are no computed styles
      return createElement(
        type,
        getSingleConfigStyledProps(
          undefined,
          config!.source,
          "style",
          Array.isArray(config!.target),
          undefined,
          false,
          originalProps,
        ),
      );
    }
    const sourceName = config!.source;
    if (
      !originalProps ||
      sourceName === "style" ||
      !(sourceName in originalProps)
    ) {
      return createElement(type, originalProps);
    }
    return createElement(type, stripSourceProp(originalProps, sourceName));
  }

  // React 19 `use(Context)` is allowed after early returns (unlike `useContext`),
  // so unstyled views skip both context reads without violating Rules of Hooks.
  const inheritedVariables = use(VariableContext);
  const inheritedContainers = use(ContainerContext);

  if (controller === null) {
    // Component mounted unstyled and later gained a className or a special style
    controller = createController();
    controller.dispatch = holderHook[1];
    holderHook[1](controller);
  } else if (controller.dispatch === undefined) {
    controller.dispatch = holderHook[1];
  }

  const committed = controller.committed;
  let state: ComponentState;

  if (
    committed === undefined &&
    canReuseRendered(
      controller,
      originalProps,
      inheritedVariables,
      inheritedContainers,
    )
  ) {
    state = controller.rendered!;
  } else if (committed === undefined) {
    // Initial render, or retry of a discarded initial render
    state = updateRules(
      {
        ruleEffect: controller,
        ruleReads: EMPTY_READS,
        styleEffect: controller.styleEffect,
        configs,
        inheritedContainers,
        inheritedVariables,
        animated: false,
        pressable: false,
      },
      originalProps,
      inheritedVariables,
      inheritedContainers,
      false,
      false,
    );
  } else {
    // Start from the pending state if a rule change already computed it for this committed state
    let baseState = committed;
    if (holder.pending !== undefined) {
      if (holder.pendingAt === controller.commits) {
        baseState = holder.pending;
      } else {
        // `commits` only goes up, so no render can use it again and it would only keep old props alive
        holder.pending = undefined;
      }
    }

    const stale =
      // A hidden element observes nothing, so a rule change can't have reached its state
      (controller._reads === undefined &&
        !readsAreCurrent(baseState.ruleReads)) ||
      testGuards(
        baseState,
        originalProps,
        inheritedVariables,
        inheritedContainers,
      );

    if (
      stale ||
      // What an element publishes is a copy of what it inherited, including variables it doesn't read
      (baseState.variables &&
        inheritedVariables !== baseState.inheritedVariables)
    ) {
      // Single-pass pure derived state: compute nextState and render immediately
      // instead of calling setState() during render and returning <Fragment />.
      state = canReuseRendered(
        controller,
        originalProps,
        inheritedVariables,
        inheritedContainers,
      )
        ? controller.rendered!
        : updateRules(
            baseState,
            originalProps,
            inheritedVariables,
            inheritedContainers,
            true,
            true,
            !stale,
          );
    } else {
      state = baseState;
    }
  }
  let props = getStyledProps(
    state,
    originalProps,
    type === Image ? adaptImageProps : undefined,
  );

  const component = type;
  let presses: Presses | undefined;
  if (type === View && props?.onPress) {
    type = Pressable;
    if (state.interactions! & PRESSABLE_FOR_CONTENT) {
      presses = getPresses(controller, state, originalProps);
      if (presses === "off") {
        props = { ...props, ...SWITCHED_OFF };
      } else if (controller.wasSwitchedOff) {
        props = { ...props, accessibilityState: toEnabled(props) };
      }
    }
  }

  const readVersion = state.stylesObs?.version;
  if (controller.rendered !== state || controller.renderedPresses !== presses) {
    controller.rendered = state;
    controller.renderedPresses = presses;
    controller.commitDeps = [state, presses];
    controller.commitEffect = undefined;
  }
  if (
    controller.commitEffect === undefined ||
    controller.renderedVersion !== readVersion
  ) {
    controller.renderedVersion = readVersion;
    controller.commitEffect = createCommitEffect(
      controller,
      state,
      readVersion,
      presses,
    );
  }
  useLayoutEffect(controller.commitEffect, controller.commitDeps);

  if (state.animated) {
    type = animatedComponentFamily(type);
  }

  if (process.env.NODE_ENV !== "production") {
    useRemountWarning(configs, originalProps, state, component, type, props);
  }

  if (state.variables || config?.keepsProvider) {
    props = {
      value: state.variables ?? inheritedVariables,
      children: createElement(type, props),
    };
    type = VariableContext.Provider;
  }

  if (state.containers) {
    let containers = inheritedContainers;
    if (state.containers.length > 0) {
      containers = publishContainers(
        controller,
        state.containers,
        originalProps,
        inheritedContainers,
      );
    }
    props = {
      value: containers,
      children: createElement(type, props),
    };
    type = ContainerContext.Provider;
  }

  return createElement(type, props);
}

/**
 * Props that make a View a control of its own, or something a screen reader stops at and would call disabled. Not the
 * ones that hide it or only describe what's inside, such as `accessibilityElementsHidden`
 */
const OWN_CONTROL =
  /^(on(Long)?Press|onPress(In|Move|Out)|android_ripple|onAccessibility\w+|onMagicTap|accessible|accessibility(Actions|Hint|Label|LabelledBy|RespondsToUserInteraction|Role|State|Value)|aria-(busy|checked|disabled|expanded|label|labelledby|selected|value\w+)|role|focusable|tabIndex|screenReaderFocusable|isTVSelectable|hasTVPreferredFocus)$/;

function isOwnControl(props: Record<string, any> | undefined | null) {
  for (const name in props) {
    const value = props[name];
    if (value == null) continue;
    // Turns the others off, but is a value like any other in aria-checked or aria-valuenow
    const isOff = value === false || value === -1;
    if (isOff && !name.startsWith("aria-")) continue;
    if (OWN_CONTROL.test(name)) return true;
    if (name === "importantForAccessibility" && value === "yes") return true;
  }
  return false;
}

const SWITCHED_OFF = { disabled: true, accessible: false, focusable: false };
const ENABLED = { disabled: false };

/** Android keeps a view disabled until it's told otherwise */
function toEnabled({ accessibilityState }: Record<string, any>) {
  return accessibilityState == null
    ? ENABLED
    : {
        ...accessibilityState,
        disabled: accessibilityState.disabled ?? false,
      };
}

/**
 * What a container hands down. A descendant can ask after its props or the containers above it, so it's new when those
 * are, but not when only the container's own state changed: that would re-render everything styled inside
 */
function publishContainers(
  controller: CssController,
  names: string[],
  props: Record<string, any> | undefined | null,
  scope: ContainerContextValue,
): ContainerContextValue {
  const last = controller.published;
  if (
    last?.own.props === props &&
    last?.own.scope === scope &&
    isDeepEqual(last.names, names)
  ) {
    return last.containers;
  }
  const own = { key: controller, props, scope };
  const containers = { ...scope };
  for (const name of names) {
    containers[name] = own;
  }
  controller.published = { names, own, containers };
  return containers;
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
  const configs = Object.entries(mapping).flatMap(([key, value]): Config => {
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

  const keepsProvider = KEEPS_PROVIDER in mapping;
  for (const config of configs) config.keepsProvider = keepsProvider;
  return configs;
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
