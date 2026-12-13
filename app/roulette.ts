export function playRoulette(context: AudioContext, ms: number) {
  void context.resume().catch(() => {});
  const start = context.currentTime;
  const duration = ms / 1000;

  function click(offset: number, frequency: number, volume: number, decay: number) {
    const time = start + offset;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = "triangle";
    tone.frequency.setValueAtTime(frequency, time);
    tone.frequency.exponentialRampToValueAtTime(frequency * 0.42, time + decay);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    tone.connect(gain).connect(context.destination);
    tone.start(time);
    tone.stop(time + decay);
  }

  // Invert the wheel's quadratic ease-out to space clicks by angle.
  const ticks = ms > 200 ? 96 : 0;
  for (let i = 0; i < ticks; i++) {
    const t = 1 - Math.sqrt(1 - i / ticks);
    click(t * duration, 1450 + Math.random() * 350, 0.09 + t * 0.07, 0.032);
  }
  click(duration, 680, 0.22, 0.12);
  click(duration + 0.075, 510, 0.12, 0.09);
}
