import { memo } from "react";

import { fireEvent, render, screen } from "@testing-library/react-native";
import { View } from "react-native-css/components/View";
import { registerCSS } from "react-native-css/jest";
import { StyleCollection } from "react-native-css/native";

const parentID = "parent";
const childID = "child";

test("Unnamed containers", () => {
  registerCSS(`
    :root, :host {
      --color-white: #fff;
    }
    .\\@container {
      container-type: inline-size;
    }
    .\\@sm\\:text-white {
      @container (width >= 24rem) {
        color: var(--color-white);
      }
    }
  `);

  render(
    <View testID={parentID} className="@container">
      <View testID={childID} className="@sm:text-white" />
    </View>,
  );

  const parent = screen.getByTestId(parentID);
  const child = screen.getByTestId(childID);

  expect(child).not.toHaveStyle({ color: "#fff" });

  // Jest does not fire layout events, so we need to manually
  fireEvent(parent, "layout", {
    nativeEvent: {
      layout: {
        width: 500,
        height: 200,
      },
    },
  });

  expect(child).toHaveStyle({ color: "#fff" });
});

test("container query width", () => {
  registerCSS(`
      .container {
        container-name: my-container;
        width: 200px;
      }

      .child {
        color: red;
      }

      @container (width > 400px) {
        .child {
          color: blue;
        }
      }
    `);

  render(
    <View testID={parentID} className="container">
      <View testID={childID} className="child" />
    </View>,
  );

  const parent = screen.getByTestId(parentID);
  const child = screen.getByTestId(childID);

  expect(parent.props.style).toStrictEqual({
    width: 200,
  });

  expect(child.props.style).toStrictEqual({
    color: "#f00",
  });

  fireEvent(parent, "layout", {
    nativeEvent: {
      layout: {
        width: 200,
        height: 200,
      },
    },
  });

  expect(child.props.style).toStrictEqual({
    color: "#f00",
  });

  screen.rerender(
    <View testID={parentID} className="container" style={{ width: 500 }}>
      <View testID={childID} className="child" />
    </View>,
  );

  fireEvent(parent, "layout", {
    nativeEvent: {
      layout: {
        width: 500,
        height: 200,
      },
    },
  });

  expect(parent.props.style).toStrictEqual({ width: 500 });

  expect(child.props.style).toStrictEqual({
    color: "#00f",
  });
});

test("name-only container query matches an ancestor container of that name", () => {
  registerCSS(`
    .card { container-name: card; }
    .other { container-name: other; }
    .plain { color: blue; }
  `);

  // Compiled shape for `@container card { .child { color: red; } }` on lightningcss >= 1.31.0
  StyleCollection.inject({
    s: [
      [
        "child",
        [
          {
            cq: [{ n: "c:card" }],
            d: [{ color: "#f00" }],
            s: [4, 1],
          },
        ],
      ],
    ],
  });

  render(
    <>
      <View className="card">
        <View testID="in-card" className="child" />
      </View>
      <View className="other">
        <View testID="in-other" className="child" />
      </View>
      <View testID="bare" className="child" />
      <View testID="plain" className="plain" />
    </>,
  );

  expect(screen.getByTestId("in-card")).toHaveStyle({ color: "#f00" });
  expect(screen.getByTestId("in-other")).toHaveStyle(undefined);
  expect(screen.getByTestId("bare")).toHaveStyle(undefined);
  expect(screen.getByTestId("plain")).toHaveStyle({ color: "#00f" });
});

const containerNameCSS = `
  .x { container-name: x; }
  .keep { container-name: keep; }
  .mid { container-name: m; }
  .leaf { color: black; }
  @container x (min-width: 0px) { .leaf { color: red; } }
`;

// Memoized, so a change can only reach it through context
const Middle = memo(({ className }: { className: string }) => (
  <View className={className}>
    <View testID={childID} className="leaf" />
  </View>
));

function NestedContainers({ className }: { className: string }) {
  return (
    <View className={className}>
      <Middle className="mid" />
    </View>
  );
}

test("a name an ancestor gains reaches below another container", () => {
  registerCSS(containerNameCSS);

  render(<NestedContainers className="keep" />);
  const child = screen.getByTestId(childID);
  expect(child).toHaveStyle({ color: "#000" });

  screen.rerender(<NestedContainers className="keep x" />);
  expect(child).toHaveStyle({ color: "#f00" });
});

test("a name an ancestor loses is gone below another container", () => {
  registerCSS(containerNameCSS);

  render(<NestedContainers className="keep x" />);
  const child = screen.getByTestId(childID);
  expect(child).toHaveStyle({ color: "#f00" });

  screen.rerender(<NestedContainers className="keep" />);
  expect(child).toHaveStyle({ color: "#000" });
});

test("a name the nearest ancestor loses comes from the one above it", () => {
  registerCSS(`
    .x { container-name: x; }
    .keep { container-name: keep; }
    .mid { container-name: m; }
    .leaf { color: black; }
    @container x (width > 400px) { .leaf { color: red; } }
  `);
  const tree = (className: string) => (
    <View testID="grandparent" className="x">
      <View testID={parentID} className={className}>
        <Middle className="mid" />
      </View>
    </View>
  );
  const layout = (testID: string, width: number) => {
    fireEvent(screen.getByTestId(testID), "layout", {
      nativeEvent: { layout: { width, height: 200 } },
    });
  };

  render(tree("keep x"));
  layout("grandparent", 500);
  layout(parentID, 100);
  const child = screen.getByTestId(childID);
  expect(child).toHaveStyle({ color: "#000" });

  screen.rerender(tree("keep"));
  expect(child).toHaveStyle({ color: "#f00" });
});

test("a container whose own rule doesn't match passes on what it inherits", () => {
  registerCSS(`
    ${containerNameCSS}
    @media (width > 100000px) { .never { container-name: never; } }
  `);
  const tree = (className: string) => (
    <View className={className}>
      <Middle className="never" />
    </View>
  );

  render(tree("keep"));
  const child = screen.getByTestId(childID);
  expect(child).toHaveStyle({ color: "#000" });

  screen.rerender(tree("keep x"));
  expect(child).toHaveStyle({ color: "#f00" });

  screen.rerender(tree("keep"));
  expect(child).toHaveStyle({ color: "#000" });
});

test("an own container name still wins over one an ancestor gains", () => {
  registerCSS(`
    .x { container-name: x; }
    .keep { container-name: keep; }
    .leaf { color: black; }
    @container x (width > 400px) { .leaf { color: red; } }
  `);

  const tree = (className: string) => (
    <View testID={parentID} className={className}>
      <View testID="middle" className="x">
        <View testID={childID} className="leaf" />
      </View>
    </View>
  );
  const layout = (testID: string, width: number) => {
    fireEvent(screen.getByTestId(testID), "layout", {
      nativeEvent: { layout: { width, height: 200 } },
    });
  };

  render(tree("keep"));
  screen.rerender(tree("keep x"));
  layout(parentID, 500);
  layout("middle", 100);
  const child = screen.getByTestId(childID);
  expect(child).toHaveStyle({ color: "#000" });

  layout("middle", 500);
  expect(child).toHaveStyle({ color: "#f00" });
});
