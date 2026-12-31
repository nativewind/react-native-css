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
  Specificity as S,
  SELECTION_BACKGROUND,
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
import { inherits, substituteOwnValues } from "./variables";

type Rules = readonly (StyleRule | InlineVariable | VariableContextValue)[];
type Target = string | readonly string[];

/** The variables of a target other than `style`, or of a pseudo-element */
interface VariableScope {
  readonly target: StyleRule["target"];
  readonly pe: StyleRule["pe"];
  variables: InlineVariable;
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
  // The element's own variables, which can differ from the target's
  elementVariables = options.inlineVariables,
): boolean {
  const appIsRTL = I18nManager.isRTL;
  if (appIsRTL && I18nManager.doLeftAndRightSwapInRTL !== false) return false;
  // Not looked up as a var() would be: a direction on :root or * sets the variable, but React Native never gets the style
  const compute = (value: StyleDescriptor, from = options): unknown =>
    value === undefined || isDirection(value)
      ? value
      : resolveValue(value, get, from);
  let direction = compute(
    rules
      ? targetDirection(rules, target)
      : (options.inlineVariables?.[DIRECTION] as StyleDescriptor),
  );
  // A component's other targets sit inside the one `style` sets, so they inherit from it
  if (rules && !isDirection(direction) && !samePath("style", target)) {
    direction = compute(targetDirection(rules, "style"), {
      ...options,
      inlineVariables: elementVariables,
    });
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
) {
  const baseInlineVariables = inlineVariables;
  inlineVariables ??= {
    [VAR_SYMBOL]: "inline",
  };
  let normal: Record<string, any> | undefined;
  let important: Record<string, any> | undefined;
  let normalStyleOnly = true;
  // The kinds of edge key written so far, over every target
  let writtenEdges = 0;

  const transforms: TransformRecord[] = [];

  for (const rule of rules) {
    if (VAR_SYMBOL in rule && typeof rule[VAR_SYMBOL] !== "string") {
      Object.assign((inheritedVariables ??= { [VAR_SYMBOL]: true }), rule);
    }
  }

  // css-variables-1 §3: a var() substitutes the element's computed custom property, so every rule's variables are assigned before any declaration resolves
  const scopes = assignVariables(rules, inlineVariables, get);

  for (const rule of rules) {
    if (VAR_SYMBOL in rule || !rule.d) {
      continue;
    }

    const variables = scopes
      ? variablesOf(scopes, rule.target, rule.pe, inlineVariables)
      : inlineVariables;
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
              inlineVariables: variables,
              inheritedVariables,
              renderGuards: guards,
              calculateProps,
            },
            guards,
            inlineVariables,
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
        variables,
        inheritedVariables,
        transforms,
        guards,
        target,
        topLevelTarget,
        ruleTarget,
        isImportant,
        rules,
        baseInlineVariables,
        inlineVariables,
      ) &&
      !isImportant
    ) {
      normalStyleOnly = false;
    }
  }

  if (transforms.length > 0) {
    composeTransforms(transforms, (value, path) =>
      resolveValue(value, get, {
        inlineVariables: scopes
          ? variablesOf(scopes, path, undefined, inlineVariables)
          : inlineVariables,
        inheritedVariables,
        renderGuards: guards,
        calculateProps,
      }),
    );
  }

  // The background is a variable, so it always has a scope
  const background = scopes ? selectionBackground(rules) : undefined;
  if (background !== undefined) {
    const options: ResolveValueOptions = {
      inlineVariables: collectInlineVariables(
        get,
        rules,
        background.target,
        baseInlineVariables,
        "selection",
      ),
      inheritedVariables,
      renderGuards: guards,
      calculateProps,
    };
    // currentcolor is the ::selection's own color here, even through a variable. Without one, it is the element's
    if (background.color !== undefined) {
      const color = resolveValue(background.color, get, {
        ...options,
        // A copy, as a resolved value is cached in it, and the background can read the same variable with another currentcolor
        inlineVariables: { ...options.inlineVariables! },
      });
      // null is `unset`
      if (color !== undefined && color !== null) {
        options.inlineVariables!["__rn-css-color"] = color as StyleDescriptor;
      }
    }

    const value = resolveValue(background.value, get, options);

    // The highlight React Native draws is the background, so it replaces `color`. They are different properties, so
    // !important on `color` doesn't change that. `unset` resolves to null, which leaves `color` in place
    if (value !== undefined && value !== null) {
      if (background.important) {
        (important ??= {}).selectionColor = value;
      } else {
        delete important?.selectionColor;
        (normal ??= {}).selectionColor = value;
        normalStyleOnly = false;
      }
    }
  }

  return {
    normal,
    guards,
    important,
    normalStyleOnly,
  };
}

