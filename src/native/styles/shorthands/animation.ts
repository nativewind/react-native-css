import type { StyleDescriptor } from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native-internal";
import { isCommaList, isStyleFunction } from "react-native-css/utilities";

import type { Getter } from "../../reactivity";
import { ShortHandSymbol } from "../constants";
import {
  createCubicBezierEasing,
  createStepsEasing,
} from "../functions/_animation-timing";
import type {
  ResolveValueOptions,
  SimpleResolveValue,
  StyleFunctionResolver,
} from "../resolve";
import { isCssTime, TimeSymbol } from "../units";

const TIMING_KEYWORDS = new Set([
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
]);

const DIRECTION_KEYWORDS = new Set([
  "normal",
  "reverse",
  "alternate",
  "alternate-reverse",
]);

const FILL_MODE_KEYWORDS = new Set(["none", "forwards", "backwards", "both"]);

const PLAY_STATE_KEYWORDS = new Set(["running", "paused"]);

const FORBIDDEN_ANIMATION_NAMES = new Set([
  "initial",
  "inherit",
  "unset",
  "revert",
  "revert-layer",
  "default",
]);

const CSS_IDENT_RE =
  /^(?:--|-?[a-zA-Z_\u0080-\uFFFF])[a-zA-Z0-9_\u0080-\uFFFF-]*$/;
