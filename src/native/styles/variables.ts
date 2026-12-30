import type {
  InlineVariable,
  StyleDescriptor,
  StyleFunction,
} from "react-native-css/compiler";
import {
  registeredInheritance,
  registeredInitialValues,
  rootVariables,
  universalVariables,
} from "react-native-css/native-internal";
import {
  isCommaList,
  isDeepEqual,
  isStyleDescriptorArray,
  isStyleFunction,
} from "react-native-css/utilities";

import {
  VAR_SYMBOL,
  type Getter,
  type VariableContextValue,
} from "../reactivity";
import type { ResolveValueOptions, SimpleResolveValue } from "./resolve";
import { dimensionReads, missingTokens, restoreMissingTokens } from "./units";

/** How many var() had no value and no fallback, which makes any variable holding one invalid */
let invalidReferences = 0;

/** What a declaration can give in place of a value: an empty one, as `--a: ;` does, or whatever `unset` would */
const EMPTY = Symbol("empty");
const UNSET = Symbol("unset");
/** Declared, but with a value we can't read, so whatever is behind it in the cascade applies */
const UNREADABLE = Symbol("unreadable");

/** Why a variable gives its reader nothing. Only an empty value keeps the reader from its fallback */
export type Absence = "empty" | "invalid" | "unreadable" | "unset";

export function varResolver(
  resolve: SimpleResolveValue,
  fn: StyleFunction,
  get: Getter,
  options: ResolveValueOptions,
) {
  const {
    variableHistory = (options.variableHistory ??= new Set()),
    variableCycles = (options.variableCycles ??= new Set()),
  } = options;

  const name = variableName(fn[2]);
  if (name === undefined) {
    return;
  }

  // Share the active resolution path with recursive calls. A variable already in a cycle can still close another one
  if (variableHistory.has(name)) {
    markCycle(variableHistory, name, variableCycles);
    return;
  }

  let absence = variableCycles.has(name)
    ? "invalid"
    : options.unsetVariables?.get(name);

  if (absence === undefined) {
    const missingBefore = missingTokens;
    const invalidBefore = invalidReferences;
    const value = readVariable(
      name,
      resolve,
      get,
      options,
      variableHistory,
      variableCycles,
    );
    const isInvalid =
      invalidReferences !== invalidBefore || variableCycles.has(name);
    invalidReferences = invalidBefore;
    if (hasValue(value) && value !== EMPTY) return value;

    absence =
      value === EMPTY
        ? "empty"
        : isInvalid
          ? "invalid"
          : value === UNREADABLE
            ? "unreadable"
            : "unset";
    // Without this, a chain of `--a: var(--b, var(--b))` doubles the work at each level
    (options.unsetVariables ??= new Map()).set(name, absence);
    restoreMissingTokens(missingBefore);
  }

  if (absence === "empty") return;

  // A fallback is no part of the variable's value, so it can read the variable again. It is substituted only when needed
  const fallback = variableFallback(fn[2]);
  if (fallback !== undefined) {
    // `var(--a,)` is replaced by nothing
    return isEmptyList(fallback) ? undefined : resolve(fallback);
  }

  // Ours, such as currentcolor and env(), are never invalid
  if (
    !name.startsWith("__rn-css") &&
    !name.startsWith("react-native-css-") &&
    absence !== "unreadable"
  ) {
    invalidReferences++;
  }
  return;
}

