import type {
  InlineVariable,
  MediaCondition,
  StyleDescriptor,
  StyleRule,
  StyleRuleSet,
} from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native-internal";
import {
  DIRECTION,
  rulesDependOnDirection,
  Specificity,
  specificityCompareFn,
} from "react-native-css/utilities";

import { testMediaQuery } from "../conditions/media-query";
import {
  isObserved,
  observable,
  weakFamily,
  type Getter,
  type Observable,
  type VariableContextValue,
} from "../reactivity";
import { substituteOwnReferences } from "../styles/variables";
import type { Config } from "./useNativeCss";

const EMPTY_INLINE_VARIABLES: ReadonlySet<InlineVariable> = new Set();
const MAX_TOKEN_CACHE = 2048;
export const MAX_PLAN_CACHE = 2048;

function evictOldest(cache: Map<string, unknown> | Set<string>) {
  const oldest = cache.keys().next().value;
  if (oldest !== undefined) {
    cache.delete(oldest);
  }
}

/**
 * Get a unique number for a weak key. Starts at 1, since `mix32(0)` is 0.
 */
let hashKeyCount = 1;
export const hashKeyFamily = weakFamily(() => hashKeyCount++);

// Murmur3's 32-bit finalizer, so neighbouring ids give unrelated values
export function mix32(x: number): number {
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x;
}

export function mixHashB(h: number): number {
  return mix32(h ^ 0x9e3779b9);
}

// 32 bits of `a` and the top 21 of `b`: 53 bits, exactly representable as a number.
export function finalizeHash(a: number, b: number): number {
  return (a >>> 0) * 0x200000 + (b >>> 11);
}

/**
 * Hash a set of weak keys into a 53-bit integer. Each id is mixed into two 32-bit values summed
 * across the set, so the hash is order-independent without a sort. A collision would hand one
 * element another's styles, but at 53 bits the odds are about n² / 2^54 for n live entries.
 */
export function generateHash(keys: WeakKey[]): number {
  let a = 0;
  let b = 0;
  for (const key of keys) {
    const h = mix32(hashKeyFamily(key));
    a = (a + h) | 0;
    b = (b + mixHashB(h)) | 0;
  }
  return finalizeHash(a, b);
}

const tokenCache = new Map<string, string[]>();
const readUnobserved: Getter = (obs) => obs.get();

export function getTokens(trimmed: string, cacheable = true): string[] {
  const cached = tokenCache.get(trimmed);
  if (cached !== undefined) return cached;
  const tokens = trimmed.split(/\s+/);
  if (cacheable) {
    if (tokenCache.size >= MAX_TOKEN_CACHE) {
      evictOldest(tokenCache);
    }
    tokenCache.set(trimmed, tokens);
  }
  return tokens;
}

export interface VarPlanEntry {
  hash: number;
  variables: VariableContextValue | undefined;
}

export interface ConfigPlanEntry {
  hashA: number;
  hashB: number;
  noVarHash: number;
  /** Per-inheritedVariables cache of { hash, variables } (WeakMap: zero retention after unmount) */
  varStateCache: WeakMap<VariableContextValue, VarPlanEntry> | undefined;
}

export interface StaticClassPlan {
  notifier: Observable<number>;
  ruleReads: [Observable<number>, number];
  /** Pre-sorted by specificity */
  rules: StyleRule[];
  /** Reusable wrapper when rules are already sorted and !usesVariables */
  sortedRulesArg: { sorted: StyleRule[] };
  usesVariables: boolean;
  hasImportant: boolean;
  hasVariableContext: boolean;
  resolvedRuleVars: Record<string, StyleDescriptor> | undefined;
  hashA: number;
  hashB: number;
  lastConfigs: Config[] | undefined;
  lastConfigEntry: ConfigPlanEntry | undefined;
  /** Lazily created when more than one Config[] identity shares this plan (e.g. View + Pressable) */
  configEntries: WeakMap<Config[], ConfigPlanEntry> | undefined;
}

let planCacheVersion = -1;
const staticPlanCache = new Map<string, StaticClassPlan | null>();
const seenClassNames = new Set<string>();

export function hasStaticPlan(key: string): boolean {
  return staticPlanCache.has(key);
}

