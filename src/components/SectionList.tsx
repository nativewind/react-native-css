import {
  createElement,
  isValidElement,
  useMemo,
  type ComponentType,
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

import { copyComponentProperties } from "./copyComponentProperties";
import { View } from "./View";

const mapping: StyledConfiguration<typeof RNSectionList> = {
  className: "style",
  ListFooterComponentClassName: "ListFooterComponentStyle",
  ListHeaderComponentClassName: "ListHeaderComponentStyle",
  contentContainerClassName: "contentContainerStyle",
};

type Part = ComponentType | ReactElement | null | undefined;

const Slot = (_: { style?: StyleProp<ViewStyle> }) => null;
const slotMapping = { className: "style" } as const;

/**
 * Resolves the class of a header or footer. Its style goes on the View React
 * Native puts around that part, and the variables it sets go around the part
 * alone. Resolving it on the list would wrap the rows in those variables too
 */
function usePart(
  part: Part,
  className: string | undefined,
  style: StyleProp<ViewStyle>,
) {
  const element = useCssElement(
    Slot,
    { className, style },
    slotMapping,
  ) as ReactElement<{ children?: ReactNode; value?: unknown }>;
  const Provider =
    element.type === Slot
      ? undefined
      : (element.type as ComponentType<{ value: unknown }>);
  const slot = (Provider ? element.props.children : element) as
    | ReactElement<{ style?: typeof style }>
    | undefined;
  const value = Provider && element.props.value;

  // A transition, container or press handler needs a component of ours
  const needsView =
    slot?.type !== Slot || Object.keys(slot.props).some((k) => k !== "style");

  const content = useMemo(() => {
    if (!part || (!needsView && !Provider)) return part;
    const child = isValidElement(part) ? part : createElement(part);
    if (needsView) return createElement(View, { className, style }, child);
    return Provider && createElement(Provider, { value }, child);
  }, [part, needsView, Provider, value, className, style]);

  return [content, needsView ? undefined : slot.props.style] as const;
}

// The ScrollView inside the list resolves `className` and
// `contentContainerClassName`. Resolving them here would let a transform undo
// `inverted`, and a new variable reset the list
function useNativeSectionList(
  type: typeof RNSectionList,
  {
    ListHeaderComponentClassName,
    ListFooterComponentClassName,
    ...props
  }: StyledProps<SectionListProps<any, any>, typeof mapping>, // eslint-disable-line @typescript-eslint/no-explicit-any
): ReactElement {
  const [ListHeaderComponent, ListHeaderComponentStyle] = usePart(
    props.ListHeaderComponent,
    ListHeaderComponentClassName,
    props.ListHeaderComponentStyle,
  );
  const [ListFooterComponent, ListFooterComponentStyle] = usePart(
    props.ListFooterComponent,
    ListFooterComponentClassName,
    props.ListFooterComponentStyle,
  );
  return createElement(type, {
    ...props,
    ListHeaderComponent,
    ListHeaderComponentStyle,
    ListFooterComponent,
    ListFooterComponentStyle,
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
