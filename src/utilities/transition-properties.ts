import { toRNProperty } from "./property-names";

/**
 * Maps CSS properties whose compiled React Native style key(s) differ from
 * `toRNProperty(cssProperty)` — including individual transform properties
 * (which compose into `transform`), renamed single-key properties, and
 * shorthand properties that expand to multiple React Native style keys.
 */
export const transitionPropertyMap: Readonly<
  Record<string, readonly string[]>
> = {
  // Individual CSS transform properties compose into React Native's `transform` array
  "scale": ["transform"],
  "translate": ["transform"],
  "rotate": ["transform"],

  // Single-key renames (mirrors `propertyRename` and custom declarations in `declarations.ts`)
  "background-image": ["experimental_backgroundImage"],
  "border-inline-end-color": ["borderEndColor"],
  "border-inline-end-width": ["borderEndWidth"],
  "border-inline-start-color": ["borderStartColor"],
  "border-inline-start-width": ["borderStartWidth"],
  "border-block-start-width": ["borderTopWidth"],
  "border-block-end-width": ["borderBottomWidth"],
  "font-variant-caps": ["fontVariant"],
  "corner-shape": ["borderCurve"],

  // Box / axis shorthands
  "margin-block": ["marginBlock", "marginBlockStart", "marginBlockEnd"],
  "margin-inline": ["marginInline", "marginInlineStart", "marginInlineEnd"],
  "margin": [
    "margin",
    "marginTop",
    "marginBottom",
    "marginLeft",
    "marginRight",
    "marginBlock",
    "marginBlockStart",
    "marginBlockEnd",
    "marginInline",
    "marginInlineStart",
    "marginInlineEnd",
  ],

  "padding-block": ["paddingVertical", "paddingBlockStart", "paddingBlockEnd"],
  "padding-inline": [
    "paddingHorizontal",
    "paddingInlineStart",
    "paddingInlineEnd",
  ],
  "padding": [
    "padding",
    "paddingTop",
    "paddingBottom",
    "paddingLeft",
    "paddingRight",
    "paddingVertical",
    "paddingBlockStart",
    "paddingBlockEnd",
    "paddingHorizontal",
    "paddingInlineStart",
    "paddingInlineEnd",
  ],

  "inset-block": ["insetBlock", "insetBlockStart", "insetBlockEnd"],
  "inset-inline": ["insetInline", "insetInlineStart", "insetInlineEnd"],
  "inset": [
    "inset",
    "top",
    "bottom",
    "left",
    "right",
    "insetBlock",
    "insetBlockStart",
    "insetBlockEnd",
    "insetInline",
    "insetInlineStart",
    "insetInlineEnd",
  ],

  "border-block-color": ["borderTopColor", "borderBottomColor"],
  "border-inline-color": ["borderStartColor", "borderEndColor"],
  "border-color": [
    "borderColor",
    "borderTopColor",
    "borderBottomColor",
    "borderLeftColor",
    "borderRightColor",
    "borderStartColor",
    "borderEndColor",
    "borderBlockStartColor",
    "borderBlockEndColor",
  ],

  "border-block-width": ["borderTopWidth", "borderBottomWidth"],
  "border-inline-width": ["borderStartWidth", "borderEndWidth"],
  "border-width": [
    "borderWidth",
    "borderTopWidth",
    "borderBottomWidth",
    "borderLeftWidth",
    "borderRightWidth",
    "borderStartWidth",
    "borderEndWidth",
  ],

  "border-radius": [
    "borderRadius",
    "borderTopLeftRadius",
    "borderTopRightRadius",
    "borderBottomRightRadius",
    "borderBottomLeftRadius",
    "borderStartStartRadius",
    "borderStartEndRadius",
    "borderEndStartRadius",
    "borderEndEndRadius",
  ],

  "border-top": ["borderTopColor", "borderTopWidth"],
  "border-right": ["borderRightColor", "borderRightWidth"],
  "border-bottom": ["borderBottomColor", "borderBottomWidth"],
  "border-left": ["borderLeftColor", "borderLeftWidth"],
  "border-block": [
    "borderTopColor",
    "borderBottomColor",
    "borderTopWidth",
    "borderBottomWidth",
  ],
  "border-block-start": ["borderBlockStartColor", "borderTopWidth"],
  "border-block-end": ["borderBlockEndColor", "borderBottomWidth"],
  "border-inline": [
    "borderStartColor",
    "borderEndColor",
    "borderStartWidth",
    "borderEndWidth",
  ],
  "border-inline-start": ["borderStartColor", "borderStartWidth"],
  "border-inline-end": ["borderEndColor", "borderEndWidth"],
  "border": [
    "borderWidth",
    "borderTopWidth",
    "borderBottomWidth",
    "borderLeftWidth",
    "borderRightWidth",
    "borderStartWidth",
    "borderEndWidth",
    "borderStyle",
    "borderColor",
    "borderTopColor",
    "borderBottomColor",
    "borderLeftColor",
    "borderRightColor",
    "borderStartColor",
    "borderEndColor",
    "borderBlockStartColor",
    "borderBlockEndColor",
  ],

  "outline": ["outlineWidth", "outlineStyle", "outlineColor"],

  "gap": ["gap", "rowGap", "columnGap"],
  "flex": ["flexGrow", "flexShrink", "flexBasis"],
  "flex-flow": ["flexWrap", "flexDirection"],
  "font": [
    "fontFamily",
    "lineHeight",
    "fontSize",
    "fontStyle",
    "fontVariant",
    "fontWeight",
  ],
  "text-decoration": ["textDecorationColor", "textDecorationLine"],
  "text-shadow": ["textShadowColor", "textShadowOffset", "textShadowRadius"],
};

