import type { SelectorList } from "lightningcss";

import {
  boxShorthands,
  isReplaced,
  markEdges,
  writtenEdgeKeys,
} from "../utilities/edge-keys";
import { toRNProperty } from "../utilities/property-names";
import { Specificity, specificityCompareFn } from "../utilities/specificity";
import {
  isStyleFunction,
  postProcessStyleFunction,
} from "../utilities/style-descriptor";
import type {
  AnimationKeyframes,
  AnimationRecord,
  CompilerOptions,
  CompilerWarnings,
  ContainerQuery,
  MediaCondition,
  PropertyRegistration,
  PseudoElement,
  ReactNativeCssStyleSheet,
  StyleDeclaration,
  StyleDescriptor,
  StyleRule,
  StyleRuleMapping,
  StyleRuleSet,
  VariableRecord,
  VariableValue,
} from "./compiler.types";
import type { UnresolvedColorScale } from "./lightningcss-loader";
import { scopeRuleToPseudoElement } from "./pseudo-elements";
import { getClassNameSelectors } from "./selector-builder";

type BuilderMode = "style" | "media" | "container" | "keyframes";

const staticDeclarations = new WeakMap<
  WeakKey,
  Record<string, StyleDescriptor>
>();

/** The edge keys written to each list of declarations, in order */
const writtenEdges = new WeakMap<StyleDeclaration[], string[]>();
/** Where the edge keys written after a declaration start in that list */
const laterEdges = new WeakMap<StyleDeclaration, number>();
const extraRules = new WeakMap<StyleRule, Partial<StyleRule>[]>();

const keywords = new Set(["unset"]);

export class StylesheetBuilder {
  animationFrames?: AnimationKeyframes[];
  animationDeclarations: StyleDeclaration[] = [];

  stylesheet: ReactNativeCssStyleSheet = {};

  varUsage = new Set<string>();

  private rule: StyleRule = {
    s: [],
  };

  private transitionAlignment?: {
    sourceIndices?: readonly number[];
    duration?: StyleDescriptor[];
    delay?: StyleDescriptor[];
    timingFunction?: StyleDescriptor[];
  };

  constructor(
    private options: CompilerOptions,
    public mode: BuilderMode = "style",
    private ruleTemplate: StyleRule = {
      s: [],
    },
    // Any default mapping should be included in the @nativeMapping parsing
    private mapping: StyleRuleMapping = {},
    // Every property the declaration being parsed writes, so an unnamed descriptor such as a light-dark() dark half reaches each
    public descriptorProperties?: readonly string[],
    private shared: {
      ruleSets: Record<string, StyleRuleSet>;
      rootVariables?: VariableRecord;
      universalVariables?: VariableRecord;
      propertyRegistrations?: Record<string, PropertyRegistration>;
      typedProperties?: Set<string>;
      animations?: AnimationRecord;
      rem: number;
      ruleOrder: number;
      warningProperty?: string;
      warningProperties: string[];
      warningValues: Record<string, string[]>;
      warningFunctions: string[];
      syntaxWarnings: Set<string>;
      unresolvedColorScale: UnresolvedColorScale;
    } = {
      ruleSets: {},
      rem: 14,
      ruleOrder: 0,
      warningProperties: [],
      warningValues: {},
      warningFunctions: [],
      syntaxWarnings: new Set(),
      unresolvedColorScale: { rgb: 1, hsl: 1 },
    },
    private selectors: SelectorList = [],
  ) {}

  get unresolvedColorScale(): UnresolvedColorScale {
    return this.shared.unresolvedColorScale;
  }

  set unresolvedColorScale(scale: UnresolvedColorScale) {
    this.shared.unresolvedColorScale = scale;
  }

