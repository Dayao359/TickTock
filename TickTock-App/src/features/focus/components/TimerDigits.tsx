import { Text } from 'react-native';

interface TimerDigitsProps {
  seconds: number;
  fontSize: number;
  color: string;
}

export default function TimerDigits({ seconds, fontSize, color }: TimerDigitsProps) {
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor(seconds / 60) % 60).padStart(2, '0');
  const remainder = String(seconds % 60).padStart(2, '0');

  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      style={{
        alignSelf: 'stretch',
        textAlign: 'center',
        fontWeight: 'bold',
        fontVariant: ['tabular-nums'],
        fontSize,
        color,
      }}
    >
      {hours > 0 ? `${hours}:${minutes}:${remainder}` : `${minutes}:${remainder}`}
    </Text>
  );
}
