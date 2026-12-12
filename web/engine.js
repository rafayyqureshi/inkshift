// Pure numeric routines shared by the browser and the verification suite.
const GlyphEngine = (() => {
  "use strict";
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function decode(encoded) {
    if (typeof encoded !== "string" || !/^[0-9a-g]{64}$/.test(encoded)) {
      throw new Error(
        "Invalid sample. Expected 64 pixels in the range 0 to 16.",
      );
    }
    return Array.from(encoded, (ch) => parseInt(ch, 17));
  }

  function infer(model, pixels) {
    if (
      pixels.length !== 64 ||
      !pixels.every((v) => Number.isFinite(v) && v >= 0 && v <= 16)
    ) {
      throw new RangeError("Expected 64 pixels, each between 0 and 16.");
    }
    const scores = model.weights.map((weights, k) =>
      weights.reduce(
        (sum, weight, i) => sum + (weight * pixels[i]) / 16,
        model.bias[k],
      ),
    );
    const max = Math.max(...scores);
    const exp = scores.map((score) => Math.exp(score - max));
    const denominator = exp.reduce((sum, v) => sum + v, 0);
    const probability = exp.map((v) => v / denominator);
    const ranking = scores
      .map((_, i) => i)
      .sort((a, b) => scores[b] - scores[a]);
    return { probability, scores, ranking, top: ranking[0] };
  }

  function explain(model, pixels, top, other) {
    if (top === other)
      throw new RangeError("Two distinct classes are required.");
    const intercept = model.bias[top] - model.bias[other];
    const values = Array.from(
      pixels,
      (v, i) => (v / 16) * (model.weights[top][i] - model.weights[other][i]),
    );
    const total = values.reduce((sum, v) => sum + v, intercept);
    return { values, intercept, total };
  }

  // Scale foreground bounds to the dimensions of a typical training digit.
  // Compute coverage on a 128-square lattice and round to the 17 source levels.
  function normalize(alpha, size) {
    if (!Number.isInteger(size) || size < 1 || alpha.length !== size * size) {
      throw new RangeError("Invalid square alpha mask.");
    }
    let left = size,
      right = -1,
      top = size,
      bottom = -1,
      total = 0,
      sumX = 0;
    for (let k = 0; k < alpha.length; k++) {
      const v = alpha[k];
      if (v < 16) continue;
      const x = k % size,
        y = Math.floor(k / size);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      total += v;
      sumX += (x + 0.5) * v;
    }
    if (total === 0 || bottom - top + 1 < size * 0.17) return null;
    const width = right - left + 1;
    const height = bottom - top + 1;
    const dstHeight = Math.min(7.9, (11 * height) / width);
    const dstWidth = clamp((7.9 * width) / height, 1.5, 5.7);
    const offsetX = clamp(
      4 - ((sumX / total - left) * dstWidth) / width,
      0,
      8 - dstWidth,
    );
    const offsetY = (8 - dstHeight) / 2;
    const out = Array(64).fill(0);
    for (let row = 0; row < 128; row++) {
      const y = Math.floor(
        (((row + 0.5) / 16 - offsetY) * height) / dstHeight + top,
      );
      if (y < top || y > bottom) continue;
      for (let col = 0; col < 128; col++) {
        const x = Math.floor(
          (((col + 0.5) / 16 - offsetX) * width) / dstWidth + left,
        );
        if (x < left || x > right) continue;
        out[(row >> 4) * 8 + (col >> 4)] += alpha[y * size + x];
      }
    }
    const result = out.map((sum) => Math.round(sum / (255 * 16)));
    return result.some(Boolean) ? result : null;
  }

  function evaluate(model) {
    const matrix = Array.from({ length: 10 }, () => Array(10).fill(0));
    let correct = 0,
      totalLoss = 0;
    const rows = model.samples.map(([id, label, code]) => {
      const pixels = decode(code);
      const result = infer(model, pixels);
      matrix[label][result.top]++;
      if (label === result.top) correct++;
      totalLoss -= Math.log(result.probability[label]);
      return {
        id,
        label,
        pixels,
        top: result.top,
        probability: result.probability[result.top],
      };
    });
    const perClass = matrix.map((row, k) => {
      const count = row.reduce((a, b) => a + b, 0);
      const predicted = matrix.reduce((a, r) => a + r[k], 0);
      return {
        count,
        predicted,
        correct: row[k],
        recall: row[k] / Math.max(count, 1),
        precision: row[k] / Math.max(predicted, 1),
        f1: (2 * row[k]) / Math.max(count + predicted, 1),
      };
    });
    const macroF1 = perClass.reduce((sum, cls) => sum + cls.f1, 0) / 10;
    return {
      rows,
      matrix,
      perClass,
      correct,
      macroF1,
      accuracy: correct / rows.length,
      logLoss: totalLoss / rows.length,
    };
  }
  return { decode, infer, explain, normalize, evaluate };
})();
if (typeof module !== "undefined") module.exports = GlyphEngine;
