import React from 'react';
import { fireEventAsync, render } from '@testing-library/react-native';
import CalendarPicker from './CalendarPicker';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  FadeIn: { duration: () => undefined },
}));

test('calendar marks actual recurring dates without disabling holidays or changing the selected date', async () => {
  const onSelect = jest.fn();
  const view = render(<CalendarPicker visible selectedDate="2026-02-13" onSelect={onSelect}
    markedDates={['2026-02-14', '2026-02-24', '2026-02-25']} onClose={jest.fn()}/>);
  expect(view.getByLabelText('2026-02-13').props.accessibilityState.selected).toBe(true);
  expect(view.getByLabelText('2026-02-14 补班 后续日期')).toBeTruthy();
  expect(view.getByLabelText('2026-02-28 补班')).toBeTruthy();
  expect(view.getByLabelText('2026-02-24 后续日期')).toBeTruthy();
  expect(view.getByText('后续日期')).toBeTruthy();
  await fireEventAsync.press(view.getByLabelText('2026-02-16 春节 放假'));
  expect(onSelect).toHaveBeenCalledWith('2026-02-16');
  expect(onSelect).toHaveBeenCalledTimes(1);
});

test('month navigation displays next year data with no recurrence legend for a normal task', async () => {
  const onClose = jest.fn(), onSelect = jest.fn();
  const view = render(<CalendarPicker visible selectedDate="2026-12-23" onSelect={onSelect} onClose={onClose}/>);
  expect(view.queryByText('后续日期')).toBeNull();
  await fireEventAsync.press(view.getByLabelText('2027年1月'));
  expect(view.getByLabelText('2027-01-01 元旦 放假')).toBeTruthy();
  expect(view.getByLabelText('2027-01-31 补班')).toBeTruthy();
  await fireEventAsync.press(view.getByText('取消'));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
});
