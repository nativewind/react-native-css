import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS, testID } from "react-native-css/jest";
import { vars } from "react-native-css/runtime";

import { dimensions } from "../../native/reactivity";

function styleFor(className: string): unknown {
  render(<View testID={testID} className={className} />);
  return screen.getByTestId(testID).props.style;
}

describe("issue #536: :root font-size with non-px absolute units and selector lists", () => {
  test.each([
    ["12pt", 16],
    ["1pc", 16],
    ["0.25in", 24],
    ["2.54cm", 96],
    ["10mm", 37.7953],
    ["4Q", 3.7795],
  ] as const)(
    ":root { font-size: %s } renders 1rem as %d",
    (size, expected) => {
      registerCSS(`
      :root { font-size: ${size}; }
      .subject { font-size: 1rem; }
    `);

      expect(styleFor("subject")).toStrictEqual({ fontSize: expected });
    },
  );

  test(":root, :host { font-size: 12pt } applies to direct rem and Tailwind v4 var() utilities", () => {
    registerCSS(`
      @layer theme {
        :root, :host {
          font-size: 12pt;
          --spacing: 0.25rem;
          --text-base: 1rem;
        }
      }
      .subject {
        font-size: var(--text-base);
        padding: calc(var(--spacing) * 4);
      }
    `);

    expect(styleFor("subject")).toStrictEqual({ fontSize: 16, padding: 16 });
  });

  test("multiple :root rules follow cascade order (last wins)", () => {
    registerCSS(`
      :root { font-size: 12pt; }
      :root { font-size: 15pt; }
      .subject { font-size: 1rem; }
    `);

    expect(styleFor("subject")).toStrictEqual({ fontSize: 20 });
  });

  test(":root { font-size: 12pt } works with inlineRem: false", () => {
    registerCSS(
      `
      :root { font-size: 12pt; }
      .subject { font-size: 1rem; }
    `,
      { inlineRem: false },
    );

    expect(styleFor("subject")).toStrictEqual({ fontSize: 16 });
  });

  test("explicit inlineRem number overrides :root { font-size: 12pt }", () => {
    registerCSS(
      `
      :root { font-size: 12pt; }
      .subject { font-size: 1rem; }
    `,
      { inlineRem: 10 },
    );

    expect(styleFor("subject")).toStrictEqual({ fontSize: 10 });
  });
});

describe("issue #524: :root { font-size: var(...) } and runtime rem", () => {
  test.each([true, false])(
    ":root { --size: 16px; font-size: var(--size); } resolves 1rem to 16 (inlineVariables: %s)",
    (inlineVariables) => {
      registerCSS(
        `
        :root {
          --size: 16px;
          font-size: var(--size);
        }
        .a {
          font-size: 1rem;
        }
      `,
        inlineVariables ? {} : { inlineVariables: false },
      );

      expect(styleFor("a")).toStrictEqual({ fontSize: 16 });
    },
  );

  test.each([true, false])(
    ":root { --size: 12pt; font-size: var(--size); } resolves 1rem to 16 (inlineVariables: %s)",
    (inlineVariables) => {
      registerCSS(
        `
        :root {
          --size: 12pt;
          font-size: var(--size);
        }
        .a {
          font-size: 1rem;
        }
      `,
        inlineVariables ? {} : { inlineVariables: false },
      );

      expect(styleFor("a")).toStrictEqual({ fontSize: 16 });
    },
  );

  test.each([true, false])(
    "chained root variables and Tailwind v4 calc(var(--spacing) * 4) resolve via :root font-size (inlineVariables: %s)",
    (inlineVariables) => {
      registerCSS(
        `
        :root, :host {
          --base: 12pt;
          --size: var(--base);
          font-size: var(--size);
          --spacing: 0.25rem;
        }
        .p-4 {
          padding: calc(var(--spacing) * 4);
        }
      `,
        inlineVariables ? {} : { inlineVariables: false },
      );

      expect(styleFor("p-4")).toStrictEqual({ padding: 16 });
    },
  );

  test("vars() on an ancestor overrides --size for rem and updates reactively", () => {
    registerCSS(
      `
      :root {
        --size: 16px;
        font-size: var(--size);
      }
      .box {
        padding: 1rem;
      }
    `,
      { inlineVariables: false },
    );

    render(
      <>
        <View testID="default" className="box" />
        <View style={vars({ "--size": 20 })}>
          <View testID="override" className="box" />
        </View>
      </>,
    );

    expect(screen.getByTestId("default").props.style).toStrictEqual({
      padding: 16,
    });
    expect(screen.getByTestId("override").props.style).toStrictEqual({
      padding: 20,
    });

    screen.rerender(
      <>
        <View testID="default" className="box" />
        <View style={vars({ "--size": 24 })}>
          <View testID="override" className="box" />
        </View>
      </>,
    );

    expect(screen.getByTestId("default").props.style).toStrictEqual({
      padding: 16,
    });
    expect(screen.getByTestId("override").props.style).toStrictEqual({
      padding: 24,
    });
  });

  test("undeclared :root var() with fallback uses fallback by default and vars() when provided", () => {
    registerCSS(`
      :root {
        font-size: var(--root-size, 16px);
      }
      .box {
        padding: 1rem;
      }
    `);

    render(
      <>
        <View testID="fallback" className="box" />
        <View style={vars({ "--root-size": "22px" })}>
          <View testID="provided" className="box" />
        </View>
      </>,
    );

    expect(screen.getByTestId("fallback").props.style).toStrictEqual({
      padding: 16,
    });
    expect(screen.getByTestId("provided").props.style).toStrictEqual({
      padding: 22,
    });
  });

  test("undeclared :root var() without fallback falls back to default 14", () => {
    registerCSS(`
      :root {
        font-size: var(--missing-root-size);
      }
      .box {
        font-size: 1rem;
      }
    `);

    expect(styleFor("box")).toStrictEqual({ fontSize: 14 });
  });

  test("@property inherits: false on :root --size still feeds rem", () => {
    registerCSS(`
      @property --size {
        syntax: "<length>";
        inherits: false;
        initial-value: 10px;
      }
      :root {
        --size: 16px;
        font-size: var(--size);
      }
      .a {
        font-size: 1rem;
      }
    `);

    expect(styleFor("a")).toStrictEqual({ fontSize: 16 });
  });

  test("em and unitless line-height follow dynamic :root font-size", () => {
    registerCSS(
      `
      :root {
        --size: 16px;
        font-size: var(--size);
      }
      .a {
        padding: 2em;
        line-height: 1.5;
      }
    `,
      { inlineVariables: false },
    );

    expect(styleFor("a")).toStrictEqual({ padding: 32, lineHeight: 24 });
  });
});