// The background that wins the cascade between the ::selection rules, and the color its own target's ::selection has
function selectionBackground(rules: Rules) {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]!;
    if (VAR_SYMBOL in rule || rule.pe !== "selection" || !rule.v) continue;
    for (let j = rule.v.length - 1; j >= 0; j--) {
      const [name, value] = rule.v[j]!;
      if (name === SELECTION_BACKGROUND) {
        const target = rule.target || "style";
        return {
          value,
          target,
          color: selectionColor(rules, target),
          important: Boolean(rule.s[S.Important]),
        };
      }
    }
  }
  return undefined;
}

// A ::selection rule only declares selectionColor. The last one wins, even if its color resolves to nothing
function selectionColor(rules: Rules, target: Target): StyleDescriptor {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]!;
    if (VAR_SYMBOL in rule || rule.pe !== "selection" || !rule.d) continue;
    if (!samePath(rule.target || "style", target)) continue;
    const declaration = rule.d[rule.d.length - 1];
    if (Array.isArray(declaration)) return declaration[0];
  }
  return undefined;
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

// Assigns the variables `style` and vars() set to `inline`, and returns a scope for each other target and pseudo-element whose variables can differ.
// A component's other targets sit inside the one `style` sets, so they inherit its variables, and nothing outside them sees theirs
function assignVariables(
  rules: Rules,
  inline: InlineVariable,
  get: Getter,
): VariableScope[] | undefined {
  let scopes: VariableScope[] | undefined;

  for (const rule of rules) {
    if (VAR_SYMBOL in rule) {
      if (typeof rule[VAR_SYMBOL] !== "string") continue;
      Object.assign(inline, rule);
      if (scopes) {
        // vars() outranks the classes of every target
        for (const { pe, variables } of scopes) {
          if (pe) continue;
          for (const name in variables) {
            if (Object.hasOwn(rule, name)) {
              variables[name] = (rule as InlineVariable)[name]!;
            }
          }
        }
      }
    } else if (rule.v && rule.v.length > 0) {
      let declared = inline;
      if (rule.target || rule.pe) {
        let scope = scopes && findScope(scopes, rule.target, rule.pe);
        if (!scope) {
          scope = {
            target: rule.target,
            pe: rule.pe,
            variables: { [VAR_SYMBOL]: "inline" },
          };
          (scopes ??= []).push(scope);
        }
        declared = scope.variables;
      }
      for (const variable of rule.v) {
        declared[variable[0]] = variable[1];
      }
    }
  }

  // An inner box doesn't see everything `style` sets, so one that reads variables needs a scope even if it declares none
  if (Object.keys(inline).length > 0) {
    for (const rule of rules) {
      if (VAR_SYMBOL in rule || !(rule.dv || rule.v)) continue;
      if (!rule.target || !isInnerBox(rule.target)) continue;
      if (scopes && findScope(scopes, rule.target, undefined)) continue;
      (scopes ??= []).push({
        target: rule.target,
        pe: undefined,
        variables: { [VAR_SYMBOL]: "inline" },
      });
    }
  }

  if (scopes) {
    // Merged before anything resolves, as a resolved value is cached in the scope that read it
    for (const scope of scopes) {
      if (scope.pe) continue;
      scope.variables =
        scope.target && isInnerBox(scope.target)
          ? inheritIntoBox(rules, inline, scope.variables, get)
          : { ...inline, ...scope.variables };
    }
    // A pseudo-element inherits from its element, so it goes second
    for (const scope of scopes) {
      if (scope.pe) {
        scope.variables = {
          ...variablesOf(scopes, scope.target, undefined, inline),
          ...scope.variables,
        };
      }
    }
  }

  return scopes;
}