export function mapTransitionProperty(cssProperty: string): readonly string[] {
  const lower = cssProperty.toLowerCase();
  if (lower === "all" || lower === "none") {
    return [lower];
  }
  const mapped = transitionPropertyMap[lower];
  if (mapped) {
    return mapped;
  }
  return [toRNProperty(cssProperty)];
}

export interface ExpandedTransitionProperties {
  properties: string[];
  sourceIndices: number[];
  needsAlignment: boolean;
}

const defaultSupported = (property: string) =>
  property.toLowerCase() !== "visibility";

/**
 * Expands a CSS `transition-property` list into React Native style keys,
 * deduplicating repeated keys while keeping the last occurrence (CSS
 * Transitions §2.1) and recording each output key's source index so parallel
 * `transition-duration` / `transition-delay` / `transition-timing-function`
 * lists can stay aligned.
 */
export function expandTransitionProperties(
  cssProperties: readonly string[],
  isSupported: (property: string) => boolean = defaultSupported,
): ExpandedTransitionProperties {
  const expanded: { key: string; sourceIndex: number }[] = [];
  const multiple = cssProperties.length > 1;

  for (let i = 0; i < cssProperties.length; i++) {
    const cssProp = cssProperties[i];
    if (cssProp === undefined) {
      continue;
    }
    const lower = cssProp.toLowerCase();
    // In a multi-item list (e.g. `transition: none 1s, width 2s`), `none`
    // represents an inactive slot; Reanimated throws if `none` is mixed with
    // other property names.
    if (multiple && lower === "none") {
      continue;
    }
    if (!isSupported(lower)) {
      continue;
    }
    for (const key of mapTransitionProperty(cssProp)) {
      expanded.push({ key, sourceIndex: i });
    }
  }

  if (expanded.length === 0) {
    // Reanimated treats an empty `transitionProperty: []` as unspecified and
    // defaults to `all`, so a list whose entries were all unsupported/none
    // must emit `["none"]` instead.
    return {
      properties: cssProperties.length > 0 ? ["none"] : [],
      sourceIndices: [],
      needsAlignment: cssProperties.length > 0,
    };
  }

  const seen = new Set<string>();
  const deduped: { key: string; sourceIndex: number }[] = [];
  for (let i = expanded.length - 1; i >= 0; i--) {
    const entry = expanded[i];
    if (!entry || seen.has(entry.key)) {
      continue;
    }
    seen.add(entry.key);
    deduped.push(entry);
  }
  deduped.reverse();

  const properties: string[] = [];
  const sourceIndices: number[] = [];
  let needsAlignment = deduped.length !== cssProperties.length;

  for (let i = 0; i < deduped.length; i++) {
    const entry = deduped[i];
    if (!entry) {
      continue;
    }
    properties.push(entry.key);
    sourceIndices.push(entry.sourceIndex);
    if (entry.sourceIndex !== i) {
      needsAlignment = true;
    }
  }

  return { properties, sourceIndices, needsAlignment };
}
