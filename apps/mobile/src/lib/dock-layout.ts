export function dockLayout(fontScale: number, bottomInset: number) {
  const labelHeight = 18 * Math.max(fontScale, 1);
  return {
    labelHeight,
    height: 58 + labelHeight,
    paddingBottom: Math.max(12, bottomInset + 6),
  };
}
