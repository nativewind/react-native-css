import type {
  Declaration,
  DeclarationBlock,
  Rule,
  Selector,
  StyleSheet,
  TokenOrValue,
  UnresolvedColor,
} from "lightningcss";

import type { UniqueVarInfo } from "./compiler.types";
import { needsDimensionToken } from "./individual-transforms";

export interface VariableInliningPlan {
  readonly vars: ReadonlyMap<string, UniqueVarInfo>;
  readonly universalNames: ReadonlySet<string>;
  readonly unreadVars: ReadonlySet<string>;
}

// A custom property is scoped to the elements its rule matches (css-variables-1 §2), so a value folds only where every matching element provably holds it.
// Runs over a read-only StyleSheet snapshot so callers can apply only changed declarations back to lightningcss.
export function planVariableInlining(
  stylesheet: StyleSheet,
  exclude: readonly string[],
  nonInheriting: ReadonlySet<string>,
): VariableInliningPlan {
  const scope = collectVariableScope(stylesheet, exclude, nonInheriting);

  for (const name of [...scope.vars.keys()]) {
    flattenVar(name, scope);
  }

  forEachDeclarationBlock(stylesheet.rules, (block) => {
    foldDeclarationBlock(block, scope);
  });

  const reads = collectRuntimeReads(stylesheet.rules, scope);
  const unreadVars = new Set<string>();

  for (const name of scope.vars.keys()) {
    if (!reads.has(name)) {
      unreadVars.add(name);
    }
  }

  return {
    vars: scope.vars,
    universalNames: scope.universalNames,
    unreadVars,
  };
}

export function declarationCount(block: DeclarationBlock | undefined): number {
  if (!block) return 0;
  return (
    (block.importantDeclarations?.length ?? 0) +
    (block.declarations?.length ?? 0)
  );
}

export function blockLocalVarNames(
  block: DeclarationBlock | undefined,
  plan: VariableInliningPlan,
): Set<string> | undefined {
  if (!block) return undefined;

  let found: Set<string> | undefined;

  const scan = (declarations: readonly Declaration[] | undefined) => {
    if (!declarations) return;
    for (const declaration of declarations) {
      if (
        declaration.property === "custom" &&
        plan.vars.has(declaration.value.name) &&
        !plan.universalNames.has(declaration.value.name)
      ) {
        found ??= new Set();
        found.add(declaration.value.name);
      }
    }
  };

  scan(block.importantDeclarations);
  scan(block.declarations);

  return found;
}

export function foldDeclaration(
  declaration: Declaration,
  plan: VariableInliningPlan,
  blockLocalNames: ReadonlySet<string> | undefined,
): Declaration | Declaration[] | undefined {
  const isFoldable = (name: string) =>
    plan.universalNames.has(name) || blockLocalNames?.has(name) === true;

  if (declaration.property === "custom") {
    if (plan.unreadVars.has(declaration.value.name)) {
      return [];
    }

    const folded = foldTokenList(
      declaration.value.value,
      plan.vars,
      isFoldable,
    );
    if (!folded) {
      return undefined;
    }

    return {
      property: "custom",
      value: {
        name: declaration.value.name,
        value: sanitizeTokenList(folded),
      },
    };
  }

  if (declaration.property === "unparsed") {
    const folded = foldTokenList(
      declaration.value.value,
      plan.vars,
      isFoldable,
    );
    if (!folded) {
      return undefined;
    }

    return {
      property: "unparsed",
      value: {
        propertyId: declaration.value.propertyId,
        value: sanitizeTokenList(folded),
      },
    };
  }

  return undefined;
}

interface VariableScope {
  readonly vars: Map<string, UniqueVarInfo>;
  readonly declaringBlocks: Map<string, DeclarationBlock>;
  readonly universalNames: Set<string>;
}

// Every matching element holds the property when its declaration is universal and unconditional, or when the reference shares its block
function canFold(
  name: string,
  block: DeclarationBlock | undefined,
  scope: VariableScope,
) {
  return (
    scope.universalNames.has(name) ||
    (block !== undefined && scope.declaringBlocks.get(name) === block)
  );
}

