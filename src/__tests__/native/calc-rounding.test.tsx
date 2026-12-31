import { render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";

test.each([
  ["calc(var(--n) / 7 * 700px)", 100],
  ["calc(var(--n) / 3 * 1000px)", 333.3333],
  ["calc(var(--x) / 1000000 * 1000000)", 6],
  ["calc(var(--p) / 3 * 3)", "10%"],
])("width: %s", (value, width) => {
  registerCSS(`.a { --n: 1; --x: 6px; --p: 10%; width: ${value}; }`, {
    inlineVariables: false,
  });
  render(<View testID={testID} className="a" />);
  expect(screen.getByTestId(testID).props.style).toStrictEqual({ width });
});
