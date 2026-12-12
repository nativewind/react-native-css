import { StyleSheet, View } from "react-native";

import { render, screen } from "@testing-library/react-native";
import { VariableContextProvider } from "react-native-css";
import {
  SafeAreaProvider,
  SafeAreaView,
} from "react-native-css/components/react-native-safe-area-context";
import { View as CssView } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { SafeAreaView as OriginalSafeAreaView } from "react-native-safe-area-context";

// https://github.com/nativewind/react-native-css/issues/386
describe("SafeAreaView from the safe-area-context shim", () => {
  test("applies className as style", () => {
    registerCSS(`.screen { flex: 1; background-color: red; }`);

    render(<SafeAreaView testID="subject" className="screen" />);

    const subject = screen.getByTestId("subject");
    expect(StyleSheet.flatten(subject.props.style)).toStrictEqual({
      flexBasis: "0%",
      flexGrow: 1,
      flexShrink: 1,
      backgroundColor: "#f00",
    });
  });

  test("keeps its own props and an inline style next to className", () => {
    registerCSS(`.screen { flex: 1; }`);

    render(
      <>
        <SafeAreaView
          testID="shim"
          className="screen"
          edges={["top", "bottom"]}
          style={{ opacity: 0.5 }}
        />
        <OriginalSafeAreaView
          testID="original"
          edges={["top", "bottom"]}
          style={{ opacity: 0.5 }}
        />
      </>,
    );

    const shim = screen.getByTestId("shim");
    const original = screen.getByTestId("original");

    expect(StyleSheet.flatten(shim.props.style)).toStrictEqual({
      flexBasis: "0%",
      flexGrow: 1,
      flexShrink: 1,
      opacity: 0.5,
    });
    // Its own props reach the native component exactly as they do without the shim
    expect(shim.props.edges).toBeDefined();
    expect(shim.props.edges).toStrictEqual(original.props.edges);
  });

  test("renders without a className", () => {
    render(<SafeAreaView testID="subject" />);

    expect(screen.getByTestId("subject")).toBeTruthy();
  });
});

describe("SafeAreaProvider", () => {
  const metrics = {
    frame: { x: 0, y: 0, width: 320, height: 640 },
    insets: { top: 44, left: 0, right: 0, bottom: 34 },
  };

  test("ancestor variables still reach through SafeAreaProvider", () => {
    registerCSS(
      `
      .theme { --accent: #654321; }
      .child {
        color: var(--brand);
        background-color: var(--accent);
        padding-top: var(--react-native-css-safe-area-inset-top);
        padding-bottom: var(--react-native-css-safe-area-inset-bottom);
      }
    `,
      { inlineVariables: false },
    );

    render(
      <VariableContextProvider value={{ "--brand": "#123456" }}>
        <CssView className="theme">
          <SafeAreaProvider initialMetrics={metrics}>
            <View>
              <CssView testID="child" className="child" />
            </View>
          </SafeAreaProvider>
        </CssView>
      </VariableContextProvider>,
    );

    expect(screen.getByTestId("child").props.style).toStrictEqual({
      color: "#123456",
      backgroundColor: "#654321",
      paddingTop: 44,
      paddingBottom: 34,
    });
  });

  test("ancestor variable updates reach through a mounted SafeAreaProvider", () => {
    registerCSS(
      `
      .theme { --accent: #654321; }
      .theme-alt { --accent: #abcdef; }
      .child {
        color: var(--brand);
        background-color: var(--accent);
        padding-top: var(--react-native-css-safe-area-inset-top);
        padding-bottom: var(--react-native-css-safe-area-inset-bottom);
      }
    `,
      { inlineVariables: false },
    );

    function Tree({ brand, theme }: { brand: string; theme: string }) {
      return (
        <VariableContextProvider value={{ "--brand": brand }}>
          <CssView className={theme}>
            <SafeAreaProvider initialMetrics={metrics}>
              <View>
                <CssView testID="child" className="child" />
              </View>
            </SafeAreaProvider>
          </CssView>
        </VariableContextProvider>
      );
    }

    render(<Tree brand="#123456" theme="theme" />);

    expect(screen.getByTestId("child").props.style).toStrictEqual({
      color: "#123456",
      backgroundColor: "#654321",
      paddingTop: 44,
      paddingBottom: 34,
    });

    // Same tree shape, so SafeAreaProvider stays mounted and its insets are unchanged
    screen.rerender(<Tree brand="#fedcba" theme="theme-alt" />);

    expect(screen.getByTestId("child").props.style).toStrictEqual({
      color: "#fedcba",
      backgroundColor: "#abcdef",
      paddingTop: 44,
      paddingBottom: 34,
    });
  });
});
