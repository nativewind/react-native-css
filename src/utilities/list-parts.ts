import { useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import { INLINE_RULE_SYMBOL } from "./inline-rule";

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
  const headerClass = props.ListHeaderComponentClassName;
  const footerClass = props.ListFooterComponentClassName;
  const hasHeader = enabled && Boolean(props.ListHeaderComponent);
  const hasFooter = enabled && Boolean(props.ListFooterComponent);
  const headerStyle = usePartStyle(
    props.ListHeaderComponentStyle,
    headerClass,
    hasHeader,
  );
  const footerStyle = usePartStyle(
    props.ListFooterComponentStyle,
    footerClass,
    hasFooter,
  );
  // By key, as an empty class still has to come off
  const hasClass =
    "ListHeaderComponentClassName" in props ||
    "ListFooterComponentClassName" in props;
  if (!enabled || !(hasHeader || hasFooter || hasClass)) {
    return allProps;
  }

  const result: PartProps = { ...props };
  if (hasHeader) result.ListHeaderComponentStyle = headerStyle;
  if (hasFooter) result.ListFooterComponentStyle = footerStyle;
  // Without a header or footer too, or React Native passes them on to its native view
  delete result.ListHeaderComponentClassName;
  delete result.ListFooterComponentClassName;
  return result as P;
}
