import { illustration } from "@/theme";
import Svg, { G, Path } from "react-native-svg";

/** Two voices meeting, drawn with the same ink as the opening choices. */
export function VoicePair({ width = 140 }: { width?: number }) {
  return (
    <Svg width={width} height={width * 0.6} viewBox="0 0 180 108" accessible={false}>
      <G
        stroke={illustration.ink}
        strokeWidth={3}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      >
        <Path
          fill={illustration.mint}
          d="M37 78L19 88L22 68C-9 40 14 10 54 9C83 8 103 22 101 44C99 71 65 84 37 78Z"
        />
        <Path d="M45 37V42M70 33V38" strokeWidth={5} />
        <Path d="M52 49Q60 57 68 46M21 39Q24 29 35 25" />
        <Path
          fill={illustration.peach}
          d="M146 91L164 101L160 82C189 51 158 24 122 24C88 23 73 43 79 66C85 87 113 99 146 91Z"
        />
        <Path d="M102 54Q107 47 112 55M130 57Q136 50 140 58M112 65Q117 76 126 67" />
        <Path d="M150 40L156 46" stroke="#fff9e9" strokeWidth={5} />
      </G>
    </Svg>
  );
}