function forEachDeclarationBlock(
  rules: Rule[],
  visit: (block: DeclarationBlock) => void,
): void {
  for (const rule of rules) {
    switch (rule.type) {
      case "custom":
      case "font-face":
      case "font-palette-values":
      case "font-feature-values":
      case "namespace":
      case "layer-statement":
      case "property":
      case "view-transition":
      case "ignored":
      case "unknown":
      case "import":
      case "page":
      case "counter-style":
      case "moz-document":
      case "nesting":
      case "viewport":
      case "custom-media":
      case "scope":
      case "starting-style":
        break;
      case "keyframes":
        for (const keyframe of rule.value.keyframes) {
          visit(keyframe.declarations);
        }
        break;
      case "style":
        if (rule.value.declarations) {
          visit(rule.value.declarations);
        }
        forEachDeclarationBlock(rule.value.rules ?? [], visit);
        break;
      case "nested-declarations":
        visit(rule.value.declarations);
        break;
      case "media":
      case "supports":
      case "layer-block":
      case "container":
        forEachDeclarationBlock(rule.value.rules, visit);
        break;
    }
  }
}

function declarationsOf(block: DeclarationBlock): Declaration[] {
  return [
    ...(block.declarations ?? []),
    ...(block.importantDeclarations ?? []),
  ];
}

function foldDeclarationBlock(block: DeclarationBlock, scope: VariableScope) {
  const isFoldable = (name: string) => canFold(name, block, scope);

  for (const declaration of declarationsOf(block)) {
    if (
      declaration.property === "unparsed" ||
      declaration.property === "custom"
    ) {
      const next = foldTokenList(
        declaration.value.value,
        scope.vars,
        isFoldable,
      );
      if (next) {
        declaration.value.value = next;
      }
    }
  }
}

function collectRuntimeReads(rules: Rule[], scope: VariableScope) {
  const reads = new Set<string>();
  const readsOfCandidates = new Map<string, string[]>();
  const pending: string[] = [];

  const read = (name: string) => {
    if (!reads.has(name)) {
      reads.add(name);
      pending.push(name);
    }
  };

  forEachDeclarationBlock(rules, (block) => {
    for (const declaration of declarationsOf(block)) {
      if (declaration.property === "custom") {
        const { name, value } = declaration.value;

        // A candidate's own value is read only while something reads the candidate
        if (scope.vars.has(name)) {
          const names = readsOfCandidates.get(name) ?? [];
          forEachReadName(value, (readName) => names.push(readName));
          readsOfCandidates.set(name, names);
        } else {
          forEachReadName(value, read);
        }
      } else if (declaration.property === "unparsed") {
        forEachReadName(declaration.value.value, read);
      }
    }
  });

  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    for (const readName of readsOfCandidates.get(name) ?? []) {
      read(readName);
    }
  }

  return reads;
}

function forEachReadName(
  parts: TokenOrValue[],
  visit: (name: string) => void,
): void {
  for (const part of parts) {
    switch (part.type) {
      case "var":
        visit(part.value.name.ident);
        forEachReadName(part.value.fallback ?? [], visit);
        break;
      case "env":
        forEachReadName(part.value.fallback ?? [], visit);
        break;
      case "function":
        forEachReadName(part.value.arguments, visit);
        break;
      case "unresolved-color":
        switch (part.value.type) {
          case "rgb":
          case "hsl":
            forEachReadName(part.value.alpha, visit);
            break;
          case "light-dark":
            forEachReadName(part.value.light, visit);
            forEachReadName(part.value.dark, visit);
            break;
          default:
            part.value satisfies never;
        }
        break;
      default:
        break;
    }
  }
}

function foldTokenList(
  parts: TokenOrValue[],
  vars: ReadonlyMap<string, UniqueVarInfo>,
  isFoldable: (name: string) => boolean,
): TokenOrValue[] | undefined {
  let changed = false;
  const out: TokenOrValue[] = [];

  for (const part of parts) {
    const next = foldPart(part, vars, isFoldable);
    if (next !== part) {
      changed = true;
      if (Array.isArray(next)) {
        for (const item of next) {
          out.push(item);
        }
      } else {
        out.push(next);
      }
    } else {
      out.push(part);
    }
  }

  return changed ? out : undefined;
}