  fork(mode = this.mode, selectors: SelectorList = []): StylesheetBuilder {
    this.shared.ruleOrder++;

    /**
     * If we already have selectors and we are added more
     * Then these must be nested selectors.
     *
     * We need to extrapolate out the selectors to their full values
     */
    selectors =
      this.selectors.length && selectors.length
        ? this.selectors.flatMap((selectorA) => {
            return selectors.map((selectorB) => [...selectorA, ...selectorB]);
          })
        : [...this.selectors, ...selectors];

    return new StylesheetBuilder(
      this.options,
      mode,
      this.cloneRule(),
      { ...this.mapping },
      this.descriptorProperties,
      this.shared,
      selectors,
    );
  }

  cloneRule({ ...rule } = this.ruleTemplate): StyleRule {
    rule.s = [...rule.s];
    rule.aq &&= [...rule.aq];
    rule.c &&= [...rule.c];
    rule.cq &&= [...rule.cq];
    if (rule.d) {
      const writes = writtenEdges.get(rule.d);
      rule.d = [...rule.d];
      if (writes) writtenEdges.set(rule.d, [...writes]);
    }
    rule.m &&= [...rule.m];
    rule.p &&= { ...rule.p };
    rule.v &&= [...rule.v];

    return rule;
  }

  private createRuleFromPartial(rule: StyleRule, partial: Partial<StyleRule>) {
    rule = this.cloneRule(rule);

    if (partial.m) {
      rule.m ??= [];
      rule.m.push(...partial.m);
    }

    if (partial.d) {
      rule.d = partial.d;
    }

    return rule;
  }

  extendRule(rule: Partial<StyleRule>) {
    return this.cloneRule({ ...this.rule, ...rule });
  }

  getOptions(): CompilerOptions {
    return this.options;
  }

  setOptions<T extends keyof CompilerOptions>(
    key: T,
    value: CompilerOptions[T],
  ) {
    this.options[key] = value;
  }

  getNativeStyleSheet(): ReactNativeCssStyleSheet {
    const stylesheetOptions: ReactNativeCssStyleSheet = {};

    const ruleSets = this.getRuleSets();
    if (ruleSets) {
      stylesheetOptions.s = ruleSets;
    }

    if (this.shared.rootVariables) {
      stylesheetOptions.vr = Object.entries(this.shared.rootVariables).map(
        // Most specific first, on a copy: the builder can be read again
        ([key, value]) => [key, value.toReversed()] as const,
      );
    }

    if (this.shared.universalVariables) {
      stylesheetOptions.vu = Object.entries(this.shared.universalVariables).map(
        // Most specific first, on a copy: the builder can be read again
        ([key, value]) => [key, value.toReversed()] as const,
      );
    }

    if (this.shared.propertyRegistrations) {
      stylesheetOptions.vp = Object.values(this.shared.propertyRegistrations);
    }

    if (this.shared.typedProperties) {
      stylesheetOptions.vt = [...this.shared.typedProperties];
    }

    if (this.shared.animations) {
      stylesheetOptions.k = Object.entries(this.shared.animations);
    }

    return stylesheetOptions;
  }

  getRuleSets() {
    const entries = Object.entries(this.shared.ruleSets);

    if (!entries.length) {
      return;
    }

    return Object.entries(this.shared.ruleSets).map(
      ([key, value]) =>
        [key, value.sort((a, b) => specificityCompareFn(a, b))] as const,
    );
  }

  setWarningProperty(property: string) {
    this.shared.warningProperty = property;
  }

  addWarning(type: "property" | "value", property: string): void;
  addWarning(type: "style", property: string, value: string): void;
  addWarning(
    type: "property" | "style" | "value",
    property: string,
    value: string = property,
  ): void {
    switch (type) {
      case "property":
        this.shared.warningProperties.push(property);
        break;
      case "value": {
        property = this.shared.warningProperty ?? "";

        if (!property) {
          return;
        }

        this.shared.warningValues[property] ??= [];
        this.shared.warningValues[property]?.push(value);
        break;
      }
      case "style":
        this.shared.warningValues[property] ??= [];
        this.shared.warningValues[property]?.push(value);
        break;
    }
  }

  // A lightningcss message carries no position, so a repeated mistake is one entry
  addSyntaxWarning(message: string): void {
    this.shared.syntaxWarnings.add(message);
  }

