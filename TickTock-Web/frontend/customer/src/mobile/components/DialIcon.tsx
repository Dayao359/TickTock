import icons from './dial-icons.svg?url';

export function DialIcon({ name, size }: { name: string; size: number }) {
  return <svg aria-hidden="true" width={size} height={size} fill="currentColor">
    <use href={icons + '#' + name} width="100%" height="100%" />
  </svg>;
}