describe("@media and @container with dynamic :root font-size", () => {
  test("@media :root font-size updates rem reactively on viewport resize", () => {
    act(() => {
      dimensions.set({ ...dimensions.get(), width: 375 });
    });

    registerCSS(`
      :root { font-size: 16px; }
      @media (min-width: 768px) {
        :root { font-size: 20px; }
      }
      .a { font-size: 1rem; }
    `);

    render(<View testID={testID} className="a" />);
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 16,
    });

    act(() => {
      dimensions.set({ ...dimensions.get(), width: 800 });
    });
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 20,
    });

    act(() => {
      dimensions.set({ ...dimensions.get(), width: 375 });
    });
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 16,
    });
  });

  test("conditional-only @media :root falls back to 14 when inactive and switches when active", () => {
    act(() => {
      dimensions.set({ ...dimensions.get(), width: 375 });
    });

    registerCSS(`
      @media (min-width: 768px) {
        :root { font-size: 20px; }
      }
      .a { font-size: 1rem; }
    `);

    render(<View testID={testID} className="a" />);
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 14,
    });

    act(() => {
      dimensions.set({ ...dimensions.get(), width: 800 });
    });
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 20,
    });
  });

  test("@media overriding a root variable updates rem reactively", () => {
    act(() => {
      dimensions.set({ ...dimensions.get(), width: 375 });
    });

    registerCSS(`
      :root {
        --size: 16px;
        font-size: var(--size);
      }
      @media (min-width: 768px) {
        :root { --size: 20px; }
      }
      .a { font-size: 1rem; }
    `);

    render(<View testID={testID} className="a" />);
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 16,
    });

    act(() => {
      dimensions.set({ ...dimensions.get(), width: 800 });
    });
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 20,
    });
  });

  test("@media (min-width: 40rem) and @container (width >= 24rem) work when rem is dynamic", () => {
    act(() => {
      dimensions.set({ ...dimensions.get(), width: 639 });
    });

    registerCSS(
      `
      :root {
        --size: 16px;
        font-size: var(--size);
      }
      @media (min-width: 40rem) {
        .media-target { width: 1rem; }
      }
      .box { container-type: inline-size; }
      @container (width >= 24rem) {
        .container-target { height: 1rem; }
      }
    `,
      { inlineVariables: false },
    );

    render(
      <>
        <View testID="media" className="media-target" />
        <View testID="box" className="box">
          <View testID="container" className="container-target" />
        </View>
      </>,
    );

    expect(screen.getByTestId("media").props.style).toBeUndefined();
    expect(screen.getByTestId("container").props.style).toBeUndefined();

    act(() => {
      dimensions.set({ ...dimensions.get(), width: 640 });
    });
    expect(screen.getByTestId("media").props.style).toStrictEqual({
      width: 16,
    });

    fireEvent(screen.getByTestId("box"), "layout", {
      nativeEvent: { layout: { width: 383, height: 100 } },
    });
    expect(screen.getByTestId("container").props.style).toBeUndefined();

    fireEvent(screen.getByTestId("box"), "layout", {
      nativeEvent: { layout: { width: 384, height: 100 } },
    });
    expect(screen.getByTestId("container").props.style).toStrictEqual({
      height: 16,
    });
  });

  test("self-referential @media (min-width: 40rem) on :root uses initial 14px without recursing", () => {
    act(() => {
      dimensions.set({ ...dimensions.get(), width: 559 });
    });

    registerCSS(`
      @media (min-width: 40rem) {
        :root { font-size: 20px; }
      }
      .a { font-size: 1rem; }
    `);

    render(<View testID={testID} className="a" />);
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 14,
    });

    act(() => {
      dimensions.set({ ...dimensions.get(), width: 560 });
    });
    expect(screen.getByTestId(testID).props.style).toStrictEqual({
      fontSize: 20,
    });
  });
});
