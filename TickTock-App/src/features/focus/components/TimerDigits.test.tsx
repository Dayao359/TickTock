import { fireEvent, render } from '@testing-library/react-native';
import TimerCircle from './TimerCircle';
import TimerDots from './TimerDots';
import TimerMinimal from './TimerMinimal';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);

describe.each([TimerDots, TimerMinimal, TimerCircle])('%p', (Card) => {
  it('keeps the complete countdown in a single fitted text box through the hour boundary', () => {
    const screen = render(<Card progress={0} status="running" timeLeft={3600} />);
    for (const [seconds, label] of [[3600, '1:00:00'], [3599, '59:59'], [0, '00:00']] as const) {
      screen.rerender(<Card progress={0} status="running" timeLeft={seconds} />);
      const time = screen.getByText(label);
      expect(time).toHaveProp('numberOfLines', 1);
      expect(time).toHaveProp('adjustsFontSizeToFit', true);
      expect(time).toHaveStyle({ textAlign: 'center', alignSelf: 'stretch' });
    }
  });
});

test.each([TimerDots, TimerMinimal, TimerCircle])('%p opens the shared duration control from the idle digits', Card => {
  const onEditTime = jest.fn();
  const screen = render(<Card progress={0} status="idle" timeLeft={60} onEditTime={onEditTime} />);
  fireEvent.press(screen.getByText('01:00'));
  expect(onEditTime).toHaveBeenCalledTimes(1);
});
