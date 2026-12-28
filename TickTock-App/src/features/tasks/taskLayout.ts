// Both screens anchor the add button to the same point above the home tab bar.
export function taskAddButtonPosition(bottomInset: number) {
  return { right: 42, bottom: bottomInset + 94 };
}

export const taskCardSurface = {
  borderRadius: 16,
  minHeight: 58,
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.05,
  shadowRadius: 4,
  elevation: 2,
};

export function taskMetadataHeight(fontScale: number) {
  return Math.ceil(16 * fontScale + 4);
}