/** The variable's value, or nothing if it has none or is part of a cycle. Counts an invalid reference if it is invalid */
function readVariable(
  name: string,
  resolve: SimpleResolveValue,
  get: Getter,
  options: ResolveValueOptions,
  variableHistory: Set<string>,
  variableCycles: Set<string>,
): unknown {
  const {
    renderGuards,
    inheritedVariables: variables,
    inlineVariables,
  } = options;

  variableHistory.add(name);
  const readsBefore = dimensionReads;
  const invalidBefore = invalidReferences;
  const missingBefore = missingTokens;

  try {
    const own = inlineVariables?.[name] as StyleDescriptor;
    let value = declaredValue(
      resolve(own),
      own,
      name,
      options,
      get,
      invalidBefore,
    );
    if (variableCycles.has(name) || invalidReferences !== invalidBefore) return;
    let isUnreadable = value === UNREADABLE;
    if (hasValue(value)) {
      cache(options, name, value, own, readsBefore, missingBefore);
      return value;
    }

    // A CSS-wide keyword resolves to nothing, and hides every other declaration on the element
    let inheritsExplicitly = false;
    let keyword: unknown =
      value === UNSET
        ? "unset"
        : Array.isArray(own) && own.length === 2
          ? own[1]
          : undefined;
    if (keyword !== undefined) {
      // css-cascade-5 §7.3.3: `unset` is `inherit` on an inheriting property and `initial` on any other
      if (keyword === "unset") {
        keyword = inherits(name, get) ? "inherit" : "initial";
      }

      // `initial` also hides the ancestor's value, leaving the registered initial value or the fallback
      if (keyword === "initial") {
        const initialValue = get(registeredInitialValues(name));
        if (initialValue === undefined) invalidReferences++;
        return resolve(initialValue) ?? undefined;
      }

      inheritsExplicitly = keyword === "inherit";
    }

    // A universal selector declares the variable on this element. It has lower
    // specificity than the element's class declarations, but beats inheritance.
    if (!inheritsExplicitly) {
      const universalValue = get(universalVariables(name));
      value = declaredValue(
        resolve(universalValue),
        universalValue,
        name,
        options,
        get,
        invalidBefore,
      );
      if (variableCycles.has(name) || invalidReferences !== invalidBefore) {
        return;
      }
      isUnreadable ||= value === UNREADABLE;
      if (hasValue(value)) {
        cache(options, name, value, universalValue, readsBefore, missingBefore);
        return value;
      }
    }

    // An ancestor's variables and :root reach an element only by inheritance, which a non-inheriting registration switches off, and an explicit `inherit` switches back on
    // Guards retain the ancestor's raw descriptor, matching the context value.
    // Only record guards when calculateProps actually received inherited context;
    // otherwise testGuards would compare an absence guard against a real context
    // that updateRules never passes back into calculateProps, looping forever.
    const isInheriting = inheritsExplicitly || inherits(name, get);

    if (variables) {
      if (name in variables) {
        if (isInheriting) {
          renderGuards?.push(["v", name, variables[name]]);
          // An ancestor's `initial` computes to the registered initial value, which inherits
          const inherited = isInitial(variables[name])
            ? get(registeredInitialValues(name))
            : variables[name];
          if (inherited === undefined) invalidReferences++;
          value = declaredValue(
            resolve(inherited),
            inherited,
            name,
            options,
            get,
            invalidBefore,
          );
          // An ancestor's guaranteed-invalid value inherits as such, so the reader takes its own fallback
          if (variableCycles.has(name)) return;
          // A typed property was `unset` there instead
          if (value !== UNSET) return value;
        } else {
          renderGuards?.push(["n", name, variables[name]]);
        }
      } else {
        // Guard the absence too, so an ancestor that later provides the variable
        // replaces the :root / fallback value. Use "n" for non-inheriting
        // properties so an ancestor setting them does not trigger a wasted rerender.
        renderGuards?.push([isInheriting ? "v" : "n", name, undefined]);
      }
    }

    if (isInheriting) {
      const rootValue = get(rootVariables(name));
      if (rootValue !== undefined) {
        const substituted = Array.isArray(rootValue)
          ? substituteOwnValues(
              rootValue,
              (reference) => get(rootVariables(reference)),
              get,
            )
          : rootValue;
        value = declaredValue(
          resolve(substituted),
          substituted,
          name,
          options,
          get,
          invalidBefore,
        );
        if (variableCycles.has(name) || invalidReferences !== invalidBefore) {
          return;
        }
        isUnreadable ||= value === UNREADABLE;
        if (hasValue(value)) {
          cache(options, name, value, substituted, readsBefore, missingBefore);
          return value;
        }
      }
    }

    // A registered initial value applies only where no declaration reaches the element
    const initialValue = get(registeredInitialValues(name));
    value = resolve(initialValue);
    if (variableCycles.has(name)) return;
    if (value !== undefined) {
      cache(options, name, value, initialValue, readsBefore, missingBefore);
      return value;
    }
    return isUnreadable ? UNREADABLE : undefined;
  } finally {
    variableHistory.delete(name);
  }
}

