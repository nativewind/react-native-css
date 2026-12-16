import type { StyleDescriptor } from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native-internal";
import { isCommaList, isStyleFunction } from "react-native-css/utilities";

import type { Getter } from "../../reactivity";
import { ShortHandSymbol } from "../constants";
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

export const animation: StyleFunctionResolver = (
  resolveValue,
  value,
  get,
  options,
) => {
  const tokens = resolveTokens(value[2], resolveValue);
  if (!tokens) {
    return;
  }

  // css-animations-1 `animation`: keywords belonging to other sub-properties take precedence over animation-name until those sub-properties have been matched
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

    const lower = token.toLowerCase();

    if (timingFunction === undefined) {
      if (TIMING_KEYWORDS.has(lower)) {
        timingFunction = lower;
        continue;
      }
      if (lower === "step-start" || lower === "step-end") {
        // css-easing-1: step-start is steps(1, start) and step-end is steps(1, end)
        const { steps } =
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          require("react-native-reanimated") as typeof import("react-native-reanimated");
        timingFunction = steps(1, lower === "step-start" ? "start" : "end");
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
    [ShortHandSymbol]: true,
    animationName:
      name === undefined || name === "none"
        ? "none"
        : resolveKeyframes(name, get, options),
    animationDuration: duration ?? 0,
    animationDelay: delay ?? 0,
    animationIterationCount: iterationCount ?? 1,
    animationDirection: direction ?? "normal",
    animationFillMode: fillMode ?? "none",
    animationPlayState: playState ?? "running",
    animationTimingFunction: timingFunction ?? "ease",
  };
};

export const animationName: StyleFunctionResolver = (
  resolveValue,
  value,
  get,
  options,
) => {
  const tokens = resolveTokens(value[2], resolveValue);
  const token = tokens?.length === 1 ? tokens[0] : undefined;
  if (typeof token !== "string") {
    return;
  }

  const lower = token.toLowerCase();
  if (lower === "none") {
    return "none";
  }
  return isValidAnimationName(token, lower, get)
    ? resolveKeyframes(token, get, options)
    : undefined;
};

/**
 * Resolves the shorthand's space-separated tokens, splicing in a var()'s list.
 * A token that resolves to nothing, or a comma-separated list, rejects it.
 */
function resolveTokens(
  descriptor: StyleDescriptor,
  resolveValue: SimpleResolveValue,
): unknown[] | undefined {
  const entries =
    Array.isArray(descriptor) && !isStyleFunction(descriptor)
      ? descriptor
      : [descriptor];

  const tokens: unknown[] = [];
  for (const entry of entries) {
    if (Array.isArray(entry) && !isStyleFunction(entry)) {
      return;
    }
    const resolved = resolveValue(entry);
    if (resolved === undefined || isCommaList(resolved)) {
      return;
    }
    if (Array.isArray(resolved)) {
      for (const token of resolved) {
        tokens.push(token);
      }
    } else {
      tokens.push(resolved);
    }
  }

  return tokens.length > 0 ? tokens : undefined;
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
