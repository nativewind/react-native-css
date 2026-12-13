import type { ComponentProps, ComponentType } from "react";

import {
  useCssElement,
  type Props,
  type ReactComponent,
  type StyledConfiguration,
} from "react-native-css";
import {
  Circle as OriginalCircle,
  Ellipse as OriginalEllipse,
  ForeignObject as OriginalForeignObject,
  G as OriginalG,
  Image as OriginalImage,
  Line as OriginalLine,
  Mask as OriginalMask,
  Path as OriginalPath,
  Polygon as OriginalPolygon,
  Polyline as OriginalPolyline,
  Rect as OriginalRect,
  Svg as OriginalSvg,
  SvgFromUri as OriginalSvgFromUri,
  SvgFromXml as OriginalSvgFromXml,
  SvgUri as OriginalSvgUri,
  SvgXml as OriginalSvgXml,
  Text as OriginalText,
  TextPath as OriginalTextPath,
  TSpan as OriginalTSpan,
  Use as OriginalUse,
} from "react-native-svg";

import { copyComponentProperties } from "./copyComponentProperties";

export * from "react-native-svg";

type SvgStyleTarget = ComponentType<{
  style?: unknown;
  color?: unknown;
  width?: unknown;
  height?: unknown;
}>;

// Lifting `color` keeps `Svg`'s inner `<G style={gStyle}>` from shadowing an
// explicit inline `color` prop and passes it directly to `RNSVGSvg`.
const svgMapping = {
  className: {
    target: "style",
    nativeStyleMapping: {
      color: "color",
    },
  },
} satisfies StyledConfiguration<SvgStyleTarget>;

// `Rect`, `Image`, `Use`, `ForeignObject`, and `Mask` read `width` and `height`
// directly from top-level props rather than `style` on native.
const sizedShapeMapping = {
  className: {
    target: "style",
    nativeStyleMapping: {
      width: "width",
      height: "height",
    },
  },
} satisfies StyledConfiguration<SvgStyleTarget>;

// Shapes, groups, and text elements read `style` via `propsAndStyles()` on
// native and `WebShape`'s `prepare()` -> `createDOMProps` on web.
const shapeMapping = {
  className: "style",
} satisfies StyledConfiguration<SvgStyleTarget>;

function wrapSvgComponent<T extends ReactComponent>(
  BaseComponent: T,
  mapping: StyledConfiguration<SvgStyleTarget>,
) {
  return copyComponentProperties(
    BaseComponent,
    (props: ComponentProps<T> & { className?: string | undefined }) => {
      return useCssElement(
        BaseComponent as SvgStyleTarget,
        props as Props,
        mapping,
      );
    },
  );
}

export const Svg = wrapSvgComponent(OriginalSvg, svgMapping);
export const SvgXml = wrapSvgComponent(OriginalSvgXml, svgMapping);
export const SvgUri = wrapSvgComponent(OriginalSvgUri, svgMapping);
export const SvgFromXml = wrapSvgComponent(OriginalSvgFromXml, svgMapping);
export const SvgFromUri = wrapSvgComponent(OriginalSvgFromUri, svgMapping);

export const Rect = wrapSvgComponent(OriginalRect, sizedShapeMapping);
export const Image = wrapSvgComponent(OriginalImage, sizedShapeMapping);
export const Use = wrapSvgComponent(OriginalUse, sizedShapeMapping);
export const ForeignObject = wrapSvgComponent(
  OriginalForeignObject,
  sizedShapeMapping,
);
export const Mask = wrapSvgComponent(OriginalMask, sizedShapeMapping);

export const Circle = wrapSvgComponent(OriginalCircle, shapeMapping);
export const Ellipse = wrapSvgComponent(OriginalEllipse, shapeMapping);
export const G = wrapSvgComponent(OriginalG, shapeMapping);
export const Line = wrapSvgComponent(OriginalLine, shapeMapping);
export const Path = wrapSvgComponent(OriginalPath, shapeMapping);
export const Polygon = wrapSvgComponent(OriginalPolygon, shapeMapping);
export const Polyline = wrapSvgComponent(OriginalPolyline, shapeMapping);
export const Text = wrapSvgComponent(OriginalText, shapeMapping);
export const TSpan = wrapSvgComponent(OriginalTSpan, shapeMapping);
export const TextPath = wrapSvgComponent(OriginalTextPath, shapeMapping);

export default Svg;
