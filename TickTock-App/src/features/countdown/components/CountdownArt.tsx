import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { CountdownKind } from '../annualDate';

const scenes = {
  countdown: <G>
      <Circle cx="46" cy="19" r="10" fill="#ffca60"/>
      <Path d="M7 22h17M11 18h8M51 33h11" fill="none" stroke="#b4d9ce" strokeWidth="2.6" strokeLinecap="round"/>
      <Path d="M3 47 25 13q2-3 4 0l12 19 6-7q2-3 4 0l14 22Z" fill="#95d6ba"/>
      <Path d="m18 24 7-11q2-3 4 0l8 13-7-3-3 3-4-4-3 3Z" fill="#fffdf7"/>
      <Path d="M5 47c8-13 21-19 29-13 9 6 11 7 23 4l6 9-28 6Z" fill="#57af82"/>
      <Path d="M3 46q16-5 31 0t30-1C54 63 17 64 3 46Z" fill="#85cfca"/>
      <Path d="M25 50h16m-12 4h6m8-2h5" stroke="#fffdf7" strokeLinecap="round" strokeWidth="1.5"/>
      <G fill="#17634e">
      <Path d="M5 42 11 30l6 12h-3l4 7H4l4-7ZM14 45l5-11 5 11h-2l3 6H13l3-6ZM51 45l5-12 6 12h-3l4 6H50l4-6Z"/>
      </G>
      <Path d="M36 10q3 0 4 3 1-3 4-3" stroke="#17634e" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
  </G>,
  birthday: <G>
      <Ellipse cx="34" cy="54" rx="29" ry="5" fill="#ffdae0"/>
      <Rect x="12" y="30" width="44" height="24" rx="5" fill="#ffe3b4"/>
      <Path d="M12 39h44v5H12Z" fill="#fa6c78"/>
      <Path d="M12 47h44v3q0 5-5 5H17q-5 0-5-5Z" fill="#fd97a4"/>
      <Ellipse cx="34" cy="29" rx="22" ry="6" fill="#ffdae0"/>
      <Path d="M12 29q24 6 44 0v6q0 8-6 6c-4-1-2-6-6-6s-2 6-7 6-3-7-7-7-3 4-6 4-3-4-5-4c-3 0-1 7-5 6-2 0-2-2-2-5Z" fill="#fd97a4"/>
      <Path d="M24 19v10m10-14v14m10-10v10" stroke="#dc506e" strokeWidth="4" strokeLinecap="round"/>
      <Path d="m22 24 4-2m6-1 4-2m-4 7 4-2m6 0 4-2" stroke="#fffdf7" strokeWidth="1.5"/>
      <Path d="M24 16q-5-1 0-9 5 8 0 9M34 12q-5-1 0-9 5 8 0 9M44 16q-5-1 0-9 5 8 0 9" fill="#ffca60"/>
      <Path d="M10 18v6m-3-3h6m44-7v6m-3-3h6" stroke="#e79933" strokeWidth="2.2" strokeLinecap="round"/>
      <Path d="m13 9 3 3m39 14 4-2" stroke="#fd97a4" strokeWidth="3" strokeLinecap="round"/>
  </G>,
  anniversary: <G>
      <Ellipse cx="34" cy="55" rx="24" ry="3.2" fill="#ffe3b4"/>
      <G fill="none" strokeWidth="5">
      <Circle cx="26" cy="38" r="15" stroke="#e79933"/>
      <Circle cx="42" cy="38" r="15" stroke="#ffca60"/>
      <Path d="M41 38a15 15 0 0 1-15 15" stroke="#e79933"/>
      </G>
      <Path d="M14 37q0-7 7-10m26 0q7 3 7 10M29 39q0 5 4 8" fill="none" stroke="#ffe3b4" strokeWidth="2.3" strokeLinecap="round"/>
      <Path d="M34 23C30 19 22 15 24 9q3-7 10-1 7-6 10 1c2 6-6 10-10 14Z" fill="#fa6c78"/>
      <Path d="M27 12q0-3 3-3" stroke="#ffdae0" fill="none" strokeWidth="2.1" strokeLinecap="round"/>
      <Path d="m13 12 1.8 4.5L19 18l-4.2 1.6L13 24l-1.8-4.4L7 18l4.2-1.5ZM54 6l2.1 5.8L62 14l-5.9 2.3L54 22l-2.3-5.7L46 14l5.7-2.2Z" fill="#ffca60"/>
  </G>,
};

export default function CountdownArt({ kind, size }: { kind: CountdownKind; size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 68 68" accessible={false}>{scenes[kind]}</Svg>;
}
