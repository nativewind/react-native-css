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

export default SectionList;