function foldPart(
  part: TokenOrValue,
  vars: ReadonlyMap<string, UniqueVarInfo>,
  isFoldable: (name: string) => boolean,
): TokenOrValue | TokenOrValue[] {
  if (part.type === "var") {
    const name = part.value.name.ident;
    const varInfo = vars.get(name);

    if (!varInfo || !isFoldable(name)) {
      if (part.value.fallback) {
        const nextFallback = foldTokenList(
          part.value.fallback,
          vars,
          isFoldable,
        );
        if (nextFallback) {
          return {
            type: "var",
            value: { ...part.value, fallback: nextFallback },
          };
        }
      }

      return part;
    }

    if (varInfo.value === undefined) {
      if (part.value.fallback) {
        return (
          foldTokenList(part.value.fallback, vars, isFoldable) ??
          part.value.fallback
        );
      }

      return [];
    }

    // `--a: var(--b)` has no value where --b has none, so var(--b) takes over the fallback
    const [alias, ...others] = varInfo.value.filter(isMeaningful);
    if (
      part.value.fallback &&
      others.length === 0 &&
      alias?.type === "var" &&
      !alias.value.fallback
    ) {
      return {
        type: "var",
        value: {
          ...alias.value,
          fallback:
            foldTokenList(part.value.fallback, vars, isFoldable) ??
            part.value.fallback,
        },
      };
    }

    return varInfo.value;
  } else if (part.type === "function") {
    const nextArgs = foldTokenList(part.value.arguments, vars, isFoldable);
    if (!nextArgs) {
      return part;
    }

    return {
      type: "function",
      value: { name: part.value.name, arguments: nextArgs },
    };
  }

  return part;
}

function dimensionToken(value: number, unit: string): TokenOrValue {
  return { type: "token", value: { type: "dimension", value, unit } };
}

// Strips null Option fields (parcel-bundler/lightningcss#1065, #1081) and rewrites
// out-of-range integer dimensions as raw dimension tokens (#1188) on declarations
// returned to lightningcss >= 1.30.2.
function sanitizeTokenList(parts: TokenOrValue[]): TokenOrValue[] {
  return parts.map((part) => sanitizeTokenOrValue(part));
}

function sanitizeTokenOrValue(part: TokenOrValue): TokenOrValue {
  switch (part.type) {
    case "var": {
      const name =
        part.value.name.from == null
          ? { ident: part.value.name.ident }
          : part.value.name;

      return part.value.fallback == null
        ? { type: "var", value: { name } }
        : {
            type: "var",
            value: {
              name,
              fallback: sanitizeTokenList(part.value.fallback),
            },
          };
    }
    case "env": {
      const name =
        part.value.name.type === "custom" && part.value.name.from == null
          ? { type: "custom" as const, ident: part.value.name.ident }
          : part.value.name;
      const base =
        part.value.indices !== undefined
          ? { name, indices: part.value.indices }
          : { name };

      return part.value.fallback == null
        ? { type: "env", value: base }
        : {
            type: "env",
            value: {
              ...base,
              fallback: sanitizeTokenList(part.value.fallback),
            },
          };
    }
    case "function":
      return {
        type: "function",
        value: {
          name: part.value.name,
          arguments: sanitizeTokenList(part.value.arguments),
        },
      };
    case "unresolved-color":
      switch (part.value.type) {
        case "rgb":
        case "hsl":
          return {
            type: "unresolved-color",
            value: {
              ...part.value,
              alpha: sanitizeTokenList(part.value.alpha),
            },
          };
        case "light-dark":
          return {
            type: "unresolved-color",
            value: {
              type: "light-dark",
              light: sanitizeTokenList(part.value.light),
              dark: sanitizeTokenList(part.value.dark),
            },
          };
        default:
          part.value satisfies never;
          return part;
      }
    case "length":
      return needsDimensionToken(part.value.value)
        ? dimensionToken(part.value.value, part.value.unit)
        : part;
    case "angle":
      return needsDimensionToken(part.value.value)
        ? dimensionToken(part.value.value, part.value.type)
        : part;
    case "time":
      return needsDimensionToken(part.value.value)
        ? dimensionToken(
            part.value.value,
            part.value.type === "seconds" ? "s" : "ms",
          )
        : part;
    case "resolution":
      return needsDimensionToken(part.value.value)
        ? dimensionToken(part.value.value, part.value.type)
        : part;
    case "token":
    case "color":
    case "url":
    case "dashed-ident":
    case "animation-name":
      return part;
    default:
      part satisfies never;
      return part;
  }
}

