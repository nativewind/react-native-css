/* eslint-disable */
import { createContext } from "react";
import {
  AccessibilityInfo,
  Appearance,
  Dimensions,
  type ColorSchemeName,
  type LayoutRectangle,
} from "react-native";

import type { StyleDescriptor } from "react-native-css/compiler";

import type { ReducedMotionPreference } from "../runtime.types";
import { VAR_SYMBOL } from "../utilities/var-symbol";

export type Effect = {
  observers: Set<Observable<any, any>>;
  run(): void;
};

export type Observable<Value, Arg = Value> = {
  observers: Set<Effect>;
  /** Advances each time the value changes, so a read can be checked later without subscribing */
  readonly version: number;
  get: (effect?: Effect) => Value;
  set: (arg: Arg) => void;
  run: () => void;
  unsubscribe: (effect: Effect) => void;
};
type Read<Value, Arg> = (get: Getter, arg?: Arg) => Value;
export type Getter = <Value>(observable: Observable<Value, any>) => Value;

export type ObservableBatch = {
  current?: Set<Effect>;
};

declare global {
  var __react_native_css_changes: { count: number } | undefined;
}

/** Advances whenever any observable's value changes, so an unobserved value checked since then skips re-walking its sources. Pinned like the reactivity state for dual-package splits. */
const changes = (globalThis.__react_native_css_changes ??= { count: 0 });

export function observable<Value, Arg = Value>(
  init: Value | Read<Value, Arg>,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
) {
  const isStatic = typeof init !== "function";
  let value = (isStatic ? init : undefined) as Value;
  let lastArg: Arg | undefined;
  let hasComputed = false;
  /** Lazily allocated only when a computed observable reads at least one source */
  let sources: Map<Observable<any, any>, number> | undefined;
  /** The value of `changes.count` when `sources` were last confirmed current */
  let checkedAt = -1;

  const observers = new Set<Effect>();
  const effect: Effect = {
    observers: new Set(),
    run: () => {
      if (isStatic || compute(lastArg)) {
        notify();
      }
    },
  };

  const getter: Getter = (source) => {
    const sourceValue = source.get(observers.size > 0 ? effect : undefined);
    (sources ??= new Map()).set(source, source.version);
    return sourceValue;
  };

  /** Computes the value, answering whether it changed. Subscribes to the sources only while observed. */
  function compute(arg: Arg | undefined) {
    cleanupEffect(effect);
    const isFirstComputation = !hasComputed;
    sources = undefined;
    let nextValue: Value;
    try {
      nextValue = (init as Read<Value, Arg>)(getter, arg);
    } catch (error) {
      // A computation that threw produced no value, so the next read computes again rather than trusting a partial read
      hasComputed = false;
      sources = undefined;
      checkedAt = -1;
      throw error;
    }
    hasComputed = true;
    if (!isFirstComputation && equality(value, nextValue)) {
      checkedAt = changes.count;
      return false;
    }
    value = nextValue;
    obs.version++;
    changes.count++;
    checkedAt = changes.count;
    return true;
  }

  function get(subscriber?: Effect) {
    // While observed, a computed value is kept current by its sources
    const isObserved = observers.size > 0;
    if (subscriber) {
      observers.add(subscriber);
      subscriber.observers.add(obs);
    }
    if (isStatic || isObserved) {
      return value;
    }

    let current = hasComputed;
    if (current && sources !== undefined && checkedAt !== changes.count) {
      // Bring each source up to date first, and compute again if any moved
      for (const [source, seenVersion] of sources) {
        source.get();
        if (source.version !== seenVersion) {
          current = false;
          break;
        }
      }
      if (current) checkedAt = changes.count;
    }

    if (!current) {
      compute(lastArg);
    } else if (subscriber && sources !== undefined) {
      for (const source of sources.keys()) {
        source.get(effect);
      }
    }

    return value;
  }

  function set(arg: Arg) {
    if (isStatic) {
      if (equality(value, arg as unknown as Value)) {
        return;
      }
      value = arg as unknown as Value;
      obs.version++;
      changes.count++;
    } else {
      lastArg = arg;
      if (!compute(arg)) {
        return;
      }
    }

    notify();

    return obs;
  }

  function notify() {
    if (observers.size === 0) return;
    if (observableBatch.current) {
      const batchSet = observableBatch.current;
      for (const observer of observers) {
        batchSet.add(observer);
      }
      return;
    }
    const snapshot = Array.from(observers);
    for (let i = 0; i < snapshot.length; i++) {
      snapshot[i]!.run();
    }
  }

  const obs: Observable<Value, Arg> & { version: number } = {
    observers,
    version: 0,
    get,
    set,
    run: effect.run,
    unsubscribe(subscriber) {
      if (observers.delete(subscriber) && observers.size === 0 && !isStatic) {
        cleanupEffect(effect);
      }
      subscriber.observers.delete(obs);
    },
  };

  return obs;
}

