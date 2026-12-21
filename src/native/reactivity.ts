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

/**
 * Lightweight internal effect used by useNativeCss to avoid allocating a Set
 * per mounted component when an effect tracks 0, 1, or flat RenderReads
 * dependencies directly.
 */
export type FastEffect = {
  observers?: Set<Observable<any, any>> | undefined;
  _singleObs?: Observable<any, any> | undefined;
  _reads?: RenderReads | undefined;
  run(): void;
};

export type AnyEffect = Effect | FastEffect;

export type Observable<Value, Arg = Value> = {
  observers: Set<Effect>;
  /** Exact number of live subscribers without allocating a Set for 0 or 1 */
  _count?: number;
  /** Advances each time the value changes, so a read can be checked later without subscribing */
  readonly version: number;
  get: (effect?: AnyEffect) => Value;
  set: (arg: Arg) => void;
  run: () => void;
  unsubscribe: (effect: AnyEffect) => void;
};
export type Read<Value, Arg> = (get: Getter, arg?: Arg) => Value;
export type Getter = <Value>(observable: Observable<Value, any>) => Value;

export type ObservableBatch = {
  current?: Set<AnyEffect>;
};

declare global {
  var __react_native_css_changes: { count: number } | undefined;
}

/** Advances whenever any observable's value changes, so an unobserved value checked since then skips re-walking its sources. Pinned like the reactivity state for dual-package splits. */
export const changes = (globalThis.__react_native_css_changes ??= { count: 0 });

interface ObservableInternal<Value, Arg = Value> extends Observable<Value, Arg> {
  version: number;
  _single: AnyEffect | undefined;
  _set: Set<AnyEffect> | undefined;
  _count: number;
  _isStaticObs?: boolean;
  _addObserver(sub: AnyEffect): void;
  _removeObserver(sub: AnyEffect): boolean;
  _notify(): void;
}

/**
 * Set-compatible view returned when `.observers` is accessed on an observable
 * that currently has 0 or 1 subscribers, avoiding Set allocation in the common
 * single-observer case.
 */
function ObserverView(
  this: { _obs: ObservableInternal<any, any> },
  obs: ObservableInternal<any, any>,
) {
  this._obs = obs;
}

Object.defineProperty(ObserverView.prototype, "size", {
  get(this: { _obs: ObservableInternal<any, any> }): number {
    return this._obs._count;
  },
});

ObserverView.prototype.has = function has(
  this: { _obs: ObservableInternal<any, any> },
  item: AnyEffect,
): boolean {
  const obs = this._obs;
  return obs._set !== undefined ? obs._set.has(item) : obs._single === item;
};

ObserverView.prototype.add = function add(
  this: { _obs: ObservableInternal<any, any> },
  item: AnyEffect,
) {
  this._obs._addObserver(item);
  return this;
};

ObserverView.prototype.delete = function del(
  this: { _obs: ObservableInternal<any, any> },
  item: AnyEffect,
): boolean {
  return this._obs._removeObserver(item);
};

ObserverView.prototype.clear = function clear(this: {
  _obs: ObservableInternal<any, any>;
}): void {
  const obs = this._obs;
  obs._single = undefined;
  obs._set?.clear();
  obs._count = 0;
};

ObserverView.prototype.forEach = function forEach(
  this: { _obs: ObservableInternal<any, any> },
  cb: (value: AnyEffect, value2: AnyEffect, set: any) => void,
): void {
  const obs = this._obs;
  if (obs._set !== undefined) {
    obs._set.forEach((v) => cb(v, v, this));
  } else if (obs._single !== undefined) {
    cb(obs._single, obs._single, this);
  }
};

ObserverView.prototype[Symbol.iterator] = function iterator(this: {
  _obs: ObservableInternal<any, any>;
}): IterableIterator<AnyEffect> {
  const obs = this._obs;
  if (obs._set !== undefined) {
    return obs._set[Symbol.iterator]();
  }
  const single = obs._single;
  return (single !== undefined ? [single] : [])[Symbol.iterator]();
};

function addObserver(
  this: ObservableInternal<any, any>,
  sub: AnyEffect,
): void {
  const set = this._set;
  if (set !== undefined) {
    set.add(sub);
    this._count = set.size;
    return;
  }
  const single = this._single;
  if (single === undefined) {
    this._single = sub;
    this._count = 1;
    return;
  }
  if (single === sub) {
    return;
  }
  const next = new Set<AnyEffect>();
  next.add(single);
  next.add(sub);
  this._set = next;
  this._single = undefined;
  this._count = 2;
}

function removeObserver(
  this: ObservableInternal<any, any>,
  sub: AnyEffect,
): boolean {
  const set = this._set;
  if (set !== undefined) {
    if (set.delete(sub)) {
      this._count = set.size;
      return true;
    }
    return false;
  }
  if (this._single === sub) {
    this._single = undefined;
    this._count = 0;
    return true;
  }
  return false;
}

