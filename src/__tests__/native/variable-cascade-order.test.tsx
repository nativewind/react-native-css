import { useEffect } from "react";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { vars } from "react-native-css";
import { ScrollView } from "react-native-css/components/ScrollView";
import { TextInput } from "react-native-css/components/TextInput";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

// The second use of a className takes the cached static plan
const uses = ["first", "second"];

/** Renders the same parent twice, and returns the style of each one's child */
function childStyles(className: string, childClassName = "child") {
  render(
    <>
      {uses.map((use) => (
        <View key={use} className={className}>
          <View testID={use} className={childClassName} />
        </View>
      ))}
    </>,
  );

  return uses.map((use): unknown => screen.getByTestId(use).props.style);
}

test.each(["a b", "b a", "a b a"])(
  "children inherit the variable of the winning rule: %s",
  (className) => {
    registerCSS(`.a { --x: 1px } .b { --x: 2px } .child { width: var(--x) }`, {
      inlineVariables: false,
    });

    expect(childStyles(className)).toStrictEqual([{ width: 2 }, { width: 2 }]);
  },
);

test("children inherit the winning colour as currentcolor", () => {
  registerCSS(`
    .red { color: red }
    .blue { color: blue }
    .child { border-color: currentcolor }
  `);

  expect(childStyles("blue red")).toStrictEqual([
    { borderColor: "#00f" },
    { borderColor: "#00f" },
  ]);
});

test("each variable is taken from the highest rule that sets it", () => {
  registerCSS(
    `
      .a { --x: 1px; --y: 1px }
      .b { --x: 2px; --z: 2px }
      .c { --y: 3px }
      .child { width: var(--x); height: var(--y); top: var(--z) }
    `,
    { inlineVariables: false },
  );

  const expected = { width: 2, height: 3, top: 2 };

  for (const className of ["c b a", "b c a", "c a b"]) {
    expect(childStyles(className)).toStrictEqual([expected, expected]);
    screen.unmount();
  }
});

test("an !important variable wins over a later rule", () => {
  registerCSS(
    `.a { --x: 1px !important } .b { --x: 2px } .child { width: var(--x) }`,
    { inlineVariables: false },
  );

  for (const className of ["a b", "b a"]) {
    expect(childStyles(className)).toStrictEqual([{ width: 1 }, { width: 1 }]);
    screen.unmount();
  }
});

test.each([
  ["matching", 1, 2],
  ["not matching", 100000, 1],
])("a variable under a %s media query", (_, minWidth, width) => {
  registerCSS(
    `
      .a { --x: 1px }
      @media (min-width: ${minWidth}px) { .b { --x: 2px } }
      .child { width: var(--x) }
    `,
    { inlineVariables: false },
  );

  expect(childStyles("b a")).toStrictEqual([{ width }, { width }]);
});

test("a variable under a pseudo-class wins only while it matches", () => {
  registerCSS(
    `.a { --x: 1px } .b:active { --x: 2px } .child { width: var(--x) }`,
    { inlineVariables: false },
  );

  render(
    <View testID="parent" className="b a">
      <View testID={testID} className="child" />
    </View>,
  );
  const child = (): unknown => screen.getByTestId(testID).props.style;

  expect(child()).toStrictEqual({ width: 1 });
  fireEvent(screen.getByTestId("parent"), "pressIn");
  expect(child()).toStrictEqual({ width: 2 });
  fireEvent(screen.getByTestId("parent"), "pressOut");
  expect(child()).toStrictEqual({ width: 1 });
});

test("vars() still wins over the classes", () => {
  registerCSS(
    `.a { --x: 1px } .b { --x: 2px !important } .child { width: var(--x) }`,
    { inlineVariables: false },
  );

  render(
    <View className="b a" style={vars({ "--x": 3 })}>
      <View testID={testID} className="child" />
    </View>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 3 });
});

