/* eslint-disable */
import { I18nManager } from "react-native";

import type {
  InlineVariable,
  StyleDeclaration,
  StyleDescriptor,
  StyleRule,
} from "react-native-css/compiler";
import {
  boxShorthands,
  dependsOnDirection,
  DIRECTION,
  isDirection,
  removeOverriddenEdges,
  removeSplitSides,
  SELECTION_BACKGROUND,
  Specificity as S,
} from "react-native-css/utilities";

import type { RenderGuard } from "../conditions/guards";
import { applyValue, getDeepPath } from "../objects";
import {
  VAR_SYMBOL,
  type Getter,
  type VariableContextValue,
} from "../reactivity";
import { hasMissingToken, splitBoxShorthand } from "./box-shorthand";
import { resolveValue, type ResolveValueOptions } from "./resolve";

type Rules = readonly (StyleRule | InlineVariable | VariableContextValue)[];
type Target = string | readonly string[];

interface CalculatedProps {
  normal: Record<string, any> | undefined;
  guards: RenderGuard[];
  important: Record<string, any> | undefined;
  normalStyleOnly: boolean;
}

// What the rules set as the direction of a style target
function targetDirection(rules: Rules, target: Target): StyleDescriptor {
  // Last first, as the last rule wins, and the last declaration in it
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]!;
    if (VAR_SYMBOL in rule || !rule.v) continue;
    if (!samePath(rule.target || "style", target)) continue;
    for (let j = rule.v.length - 1; j >= 0; j--) {
      const variable = rule.v[j]!;
      if (variable[0] === DIRECTION) return variable[1];
    }
  }
  return undefined;
}

// Right-to-left, React Native lays left out as start and right as end on every element, unless the app turned that off with I18nManager.swapLeftAndRightInRTL(false). Otherwise start and end follow the element's direction
function leftMeansEnd(
  get: Getter,
  rules: Rules | undefined,
  target: Target,
  options: ResolveValueOptions,
  guards: RenderGuard[],
): boolean {
  const appIsRTL = I18nManager.isRTL;
  if (appIsRTL && I18nManager.doLeftAndRightSwapInRTL !== false) return false;
  // Not looked up as a var() would be: a direction on :root or * sets the variable, but React Native never gets the style
  const compute = (value: StyleDescriptor): unknown =>
    value === undefined || isDirection(value)
      ? value
      : resolveValue(value, get, options);
  let direction = compute(
    rules
      ? targetDirection(rules, target)
      : (options.inlineVariables?.[DIRECTION] as StyleDescriptor),
  );
  // A component's other targets sit inside the one `style` sets, so they inherit from it
  if (rules && !isDirection(direction) && !samePath("style", target)) {
    direction = compute(targetDirection(rules, "style"));
  }
  if (!isDirection(direction) && options.inheritedVariables) {
    direction = options.inheritedVariables[DIRECTION];
    guards.push(["v", DIRECTION, options.inheritedVariables[DIRECTION]]);
  }
  return isDirection(direction) ? direction === "rtl" : appIsRTL;
}

// In a right-to-left app React Native swaps left for start on every element, whatever its own direction. Otherwise
// that depends on the element's `direction`, which it can also get from a parent
export function leftIsAlwaysStart(): boolean {
  return I18nManager.isRTL && I18nManager.doLeftAndRightSwapInRTL !== false;
}

