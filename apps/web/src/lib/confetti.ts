import confetti from 'canvas-confetti';

const ACCENT_COLOURS = ['#FFD23F', '#FFE58A', '#FBFAF7'];

function shoot(options: confetti.Options): void {
  void confetti({ disableForReducedMotion: true, zIndex: 100, ...options });
}

export function celebrateGameOver(): void {
  shoot({ particleCount: 160, spread: 100, startVelocity: 45, origin: { y: 0.6 } });
}

export function celebrateWinner(): void {
  for (const x of [0.15, 0.85]) {
    shoot({
      particleCount: 90,
      angle: x < 0.5 ? 60 : 120,
      spread: 70,
      startVelocity: 55,
      origin: { x, y: 0.75 },
      colors: ACCENT_COLOURS,
    });
  }
}

export function celebrateRoundWin(): void {
  shoot({ particleCount: 60, spread: 70, startVelocity: 35, origin: { y: 0.7 }, scalar: 0.9 });
}
