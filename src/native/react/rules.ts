/* eslint-disable */
import type {
  InlineVariable,
  StyleDescriptor,
  StyleRule,
} from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native-internal";
import {
  dependsOnDirection,
  DIRECTION,
  inlineSpecificity,
  isDirection,
  Specificity,
  specificityCompareFn,
} from "react-native-css/utilities";

import { testRule } from "../conditions";
import { DEFAULT_CONTAINER_NAME } from "../conditions/container-query";
import {
  hasSpecialStyleEntry,
  INLINE_RULE_SYMBOL,
  inlineDirection,
  NO_SPECIAL_STYLE,
  type RenderGuard,
  sameGuards,
  specialStyleKey,
} from "../conditions/guards";
import { getDeepPath } from "../objects";
import {
  activeFamily,
  containerLayoutFamily,
  EMPTY_READS,
  focusFamily,
  hoverFamily,
  readSameObservables,
  recordRead,
  VAR_SYMBOL,
  weakFamily,
  type Getter,
  type RenderReads,
  type VariableContextValue,
} from "../reactivity";
import { stylesFamily } from "../styles";
import { resolveValue } from "../styles/resolve";
import { substituteOwnReferences } from "../styles/variables";
import {
  generateHash,
  getConfigPlanEntry,
  getStaticClassPlan,
  getTokens,
  getVarPlanEntry,
  hasStaticPlan,
  MAX_PLAN_CACHE,
} from "./static-plan";
import {
  INTERACTION_ACTIVE,
  INTERACTION_FOCUS,
  INTERACTION_HOVER,
  INTERACTION_LAYOUT,
  PROVIDES_DIRECTION,
  type ComponentState,
  type Config,
} from "./useNativeCss";

export { generateHash, INLINE_RULE_SYMBOL, MAX_PLAN_CACHE };

// Read for every rule, and an import is slower to read
const EdgeWrites = Specificity.EdgeWrites;
const PseudoElements = Specificity.PseudoElements;

function warnVariableChange(source: unknown) {
  console.log(
    `ReactNativeCss: className '${source}' added or removed a variable after the initial render. This causes the components state to be reset and all children be re-mounted. Use the className 'will-change-variable' to avoid this warning. If this was caused by sibling components being added/removed, use a 'key' prop so React can track the component correctly.`,
  );
}

function warnDirectionAdded() {
  console.log(
    `ReactNativeCss: an inline style added a direction after the initial render. This causes the components state to be reset and all children be re-mounted. To avoid this, give the style a direction from the start, such as { direction: isRTL ? "rtl" : undefined }, or use the className 'will-change-variable'.`,
  );
}