export function calculateProps(
  get: Getter,
  rules: (StyleRule | InlineVariable | VariableContextValue)[],
  guards: RenderGuard[] = [],
  inheritedVariables?: VariableContextValue,
  inlineVariables?: InlineVariable,
  // Set while one target is worked out on its own, with what to add its props to
  outer?: Pick<CalculatedProps, "normal" | "important">,
): CalculatedProps {
  const baseInlineVariables = inlineVariables;
  inlineVariables ??= {
    [VAR_SYMBOL]: "inline",
  };
  let normal = outer?.normal;
  let important = outer?.important;
  let normalStyleOnly = true;
  // The kinds of edge key written so far, over every target
  let writtenEdges = 0;

  const transforms: TransformRecord[] = [];
  // Allocated only when a pseudo-element declares variables, so any other element pays nothing
  let selectionVariables: InlineVariable | undefined;
  let placeholderVariables: InlineVariable | undefined;
  let hasPseudoElement = false;
  // The targets that declare variables, other than `style`
  let innerTargets: Target[] | undefined;

  // css-variables-1 §3: a var() substitutes the element's computed custom property, so every rule's variables are assigned before any declaration resolves
  for (const rule of rules) {
    if (VAR_SYMBOL in rule) {
      if (typeof rule[VAR_SYMBOL] === "string") {
        Object.assign(inlineVariables, rule);
      } else {
        Object.assign((inheritedVariables ??= { [VAR_SYMBOL]: true }), rule);
      }
    } else if (rule.v) {
      if (rule.target && !outer) {
        if (!hasPath(innerTargets, rule.target)) {
          (innerTargets ??= []).push(rule.target);
        }
        continue;
      }

      let declared = inlineVariables;
      if (rule.pe) {
        hasPseudoElement = true;
        if (rule.v.length === 0) continue;
        declared =
          rule.pe === "selection"
            ? (selectionVariables ??= { [VAR_SYMBOL]: "inline" })
            : (placeholderVariables ??= { [VAR_SYMBOL]: "inline" });
      }

      for (const variable of rule.v) {
        declared[variable[0]] = variable[1];
      }
    }
  }

  // A pseudo-element's own variables shadow the element's, which it otherwise inherits
  if (selectionVariables) {
    selectionVariables = { ...inlineVariables, ...selectionVariables };
  }
  if (placeholderVariables) {
    placeholderVariables = { ...inlineVariables, ...placeholderVariables };
  }

  for (const rule of rules) {
    if (VAR_SYMBOL in rule || !rule.d) {
      continue;
    }
    if (innerTargets && rule.target && hasPath(innerTargets, rule.target)) {
      continue;
    }

    const specificity = rule.s;
    const isImportant = Boolean(specificity?.[S.Important]);
    let topLevelTarget = isImportant ? (important ??= {}) : (normal ??= {});
    let target = topLevelTarget;

    const ruleTarget = rule.target || "style";

    if (typeof ruleTarget === "string") {
      if (!isImportant && ruleTarget !== "style") {
        normalStyleOnly = false;
      }
      target = target[ruleTarget] ??= {};
    } else if (ruleTarget) {
      if (
        !isImportant &&
        (ruleTarget.length !== 1 || ruleTarget[0] !== "style")
      ) {
        normalStyleOnly = false;
      }
      for (const path of ruleTarget) {
        target = target[path] ??= {};
      }
    }

    if (specificity !== undefined && specificity.length > S.EdgeWrites) {
      if ((writtenEdges & specificity[S.EdgeOverrides]!) !== 0) {
        // Only a physical key against a logical one needs the direction
        const leftIsEnd =
          dependsOnDirection(writtenEdges, specificity[S.EdgeWrites]!) &&
          leftMeansEnd(
            get,
            rules,
            ruleTarget,
            {
              inlineVariables,
              inheritedVariables,
              renderGuards: guards,
              calculateProps,
            },
            guards,
          );
        removeOverriddenEdges(target, rule.d, leftIsEnd);
        if (isImportant && normal) {
          // The !important style is layered over the normal one, so what it overrides has to go from there too
          const normalTarget = getDeepPath(normal, ruleTarget);
          if (normalTarget) {
            removeOverriddenEdges(normalTarget, rule.d, leftIsEnd);
          }
        }
      }
      writtenEdges |= specificity[S.EdgeWrites]!;
    }

    if (
      applyDeclarations(
        get,
        rule.d,
        (hasPseudoElement &&
          rule.pe &&
          (rule.pe === "selection"
            ? selectionVariables
            : placeholderVariables)) ||
          inlineVariables,
        inheritedVariables,
        transforms,
        guards,
        target,
        topLevelTarget,
        ruleTarget,
        isImportant,
        rules,
        baseInlineVariables,
      ) &&
      !isImportant
    ) {
      normalStyleOnly = false;
    }
  }

  if (transforms.length > 0) {
    composeTransforms(transforms, (value) =>
      resolveValue(value, get, {
        inlineVariables,
        inheritedVariables,
        renderGuards: guards,
        calculateProps,
      }),
    );
  }

  if (hasPseudoElement) {
    preferSelectionBackground(normal, important);
  }

  if (innerTargets) {
    for (const target of innerTargets) {
      const inner = calculateProps(
        get,
        rulesInside(rules, target),
        guards,
        undefined,
        undefined,
        { normal, important },
      );
      normal = inner.normal;
      important = inner.important;
      normalStyleOnly &&= inner.normalStyleOnly;
    }
  }

  return {
    normal,
    guards,
    important,
    normalStyleOnly,
  };
}

