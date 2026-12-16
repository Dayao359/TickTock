import icons from './drawer-icons.svg?url';

export function DrawerIcon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} fill="currentColor">
    <use href={icons + '#' + name} width="100%" height="100%" />
  </svg>;
}
