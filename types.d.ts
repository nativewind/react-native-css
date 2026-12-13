/* eslint-disable @typescript-eslint/no-unused-vars */
export {};

declare module "@react-native/virtualized-lists" {
  export interface VirtualizedListWithoutRenderItemProps<ItemT> {
    ListFooterComponentClassName?: string | undefined;
    ListHeaderComponentClassName?: string | undefined;
  }
}

declare module "react-native" {
  interface ButtonProps {
    className?: string | undefined;
  }
  interface ScrollViewProps {
    contentContainerClassName?: string | undefined;
  }
  interface FlatListProps<ItemT> {
    columnWrapperClassName?: string | undefined;
    ListFooterComponentClassName?: string | undefined;
    ListHeaderComponentClassName?: string | undefined;
  }
  interface ImageBackgroundProps {
    imageClassName?: string | undefined;
  }
  interface ImagePropsBase {
    className?: string | undefined;
  }
  interface ViewProps {
    className?: string | undefined;
  }
  interface TextProps {
    className?: string | undefined;
  }
  interface SwitchProps {
    className?: string | undefined;
  }
  interface TouchableWithoutFeedbackProps {
    className?: string | undefined;
  }
  interface KeyboardAvoidingViewProps {
    contentContainerClassName?: string | undefined;
  }
}

declare module "react-native-svg" {
  interface CommonPathProps {
    className?: string | undefined;
  }
}
