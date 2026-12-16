import React from "react";
import { Animated, processColor, StyleSheet } from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import { styled, vars } from "react-native-css";
import { copyComponentProperties } from "react-native-css/components/copyComponentProperties";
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
  SvgFromXml,
  SvgXml,
  Text,
  TextPath,
  TSpan,
  Use,
} from "react-native-css/components/react-native-svg";
import { registerCSS } from "react-native-css/jest";
import Reanimated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import OriginalSvg, {
  Circle as OriginalCircle,
  Defs as OriginalDefs,
  LinearGradient as OriginalLinearGradient,
  Path as OriginalPath,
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

  test("falls back to class name for displayName when static displayName is absent (web WebShape)", () => {
    class WebCircle extends React.Component {
      render() {
        return null;
      }
    }
    const Wrapped = copyComponentProperties(WebCircle, () => null);
    expect((Wrapped as React.ComponentType).displayName).toBe("WebCircle");
  });

  test("forwards imperative refs to original react-native-svg class instances with and without className", () => {
    registerCSS(`
      .icon { width: 24px; height: 24px; color: red; }
      .dot { fill: blue; }
      .line { stroke: green; }
      .box { width: 30px; height: 15px; }
    `);

    const svgRef = React.createRef<OriginalSvg>();
    const circleRef = React.createRef<OriginalCircle>();
    const pathRef = React.createRef<OriginalPath>();
    const rectRef = React.createRef<OriginalRect>();

    render(
      <Svg ref={svgRef} viewBox="0 0 100 100">
        <Circle ref={circleRef} cx={10} cy={10} r={5} />
        <Path ref={pathRef} d="M0 0L10 10" />
        <Rect ref={rectRef} width={10} height={10} />
      </Svg>,
    );

    expect(svgRef.current).toBeInstanceOf(OriginalSvg);
    expect(typeof svgRef.current?.toDataURL).toBe("function");
    expect(circleRef.current).toBeInstanceOf(OriginalCircle);
    expect(typeof circleRef.current?.getBBox).toBe("function");
    expect(pathRef.current).toBeInstanceOf(OriginalPath);
    expect(typeof pathRef.current?.getTotalLength).toBe("function");
    expect(rectRef.current).toBeInstanceOf(OriginalRect);
    expect(typeof rectRef.current?.setNativeProps).toBe("function");

    // Re-render with className set (including `color`, which wraps Svg in VariableContext.Provider)
    screen.rerender(
      <Svg ref={svgRef} viewBox="0 0 100 100" className="icon">
        <Circle ref={circleRef} cx={10} cy={10} r={5} className="dot" />
        <Path ref={pathRef} d="M0 0L10 10" className="line" />
        <Rect ref={rectRef} className="box" />
      </Svg>,
    );

    expect(svgRef.current).toBeInstanceOf(OriginalSvg);
    expect(typeof svgRef.current?.toDataURL).toBe("function");
    expect(circleRef.current).toBeInstanceOf(OriginalCircle);
    expect(pathRef.current).toBeInstanceOf(OriginalPath);
    expect(rectRef.current).toBeInstanceOf(OriginalRect);
  });

  test("toggles className between undefined, empty string, and classes without hook errors", () => {
    registerCSS(`.first { fill: red; } .second { fill: blue; }`);
    const circleRef = React.createRef<OriginalCircle>();

    render(
      <Svg viewBox="0 0 24 24">
        <Circle testID="circle" ref={circleRef} cx={12} cy={12} r={8} />
      </Svg>,
    );
    expect(circleRef.current).toBeInstanceOf(OriginalCircle);
    expect(screen.getByTestId("circle").props.fill).toStrictEqual(
      solidBrush("black"),
    );

    for (const [className, expectedColor] of [
      ["first", "#f00"],
      ["", "black"],
      ["second", "#00f"],
      [undefined, "black"],
      ["first", "#f00"],
    ] as const) {
      screen.rerender(
        <Svg viewBox="0 0 24 24">
          <Circle
            testID="circle"
            ref={circleRef}
            cx={12}
            cy={12}
            r={8}
            className={className}
          />
        </Svg>,
      );
      expect(circleRef.current).toBeInstanceOf(OriginalCircle);
      expect(screen.getByTestId("circle").props.fill).toStrictEqual(
        solidBrush(expectedColor),
      );
    }
  });

  test("toggling className between a class and undefined keeps the element and its children mounted", () => {
    registerCSS(`.faded { opacity: 0.5; }`);
    let mounts = 0;
    let setCount: ((n: number) => void) | undefined;
    function Counter() {
      const [count, set] = React.useState(0);
      setCount = set;
      React.useEffect(() => {
        mounts++;
      }, []);
      return <Circle testID={`count-${count}`} r={count} />;
    }
    const svgRef = React.createRef<OriginalSvg>();

    render(
      <Svg ref={svgRef} className={undefined}>
        <Counter />
      </Svg>,
    );
    const firstInstance = svgRef.current;
    act(() => {
      setCount?.(5);
    });

    for (const className of ["faded", undefined]) {
      screen.rerender(
        <Svg ref={svgRef} className={className}>
          <Counter />
        </Svg>,
      );
      expect(screen.getByTestId("count-5")).toBeTruthy();
      expect(svgRef.current).toBe(firstInstance);
    }
    expect(mounts).toBe(1);
  });

  test("skips the styled wrapper only when the className key is absent", () => {
    registerCSS(`.faded { opacity: 0.5; }`);
    const styledWrappers = () =>
      screen.UNSAFE_root.findAll(
        (node) =>
          typeof node.type === "function" &&
          node.type.name === "StyledSvgComponent",
      ).length;

    render(
      <Svg>
        <Circle r={1} />
      </Svg>,
    );
    expect(styledWrappers()).toBe(0);

    screen.rerender(
      <Svg className={undefined}>
        <Circle r={1} className={undefined} />
      </Svg>,
    );
    expect(styledWrappers()).toBe(2);
  });

  test("still enters styled path when vars() is passed in style without className", () => {
    registerCSS(`.var-fill { fill: var(--icon-fill); }`);

    render(
      <Svg viewBox="0 0 24 24" style={vars({ "--icon-fill": "#008000" })}>
        <Circle testID="circle" cx={12} cy={12} r={8} className="var-fill" />
      </Svg>,
    );

    expect(screen.getByTestId("circle").props.fill).toStrictEqual(
      solidBrush("#008000"),
    );
  });

  test("works with React Native Animated.createAnimatedComponent", () => {
    const AnimatedSvg = Animated.createAnimatedComponent(Svg);
    const AnimatedCircle = Animated.createAnimatedComponent(Circle);
    const AnimatedRect = Animated.createAnimatedComponent(Rect);

    const opacity = new Animated.Value(0.6);
    const r = new Animated.Value(10);
    const width = new Animated.Value(40);

    render(
      <AnimatedSvg testID="asvg" style={{ opacity }} viewBox="0 0 100 100">
        <AnimatedCircle testID="acircle" cx={10} cy={10} r={r} fill="red" />
        <AnimatedRect testID="arect" width={width} height={20} fill="blue" />
      </AnimatedSvg>,
    );

    expect(screen.getByTestId("acircle").props.r).toBe(10);
    expect(screen.getByTestId("arect").props.width).toBe(40);
  });

  test("works with Reanimated.createAnimatedComponent", () => {
    const AnimatedSvg = Reanimated.createAnimatedComponent(Svg);
    const AnimatedCircle = Reanimated.createAnimatedComponent(Circle);

    function Demo() {
      const progress = useSharedValue(15);
      const animatedProps = useAnimatedProps(() => ({ r: progress.value }));
      const animatedStyle = useAnimatedStyle(() => ({ opacity: 0.7 }));
      return (
        <AnimatedSvg testID="rsvg" style={animatedStyle} viewBox="0 0 100 100">
          <AnimatedCircle
            testID="rcircle"
            cx={10}
            cy={10}
            animatedProps={animatedProps}
          />
        </AnimatedSvg>
      );
    }

    render(<Demo />);
    expect(screen.getByTestId("rsvg")).toBeTruthy();
    expect(screen.getByTestId("rcircle")).toBeTruthy();
  });

  test("Defs, LinearGradient, and Stop render identically to unwrapped Svg", () => {
    const wrapped = render(
      <Svg viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="grad" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#ff0000" stopOpacity="1" />
            <Stop offset="1" stopColor="#0000ff" stopOpacity="0.5" />
          </LinearGradient>
        </Defs>
        <Rect width={100} height={100} fill="url(#grad)" />
      </Svg>,
    ).toJSON();

    const original = render(
      <OriginalSvg viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="grad" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#ff0000" stopOpacity="1" />
            <Stop offset="1" stopColor="#0000ff" stopOpacity="0.5" />
          </LinearGradient>
        </Defs>
        <OriginalRect width={100} height={100} fill="url(#grad)" />
      </OriginalSvg>,
    ).toJSON();

    expect(wrapped).toStrictEqual(original);
  });

  test("works when users also wrap Svg or Path with styled() or render SvgFromXml", () => {
    registerCSS(`.text-red { color: red; } .fill-blue { fill: blue; }`);
    const UserStyledSvg = styled(Svg, {
      className: { target: "style", nativeStyleMapping: { color: "color" } },
    });
    const UserStyledPath = styled(Path);
    const UserPassthroughSvg = styled(Svg, undefined, { passThrough: true });

    render(
      <>
        <UserStyledSvg testID="s1" className="text-red" viewBox="0 0 24 24">
          <UserStyledPath testID="p1" d="M0 0" className="fill-blue" />
        </UserStyledSvg>
        <UserPassthroughSvg testID="s2" className="text-red" />
        <SvgFromXml
          testID="from-xml"
          xml='<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" /></svg>'
        />
      </>,
    );

    expect(screen.getByTestId("s1").props.color).toBe("#f00");
    expect(screen.getByTestId("p1").props.fill).toStrictEqual(
      solidBrush("#00f"),
    );
    expect(screen.getByTestId("s2").props.color).toBe("#f00");
    expect(screen.getByTestId("from-xml")).toBeTruthy();
  });
});