function flattenVar(
  name: string,
  scope: VariableScope,
  seen = new Set<string>(),
) {
  if (seen.has(name)) {
    scope.vars.delete(name);
  }

  seen.add(name);

  let varInfo = scope.vars.get(name);

  if (!varInfo || varInfo.flat) {
    return;
  }

  // A value is substituted only into its declaring block, so a var() inside it folds on that block's terms
  const declaringBlock = scope.declaringBlocks.get(name);
  const isFoldable = (nestedName: string) =>
    canFold(nestedName, declaringBlock, scope);

  let varInfoValue = varInfo.value?.flatMap((part) => {
    if (part.type === "var") {
      const nestedName = part.value.name.ident;

      flattenVar(nestedName, scope, seen);

      if (isFoldable(nestedName)) {
        const nestedVarInfo = scope.vars.get(nestedName);
        if (nestedVarInfo?.value) {
          return nestedVarInfo.value;
        }
      }
    }
    return foldPart(part, scope.vars, isFoldable);
  });

  // If the variable is shorthand for "initial", substitute it for undefined
  if (
    varInfoValue?.length === 2 &&
    varInfoValue[0]?.type === "token" &&
    varInfoValue[0].value.type === "ident" &&
    varInfoValue[0].value.value === "initial" &&
    varInfoValue[1]?.type === "token" &&
    varInfoValue[1].value.type === "white-space"
  ) {
    varInfoValue = undefined;
  }

  varInfo = {
    flat: true,
    value: varInfoValue,
  };

  scope.vars.set(name, varInfo);
}

type Reach = "every-element" | "inherited-from-root" | "matched-elements";

interface RuleScope {
  readonly reach: Reach;
  readonly conditional: boolean;
}

interface CustomDeclaration {
  readonly block: DeclarationBlock;
  readonly reach: Reach;
  readonly value: TokenOrValue[];
}

const DOCUMENT_SCOPE: RuleScope = {
  reach: "matched-elements",
  conditional: false,
};

// Separates a value spliced between tokens, as the source's own whitespace did
const VALUE_SEPARATOR: TokenOrValue = {
  type: "token",
  value: { type: "white-space", value: " " },
};

const CSS_WIDE_KEYWORD = /^(initial|inherit|unset|revert|revert-layer)$/i;

/**
 * The variables to leave to the runtime because they could turn out to be invalid. Folded, such a value would lose what
 * makes it invalid, and the reader its fallback. `initial` and a lone var() still fold, as theme aliases are written that
 * way, unless a value left to the runtime reads them
 */