export function updateRules(
  state: ComponentState,
  // Either update the state with new props or use the current props
  currentProps = state.currentProps,
  inheritedVariables = state.inheritedVariables,
  inheritedContainers = state.inheritedContainers,
  forceUpdate = false,
  isRerender = true,
  // Nothing the element's own styles read has changed, so only what it publishes is derived again
  keepStyles = false,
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
          const configEntry = getConfigPlanEntry(plan, configs);

          let hash: number;
          let variables: VariableContextValue | undefined;
          if (plan.usesVariables) {
            const entry = getVarPlanEntry(
              plan,
              configEntry,
              inheritedVariables,
            );
            hash = entry.hash;
            variables = entry.variables;
          } else {
            hash = configEntry.noVarHash;
          }

          if (process.env.NODE_ENV !== "production" && isRerender) {
            if (
              !config.keepsProvider &&
              Boolean(variables) !== Boolean(state.variables)
            ) {
              warnVariableChange(source);
            }
          }

          if (keepStyles) {
            return {
              ...state,
              currentProps,
              inheritedVariables,
              inheritedContainers,
              variables,
              // Not the fast guards, so testGuards also compares what the kept styles read
              guards: [
                ["a", config.source, source],
                ["s", "style", NO_SPECIAL_STYLE],
              ],
              fastSource: undefined,
            };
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
              ruleReads,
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

  const weakKey = state.ruleEffect;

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
  let writtenEdges = 0;

  // Dropping the provider would remount the children, so one an inline direction added stays
  let providesDirection = state.interactions
    ? state.interactions & PROVIDES_DIRECTION
    : 0;
  let variables: VariableContextValue | undefined = providesDirection
    ? inheritedVariables
    : undefined;
  // Each variable the rules set, with the rule its value came from
  let ruleVariables: Map<string, StyleRule> | undefined;
  // What an earlier className prop set as the direction, which a later one's children inherit through it
  let outerDirection: StyleDescriptor;
  let publishedChanged = false;
  let containers: string[] | undefined;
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
        source.charCodeAt(0) <= 32 || source.charCodeAt(source.length - 1) <= 32
          ? source.trim()
          : source;
      if (trimmed.length > 0) {
        const classNames = getTokens(trimmed, hasStaticPlan(trimmed));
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

      const direction = inlineDirection(target);
      if (direction !== undefined) {
        hadSpecialTarget = true;
        // A key without a value also provides, so that a direction can come and go without remounting the children
        providesDirection = PROVIDES_DIRECTION;
        variables ??= inheritedVariables;
        // It joins the cascade as a rule, above the classes and below an !important one
        styleRuleSet.push(
          direction === "ltr"
            ? ltrRule
            : direction === "rtl"
              ? rtlRule
              : unsetDirectionRule,
        );
      }
    }

    if (!canUseScalarGuards) {
      if (shallowTarget && isShallowTarget && shallowTarget !== config.source) {
        guards!.push(["s", shallowTarget, specialStyleKey(target)]);
      }
    }

    let ruleGuards: RenderGuard[] | undefined;

    for (let rule of styleRuleSet) {
      usesVariables ||= Boolean(rule.dv);

      // We do this even if the rule doesn't match so we can maintain a consistent render tree
      // We we need to inject React context
      if (rule.a) animated = true;

      // A pseudo-element's variables are its own and never reach the element's children
      const publishesVariables = Boolean(rule.v) && !rule.pe;

      if (publishesVariables) {
        variables ??= inheritedVariables;
      }

      if (rule.c) {
        containers ??= [];
        activeFamily(weakKey);
        checkedInteractions = true;
      }

      if (rule.p) {
        checkedInteractions = true;
      }

      if (
        (rule.p || rule.m || rule.aq || rule.cq) &&
        !testRule(
          rule,
          weakKey,
          getRead(),
          currentProps,
          guards ?? (ruleGuards ??= []),
          inheritedContainers,
        )
      ) {
        continue;
      }

      if (publishesVariables && rule.v) {
        if (variables === inheritedVariables) {
          variables = { ...inheritedVariables };
        }

        // Children never inherit a pseudo-element's variables
        const ownVariables = rule.s[PseudoElements] ? [] : rule.v;

        ruleVariables ??= new Map();
        for (const v of ownVariables) {
          // Children inherit the winning rule's value, wherever its class is in the className. Between className props, the later one wins
          const setBy = ruleVariables.get(v[0]);
          if (
            setBy !== undefined &&
            specificityCompareFn(setBy, rule) > 0 &&
            styleRuleSet.includes(setBy)
          ) {
            continue;
          }
          if (
            v[0] === DIRECTION &&
            setBy !== undefined &&
            !styleRuleSet.includes(setBy)
          ) {
            outerDirection = variables![DIRECTION] as StyleDescriptor;
          }
          variables![v[0]] = v[1];
          ruleVariables.set(v[0], rule);
        }
      }

      if (rule.c) {
        // This container becomes the default container
        if (containers!.length === 0) containers!.push(DEFAULT_CONTAINER_NAME);
        containers!.push(...rule.c);

        // Enable hover/active/focus/layout handlers
        hoverFamily(weakKey);
        activeFamily(weakKey);
        focusFamily(weakKey);
        containerLayoutFamily(weakKey);
      }

      if (rule.a) {
        animated = true;
      }

      // Rules normally target style. If the target is not style (nor ["style"]), create a variation.
      if (!isDefaultStyleTarget) {
        rule = getRuleVariation(rule)(config);
      }

      // Most rules set no edge and have a shorter specificity. Hermes is slow to read past the end of an array
      const specificity = rule.s;
      if (specificity.length > EdgeWrites) {
        writtenEdges |= specificity[EdgeWrites]!;
      }

      // Add the rule to the set and update the hash
      rules.add(rule);
    }

    if (canUseScalarGuards) {
      const hasRuleGuards = ruleGuards !== undefined && ruleGuards.length > 0;
      // Kept styles never use the fast guards, so testGuards also compares what they read
      if (
        !keepStyles &&
        isShallowTarget &&
        !hadSpecialTarget &&
        !hasRuleGuards
      ) {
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
          guards.push(["s", shallowTarget, specialStyleKey(target)]);
        }
        if (hasRuleGuards) {
          guards.push(...ruleGuards!);
        }
      }
    }

    if (process.env.NODE_ENV !== "production") {
      // Kept styles mean the element's own props and rules are unchanged, so it can't have added or removed anything
      if (isRerender && !keepStyles) {
        const pressable = activeFamily.has(weakKey);

        if (
          !config.keepsProvider &&
          Boolean(variables) !== Boolean(state.variables)
        ) {
          if (providesDirection) {
            warnDirectionAdded();
          } else {
            warnVariableChange(source);
          }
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

  const inheritedChanged = inheritedVariables !== state.inheritedVariables;

  if (forceUpdate && !keepStyles) {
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

  let interactions = (state.interactions ?? 0) | providesDirection;
  if (checkedInteractions) {
    if (!(interactions & INTERACTION_HOVER) && hoverFamily.has(weakKey)) {
      interactions |= INTERACTION_HOVER;
    }
    if (!(interactions & INTERACTION_ACTIVE) && activeFamily.has(weakKey)) {
      interactions |= INTERACTION_ACTIVE;
    }
    if (!(interactions & INTERACTION_FOCUS) && focusFamily.has(weakKey)) {
      interactions |= INTERACTION_FOCUS;
    }
    if (
      !(interactions & INTERACTION_LAYOUT) &&
      containerLayoutFamily.has(weakKey)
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
      ruleReads,
    };
  }

  if (
    usesVariables ||
    variables ||
    inlineVariables.size ||
    // The element's direction is an inherited variable
    (writtenEdges !== 0 && dependsOnDirection(writtenEdges))
  ) {
    rules.add(inheritedVariables);

    if (inlineVariables.size) {
      const published: VariableContextValue = Object.assign(
        {},
        inheritedVariables,
        variables,
        ...Array.from(inlineVariables),
        { [VAR_SYMBOL]: true },
      );

      handDownInlineKeywords(published, inlineVariables, inheritedVariables);
      variables = published;
    }

    if (variables && ruleVariables) {
      // Only a runtime value needs more, so most elements skip this
      if (
        variables[DIRECTION] !== undefined &&
        !isDirection(variables[DIRECTION])
      ) {
        publishDirection(
          variables,
          ruleVariables,
          inlineVariables,
          inheritedVariables,
          outerDirection,
          getRead(),
        );
      }

      publishedChanged = substituteOwnReferences(
        variables,
        ruleVariables,
        inlineVariables,
        state.variables,
        getRead(),
      );
    }

    for (const variable of inlineVariables) {
      rules.add(variable);
    }
  }

  if (keepStyles) {
    return {
      ...state,
      currentProps,
      inheritedVariables,
      inheritedContainers,
      variables,
      containers,
      guards,
      fastSource,
    };
  }

  // Generate a StyleObservable for this unique set of rules / variables.
  // Style guards are read lazily by testGuards() on subsequent renders, avoiding
  // an extra stylesObs.get() and array copy during updateRules().
  const stylesObs = stylesFamily(generateStateHash(state, rules), rules);

  // If these are the same styles with no inline variables, we can skip the update.
  // A forced update still returns a new state, which is what makes the commit effect run again.
  // Kept styles can be older than what the element publishes, so matching styles don't mean its variables match.
  if (
    state.stylesObs === stylesObs &&
    !inheritedChanged &&
    !inlineVariables.size &&
    !publishedChanged &&
    interactions === (state.interactions ?? 0)
  ) {
    return !forceUpdate &&
      readSameObservables(state.ruleReads, ruleReads) &&
      fastSource === state.fastSource &&
      sameGuards(state.guards, guards)
      ? state
      : {
          ...state,
          // New CSS can change what the rules depend on without changing which of them match
          guards,
          fastSource,
          fastSourceValue,
          fastStyleTarget,
          isPlanState: false,
          ruleReads,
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

// Children inherit the computed direction, so theirs doesn't change with a variable they set themselves
function publishDirection(
  variables: VariableContextValue,
  ruleVariables: ReadonlyMap<string, StyleRule>,
  inlineVariables: ReadonlySet<InlineVariable>,
  inheritedVariables: VariableContextValue | undefined,
  outerDirection: StyleDescriptor,
  read: Getter,
) {
  // Only what the element sets itself. Resolving also writes to this object, so it can't be the one the children get
  const ownVariables: InlineVariable = { [VAR_SYMBOL]: "inline" };
  for (const name of ruleVariables.keys()) {
    ownVariables[name] = variables[name];
  }
  Object.assign(ownVariables, ...inlineVariables);

  const options = { inlineVariables: ownVariables, inheritedVariables };
  let direction: unknown = resolveValue(
    variables[DIRECTION] as StyleDescriptor,
    read,
    options,
  );
  if (!isDirection(direction)) {
    direction = resolveValue(outerDirection, read, options);
  }
  variables[DIRECTION] = isDirection(direction)
    ? direction
    : inheritedVariables?.[DIRECTION];
}

// Constants, as the resolved styles are cached by the identity of their rules
const ltrRule: StyleRule = { s: inlineSpecificity, v: [[DIRECTION, "ltr"]] };
const rtlRule: StyleRule = { s: inlineSpecificity, v: [[DIRECTION, "rtl"]] };

// In React Native, a later style whose direction has no value clears an earlier one
const unsetDirectionRule: StyleRule = {
  s: inlineSpecificity,
  v: [[DIRECTION, "unset"]],
};

function pushInlineRule(read: Getter, item: any, styleRuleSet: StyleRule[]) {
  for (const className of item[INLINE_RULE_SYMBOL].split(/\s+/)) {
    let inlineRuleSet = read(StyleCollection.styles(className));

    for (let rule of inlineRuleSet) {
      styleRuleSet.push(rule);
    }
  }
}

export function generateStateHash(
  state: ComponentState,
  iterableKeys: Iterable<WeakKey>,
): number {
  return generateHash([state.configs, ...iterableKeys]);
}

// A vars() `inherit` or `unset` computes to the value this element inherited, which its descendants inherit in turn
function handDownInlineKeywords(
  variables: VariableContextValue,
  inlineVariables: ReadonlySet<InlineVariable>,
  inheritedVariables: VariableContextValue | undefined,
) {
  for (const inlineVariable of inlineVariables) {
    for (const name in inlineVariable) {
      const value = inlineVariable[name];
      if (
        Array.isArray(value) &&
        value.length === 2 &&
        (value[1] === "inherit" || value[1] === "unset")
      ) {
        if (inheritedVariables && name in inheritedVariables) {
          variables[name] = inheritedVariables[name];
        } else {
          delete variables[name];
        }
      }
    }
  }
}
