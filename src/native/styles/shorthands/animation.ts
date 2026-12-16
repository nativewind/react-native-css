import type { StyleDescriptor } from "react-native-css/compiler";
import { StyleCollection } from "react-native-css/native-internal";
import { isCommaList, isStyleFunction } from "react-native-css/utilities";

import type { Getter } from "../../reactivity";
import { ShortHandSymbol } from "../constants";
import { createStepsEasing } from "../functions/_animation-timing";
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
    groups = resolveDescriptorGroups(value[2], resolveValue);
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

  const names: unknown[] = [];
  for (const tokens of groups) {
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
