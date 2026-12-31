import type { ReactNode } from "react";
import { FlatList as RNFlatList, type FlatListProps } from "react-native";

import {
  useCssElement,
  type StyledConfiguration,
  type StyledProps,
} from "react-native-css";

import { keepProvider } from "../utilities/keep-provider";
import { hasClassNamePolyfill, useListParts } from "../utilities/list-parts";
import { copyComponentProperties } from "./copyComponentProperties";

const mapping: StyledConfiguration<typeof RNFlatList> = keepProvider({
  className: "style",
  ListFooterComponentClassName: "ListFooterComponentStyle",
  ListHeaderComponentClassName: "ListHeaderComponentStyle",
  columnWrapperClassName: "columnWrapperStyle",
  contentContainerClassName: "contentContainerStyle",
});

// With the polyfill, the View around the header or footer resolves its class
const polyfillMapping: StyledConfiguration<typeof RNFlatList> = keepProvider({
  className: "style",
  columnWrapperClassName: "columnWrapperStyle",
  contentContainerClassName: "contentContainerStyle",
});

export const FlatList = copyComponentProperties(RNFlatList, function <
  ItemT,
>(props: StyledProps<FlatListProps<ItemT>, typeof mapping>) {
  const polyfill = hasClassNamePolyfill();
  return useCssElement(
    RNFlatList,
    useListParts(props, polyfill),
    polyfill ? polyfillMapping : mapping,
  );
}) as unknown as typeof RNFlatList &
  (<ItemT>(
    props: StyledProps<
      FlatListProps<ItemT>,
      StyledConfiguration<typeof RNFlatList>
    >,
  ) => ReactNode);

export default FlatList;