const TIME_LITERAL_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(m?s)$/i;
const NUMBER_LITERAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const FUNCTION_LITERAL_RE = /^([a-zA-Z-]+)\((.*)\)$/;
const TOKENIZE_TRIGGER_RE = /[\s,(]/;

interface ParsedAnimation {
  readonly name: string;
  readonly duration: number;
  readonly delay: number;
  readonly iterationCount: number | "infinite";
  readonly direction: string;
  readonly fillMode: string;
  readonly playState: string;
  readonly timingFunction: unknown;
}

export const animation: StyleFunctionResolver = (
  resolveValue,
  value,
  get,
  options,
) => {
  const prevPreserveTime = options.preserveTime;
  options.preserveTime = true;
  let groups: unknown[][] | undefined;
  try {
    groups = resolveAnimationGroups(value[2], resolveValue, get);
  } finally {
    options.preserveTime = prevPreserveTime;
  }

  if (!groups || groups.length === 0) {
    return;
  }

  const parsed: ParsedAnimation[] = [];
  for (const tokens of groups) {
    const entry = parseSingleAnimation(tokens, get);
    if (!entry) {
      return;
    }
    parsed.push(entry);
  }

  if (parsed.length === 1) {
    const [entry] = parsed;
    if (!entry) {
      return;
    }
    return {
      [ShortHandSymbol]: true,
      animationName:
        entry.name === "none"
          ? "none"
          : resolveKeyframes(entry.name, get, options),
      animationDuration: entry.duration,
      animationDelay: entry.delay,
      animationIterationCount: entry.iterationCount,
      animationDirection: entry.direction,
      animationFillMode: entry.fillMode,
      animationPlayState: entry.playState,
      animationTimingFunction: entry.timingFunction,
    };
  }

  return {
    [ShortHandSymbol]: true,
    animationName: parsed.map((entry) =>
      entry.name === "none"
        ? "none"
        : resolveKeyframes(entry.name, get, options),
    ),
    animationDuration: parsed.map((entry) => entry.duration),
    animationDelay: parsed.map((entry) => entry.delay),
    animationIterationCount: parsed.map((entry) => entry.iterationCount),
    animationDirection: parsed.map((entry) => entry.direction),
    animationFillMode: parsed.map((entry) => entry.fillMode),
    animationPlayState: parsed.map((entry) => entry.playState),
    animationTimingFunction: parsed.map((entry) => entry.timingFunction),
  };
};

export const animationName: StyleFunctionResolver = (
  resolveValue,
  value,
  get,
  options,
) => {
  const groups = resolveDescriptorGroups(value[2], resolveValue);
  if (!groups || groups.length === 0) {
    return;
  }

  // Expand comma-separated string values from inline vars() (e.g. "a, b")
  const expanded: unknown[][] = [];
  for (const tokens of groups) {
    if (
      tokens.length === 1 &&
      typeof tokens[0] === "string" &&
      tokens[0].includes(",") &&
      get(StyleCollection.keyframes(tokens[0])).length === 0
    ) {
      for (const part of tokens[0].split(",")) {
        const trimmed = part.trim();
        if (trimmed.length === 0) {
          return;
        }
        expanded.push([trimmed]);
      }
    } else {
      expanded.push(tokens);
    }
  }

  const names: unknown[] = [];
  for (const tokens of expanded) {
    if (tokens.length !== 1 || typeof tokens[0] !== "string") {
      return;
    }

    const token = tokens[0];
    const lower = token.toLowerCase();
    if (lower === "none") {
      names.push("none");
    } else if (isValidAnimationName(token, lower, get)) {
      names.push(resolveKeyframes(token, get, options));
    } else {
      return;
    }
  }

  return names.length === 1 ? names[0] : names;
};

/**
 * Resolves a descriptor into comma-separated token groups, failing the whole
 * declaration if any top-level token or var() resolves to `undefined`.
 */
function resolveDescriptorGroups(
  descriptor: StyleDescriptor,
  resolveValue: SimpleResolveValue,
): unknown[][] | undefined {
  if (!Array.isArray(descriptor) || isStyleFunction(descriptor)) {
    const resolved = resolveValue(descriptor);
    if (resolved === undefined) {
      return undefined;
    }
    if (!Array.isArray(resolved)) {
      return [[resolved]];
    }
    if (resolved.length === 0) {
      return undefined;
    }
    return isCommaList(resolved) ? resolved : [resolved];
  }

  if (descriptor.length === 0) {
    return undefined;
  }

  const first = descriptor[0];
  const isCommaSeparated = Array.isArray(first) && !isStyleFunction(first);
  const groups: unknown[][] = [];

  if (isCommaSeparated) {
    for (const entry of descriptor) {
      let item: unknown[] = [];
      if (Array.isArray(entry) && !isStyleFunction(entry)) {
        for (const token of entry) {
          const resolved = resolveValue(token);
          if (resolved === undefined) {
            return undefined;
          }
          item = appendResolved(resolved, item, groups);
        }
      } else {
        const resolved = resolveValue(entry);
        if (resolved === undefined) {
          return undefined;
        }
        item = appendResolved(resolved, item, groups);
      }

      if (item.length === 0) {
        return undefined;
      }
      groups.push(item);
    }
    return groups;
  }

  let item: unknown[] = [];
  for (const entry of descriptor) {
    const resolved = resolveValue(entry);
    if (resolved === undefined) {
      return undefined;
    }
    item = appendResolved(resolved, item, groups);
  }

  if (item.length === 0) {
    return undefined;
  }
  groups.push(item);
  return groups;
}

function appendResolved(
  resolved: unknown,
  item: unknown[],
  groups: unknown[][],
): unknown[] {
  if (!Array.isArray(resolved)) {
    item.push(resolved);
    return item;
  }

  if (!Array.isArray(resolved[0])) {
    for (const token of resolved) {
      item.push(token);
    }
    return item;
  }

  for (let i = 0; i < resolved.length; i++) {
    if (i > 0) {
      groups.push(item);
      item = [];
    }
    const group = resolved[i] as unknown[];
    for (const token of group) {
      item.push(token);
    }
  }

  return item;
}

function resolveAnimationGroups(
  descriptor: StyleDescriptor,
  resolveValue: SimpleResolveValue,
  get: Getter,
): unknown[][] | undefined {
  const rawGroups = resolveDescriptorGroups(descriptor, resolveValue);
  if (!rawGroups) {
    return undefined;
  }

  const groups: unknown[][] = [];
  for (const rawTokens of rawGroups) {
    let item: unknown[] = [];
    for (const token of rawTokens) {
      if (
        typeof token === "string" &&
        TOKENIZE_TRIGGER_RE.test(token) &&
        get(StyleCollection.keyframes(token)).length === 0
      ) {
        const tokenized = tokenizeAnimationString(token);
        if (!tokenized) {
          return undefined;
        }
        item = appendResolved(tokenized, item, groups);
      } else {
        item.push(token);
      }
    }

    if (item.length === 0) {
      return undefined;
    }
    groups.push(item);
  }

  return groups;
}

/**
 * Parses a single `<single-animation>` entry per CSS Animations Level 1 §4.10.
 * Keywords belonging to other sub-properties take precedence over
 * `animation-name` until those sub-properties have been matched.
 */
function parseSingleAnimation(
  tokens: readonly unknown[],
  get: Getter,
): ParsedAnimation | undefined {
  if (tokens.length === 0) {
    return undefined;
  }

  let name: string | undefined;
  let duration: number | undefined;
  let delay: number | undefined;
  let iterationCount: number | "infinite" | undefined;
  let direction: string | undefined;
  let fillMode: string | undefined;
  let playState: string | undefined;
  let timingFunction: unknown;

  for (const token of tokens) {
    if (isCssTime(token)) {
      const ms = token[TimeSymbol];
      if (duration === undefined) {
        if (ms < 0) return undefined;
        duration = ms;
      } else if (delay === undefined) {
        delay = ms;
      } else {
        return undefined;
      }
      continue;
    }

    if (typeof token === "number") {
      if (
        iterationCount !== undefined ||
        !Number.isFinite(token) ||
        token < 0
      ) {
        return undefined;
      }
      iterationCount = token;
      continue;
    }

    if (isEasingObject(token)) {
      if (timingFunction !== undefined) {
        return undefined;
      }
      timingFunction = token;
      continue;
    }

    if (typeof token !== "string" || token.length === 0) {
      return undefined;
    }

    // String time literal (e.g. from vars({ "--d": "1s" }))
    const timeMs = parseTimeLiteral(token);
    if (timeMs !== undefined) {
      if (duration === undefined) {
        if (timeMs < 0) return undefined;
        duration = timeMs;
      } else if (delay === undefined) {
        delay = timeMs;
      } else {
        return undefined;
      }
      continue;
    }

    // String number literal (e.g. from vars({ "--count": "2" }))
    if (
      NUMBER_LITERAL_RE.test(token) &&
      get(StyleCollection.keyframes(token)).length === 0
    ) {
      const num = Number(token);
      if (iterationCount !== undefined || !Number.isFinite(num) || num < 0) {
        return undefined;
      }
      iterationCount = num;
      continue;
    }

    const lower = token.toLowerCase();

    if (timingFunction === undefined) {
      if (TIMING_KEYWORDS.has(lower)) {
        timingFunction = lower;
        continue;
      }
      if (lower === "step-start" || lower === "step-end") {
        timingFunction = createStepsEasing(
          1,
          lower === "step-start" ? "start" : "end",
        );
        if (timingFunction === undefined) {
          return undefined;
        }
        continue;
      }
    }

    if (iterationCount === undefined && lower === "infinite") {
      iterationCount = "infinite";
      continue;
    }

    if (direction === undefined && DIRECTION_KEYWORDS.has(lower)) {
      direction = lower;
      continue;
    }

    if (fillMode === undefined && FILL_MODE_KEYWORDS.has(lower)) {
      fillMode = lower;
      continue;
    }

    if (playState === undefined && PLAY_STATE_KEYWORDS.has(lower)) {
      playState = lower;
      continue;
    }

    if (name === undefined) {
      if (lower === "none") {
        name = "none";
        continue;
      }
      if (isValidAnimationName(token, lower, get)) {
        name = token;
        continue;
      }
    }

    return undefined;
  }

  return {
    name: name ?? "none",
    duration: duration ?? 0,
    delay: delay ?? 0,
    iterationCount: iterationCount ?? 1,
    direction: direction ?? "normal",
    fillMode: fillMode ?? "none",
    playState: playState ?? "running",
    timingFunction: timingFunction ?? "ease",
  };
}

function isEasingObject(token: unknown): boolean {
  return (
    typeof token === "object" &&
    token !== null &&
    typeof (token as { normalize?: unknown }).normalize === "function"
  );
}

function isValidAnimationName(
  token: string,
  lower: string,
  get: Getter,
): boolean {
  if (token.length === 0 || FORBIDDEN_ANIMATION_NAMES.has(lower)) {
    return false;
  }
  return (
    CSS_IDENT_RE.test(token) || get(StyleCollection.keyframes(token)).length > 0
  );
}

function parseTimeLiteral(token: string): number | undefined {
  const match = TIME_LITERAL_RE.exec(token);
  const rawNumber = match?.[1];
  const rawUnit = match?.[2];
  if (rawNumber === undefined || rawUnit === undefined) {
    return undefined;
  }

  const value = Number(rawNumber);
  if (!Number.isFinite(value)) {
    return undefined;
  }

  const ms = rawUnit.toLowerCase() === "ms" ? value : value * 1000;
  return Math.round((ms + Number.EPSILON) * 10000) / 10000;
}

/**
 * Tokenizes a CSS animation shorthand string supplied at runtime via `vars()`.
 */
function tokenizeAnimationString(input: string): unknown[][] | undefined {
  const segments: string[] = [];
  let current = "";
  let parenDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input.charAt(i);
    if (quote !== null) {
      current += ch;
      if (ch === quote && input[i - 1] !== "\\") {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "(") {
      parenDepth++;
      current += ch;
    } else if (ch === ")") {
      parenDepth--;
      if (parenDepth < 0) return undefined;
      current += ch;
    } else if (ch === "," && parenDepth === 0) {
      segments.push(current);
      current = "";
    } else {
      current += ch;
    }
  }

  if (quote !== null || parenDepth !== 0) {
    return undefined;
  }
  segments.push(current);

  const groups: unknown[][] = [];
  for (const segment of segments) {
    const rawTokens = splitWhitespaceTokens(segment);
    if (!rawTokens || rawTokens.length === 0) {
      return undefined;
    }

    const tokens: unknown[] = [];
    for (const raw of rawTokens) {
      const converted = convertStringToken(raw);
      if (converted === undefined) {
        return undefined;
      }
      tokens.push(converted);
    }
    groups.push(tokens);
  }

  return groups;
}

function splitWhitespaceTokens(segment: string): string[] | undefined {
  const tokens: string[] = [];
  let current = "";
  let parenDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < segment.length; i++) {
    const ch = segment.charAt(i);
    if (quote !== null) {
      current += ch;
      if (ch === quote && segment[i - 1] !== "\\") {
        quote = null;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "(") {
      parenDepth++;
      current += ch;
    } else if (ch === ")") {
      parenDepth--;
      if (parenDepth < 0) return undefined;
      current += ch;
    } else if (parenDepth === 0 && /\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }

  if (quote !== null || parenDepth !== 0) {
    return undefined;
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function convertStringToken(raw: string): unknown {
  if (
    raw.length >= 2 &&
    ((raw.startsWith('"') && raw.endsWith('"')) ||
      (raw.startsWith("'") && raw.endsWith("'")))
  ) {
    return raw.slice(1, -1);
  }

  if (raw.includes("(")) {
    const match = FUNCTION_LITERAL_RE.exec(raw);
    const rawFnName = match?.[1];
    const rawFnArgs = match?.[2];
    if (rawFnName === undefined || rawFnArgs === undefined) {
      return undefined;
    }
    const fnName = rawFnName.toLowerCase();
    const parts = rawFnArgs.split(",").map((part) => part.trim());

    if (fnName === "cubic-bezier") {
      if (parts.length !== 4 || parts.some((p) => !NUMBER_LITERAL_RE.test(p))) {
        return undefined;
      }
      return createCubicBezierEasing(
        Number(parts[0]),
        Number(parts[1]),
        Number(parts[2]),
        Number(parts[3]),
      );
    }

    if (fnName === "steps") {
      const [firstPart, secondPart] = parts;
      if (
        parts.length < 1 ||
        parts.length > 2 ||
        firstPart === undefined ||
        !NUMBER_LITERAL_RE.test(firstPart)
      ) {
        return undefined;
      }
      return createStepsEasing(Number(firstPart), secondPart);
    }

    return undefined;
  }

  const timeMs = parseTimeLiteral(raw);
  if (timeMs !== undefined) {
    return { [TimeSymbol]: timeMs };
  }

  if (NUMBER_LITERAL_RE.test(raw)) {
    return Number(raw);
  }

  return raw;
}

function resolveKeyframes(
  name: string,
  get: Getter,
  options: ResolveValueOptions,
): Record<string, unknown> {
  const keyframes = get(StyleCollection.keyframes(name));

  const resolved: Record<string, unknown> = {};
  for (const [progress, declarations] of keyframes) {
    const frame: Record<string, unknown> = {};

    const props = options.calculateProps?.(
      get,
      // Cast this into a StyleRule[]
      [{ s: [0], d: declarations }],
      options.renderGuards,
      options.inheritedVariables,
      options.inlineVariables,
    );

    if (!props) {
      continue;
    }

    if (props.normal) {
      Object.assign(frame, props.normal);
    }
    if (props.important) {
      Object.assign(frame, props.important);
    }

    resolved[progress] = frame.style;
  }

  return resolved;
}
