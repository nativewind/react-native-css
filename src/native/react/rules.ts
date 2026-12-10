/* eslint-disable */
import type {
  InlineVariable,
  MediaCondition,
  StyleDescriptor,
  StyleRule,
  StyleRuleSet,
} from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native-internal";
import { Specificity, specificityCompareFn } from "react-native-css/utilities";

import { testRule } from "../conditions";
import { DEFAULT_CONTAINER_NAME } from "../conditions/container-query";
import {
  hasSpecialStyleEntry,
  INLINE_RULE_SYMBOL,
  NO_SPECIAL_STYLE,
  type RenderGuard,
} from "../conditions/guards";
import { testMediaQuery } from "../conditions/media-query";
import { getDeepPath } from "../objects";
import {
  activeFamily,
  containerLayoutFamily,
  EMPTY_READS,
  focusFamily,
  hoverFamily,
  observable,
  readSameObservables,
  recordRead,
  VAR_SYMBOL,
  weakFamily,
  type ContainerContextValue,
  type Getter,
  type Observable,
  type RenderReads,
  type VariableContextValue,
} from "../reactivity";
import { stylesFamily } from "../styles";
import { substituteOwnReferences } from "../styles/variables";
import {
  INTERACTION_ACTIVE,
  INTERACTION_FOCUS,
  INTERACTION_HOVER,
  INTERACTION_LAYOUT,
  type ComponentState,
  type Config,
} from "./useNativeCss";

export { INLINE_RULE_SYMBOL };

const EMPTY_INLINE_VARIABLES: ReadonlySet<InlineVariable> = new Set();
const MAX_TOKEN_CACHE = 2048;
export const MAX_PLAN_CACHE = 2048;

function evictOldest(cache: Map<string, any> | Set<string>) {
  const oldest = cache.keys().next().value;
  if (oldest !== undefined) {
    cache.delete(oldest);
  }
}

const tokenCache = new Map<string, string[]>();
const readUnobserved: Getter = (obs) => obs.get();

