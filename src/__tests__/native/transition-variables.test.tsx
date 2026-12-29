import { StyleSheet } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { VariableContextProvider } from "react-native-css";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

import {
  declarationRoutes,
  renderOnRoute,
  routes,
  runtimeRoutes,
  variableRoutes,
} from "./_reanimated-routes";

// Observe the engine's transition contract before Reanimated consumes it.
jest.mock("../../native/reanimated", () => ({
  animatedComponentFamily: jest.fn((component: unknown) => component),
}));

const { cubicBezier } = jest.requireActual<
  typeof import("react-native-reanimated")
>("react-native-reanimated");
const easeQuarter = cubicBezier(0.25, 0.5, 0.75, 1);

describe.each([
  [
    "transition",
    "width 1s ease-in 200ms",
    {
      transitionProperty: ["width"],
      transitionDuration: [1000],
      transitionDelay: [200],
      transitionTimingFunction: "ease-in",
    },
  ],
  [
    "transition",
    "width 1s, opacity 2s linear",
    {
      transitionProperty: ["width", "opacity"],
      transitionDuration: [1000, 2000],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease", "linear"],
    },
  ],
  [
    "transition",
    "width, opacity",
    {
      transitionProperty: ["width", "opacity"],
      transitionDuration: [0, 0],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease", "ease"],
    },
  ],
  [
    "transition",
    "width 1s, opacity",
    {
      transitionProperty: ["width", "opacity"],
      transitionDuration: [1000, 0],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease", "ease"],
    },
  ],
  [
    "transition",
    "width 1s cubic-bezier(0.25, 0.5, 0.75, 1)",
    {
      transitionProperty: ["width"],
      transitionDuration: [1000],
      transitionDelay: [0],
      transitionTimingFunction: easeQuarter,
    },
  ],
  [
    "transition",
    "background-image 1s",
    {
      transitionProperty: ["experimental_backgroundImage"],
      transitionDuration: [1000],
      transitionDelay: [0],
      transitionTimingFunction: "ease",
    },
  ],
  [
    "transition",
    "all 300ms ease-out 50ms",
    {
      transitionProperty: ["all"],
      transitionDuration: [300],
      transitionDelay: [50],
      transitionTimingFunction: "ease-out",
    },
  ],
  [
    "transition",
    "1s",
    {
      transitionProperty: ["all"],
      transitionDuration: [1000],
      transitionDelay: [0],
      transitionTimingFunction: "ease",
    },
  ],
  [
    "transition",
    "none",
    {
      transitionProperty: ["none"],
      transitionDuration: [0],
      transitionDelay: [0],
      transitionTimingFunction: "ease",
    },
  ],
  [
    "transition",
    "WIDTH 1s EASE-IN",
    {
      transitionProperty: ["width"],
      transitionDuration: [1000],
      transitionDelay: [0],
      transitionTimingFunction: "ease-in",
    },
  ],
  [
    "transition",
    "visibility 2s, width 1s",
    {
      transitionProperty: ["width"],
      transitionDuration: [1000],
      transitionDelay: [0],
      transitionTimingFunction: "ease",
    },
  ],
  [
    "transition",
    "1s, width 2s",
    {
      transitionProperty: ["all", "width"],
      transitionDuration: [1000, 2000],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease", "ease"],
    },
  ],
  [
    "transition",
    "width 1s, 2s",
    {
      transitionProperty: ["width", "all"],
      transitionDuration: [1000, 2000],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease", "ease"],
    },
  ],
  ["transition-property", "width", { transitionProperty: ["width"] }],
  [
    "transition-property",
    "width, background-image, border-inline-start-color",
    {
      transitionProperty: [
        "width",
        "experimental_backgroundImage",
        "borderStartColor",
      ],
    },
  ],
  ["transition-property", "none", { transitionProperty: ["none"] }],
  ["transition-property", "ALL", { transitionProperty: ["all"] }],
  ["transition-property", "NONE", { transitionProperty: ["none"] }],
])("%s: %s", (property, value, style) => {
  test.each(routes)(
    "%s reaches Reanimated with the written transition",
    (route) => {
      expect(renderOnRoute(route, property, value)).toStrictEqual({
        animated: true,
        style,
      });
    },
  );
});

