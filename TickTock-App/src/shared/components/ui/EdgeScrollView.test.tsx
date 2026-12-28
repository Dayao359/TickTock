import { createRef } from 'react';
import { ScrollView, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import EdgeScrollView from './EdgeScrollView';

test('a fading list retains its scroll ref, offset listener and measured contents', () => {
  const ref = createRef<ScrollView>();
  const onScroll = jest.fn();
  const onContentSizeChange = jest.fn();
  const ui = render(
    <EdgeScrollView edgeColor="#F9FAFB" testID="list" ref={ref} scrollEventThrottle={32}
      onScroll={onScroll} onContentSizeChange={onContentSizeChange}>
      <Text>First item</Text>
    </EdgeScrollView>,
  );
  const list = ui.getByTestId('list');
  expect(typeof ref.current?.scrollTo).toBe('function');
  expect(list.props.showsHorizontalScrollIndicator).toBe(false);
  expect(list.props.showsVerticalScrollIndicator).toBe(false);
  expect(list.props.scrollEventThrottle).toBe(32);
  fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 30 } } });
  expect(onScroll).toHaveBeenCalledTimes(1);
  expect(onScroll.mock.calls[0][0].nativeEvent.contentOffset.y).toBe(30);
  expect(ui.UNSAFE_getByType(ScrollView).props.onContentSizeChange).toBe(onContentSizeChange);
});