// A component's other targets sit inside the one `style` sets. They inherit its variables, and nothing outside them sees theirs
function rulesInside(rules: Rules, target: Target) {
  const own = new Set<string>();
  for (const rule of rules) {
    if (VAR_SYMBOL in rule || !rule.v || rule.pe) continue;
    if (rule.target && samePath(rule.target, target)) {
      for (const variable of rule.v) own.add(variable[0]);
    }
  }

  const inside: (StyleRule | InlineVariable | VariableContextValue)[] = [];
  for (const rule of rules) {
    if (VAR_SYMBOL in rule) {
      inside.push(rule);
    } else if (rule.target) {
      if (samePath(rule.target, target)) inside.push(rule);
    } else if (rule.v && !rule.pe) {
      // The target's own value wins, whatever the specificity, as in inheritance. leftMeansEnd tells the two directions apart itself
      inside.push({
        s: rule.s,
        v: rule.v.filter(([name]) => name === DIRECTION || !own.has(name)),
      });
    }
  }
  return inside;
}

function hasPath(paths: readonly Target[] | undefined, path: Target): boolean {
  return paths !== undefined && paths.some((other) => samePath(other, path));
}

// `::selection { background-color }` is the highlight React Native draws, so it replaces what `color` set. They are
// different properties, so neither the order of the rules nor !important on `color` changes that
function preferSelectionBackground(
  normal: Record<string, any> | undefined,
  important: Record<string, any> | undefined,
) {
  const winner =
    important?.[SELECTION_BACKGROUND] !== undefined ? important : normal;

  if (winner?.[SELECTION_BACKGROUND] !== undefined) {
    winner.selectionColor = winner[SELECTION_BACKGROUND];
    if (winner === normal) delete important?.selectionColor;
  }

  delete normal?.[SELECTION_BACKGROUND];
  delete important?.[SELECTION_BACKGROUND];
}

// css-transforms-2 §6: an element's transform is its `translate`, then its `rotate`, then its `scale`, then its `transform` list
const TRANSFORM_SLOTS = 4;

// A transform property's cascade slot in composition order, -2 for the animation shorthand (which resolves against uncached raw variables), or -1. This runs for every dynamic declaration
function propertySlot(prop: string | number): number {
  switch (prop) {
    case "translate":
      return 0;
    case "rotate":
      return 1;
    case "scale":
      return 2;
    case "transform":
      return 3;
    case "animation":
      return -2;
    default:
      return -1;
  }
}

// Rebuilds the element's uncached inline variable map so the animation shorthand sees raw <time> descriptors even after an earlier declaration cached them as bare numbers
function collectInlineVariables(
  rules: readonly (StyleRule | InlineVariable | VariableContextValue)[],
  path: Target,
  base?: InlineVariable,
): InlineVariable {
  const vars: InlineVariable = base ? { ...base } : { [VAR_SYMBOL]: "inline" };

  for (const rule of rules) {
    if (VAR_SYMBOL in rule) {
      if (typeof rule[VAR_SYMBOL] === "string") {
        Object.assign(vars, rule);
      }
    } else if (
      rule.v &&
      !rule.pe &&
      (!rule.target || samePath(rule.target, path))
    ) {
      for (const variable of rule.v) {
        vars[variable[0]] = variable[1];
      }
    }
  }

  return vars;
}