export function getConfigPlanEntry(
  plan: StaticClassPlan,
  configs: Config[],
): ConfigPlanEntry {
  if (plan.lastConfigs === configs && plan.lastConfigEntry !== undefined) {
    return plan.lastConfigEntry;
  }

  let entry = plan.configEntries?.get(configs);
  if (entry === undefined) {
    const h = mix32(hashKeyFamily(configs));
    const hashA = (plan.hashA + h) | 0;
    const hashB = (plan.hashB + mixHashB(h)) | 0;
    entry = {
      hashA,
      hashB,
      noVarHash: finalizeHash(hashA, hashB),
      varStateCache: plan.usesVariables ? new WeakMap() : undefined,
    };
    if (plan.lastConfigs !== undefined && plan.lastConfigEntry !== undefined) {
      // A second distinct Config[] used this plan — promote both into the WeakMap
      if (plan.configEntries === undefined) {
        plan.configEntries = new WeakMap();
        plan.configEntries.set(plan.lastConfigs, plan.lastConfigEntry);
      }
      plan.configEntries.set(configs, entry);
    }
  }

  plan.lastConfigs = configs;
  plan.lastConfigEntry = entry;
  return entry;
}

export function getVarPlanEntry(
  plan: StaticClassPlan,
  configEntry: ConfigPlanEntry,
  inheritedVariables: VariableContextValue,
): VarPlanEntry {
  const cache = (configEntry.varStateCache ??= new WeakMap());
  let entry = cache.get(inheritedVariables);
  if (entry === undefined) {
    const h = mix32(hashKeyFamily(inheritedVariables));
    const hashA = (configEntry.hashA + h) | 0;
    const hashB = (configEntry.hashB + mixHashB(h)) | 0;
    const entryHash = finalizeHash(hashA, hashB);
    const entryVars = plan.hasVariableContext
      ? plan.resolvedRuleVars
        ? Object.assign({}, inheritedVariables, plan.resolvedRuleVars)
        : inheritedVariables
      : undefined;
    entry = { hash: entryHash, variables: entryVars };
    cache.set(inheritedVariables, entry);
  }
  return entry;
}

