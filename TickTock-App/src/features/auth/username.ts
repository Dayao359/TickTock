export const usernameRule = '用户名限 1–6 个字符，仅支持汉字、英文字母、数字和下划线。';

export function validUsername(value: string): boolean {
  return /^(?:(?=\p{L})\p{Script=Han}|[A-Za-z0-9_]){1,6}(?![\s\S])/u.test(value);
}