/** A transform property's declaration, kept until every rule has been walked */
interface TransformRecord {
  readonly target: Record<string, any>;
  readonly path: string | readonly string[];
  readonly important: boolean;
  readonly slot: number;
  readonly value: StyleDescriptor;
}

/** One style target's slots: the normal ones, then the !important ones */
interface TransformGroup {
  readonly path: string | readonly string[];
  target: Record<string, any>;
  readonly slots: (StyleDescriptor | undefined)[];
}

function samePath(
  a: string | readonly string[],
  b: string | readonly string[],
): boolean {
  if (a === b) return true;
  if (typeof a === "string" || typeof b === "string") return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Each transform property of each style target is a cascade slot of its own,
 * and the slots compose into one `transform`. Records arrive in cascade
 * order, so a later one replaces an earlier one, and an !important slot
 * replaces a normal one for the same path.
 */
function composeTransforms(
  records: readonly TransformRecord[],
  resolve: (value: StyleDescriptor) => unknown,
) {
  // One declaration, the usual case, has nothing to compose with
  if (records.length === 1) {
    const record = records[0]!;
    const resolved = resolve(record.value);

    if (resolved !== undefined && resolved !== null) {
      const composed: unknown[] = [];
      pushEntries(composed, resolved);
      record.target.transform = composed;
    }
    return;
  }

  // Almost always one group, so a scan beats keying a Map by path
  const groups: TransformGroup[] = [];

  for (let r = 0; r < records.length; r++) {
    const record = records[r]!;
    let group: TransformGroup | undefined;

    for (let g = 0; g < groups.length; g++) {
      if (samePath(groups[g]!.path, record.path)) {
        group = groups[g];
        break;
      }
    }

    if (group === undefined) {
      group = {
        path: record.path,
        target: record.target,
        slots: [
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
        ],
      };
      groups.push(group);
    }

    if (record.important) {
      // The important target is merged over the normal one, so it takes the composed list
      group.target = record.target;
      group.slots[record.slot + TRANSFORM_SLOTS] = record.value;
    } else {
      group.slots[record.slot] = record.value;
    }
  }

  for (let g = 0; g < groups.length; g++) {
    const group = groups[g]!;
    let composed: unknown[] | undefined;

    for (let slot = 0; slot < TRANSFORM_SLOTS; slot++) {
      const important = group.slots[slot + TRANSFORM_SLOTS];
      const value = important !== undefined ? important : group.slots[slot];

      if (value === undefined) {
        continue;
      }

      const resolved = resolve(value);

      // A property that resolves to no value is `none` (css-variables-1 §3.1)
      if (resolved !== undefined && resolved !== null) {
        pushEntries((composed ??= []), resolved);
      }
    }

    if (composed !== undefined) {
      group.target.transform = composed;
    }
  }
}

// A resolver returns a group for a two-axis function, so entries are spread into the list
function pushEntries(entries: unknown[], value: unknown) {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) pushEntries(entries, value[i]);
  } else {
    entries.push(value);
  }
}

// On its own because a function that holds a closure is slower on Hermes, and applyDeclarations runs for every rule
function removeOverriddenSplitSides(
  target: Record<string, any>,
  declaration: StyleDeclaration,
  splitSides: Set<string>,
  get: Getter,
  rules: Rules | undefined,
  path: Target,
  inlineVariables: InlineVariable,
  inheritedVariables: VariableContextValue | undefined,
  guards: RenderGuard[],
) {
  removeSplitSides(target, declaration, splitSides, () =>
    leftMeansEnd(
      get,
      rules,
      path,
      {
        inlineVariables,
        inheritedVariables,
        renderGuards: guards,
        calculateProps,
      },
      guards,
    ),
  );
}

