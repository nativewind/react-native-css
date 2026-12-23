import type { ReactNode } from "react";
import {
  SectionList as RNSectionList,
  type SectionListProps,
} from "react-native";

import {
  useCssElement,
  type StyledConfiguration,
  type StyledProps,
} from "react-native-css";

import { copyComponentProperties } from "./copyComponentProperties";

// The ScrollView inside the list is our wrapper, and resolves className and
// contentContainerClassName itself
const mapping: StyledConfiguration<typeof RNSectionList> = {
  ListFooterComponentClassName: "ListFooterComponentStyle",
  ListHeaderComponentClassName: "ListHeaderComponentStyle",
};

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
  return useCssElement(RNSectionList, props, mapping);
}) as unknown as typeof RNSectionList &
  (<ItemT, SectionT>(
    props: StyledProps<
      SectionListProps<ItemT, SectionT>,
      StyledConfiguration<typeof RNSectionList>
    >,
  ) => ReactNode);

let virtualizedSectionList: typeof RNSectionList | undefined;

/**
 * Wraps React Native's VirtualizedSectionList, which takes the same props. It's
 * passed in, not imported, as react-native-web doesn't export it and some
 * bundlers reject an import of a missing name.
 */
export function wrapVirtualizedSectionList(
  type: typeof RNSectionList | undefined,
) {
  if (!type) return undefined;
  return (virtualizedSectionList ??= copyComponentProperties(
    type,
    (props: StyledProps<SectionListProps<unknown>, typeof mapping>) =>
      useCssElement(type, props, mapping),
  ));
}

export default SectionList;
