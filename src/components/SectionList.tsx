import {
  createElement,
  useMemo,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  Platform,
  SectionList as RNSectionList,
  type SectionListProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import {
  useCssElement,
  type StyledConfiguration,
  type StyledProps,
} from "react-native-css";

import { INLINE_RULE_SYMBOL } from "../utilities/inline-rule";
import { copyComponentProperties } from "./copyComponentProperties";

const mapping: StyledConfiguration<typeof RNSectionList> = {
  className: "style",
  ListFooterComponentClassName: "ListFooterComponentStyle",
  ListHeaderComponentClassName: "ListHeaderComponentStyle",
  contentContainerClassName: "contentContainerStyle",
};

/**
 * Passes the class of a header or footer on in its style. React Native gives
 * that style to a View inside the list, which is ours with
 * `globalClassNamePolyfill` and resolves the class there. Resolving it on the
 * list would pass the variables it sets to the rows, and miss the list's own
 */
function usePartStyle(
  style: StyleProp<ViewStyle>,
  className: string | undefined,
  hasClassName: boolean,
): StyleProp<ViewStyle> {
  return useMemo(() => {
    if (!hasClassName) return style;
    // Keeps the variable provider there from the start, as adding it later would remount the part
    const rule = {
      [INLINE_RULE_SYMBOL]: `will-change-variable ${className ?? ""}`.trim(),
    };
    return [rule, style] as StyleProp<ViewStyle>;
  }, [style, className, hasClassName]);
}

// `className` and `contentContainerClassName` are left to the ScrollView
// inside the list. Resolving them here would let a transform undo `inverted`,
// and a new variable reset the list
function useNativeSectionList(
  type: typeof RNSectionList,
  allProps: StyledProps<SectionListProps<any, any>, typeof mapping>, // eslint-disable-line @typescript-eslint/no-explicit-any
): ReactElement {
  const {
    ListHeaderComponentClassName,
    ListFooterComponentClassName,
    ...props
  } = allProps;
  return createElement(type, {
    ...props,
    ListHeaderComponentStyle: usePartStyle(
      props.ListHeaderComponentStyle,
      ListHeaderComponentClassName,
      "ListHeaderComponentClassName" in allProps,
    ),
    ListFooterComponentStyle: usePartStyle(
      props.ListFooterComponentStyle,
      ListFooterComponentClassName,
      "ListFooterComponentClassName" in allProps,
    ),
  });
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