describe.each([
  [
    "transition",
    "200ms ease-out",
    "transform var(--v)",
    {
      transitionProperty: ["transform"],
      transitionDuration: [200],
      transitionDelay: [0],
      transitionTimingFunction: "ease-out",
    },
  ],
  [
    "transition",
    "width, height",
    "var(--v) 1s",
    {
      transitionProperty: ["width", "height"],
      transitionDuration: [0, 1000],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease", "ease"],
    },
  ],
  [
    "transition",
    "200ms ease-out",
    "width 1s, var(--v)",
    {
      transitionProperty: ["width", "all"],
      transitionDuration: [1000, 200],
      transitionDelay: [0, 0],
      transitionTimingFunction: ["ease", "ease-out"],
    },
  ],
  [
    "transition",
    "width 1s, height 2s",
    "var(--v), opacity 3s",
    {
      transitionProperty: ["width", "height", "opacity"],
      transitionDuration: [1000, 2000, 3000],
      transitionDelay: [0, 0, 0],
      transitionTimingFunction: ["ease", "ease", "ease"],
    },
  ],
  [
    "transition",
    "width, height",
    "var(--v), opacity 1s",
    {
      transitionProperty: ["width", "height", "opacity"],
      transitionDuration: [0, 0, 1000],
      transitionDelay: [0, 0, 0],
      transitionTimingFunction: ["ease", "ease", "ease"],
    },
  ],
  [
    "transition-property",
    "width, opacity",
    "var(--v), height",
    { transitionProperty: ["width", "opacity", "height"] },
  ],
])("%s: %s held in %s", (property, value, reference, style) => {
  test.each(variableRoutes)("%s reads as one list", (route) => {
    expect(renderOnRoute(route, property, value, reference)).toStrictEqual({
      animated: true,
      style,
    });
  });
});

test.each(variableRoutes)(
  "a transition list holding a list variable keeps that list's transitions %s",
  (route) => {
    expect(
      renderOnRoute(
        route,
        "transition",
        "var(--m), opacity 1s",
        "var(--v)",
        "--m: 150ms ease-in, 300ms ease-out;",
      ),
    ).toStrictEqual({
      animated: true,
      style: {
        transitionProperty: ["all", "all", "opacity"],
        transitionDuration: [150, 300, 1000],
        transitionDelay: [0, 0, 0],
        transitionTimingFunction: ["ease-in", "ease-out", "ease"],
      },
    });
  },
);

test.each(declarationRoutes)(
  "transition over width height 1s, opacity 2s, a group naming two properties, writes nothing %s",
  (route) => {
    expect(
      renderOnRoute(route, "transition", "width height 1s, opacity 2s").style,
    ).toStrictEqual({});
  },
);

// lightningcss reads a written transition's negative first time as its duration, so these rows run where the runtime reads the value
describe.each([
  [
    "width -1s",
    {
      transitionProperty: ["width"],
      transitionDuration: [0],
      transitionDelay: [-1000],
      transitionTimingFunction: "ease",
    },
  ],
  [
    "width -1s 1s",
    {
      transitionProperty: ["width"],
      transitionDuration: [1000],
      transitionDelay: [-1000],
      transitionTimingFunction: "ease",
    },
  ],
])(
  "transition held in a variable over %s takes a negative time as its delay",
  (value, style) => {
    test.each(runtimeRoutes)("%s", (route) => {
      expect(renderOnRoute(route, "transition", value)).toStrictEqual({
        animated: true,
        style,
      });
    });
  },
);

describe.each([
  ["transition", "width 1s 2s 3s"],
  ["transition", "width 1s ease-in linear"],
  ["transition", "none 1s, width 2s"],
  ["transition", "width -1s -2s"],
  ["transition-property", "width, 5"],
  ["transition-property", "width, unset"],
  ["transition", "width 1s rotate(45deg)"],
])("%s held in a variable over %s is invalid", (property, value) => {
  test.each(runtimeRoutes)("and writes no transition %s", (route) => {
    expect(renderOnRoute(route, property, value).style).toStrictEqual({});
  });
});