export function cleanupEffect(effect: Effect) {
  if (!effect || effect.observers.size === 0) return;
  for (const dep of effect.observers) {
    dep.unsubscribe(effect);
  }
  effect.observers.clear();
}

export function batch(update: () => void) {
  const notified = new Set<Effect>();
  observableBatch.current = notified;
  update();

  // Deleted before it runs, so an effect notified again during the drain is re-added and runs again
  for (const effect of notified) {
    notified.delete(effect);
    effect.run();
  }

  observableBatch.current = undefined;
}

/** What a render read, stored flat as [observable0, version0, observable1, version1, ...] */
export type RenderReads = readonly unknown[];

export const EMPTY_READS: RenderReads = [];

/** Read an observable unsubscribed and append [observable, version] into a flat reads array */
export function recordRead<Value>(
  reads: unknown[],
  observable: Observable<Value, any>,
): Value {
  const value = observable.get();
  reads.push(observable, observable.version);
  return value;
}

/** Whether two passes read the same observables, whatever their versions */
export function readSameObservables(left: RenderReads, right: RenderReads) {
  if (left === right) return true;
  // A pass over the same rules reads them in the same order, so compare in place before building sets
  if (left.length === right.length) {
    let i = 0;
    while (i < left.length && left[i] === right[i]) i += 2;
    if (i === left.length) return true;
  }
  const leftObservables = new Set<unknown>();
  for (let i = 0; i < left.length; i += 2) {
    leftObservables.add(left[i]);
  }
  const rightObservables = new Set<unknown>();
  for (let i = 0; i < right.length; i += 2) {
    rightObservables.add(right[i]);
  }
  if (leftObservables.size !== rightObservables.size) {
    return false;
  }
  for (const observable of leftObservables) {
    if (!rightObservables.has(observable)) {
      return false;
    }
  }
  return true;
}

/** Make `effect` observe exactly what a committed render read, answering whether any of it moved since */
export function observeReads(
  effect: Effect,
  reads: RenderReads,
): "moved" | "unmoved" {
  // An effect that observes nothing yet has nothing to release
  const read =
    effect.observers.size > 0 ? new Set<Observable<any, any>>() : undefined;
  let moved = false;
  for (let i = 0; i < reads.length; i += 2) {
    const observable = reads[i] as Observable<any, any>;
    read?.add(observable);
    observable.get(effect);
    if (observable.version !== reads[i + 1]) {
      moved = true;
    }
  }
  if (read) {
    for (const observable of effect.observers) {
      if (!read.has(observable)) {
        observable.unsubscribe(effect);
      }
    }
  }
  return moved ? "moved" : "unmoved";
}

/** Family Helpers ************************************************************/

export function family<Key, Result = Key, Args extends any = void>(
  fn: (key: Key, args: Args) => Result,
) {
  const map = new Map<Key, Result>();
  return Object.assign(
    (key: Key, args: Args) => {
      if (map.has(key)) return map.get(key)!;
      const value = fn(key, args);
      map.set(key, value);
      return value;
    },
    {
      get(key: Key) {
        return map.get(key);
      },
      delete(key: Key) {
        return map.delete(key);
      },
      deleteIf(key: Key, value: Result) {
        return map.get(key) === value && map.delete(key);
      },
      size() {
        return map.size;
      },
      getOrInsert(key: Key, value: Result) {
        const existing = map.get(key);
        if (existing !== undefined || map.has(key)) return existing!;
        map.set(key, value);
        return value;
      },
      clear() {
        return map.clear();
      },
    },
  );
}

type WeakFamilyFn<Key, Args = undefined, Result = Key> = ((
  key: Key,
  args: Args,
) => Result) & {
  has(key: Key): boolean;
};

export function weakFamily<Key extends WeakKey, Result = Key>(
  fn: (key: Key) => Result,
): WeakFamilyFn<Key, void, Result>;
export function weakFamily<Key extends WeakKey, Args = undefined, Result = Key>(
  fn: (key: Key, args: Args) => Result,
): WeakFamilyFn<Key, Args, Result>;
export function weakFamily<Key extends WeakKey, Args = undefined, Result = Key>(
  fn: (key: Key, args: Args) => Result,
): WeakFamilyFn<Key, Args, Result> {
  const map = new WeakMap<Key, Result>();
  return Object.assign(
    (key: Key, args: Args) => {
      if (map.has(key)) return map.get(key)!;
      const value = fn(key, args);
      map.set(key, value);
      return value;
    },
    {
      has: (key: Key) => map.has(key),
    },
  );
}

/********************************* Variables **********************************/

export { VAR_SYMBOL };
export type VariableContextValue = Record<string, StyleDescriptor> & {
  [VAR_SYMBOL]: true;
};