function notifyObservers(this: ObservableInternal<any, any>): void {
  if (this._count === 0) return;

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

function getObserversView(this: ObservableInternal<any, any>): Set<Effect> {
  if (this._set !== undefined) {
    return this._set as unknown as Set<Effect>;
  }
  return new (ObserverView as any)(this) as Set<Effect>;
}

export interface StaticObservableInternal<Value, Arg = Value>
  extends ObservableInternal<Value, Arg> {
  _isStaticObs: true;
  _value: Value;
  _equality: (value1: Value, value2: Value) => boolean;
  _onSet: (() => void) | undefined;
}

export function StaticObservable<Value, Arg = Value>(
  this: StaticObservableInternal<Value, Arg>,
  init: Value,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
  onSet?: () => void,
) {
  this._single = undefined;
  this._set = undefined;
  this._count = 0;
  this.version = 0;
  this._value = init;
  this._equality = equality;
  this._onSet = onSet;
}

StaticObservable.prototype._isStaticObs = true;
StaticObservable.prototype._addObserver = addObserver;
StaticObservable.prototype._removeObserver = removeObserver;
StaticObservable.prototype._notify = notifyObservers;
Object.defineProperty(StaticObservable.prototype, "observers", {
  get: getObserversView,
});

StaticObservable.prototype.get = function get<Value, Arg>(
  this: StaticObservableInternal<Value, Arg>,
  subscriber?: AnyEffect,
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
  subscriber: AnyEffect,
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
): Observable<Value, Arg> & { version: number; _count: number; _value: Value } {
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
  this._count = 0;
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
  get: getObserversView,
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
        this._count > 0 ? this._getEffect() : undefined,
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
  subscriber?: AnyEffect,
): Value {
  // While observed, a computed value is kept current by its sources
  const isObserved = this._count > 0;
  if (subscriber !== undefined) {
    this._addObserver(subscriber);
    if (subscriber.observers !== undefined) {
      subscriber.observers.add(this);
    }
  }
  if (isObserved) {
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
  subscriber: AnyEffect,
): void {
  const removed = this._removeObserver(subscriber);
  if (removed && this._count === 0 && this._effect !== undefined) {
    cleanupEffect(this._effect);
  }
  if (subscriber.observers !== undefined) {
    subscriber.observers.delete(this);
  }
};

export function observable<Value, Arg = Value>(
  init: Value | Read<Value, Arg>,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
): Observable<Value, Arg> & { version: number; _count: number } {
  if (typeof init === "function") {
    return new (ComputedObservable as any)(init, equality);
  }
  return new (StaticObservable as any)(init, equality);
}

export function cleanupEffect(effect: AnyEffect) {
  if (!effect) return;
  const observers = effect.observers;
  if (observers !== undefined) {
    if (observers.size === 0) return;
    for (const dep of observers) {
      dep.unsubscribe(effect);
    }
    observers.clear();
    return;
  }
  const fast = effect as FastEffect;
  const single = fast._singleObs;
  if (single !== undefined) {
    fast._singleObs = undefined;
    if ((single as ObservableInternal<any, any>)._isStaticObs) {
      (single as ObservableInternal<any, any>)._removeObserver(fast);
    } else {
      single.unsubscribe(fast);
    }
    return;
  }
  const reads = fast._reads;
  if (reads !== undefined) {
    fast._reads = undefined;
    for (let i = 0; i < reads.length; i += 2) {
      const obs = reads[i] as ObservableInternal<any, any>;
      if (obs._isStaticObs) {
        obs._removeObserver(fast);
      } else {
        obs.unsubscribe(fast);
      }
    }
  }
}

export function batch(update: () => void) {
  const notified = new Set<AnyEffect>();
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

function readsContains(reads: RenderReads, target: unknown): boolean {
  for (let i = 0; i < reads.length; i += 2) {
    if (reads[i] === target) return true;
  }
  return false;
}

/** Make `effect` observe exactly what a committed render read, answering whether any of it moved since */
export function observeReads(
  effect: AnyEffect,
  reads: RenderReads,
): "moved" | "unmoved" {
  // FastEffect path (no Set on effect — tracks _singleObs or _reads directly)
  if (effect.observers === undefined) {
    const fast = effect as FastEffect;
    const len = reads.length;

    if (len === 0) {
      cleanupEffect(fast);
      return "unmoved";
    }

    if (len === 2) {
      const obs = reads[0] as ObservableInternal<any, any>;
      const prevSingle = fast._singleObs;
      const prevReads = fast._reads;

      // Subscribe before unsubscribing so shared obs never drop to 0 observers
      if (prevSingle !== obs) {
        if (obs._isStaticObs) {
          obs._addObserver(fast);
        } else {
          obs.get(fast);
        }
        fast._singleObs = obs;
      }
      if (prevSingle !== undefined && prevSingle !== obs) {
        prevSingle.unsubscribe(fast);
      }
      if (prevReads !== undefined) {
        fast._reads = undefined;
        for (let i = 0; i < prevReads.length; i += 2) {
          const oldObs = prevReads[i] as Observable<any, any>;
          if (oldObs !== obs) {
            oldObs.unsubscribe(fast);
          }
        }
      }
      return obs.version !== reads[1] ? "moved" : "unmoved";
    }

    const prevSingle = fast._singleObs;
    const prevReads = fast._reads;
    let moved = false;

    for (let i = 0; i < len; i += 2) {
      const obs = reads[i] as ObservableInternal<any, any>;
      if (obs._isStaticObs) {
        obs._addObserver(fast);
      } else {
        obs.get(fast);
      }
      if (obs.version !== reads[i + 1]) {
        moved = true;
      }
    }

    fast._singleObs = undefined;
    fast._reads = reads;

    if (prevSingle !== undefined && !readsContains(reads, prevSingle)) {
      prevSingle.unsubscribe(fast);
    }
    if (prevReads !== undefined && prevReads !== reads) {
      for (let i = 0; i < prevReads.length; i += 2) {
        const oldObs = prevReads[i] as Observable<any, any>;
        if (!readsContains(reads, oldObs)) {
          oldObs.unsubscribe(fast);
        }
      }
    }
    return moved ? "moved" : "unmoved";
  }

  // Standard Effect path (effect.observers is a Set)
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
      set(key: Key, value: Result) {
        map.set(key, value);
        return value;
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
