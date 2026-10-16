/* eslint-disable @typescript-eslint/no-deprecated */
import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { vars } from "react-native-css/runtime";

// `vars()` is platform-split and `react-native-css/runtime` is its web half to
// TypeScript. The case below is about what the native implementation stores, so
// it reaches that implementation directly, as units.test.tsx does.
import { vars as nativeVars } from "../../native/api";

test("vars", () => {
  registerCSS(
    `.my-class {
        color: var(--color);
      }`,
  );

  render(
    <View
      testID={testID}
      className="my-class"
      style={vars({ color: "red" })}
    />,
  );

  const element = screen.getByTestId(testID);
  expect(element.props.style).toMatchObject({
    color: "red",
  });

  screen.rerender(
    <View
      testID={testID}
      className="my-class"
      style={vars({ color: "blue" })}
    />,
  );

  expect(element.props.style).toMatchObject({
    color: "blue",
  });
});

test("vars does not create a key for an undefined value", () => {
  const inline = nativeVars({ "--defined": "red", "--absent": undefined });

  expect(Object.keys(inline)).toStrictEqual(["defined"]);
  expect("absent" in inline).toBe(false);
});

const parentTestID = "parent";

const registration = `
  @property --my-var {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }
`;

const inheritingRegistration = `
  @property --my-var {
    syntax: "<length>";
    inherits: true;
    initial-value: 0px;
  }
`;

test("an inline vars() non-inheriting property does not reach a descendant", () => {
  registerCSS(`
    ${registration}
    .parent { --my-var: 1px; }
    .other { --my-var: 2px; }
    .child { width: var(--my-var); }
  `);

  render(
    <View testID={parentTestID} style={vars({ "--my-var": 10 })}>
      <View testID={testID} className="child" />
    </View>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 0 });
});

test("an inline vars() non-inheriting property still applies to the element carrying it", () => {
  registerCSS(`
    ${registration}
    .parent { --my-var: 1px; }
    .other { --my-var: 2px; }
    .self { width: var(--my-var); }
  `);

  render(
    <View testID={testID} className="self" style={vars({ "--my-var": 10 })} />,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 10 });
});

test("an inline vars() inheriting property still reaches a descendant", () => {
  registerCSS(`
    ${inheritingRegistration}
    .parent { --my-var: 1px; }
    .other { --my-var: 2px; }
    .child { width: var(--my-var); }
  `);

  render(
    <View testID={parentTestID} style={vars({ "--my-var": 10 })}>
      <View testID={testID} className="child" />
    </View>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 10 });
});

test("an inline vars() does not hand an ancestor's variable to the subtree", () => {
  registerCSS(`
    .ancestor { --shared: 1px; }
    .ancestor-too { --shared: 2px; }
    .middle { --shared: 50px; }
    .middle-too { --shared: 60px; }
    .child { width: var(--shared); }
  `);

  render(
    <View className="ancestor">
      <View className="middle" style={vars({ "--unrelated": 7 })}>
        <View testID={testID} className="child" />
      </View>
    </View>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 50 });
});

test("an inline vars() unregistered property still reaches a descendant", () => {
  registerCSS(`
    .parent { --my-var: 1px; }
    .other { --my-var: 2px; }
    .child { width: var(--my-var); }
  `);

  render(
    <View testID={parentTestID} style={vars({ "--my-var": 10 })}>
      <View testID={testID} className="child" />
    </View>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 10 });
});

test("an inline vars() value is the element's own for a variable that refers to it", () => {
  registerCSS(`
    ${registration}
    .parent { --alias: var(--my-var); }
    .child { width: var(--alias); }
  `);

  render(
    <View
      testID={parentTestID}
      className="parent"
      style={vars({ "--my-var": 10 })}
    >
      <View testID={testID} className="child" />
    </View>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 10 });
});

test("an inline vars() of another name leaves a variable's reference to the initial value", () => {
  registerCSS(`
    ${registration}
    .grandparent { --my-var: 20px; }
    .parent { --alias: var(--my-var); }
    .child { width: var(--alias); }
  `);

  render(
    <View className="grandparent">
      <View
        testID={parentTestID}
        className="parent"
        style={vars({ "--other": 10 })}
      >
        <View testID={testID} className="child" />
      </View>
    </View>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 0 });
});

test("vars: an array is a list the declaration consumes", () => {
  registerCSS(`.my-class { font-variant-caps: var(--font-variant); }`);

  render(
    <View
      testID={testID}
      className="my-class"
      style={vars({ "--font-variant": ["small-caps"] })}
    />,
  );

  // fontVariant takes an array, so the list must survive the variable pipeline as a list
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    fontVariant: ["small-caps"],
  });
});

test("vars: undefined leaves the property unset", () => {
  // Kept, so the runtime resolves the variable the inline entry leaves unset
  registerCSS(
    `
    .my-class { color: var(--color); }
    .green { --color: #123456; }
  `,
    { inlineVariables: false },
  );

  render(
    <View
      testID={testID}
      className="my-class green"
      style={vars({ color: undefined })}
    />,
  );

  // An unset inline value lets the class's --color through
  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    color: "#123456",
  });
});