  getWarnings(): CompilerWarnings {
    const result: CompilerWarnings = {};

    if (this.shared.warningProperties.length) {
      result.properties = this.shared.warningProperties;
    }

    if (Object.keys(this.shared.warningValues).length) {
      result.values = this.shared.warningValues;
    }

    if (this.shared.warningFunctions.length) {
      result.functions = this.shared.warningFunctions;
    }

    if (this.shared.syntaxWarnings.size) {
      result.syntax = [...this.shared.syntaxWarnings];
    }

    return result;
  }

  addMapping(mapping: StyleRuleMapping) {
    this.mapping = { ...this.mapping, ...mapping };
  }

  newRule(mapping = this.mapping, { important = false } = {}) {
    this.mapping = mapping;
    this.rule = this.cloneRule(this.ruleTemplate);
    this.transitionAlignment = undefined;
    this.rule.s[Specificity.Order] = this.shared.ruleOrder;
    if (important) {
      this.rule.s[Specificity.Important] = 1;
    }
  }

  setTransitionPropertyAlignment(sourceIndices: readonly number[] | undefined) {
    if (this.mode === "keyframes") {
      return;
    }
    this.transitionAlignment ??= {};
    this.transitionAlignment.sourceIndices = sourceIndices;
  }

  setTransitionListValues(
    key: "duration" | "delay" | "timingFunction",
    values: StyleDescriptor[],
  ) {
    if (this.mode === "keyframes") {
      return;
    }
    this.transitionAlignment ??= {};
    this.transitionAlignment[key] = values;
  }

  /** Used by nested declarations (for example @media inside a RuleSet) */
  newNestedRule({ important = false, mapping = this.mapping } = {}) {
    this.newRule(mapping, { important });
  }

  /** Hack for light-dark, which requires adding a new rule without changing the current rule */
  addExtraRule(rule: Partial<StyleRule>) {
    let extraRuleArray = extraRules.get(this.rule);
    if (!extraRuleArray) {
      extraRuleArray = [];
      extraRules.set(this.rule, extraRuleArray);
    }
    extraRuleArray.push(rule);
  }

  private addRuleToRuleSet(name: string, rule = this.rule) {
    markEdges(rule);

    if (this.shared.ruleSets[name]) {
      this.shared.ruleSets[name].push(rule);
    } else {
      this.shared.ruleSets[name] = [rule];
    }
  }

  addMediaQuery(condition: MediaCondition) {
    this.ruleTemplate.m ??= [];
    this.ruleTemplate.m.push(condition);
  }

  addContainer(value: string[] | false) {
    this.rule.c ??= [];

    if (value === false) {
      this.rule.c = [];
    } else {
      this.rule.c.push(...value.map((name) => `c:${name}`));
    }
  }

  addUnnamedDescriptor(
    value: StyleDescriptor,
    forceTuple?: boolean,
    rule = this.rule,
  ) {
    if (this.descriptorProperties === undefined) {
      return;
    }

    for (const property of this.descriptorProperties) {
      this.addDescriptor(property, value, forceTuple, rule);
    }
  }

  addDescriptor(
    property: string,
    value: StyleDescriptor,
    forceTuple?: boolean,
    rule = this.rule,
  ) {
    if (value === undefined) {
      return;
    }

    if (rule === this.rule && this.transitionAlignment) {
      switch (property) {
        case "transition-property":
          this.transitionAlignment.sourceIndices = undefined;
          break;
        case "transition-duration":
          this.transitionAlignment.duration = undefined;
          break;
        case "transition-delay":
          this.transitionAlignment.delay = undefined;
          break;
        case "transition-timing-function":
          this.transitionAlignment.timingFunction = undefined;
          break;
      }
    }

    if (this.mode === "keyframes") {
      property = toRNProperty(property);
      this.pushDescriptor(
        property,
        value,
        this.animationDeclarations,
        forceTuple,
      );
    } else if (property.startsWith("--")) {
      rule.v ??= [];
      rule.v.push([property.slice(2), value]);
    } else {
      if (
        property === "animation" ||
        property.startsWith("animation-") ||
        property === "transition" ||
        property.startsWith("transition-") ||
        (isStyleFunction(value) &&
          (value[1].startsWith("animation") ||
            value[1].startsWith("transition")))
      ) {
        rule.a ??= true;
      }

      const [delayed, usesVariables] = postProcessStyleFunction(value);

      if (usesVariables) {
        rule.dv = 1;
      }

      rule.d ??= [];
      this.pushDescriptor(
        property,
        value,
        rule.d,
        forceTuple,
        delayed || usesVariables,
      );
    }
  }

