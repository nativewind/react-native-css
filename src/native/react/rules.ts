/* eslint-disable */
import type { InlineVariable, StyleRule } from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native-internal";

import { testRule } from "../conditions";
import { DEFAULT_CONTAINER_NAME } from "../conditions/container-query";
import {
  INLINE_RULE_SYMBOL,
  NO_SPECIAL_STYLE,
  type RenderGuard,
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
  type ContainerContextValue,
  type Getter,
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

export function updateRules(
  state: ComponentState,
  // Either update the state with new props or use the current props
  currentProps = state.currentProps,
  inheritedVariables = state.inheritedVariables,
  inheritedContainers = state.inheritedContainers,
  forceUpdate = false,
  isRerender = true,
): ComponentState {
  // React may discard the render this pass runs in, so it subscribes nothing and the commit observes what it read.
  // Allocate reads lazily so unstyled views share EMPTY_READS, and only create a Getter closure if needed.
  let ruleReadsArr: unknown[] | undefined;
  let readGetter: Getter | undefined;
  const getRead: () => Getter = () =>
    (readGetter ??= (obs) => recordRead((ruleReadsArr ??= []), obs));

  const configs = state.configs;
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
      const classNames = source.split(/\s+/);
      ruleReadsArr ??= [];
      for (let i = 0; i < classNames.length; i++) {
        const className = classNames[i]!;
        if (className.length === 0) continue;
        styleRuleSet.push(
          ...recordRead(ruleReadsArr, StyleCollection.styles(className)),
        );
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
