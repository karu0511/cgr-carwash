'use strict';
/* Compact QR encoder: byte mode, error correction M, versions 1-10. qrSvg(text) returns an SVG string. */
(function () {
  // [data codewords per block for group 1 (count, size), group 2 (count, size)], EC codewords per block
  const VER = [
    null,
    { ec: 10, g: [[1, 16]] }, { ec: 16, g: [[1, 28]] }, { ec: 26, g: [[1, 44]] }, { ec: 18, g: [[2, 32]] },
    { ec: 24, g: [[2, 43]] }, { ec: 16, g: [[4, 27]] }, { ec: 18, g: [[4, 31]] }, { ec: 22, g: [[2, 38], [2, 39]] },
    { ec: 22, g: [[3, 36], [2, 37]] }, { ec: 26, g: [[4, 43], [1, 44]] },
  ];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function rsEncode(data, n) {
    let gen = [1];
    for (let i = 0; i < n; i++) {
      const next = new Array(gen.length + 1).fill(0);
      for (let j = 0; j < gen.length; j++) { next[j] ^= gen[j]; next[j + 1] ^= gmul(gen[j], EXP[i]); }
      gen = next;
    }
    const res = new Array(n).fill(0);
    for (const d of data) {
      const f = d ^ res[0];
      res.shift(); res.push(0);
      for (let j = 0; j < n; j++) res[j] ^= gmul(gen[j + 1], f);
    }
    return res;
  }

  const dataCap = (v) => VER[v].g.reduce((a, [c, s]) => a + c * s, 0);

  function makeCodewords(bytes, v) {
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16);
    for (const b of bytes) put(b, 8);
    const cap = dataCap(v) * 8;
    for (let i = 0; i < 4 && bits.length < cap; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const cw = [];
    for (let i = 0; i < bits.length; i += 8) { let x = 0; for (let j = 0; j < 8; j++) x = (x << 1) | bits[i + j]; cw.push(x); }
    for (let pad = 0xec; cw.length < dataCap(v); pad ^= 0xec ^ 0x11) cw.push(pad);
    const blocks = [];
    let pos = 0;
    for (const [count, size] of VER[v].g) for (let i = 0; i < count; i++) { blocks.push(cw.slice(pos, pos + size)); pos += size; }
    const ecs = blocks.map((b) => rsEncode(b, VER[v].ec));
    const out = [];
    const maxLen = Math.max(...blocks.map((b) => b.length));
    for (let i = 0; i < maxLen; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
    for (let i = 0; i < VER[v].ec; i++) for (const e of ecs) out.push(e[i]);
    return out;
  }

  function bch(val, poly, bitsLen) {
    const top = (x) => 31 - Math.clz32(x);
    let r = val << bitsLen;
    while (top(r) >= top(poly)) r ^= poly << (top(r) - top(poly));
    return r;
  }

  const MASKS = [
    (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => (((r / 2) | 0) + ((c / 3) | 0)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  function build(cw, v, mask) {
    const n = 17 + 4 * v;
    const m = Array.from({ length: n }, () => new Array(n).fill(0));
    const fn = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (r, c, val) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = val ? 1 : 0; fn[r][c] = true; } };
    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
        const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        set(r0 + r, c0 + c, on);
      }
    };
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const al = ALIGN[v];
    for (const r of al) for (const c of al) {
      if ((r === 6 && c === 6) || (r === 6 && c === al[al.length - 1]) || (r === al[al.length - 1] && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
    // reserve format + version areas
    for (let i = 0; i < 9; i++) { set(8, i, 0); set(i, 8, 0); }
    for (let i = 0; i < 8; i++) { set(8, n - 1 - i, 0); set(n - 1 - i, 8, 0); }
    set(n - 8, 8, 1); // dark module
    if (v >= 7) {
      const vi = (v << 12) | bch(v, 0x1f25, 12);
      for (let i = 0; i < 18; i++) {
        const bit = (vi >> i) & 1, a = Math.floor(i / 3), b = (i % 3) + n - 11;
        set(a, b, bit); set(b, a, bit);
      }
    }
    // place data bits
    const bits = [];
    for (const b of cw) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
    let k = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (let i = 0; i < n; i++) {
        const r = up ? n - 1 - i : i;
        for (let d = 0; d < 2; d++) {
          const cc = c - d;
          if (fn[r][cc]) continue;
          let bit = k < bits.length ? bits[k] : 0; k++;
          if (MASKS[mask](r, cc)) bit ^= 1;
          m[r][cc] = bit;
        }
      }
      up = !up;
    }
    // format info (level M = 00)
    const fmt = (((0 << 3) | mask) << 10 | bch((0 << 3) | mask, 0x537, 10)) ^ 0x5412;
    const fb = (i) => (fmt >> i) & 1;
    for (let i = 0; i <= 5; i++) m[i][8] = fb(i);
    m[7][8] = fb(6); m[8][8] = fb(7); m[8][7] = fb(8);
    for (let i = 9; i < 15; i++) m[8][14 - i] = fb(i);
    for (let i = 0; i < 8; i++) m[8][n - 1 - i] = fb(i);
    for (let i = 8; i < 15; i++) m[n - 15 + i][8] = fb(i);
    return m;
  }

  function penalty(m) {
    const n = m.length;
    let p = 0;
    const line = (get) => {
      for (let a = 0; a < n; a++) {
        let run = 1;
        for (let b = 1; b < n; b++) {
          if (get(a, b) === get(a, b - 1)) run++;
          else { if (run >= 5) p += run - 2; run = 1; }
        }
        if (run >= 5) p += run - 2;
      }
    };
    line((a, b) => m[a][b]); line((a, b) => m[b][a]);
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
    const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], rev = pat.slice().reverse();
    const match = (arr, s, q) => q.every((x, i) => arr[s + i] === x);
    for (let a = 0; a < n; a++) {
      const row = m[a], col = m.map((x) => x[a]);
      for (let s = 0; s + 11 <= n; s++) for (const q of [pat, rev]) { if (match(row, s, q)) p += 40; if (match(col, s, q)) p += 40; }
    }
    let dark = 0;
    for (const r of m) for (const x of r) dark += x;
    p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
    return p;
  }

  function qrMatrix(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let v = 1;
    while (v <= 10 && bytes.length > dataCap(v) - (v < 10 ? 2 : 3)) v++;
    if (v > 10) throw new Error('Text too long for QR');
    const cw = makeCodewords(bytes, v);
    let best = null, bestP = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const m = build(cw, v, mask), p = penalty(m);
      if (p < bestP) { bestP = p; best = m; }
    }
    return best;
  }

  function qrSvg(text, opts) {
    const m = qrMatrix(text), n = m.length, q = 4;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${c + q} ${r + q}h1v1h-1z`;
    const size = (opts && opts.size) || 0;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}"${size ? ` width="${size}" height="${size}"` : ''} shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  if (typeof window !== 'undefined') window.qrSvg = qrSvg;
  if (typeof module !== 'undefined' && module.exports) module.exports = { qrMatrix, qrSvg };
})();