/**
 * What a declaration that resolved to `value` gives. If it is invalid, nothing, and the reference stays counted. A typed
 * property is `unset` instead. Our font size and color are left as they resolved
 */
function declaredValue(
  value: unknown,
  declared: StyleDescriptor,
  name: string,
  options: ResolveValueOptions,
  get: Getter,
  invalidBefore: number,
): unknown {
  const isInvalid = invalidReferences !== invalidBefore;
  if (!isInvalid) {
    // A list whose tokens all resolve to nothing is an empty list
    if (value !== undefined && !(Array.isArray(value) && value.length === 0)) {
      return value;
    }
    if (declared === undefined || isKeyword(declared)) return undefined;
    if (!isEmptyValue(declared, options)) return UNREADABLE;
  }

  const isOurs = name.startsWith("__rn-css");
  // Only an initial value shows that a property is typed
  if (!isOurs && get(registeredInitialValues(name)) === undefined) {
    return isInvalid ? undefined : EMPTY;
  }

  invalidReferences = invalidBefore;
  return isOurs ? value : UNSET;
}

/** Whether a declaration that has just resolved to nothing holds an empty value, rather than one we can't read */
export function isEmptyValue(
  declared: StyleDescriptor,
  options: ResolveValueOptions,
): boolean {
  if (!Array.isArray(declared)) return false;
  if (!isStyleFunction(declared)) {
    // An array of tokens in the list is a comma-separated item
    return declared.every(
      (item) =>
        Array.isArray(item) &&
        isStyleFunction(item) &&
        isEmptyValue(item, options),
    );
  }
  if (declared[1] !== "var") return declared[1] === "empty";

  const name = variableName(declared[2]);
  const absence =
    name === undefined ? undefined : options.unsetVariables?.get(name);
  if (absence === "empty") return true;
  if (absence === undefined || absence === "unreadable") return false;

  const fallback = variableFallback(declared[2]);
  return fallback !== undefined && isEmptyValue(fallback, options);
}

function hasValue(value: unknown) {
  return value !== undefined && value !== UNSET && value !== UNREADABLE;
}

function isKeyword(value: StyleDescriptor) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    (value[1] === "initial" || value[1] === "inherit" || value[1] === "unset")
  );
}

function isEmptyList(value: StyleDescriptor) {
  return Array.isArray(value) && value.length === 0;
}

function isInitial(value: unknown) {
  return Array.isArray(value) && value.length === 2 && value[1] === "initial";
}

export function inherits(name: string, get: Getter) {
  return get(registeredInheritance(name));
}

// A value that inherits is computed where it is declared, so its references to non-inheriting properties take that scope's own values
export function substituteOwnValues(
  value: StyleDescriptor,
  ownValue: (name: string) => StyleDescriptor,
  get: Getter,
  history = new Set<string>(),
  cycles = new Set<string>(),
): StyleDescriptor {
  if (!Array.isArray(value)) {
    return value;
  }

  const substitute = (descriptor: StyleDescriptor) =>
    substituteOwnValues(descriptor, ownValue, get, history, cycles);

  if (!isStyleFunction(value)) {
    let substituted: StyleDescriptor[] | undefined;
    value.forEach((item, index) => {
      const substitutedItem = substitute(item);
      if (substitutedItem !== item) {
        substituted ??= [...value];
        substituted[index] = substitutedItem;
      }
    });
    return substituted ?? value;
  }

  const name = value[1] === "var" ? variableName(value[2]) : undefined;

  if (name === undefined) {
    const substitutedArguments = substitute(value[2]);
    return substitutedArguments === value[2]
      ? value
      : withArguments(value, substitutedArguments);
  }

  let fallback = variableFallback(value[2]);

  if (inherits(name, get)) {
    const substitutedFallback = substitute(fallback);
    return substitutedFallback === fallback
      ? value
      : withArguments(value, [name, substitutedFallback]);
  }

  // What replaces the var() here is a value, as in `--a: ;`
  if (isEmptyList(fallback)) fallback = [{}, "empty"];

  if (history.has(name)) {
    markCycle(history, name, cycles);
    return;
  }

  if (cycles.has(name)) {
    return substitute(fallback);
  }

  history.add(name);
  let own: StyleDescriptor;
  try {
    const declared = ownValue(name) ?? get(universalVariables(name));
    // Substituted as it is, `initial` would apply to the variable that reads this one
    own = substitute(
      declared === undefined || isInitial(declared)
        ? get(registeredInitialValues(name))
        : declared,
    );
  } finally {
    history.delete(name);
  }
  // As in varResolver, the fallback can read the variable again, which finds no value without looking it up
  if (own === undefined) cycles.add(name);
  return cycles.has(name) ? substitute(fallback) : own;
}