  addShorthand(property: string, options: Record<string, StyleDescriptor>) {
    if (allEqual(...Object.values(options))) {
      this.addDescriptor(property, Object.values(options)[0]);
    } else {
      for (const [name, value] of Object.entries(options)) {
        this.addDescriptor(name, value);
      }
    }
  }

  /** React Native would still rank an earlier, narrower key of this rule first. The runtime only compares rules */
  private removeOverridden(property: string, declarations: StyleDeclaration[]) {
    const added = writtenEdgeKeys(property);
    if (!added) return;

    let writes = writtenEdges.get(declarations);
    if (!writes) {
      writes = [];
      writtenEdges.set(declarations, writes);
    }
    writes.push(...added);

    for (let index = declarations.length - 1; index >= 0; index--) {
      const declaration = declarations[index];
      if (Array.isArray(declaration)) {
        const path = declaration[1];
        const own =
          typeof path === "string" ? writtenEdgeKeys(path) : undefined;
        const from = laterEdges.get(declaration);
        if (
          from !== undefined &&
          own?.every((key) => isReplaced(key, writes, from))
        ) {
          declarations.splice(index, 1);
        }
      } else if (declaration) {
        for (const key of Object.keys(declaration)) {
          if (
            added.includes(key) ||
            isReplaced(key, writes, writes.lastIndexOf(key) + 1)
          ) {
            Reflect.deleteProperty(declaration, key);
          }
        }
        if (!Object.keys(declaration).length) {
          declarations.splice(index, 1);
          staticDeclarations.delete(declarations);
        }
      }
    }
  }

  private pushDescriptor(
    rawProperty: string,
    value: StyleDescriptor,
    declarations: StyleDeclaration[],
    forceTuple = false,
    delayed = false,
  ) {
    const property = toRNProperty(rawProperty);

    let propPath: string | string[] | undefined =
      this.mapping[rawProperty] ?? this.mapping[property] ?? this.mapping["*"];

    if (typeof property === "string" && property.includes(".")) {
      propPath = property.split(".");
    }

    if (Array.isArray(propPath)) {
      const [first, second] = propPath;

      if (propPath.length === 2 && first === "*" && second) {
        propPath = second;
      } else {
        forceTuple = true;
      }
    }

    propPath ??= property;

    if (forceTuple && !Array.isArray(propPath)) {
      propPath = [propPath];
    }

    if (typeof propPath === "string") {
      this.removeOverridden(propPath, declarations);
    }

    if (Array.isArray(propPath) || holdsStyleFunction(value)) {
      // It may split into its sides at runtime, so a later static side has to be applied after it
      if (typeof propPath === "string" && boxShorthands.has(propPath)) {
        staticDeclarations.delete(declarations);
      }

      const declaration: StyleDeclaration = delayed
        ? [value, propPath, 1]
        : [value, propPath];
      declarations.push(declaration);
      laterEdges.set(declaration, writtenEdges.get(declarations)?.length ?? 0);
    } else if (typeof value === "string" && keywords.has(value)) {
      // What follows starts a new record, as a later value of this property has to come after the keyword
      staticDeclarations.delete(declarations);
      const declaration: StyleDeclaration = [value, propPath];
      declarations.push(declaration);
      laterEdges.set(declaration, writtenEdges.get(declarations)?.length ?? 0);
    } else if (typeof propPath === "string") {
      let staticDeclarationRecord = staticDeclarations.get(declarations);
      if (!staticDeclarationRecord) {
        staticDeclarationRecord = {};
        staticDeclarations.set(declarations, staticDeclarationRecord);
        declarations.push(staticDeclarationRecord);
      }
      staticDeclarationRecord[propPath] = value;
    }
  }