// A style prop other than `style` styles a view inside the element. Any other target can be the element itself
function isInnerBox(target: Target): boolean {
  if (typeof target === "string") return target.endsWith("Style");
  const prop = target[target.length - 1]!;
  return prop.endsWith("Style") || (prop === "style" && target.length > 1);
}

// An inner box's variables: its own, over what it inherits from the element. vars() reaches every target as it is
function inheritIntoBox(
  rules: Rules,
  inline: InlineVariable,
  own: InlineVariable,
  get: Getter,
): InlineVariable {
  const variables: InlineVariable = { ...inline, ...own };

  for (const name in inline) {
    if (Object.hasOwn(own, name)) continue;
    const value = inline[name] as StyleDescriptor;
    // css-properties-values-api §2: only an inheriting property reaches a child
    const reaches = inherits(name, get);
    if (reaches && !Array.isArray(value)) continue;
    if (setByVars(rules, name)) continue;

    if (reaches) {
      // Computed on the element, as for the children. One left without a value is invalid here too, and undefined would read as undeclared
      variables[name] = substituteOwnValues(
        value,
        (reference) =>
          Object.hasOwn(inline, reference)
            ? (inline[reference] as StyleDescriptor)
            : undefined,
        get,
      ) ?? [{}, "initial"];
    } else {
      delete variables[name];
    }
  }

  return variables;
}

// Whether the element's value comes from vars(). Last first, as an !important class comes after it
function setByVars(rules: Rules, name: string): boolean {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]!;
    if (VAR_SYMBOL in rule) {
      if (typeof rule[VAR_SYMBOL] === "string" && Object.hasOwn(rule, name)) {
        return true;
      }
    } else if (rule.v && !rule.target && !rule.pe) {
      for (const variable of rule.v) {
        if (variable[0] === name) return false;
      }
    }
  }
  return false;
}

function findScope(
  scopes: readonly VariableScope[],
  target: Target | false | undefined,
  pe: StyleRule["pe"],
): VariableScope | undefined {
  for (const scope of scopes) {
    if (
      scope.pe === pe &&
      samePath(scope.target || "style", target || "style")
    ) {
      return scope;
    }
  }
  return undefined;
}

// What a target's declarations resolve against
function variablesOf(
  scopes: readonly VariableScope[],
  target: Target | false | undefined,
  pe: StyleRule["pe"],
  inline: InlineVariable,
): InlineVariable {
  return (
    (
      (pe && findScope(scopes, target, pe)) ||
      findScope(scopes, target, undefined)
    )?.variables ?? inline
  );
}

// Rebuilds a target's uncached inline variable map so the animation shorthand sees raw <time> descriptors even after an earlier declaration cached them as bare numbers
function collectInlineVariables(
  get: Getter,
  rules: Rules,
  path: Target,
  base?: InlineVariable,
  pe?: StyleRule["pe"],
): InlineVariable {
  const inline: InlineVariable = base
    ? { ...base }
    : { [VAR_SYMBOL]: "inline" };
  const scopes = assignVariables(rules, inline, get);
  return scopes ? variablesOf(scopes, path, pe, inline) : inline;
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
  resolve: (value: StyleDescriptor, path: Target) => unknown,
) {
  // One declaration, the usual case, has nothing to compose with
  if (records.length === 1) {
    const record = records[0]!;
    const resolved = resolve(record.value, record.path);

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

      const resolved = resolve(value, group.path);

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
  elementVariables: InlineVariable | undefined,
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
      elementVariables,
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
  elementVariables?: InlineVariable,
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
        elementVariables,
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
            ? collectInlineVariables(get, rules, path, baseInlineVariables)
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
