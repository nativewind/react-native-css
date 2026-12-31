import type { ReactNode } from "react";
import {
  VirtualizedList as RNVirtualizedList,
  type VirtualizedListProps,
} from "react-native";

import {
  useCssElement,
  type StyledConfiguration,
  type StyledProps,
} from "react-native-css";

import { keepProvider } from "../utilities/keep-provider";
import { hasClassNamePolyfill, useListParts } from "../utilities/list-parts";
import { copyComponentProperties } from "./copyComponentProperties";

const mapping: StyledConfiguration<typeof RNVirtualizedList> = keepProvider({
  className: "style",
  ListFooterComponentClassName: "ListFooterComponentStyle",
  ListHeaderComponentClassName: "ListHeaderComponentStyle",
  contentContainerClassName: "contentContainerStyle",
});

// With the polyfill, the View around the header or footer resolves its class
const polyfillMapping: StyledConfiguration<typeof RNVirtualizedList> =
  keepProvider({
    className: "style",
    contentContainerClassName: "contentContainerStyle",
  });

export const VirtualizedList = copyComponentProperties(
  RNVirtualizedList,
  function <ItemT>(
    props: StyledProps<VirtualizedListProps<ItemT>, typeof mapping>,
  ) {
    const polyfill = hasClassNamePolyfill();
    return useCssElement(
      RNVirtualizedList,
      useListParts(props, polyfill),
      polyfill ? polyfillMapping : mapping,
    );
  },
) as unknown as typeof RNVirtualizedList &
  (<ItemT>(
    props: StyledProps<
      VirtualizedListProps<ItemT>,
      StyledConfiguration<typeof RNVirtualizedList>
    >,
  ) => ReactNode);

export default VirtualizedList;
