import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Clipboard, Linking } from 'react-native';
import { FeedbackLinks } from './FeedbackLinks';

jest.mock('@/shared/i18n', () => ({ useTranslation: () => (text: string) => text }));
afterEach(() => { jest.restoreAllMocks(); });

it('keeps GitHub available without QQ and provides the URL if opening fails', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const view = render(<FeedbackLinks isDark={false} group={{ number: '', qr: '' }} />);
  expect(view.queryByText(/QQ/)).toBeNull();
  const links = view.getAllByRole('link');
  for (const link of links) fireEvent.press(link);
  const urls = ['/new?template=feature.yml', '/new?template=bug.yml', '']
    .map(path => 'https://github.com/Dayao359/TickTock/issues' + path);
  expect(open.mock.calls).toEqual(urls.map(url => [url]));
  open.mockRejectedValueOnce(new Error('offline'));
  fireEvent.press(links[0]);
  await waitFor(() => expect(view.getByText(/无法打开 GitHub/).props.children).toContain(urls[0]));
});

it('shows the group on demand and copies only the number on the same device', () => {
  const copy = jest.spyOn(Clipboard, 'setString').mockImplementation(() => {});
  const number = '1'.repeat(8);
  const qr = 'data:image/png;base64,' + 'fixture';
  const view = render(<FeedbackLinks isDark group={{ number, qr }} />);
  expect(view.queryByText(number)).toBeNull();
  fireEvent.press(view.getByText(/QQ 用户交流群/));
  expect(view.getByLabelText('QQ 群二维码').props.source.uri).toBe(qr);
  fireEvent.press(view.getByText('复制群号'));
  expect(copy).toHaveBeenCalledWith(number);
  expect(view.getByText('已复制群号')).toBeTruthy();
  fireEvent(view.getByLabelText('QQ 群二维码'), 'error');
  expect(view.queryByLabelText('QQ 群二维码')).toBeNull();
  expect(view.getByText(number).props.selectable).toBe(true);
});
