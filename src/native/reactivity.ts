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

export type Effect = {
  observers: Set<Observable<any, any>>;
  run(): void;
  /** Dependencies recorded by the last cleanupEffect() */
  dependencies?: Observable<any, any>[] | undefined;
  /** Dependency values recorded by the last cleanupEffect() */
  snapshots?: [Observable<any, any>, unknown][] | undefined;
};

export type Observable<Value, Arg = Value> = {
  observers: Set<Effect>;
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

export function observable<Value, Arg = Value>(
  init: Value | Read<Value, Arg>,
  equality: (value1: Value, value2: Value) => boolean = Object.is,
) {
  let value: Value;
  let isStatic = typeof init !== "function";
  let didInit: boolean | undefined;
  let lastArg: Arg | undefined;

  if (typeof init !== "function") {
    value = init;
    didInit = true;
  }

  const observers = new Set<Effect>();
  const effect: Effect = {
    observers: new Set(),
    run: () => {
      if (!isStatic) {
        cleanupEffect(effect);
        const nextValue = (init as Read<Value, Arg>)(getter, lastArg);
        if (equality(value, nextValue)) {
          return;
        }
        value = nextValue;
      }

      notify();
    },
  };

  const getter: Getter = (observable) =>
    observable.get(observers.size > 0 ? effect : undefined);

  function get(subscriber?: Effect) {
    if (subscriber) {
      if (observers.size === 0 && !isStatic) didInit = false;
      observers.add(subscriber);
      subscriber.observers.add(obs);
    }
    if (!didInit) {
      cleanupEffect(effect);
      value = (init as Read<Value, Arg>)(getter, lastArg);
      didInit = observers.size > 0;
    }

    return value;
  }

  function set(arg: Arg) {
    if (isStatic) {
      if (equality(value, arg as unknown as Value)) {
        return;
      }
      value = arg as unknown as Value;
    } else {
      cleanupEffect(effect);
      const nextValue = (init as Read<Value, Arg>)(getter, arg);

      didInit = observers.size > 0;
      lastArg = arg;

      if (equality(value, nextValue)) {
        return;
      }
      value = nextValue;
    }

    notify();

    return obs;
  }

  function notify() {
    Array.from(observers).forEach((observer) => {
      if (observableBatch.current) {
        observableBatch.current.add(observer);
      } else {
        observer.run();
      }
    });
  }

  const obs: Observable<Value, Arg> = {
    observers,
    get,
    set,
    run: effect.run,
    unsubscribe(subscriber) {
      if (observers.delete(subscriber) && observers.size === 0 && !isStatic) {
        cleanupEffect(effect);
        didInit = false;
      }
      subscriber.observers.delete(obs);
    },
  };

  return obs;
}

export function cleanupEffect(effect: Effect) {
  if (!effect) return;
  const dependencies = (effect.dependencies = Array.from(effect.observers));
  // Snapshot before detaching so computed observables return cached values
  effect.snapshots = dependencies.map(
    (observable) =>
      [observable, observable.get()] as [Observable<any, any>, unknown],
  );
  effect.observers.clear();
  for (const dep of dependencies) {
    dep.unsubscribe(effect);
  }
}

/** Whether any of the effect's dependencies changed since cleanupEffect() */
export function hasChangedDependencies(effect: Effect): boolean {
  const snapshots = effect.snapshots;
  if (!snapshots) return false;
  for (const [observable, value] of snapshots) {
    if (!Object.is(observable.get(), value)) return true;
  }
  return false;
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
      delete(key: Key) {
        return map.delete(key);
      },
      deleteIf(key: Key, value: Result) {
        return map.get(key) === value && map.delete(key);
      },
      size() {
        return map.size;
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

export const VAR_SYMBOL = Symbol.for("react-native-css.var");
export type VariableContextValue = Record<string, StyleDescriptor> & {
  [VAR_SYMBOL]: true;
};

// Variable lookup is presence-keyed, so an entry with no value produces no key rather than one that stops the cascade
export function toVariableRecord(
  variables: Record<string, StyleDescriptor>,
): Record<string, StyleDescriptor> {
  const record: Record<string, StyleDescriptor> = {};

  for (const [name, value] of Object.entries(variables)) {
    if (value !== undefined) {
      record[name.replace(/^--/, "")] = value;
    }
  }

  return record;
}

/** Device Preferences ********************************************************/

// A user preference as the device reports it, unknown until it answers, and as the app overrides it until set(undefined), the shape MQ5 §13's requestOverride() and clearOverride() give the web
export function devicePreference<Value>() {
  const device = observable<Value | undefined>(undefined);
  const preference = observable<Value | undefined, Value | undefined>(
    (read, override) => override ?? read(device),
  );
  return { device, preference } as const;
}

function toReducedMotionPreference(
  isReduceMotionEnabled: boolean,
): ReducedMotionPreference {
  return isReduceMotionEnabled ? "reduce" : "no-preference";
}

// A consumer's test double may leave out AccessibilityInfo or its change event, and the read below still answers
function followReduceMotionChanges(
  accessibilityInfo:
    | Readonly<Partial<Pick<typeof AccessibilityInfo, "addEventListener">>>
    | undefined,
  onChange: (preference: ReducedMotionPreference) => void,
): void {
  if (typeof accessibilityInfo?.addEventListener !== "function") {
    return;
  }

  accessibilityInfo.addEventListener(
    "reduceMotionChanged",
    (isReduceMotionEnabled: boolean) => {
      onChange(toReducedMotionPreference(isReduceMotionEnabled));
    },
  );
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

  // React Native reads the setting only through a callback, so the device's preference is unknown until AccessibilityInfo answers
  const { device: deviceReducedMotion, preference: reducedMotion } =
    devicePreference<ReducedMotionPreference>();

  // The answer AccessibilityInfo's read gave, which the jest helper restores between tests; a change event after it is newer
  const deviceReducedMotionAnswer = observable<
    ReducedMotionPreference | undefined
  >(undefined);

  followReduceMotionChanges(AccessibilityInfo, (preference) =>
    deviceReducedMotion.set(preference),
  );

  // React Native rejects where the platform has no accessibility module, and a test double may leave out the call: either way the user has stated no preference to it
  void Promise.resolve()
    .then(() => AccessibilityInfo.isReduceMotionEnabled())
    .then(toReducedMotionPreference, () => "no-preference" as const)
    .then((answer) => {
      deviceReducedMotionAnswer.set(answer);
      // A change event that arrived first is newer than the answer
      if (deviceReducedMotion.get() === undefined) {
        deviceReducedMotion.set(answer);
      }
    });

  const containerLayoutFamily = weakFamily(() => {
    return observable<LayoutRectangle>({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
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
    deviceReducedMotion,
    deviceReducedMotionAnswer,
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
  deviceReducedMotion,
  deviceReducedMotionAnswer,
  reducedMotion,
  ContainerContext,
  containerLayoutFamily,
  containerWidthFamily,
  containerHeightFamily,
} = globalThis.__react_native_css_reactivity;
