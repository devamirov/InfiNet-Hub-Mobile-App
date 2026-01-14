declare module "@expo/vector-icons" {
  import { ComponentType } from "react";
  import { TextProps, StyleProp, TextStyle } from "react-native";

  export interface IoniconsProps extends TextProps {
    name: string | number;
    size?: number;
    color?: string;
    style?: StyleProp<TextStyle>;
  }

  export const Ionicons: ComponentType<IoniconsProps> & {
    glyphMap: Record<string, number>;
  };
}