// Variable lookup is presence-keyed, so an entry with no value produces no key rather than one that stops the cascade
export function toVariableRecord(
  variables: Record<string, StyleDescriptor>,
  inline = false,
): Record<string, StyleDescriptor> {
  const record: Record<string, StyleDescriptor> = {};

  for (const [name, value] of Object.entries(variables)) {
    if (value === undefined) {
      continue;
    }

    const keyword = cssWideKeyword(value);
    if (keyword === undefined) {
      record[name.replace(/^--/, "")] = value;
    } else if (keyword === "initial") {
      // css-variables-1 §2.2: the guaranteed-invalid value, or the registered initial value
      record[name.replace(/^--/, "")] = [{}, "initial"];
    } else if (inline) {
      // On the element itself the keyword hides the element's other declarations, and whether `unset` inherits depends on the registration, which the resolver reads
      record[name.replace(/^--/, "")] = [{}, keyword];
    }
    // A provider declares nothing on an element, so `inherit` and `unset` leave the inherited value, as no key does
  }

  return record;
}

// css-cascade-5 §7.3: `revert` and `revert-layer` roll back to `unset`, as React Native has no user-agent or user origin
const cssWideKeywords: Record<string, "initial" | "inherit" | "unset"> = {
  "initial": "initial",
  "inherit": "inherit",
  "unset": "unset",
  "revert": "unset",
  "revert-layer": "unset",
};

function cssWideKeyword(value: StyleDescriptor) {
  if (typeof value !== "string" || value.length > 16) return;
  const keyword = value.trim().toLowerCase();
  return Object.hasOwn(cssWideKeywords, keyword)
    ? cssWideKeywords[keyword]
    : undefined;
}

/** Reduced Motion ************************************************************/

function toReducedMotionPreference(
  isReduceMotionEnabled: boolean,
): ReducedMotionPreference {
  return isReduceMotionEnabled ? "reduce" : "no-preference";
}

/******************************* Process globals ******************************/

export type ContainerContextValue = Record<
  string,
  {
    key: WeakKey;
    props: Record<string, unknown> | null | undefined;
  }
>;

// The exports map sends import and require to two builds, so one app can evaluate this module twice; one pinned object keeps a single copy of every observable, context and listener
function createReactivityState() {
  const observableBatch: ObservableBatch = {};

  const dimensions = observable(Dimensions.get("window"));
  const vw = observable<number>(
    (read, value) => value ?? read(dimensions)?.width,
  );
  const vh = observable<number>(
    (read, value) => value ?? read(dimensions)?.height,
  );

  Dimensions.addEventListener("change", ({ window }) => {
    batch(() => {
      vw.set(window.width);
      vh.set(window.height);
    });
  });

  const colorScheme = observable<ColorSchemeName | null | undefined>(
    Appearance.getColorScheme(),
  );
  Appearance.addChangeListener((event) => colorScheme.set(event.colorScheme));

  // React Native reads the setting only through a callback, so the preference is unknown until AccessibilityInfo answers
  const reducedMotion = observable<ReducedMotionPreference | undefined>(
    undefined,
  );

  AccessibilityInfo.addEventListener(
    "reduceMotionChanged",
    (isReduceMotionEnabled: boolean) => {
      reducedMotion.set(toReducedMotionPreference(isReduceMotionEnabled));
    },
  );

  // React Native rejects where the platform has no accessibility module, and the user has stated no preference to it
  void AccessibilityInfo.isReduceMotionEnabled()
    .then(toReducedMotionPreference, () => "no-preference" as const)
    .then((answer) => {
      // A change event that arrived first is newer than the answer
      if (reducedMotion.get() === undefined) {
        reducedMotion.set(answer);
      }
    });

  // A container has no layout until React Native first lays it out
  const containerLayoutFamily = weakFamily(() => {
    return observable<LayoutRectangle | undefined>(undefined);
  });

  return {
    observableBatch,

    hoverFamily: weakFamily(() => observable(false)),
    activeFamily: weakFamily(() => observable<boolean>(false)),
    focusFamily: weakFamily(() => observable<boolean>(false)),

    dimensions,
    vw,
    vh,
    colorScheme,
    reducedMotion,

    ContainerContext: createContext<ContainerContextValue>({}),
    containerLayoutFamily,
    containerWidthFamily: weakFamily((key: WeakKey) => {
      return observable((read) => {
        return read(containerLayoutFamily(key))?.width || 0;
      });
    }),
    containerHeightFamily: weakFamily((key: WeakKey) => {
      return observable((read) => {
        return read(containerLayoutFamily(key))?.height || 0;
      });
    }),
  };
}

declare global {
  var __react_native_css_reactivity:
    | ReturnType<typeof createReactivityState>
    | undefined;
}

globalThis.__react_native_css_reactivity ??= createReactivityState();

export const {
  observableBatch,
  hoverFamily,
  activeFamily,
  focusFamily,
  dimensions,
  vw,
  vh,
  colorScheme,
  reducedMotion,
  ContainerContext,
  containerLayoutFamily,
  containerWidthFamily,
  containerHeightFamily,
} = globalThis.__react_native_css_reactivity;