function findUncertainNames(
  declared: ReadonlyMap<string, readonly CustomDeclaration[]>,
  nonInheriting: ReadonlySet<string>,
): Set<string> {
  const certain = new Map<string, boolean>();
  const path: string[] = [];
  const cyclic = new Set<string>();

  // Whether every declaration of the variable is certain to give it a value
  const isCertain = (name: string): boolean => {
    const known = certain.get(name);
    if (known !== undefined) return known;

    const start = path.indexOf(name);
    if (start !== -1) {
      for (const member of path.slice(start)) cyclic.add(member);
      return false;
    }

    path.push(name);
    const declarations = declared.get(name) ?? [];
    // A cycle can also run through a fallback that isn't used
    for (const { value } of declarations) {
      forEachReadName(value, (read) => isCertain(read));
    }
    path.pop();

    const result =
      declarations.length > 0 &&
      !cyclic.has(name) &&
      declarations.every(
        ({ block, value }) =>
          !isCssWideKeyword(value) && !hasUncertainVar(value, block),
      );
    certain.set(name, result);
    return result;
  };

  const hasUncertainVar = (
    parts: readonly TokenOrValue[],
    block: DeclarationBlock,
  ): boolean =>
    parts.some((part) => {
      switch (part.type) {
        case "var": {
          const { name, fallback } = part.value;
          const reachesBlock = declared
            .get(name.ident)
            ?.some(
              (declaration) =>
                declaration.block === block ||
                declaration.reach === "every-element" ||
                (declaration.reach === "inherited-from-root" &&
                  !nonInheriting.has(name.ident)),
            );
          if (reachesBlock && isCertain(name.ident)) return false;
          return fallback ? hasUncertainVar(fallback, block) : true;
        }
        case "function":
          return hasUncertainVar(part.value.arguments, block);
        case "unresolved-color":
          return part.value.type === "light-dark"
            ? hasUncertainVar(part.value.light, block) ||
                hasUncertainVar(part.value.dark, block)
            : hasUncertainVar(part.value.alpha, block);
        default:
          return false;
      }
    });

  const canStillFold = (name: string): boolean => {
    if (isCertain(name)) return true;
    if (cyclic.has(name)) return false;

    return (declared.get(name) ?? []).every(({ value }) => {
      const parts = value.filter(isMeaningful);
      const [part] = parts;
      if (parts.length !== 1) return false;
      if (part?.type !== "var") return isInitialKeyword(value);
      if (part.value.fallback) return false;

      const target = part.value.name.ident;
      return (
        canStillFold(target) &&
        !declared.get(target)?.some((other) => isInitialKeyword(other.value))
      );
    });
  };

  const uncertain = new Set<string>();
  const leave = (name: string) => {
    if (uncertain.has(name)) return;
    uncertain.add(name);
    for (const { value } of declared.get(name) ?? []) {
      forEachReadName(value, (read) => {
        if (declared.has(read) && !isCertain(read)) leave(read);
      });
    }
  };

  for (const name of declared.keys()) {
    if (!canStillFold(name)) leave(name);
  }

  return uncertain;
}

function isMeaningful(part: TokenOrValue) {
  return (
    part.type !== "token" ||
    (part.value.type !== "white-space" && part.value.type !== "comment")
  );
}

function loneIdent(value: readonly TokenOrValue[]): string | undefined {
  const [part, ...others] = value.filter(isMeaningful);
  return others.length === 0 &&
    part?.type === "token" &&
    part.value.type === "ident"
    ? part.value.value
    : undefined;
}

function isCssWideKeyword(value: readonly TokenOrValue[]) {
  return CSS_WIDE_KEYWORD.test(loneIdent(value) ?? "");
}

function isInitialKeyword(value: readonly TokenOrValue[]) {
  return loneIdent(value) === "initial";
}

