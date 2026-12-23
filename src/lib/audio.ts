/**
 * Utilidades de audio compartidas por las apps del personal.
 *
 * El navegador exige una interacción previa para reproducir sonido; iniciar
 * sesión o tocar un botón ya cuenta como gesto en estas pantallas.
 */
export function getAudioContext(holder: {
  current: AudioContext | null;
}): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!holder.current) {
    try {
      holder.current = new Ctor();
    } catch {
      return null;
    }
  }
  if (holder.current.state === "suspended") {
    void holder.current.resume().catch(() => undefined);
  }
  return holder.current;
}

 /** Campana de dos toques para avisar al mesero que una comanda está lista. */
export function playWaiterBell(context: AudioContext): void {
  const start = context.currentTime;

  const strike = (at: number, frequency: number, level: number) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.15);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 1.2);
  };

  // Dos toques de campana con armónicos de octava y quinta.
  for (const offset of [0, 0.38]) {
    const at = start + offset;
    strike(at, 1046.5, 0.05); // Do6
    strike(at, 1568.0, 0.02); // Sol6
    strike(at, 2093.0, 0.012); // Do7
  }
}
