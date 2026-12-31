/* eslint-disable */
import { createContext } from "react";
import {
  AccessibilityInfo,
  Appearance,
  Dimensions,
  Platform,
  type ColorSchemeName,
  type LayoutRectangle,
} from "react-native";

import type {
  PseudoClassesQuery,
  StyleDescriptor,
} from "react-native-css/compiler";

import type { ReducedMotionPreference } from "../runtime.types";
import { VAR_SYMBOL } from "../utilities/var-symbol";

export type Effect = {
  /** What each `get(effect)` subscribed it to. A component's effects have no Set, as they release through `_reads` or by name */
  observers?: Set<Observable<any, any>> | undefined;
  /** What `observeReads` subscribed the effect to */
  _reads?: RenderReads | undefined;
  /** Called when something on screen observes a state of this element that it only reports if it takes presses */
  onAskedForPresses?(): void;
  run(): void;
};

export type Observable<Value, Arg = Value> = {
  /** A copy of the subscribers: `get` and `unsubscribe` change them */
  readonly observers: ReadonlySet<Effect>;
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

interface ObservableInternal<Value, Arg = Value> extends Observable<Value, Arg> {
  version: number;
  _single: Effect | undefined;
  _set: Set<Effect> | undefined;
  _addObserver(sub: Effect): void;
  _removeObserver(sub: Effect): boolean;
  _notify(): void;
}

function addObserver(
  this: ObservableInternal<any, any>,
  sub: Effect,
): void {
  const set = this._set;
  if (set !== undefined) {
    set.add(sub);
    return;
  }
  const single = this._single;
  if (single === undefined) {
    this._single = sub;
    return;
  }
  if (single === sub) {
    return;
  }
  const next = new Set<Effect>();
  next.add(single);
  next.add(sub);
  this._set = next;
  this._single = undefined;
}

function removeObserver(
  this: ObservableInternal<any, any>,
  sub: Effect,
): boolean {
  const set = this._set;
  if (set !== undefined) {
    if (!set.delete(sub)) return false;
    // Dropped once empty, so isObserved() needs no `size`, which Hermes reads through a native getter
    if (set.size === 0) this._set = undefined;
    return true;
  }
  if (this._single === sub) {
    this._single = undefined;
    return true;
  }
  return false;
}

function notifyObservers(this: ObservableInternal<any, any>): void {
  const batchSet = observableBatch.current;
  if (batchSet !== undefined) {
    const set = this._set;
    if (set !== undefined) {
      for (const observer of set) {
        batchSet.add(observer);
      }
    } else if (this._single !== undefined) {
      batchSet.add(this._single);
    }
    return;
  }

  const set = this._set;
  if (set !== undefined) {
    const snapshot = Array.from(set);
    for (let i = 0; i < snapshot.length; i++) {
      snapshot[i]!.run();
    }
  } else if (this._single !== undefined) {
    this._single.run();
  }
}

/** Always a copy, so changing it can't desync `isObserved` from the subscribers. Nothing on the render path asks for it */
function getObservers(this: ObservableInternal<any, any>): ReadonlySet<Effect> {
  return new Set(
    this._set ?? (this._single === undefined ? [] : [this._single]),
  );
}

/** Whether anything subscribes to `observable`, without allocating its `observers` */
export function isObserved(observable: Observable<any, any>): boolean {
  const { _set, _single } = observable as ObservableInternal<any, any>;
  return _single !== undefined || _set !== undefined;
}

interface StaticObservableInternal<Value, Arg = Value>
  extends ObservableInternal<Value, Arg> {
  _value: Value;
  _equality: (value1: Value, value2: Value) => boolean;
  _onSet: (() => void) | undefined;
}

function StaticObservable<Value, Arg = Value>(
  this: StaticObservableInternal<Value, Arg>,
  init: Value,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
  onSet?: () => void,
) {
  this._single = undefined;
  this._set = undefined;
  this.version = 0;
  this._value = init;
  this._equality = equality;
  this._onSet = onSet;
}

StaticObservable.prototype._addObserver = addObserver;
StaticObservable.prototype._removeObserver = removeObserver;
StaticObservable.prototype._notify = notifyObservers;
Object.defineProperty(StaticObservable.prototype, "observers", {
  get: getObservers,
});

StaticObservable.prototype.get = function get<Value, Arg>(
  this: StaticObservableInternal<Value, Arg>,
  subscriber?: Effect,
): Value {
  if (subscriber !== undefined) {
    this._addObserver(subscriber);
    if (subscriber.observers !== undefined) {
      subscriber.observers.add(this);
    }
  }
  return this._value;
};

StaticObservable.prototype.set = function set<Value, Arg>(
  this: StaticObservableInternal<Value, Arg>,
  arg: Arg,
): any {
  if (this._onSet !== undefined) {
    this._onSet();
  }
  const next = arg as unknown as Value;
  if (this._equality(this._value, next)) {
    return;
  }
  this._value = next;
  this.version++;
  changes.count++;
  this._notify();
  return this;
};

StaticObservable.prototype.run = function run<Value, Arg>(
  this: StaticObservableInternal<Value, Arg>,
): void {
  this._notify();
};

StaticObservable.prototype.unsubscribe = function unsubscribe<Value, Arg>(
  this: StaticObservableInternal<Value, Arg>,
  subscriber: Effect,
): void {
  this._removeObserver(subscriber);
  if (subscriber.observers !== undefined) {
    subscriber.observers.delete(this);
  }
};

export function createStaticObservable<Value, Arg = Value>(
  init: Value,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
  onSet?: () => void,
): Observable<Value, Arg> & { version: number } {
  return new (StaticObservable as any)(init, equality, onSet);
}

interface ComputedEffectInternal extends Effect {
  _owner: ComputedObservableInternal<any, any>;
}

function ComputedEffect(
  this: ComputedEffectInternal,
  owner: ComputedObservableInternal<any, any>,
) {
  this.observers = new Set();
  this._owner = owner;
}

ComputedEffect.prototype.run = function run(this: ComputedEffectInternal) {
  const owner = this._owner;
  if (owner._compute(owner._lastArg)) {
    owner._notify();
  }
};

export interface ComputedObservableInternal<Value, Arg = Value>
  extends ObservableInternal<Value, Arg> {
  _init: Read<Value, Arg>;
  _equality: (value1: Value, value2: Value) => boolean;
  _value: Value;
  _lastArg: Arg | undefined;
  _hasComputed: boolean;
  _sources: Map<Observable<any, any>, number> | undefined;
  _checkedAt: number;
  _effect: ComputedEffectInternal | undefined;
  _getter: Getter | undefined;
  _getEffect(): ComputedEffectInternal;
  _getGetter(): Getter;
  _compute(arg: Arg | undefined): boolean;
}

export function ComputedObservable<Value, Arg = Value>(
  this: ComputedObservableInternal<Value, Arg>,
  init: Read<Value, Arg>,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
) {
  this._single = undefined;
  this._set = undefined;
  this.version = 0;
  this._init = init;
  this._equality = equality;
  this._value = undefined as Value;
  this._lastArg = undefined;
  this._hasComputed = false;
  this._sources = undefined;
  this._checkedAt = -1;
  this._effect = undefined;
  this._getter = undefined;
}

ComputedObservable.prototype._addObserver = addObserver;
ComputedObservable.prototype._removeObserver = removeObserver;
ComputedObservable.prototype._notify = notifyObservers;
Object.defineProperty(ComputedObservable.prototype, "observers", {
  get: getObservers,
});

ComputedObservable.prototype._getEffect = function _getEffect<Value, Arg>(
  this: ComputedObservableInternal<Value, Arg>,
): ComputedEffectInternal {
  let effect = this._effect;
  if (effect === undefined) {
    effect = new (ComputedEffect as any)(this) as ComputedEffectInternal;
    this._effect = effect;
  }
  return effect;
};

ComputedObservable.prototype._getGetter = function _getGetter<Value, Arg>(
  this: ComputedObservableInternal<Value, Arg>,
): Getter {
  let getter = this._getter;
  if (getter === undefined) {
    getter = (source) => {
      const sourceValue = source.get(
        isObserved(this) ? this._getEffect() : undefined,
      );
      (this._sources ??= new Map()).set(source, source.version);
      return sourceValue;
    };
    this._getter = getter;
  }
  return getter;
};

ComputedObservable.prototype._compute = function _compute<Value, Arg>(
  this: ComputedObservableInternal<Value, Arg>,
  arg: Arg | undefined,
): boolean {
  if (this._effect !== undefined) {
    cleanupEffect(this._effect);
  }
  const isFirstComputation = !this._hasComputed;
  this._sources = undefined;
  let nextValue: Value;
  try {
    nextValue = this._init(this._getGetter(), arg);
  } catch (error) {
    // A computation that threw produced no value, so the next read computes again rather than trusting a partial read
    this._hasComputed = false;
    this._sources = undefined;
    this._checkedAt = -1;
    throw error;
  }
  this._hasComputed = true;
  if (!isFirstComputation && this._equality(this._value, nextValue)) {
    this._checkedAt = changes.count;
    return false;
  }
  this._value = nextValue;
  this.version++;
  changes.count++;
  this._checkedAt = changes.count;
  return true;
};

ComputedObservable.prototype.get = function get<Value, Arg>(
  this: ComputedObservableInternal<Value, Arg>,
  subscriber?: Effect,
): Value {
  // While observed, a computed value is kept current by its sources
  const wasObserved = isObserved(this);
  if (subscriber !== undefined) {
    this._addObserver(subscriber);
    if (subscriber.observers !== undefined) {
      subscriber.observers.add(this);
    }
  }
  if (wasObserved) {
    return this._value;
  }

  let current = this._hasComputed;
  const sources = this._sources;
  if (current && sources !== undefined && this._checkedAt !== changes.count) {
    // Bring each source up to date first, and compute again if any moved
    for (const [source, seenVersion] of sources) {
      source.get();
      if (source.version !== seenVersion) {
        current = false;
        break;
      }
    }
    if (current) this._checkedAt = changes.count;
  }

  if (!current) {
    this._compute(this._lastArg);
  } else if (subscriber !== undefined && sources !== undefined) {
    const effect = this._getEffect();
    for (const source of sources.keys()) {
      source.get(effect);
    }
  }

  return this._value;
};

ComputedObservable.prototype.set = function set<Value, Arg>(
  this: ComputedObservableInternal<Value, Arg>,
  arg: Arg,
): any {
  this._lastArg = arg;
  if (!this._compute(arg)) {
    return;
  }
  this._notify();
  return this;
};

ComputedObservable.prototype.run = function run<Value, Arg>(
  this: ComputedObservableInternal<Value, Arg>,
): void {
  if (this._compute(this._lastArg)) {
    this._notify();
  }
};

ComputedObservable.prototype.unsubscribe = function unsubscribe<Value, Arg>(
  this: ComputedObservableInternal<Value, Arg>,
  subscriber: Effect,
): void {
  const removed = this._removeObserver(subscriber);
  if (removed && this._effect !== undefined && !isObserved(this)) {
    cleanupEffect(this._effect);
  }
  if (subscriber.observers !== undefined) {
    subscriber.observers.delete(this);
  }
};

export function observable<Value, Arg = Value>(
  init: Value | Read<Value, Arg>,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
): Observable<Value, Arg> & { version: number } {
  if (typeof init === "function") {
    return new (ComputedObservable as any)(init, equality);
  }
  return new (StaticObservable as any)(init, equality);
}

export function cleanupEffect(effect: Effect) {
  if (!effect) return;
  const { observers, _reads: reads } = effect;
  if (reads !== undefined) {
    effect._reads = undefined;
    for (let i = 0; i < reads.length; i += 2) {
      (reads[i] as Observable<any, any>).unsubscribe(effect);
    }
  }
  if (observers !== undefined && observers.size > 0) {
    for (const dep of observers) {
      dep.unsubscribe(effect);
    }
    observers.clear();
  }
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

/** Whether nothing in `reads` has changed since it was recorded. Subscribes to nothing */
export function readsAreCurrent(reads: RenderReads): boolean {
  for (let i = 0; i < reads.length; i += 2) {
    const observable = reads[i] as Observable<any, any>;
    // Brings an unobserved computed value, and so its version, up to date
    observable.get();
    if (observable.version !== reads[i + 1]) return false;
  }
  return true;
}

/** Make `effect` observe exactly what a committed render read, answering whether any of it moved since */
export function observeReads(
  effect: Effect,
  reads: RenderReads,
): "moved" | "unmoved" {
  // The layout effect's own cleanup has already released them
  if (effect._reads !== undefined) cleanupEffect(effect);
  // Recorded before subscribing, so a computation that throws part-way leaves nothing cleanupEffect cannot release
  effect._reads = reads;
  let moved = false;
  for (let i = 0; i < reads.length; i += 2) {
    const observable = reads[i] as Observable<any, any>;
    observable.get(effect);
    if (observable.version !== reads[i + 1]) {
      moved = true;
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
      const existing = map.get(key);
      if (existing !== undefined || map.has(key)) return existing!;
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
      const existing = map.get(key);
      if (existing !== undefined || map.has(key)) return existing!;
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

export interface ContainerRegistration {
  readonly key: WeakKey;
  readonly props: Record<string, unknown> | null | undefined;
  /** The containers above this one, so `.a .b .x` can ask for an `.a` above the `.b` (Selectors 4 §16.1) */
  readonly scope: ContainerContextValue;
}

export type ContainerContextValue = Record<string, ContainerRegistration>;

/**
 * Whether a View can't report a state asked for here. Only a Pressable reports :active, takes focus on a TV or a
 * desktop, and reports hover on a desktop. Nothing reports hover on a phone
 */
export function needsPresses({ a, h, f }: PseudoClassesQuery): boolean {
  const isDesktop = Platform.OS !== "ios" && Platform.OS !== "android";
  return Boolean(a || (h && isDesktop) || (f && (isDesktop || Platform.isTV)));
}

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

  // An element's state. Where only a Pressable reports it, observing it asks the element to take presses
  const interactionFamily = (query: PseudoClassesQuery) =>
    weakFamily((key: WeakKey) => {
      const state = observable<boolean>(false) as ObservableInternal<boolean>;
      if (needsPresses(query)) {
        state._addObserver = (effect) => {
          addObserver.call(state, effect);
          (key as Partial<Effect>).onAskedForPresses?.();
        };
      }
      return state as Observable<boolean>;
    });

  return {
    observableBatch,

    hoverFamily: interactionFamily({ h: 1 }),
    activeFamily: interactionFamily({ a: 1 }),
    focusFamily: interactionFamily({ f: 1 }),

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
