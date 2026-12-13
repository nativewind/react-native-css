import { processColor, StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import DefaultSvg, {
  Circle,
  Defs,
  Ellipse,
  ForeignObject,
  G,
  Image,
  Line,
  LinearGradient,
  Mask,
  Path,
  Polygon,
  Polyline,
  Rect,
  Stop,
  Svg,
  SvgXml,
  Text,
  TextPath,
  TSpan,
  Use,
} from "react-native-css/components/react-native-svg";
import { registerCSS } from "react-native-css/jest";
import OriginalSvg, {
  Circle as OriginalCircle,
  Defs as OriginalDefs,
  LinearGradient as OriginalLinearGradient,
  Rect as OriginalRect,
  Stop as OriginalStop,
} from "react-native-svg";

import { render as renderTailwind } from "./tailwind/_tailwind";

function solidBrush(color: string) {
  return { type: 0, payload: processColor(color) };
}

function getInnerGroupProps(
  tree: ReturnType<typeof render>,
): Record<string, unknown> {
  const json = tree.toJSON();
  if (!json || Array.isArray(json)) {
    throw new Error("Expected a single root SVG element");
  }
  const group = json.children?.[0];
  if (!group || typeof group === "string") {
    throw new Error("Expected inner RNSVGGroup child");
  }
  return group.props;
}

describe("react-native-svg shim", () => {
  test("default export and named Svg export are the same wrapped component", () => {
    expect(DefaultSvg).toBe(Svg);
    expect(Svg).not.toBe(OriginalSvg);
    expect(Svg.displayName).toBe("Svg");
  });

  test("preserves non-wrapped definition components by identity", () => {
    // LinearGradient inspects Stop children directly via child.props, so Stop
    // and definition primitives must pass through unwrapped.
    expect(Defs).toBe(OriginalDefs);
    expect(LinearGradient).toBe(OriginalLinearGradient);
    expect(Stop).toBe(OriginalStop);
  });

  test("does not copy class defaultProps onto function wrappers", () => {
    expect("defaultProps" in Svg).toBe(false);
    expect("defaultProps" in Circle).toBe(false);
    expect("defaultProps" in Rect).toBe(false);
    // Originals retain their own defaultProps for when props are omitted.
    expect(OriginalCircle.defaultProps).toEqual({ cx: 0, cy: 0, r: 0 });
    expect(OriginalRect.defaultProps).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  test("Svg applies size, color, fill, stroke, strokeWidth, and opacity from className", () => {
    registerCSS(`
      .icon {
        width: 24px;
        height: 24px;
        color: red;
        fill: blue;
        stroke: green;
        stroke-width: 2px;
        opacity: 0.5;
      }
    `);

    const tree = render(
      <Svg testID="svg" viewBox="0 0 24 24" className="icon">
        <Path testID="path" d="M2 12h20" stroke="currentColor" />
      </Svg>,
    );

    const svg = screen.getByTestId("svg");
    expect(svg.props.bbWidth).toBe(24);
    expect(svg.props.bbHeight).toBe(24);
    expect(svg.props.color).toBe("#f00");
    expect(StyleSheet.flatten(svg.props.style)).toMatchObject({
      width: 24,
      height: 24,
      opacity: 0.5,
    });
    // `color` is lifted off `style` so `<G style={gStyle}>` does not carry it.
    expect(StyleSheet.flatten(svg.props.style)).not.toHaveProperty("color");

    const innerGroupProps = getInnerGroupProps(tree);
    expect(innerGroupProps.color).toBeUndefined();
    expect(innerGroupProps.fill).toStrictEqual(solidBrush("#00f"));
    expect(innerGroupProps.stroke).toStrictEqual(solidBrush("#008000"));
    expect(innerGroupProps.strokeWidth).toBe(2);
  });

  test("explicit inline color on Svg overrides className text color", () => {
    registerCSS(`.text-red { color: red; }`);

    const tree = render(
      <Svg testID="svg" className="text-red" color="blue">
        <Path testID="path" d="M2 12h20" stroke="currentColor" />
      </Svg>,
    );

    expect(screen.getByTestId("svg").props.color).toBe("blue");

    // The inner `<G>` must not receive `#f00` in style, which would otherwise
    // shadow `<RNSVGSvg color="blue">` during native `getCurrentColor()`.
    expect(getInnerGroupProps(tree).color).toBeUndefined();
  });

  test("Circle and Path apply fill, stroke, strokeWidth, opacity, and display", () => {
    registerCSS(`
      .dot { fill: red; stroke: black; stroke-width: 3px; opacity: 0.75; }
      .hidden-path { display: none; fill: none; }
    `);

    render(
      <Svg viewBox="0 0 24 24">
        <Circle testID="circle" cx={12} cy={12} r={8} className="dot" />
        <Path testID="path" d="M0 0L10 10" className="hidden-path" />
      </Svg>,
    );

    const circle = screen.getByTestId("circle");
    expect(circle.props.fill).toStrictEqual(solidBrush("#f00"));
    expect(circle.props.stroke).toStrictEqual(solidBrush("#000"));
    expect(circle.props.strokeWidth).toBe(3);
    expect(circle.props.opacity).toBe(0.75);
    expect(circle.props.cx).toBe(12);
    expect(circle.props.cy).toBe(12);
    expect(circle.props.r).toBe(8);

    const path = screen.getByTestId("path", { includeHiddenElements: true });
    expect(path.props.display).toBe("none");
    expect(path.props.fill).toStrictEqual(solidBrush("transparent"));
  });

  test("explicit inline SVG props override className values", () => {
    registerCSS(`
      .styled { fill: red; stroke: black; stroke-width: 4px; opacity: 0.25; }
    `);

    render(
      <Svg viewBox="0 0 24 24">
        <Circle
          testID="circle"
          cx={12}
          cy={12}
          r={8}
          className="styled"
          fill="green"
          strokeWidth={1}
          opacity={0.9}
        />
      </Svg>,
    );

    const circle = screen.getByTestId("circle");
    expect(circle.props.fill).toStrictEqual(solidBrush("green"));
    expect(circle.props.stroke).toStrictEqual(solidBrush("#000"));
    expect(circle.props.strokeWidth).toBe(1);
    expect(circle.props.opacity).toBe(0.9);
  });

  test("Rect, Image, Use, ForeignObject, and Mask map width and height from className", () => {
    registerCSS(`
      .box { width: 40px; height: 20px; fill: blue; }
      .override-size { width: 40px; height: 20px; }
    `);

    render(
      <Svg viewBox="0 0 100 100">
        <Rect testID="rect" className="box" />
        <Rect testID="rect-inline" className="override-size" width={80} />
        <Image
          testID="image"
          href="https://example.com/a.png"
          className="box"
        />
        <Use testID="use" href="#shape" className="box" />
        <ForeignObject testID="fo" className="box" />
        <Mask testID="mask" id="m" className="box" />
      </Svg>,
    );

    expect(screen.getByTestId("rect").props).toMatchObject({
      width: 40,
      height: 20,
      fill: solidBrush("#00f"),
    });
    expect(screen.getByTestId("rect-inline").props).toMatchObject({
      width: 80,
      height: 20,
    });
    expect(screen.getByTestId("image").props).toMatchObject({
      width: 40,
      height: 20,
    });
    expect(screen.getByTestId("use").props).toMatchObject({
      width: 40,
      height: 20,
    });
    expect(screen.getByTestId("fo").props).toMatchObject({
      width: 40,
      height: 20,
    });
    expect(screen.getByTestId("mask").props).toMatchObject({
      width: 40,
      height: 20,
    });
  });

  test("G, Ellipse, Line, Polygon, Polyline, Text, TSpan, and TextPath apply className", () => {
    registerCSS(`
      .paint { fill: red; stroke: blue; stroke-width: 2px; }
      .label { fill: green; font-size: 16px; font-weight: 700; }
    `);

    render(
      <Svg viewBox="0 0 100 100">
        <G testID="g" className="paint">
          <Ellipse
            testID="ellipse"
            cx={10}
            cy={10}
            rx={5}
            ry={3}
            className="paint"
          />
          <Line testID="line" x1={0} y1={0} x2={10} y2={10} className="paint" />
          <Polygon testID="polygon" points="0,0 10,0 5,10" className="paint" />
          <Polyline testID="polyline" points="0,0 10,10" className="paint" />
          <Text testID="text" className="label">
            <TSpan testID="tspan" className="paint">
              hello
            </TSpan>
            <TextPath testID="textPath" href="#p" className="paint">
              path
            </TextPath>
          </Text>
        </G>
      </Svg>,
    );

    for (const id of [
      "g",
      "ellipse",
      "line",
      "polygon",
      "polyline",
      "tspan",
      "textPath",
    ]) {
      const node = screen.getByTestId(id);
      expect(node.props.fill).toStrictEqual(solidBrush("#f00"));
      expect(node.props.stroke).toStrictEqual(solidBrush("#00f"));
      expect(node.props.strokeWidth).toBe(2);
    }

    const text = screen.getByTestId("text");
    expect(text.props.fill).toStrictEqual(solidBrush("#008000"));
    expect(text.props.font).toMatchObject({
      fontSize: 16,
      fontWeight: 700,
    });
  });

  test("SvgXml forwards className styles to the rendered Svg", () => {
    registerCSS(`.icon { width: 32px; height: 32px; color: red; }`);

    render(
      <SvgXml
        testID="xml"
        xml='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /></svg>'
        className="icon"
      />,
    );

    const svg = screen.getByTestId("xml");
    expect(svg.props.bbWidth).toBe(32);
    expect(svg.props.bbHeight).toBe(32);
    expect(svg.props.color).toBe("#f00");
  });

  test("updates and clears className cleanly on rerender", () => {
    registerCSS(`
      .first { fill: red; stroke-width: 1px; }
      .second { fill: blue; stroke-width: 4px; }
    `);

    render(
      <Svg viewBox="0 0 24 24">
        <Circle testID="circle" cx={12} cy={12} r={8} className="first" />
      </Svg>,
    );
    expect(screen.getByTestId("circle").props.fill).toStrictEqual(
      solidBrush("#f00"),
    );
    expect(screen.getByTestId("circle").props.strokeWidth).toBe(1);

    screen.rerender(
      <Svg viewBox="0 0 24 24">
        <Circle testID="circle" cx={12} cy={12} r={8} className="second" />
      </Svg>,
    );
    expect(screen.getByTestId("circle").props.fill).toStrictEqual(
      solidBrush("#00f"),
    );
    expect(screen.getByTestId("circle").props.strokeWidth).toBe(4);

    screen.rerender(
      <Svg viewBox="0 0 24 24">
        <Circle testID="circle" cx={12} cy={12} r={8} />
      </Svg>,
    );
    // Default SVG fill is black when no fill prop is passed.
    expect(screen.getByTestId("circle").props.fill).toStrictEqual(
      solidBrush("black"),
    );
    expect(screen.getByTestId("circle").props.strokeWidth).toBeUndefined();
  });

  test("inherits currentColor via Tailwind text-* and fill-current / stroke-current", async () => {
    await renderTailwind(
      <Svg testID="svg" className="size-6 text-red-500" viewBox="0 0 24 24">
        <Path
          testID="path"
          d="M2 12h20"
          className="fill-current stroke-current stroke-2"
        />
      </Svg>,
      { inlineVariables: false },
    );

    const svg = screen.getByTestId("svg");
    expect(svg.props.bbWidth).toBe(21);
    expect(svg.props.bbHeight).toBe(21);
    expect(svg.props.color).toBe("#fb2c36");

    const path = screen.getByTestId("path");
    expect(path.props.fill).toStrictEqual(solidBrush("#fb2c36"));
    expect(path.props.stroke).toStrictEqual(solidBrush("#fb2c36"));
    expect(path.props.strokeWidth).toBe(2);
  });

  test("renders without className and keeps defaultProps behavior", () => {
    render(
      <Svg testID="svg">
        <Circle testID="circle" />
        <Rect testID="rect" />
      </Svg>,
    );

    expect(screen.getByTestId("circle").props).toMatchObject({
      cx: 0,
      cy: 0,
      r: 0,
    });
    expect(screen.getByTestId("rect").props).toMatchObject({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });
});