export function applyDeclarations(
  get: Getter,
  declarations: StyleDeclaration[],
  inlineVariables: InlineVariable,
  inheritedVariables: VariableContextValue | undefined,
  transforms: TransformRecord[] = [],
  guards: RenderGuard[] = [],
  target: Record<string, any> = {},
  topLevelTarget = target,
  path: string | readonly string[] = "style",
  important = false,
  rules?: Rules,
  baseInlineVariables?: InlineVariable,
) {
  const originalTarget = target;
  let wroteTopLevelProp = false;
  // A list these declarations write replaces the one an earlier rule declared, so each starts a new list.
  // A list's entries are written together, so remembering the last one started is enough
  let startedList: unknown;
  // The sides a split shorthand wrote, which can outrank a later declaration
  let splitSides: Set<string> | undefined;

  for (const declaration of declarations) {
    target = originalTarget;

    if (splitSides !== undefined) {
      removeOverriddenSplitSides(
        target,
        declaration,
        splitSides,
        get,
        rules,
        path,
        inlineVariables,
        inheritedVariables,
        guards,
      );
    }

    if (!Array.isArray(declaration)) {
      // Static styles
      Object.assign(target, declaration);
    } else {
      // Dynamic styles
      let value: any = declaration[0];
      let propPath = declaration[1];
      let prop: string | number;

      if (Array.isArray(propPath)) {
        const [first, ...rest] = propPath;

        if (!first) {
          continue;
        }

        const final = rest.pop();

        if (final) {
          if (first !== "&") {
            wroteTopLevelProp = true;
            topLevelTarget[first] ??= {};
            target = topLevelTarget[first];
          }

          let previousProp: string | number = first;
          let previousTarget = topLevelTarget;

          for (prop of rest) {
            if (prop.startsWith("[") && prop.endsWith("]")) {
              prop = Number(prop.slice(1, -1));

              if (previousTarget[previousProp] !== startedList) {
                previousTarget[previousProp] = startedList = [];
                target = previousTarget[previousProp];
              }
            }
            previousTarget = target;
            previousProp = prop;

            target[prop] ??= {};
            target = target[prop];
          }

          prop = final;
        } else {
          wroteTopLevelProp = true;
          target = topLevelTarget;
          prop = first;
        }
      } else {
        prop = propPath;
      }

      const slot = propertySlot(prop);

      if (slot >= 0 && target === originalTarget) {
        transforms.push({ target, path, important, slot, value });
        continue;
      }

      const options: ResolveValueOptions = {
        inlineVariables:
          slot === -2 && rules
            ? collectInlineVariables(rules, path, baseInlineVariables)
            : inlineVariables,
        inheritedVariables,
        renderGuards: guards,
        calculateProps,
      };
      value = resolveValue(value, get, options);

      // React Native takes no list for these, so one that only the runtime sees is split into its sides
      let sides: readonly string[] | undefined;
      if (Array.isArray(value) && typeof propPath === "string") {
        sides = boxShorthands.get(propPath);
      }

      // A runtime value that resolves to nothing removes the property, as css-variables-1 §3.1 resets one a var() leaves without a value
      if (value === undefined && declaration[2]) {
        delete target[prop];
        continue;
      }

      if (sides === undefined) {
        applyValue(target, prop, value);
      } else {
        // Whatever it writes, even nothing, it replaces what these declarations wrote before it
        delete target[prop];
        // A shorthand sets both start and end, so the direction makes no difference
        removeOverriddenEdges(target, [declaration], false);
        if (
          !hasMissingToken(declaration[0], value, get, options) &&
          splitBoxShorthand(target, prop, sides, value)
        ) {
          splitSides ??= new Set();
          for (const side of sides) splitSides.add(side);
        }
      }
    }
  }

  return wroteTopLevelProp;
}