export function getStaticClassPlan(
  source: string,
): StaticClassPlan | undefined {
  const version = StyleCollection.version;
  if (typeof version !== "number") {
    return undefined;
  }
  if (planCacheVersion !== version) {
    staticPlanCache.clear();
    seenClassNames.clear();
    planCacheVersion = version;
  }

  // Check raw source first to avoid .trim() when there is no outer whitespace.
  let key = source;
  let cached = staticPlanCache.get(source);
  if (cached === undefined) {
    if (
      source.charCodeAt(0) <= 32 ||
      source.charCodeAt(source.length - 1) <= 32
    ) {
      key = source.trim();
      if (key.length === 0) return undefined;
      cached = staticPlanCache.get(key);
    }
  }

  if (cached === null) {
    return undefined;
  }
  if (cached !== undefined) {
    // An unobserved plan does not receive pushes while unmounted (e.g. after navigating away
    // and flipping colorScheme or orientation). Re-check lazily; if any dependency moved,
    // notifier evicts the stale entry and we rebuild fresh in place to avoid a double render.
    if (!isObserved(cached.notifier)) {
      cached.notifier.get();
      if (staticPlanCache.get(key) === cached) {
        return cached;
      }
    } else {
      return cached;
    }
  }

  // Promote on 2nd occurrence so one-off unique className strings pay zero plan overhead
  if (!seenClassNames.has(key)) {
    if (seenClassNames.size >= MAX_PLAN_CACHE) {
      evictOldest(seenClassNames);
    }
    seenClassNames.add(key);
    return undefined;
  }

  const tokens = getTokens(key, true);
  const classObs: Observable<StyleRuleSet>[] = [];
  const classVals: StyleRuleSet[] = [];
  const seenObs =
    tokens.length > 1 ? new Set<Observable<StyleRuleSet>>() : null;
  let mediaRules: MediaCondition[][] | undefined;
  let mediaResults: boolean[] | undefined;
  const ruleSet = new Set<StyleRule>();
  let usesVariables = false;
  let hasVariableContext = false;
  let hasImportant = false;
  let ruleVars: Record<string, StyleDescriptor> | undefined;
  let ruleVariableNames: Set<string> | undefined;

  for (const token of tokens) {
    const obs = StyleCollection.styles(token);
    const ruleList = obs.get();
    if (!seenObs?.has(obs)) {
      seenObs?.add(obs);
      classObs.push(obs);
      classVals.push(ruleList);
    }

    for (const rule of ruleList) {
      // Component-instance-dependent rules stay on the general path
      if (rule.p || rule.aq || rule.cq || rule.c || rule.a) {
        if (staticPlanCache.size >= MAX_PLAN_CACHE) {
          evictOldest(staticPlanCache);
        }
        staticPlanCache.set(key, null);
        return undefined;
      }

      if (rule.dv) usesVariables = true;
      // Preserve VariableContext.Provider even when a media-gated rule.v doesn't match
      // A pseudo-element's variables are its own, so it publishes none
      const published = rule.pe ? undefined : rule.v;
      if (published) {
        hasVariableContext = true;
        // A direction left to runtime is resolved for the children, which only the general path does
        for (const v of published) {
          if (v[0] === DIRECTION && v[1] !== "ltr" && v[1] !== "rtl") {
            if (staticPlanCache.size >= MAX_PLAN_CACHE) {
              evictOldest(staticPlanCache);
            }
            staticPlanCache.set(key, null);
            return undefined;
          }
        }
      }

      if (rule.m) {
        const matched = testMediaQuery(rule.m, readUnobserved);
        (mediaRules ??= []).push(rule.m);
        (mediaResults ??= []).push(matched);
        if (!matched) continue;
      }

      if (rule.s[Specificity.Important]) {
        hasImportant = true;
      }
      ruleSet.add(rule);
    }
  }

  const rules = Array.from(ruleSet);
  if (rules.length > 1) {
    rules.sort(specificityCompareFn);
  }

  let varDepObs: Observable<unknown, unknown>[] | undefined;
  let varDepVals: unknown[] | undefined;

  if (hasVariableContext) {
    usesVariables = true;
    // In cascade order, so children inherit the winning rule's variables, but never a pseudo-element's
    for (const rule of rules) {
      if (rule.v && !rule.pe) {
        ruleVars ??= {};
        ruleVariableNames ??= new Set();
        for (const v of rule.v) {
          ruleVars[v[0]] = v[1];
          ruleVariableNames.add(v[0]);
        }
      }
    }
    if (ruleVars && ruleVariableNames) {
      let seenVarDeps: Set<Observable<unknown, unknown>> | undefined;
      const planVarGet: Getter = (obs) => {
        const value = obs.get();
        if (!seenVarDeps?.has(obs)) {
          (seenVarDeps ??= new Set()).add(obs);
          (varDepObs ??= []).push(obs);
          (varDepVals ??= []).push(value);
        }
        return value;
      };
      substituteOwnReferences(
        ruleVars as VariableContextValue,
        ruleVariableNames,
        EMPTY_INLINE_VARIABLES,
        undefined,
        planVarGet,
      );
    }
  }

  let hashA = 0;
  let hashB = 0;
  for (const rule of rules) {
    const h = mix32(hashKeyFamily(rule));
    hashA = (hashA + h) | 0;
    hashB = (hashB + mixHashB(h)) | 0;
  }

  // The element's direction is an inherited variable
  usesVariables ||= rulesDependOnDirection(rules);

  let rev = 0;
  let plan: StaticClassPlan | undefined = undefined;
  const notifier = observable<number>((read) => {
    for (let i = 0; i < classObs.length; i++) {
      const obs = classObs[i];
      if (obs !== undefined && read(obs) !== classVals[i]) {
        rev++;
        if (plan !== undefined && staticPlanCache.get(key) === plan) {
          staticPlanCache.delete(key);
        }
        return rev;
      }
    }
    if (mediaRules && mediaResults) {
      for (let i = 0; i < mediaRules.length; i++) {
        const mediaRule = mediaRules[i];
        if (
          mediaRule !== undefined &&
          testMediaQuery(mediaRule, read) !== mediaResults[i]
        ) {
          rev++;
          if (plan !== undefined && staticPlanCache.get(key) === plan) {
            staticPlanCache.delete(key);
          }
          return rev;
        }
      }
    }
    if (varDepObs && varDepVals) {
      for (let i = 0; i < varDepObs.length; i++) {
        const depObs = varDepObs[i];
        if (depObs !== undefined && read(depObs) !== varDepVals[i]) {
          rev++;
          if (plan !== undefined && staticPlanCache.get(key) === plan) {
            staticPlanCache.delete(key);
          }
          return rev;
        }
      }
    }
    return rev;
  });

  // Prime notifier so its initial version and sources are established
  notifier.get();

  plan = {
    notifier,
    ruleReads: [notifier, notifier.version],
    rules,
    sortedRulesArg: { sorted: rules },
    usesVariables,
    hasImportant,
    hasVariableContext,
    resolvedRuleVars: ruleVars,
    hashA,
    hashB,
    lastConfigs: undefined,
    lastConfigEntry: undefined,
    configEntries: undefined,
  };

  if (staticPlanCache.size >= MAX_PLAN_CACHE) {
    evictOldest(staticPlanCache);
  }
  staticPlanCache.set(key, plan);
  return plan;
}
