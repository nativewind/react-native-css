import type {
  Declaration,
  DeclarationBlock,
  FontSize,
  MediaRule,
  Rule,
  Selector,
  TokenOrValue,
} from "lightningcss";

import { asciiLowerCase } from "../utilities/ascii-case";
import type { MediaCondition } from "./compiler.types";
import { absoluteLengthToPx } from "./declarations";
import { canMatch, parseMediaQueryCondition } from "./media-query";
import type { StylesheetBuilder } from "./stylesheet";
import { supportsConditionValid } from "./supports";

export type RootFontSizeResult =
  | { readonly kind: "none" }
  | { readonly kind: "static"; readonly value: number }
  | { readonly kind: "dynamic" };

type RuleScope = "top" | "root" | "other";
type FontSizeOutcome = number | "dynamic";
type EvaluatedFontSize = FontSizeOutcome | "ignore";

/**
 * Inspects the parsed stylesheet AST (after variable inlining has folded static
 * custom properties) to determine the effective `:root` `font-size` in pixels.
 *
 * - `"none"`: no supported `:root` `font-size` declaration was found.
 * - `"static"`: the winning `:root` `font-size` is an unconditional absolute length.
 * - `"dynamic"`: the winning `:root` `font-size` depends on runtime state (e.g. a
 *   non-inlined `var()`, viewport unit, `calc()`, or conditional `@media` rule)
 *   and must be resolved at runtime via `--__rn-css-rem`.
 */
export function resolveRootFontSize(
  rules: readonly Rule[],
  builder: StylesheetBuilder,
): RootFontSizeResult {
  let normal: FontSizeOutcome | undefined;
  let important: FontSizeOutcome | undefined;

  const visitBlock = (block: DeclarationBlock, conditional: boolean) => {
    for (const decl of block.declarations ?? []) {
      const evaluated = evaluateFontSizeDeclaration(decl);
      if (evaluated !== "ignore") {
        normal = conditional ? "dynamic" : evaluated;
      }
    }

    for (const decl of block.importantDeclarations ?? []) {
      const evaluated = evaluateFontSizeDeclaration(decl);
      if (evaluated !== "ignore") {
        important = conditional ? "dynamic" : evaluated;
      }
    }
  };

  const visitRules = (
    list: readonly Rule[],
    scope: RuleScope,
    conditional: boolean,
  ) => {
    for (const rule of list) {
      switch (rule.type) {
        case "style": {
          const nextScope = nextRuleScope(rule.value.selectors, scope);
          if (nextScope === "root" && rule.value.declarations) {
            visitBlock(rule.value.declarations, conditional);
          }
          if (rule.value.rules?.length && nextScope !== "other") {
            visitRules(rule.value.rules, nextScope, conditional);
          }
          break;
        }
        case "nested-declarations": {
          if (scope === "root") {
            visitBlock(rule.value.declarations, conditional);
          }
          break;
        }
        case "layer-block": {
          visitRules(rule.value.rules, scope, conditional);
          break;
        }
        case "supports": {
          if (supportsConditionValid(rule.value.condition)) {
            visitRules(rule.value.rules, scope, conditional);
          }
          break;
        }
        case "media": {
          const mediaKind = classifyMediaRule(rule.value, builder);
          if (mediaKind === "never") {
            break;
          }
          visitRules(
            rule.value.rules,
            scope,
            conditional || mediaKind === "conditional",
          );
          break;
        }
        default:
          break;
      }
    }
  };

  visitRules(rules, "top", false);

  const winning = important ?? normal;
  if (winning === undefined) {
    return { kind: "none" };
  }
  if (winning === "dynamic") {
    return { kind: "dynamic" };
  }
  return { kind: "static", value: winning };
}

function nextRuleScope(
  selectors: readonly Selector[],
  parentScope: RuleScope,
): RuleScope {
  if (parentScope === "other") {
    return "other";
  }

  for (const selector of selectors) {
    const meaningful = selector.filter((part) => part.type !== "nesting");
    if (parentScope === "root") {
      if (meaningful.length === 0) {
        return "root";
      }
    } else if (
      meaningful.length === 1 &&
      meaningful[0]?.type === "pseudo-class" &&
      meaningful[0].kind === "root"
    ) {
      return "root";
    }
  }

  return "other";
}

