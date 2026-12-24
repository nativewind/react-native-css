import type { StyleDeclaration, StyleRule } from "../compiler/compiler.types";
import { Specificity } from "./specificity";

/**
 * React Native ranks the style keys that set the same edge by how specific they are, not by which was written last:
 * `paddingLeft` beats a later `paddingHorizontal`. CSS lets the later declaration win, so a rule removes the keys it
 * overrides from the rules before it.
 *
 * The compiler stores on each rule which kinds of key it writes and which kinds it overrides, so the runtime tests two
 * integers per rule and looks up keys only when an earlier rule wrote one this rule overrides.
 */

const EdgeWrites = Specificity.EdgeWrites;

/** The variable the `direction` property sets beside the style, for the element and its descendants */
export const DIRECTION = "__rn-css-direction";

/** Any other value is invalid or left unset, so the direction is inherited */
export function isDirection(value: unknown): value is "ltr" | "rtl" {
  return value === "ltr" || value === "rtl";
}

interface EdgeKey {
  readonly writes: number;
  readonly overrides: number;
}

/** No prototype, as a class can write any key, such as `toString` */
function emptyTable<T>() {
  return Object.create(null) as Record<string, T>;
}

const edgeKeys = emptyTable<EdgeKey>();
/** The keys each key replaces, with a table for each of what left can mean. See leftMeansEnd in calculate-props.ts */
const leftIsStartOverrides = emptyTable<readonly string[]>();
const leftIsEndOverrides = emptyTable<readonly string[]>();
let nextBit = 1;
/** The bits of the physical keys on the inline axis. The bit above each stands for its logical keys */
let physicalInlineBits = 0;

function takeBit(): number {
  const bit = nextBit;
  nextBit <<= 1;
  return bit;
}

function addKey(
  key: string,
  writes: number,
  overrides: number,
  leftIsStart: readonly string[],
  leftIsEnd = leftIsStart,
) {
  edgeKeys[key] = { writes, overrides };
  leftIsStartOverrides[key] = leftIsStart;
  leftIsEndOverrides[key] = leftIsEnd;
}

/** A physical key, and the logical key for the same edge when left is start and when left is end */
type Pair = readonly [physical: string, leftIsStart: string, leftIsEnd: string];

/** Each key of a pair replaces the other. Returns the bits that stand for all of them */
function addPairs(pairs: readonly Pair[]): number {
  const physicalBit = takeBit();
  const logicalBit = takeBit();
  for (const [physical, logical, flipped] of pairs) {
    // Left out where the direction doesn't matter, so that both tables hold the same list
    const isFlipped = flipped !== logical;
    addKey(
      physical,
      physicalBit,
      logicalBit,
      [logical],
      isFlipped ? [flipped] : undefined,
    );
    addKey(
      logical,
      logicalBit,
      physicalBit,
      [physical],
      isFlipped
        ? pairs.filter((pair) => pair[2] === logical).map((pair) => pair[0])
        : undefined,
    );
  }
  return physicalBit | logicalBit;
}

/** Pairs whose logical key depends on which way the element reads */
function addInlinePairs(pairs: readonly Pair[]): number {
  physicalInlineBits |= nextBit;
  return addPairs(pairs);
}

/** Whether one set of written keys has a physical key, and the other the logical kind that may name the same edge */
export function dependsOnDirection(writes: number, others = writes): boolean {
  return (
    ((((writes >>> 1) & others) | ((others >>> 1) & writes)) &
      physicalInlineBits) !==
    0
  );
}

/** Whether any two of an element's rules need its direction to tell which edges they share */
export function rulesDependOnDirection(rules: Iterable<object>): boolean {
  let writes = 0;
  for (const rule of rules) {
    const s = (rule as Partial<StyleRule>).s;
    // Most rules set no edge and have a shorter specificity. Hermes is slow to read past the end of an array
    if (s !== undefined && s.length > EdgeWrites) writes |= s[EdgeWrites] ?? 0;
  }
  return writes !== 0 && dependsOnDirection(writes);
}

interface EdgeFamily {
  readonly all: string;
  /** The inline and block axis keys, for a family that has them */
  readonly axes?: readonly [string, string];
  /** left, right */
  readonly inline: readonly [string, string];
  /** start, end */
  readonly logicalInline: readonly [string, string];
  /** top, bottom */
  readonly block: readonly [string, string];
  /** block start, block end */
  readonly logicalBlock: readonly [string, string];
}

