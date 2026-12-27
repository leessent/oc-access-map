/* Slope colors, the app's: one smooth ramp from flat (green) to the person's limit (red), mixed in OKLab and cut into
   20 steps; anything steeper is dark red. */
'use strict';
const RAMP = (() => {
  const BINS = 20, STOPS = [0, 0.02, 0.035, 0.05, 0.067], COLORS = [0x178f45, 0x3aa948, 0x9cc23a, 0xeeb22a, 0xec7a2b, 0xd22f2a];
  const lin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4, gam = c => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  const lab = h => {
    const r = lin((h >> 16 & 255) / 255), g = lin((h >> 8 & 255) / 255), b = lin((h & 255) / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  };
  const rgb = ([L, a, b]) => {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(v => Math.round(Math.max(0, Math.min(1, gam(v))) * 255));
  };
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  class Ramp {
    constructor(limit) {
      this.limit = limit;
      this.knots = STOPS.map((v, i) => [v, i]).filter(k => k[0] < limit - 0.003).concat([[limit, 5]]);
      this.rgb = Array.from({ length: BINS }, (_, b) => {
        const k = this.knots, n = k.length - 1, x = (b + 0.5) / BINS * n, i = Math.min(n - 1, Math.floor(x)), p = lab(COLORS[k[i][1]]), q = lab(COLORS[k[i + 1][1]]);
        return rgb(p.map((v, j) => v + (q[j] - v) * (x - i)));
      });
      this.colors = this.rgb.map(hex);
    }
    bin(s) {
      const a = Math.abs(s), k = this.knots, n = k.length - 1;
      if (a > this.limit + 1e-9) return BINS;
      for (let i = 1; i <= n; i++) if (a <= k[i][0]) return Math.min(BINS - 1, Math.floor((i - 1 + (a - k[i - 1][0]) / (k[i][0] - k[i - 1][0])) / n * BINS));
      return BINS - 1;
    }
    color(s) { const b = this.bin(s); return b === BINS ? RAMP.OVER : this.colors[b]; }
  }
  /** For a route, where each stretch is taken one way: uphill against the uphill limit, downhill against the downhill one. */
  class RouteRamp {
    constructor(up, down) { this.up = new Ramp(up); this.down = new Ramp(down); }
    color(s) { return s < 0 ? this.down.color(s) : this.up.color(s); }
    bin(s) { return s < 0 ? 100 + this.down.bin(s) : this.up.bin(s); }
  }
  return { Ramp, RouteRamp, BINS, OVER: '#8b1a2b', STEPS: '#1b232b', NONE: '#7b8691', BLANK: '#6f7a86', BLANK_LIGHT: '#c3cad2', TRAIL: '#a07f4f', ROUGH: '#c9a26a', MARK: '#1a73e8' };
})();
