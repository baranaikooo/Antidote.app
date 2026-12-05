export function swipeDirection(
  translationX: number,
  translationY: number,
  velocityX: number,
  canceled: boolean,
): -1 | 0 | 1 {
  "worklet";
  if (canceled || Math.abs(translationX) <= Math.abs(translationY) * 1.2) return 0;
  const distanceReached = Math.abs(translationX) >= 56;
  const flicked = Math.abs(velocityX) >= 600 && translationX * velocityX > 0;
  if (!distanceReached && !flicked) return 0;
  return translationX < 0 ? 1 : -1;
}
