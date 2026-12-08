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