function collectVariableScope(
  stylesheet: StyleSheet,
  exclude: readonly string[],
  nonInheriting: ReadonlySet<string>,
): VariableScope {
  const declared = new Map<string, CustomDeclaration[]>();

  const annotateBlock = (block: DeclarationBlock, ruleScope: RuleScope) => {
    for (const declaration of declarationsOf(block)) {
      if (declaration.property !== "custom") continue;

      const { name, value } = declaration.value;
      if (!name.startsWith("--") || exclude.includes(name)) continue;

      const declarations = declared.get(name) ?? [];
      declarations.push({
        block,
        reach: ruleScope.conditional ? "matched-elements" : ruleScope.reach,
        value,
      });
      declared.set(name, declarations);
    }
  };

  const annotateRule = (rule: Rule, ruleScope: RuleScope): void => {
    switch (rule.type) {
      case "style": {
        const nested: RuleScope = {
          ...ruleScope,
          reach: selectorReach(rule.value.selectors, ruleScope),
        };
        if (rule.value.declarations) {
          annotateBlock(rule.value.declarations, nested);
        }
        for (const child of rule.value.rules ?? []) {
          annotateRule(child, nested);
        }
        return;
      }
      case "nested-declarations":
        annotateBlock(rule.value.declarations, ruleScope);
        return;
      case "keyframes":
        for (const keyframe of rule.value.keyframes) {
          annotateBlock(keyframe.declarations, {
            ...ruleScope,
            reach: "matched-elements",
          });
        }
        return;
      case "media":
      case "container":
        for (const child of rule.value.rules) {
          annotateRule(child, {
            reach: "matched-elements",
            conditional: true,
          });
        }
        return;
      case "supports":
      case "layer-block":
        for (const child of rule.value.rules) {
          annotateRule(child, ruleScope);
        }
        return;
      default:
        return;
    }
  };

  for (const rule of stylesheet.rules) annotateRule(rule, DOCUMENT_SCOPE);

  const scope: VariableScope = {
    vars: new Map(),
    declaringBlocks: new Map(),
    universalNames: new Set(),
  };

  for (const [name, declarations] of declared) {
    // Which of two declarations wins depends on the element
    const [declaration, ...others] = declarations;
    if (!declaration || others.length > 0) continue;

    scope.vars.set(name, { value: [...declaration.value, VALUE_SEPARATOR] });
    scope.declaringBlocks.set(name, declaration.block);

    if (
      declaration.reach === "every-element" ||
      (declaration.reach === "inherited-from-root" && !nonInheriting.has(name))
    ) {
      scope.universalNames.add(name);
    }
  }

  // A non-inheriting property has one value on every element only when universal rules are all that declare it
  const runtimeVariables = new Set(
    Array.from(nonInheriting).filter((name) => {
      const declarations = declared.get(name);
      return (
        declarations === undefined ||
        declarations.some(({ reach }) => reach !== "every-element")
      );
    }),
  );

  const uncertainNames = findUncertainNames(declared, nonInheriting);

  // Left to the runtime, since a value that refers to a runtime variable is computed where it is declared
  for (const [name, info] of [...scope.vars]) {
    if (
      uncertainNames.has(name) ||
      runtimeVariables.has(name) ||
      refersToAny(info.value, runtimeVariables)
    ) {
      scope.vars.delete(name);
      scope.universalNames.delete(name);
    }
  }

  return scope;
}

// A `*` in the list declares on every element, and a nested rule reaches only as far as its parent
function selectorReach(selectors: Selector[], ruleScope: RuleScope): Reach {
  const reaches = selectors.map((selector): Reach => {
    const meaningful = selector.filter(
      (component) => component.type !== "nesting",
    );

    if (meaningful.length === 0) {
      return ruleScope.reach;
    }

    if (meaningful.length !== 1) {
      // A compound or combined selector, such as `:root .theme`, matches less than the whole document
      return "matched-elements";
    }

    const [component] = meaningful;

    switch (component?.type) {
      case "universal":
        return "every-element";
      case "type":
        // Every element descends from html, and no other element name can be relied on
        return component.name === "html"
          ? "inherited-from-root"
          : "matched-elements";
      case "pseudo-class":
        return component.kind === "root" || component.kind === "host"
          ? "inherited-from-root"
          : "matched-elements";
      default:
        return "matched-elements";
    }
  });

  if (reaches.includes("every-element")) return "every-element";
  if (reaches.includes("inherited-from-root")) return "inherited-from-root";
  return "matched-elements";
}

function refersToAny(
  value: readonly TokenOrValue[] | null | undefined,
  names: ReadonlySet<string>,
): boolean {
  return value?.some((part) => partRefersToAny(part, names)) ?? false;
}

function partRefersToAny(
  part: TokenOrValue,
  names: ReadonlySet<string>,
): boolean {
  switch (part.type) {
    case "var":
      return (
        names.has(part.value.name.ident) ||
        refersToAny(part.value.fallback, names)
      );
    case "env":
      return refersToAny(part.value.fallback, names);
    case "function":
      return refersToAny(part.value.arguments, names);
    case "unresolved-color":
      return unresolvedColorRefersToAny(part.value, names);
    case "token":
    case "color":
    case "url":
    case "length":
    case "angle":
    case "time":
    case "resolution":
    case "dashed-ident":
    case "animation-name":
      return false;
    default:
      part satisfies never;
      return false;
  }
}

function unresolvedColorRefersToAny(
  color: UnresolvedColor,
  names: ReadonlySet<string>,
): boolean {
  switch (color.type) {
    case "rgb":
    case "hsl":
      return refersToAny(color.alpha, names);
    case "light-dark":
      return refersToAny(color.light, names) || refersToAny(color.dark, names);
    default:
      color satisfies never;
      return false;
  }
}
