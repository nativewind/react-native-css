import { DeviceEventEmitter } from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { colorScheme } from "react-native-css/runtime";

// A device whose system scheme is dark
jest.mock("react-native/Libraries/Utilities/NativeAppearance", () => ({
  __esModule: true,
  default: {
    addListener: () => undefined,
    removeListeners: () => undefined,
    getColorScheme: () => "dark",
    setColorScheme: () => undefined,
  },
}));

test("set(null) follows the system scheme", () => {
  registerCSS(`
.my-class { color: blue; }
@media (prefers-color-scheme: dark) {
  .my-class { color: red; }
}`);
  render(<View testID={testID} className="my-class" />);
  const component = screen.getByTestId(testID);

  act(() => {
    colorScheme.set("light");
  });
  expect(component.props.style).toStrictEqual({ color: "#00f" });

  act(() => {
    colorScheme.set(null);
  });
  expect(colorScheme.get()).toBe("dark");
  expect(component.props.style).toStrictEqual({ color: "#f00" });

  // and keeps following it
  act(() => {
    DeviceEventEmitter.emit("appearanceChanged", { colorScheme: "light" });
  });
  expect(component.props.style).toStrictEqual({ color: "#00f" });
});