// Returns whether a value the element publishes differs from the one it published last
export function substituteOwnReferences(
  variables: VariableContextValue,
  ruleVariableNames: Pick<ReadonlyMap<string, unknown>, "has" | "keys">,
  inlineVariables: ReadonlySet<InlineVariable>,
  previous: Readonly<VariableContextValue> | undefined,
  get: Getter,
): boolean {
  // Only inheriting values are rewritten, so a non-inheriting one still reads as declared
  const ownValue = (name: string) =>
    ruleVariableNames.has(name) || declaresInline(inlineVariables, name)
      ? variables[name]
      : undefined;

  let changed = false;

  // An inline vars() value is a value, never a reference, so only the rules' variables need rewriting
  for (const name of ruleVariableNames.keys()) {
    // Read without subscribing: if a later stylesheet flips `inherits` on a name this element publishes, the change is
    // picked up only when the element next updates for another reason. In practice that matters only during Fast Refresh.
    if (registeredInheritance(name).get()) {
      const declared = variables[name];
      const value = substituteOwnValues(declared, ownValue, get);

      if (value !== declared) {
        // The previous descriptor keeps descendants' guards holding while nothing changed
        variables[name] =
          previous && isDeepEqual(previous[name], value)
            ? previous[name]
            : value;
      }
    }

    changed ||= previous?.[name] !== variables[name];
  }

  return changed;
}

function declaresInline(
  inlineVariables: ReadonlySet<InlineVariable>,
  name: string,
) {
  for (const inlineVariable of inlineVariables) {
    if (name in inlineVariable) {
      return true;
    }
  }
  return false;
}

function withArguments(
  styleFunction: StyleFunction,
  functionArguments: StyleDescriptor,
): StyleFunction {
  return styleFunction.length === 4
    ? [styleFunction[0], styleFunction[1], functionArguments, styleFunction[3]]
    : [styleFunction[0], styleFunction[1], functionArguments];
}

function variableName(variableArguments: StyleDescriptor): string | undefined {
  if (typeof variableArguments === "string") {
    return variableArguments;
  }

  return isStyleDescriptorArray(variableArguments) &&
    typeof variableArguments[0] === "string"
    ? variableArguments[0]
    : undefined;
}

function variableFallback(variableArguments: StyleDescriptor): StyleDescriptor {
  return isStyleDescriptorArray(variableArguments)
    ? variableArguments[1]
    : undefined;
}

// Marks only the actual cycle, so a variable that depends on it can still use its own fallback
function markCycle(
  history: ReadonlySet<string>,
  name: string,
  cycles: Set<string>,
) {
  let inCycle = false;
  for (const dependency of history) {
    if (dependency === name) inCycle = true;
    if (inCycle) cycles.add(dependency);
  }
}

/** A number that read a length or a time is cached as it was written, or the next reader would take it for a plain number */
function cache(
  options: ResolveValueOptions,
  name: string,
  value: unknown,
  written: unknown,
  readsBefore: number,
  missingBefore: number,
) {
  if (value === EMPTY) return;
  options.inlineVariables ??= { [VAR_SYMBOL]: "inline" };
  options.inlineVariables[name] =
    typeof value === "number" && dimensionReads !== readsBefore
      ? written
      : missingTokens !== missingBefore
        ? markMissing(value, written)
        : value;
}

/** A cached value with a token missing ends with an empty item, as the compiler writes `5deg,`, so the next reader can tell too */
function markMissing(value: unknown, written: unknown): unknown {
  if (!Array.isArray(value)) return [[value], []];
  // The marker would turn a list of one into its item
  if (value.length < 2) return written;
  return isCommaList(value) ? [...value, []] : [value, []];
}
