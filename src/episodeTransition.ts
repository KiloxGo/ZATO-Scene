export const EPISODE_TRANSITION_TIMING = {
  intro: 600,
  fadeIn: 700,
  hold: 1400,
  fadeOut: 700,
  outro: 600,
} as const;

export const EPISODE_TRANSITION_DURATION = Object.values(EPISODE_TRANSITION_TIMING)
  .reduce((total, duration) => total + duration, 0);

export function episodeTitleOpacity(elapsedMs: number) {
  const { intro, fadeIn, hold, fadeOut } = EPISODE_TRANSITION_TIMING;
  if (elapsedMs <= intro) return 0;
  if (elapsedMs < intro + fadeIn) return (elapsedMs - intro) / fadeIn;
  if (elapsedMs < intro + fadeIn + hold) return 1;
  if (elapsedMs < intro + fadeIn + hold + fadeOut) {
    return 1 - ((elapsedMs - intro - fadeIn - hold) / fadeOut);
  }
  return 0;
}