function addFamily(family: EdgeFamily) {
  const { all, axes, inline, logicalInline, block, logicalBlock } = family;
  const [left, right] = inline;
  const [start, end] = logicalInline;
  const inlineBits = addInlinePairs([
    [left, start, end],
    [right, end, start],
  ]);
  const blockBits = addPairs([
    [block[0], logicalBlock[0], logicalBlock[0]],
    [block[1], logicalBlock[1], logicalBlock[1]],
  ]);
  const inlineKeys = [...inline, ...logicalInline];
  const blockKeys = [...block, ...logicalBlock];

  let axisBit = 0;
  if (axes) {
    axisBit = takeBit();
    addKey(axes[0], axisBit, inlineBits, inlineKeys);
    addKey(axes[1], axisBit, blockBits, blockKeys);
  }

  addKey(all, 0, axisBit | inlineBits | blockBits, [
    ...(axes ?? []),
    ...inlineKeys,
    ...blockKeys,
  ]);
}

// Only the keys the compiler emits: `padding-inline` becomes paddingHorizontal, `margin-inline` stays marginInline
addFamily({
  all: "padding",
  axes: ["paddingHorizontal", "paddingVertical"],
  inline: ["paddingLeft", "paddingRight"],
  logicalInline: ["paddingInlineStart", "paddingInlineEnd"],
  block: ["paddingTop", "paddingBottom"],
  logicalBlock: ["paddingBlockStart", "paddingBlockEnd"],
});
addFamily({
  all: "margin",
  axes: ["marginInline", "marginBlock"],
  inline: ["marginLeft", "marginRight"],
  logicalInline: ["marginInlineStart", "marginInlineEnd"],
  block: ["marginTop", "marginBottom"],
  logicalBlock: ["marginBlockStart", "marginBlockEnd"],
});
addFamily({
  all: "inset",
  axes: ["insetInline", "insetBlock"],
  inline: ["left", "right"],
  logicalInline: ["insetInlineStart", "insetInlineEnd"],
  block: ["top", "bottom"],
  logicalBlock: ["insetBlockStart", "insetBlockEnd"],
});
addFamily({
  all: "borderWidth",
  inline: ["borderLeftWidth", "borderRightWidth"],
  logicalInline: ["borderStartWidth", "borderEndWidth"],
  block: ["borderTopWidth", "borderBottomWidth"],
  logicalBlock: ["borderBlockStartWidth", "borderBlockEndWidth"],
});
addFamily({
  all: "borderColor",
  inline: ["borderLeftColor", "borderRightColor"],
  logicalInline: ["borderStartColor", "borderEndColor"],
  block: ["borderTopColor", "borderBottomColor"],
  logicalBlock: ["borderBlockStartColor", "borderBlockEndColor"],
});

const corners: readonly Pair[] = [
  ["borderTopLeftRadius", "borderStartStartRadius", "borderStartEndRadius"],
  ["borderTopRightRadius", "borderStartEndRadius", "borderStartStartRadius"],
  ["borderBottomLeftRadius", "borderEndStartRadius", "borderEndEndRadius"],
  ["borderBottomRightRadius", "borderEndEndRadius", "borderEndStartRadius"],
];
addKey(
  "borderRadius",
  0,
  addInlinePairs(corners),
  corners.flatMap(([physical, logical]) => [physical, logical]),
);

const gapBit = takeBit();
addKey("rowGap", gapBit, 0, []);
addKey("columnGap", gapBit, 0, []);
addKey("gap", 0, gapBit, ["rowGap", "columnGap"]);

// Not an edge, but a var() in border sets it, so replacing the whole border has to replace this too
addKey("borderStyle", 0, 0, []);

/** The style keys a shorthand that expands at runtime writes, where they are not its own name */
const runtimeShorthands = Object.assign(emptyTable<readonly string[]>(), {
  border: ["borderWidth", "borderStyle", "borderColor"],
  borderInline: [
    "borderStartWidth",
    "borderEndWidth",
    "borderStartColor",
    "borderEndColor",
  ],
  borderInlineStart: ["borderStartWidth", "borderStartColor"],
  borderInlineEnd: ["borderEndWidth", "borderEndColor"],
  borderInlineWidth: ["borderStartWidth", "borderEndWidth"],
  borderBlock: [
    "borderTopWidth",
    "borderBottomWidth",
    "borderTopColor",
    "borderBottomColor",
  ],
  borderBlockStart: ["borderTopWidth", "borderBlockStartColor"],
  borderBlockEnd: ["borderBottomWidth", "borderBlockEndColor"],
  borderBlockWidth: ["borderTopWidth", "borderBottomWidth"],
});

const boxSides = (name: string, suffix = "") => [
  `${name}Top${suffix}`,
  `${name}Right${suffix}`,
  `${name}Bottom${suffix}`,
  `${name}Left${suffix}`,
];

/**
 * The keys a box shorthand sets when only the runtime knows how many values it has, in the order CSS takes them.
 * Inline start and end are logical keys, as they follow the element's direction
 */
