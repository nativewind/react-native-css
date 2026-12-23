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
  StyleSheet,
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

interface SlotProps {
  style?: StyleProp<ViewStyle>;
  listStyle?: StyleProp<ViewStyle>;
  listContentStyle?: StyleProp<ViewStyle>;
}
const Slot = (_: SlotProps) => null;
const slotMapping = { className: "style" } as const;
// The style also reads what the list's own classes set, though it's resolved outside the list
const partMapping = {
  listClassName: "listStyle",
  listContentClassName: "listContentStyle",
  className: "style",
} as const;
const partTargets = new Set<string>(Object.values(partMapping));

interface PartStyle {
  className: string | undefined;
  style: StyleProp<ViewStyle>;
}

/** Adds the variables a part's class sets, from inside the list so they extend the list's own */
function PartVariables({
  children,
  ...props
}: PartStyle & { children?: ReactNode }) {
  const element = useCssElement(Slot, props, slotMapping);
  return element.type === Slot
    ? children
    : createElement(
        element.type,
        { value: (element.props as { value: unknown }).value } as object,
        children,
      );
}

/**
 * Resolves the class of a header or footer. Its style goes on the View React
 * Native puts around that part, and the variables it sets go around the part
 * alone. Resolving it on the list would wrap the rows in those variables too
 */
function usePart(
  part: Part,
  className: string | undefined,
  style: StyleProp<ViewStyle>,
  list: Pick<
    StyledProps<SectionListProps<unknown>, typeof mapping>,
    "className" | "contentContainerClassName" | "inverted"
  >,
) {
  const element = useCssElement(
    Slot,
    className
      ? {
          listClassName: list.className,
          listContentClassName: list.contentContainerClassName,
          className,
          style,
        }
      : { style },
    partMapping,
  ) as ReactElement<{ children?: ReactNode }>;
  const slot = (element.type === Slot ? element : element.props.children) as
    | ReactElement<SlotProps>
    | undefined;

  // A transition, container or press handler needs a component of ours
  const needsView =
    slot?.type !== Slot ||
    Object.keys(slot.props).some((k) => !partTargets.has(k)) ||
    // On React Native's View, a transform would replace the one that turns the part the right way up
    (list.inverted &&
      className &&
      StyleSheet.flatten([slot.props.style]).transform !== undefined);

  const content = useMemo(() => {
    if (!part || (!className && !needsView)) return part;
    const child = isValidElement(part) ? part : createElement(part);
    return needsView
      ? createElement(View, { className, style }, child)
      : createElement(PartVariables, { className, style }, child);
  }, [part, needsView, className, style]);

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
    props,
  );
  const [ListFooterComponent, ListFooterComponentStyle] = usePart(
    props.ListFooterComponent,
    ListFooterComponentClassName,
    props.ListFooterComponentStyle,
    props,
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
