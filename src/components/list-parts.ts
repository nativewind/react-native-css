import { useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import { INLINE_RULE_SYMBOL } from "../utilities/inline-rule";

/** Whether React Native's own lists render our View, which is only known on native, once a stylesheet has loaded */
export function hasClassNamePolyfill(): boolean {
  return (
    globalThis.__react_native_css_style_collection?.classNamePolyfill === true
  );
}

/**
 * Passes the class of a header or footer on in its style. React Native gives
 * that style to a View inside the list, which is ours with
 * `globalClassNamePolyfill` and resolves the class there. Resolving it on the
 * list would pass the variables it sets to the rows, and miss the list's own
 */
function usePartStyle(
  style: StyleProp<ViewStyle>,
  className: string | undefined,
  hasPart: boolean,
): StyleProp<ViewStyle> {
  return useMemo(() => {
    if (!hasPart) return style;
    // Keeps the variable provider there from the start, even without a class, as adding it later would remount the part
    const rule = {
      [INLINE_RULE_SYMBOL]: `will-change-variable ${className ?? ""}`.trim(),
    };
    return [rule, style] as StyleProp<ViewStyle>;
  }, [style, className, hasPart]);
}

interface PartProps {
  ListHeaderComponent?: unknown;
  ListHeaderComponentStyle?: StyleProp<ViewStyle>;
  ListHeaderComponentClassName?: string | undefined;
  ListFooterComponent?: unknown;
  ListFooterComponentStyle?: StyleProp<ViewStyle>;
  ListFooterComponentClassName?: string | undefined;
}

/** Moves a list's header and footer classes into their styles, unless `enabled` is false */
export function useListParts<P extends object>(allProps: P, enabled = true): P {
  const props: PartProps = allProps;
  const hasHeader = enabled && Boolean(props.ListHeaderComponent);
  const hasFooter = enabled && Boolean(props.ListFooterComponent);
  const ListHeaderComponentStyle = usePartStyle(
    props.ListHeaderComponentStyle,
    props.ListHeaderComponentClassName,
    hasHeader,
  );
  const ListFooterComponentStyle = usePartStyle(
    props.ListFooterComponentStyle,
    props.ListFooterComponentClassName,
    hasFooter,
  );
  if (!hasHeader && !hasFooter) return allProps;
  return {
    ...allProps,
    ListHeaderComponentStyle,
    ListHeaderComponentClassName: undefined,
    ListFooterComponentStyle,
    ListFooterComponentClassName: undefined,
  };
}
