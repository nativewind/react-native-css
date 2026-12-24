import { pluginTester } from "babel-plugin-tester";

import plugin from "../../babel/import-plugin";

pluginTester({
  plugin,
  title: "plugin",
  babelOptions: {
    plugins: ["@babel/plugin-syntax-jsx"],
    filename: "/someFile.js",
  },
  tests: {
    "rewrite imports from within React Native": {
      code: `import View from '../View/View';`,
      output: `import { View } from "react-native-css/components/View";`,
      babelOptions: {
        filename:
          "node_modules/react-native/Libraries/Components/ScrollView/ScrollView.js",
      },
    },
    "rewrite the FlatList import from within React Native's Animated": {
      code: `import FlatList from '../../Lists/FlatList';`,
      output: `import { FlatList } from "react-native-css/components/FlatList";`,
      babelOptions: {
        filename:
          "node_modules/react-native/Libraries/Animated/components/AnimatedFlatList.js",
      },
    },
    "rewrite the Image import from within React Native's Animated": {
      code: `import Image from '../../Image/Image';`,
      output: `import { Image } from "react-native-css/components/Image";`,
      babelOptions: {
        filename:
          "node_modules/react-native/Libraries/Animated/components/AnimatedImage.js",
      },
    },
    "rewrite the Text import from within React Native's Animated": {
      code: `import Text from '../../Text/Text';`,
      output: `import { Text } from "react-native-css/components/Text";`,
      babelOptions: {
        filename:
          "node_modules/react-native/Libraries/Animated/components/AnimatedText.js",
      },
    },
    "leave React Native's imports without a wrapper as written": {
      code: `import createAnimatedComponent from '../createAnimatedComponent';`,
      output: `import createAnimatedComponent from "../createAnimatedComponent";`,
      babelOptions: {
        filename:
          "node_modules/react-native/Libraries/Animated/components/AnimatedText.js",
      },
    },
    "rewrite react-native imports": {
      babelOptions: { filename: "/consumer/component.js" },
      code: `import { View, Text, StyleSheet, Dimensions } from "react-native";`,
      output: `import { View } from "react-native-css/components/View";
import { Text } from "react-native-css/components/Text";
import { StyleSheet } from "react-native";
import { Dimensions } from "react-native";`,
    },
    "rewrite react-native deep imports": {
      babelOptions: { filename: "/consumer/component.js" },
      code: `import { View } from "react-native/lib/components/View";`,
      output: `import { View } from "react-native-css/components/View";`,
    },
    "rewrite react-native-web imports": {
      babelOptions: { filename: "/consumer/component.js" },
      code: `import { View, Text, StyleSheet, Dimensions } from "react-native-web";`,
      output: `import { View } from "react-native-css/components/View";
import { Text } from "react-native-css/components/Text";
import { StyleSheet } from "react-native-web";
import { Dimensions } from "react-native-web";`,
    },
    "rewrite react-native-web deep imports": {
      babelOptions: { filename: "/consumer/component.js" },
      code: `import { View } from "react-native-web/lib/components/View";`,
      output: `import { View } from "react-native-css/components/View";`,
    },
  },
});