export const boxShorthands: ReadonlyMap<string, readonly string[]> = new Map([
  ["padding", boxSides("padding")],
  ["paddingHorizontal", ["paddingInlineStart", "paddingInlineEnd"]],
  ["paddingVertical", ["paddingBlockStart", "paddingBlockEnd"]],
  ["margin", boxSides("margin")],
  ["marginInline", ["marginInlineStart", "marginInlineEnd"]],
  ["marginBlock", ["marginBlockStart", "marginBlockEnd"]],
  ["inset", ["top", "right", "bottom", "left"]],
  ["insetInline", ["insetInlineStart", "insetInlineEnd"]],
  ["insetBlock", ["insetBlockStart", "insetBlockEnd"]],
  ["borderWidth", boxSides("border", "Width")],
  ["borderColor", boxSides("border", "Color")],
  [
    "borderRadius",
    [
      "borderTopLeftRadius",
      "borderTopRightRadius",
      "borderBottomRightRadius",
      "borderBottomLeftRadius",
    ],
  ],
  ["gap", ["rowGap", "columnGap"]],
]);

/** Removes the sides a split shorthand wrote that a later declaration of its rule overrides, and forgets those it's about to write itself */
export function removeSplitSides(
  target: Record<string, unknown>,
  declaration: StyleDeclaration,
  splitSides: Set<string>,
  leftIsEnd: () => boolean,
) {
  let keys: readonly string[];
  if (!Array.isArray(declaration)) {
    keys = Object.keys(declaration);
  } else if (typeof declaration[1] === "string") {
    keys = runtimeShorthands[declaration[1]] ?? [declaration[1]];
  } else {
    return;
  }

  const isSplit = (key: string) => splitSides.has(key);
  for (const key of keys) {
    const start = leftIsStartOverrides[key];
    const end = leftIsEndOverrides[key];
    // Asking for the direction makes the element follow it, so only ask when it decides what goes
    const usesDirection =
      start !== end && [start, end].some((side) => side?.some(isSplit));
    removeKeys(target, usesDirection && leftIsEnd() ? end : start, splitSides);
    splitSides.delete(key);
  }
}

/** The keys a declaration of this property writes */
function writtenKeys(property: string): readonly string[] {
  return runtimeShorthands[property] ?? [property];
}

/** The edge keys a declaration of this property writes, if any */
export function writtenEdgeKeys(
  property: string,
): readonly string[] | undefined {
  return (
    runtimeShorthands[property] ??
    (property in edgeKeys ? [property] : undefined)
  );
}

/**
 * Whether the edge keys a rule writes from an index on replace a key. Left is start or end depending on the element's
 * direction, which only the runtime knows, so it has to be replaced both ways
 */
export function isReplaced(
  key: string,
  writes: readonly string[],
  from: number,
): boolean {
  let leftIsStart = false;
  let leftIsEnd = false;
  for (let index = from; index < writes.length; index++) {
    const later = writes[index];
    if (later === undefined) break;
    if (later === key) return true;
    leftIsStart ||= !!leftIsStartOverrides[later]?.includes(key);
    leftIsEnd ||= !!leftIsEndOverrides[later]?.includes(key);
    if (leftIsStart && leftIsEnd) return true;
  }
  return false;
}

/** Records on a rule which kinds of edge key its declarations write and override. A rule that sets no edge keeps its short specificity */
export function markEdges(rule: StyleRule) {
  let writes = 0;
  let overrides = 0;
  for (const declaration of rule.d ?? []) {
    let keys: readonly string[];
    if (!Array.isArray(declaration)) {
      keys = Object.keys(declaration);
    } else if (typeof declaration[1] === "string") {
      keys = [
        ...writtenKeys(declaration[1]),
        // Whether it splits is only known at runtime, so its sides count as written
        ...(boxShorthands.get(declaration[1]) ?? []),
      ];
    } else {
      continue;
    }
    for (const key of keys) {
      const edge = edgeKeys[key];
      if (edge) {
        writes |= edge.writes;
        overrides |= edge.overrides;
      }
    }
  }

  // A light-dark() half is cloned from a marked rule and given declarations of its own
  if (rule.s.length > Specificity.EdgeWrites) {
    rule.s.length = Specificity.EdgeWrites;
  }
  if (writes || overrides) {
    for (let slot = 0; slot < Specificity.EdgeWrites; slot++) {
      rule.s[slot] ??= 0;
    }
    rule.s.push(writes, overrides);
  }
}

function removeKeys(
  target: Record<string, unknown>,
  keys: readonly string[] | undefined,
  only?: ReadonlySet<string>,
) {
  if (keys === undefined) return;
  for (const key of keys) {
    if (key in target && (only === undefined || only.has(key))) {
      Reflect.deleteProperty(target, key);
    }
  }
}

