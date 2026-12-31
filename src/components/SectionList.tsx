import { createElement, type ReactElement, type ReactNode } from "react";
import {
  Platform,
  SectionList as RNSectionList,
  type SectionListProps,
} from "react-native";

import {
  useCssElement,
  type StyledConfiguration,
  type StyledProps,
} from "react-native-css";

import { useListParts } from "../utilities/list-parts";
import { copyComponentProperties } from "./copyComponentProperties";

const mapping: StyledConfiguration<typeof RNSectionList> = {
  className: "style",
  ListFooterComponentClassName: "ListFooterComponentStyle",
  ListHeaderComponentClassName: "ListHeaderComponentStyle",
  contentContainerClassName: "contentContainerStyle",
};

// `className` and `contentContainerClassName` are left to the ScrollView
// inside the list. Resolving them here would let a transform undo `inverted`,
// and a new variable reset the list
function useNativeSectionList(
  type: typeof RNSectionList,
  allProps: StyledProps<SectionListProps<any, any>, typeof mapping>, // eslint-disable-line @typescript-eslint/no-explicit-any
): ReactElement {
  return createElement(type, useListParts(allProps));
}

// On web the ScrollView inside may not be ours, and the browser does the rest
const useSectionList: typeof useNativeSectionList =
  Platform.OS === "web"
    ? (type, props) => useCssElement(type, props, mapping)
    : useNativeSectionList;

// `react-native-css/components` re-exports this name over react-native's class,
// so it has to keep working as a type, as in `useRef<SectionList>(null)`
export type SectionList<
  ItemT = any, // eslint-disable-line @typescript-eslint/no-explicit-any
  SectionT = any, // eslint-disable-line @typescript-eslint/no-explicit-any
> = RNSectionList<ItemT, SectionT>;

export const SectionList = copyComponentProperties(RNSectionList, function <
  ItemT,
  SectionT,
>(props: StyledProps<SectionListProps<ItemT, SectionT>, typeof mapping>) {
  return useSectionList(RNSectionList, props);
}) as unknown as typeof RNSectionList &
  (<ItemT, SectionT>(
    props: StyledProps<
      SectionListProps<ItemT, SectionT>,
      StyledConfiguration<typeof RNSectionList>
    >,
  ) => ReactNode);

let virtualizedSectionList: typeof RNSectionList | undefined;

/**
 * Wraps React Native's VirtualizedSectionList, which has the same class names to
 * map. It's passed in, not imported, as react-native-web doesn't export it and
 * some bundlers reject an import of a missing name.
 *
 * @internal
 */
export function wrapVirtualizedSectionList(type: typeof RNSectionList) {
  return (virtualizedSectionList ??= copyComponentProperties(
    type,
    (props: StyledProps<SectionListProps<unknown>, typeof mapping>) =>
      useSectionList(type, props),
  ));
}

export default SectionList;
