import { fireEventAsync, render } from '@testing-library/react-native';
import CountdownPicker from './CountdownPicker';

jest.mock('./TimerEditor', () => ({ useColors: () => ({}) }));
jest.mock('../annualDate', () => ({
  ...jest.requireActual('../annualDate'),
  currentDay: () => '2026-12-22',
}));

test.each([
  { lunar: false, month: 2, day: 29, year: 2000 },
  { lunar: true, month: -6, day: 1, year: 2025 },
])('choosing birth year $year restores the original leap date after passing through another year',
  async ({ lunar, month, day, year }) => {
    const confirm = jest.fn();
    const view = render(<CountdownPicker mode="year" date={{ year: 2027, month, day }}
      time="09:00" lunar={lunar} birthday yearless cancel={jest.fn()} confirm={confirm} />);
    await fireEventAsync.press(view.getByText('1999年'));
    await fireEventAsync.press(view.getByText(year + '年'));
    await fireEventAsync.press(view.getByText('确定'));
    expect(confirm).toHaveBeenCalledWith({ year, month, day, time: '09:00' });
  });
