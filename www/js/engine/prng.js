/* PRNG deterministik & utilitas acak (menggantikan random.Random Python). Bekerja di Browser, Capacitor, dan Node.js. */
(function (root) {
  "use strict";

  class SeededRNG {
    constructor(seed) {
      if (seed === undefined || seed === null || seed === "") {
        seed = (Date.now() ^ (Math.random() * 0x100000000)) >>> 0;
      }
      this.state = (Number(seed) >>> 0) || 0x9e3779b9;
      this._spare = null;
    }

    random() {
      let t = (this.state = (this.state + 0x6d2b79f5) | 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    randrange(n) {
      return Math.floor(this.random() * n);
    }

    randint(a, b) {
      return a + Math.floor(this.random() * (b - a + 1));
    }

    uniform(a, b) {
      return a + this.random() * (b - a);
    }

    gauss(mu = 0, sigma = 1) {
      if (this._spare !== null) {
        const v = this._spare;
        this._spare = null;
        return mu + sigma * v;
      }
      let u = 0, v = 0, s = 0;
      do {
        u = this.random() * 2 - 1;
        v = this.random() * 2 - 1;
        s = u * u + v * v;
      } while (s >= 1 || s === 0);
      const mul = Math.sqrt((-2.0 * Math.log(s)) / s);
      this._spare = v * mul;
      return mu + sigma * u * mul;
    }

    choice(arr) {
      if (!arr || !arr.length) return undefined;
      return arr[Math.floor(this.random() * arr.length)];
    }

    choices(arr, weights, k = 1) {
      if (!arr || !arr.length) return [];
      const w = weights || arr.map(() => 1);
      let total = 0;
      const cum = new Array(arr.length);
      for (let i = 0; i < arr.length; i++) {
        total += Math.max(0, Number(w[i]) || 0);
        cum[i] = total;
      }
      const out = [];
      for (let c = 0; c < k; c++) {
        if (total <= 0) {
          out.push(this.choice(arr));
          continue;
        }
        const r = this.random() * total;
        let lo = 0, hi = arr.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (r < cum[mid]) hi = mid;
          else lo = mid + 1;
        }
        out.push(arr[lo]);
      }
      return out;
    }

    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    }

    sample(arr, k) {
      const copy = arr.slice();
      this.shuffle(copy);
      return copy.slice(0, k);
    }
  }

  const api = { SeededRNG };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FM_PRNG = api;
})(typeof window !== "undefined" ? window : globalThis);
