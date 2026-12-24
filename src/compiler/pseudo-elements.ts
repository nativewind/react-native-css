import { isStyleFunction } from "../utilities/style-descriptor";
import type { StyleDeclaration, StyleRule } from "./compiler.types";

export function modifyRuleForSelection(rule: StyleRule): StyleRule | undefined {
  if (!rule.d) {
    return;
  }

  rule.d = rule.d.flatMap((declaration): StyleDeclaration[] => {
    return modifyStyleDeclaration(declaration, "color", "selectionColor");
  });

  return withoutColorVariable(rule);
}

export function modifyRuleForPlaceholder(
  rule: StyleRule,
): StyleRule | undefined {
  if (!rule.d) {
    return;
  }

  rule.d = rule.d.flatMap((declaration): StyleDeclaration[] => {
    return modifyStyleDeclaration(declaration, "color", "placeholderTextColor");
  });

  return withoutColorVariable(rule);
}

/** The color becomes a prop for the pseudo-element, so it isn't the `currentcolor` of its element or the element's children. Its font size still reaches the element, so `em` has to follow it */
function withoutColorVariable(rule: StyleRule): StyleRule {
  // Kept even when empty: it makes the element a variable provider, so a text color can come and go without remounting it
  rule.v &&= rule.v.filter(([name]) => name !== "__rn-css-color");

  return rule;
}

function modifyStyleDeclaration(
  declaration: StyleDeclaration,
  from: string,
  to: string,
): StyleDeclaration[] {
  if (Array.isArray(declaration)) {
    if (isStyleFunction(declaration) && declaration[2] === from) {
      declaration = [...declaration] as StyleDeclaration;
      declaration[2] = [to];
      return [declaration];
    } else if (declaration[1] === from) {
      declaration = [...declaration] as StyleDeclaration;
      declaration[1] = [to];
      return [declaration];
    }
  } else if (typeof declaration === "object") {
    const { color: selectionColor, ...rest } = declaration;

    if (selectionColor) {
      return [rest, [selectionColor, [to]]] as StyleDeclaration[];
    }
  }

  return [declaration];
}
