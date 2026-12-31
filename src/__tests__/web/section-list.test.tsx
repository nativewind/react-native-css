import * as React from "react";

import { renderHook } from "@testing-library/react-native";

test("SectionList maps its class names on web, where its ScrollView may not be wrapped", () => {
  jest.isolateModules(() => {
    // The hooks have to come from the React that renders them
    jest.doMock("react", () => React);
    const { Platform } =
      jest.requireActual<typeof import("react-native")>("react-native");
    jest.replaceProperty(Platform, "OS", "web");
    jest.doMock("react-native-css", () =>
      jest.requireActual<object>("../../web/api"),
    );
    const { SectionList } = jest.requireActual<{
      SectionList: (props: object) => { props: Record<string, unknown> };
    }>("../../components/SectionList");

    const { props } = renderHook(() =>
      SectionList({
        sections: [],
        className: "list",
        contentContainerClassName: "content",
        ListHeaderComponentClassName: "header",
        ListHeaderComponentStyle: { flexGrow: 1 },
        ListFooterComponentStyle: { margin: 1 },
      }),
    ).result.current;

    expect([props.style].flat()).toContainEqual({
      $$css: true,
      className: "list",
    });
    expect([props.contentContainerStyle].flat()).toContainEqual({
      $$css: true,
      contentContainerClassName: "content",
    });
    expect(props.ListHeaderComponentStyle).toStrictEqual([
      { flexGrow: 1 },
      { $$css: true, ListHeaderComponentClassName: "header" },
    ]);
    expect(props.ListFooterComponentStyle).toStrictEqual({ margin: 1 });
    expect(props).not.toHaveProperty("className");
    expect(props).not.toHaveProperty("contentContainerClassName");
  });
});
