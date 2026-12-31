import type { ComponentType } from "react";
import { TextInput as RNTextInput } from "react-native";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native-css/components/Text";
import { TextInput } from "react-native-css/components/TextInput";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { vars } from "react-native-css/native";

beforeEach(() => {
  registerCSS(`
    .base { flex: 1 }
    .red { color: red }
    .large { font-size: 20px; line-height: 2 }
    .blue { --color: blue }
    .var { color: var(--color) }
    .placeholder::placeholder { color: gray }
    .focus:focus { color: red }
  `);
});

afterEach(() => {
  jest.restoreAllMocks();
});

// An input that remounts loses its focus and any text that isn't controlled
const input = () => {
  const { instance } = screen.UNSAFE_getByType(
    RNTextInput as ComponentType<object>,
  );
  // Without an instance, every comparison below would pass
  if (!instance) throw new Error("The TextInput mock has no instance");
  return instance as unknown;
};

test.each([
  ["a text color", { className: "base" }, { className: "base red" }],
  ["a text color without other classes", {}, { className: "red" }],
  ["a class without variables", {}, { className: "base" }],
  ["a font size", { className: "base" }, { className: "base large" }],
  [
    "a placeholder color",
    { className: "base" },
    { className: "base placeholder" },
  ],
  ["vars()", {}, { style: vars({ "--color": "blue" }) }],
  ["an inline direction", {}, { style: { direction: "rtl" } }],
] as const)(
  "keeps the input when %s is added and removed",
  (_, before, after) => {
    const log = jest.spyOn(console, "log").mockImplementation();

    render(<TextInput {...before} />);
    const first = input();

    for (const props of [after, before, after]) {
      screen.rerender(<TextInput {...props} />);
      // A failing toBe(first) runs Jest out of memory printing the diff
      expect(input() === first).toBe(true);
    }

    // Nothing remounted, so there is nothing to warn about
    expect(log).not.toHaveBeenCalled();
  },
);

test("keeps the input when a focus: text color is added later", () => {
  render(<TextInput testID="input" className="base" />);
  const first = input();

  screen.rerender(<TextInput testID="input" className="base focus" />);
  fireEvent(screen.getByTestId("input"), "focus");
  expect(screen.getByTestId("input")).toHaveStyle({ color: "#f00" });
  fireEvent(screen.getByTestId("input"), "blur");
  expect(input() === first).toBe(true);
});

test("the input and its children still follow inherited variables", () => {
  const tree = (className?: string) => (
    <View className={`will-change-variable ${className ?? ""}`}>
      <TextInput testID="input" className="var">
        <Text testID="child" className="var" />
      </TextInput>
    </View>
  );

  render(tree());
  const first = input();
  screen.rerender(tree("blue"));
  expect(screen.getByTestId("input")).toHaveStyle({ color: "blue" });
  expect(screen.getByTestId("child")).toHaveStyle({ color: "blue" });
  expect(input() === first).toBe(true);
});
