import type { StyleDescriptor } from "react-native-css/compiler";
import { isCommaList } from "react-native-css/utilities";

import type { SimpleResolveValue } from "../resolve";

const currentColor: StyleDescriptor = [{}, "var", "__rn-css-color"];

/** What one shadow property accepts, as lightningcss parses it for the compiler. */
export interface ShadowGrammar {
  readonly maxLengths: 3 | 4;
  readonly acceptsInset: boolean;
}

export interface Shadow {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly blurRadius: number;
  readonly spreadDistance: number;
  readonly color: unknown;
  /** Present only on an inset shadow, as React Native's boxShadow takes it. */
  readonly inset?: true;
}

/** Every shadow in a resolved list, or `undefined` when one is not a shadow, with the compiler's defaults for what it omits. */
export function readShadows(
  value: unknown,
  grammar: ShadowGrammar,
  resolveValue: SimpleResolveValue,
): readonly Shadow[] | undefined {
  // resolveList already splices a var() that resolved to part of a shadow, and keeps a comma-separated list as an array of arrays
  const groups = !Array.isArray(value)
    ? [[value]]
    : isCommaList(value)
      ? value
      : [value];
  const shadows: Shadow[] = [];

  for (const tokens of groups) {
    const shadow = readShadow(tokens, grammar, resolveValue);

    if (shadow === undefined) {
      return undefined;
    }

    shadows.push(shadow);
  }

  return shadows;
}

function readShadow(
  tokens: readonly unknown[],
  grammar: ShadowGrammar,
  resolveValue: SimpleResolveValue,
): Shadow | undefined {
  const lengths: number[] = [];
  let lengthsEnded = false;
  let color: unknown;
  let inset = false;

  for (const token of tokens) {
    if (typeof token === "number") {
      if (lengthsEnded || lengths.length === grammar.maxLengths) {
        return undefined;
      }

      lengths.push(token);
      continue;
    }

    lengthsEnded = lengths.length > 0;

    if (isInsetKeyword(token)) {
      if (!grammar.acceptsInset || inset) {
        return undefined;
      }

      inset = true;
    } else if (token === undefined || token === null || color !== undefined) {
      return undefined;
    } else {
      color = token;
    }
  }

  const [offsetX, offsetY, blurRadius = 0, spreadDistance = 0] = lengths;

  if (offsetX === undefined || offsetY === undefined) {
    return undefined;
  }

  const shadow = {
    offsetX,
    offsetY,
    blurRadius,
    spreadDistance,
    color: color ?? resolveValue(currentColor),
  };

  return inset ? { ...shadow, inset } : shadow;
}

function isInsetKeyword(token: unknown): boolean {
  return typeof token === "string" && token.toLowerCase() === "inset";
}
