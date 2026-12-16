import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, type KeyboardEvent } from 'react-native';

function getKeyboardOverlap(event?: KeyboardEvent): number {
  if (!event?.endCoordinates) return 0;

  const windowHeight = Dimensions.get('window').height;
  const keyboardTop = event.endCoordinates.screenY;
  const keyboardHeight = event.endCoordinates.height || 0;
  const overlap = Math.max(0, windowHeight - keyboardTop);

  return overlap > 0 ? overlap : keyboardHeight;
}

export function useKeyboardOverlap(): number {
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      setOverlap(getKeyboardOverlap(event));
    });
    const frameSub = Keyboard.addListener('keyboardDidChangeFrame', (event) => {
      setOverlap(getKeyboardOverlap(event));
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setOverlap(0);
    });

    return () => {
      showSub.remove();
      frameSub.remove();
      hideSub.remove();
    };
  }, []);

  return overlap;
}