describe.each([
  "var(--missing) 1s",
  "width var(--missing)",
  "opacity 1s, var(--missing) 2s",
])(
  "transition over %s, reading a variable never declared, is invalid",
  (value) => {
    test.each(runtimeRoutes)("and writes no transition %s", (route) => {
      expect(
        renderOnRoute(route, "transition", value, value).style,
      ).toStrictEqual({});
    });
  },
);

describe.each([["transition-property", "width foo, height"]])(
  "%s over %s, a comma group of several tokens, is invalid",
  (property, value) => {
    test.each(declarationRoutes)("and writes no transition %s", (route) => {
      expect(renderOnRoute(route, property, value).style).toStrictEqual({});
    });
  },
);

const renderedStyle = () =>
  (StyleSheet.flatten(screen.getByTestId(testID).props.style) ??
    {}) as Readonly<Record<string, unknown>>;

function renderWithScriptVariables(
  css: string,
  variables: Readonly<Record<string, string>>,
) {
  registerCSS(css, { inlineVariables: false });
  render(
    <VariableContextProvider value={variables}>
      <View testID={testID} className="a" />
    </VariableContextProvider>,
  );
  return renderedStyle();
}

test.each(["transition"])(
  "%s through a variable a script sets to one string, width 300ms, names no property",
  (property) => {
    expect(
      renderWithScriptVariables(`.a { ${property}: var(--v); }`, {
        "--v": "width 300ms",
      }),
    ).toStrictEqual({});
  },
);

test("a later written transition overrides the timing of an earlier one the runtime reads", () => {
  registerCSS(
    `.a { --t: display 1s; transition: var(--t); } .b { transition: display 2s; }`,
    { inlineVariables: false },
  );
  render(<View testID={testID} className="a b" />);

  expect(renderedStyle()).toMatchObject({
    transitionProperty: ["display"],
    transitionDuration: [2000],
    transitionDelay: [0],
    transitionTimingFunction: "ease",
  });
});

// A held transition and a longhand from another rule, written or held, in either order: the later rule wins
test.each([
  [
    ".a { --t: width 1s; transition: var(--t); } .b { transition-duration: 3s; }",
    [3000],
  ],
  [
    ".a { transition-duration: 3s; } .b { --t: width 1s; transition: var(--t); }",
    [1000],
  ],
  [
    ".a { --t: width 1s; transition: var(--t); } .b { --d: 3s; transition-duration: var(--d); }",
    3000,
  ],
  [
    ".a { --d: 3s; transition-duration: var(--d); } .b { --t: width 1s; transition: var(--t); }",
    [1000],
  ],
])("%s", (css, transitionDuration) => {
  registerCSS(css, { inlineVariables: false });
  render(<View testID={testID} className="a b" />);

  expect(renderedStyle()).toMatchObject({
    transitionProperty: ["width"],
    transitionDuration,
  });
});

// visibility isn't supported, so its value is dropped from the other lists
test.each([
  [
    "transition-duration: 100ms, 200ms, 300ms",
    { transitionDuration: [500], transitionDelay: [0] },
  ],
  [
    "transition-delay: 10ms, 20ms, 30ms",
    { transitionDuration: [500], transitionDelay: [0] },
  ],
  [
    "transition-timing-function: ease-in, ease-out, linear",
    { transitionTimingFunction: "ease" },
  ],
])("a transition var() overrides an earlier %s", (list, expected) => {
  registerCSS(
    `.a { transition-property: opacity, visibility, width; ${list}; transition: var(--missing, opacity 500ms); }`,
  );
  render(<View testID={testID} className="a" />);
  expect(renderedStyle()).toMatchObject(expected);
});

test("a list keeps to its properties around a var()", () => {
  registerCSS(
    ".a { transition-property: opacity, visibility, width; transition-duration: 100ms, 200ms, 300ms; transition-timing-function: var(--missing, linear); }",
  );
  render(<View testID={testID} className="a" />);
  expect(renderedStyle()).toStrictEqual({
    transitionProperty: ["opacity", "width"],
    transitionDuration: [100, 300],
    transitionTimingFunction: "linear",
  });
});

test("an animation-duration beats an earlier animation var()", () => {
  registerCSS(
    ".a { width: 1px; animation: var(--missing, spin 1s linear); animation-duration: 2s; }",
  );
  render(<View testID={testID} className="a" />);
  expect(renderedStyle()).toMatchObject({ animationDuration: [2000] });
});