  private replaceTransitionDescriptor(
    rawProperty: string,
    value: StyleDescriptor,
  ) {
    const declarations = this.rule.d;
    if (!declarations) {
      return;
    }

    const property = toRNProperty(rawProperty);
    const staticRecord = staticDeclarations.get(declarations);
    if (staticRecord && property in staticRecord) {
      Reflect.deleteProperty(staticRecord, property);
    }

    for (let i = declarations.length - 1; i >= 0; i--) {
      const entry = declarations[i];
      if (Array.isArray(entry) && entry[1] === property) {
        declarations.splice(i, 1);
      }
    }

    this.pushDescriptor(rawProperty, value, declarations);
  }

  private alignTransitions() {
    const alignment = this.transitionAlignment;
    this.transitionAlignment = undefined;

    if (
      !alignment?.sourceIndices ||
      alignment.sourceIndices.length === 0 ||
      !this.rule.d
    ) {
      return;
    }

    const { sourceIndices, duration, delay, timingFunction } = alignment;

    if (duration && duration.length > 1) {
      const aligned = alignTransitionList(duration, sourceIndices);
      this.replaceTransitionDescriptor(
        "transition-duration",
        allEqual(...aligned) ? [aligned[0]] : aligned,
      );
    }

    if (delay && delay.length > 1) {
      const aligned = alignTransitionList(delay, sourceIndices);
      this.replaceTransitionDescriptor(
        "transition-delay",
        allEqual(...aligned) ? [aligned[0]] : aligned,
      );
    }

    if (timingFunction && timingFunction.length > 1) {
      const aligned = alignTransitionList(timingFunction, sourceIndices);
      const next =
        aligned.length === 1 || allEqual(...aligned) ? aligned[0] : aligned;
      this.replaceTransitionDescriptor("transition-timing-function", next);
    }
  }

  applyRuleToSelectors(selectorList = this.selectors): void {
    if (!selectorList.length) {
      // If there are no selectors, we cannot apply the rule
      return;
    }

    if (!this.rule.d && !this.rule.v && !this.rule.c) {
      return;
    }

    this.alignTransitions();

    const normalizedSelectors = getClassNameSelectors(
      selectorList,
      this.options,
    );

    const warnedPseudoElements = new Set<PseudoElement>();

    for (const selector of normalizedSelectors) {
      // We are going to be apply the current rule to n selectors, so we clone the rule
      let rule: StyleRule | undefined = this.cloneRule(this.rule);
      const pseudoElement =
        selector.type === "className" ? selector.pseudoElement : undefined;

      if (pseudoElement) {
        const scoped = scopeRuleToPseudoElement(rule, pseudoElement);

        // One authored rule reports once, however many selectors it expands to
        if (!warnedPseudoElements.has(pseudoElement)) {
          warnedPseudoElements.add(pseudoElement);

          for (const property of scoped.dropped) {
            this.addWarning("style", `::${pseudoElement}`, property);
          }
        }

        rule = scoped.rule;
      }

      if (!rule) {
        continue;
      }

      if (selector.type === "className") {
        const {
          specificity,
          className,
          mediaQuery,
          containerQuery,
          pseudoClassesQuery,
          attributeQuery,
        } = selector;

        if (!className) {
          continue; // No className, nothing to do
        }

        // Combine the specificity of the selector with the rule's specificity
        for (let i = 0; i < specificity.length; i++) {
          const spec = specificity[i];
          if (!spec) continue;
          rule.s[i] = spec + (rule.s[i] ?? 0);
        }

        if (mediaQuery) {
          rule.m ??= [];
          rule.m.push(...mediaQuery);
        }

        if (containerQuery) {
          rule.cq ??= [];
          rule.cq.push(...containerQuery);

          for (const query of containerQuery) {
            const name = query.n;

            if (typeof name !== "string") {
              continue;
            }

            const [first, ...rest] = name.slice(2).split(" ");

            if (typeof first !== "string") {
              continue;
            }

            const containerRule: StyleRule = {
              // These are not "real" rules, so they use the lowest specificity
              s: [0],
              c: [name],
            };

            if (rest.length) {
              containerRule.aq = rest.map((attr) => [
                "a",
                "className",
                "~=",
                attr,
              ]);
            }

            // Create rules for the parent classes
            this.addRuleToRuleSet(first, containerRule);
          }
        }

        if (pseudoClassesQuery) {
          rule.p = { ...rule.p, ...pseudoClassesQuery };
        }

        if (attributeQuery) {
          rule.aq ??= [];
          rule.aq.push(...attributeQuery);
        }

        this.addRuleToRuleSet(className, rule);

        const extraRulesArray = extraRules.get(this.rule);
        if (extraRulesArray) {
          for (const extraRule of extraRulesArray) {
            const merged = this.createRuleFromPartial(rule, extraRule);
            // An extra rule brings its own declarations, so they are scoped as well
            const scopedExtraRule = pseudoElement
              ? scopeRuleToPseudoElement(merged, pseudoElement).rule
              : merged;

            if (scopedExtraRule) {
              this.addRuleToRuleSet(className, scopedExtraRule);
            }
          }
        }
      } else {
        // These can only have variable declarations
        if (!this.rule.v) {
          continue;
        }
        const { type } = selector;
        for (const [name, value] of this.rule.v) {
          this.shared[type] ??= {};
          this.shared[type][name] ??= [];
          const mediaQueries = this.rule.m;
          const variableValue: VariableValue = mediaQueries
            ? [value, [...mediaQueries]]
            : [value];
          // Append extra media queries if they exist
          this.shared[type][name].push(variableValue);

          if (type === "rootVariables" && name === "__rn-css-em") {
            const remName = "__rn-css-rem";
            this.shared[type][remName] ??= [];
            this.shared[type][remName].push(variableValue);
          }
        }
      }
    }
  }