function classifyMediaRule(
  mediaRule: MediaRule,
  builder: StylesheetBuilder,
): "never" | "always" | "conditional" {
  let anyConditional = false;

  for (const query of mediaRule.query.mediaQueries) {
    let platformCondition: MediaCondition | undefined;
    let condition: MediaCondition | undefined;

    if (query.mediaType) {
      if (query.mediaType === "print") {
        if (query.qualifier === "not") {
          return "always";
        }
        continue;
      }

      if (query.mediaType !== "all" && query.mediaType !== "screen") {
        platformCondition = ["=", "platform", asciiLowerCase(query.mediaType)];
      }
    }

    if (query.condition) {
      condition = parseMediaQueryCondition(query.condition, builder);
    }

    let mediaQuery: MediaCondition | undefined =
      platformCondition && condition
        ? ["&", [platformCondition, condition]]
        : (platformCondition ?? condition);

    if (!mediaQuery) {
      if (query.qualifier !== "not") {
        return "always";
      }
      continue;
    }

    if (query.qualifier === "not") {
      mediaQuery = ["!", mediaQuery];
    }

    if (canMatch(mediaQuery)) {
      anyConditional = true;
    }
  }

  return anyConditional ? "conditional" : "never";
}

function evaluateFontSizeDeclaration(decl: Declaration): EvaluatedFontSize {
  if (decl.property === "font-size") {
    return evaluateFontSize(decl.value);
  }

  if (decl.property === "font") {
    return evaluateFontSize(decl.value.size);
  }

  if (
    decl.property === "unparsed" &&
    decl.value.propertyId.property === "font-size"
  ) {
    return evaluateUnparsedFontSize(decl.value.value);
  }

  return "ignore";
}

function evaluateFontSize(value: FontSize): EvaluatedFontSize {
  if (value.type !== "length") {
    return "ignore";
  }

  const size = value.value;
  switch (size.type) {
    case "dimension": {
      const px = absoluteLengthToPx(size.value);
      if (px !== undefined) {
        return Number.isFinite(px) && px >= 0 ? px : "ignore";
      }
      if (size.value.unit === "vw" || size.value.unit === "vh") {
        return "dynamic";
      }
      return "ignore";
    }
    case "calc":
      return "dynamic";
    case "percentage":
      return "ignore";
    default:
      size satisfies never;
      return "ignore";
  }
}

function evaluateUnparsedFontSize(
  tokens: readonly TokenOrValue[],
): EvaluatedFontSize {
  const meaningful = tokens.filter(
    (token) =>
      token.type !== "token" ||
      (token.value.type !== "white-space" && token.value.type !== "comment"),
  );

  if (meaningful.length === 0) {
    return "ignore";
  }

  if (meaningful.length === 1) {
    const only = meaningful[0];
    if (!only) {
      return "ignore";
    }

    switch (only.type) {
      case "length": {
        const px = absoluteLengthToPx(only.value);
        if (px !== undefined) {
          return Number.isFinite(px) && px >= 0 ? px : "ignore";
        }
        if (only.value.unit === "vw" || only.value.unit === "vh") {
          return "dynamic";
        }
        return "ignore";
      }
      case "token": {
        if (only.value.type === "dimension") {
          const px = absoluteLengthToPx(only.value);
          if (px !== undefined) {
            return Number.isFinite(px) && px >= 0 ? px : "ignore";
          }
          const unit = asciiLowerCase(only.value.unit);
          if (
            unit === "vw" ||
            unit === "vh" ||
            unit === "rnw" ||
            unit === "rnh"
          ) {
            return "dynamic";
          }
          return "ignore";
        }
        if (only.value.type === "number" && only.value.value === 0) {
          return 0;
        }
        return "ignore";
      }
      case "var":
      case "env":
      case "function":
        return "dynamic";
      default:
        return "ignore";
    }
  }

  // Multi-token unparsed value (e.g. from a folded variable or expression)
  for (const token of meaningful) {
    if (
      token.type === "var" ||
      token.type === "env" ||
      token.type === "function" ||
      (token.type === "length" &&
        (token.value.unit === "vw" || token.value.unit === "vh"))
    ) {
      return "dynamic";
    }
  }

  return "ignore";
}
