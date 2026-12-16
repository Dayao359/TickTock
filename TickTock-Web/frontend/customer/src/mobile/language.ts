import { create } from 'zustand';
import english from './english.json';
const messages: Record<string, string> = english;
export const useMobileLanguage = create<{ language: 'zh' | 'en' }>(() => ({
  language: localStorage.getItem('ticktock_language') === 'en' ? 'en' : 'zh',
}));
export function setMobileLanguage(language: 'zh' | 'en') {
  localStorage.setItem('ticktock_language', language);
  useMobileLanguage.setState({ language });
  document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN';
}
export function tr(source: string, ...values: (string | number)[]) {
  const text = useMobileLanguage.getState().language === 'en' ? (messages[source] ?? source) : source;
  return text.replace(/\{(\d+)\}/g, (_, i) => String(values[Number(i)] ?? ''));
}