function getTokens(trimmed: string, cacheable = true): string[] {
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

type VarPlanEntry = {
  hash: number;
  variables: VariableContextValue | undefined;
};

type StaticClassPlan = {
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
  lastConfigHashA: number;
  lastConfigHashB: number;
  lastNoVarHash: number;
  /** Per-inheritedVariables cache of { hash, variables } for lastConfigs (WeakMap: zero retention after unmount) */
  varStateCache: WeakMap<VariableContextValue, VarPlanEntry> | undefined;
};

let planCacheVersion = -1;
const staticPlanCache = new Map<string, StaticClassPlan | null>();
const seenClassNames = new Set<string>();

function getStaticClassPlan(source: string): StaticClassPlan | undefined {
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
  let cached = staticPlanCache.get(source);
  if (cached !== undefined) {
    return cached ?? undefined;
  }

  let key = source;
  if (
    source.charCodeAt(0) <= 32 ||
    source.charCodeAt(source.length - 1) <= 32
  ) {
    key = source.trim();
    if (key.length === 0) return undefined;
    cached = staticPlanCache.get(key);
    if (cached !== undefined) {
      return cached ?? undefined;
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

  for (let i = 0; i < tokens.length; i++) {
    const obs = StyleCollection.styles(tokens[i]!);
    const ruleList = obs.get();
    if (!seenObs || !seenObs.has(obs)) {
      seenObs?.add(obs);
      classObs.push(obs);
      classVals.push(ruleList);
    }

    for (let r = 0; r < ruleList.length; r++) {
      const rule = ruleList[r]!;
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
      if (rule.v) hasVariableContext = true;

      if (rule.m) {
        const matched = testMediaQuery(rule.m, readUnobserved);
        (mediaRules ??= []).push(rule.m);
        (mediaResults ??= []).push(matched);
        if (!matched) continue;
      }

      if (rule.v) {
        ruleVars ??= {};
        ruleVariableNames ??= new Set();
        for (let vIdx = 0; vIdx < rule.v.length; vIdx++) {
          const v = rule.v[vIdx]!;
          ruleVars[v[0]] = v[1];
          ruleVariableNames.add(v[0]);
        }
      }

      if (rule.s?.[Specificity.Important]) {
        hasImportant = true;
      }
      ruleSet.add(rule);
    }
  }

  let varDepObs: Observable<any, any>[] | undefined;
  let varDepVals: unknown[] | undefined;

  if (hasVariableContext) {
    usesVariables = true;
    if (ruleVars && ruleVariableNames) {
      let seenVarDeps: Set<Observable<any, any>> | undefined;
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

  const rules = Array.from(ruleSet);
  if (rules.length > 1) {
    rules.sort(specificityCompareFn);
  }

  let hashA = 0;
  let hashB = 0;
  for (let i = 0; i < rules.length; i++) {
    const h = mix32(hashKeyFamily(rules[i]!));
    hashA = (hashA + h) | 0;
    hashB = (hashB + mix32(h ^ 0x9e3779b9)) | 0;
  }

  let rev = 0;
  let plan: StaticClassPlan;
  const notifier = observable<number>((read) => {
    for (let i = 0; i < classObs.length; i++) {
      if (read(classObs[i]!) !== classVals[i]) {
        rev++;
        if (staticPlanCache.get(key) === plan) {
          staticPlanCache.delete(key);
        }
        return rev;
      }
    }
    if (mediaRules) {
      for (let i = 0; i < mediaRules.length; i++) {
        if (testMediaQuery(mediaRules[i]!, read) !== mediaResults![i]) {
          rev++;
          if (staticPlanCache.get(key) === plan) {
            staticPlanCache.delete(key);
          }
          return rev;
        }
      }
    }
    if (varDepObs) {
      for (let i = 0; i < varDepObs.length; i++) {
        if (read(varDepObs[i]!) !== varDepVals![i]) {
          rev++;
          if (staticPlanCache.get(key) === plan) {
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
    lastConfigHashA: 0,
    lastConfigHashB: 0,
    lastNoVarHash: 0,
    varStateCache: undefined,
  };

  if (staticPlanCache.size >= MAX_PLAN_CACHE) {
    evictOldest(staticPlanCache);
  }
  staticPlanCache.set(key, plan);
  return plan;
}

export function updateRules(
  state: ComponentState,
  // Either update the state with new props or use the current props
  currentProps = state.currentProps,
  inheritedVariables = state.inheritedVariables,
  inheritedContainers = state.inheritedContainers,
  forceUpdate = false,
  isRerender = true,
): ComponentState {
  const configs = state.configs;

  // Fast path: single default-style config with a cached static / rule.v / rule.m className plan.
  // Skip when a slow-path ruleEffect.run() fires so an unmoved media/rule check
  // compares against the same ruleReads shape and avoids a spurious re-render.
  if (
    configs.length === 1 &&
    !state.containers &&
    !state.animated &&
    !state.pressable &&
    !state.interactions &&
    (!isRerender || forceUpdate || state.isPlanState)
  ) {
    const config = configs[0]!;
    const target = config.target;
    if (
      target === "style" ||
      (Array.isArray(target) && target.length === 1 && target[0] === "style")
    ) {
      const source = currentProps?.[config.source];
      const styleProp = currentProps?.style;
      if (
        typeof source === "string" &&
        source.length > 0 &&
        !hasSpecialStyleEntry(styleProp)
      ) {
        const plan = getStaticClassPlan(source);
        if (plan !== undefined) {
          if (plan.lastConfigs !== configs) {
            const h = mix32(hashKeyFamily(configs));
            const a = (plan.hashA + h) | 0;
            const b = (plan.hashB + mix32(h ^ 0x9e3779b9)) | 0;
            plan.lastConfigs = configs;
            plan.lastConfigHashA = a;
            plan.lastConfigHashB = b;
            plan.lastNoVarHash = (a >>> 0) * 0x200000 + (b >>> 11);
            plan.varStateCache = plan.usesVariables
              ? new WeakMap()
              : undefined;
          }

          let hash: number;
          let variables: VariableContextValue | undefined;
          if (plan.usesVariables) {
            let entry = plan.varStateCache!.get(inheritedVariables);
            if (entry === undefined) {
              const h = mix32(hashKeyFamily(inheritedVariables));
              const a = (plan.lastConfigHashA + h) | 0;
              const b = (plan.lastConfigHashB + mix32(h ^ 0x9e3779b9)) | 0;
              const entryHash = (a >>> 0) * 0x200000 + (b >>> 11);
              const entryVars = plan.hasVariableContext
                ? plan.resolvedRuleVars
                  ? Object.assign(
                      {},
                      inheritedVariables,
                      plan.resolvedRuleVars,
                    )
                  : inheritedVariables
                : undefined;
              entry = { hash: entryHash, variables: entryVars };
              plan.varStateCache!.set(inheritedVariables, entry);
            }
            hash = entry.hash;
            variables = entry.variables;
          } else {
            hash = plan.lastNoVarHash;
          }

          if (process.env.NODE_ENV !== "production" && isRerender) {
            if (Boolean(variables) !== Boolean(state.variables)) {
              console.log(
                `ReactNativeCss: className '${source}' added or removed a variable after the initial render. This causes the components state to be reset and all children be re-mounted. Use the className 'will-change-variable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
              );
            }
          }

          if (plan.ruleReads[1] !== plan.notifier.version) {
            plan.ruleReads = [plan.notifier, plan.notifier.version];
          }
          const ruleReads = plan.ruleReads;

          const stylesObs =
            plan.rules.length === 0 && !state.stylesObs
              ? undefined
              : (stylesFamily.get(hash) ??
                stylesFamily(
                  hash,
                  plan.usesVariables
                    ? plan.hasImportant
                      ? [...plan.rules, inheritedVariables]
                      : { sorted: [...plan.rules, inheritedVariables] }
                    : plan.sortedRulesArg,
                ));

          if (state.stylesObs === stylesObs && variables === state.variables) {
            if (
              !forceUpdate &&
              (state.ruleReads === ruleReads ||
                readSameObservables(state.ruleReads, ruleReads))
            ) {
              return state;
            }
            return {
              ...state,
              currentProps,
              inheritedVariables,
              inheritedContainers,
              variables,
              guards: undefined,
              fastSource: config.source,
              fastSourceValue: source,
              fastStyleTarget: "style",
              isPlanState: true,
              ruleReads: forceUpdate ? [...ruleReads] : ruleReads,
            };
          }

          return {
            ...state,
            currentProps,
            inheritedVariables,
            inheritedContainers,
            stylesObs,
            variables,
            guards: undefined,
            fastSource: config.source,
            fastSourceValue: source,
            fastStyleTarget: "style",
            animated: false,
            pressable: false,
            interactions: 0,
            isPlanState: true,
            ruleReads,
          };
        }
      }
    }
  }

  // React may discard the render this pass runs in, so it subscribes nothing and the commit observes what it read.
  // Allocate reads lazily so unstyled views share EMPTY_READS, and only create a Getter closure if needed.
  let ruleReadsArr: unknown[] | undefined;
  let readGetter: Getter | undefined;
  const getRead: () => Getter = () =>
    (readGetter ??= (obs) => recordRead((ruleReadsArr ??= []), obs));

  const canUseScalarGuards = configs.length === 1;
  let guards: RenderGuard[] | undefined = canUseScalarGuards ? undefined : [];
  let fastSource: string | undefined;
  let fastSourceValue: any;
  let fastStyleTarget: string | undefined;

  const rules = new Set<StyleRule | InlineVariable | VariableContextValue>();

  let usesVariables = false;

  let variables: VariableContextValue | undefined;
  let ruleVariableNames: Set<string> | undefined;
  let publishedChanged = false;
  let containers: ContainerContextValue | undefined;
  const inlineVariables = new Set<InlineVariable>();

  let animated = false;
  let pressable = false;
  let checkedInteractions = false;

  for (const config of configs) {
    const source = currentProps?.[config.source];
    const isShallowTarget =
      typeof config.target === "string" ||
      (Array.isArray(config.target) && config.target.length === 1);
    const shallowTarget = Array.isArray(config.target)
      ? config.target[0]
      : config.target;
    const isDefaultStyleTarget = isShallowTarget && shallowTarget === "style";

    if (!canUseScalarGuards) {
      guards!.push(["a", config.source, source]);
      if (shallowTarget && !isShallowTarget) {
        guards!.push(["a", shallowTarget, currentProps?.[shallowTarget]]);
      }
    }

    const styleRuleSet = [];

    if (typeof source === "string" && source.length > 0) {
      const trimmed =
        source.charCodeAt(0) <= 32 ||
        source.charCodeAt(source.length - 1) <= 32
          ? source.trim()
          : source;
      if (trimmed.length > 0) {
        const classNames = getTokens(trimmed, staticPlanCache.has(trimmed));
        ruleReadsArr ??= [];
        for (let i = 0; i < classNames.length; i++) {
          styleRuleSet.push(
            ...recordRead(ruleReadsArr, StyleCollection.styles(classNames[i]!)),
          );
        }
      }
    }

    let hadSpecialTarget = false;
    const target = getDeepPath(currentProps, config.target);
    if (target) {
      if (Array.isArray(target)) {
        for (const item of target) {
          // undefined or falsy is allowed in the style array
          if (!item || typeof item !== "object") {
            continue;
          }

          if (VAR_SYMBOL in item) {
            hadSpecialTarget = true;
            inlineVariables.add(item);
          } else if (
            INLINE_RULE_SYMBOL in item &&
            typeof item[INLINE_RULE_SYMBOL] === "string"
          ) {
            hadSpecialTarget = true;
            pushInlineRule(getRead(), item, styleRuleSet);
          }
        }
      } else if (
        config.target &&
        typeof target === "object" &&
        target &&
        VAR_SYMBOL in target
      ) {
        hadSpecialTarget = true;
        inlineVariables.add(target);
      } else if (
        typeof target === "object" &&
        INLINE_RULE_SYMBOL in target &&
        typeof target[INLINE_RULE_SYMBOL] === "string"
      ) {
        hadSpecialTarget = true;
        pushInlineRule(getRead(), target, styleRuleSet);
      }
    }

    if (!canUseScalarGuards) {
      if (shallowTarget && isShallowTarget && shallowTarget !== config.source) {
        guards!.push([
          "s",
          shallowTarget,
          hadSpecialTarget ? target : NO_SPECIAL_STYLE,
        ]);
      }
    }

    let ruleGuards: RenderGuard[] | undefined;

    for (let rule of styleRuleSet) {
      usesVariables ||= Boolean(rule.dv);

      // We do this even if the rule doesn't match so we can maintain a consistent render tree
      // We we need to inject React context
      if (rule.a) animated = true;

      if (rule.v) {
        variables ??= inheritedVariables;
      }

      if (rule.c) {
        containers ??= inheritedContainers;
        activeFamily(state.ruleEffectGetter);
        checkedInteractions = true;
      }

      if (rule.p) {
        checkedInteractions = true;
      }

      if (
        (rule.p || rule.m || rule.aq || rule.cq) &&
        !testRule(
          rule,
          state.ruleEffectGetter,
          getRead(),
          currentProps,
          guards ?? (ruleGuards ??= []),
          inheritedContainers,
        )
      ) {
        continue;
      }

      if (rule.v) {
        if (variables === inheritedVariables) {
          variables = { ...inheritedVariables };
        }

        ruleVariableNames ??= new Set();
        for (const v of rule.v) {
          variables![v[0]] = v[1];
          ruleVariableNames.add(v[0]);
        }
      }

      if (rule.c) {
        // We're going to set a value, so we need to create a new object
        if (containers === inheritedContainers) {
          containers = {
            ...inheritedContainers,
            // This container becomes the default container
            [DEFAULT_CONTAINER_NAME]: {
              key: state.ruleEffectGetter,
              props: currentProps,
            },
          };
        }

        // This this component as the named container
        for (const name of rule.c) {
          containers![name] = {
            key: state.ruleEffectGetter,
            props: currentProps,
          };
        }

        // Enable hover/active/focus/layout handlers
        hoverFamily(state.ruleEffectGetter);
        activeFamily(state.ruleEffectGetter);
        focusFamily(state.ruleEffectGetter);
        containerLayoutFamily(state.ruleEffectGetter);
      }

      if (rule.a) {
        animated = true;
      }

      // Rules normally target style. If the target is not style (nor ["style"]), create a variation.
      if (!isDefaultStyleTarget) {
        rule = getRuleVariation(rule)(config);
      }

      // Add the rule to the set and update the hash
      rules.add(rule);
    }

    if (canUseScalarGuards) {
      const hasRuleGuards = ruleGuards !== undefined && ruleGuards.length > 0;
      if (isShallowTarget && !hadSpecialTarget && !hasRuleGuards) {
        fastSource = config.source;
        fastSourceValue = source;
        fastStyleTarget =
          shallowTarget && shallowTarget !== config.source
            ? shallowTarget
            : undefined;
      } else {
        guards = [["a", config.source, source]];
        if (shallowTarget && !isShallowTarget) {
          guards.push(["a", shallowTarget, currentProps?.[shallowTarget]]);
        } else if (
          shallowTarget &&
          isShallowTarget &&
          shallowTarget !== config.source
        ) {
          guards.push([
            "s",
            shallowTarget,
            hadSpecialTarget ? target : NO_SPECIAL_STYLE,
          ]);
        }
        if (hasRuleGuards) {
          guards.push(...ruleGuards!);
        }
      }
    }

    if (process.env.NODE_ENV !== "production") {
      if (isRerender) {
        const pressable = activeFamily.has(state.ruleEffectGetter);

        if (Boolean(variables) !== Boolean(state.variables)) {
          console.log(
            `ReactNativeCss: className '${source}' added or removed a variable after the initial render. This causes the components state to be reset and all children be re-mounted. Use the className 'will-change-variable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
          );
        } else if (Boolean(containers) !== Boolean(state.containers)) {
          console.log(
            `ReactNativeCss: className '${source}' added or removed a container after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-container' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
          );
        } else if (animated !== state.animated) {
          console.log(
            `ReactNativeCss: className '${source}' added or removed an animation after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-animation' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
          );
        } else if (pressable !== state.pressable) {
          console.log(
            `ReactNativeCss: className '${source}' added or removed a pressable state after the initial render. This causes the components state to be reset and all children be re-mounted. This will cause unexpected behavior. Use the className 'will-change-pressable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
          );
        }
      }
    }
  }

  if (forceUpdate) {
    state = {
      ...state,
      guards,
      fastSource,
      fastSourceValue,
      fastStyleTarget,
      isPlanState: false,
      currentProps,
      inheritedVariables,
      inheritedContainers,
    };
  }

  let interactions = state.interactions ?? 0;
  if (checkedInteractions) {
    if (
      !(interactions & INTERACTION_HOVER) &&
      hoverFamily.has(state.ruleEffectGetter)
    ) {
      interactions |= INTERACTION_HOVER;
    }
    if (
      !(interactions & INTERACTION_ACTIVE) &&
      activeFamily.has(state.ruleEffectGetter)
    ) {
      interactions |= INTERACTION_ACTIVE;
    }
    if (
      !(interactions & INTERACTION_FOCUS) &&
      focusFamily.has(state.ruleEffectGetter)
    ) {
      interactions |= INTERACTION_FOCUS;
    }
    if (
      !(interactions & INTERACTION_LAYOUT) &&
      containerLayoutFamily.has(state.ruleEffectGetter)
    ) {
      interactions |= INTERACTION_LAYOUT;
    }
  }
  pressable = Boolean(interactions & INTERACTION_ACTIVE);

  const ruleReads: RenderReads = ruleReadsArr ?? EMPTY_READS;

  if (!rules.size && !state.stylesObs && !inlineVariables.size) {
    return {
      ...state,
      currentProps,
      inheritedVariables,
      inheritedContainers,
      guards,
      fastSource,
      fastSourceValue,
      fastStyleTarget,
      animated,
      pressable,
      interactions,
      isPlanState: false,
      variables,
      containers,
      // Fresh [] forces useLayoutEffect([ruleReads, stylesObs]) to re-run and refresh ruleEffect.committed
      ruleReads: forceUpdate && ruleReads === EMPTY_READS ? [] : ruleReads,
    };
  }

  if (usesVariables || variables || inlineVariables.size) {
    rules.add(inheritedVariables);

    if (inlineVariables.size) {
      variables = Object.assign(
        {},
        inheritedVariables,
        variables,
        ...Array.from(inlineVariables),
        { [VAR_SYMBOL]: true },
      );
    }

    if (variables && ruleVariableNames) {
      publishedChanged = substituteOwnReferences(
        variables,
        ruleVariableNames,
        inlineVariables,
        state.variables,
        getRead(),
      );
    }

    for (const variable of inlineVariables) {
      rules.add(variable);
    }
  }

  // Generate a StyleObservable for this unique set of rules / variables.
  // Style guards are read lazily by testGuards() on subsequent renders, avoiding
  // an extra stylesObs.get() and array copy during updateRules().
  const stylesObs = stylesFamily(generateStateHash(state, rules), rules);

  // If these are the same styles with no inline variables, we can skip the update.
  // When forceUpdate created a new state (changed currentProps/guards), return a
  // fresh ruleReads so the commit effect refreshes ruleEffect.committed.
  if (
    state.stylesObs === stylesObs &&
    !inlineVariables.size &&
    !publishedChanged &&
    interactions === (state.interactions ?? 0)
  ) {
    return !forceUpdate && readSameObservables(state.ruleReads, ruleReads)
      ? state
      : {
          ...state,
          // Fresh [] forces useLayoutEffect([ruleReads, stylesObs]) to re-run and refresh ruleEffect.committed
          ruleReads:
            forceUpdate && ruleReads === EMPTY_READS ? [] : ruleReads,
        };
  }

  return {
    ...state,
    currentProps,
    inheritedVariables,
    inheritedContainers,
    stylesObs,
    variables,
    containers,
    guards,
    fastSource,
    fastSourceValue,
    fastStyleTarget,
    animated,
    pressable,
    interactions,
    isPlanState: false,
    ruleReads,
  };
}

/**
 * Create variations of a style rule based on the config.
 * Cache for reference equality.
 */
const getRuleVariation = weakFamily((rule: StyleRule) => {
  return weakFamily((config: Config): StyleRule => {
    return { ...rule, target: config.target };
  });
});

function pushInlineRule(read: Getter, item: any, styleRuleSet: StyleRule[]) {
  for (const className of item[INLINE_RULE_SYMBOL].split(/\s+/)) {
    let inlineRuleSet = read(StyleCollection.styles(className));

    for (let rule of inlineRuleSet) {
      styleRuleSet.push(rule);
    }
  }
}

/**
 * Get a unique number for a weak key. Starts at 1, since `mix32(0)` is 0.
 */
let hashKeyCount = 1;
const hashKeyFamily = weakFamily(() => hashKeyCount++);

export function generateStateHash(
  state: ComponentState,
  iterableKeys: Iterable<WeakKey>,
): number {
  return generateHash([state.configs, ...iterableKeys]);
}

// Murmur3's 32-bit finalizer, so neighbouring ids give unrelated values
function mix32(x: number) {
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x;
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
    b = (b + mix32(h ^ 0x9e3779b9)) | 0;
  }
  // 32 bits of `a` and the top 21 of `b`: 53 bits, exactly representable as a number.
  return (a >>> 0) * 0x200000 + (b >>> 11);
}