/** Removes the keys a rule's declarations override from the style the rules before it wrote */
export function removeOverriddenEdges(
  target: Record<string, unknown>,
  declarations: readonly StyleDeclaration[],
  leftIsEnd: boolean,
) {
  const overrides = leftIsEnd ? leftIsEndOverrides : leftIsStartOverrides;
  for (const declaration of declarations) {
    if (!Array.isArray(declaration)) {
      for (const key in declaration) removeKeys(target, overrides[key]);
    } else if (typeof declaration[1] === "string") {
      const expanded = runtimeShorthands[declaration[1]];
      if (expanded === undefined) {
        removeKeys(target, overrides[declaration[1]]);
      } else {
        for (const key of expanded) removeKeys(target, overrides[key]);
      }
    }
  }
}

/**
 * Names React Native also reads for an edge, which only a hand-written style uses, by the key each one is beaten along
 * with. React Native ranks each at least as high as that key
 */
const aliases: Record<string, string> = {
  paddingStart: "paddingInlineStart",
  paddingEnd: "paddingInlineEnd",
  paddingInline: "paddingHorizontal",
  paddingBlock: "paddingVertical",
  marginStart: "marginInlineStart",
  marginEnd: "marginInlineEnd",
  marginHorizontal: "marginInline",
  marginVertical: "marginBlock",
  start: "insetInlineStart",
  end: "insetInlineEnd",
  borderBlockColor: "borderColor",
  borderTopStartRadius: "borderStartStartRadius",
  borderTopEndRadius: "borderStartEndRadius",
  borderBottomStartRadius: "borderEndStartRadius",
  borderBottomEndRadius: "borderEndEndRadius",
};

/** The override tables with the aliases added */
function withAliases(overrides: Record<string, readonly string[]>) {
  const result = emptyTable<readonly string[]>();
  for (const [key, overridden] of Object.entries(overrides)) {
    const beaten = [key, ...overridden];
    result[key] = [
      ...overridden,
      ...Object.keys(aliases).filter((alias) =>
        beaten.includes(aliases[alias] ?? ""),
      ),
    ];
  }
  return result;
}

const leftIsStartBeaten = withAliases(leftIsStartOverrides);
const leftIsEndBeaten = withAliases(leftIsEndOverrides);

function isPlainObject(value: object) {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Whether an !important style overrides a key when left is end. Left is start or end depending on the direction of the
 * element, so a key can only go if it's overridden both ways: `padding-left` may not be the edge `paddingStart` sets
 */
function isBeatenWhenLeftIsEnd(name: string, important: object) {
  for (const key in important) {
    if (leftIsEndBeaten[key]?.includes(name)) return true;
  }
  return false;
}

/**
 * An !important style is layered over the style under it. This returns that style without the keys it overrides but
 * React Native would rank higher. Only what loses a key is copied: an inline style is the app's object, and an animated
 * style needs to keep its identity.
 *
 * Setting the keys to undefined in the layer above isn't enough. When a component updates, React Native skips a key
 * that is undefined both before and after, so it would neither clear an inline value nor bring it back
 */
export function withoutOverriddenEdges(
  under: unknown,
  important: unknown,
  leftIsAlwaysStart: boolean,
): unknown {
  if (typeof under !== "object" || under === null) return under;
  // A class can also target a prop that isn't a style, such as a colour
  if (typeof important !== "object" || important === null) return under;
  if (Array.isArray(under)) {
    let layers: unknown[] | undefined;
    for (let index = 0; index < under.length; index++) {
      const layer: unknown = under[index];
      const kept = withoutOverriddenEdges(layer, important, leftIsAlwaysStart);
      if (kept !== layer) (layers ??= [...(under as unknown[])])[index] = kept;
    }
    return layers ?? under;
  }
  if (!isPlainObject(under)) return under;

  let result: Record<string, unknown> | undefined;
  for (const key in important) {
    const names = leftIsStartBeaten[key];
    if (names === undefined) continue;
    for (const name of names) {
      if (
        name in under &&
        !(name in important) &&
        (leftIsAlwaysStart || isBeatenWhenLeftIsEnd(name, important))
      ) {
        Reflect.deleteProperty((result ??= { ...under }), name);
      }
    }
  }
  // It sets both edges, so it's only overridden once both are
  if (
    "borderBlockColor" in under &&
    ("borderTopColor" in important || "borderBlockStartColor" in important) &&
    ("borderBottomColor" in important || "borderBlockEndColor" in important)
  ) {
    Reflect.deleteProperty((result ??= { ...under }), "borderBlockColor");
  }
  return result ?? under;
}
