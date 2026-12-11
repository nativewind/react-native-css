// The jest reset in react-native-css/jest clears the scheme before every test, so this file stays clear of it, as an app's first render is
import { DeviceEventEmitter } from "react-native";

import { act, render, screen } from "@testing-library/react-native";
import { compile } from "react-native-css/compiler";
import { View } from "react-native-css/components/View";
import { StyleCollection } from "react-native-css/native";
import { colorScheme } from "react-native-css/runtime";

// A device that is already dark when the app launches, and sends no event for it
jest.mock("react-native/Libraries/Utilities/NativeAppearance", () => ({
  __esModule: true,
  default: {
    addListener: () => undefined,
    removeListeners: () => undefined,
    getColorScheme: () => "dark",
    setColorScheme: () => undefined,
  },
}));

test("the first render takes the scheme the device reports at launch", () => {
  StyleCollection.inject(
    compile(`
.my-class { color: blue; }
@media (prefers-color-scheme: dark) {
  .my-class { color: red; }
}`).stylesheet(),
  );

  render(<View testID="launch" className="my-class" />);
  const component = screen.getByTestId("launch");

  expect(colorScheme.get()).toBe("dark");
  expect(component.props.style).toStrictEqual({ color: "#f00" });

  act(() => {
    DeviceEventEmitter.emit("appearanceChanged", { colorScheme: "light" });
  });

  expect(component.props.style).toStrictEqual({ color: "#00f" });
});
