import { join } from "node:path";

import ts from "typescript";

const root = join(__dirname, "../../..").replaceAll("\\", "/");
const fixtureName = `${root}/src/__tests__/types/styled-writable.fixture.tsx`;

function checkFixture(source: string, extraOptions: ts.CompilerOptions = {}) {
  const { config } = ts.readConfigFile(`${root}/tsconfig.json`, (path) =>
    ts.sys.readFile(path),
  );
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const compilerOptions: ts.CompilerOptions = { ...options, ...extraOptions };

  const host = ts.createCompilerHost(compilerOptions, true);
  // Deliberately omit types.d.ts so react-native's Image does not already
  // have a mutable `className` prop from global module augmentation.
  const program = ts.createProgram([fixtureName], compilerOptions, {
    ...host,
    fileExists: (name) => name === fixtureName || host.fileExists(name),
    getSourceFile: (name, languageVersion, ...rest) =>
      name === fixtureName
        ? ts.createSourceFile(name, source, languageVersion, true)
        : host.getSourceFile(name, languageVersion, ...rest),
  });

  return ts
    .getPreEmitDiagnostics(program, program.getSourceFile(fixtureName))
    .map(({ file, start = 0, messageText }) => {
      const line = file?.getLineAndCharacterOfPosition(start).line ?? -1;
      const message = ts.flattenDiagnosticMessageText(messageText, "\n");
      return `${line + 1}: ${message.split("\n")[0]}`;
    });
}

const writableFixture = `
import type { ComponentProps } from "react";
import {
  Image,
  ScrollView,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  styled,
  type StyledConfiguration,
  type StyledProps,
  type StyledReactElement,
} from "react-native-css";
import { styled as nativeStyled } from "react-native-css/native";
import { styled as webStyled } from "react-native-css/web";

interface CustomBoxProps {
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  tintColor?: string;
  imageStyle?: StyleProp<ImageStyle>;
}

function CustomBox(_props: CustomBoxProps) {
  return null;
}

// 1. Issue #565 repro: styled(Image, { className: "style" })
const StyledImage = styled(Image, { className: "style" });
const NativeStyledImage = nativeStyled(Image, { className: "style" });
const WebStyledImage = webStyled(Image, { className: "style" });

export function mutateStyledImage(props: ComponentProps<typeof StyledImage>) {
  const next: ComponentProps<typeof StyledImage> = { ...props };
  next.className = "w-full";
  next.className = undefined;
  return next;
}

export function mutateNativeStyledImage(
  props: ComponentProps<typeof NativeStyledImage>,
) {
  const next: ComponentProps<typeof NativeStyledImage> = { ...props };
  next.className = "w-full";
  return next;
}

export function mutateWebStyledImage(
  props: ComponentProps<typeof WebStyledImage>,
) {
  const next: ComponentProps<typeof WebStyledImage> = { ...props };
  next.className = "w-full";
  return next;
}

// 2. Custom mapped class props (string, object config, boolean true, as const)
const StyledScrollView = styled(ScrollView, {
  contentContainerClassName: "contentContainerStyle",
});

export function mutateScrollViewProps(
  props: ComponentProps<typeof StyledScrollView>,
) {
  const next: ComponentProps<typeof StyledScrollView> = { ...props };
  next.contentContainerClassName = "p-4";
  next.contentContainerClassName = undefined;
  return next;
}

const StyledObjectConfig = styled(CustomBox, {
  className: { target: "style" },
  tintClassName: {
    target: false,
    nativeStyleMapping: { color: "tintColor" },
  },
  passthroughClassName: true,
});

export function mutateObjectConfigProps(
  props: ComponentProps<typeof StyledObjectConfig>,
) {
  const next: ComponentProps<typeof StyledObjectConfig> = { ...props };
  next.className = "bg-red-500";
  next.tintClassName = "text-blue-500";
  next.passthroughClassName = "p-2";
  return next;
}

const constMapping = {
  className: "style",
  contentClassName: { target: "contentStyle" },
} as const satisfies StyledConfiguration<typeof CustomBox>;

const StyledFromConst = styled(CustomBox, constMapping);

export function mutateConstMappingProps(
  props: ComponentProps<typeof StyledFromConst>,
) {
  const next: ComponentProps<typeof StyledFromConst> = { ...props };
  next.className = "p-4";
  next.contentClassName = "gap-2";
  return next;
}

// 3. StyledProps and StyledReactElement with readonly/const mappings
export function mutateStyledProps(
  props: StyledProps<CustomBoxProps, typeof constMapping>,
) {
  const next: StyledProps<CustomBoxProps, typeof constMapping> = { ...props };
  next.className = "p-4";
  next.contentClassName = "gap-2";
  return next;
}

export function mutateStyledReactElement(
  el: StyledReactElement<typeof CustomBox, typeof constMapping>,
) {
  const next: StyledReactElement<
    typeof CustomBox,
    typeof constMapping
  >["props"] = { ...el.props };
  next.className = "p-4";
  next.contentClassName = "gap-2";
  return next;
}

// 4. Unmapped styled(View) remains writable
const StyledView = styled(View);

export function mutateUnmappedView(props: ComponentProps<typeof StyledView>) {
  const next: ComponentProps<typeof StyledView> = { ...props };
  next.className = "flex-1";
  next.className = undefined;
  return next;
}

// 5. false / undefined mapping entries remain omitted (never)
const StyledWithDisabled = styled(CustomBox, {
  className: "style",
  disabledClassName: false,
});

export function checkDisabledOmitted(
  props: ComponentProps<typeof StyledWithDisabled>,
) {
  const next: ComponentProps<typeof StyledWithDisabled> = { ...props };
  next.className = "p-4";
  // @ts-expect-error false mapping entries must not add a prop
  next.disabledClassName = "nope";
  return next;
}

const disabledConstMapping = {
  className: "style",
  disabledClassName: false,
} as const satisfies StyledConfiguration<typeof CustomBox>;

type OptionalUndefinedMapping = {
  readonly className: "style";
  readonly disabledClassName: false;
  readonly optionalClassName?: "contentStyle";
};

export function checkStyledPropsOmitted(
  props: StyledProps<CustomBoxProps, typeof disabledConstMapping>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  optProps: StyledProps<
    CustomBoxProps,
    OptionalUndefinedMapping & StyledConfiguration<any>
  >,
) {
  const next: StyledProps<CustomBoxProps, typeof disabledConstMapping> = {
    ...props,
  };
  next.className = "p-4";
  // @ts-expect-error false mapping entries must be omitted in StyledProps
  next.disabledClassName = "nope";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nextOpt: StyledProps<
    CustomBoxProps,
    OptionalUndefinedMapping & StyledConfiguration<any>
  > = { ...optProps };
  nextOpt.className = "p-4";
  // @ts-expect-error false mapping entries must be omitted
  nextOpt.disabledClassName = "nope";
  // @ts-expect-error optional/undefined mapping entries must be omitted
  nextOpt.optionalClassName = "nope";
  return [next, nextOpt];
}

export const jsxElements = [
  <StyledWithDisabled className="p-4" />,
  // @ts-expect-error false mapping entries must not be accepted in JSX
  <StyledWithDisabled disabledClassName="nope" />,
];
`;

test("class props added by styled() mappings, StyledProps, and StyledReactElement are writable", () => {
  expect(checkFixture(writableFixture)).toStrictEqual([]);
});

test("class props added by styled() mappings are writable under exactOptionalPropertyTypes", () => {
  expect(
    checkFixture(writableFixture, { exactOptionalPropertyTypes: true }),
  ).toStrictEqual([]);
});
