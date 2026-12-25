import {
  postProcessStyleFunction,
  SELECTION_BACKGROUND,
} from "../utilities/style-descriptor";
import type {
  PseudoElement,
  StyleDeclaration,
  StyleDescriptor,
  StyleRule,
  VariableDescriptor,
} from "./compiler.types";

/**
 * What each pseudo-element can express on the host component, and where it is written.
 * selectionColor is the highlight, which CSS styles with background-color. color is accepted
 * too, as Nativewind v4 and earlier v5 releases used it, and gives way to background-color
 */
const pseudoElementProps: Record<PseudoElement, Record<string, string>> = {
  selection: {
    color: "selectionColor",
    backgroundColor: SELECTION_BACKGROUND,
  },
  placeholder: { color: "placeholderTextColor" },
};

/** The color a ::selection declares, which is the currentcolor of its background */
const SELECTION_TEXT_COLOR = "__rn-css-selection-color";

/**
 * What scoping does with each StyleRule field: a `carried` field is kept as it is, a `rebuilt`
 * field is recomputed for the pseudo-element, and a `dropped` field never reaches the host.
 * Typed over every StyleRule field, so a new one fails to compile until it is classified
 */
export const pseudoElementFieldPolicy = {
  s: "carried",
  m: "carried",
  p: "carried",
  cq: "carried",
  aq: "carried",
  d: "rebuilt",
  dv: "rebuilt",
  v: "rebuilt",
  pe: "rebuilt",
  c: "dropped",
  a: "dropped",
  target: "dropped",
} as const satisfies Record<keyof StyleRule, "carried" | "rebuilt" | "dropped">;

export interface ScopedRule {
  /** The rule to register, or undefined when the pseudo-element is left with nothing */
  rule: StyleRule | undefined;
  /** What the pseudo-element cannot express, in declaration order */
  dropped: string[];
}

/**
 * Rebuild a rule as the pseudo-element's own: the declarations it can express and the
 * variables it declares, under the selector's own conditions. Anything else would style the
 * host element
 */
export function scopeRuleToPseudoElement(
  rule: StyleRule,
  pseudoElement: PseudoElement,
): ScopedRule {
  const props = pseudoElementProps[pseudoElement];

  const declarations: StyleDeclaration[] = [];
  const dropped: string[] = [];

  for (const declaration of rule.d ?? []) {
    scopeDeclaration(declaration, props, declarations, dropped);
  }

  // container-name, container-type and the container shorthand all record only the name
  if (rule.c?.length) {
    dropped.push("container");
  }

  // The compiler mirrors color and font-size into variables of its own, which would be the element's.
  // Only a ::selection keeps its color, for currentcolor in its background
  const variables = rule.v?.flatMap(([name, value]): VariableDescriptor[] => {
    if (name === "__rn-css-color" && pseudoElement === "selection") {
      return [[SELECTION_TEXT_COLOR, value]];
    }

    return name.startsWith("__rn-css-") && name !== SELECTION_TEXT_COLOR
      ? []
      : [[name, value]];
  });

  // A rule with only dropped declarations stays if it declared a variable, the compiler's included,
  // so that the element remains a variable provider
  if (!declarations.length && !variables?.length && !(rule.d && rule.v)) {
    return { rule: undefined, dropped };
  }

  // `v` stays even when empty. It keeps the element a variable provider, so that a text color can come and go without
  // remounting the children, and the runtime only looks for `pe` on a rule that has it
  const scoped: StyleRule = {
    s: rule.s,
    pe: pseudoElement,
    v: variables ?? [],
  };

  if (declarations.length) scoped.d = declarations;
  if (rule.m) scoped.m = rule.m;
  if (rule.p) scoped.p = rule.p;
  if (rule.cq) scoped.cq = rule.cq;
  if (rule.aq) scoped.aq = rule.aq;

  if (declarations.some(usesVariables)) {
    scoped.dv = 1;
  }

  return { rule: scoped, dropped };
}

function scopeDeclaration(
  declaration: StyleDeclaration,
  props: Record<string, string>,
  declarations: StyleDeclaration[],
  dropped: string[],
): void {
  if (Array.isArray(declaration)) {
    const property = toPropertyName(declaration[1]);
    const to = props[property];

    if (!to) {
      dropped.push(property);
      return;
    }

    const value =
      to === SELECTION_BACKGROUND
        ? readSelectionColor(declaration[0])
        : declaration[0];

    declarations.push(
      declaration.length === 3 ? [value, [to], declaration[2]] : [value, [to]],
    );

    return;
  }

  for (const [property, value] of Object.entries(declaration)) {
    const to = props[property];

    if (to) {
      declarations.push([value, [to]]);
    } else {
      dropped.push(property);
    }
  }
}

/** currentcolor in a ::selection background is the ::selection's own color, or else the element's */
function readSelectionColor(value: StyleDescriptor): StyleDescriptor {
  if (!Array.isArray(value)) {
    return value;
  }

  if (value[1] === "var" && value[2] === "__rn-css-color") {
    return [{}, "var", [SELECTION_TEXT_COLOR, value], 1];
  }

  return (value as StyleDescriptor[]).map(readSelectionColor);
}

/**
 * The React Native property a declaration writes, spelled the way the runtime reads it: a
 * leading `&` routes the path to the top level and `[n]` is an index
 */
function toPropertyName(path: string | string[]): string {
  if (!Array.isArray(path)) {
    return path;
  }

  return path.reduce((name, segment, index) => {
    if (index === 0 && segment === "&") {
      return name;
    }

    if (segment.startsWith("[")) {
      return `${name}${segment}`;
    }

    return name ? `${name}.${segment}` : segment;
  }, "");
}

function usesVariables(declaration: StyleDeclaration): boolean {
  return (
    Array.isArray(declaration) && postProcessStyleFunction(declaration[0])[1]
  );
}