test("a className prop with its own target", () => {
  registerCSS(`.a { --x: 1px } .b { --x: 2px } .child { width: var(--x) }`, {
    inlineVariables: false,
  });

  render(
    <ScrollView contentContainerClassName="b a">
      <View testID={testID} className="child" />
    </ScrollView>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 2 });
});

test("a later className prop still wins over an earlier one for the children", () => {
  registerCSS(`.a { --x: 1px } .b { --x: 2px } .child { width: var(--x) }`, {
    inlineVariables: false,
  });

  render(
    <ScrollView className="b" contentContainerClassName="a">
      <View testID={testID} className="child" />
    </ScrollView>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 1 });
});

test("a later className prop's winning class overrides an earlier prop's", () => {
  registerCSS(
    `.a { --x: 1px } .b { --x: 2px } .c { --x: 3px } .child { width: var(--x) }`,
    { inlineVariables: false },
  );

  render(
    <ScrollView className="c" contentContainerClassName="b a">
      <View testID={testID} className="child" />
    </ScrollView>,
  );

  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width: 2 });
});

test.each(["selection", "placeholder"])(
  "a ::%s color is neither the element's currentcolor nor its children's",
  (pseudoElement) => {
    registerCSS(`
      .black { color: black }
      .pseudo::${pseudoElement} { color: red }
      .child { border-color: currentcolor }
    `);

    for (const className of ["black pseudo", "pseudo black"]) {
      expect(childStyles(className)).toStrictEqual([
        { borderColor: "#000" },
        { borderColor: "#000" },
      ]);
      screen.unmount();

      render(<View testID={testID} className={`${className} child`} />);
      expect(screen.getByTestId(testID).props.style).toStrictEqual({
        color: "#000",
        borderColor: "#000",
      });
      screen.unmount();
    }
  },
);

test("a pseudo-element can still use a variable it declares", () => {
  registerCSS(
    `.pseudo::placeholder { --x: red; color: var(--x) } .other { --x: blue }`,
    { inlineVariables: false },
  );

  render(<TextInput testID={testID} className="other pseudo" />);

  expect(screen.getByTestId(testID).props.placeholderTextColor).toBe("red");
});

test("a pseudo-element's font size reaches the element, so its em does too", () => {
  registerCSS(`
    .small { font-size: 10px }
    .pseudo::placeholder { font-size: 20px; line-height: 1.5em }
  `);

  render(<TextInput testID={testID} className="small pseudo" />);

  expect(screen.getByTestId(testID).props.style).toStrictEqual({
    fontSize: 20,
    lineHeight: 30,
  });
});

test.each(["selection", "placeholder"])(
  "children don't inherit a variable a ::%s declares",
  (pseudoElement) => {
    registerCSS(
      `.a { --x: 1px } .pseudo::${pseudoElement} { --x: 9px } .active:active { opacity: 0.5 } .child { width: var(--x, 0px) }`,
      { inlineVariables: false },
    );

    for (const [className, width] of [
      ["a pseudo", 1],
      ["pseudo a", 1],
      ["pseudo", 0],
    ] as const) {
      expect(childStyles(className)).toStrictEqual([{ width }, { width }]);
      screen.unmount();
      expect(childStyles(`${className} active`)).toStrictEqual([
        { width },
        { width },
      ]);
      screen.unmount();
    }
  },
);

test.each(["selection", "placeholder"])(
  "a text color can come and go next to a ::%s color without remounting",
  (pseudoElement) => {
    registerCSS(
      `.red { color: red } .pseudo::${pseudoElement} { color: gray }`,
    );
    let mounts = 0;
    function Child() {
      useEffect(() => {
        mounts++;
      }, []);
      return null;
    }
    const tree = (className: string) => (
      <View className={className}>
        <Child />
      </View>
    );

    render(tree("pseudo"));
    screen.rerender(tree("pseudo red"));
    screen.rerender(tree("pseudo"));
    expect(mounts).toBe(1);
  },
);
