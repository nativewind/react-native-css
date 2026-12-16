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
 * Expands a CSS `transition-property` list into React Native style keys, and
 * records each output key's source index so the parallel
 * `transition-duration` / `transition-delay` / `transition-timing-function`
 * lists of the same rule can be aligned.
 *
 * Each entry's first key keeps the entry's position, so a timing list the
 * compiler cannot align (one set by another rule or a runtime variable) still
 * lines up with every entry exactly as it did before expansion. A shorthand's
 * other keys are appended after all entries. Repeated keys are left in place:
 * Reanimated already keeps the last occurrence (CSS Transitions §2.1).
 */
export function expandTransitionProperties(
  cssProperties: readonly string[],
  isSupported: (property: string) => boolean = defaultSupported,
): ExpandedTransitionProperties {
  const properties: string[] = [];
  const sourceIndices: number[] = [];
  const extraKeys: string[] = [];
  const extraSources: number[] = [];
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
    const keys = mapTransitionProperty(cssProp);
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k];
      if (key === undefined) {
        continue;
      }
      if (k === 0) {
        properties.push(key);
        sourceIndices.push(i);
      } else {
        extraKeys.push(key);
        extraSources.push(i);
      }
    }
  }

  if (properties.length === 0) {
    // Reanimated treats an empty `transitionProperty: []` as unspecified and
    // defaults to `all`, so a list whose entries were all unsupported/none
    // must emit `["none"]` instead.
    return {
      properties: cssProperties.length > 0 ? ["none"] : [],
      sourceIndices: [],
      needsAlignment: cssProperties.length > 0,
    };
  }

  let needsAlignment = properties.length !== cssProperties.length;
  for (let j = 0; j < sourceIndices.length; j++) {
    if (sourceIndices[j] !== j) {
      needsAlignment = true;
    }
  }

  // Appended keys come after every entry, so they would win over a later
  // entry that names the same key, or a later `all` (Reanimated stops at
  // `all` when it walks the list backwards). Skip those.
  const entryCount = properties.length;
  for (let e = 0; e < extraKeys.length; e++) {
    const key = extraKeys[e];
    const source = extraSources[e];
    if (key === undefined || source === undefined) {
      continue;
    }
    let overridden = false;
    for (let j = 0; j < entryCount; j++) {
      const later = properties[j];
      if (
        (later === key || later === "all") &&
        (sourceIndices[j] ?? -1) > source
      ) {
        overridden = true;
        break;
      }
    }
    if (!overridden) {
      properties.push(key);
      sourceIndices.push(source);
      needsAlignment = true;
    }
  }

  return { properties, sourceIndices, needsAlignment };
}