  addContainerQuery(query: ContainerQuery) {
    this.ruleTemplate.cq ??= [];
    this.ruleTemplate.cq.push(query);
  }

  registerProperty(
    name: string,
    inherits: boolean,
    initialValue: StyleDescriptor,
    typed: boolean,
  ) {
    this.shared.propertyRegistrations ??= {};
    this.shared.propertyRegistrations[name] =
      initialValue === undefined
        ? [name, inherits]
        : [name, inherits, initialValue];
    if (typed) (this.shared.typedProperties ??= new Set()).add(name);
  }

  newAnimationFrames(name: string) {
    this.shared.animations ??= {};

    this.animationFrames = this.shared.animations[name];
    if (!this.animationFrames) {
      this.animationFrames = [];
      this.shared.animations[name] = this.animationFrames;
    }
  }

  newAnimationFrame(progress: string) {
    if (!this.animationFrames) {
      throw new Error(
        "No animation frames defined. Call newAnimationFrames first.",
      );
    }

    this.animationDeclarations = [];
    this.animationFrames.push([progress, this.animationDeclarations]);
  }
}

/** A list holds tokens, or for a comma-separated list each item's token array, so a function may sit at any depth. */
function holdsStyleFunction(entry: StyleDescriptor): boolean {
  return (
    isStyleFunction(entry) ||
    (Array.isArray(entry) && entry.some(holdsStyleFunction))
  );
}

function alignTransitionList(
  values: readonly StyleDescriptor[],
  sourceIndices: readonly number[],
): StyleDescriptor[] {
  const length = values.length;
  return sourceIndices.map((index) => values[index % length]);
}

function allEqual(...params: unknown[]) {
  return params.every((param, index, array) => {
    return index === 0 ? true : equal(array[0], param);
  });
}

function equal(a: unknown, b: unknown) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!equal(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === "object" && typeof b === "object") {
    if (Object.keys(a).length !== Object.keys(b).length) return false;
    for (const key in a) {
      if (
        !equal(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
        )
      )
        return false;
    }
    return true;
  }

  return false;
}
