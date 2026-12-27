// Dynamic weather: clear, cloudy, rain and storm, changing on a timer and blended smoothly.
// Exposes intensities that the scene reads (fog, light, rain particles).
const KINDS = {
  clear: { cloud: 0.05, rain: 0, fog: 1.0, dim: 0 },
  cloudy: { cloud: 0.55, rain: 0, fog: 1.25, dim: 0.25 },
  rain: { cloud: 0.8, rain: 0.6, fog: 1.6, dim: 0.45 },
  storm: { cloud: 1.0, rain: 1.0, fog: 2.0, dim: 0.65 },
};
const ORDER = ['clear', 'cloudy', 'rain', 'storm'];

// Deterministic from the seed and the day, so the forecast is the same every time the day repeats.
function rand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export class Weather {
  constructor(seed = 1) {
    this.seed = seed;
    this.current = 'clear';
    this.target = 'clear';
    this.blend = 1;       // 0 = fully current, 1 = fully target
    this.timer = 90;      // seconds until the next change
    this.rng = rand(seed);
    this.v = { ...KINDS.clear };
  }

  next() {
    const i = ORDER.indexOf(this.current);
    const r = this.rng();
    // Mostly small steps, sometimes a jump: keeps weather plausible.
    const step = r < 0.5 ? -1 : r < 0.85 ? 1 : 0;
    const j = Math.min(ORDER.length - 1, Math.max(0, i + step));
    return ORDER[j];
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.current = this.target;
      this.target = this.next();
      this.blend = 0;
      this.timer = 90 + this.rng() * 120;
    }
    this.blend = Math.min(1, this.blend + dt / 25);
    const a = KINDS[this.current], b = KINDS[this.target];
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    for (const key of Object.keys(a)) this.v[key] = a[key] + (b[key] - a[key]) * k;
    return this.v;
  }

  label() {
    return this.blend < 1 && this.target !== this.current
      ? `${this.target} (${Math.round(this.blend * 100)}%)`
      : this.current;
  }

  state() { return { current: this.current, target: this.target, blend: this.blend, timer: this.timer }; }
  load(s) {
    if (!s || !KINDS[s.current]) return;
    this.current = s.current;
    this.target = KINDS[s.target] ? s.target : s.current;
    this.blend = Math.min(1, Math.max(0, s.blend ?? 1));
    this.timer = Math.max(1, s.timer ?? 90);
  }
}
