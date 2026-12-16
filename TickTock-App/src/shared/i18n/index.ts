import { create } from 'zustand';
import { getAppLanguage, saveAppLanguage } from '@/shared/lib/storage';
import english from './en.json';

export type Language = 'zh' | 'en';
type Translate = (source: string, ...values: (string | number)[]) => string;
const messages: Readonly<Record<string, string>> = english;
const format = (message: string, values: (string | number)[]) => values.length
  ? message.replace(/\{(\d+)\}/g, (token, index) => String(values[Number(index)] ?? token))
  : message;
const translators: Record<Language, Translate> = {
  zh: (source, ...values) => format(source, values),
  en: (source, ...values) => format(Object.hasOwn(messages, source) ? messages[source] : source, values),
};
export const useLanguage = create<{ language: Language }>(() => ({ language: 'zh' }));
export const useTranslation = () => useLanguage(state => translators[state.language]);
export const t: Translate = (source, ...values) => translators[useLanguage.getState().language](source, ...values);
export function localizedServiceMessage(message: unknown, fallback: string) {
  if (typeof message !== 'string' || !message.trim()) return fallback;
  if (useLanguage.getState().language === 'zh') return message;
  if (Object.hasOwn(messages, message)) return messages[message];
  return /[\u3400-\u9fff]/.test(message) ? fallback : message;
}
export const appLocale = () => useLanguage.getState().language === 'en' ? 'en-US' : 'zh-CN';
let choiceVersion = 0;
let pendingSave = Promise.resolve();
export async function loadLanguage() {
  const version = choiceVersion;
  const saved = await getAppLanguage().catch(() => null);
  if (choiceVersion === version && (saved === 'zh' || saved === 'en')) useLanguage.setState({ language: saved });
}
export function setAppLanguage(language: Language) {
  choiceVersion++;
  useLanguage.setState({ language });
  const save = pendingSave.then(() => saveAppLanguage(language));
  pendingSave = save.catch(() => undefined);
  return save;
}
