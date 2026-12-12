"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("../web/model.js");
const {
  decode,
  infer,
  explain,
  normalize,
  evaluate,
} = require("../web/engine.js");
const near = (a, b, eps = 1e-10) =>
  assert.ok(Math.abs(a - b) < eps, a + " should approximate " + b);

test("UCI holdout contains 360 unique row IDs, valid labels and 64 base-17 pixels each", () => {
  const seen = new Set();
  assert.equal(model.trainSize, 1437);
  assert.equal(model.samples.length, 360);
  for (const [id, label, code] of model.samples) {
    assert.ok(Number.isInteger(id) && id >= 0 && id < 1797);
    assert.ok(!seen.has(id));
    seen.add(id);
    assert.ok(Number.isInteger(label) && label >= 0 && label < 10);
    const pixels = decode(code);
    assert.equal(pixels.length, 64);
    assert.ok(pixels.every((v) => Number.isInteger(v) && v >= 0 && v <= 16));
    assert.equal(pixels.map((v) => v.toString(17)).join(""), code);
  }
});

test("browser inference independently reproduces Python holdout metrics and every cell", () => {
  const m = evaluate(model);
  assert.deepEqual(m.matrix, model.metrics.matrix);
  assert.equal(m.correct, 346);
  assert.equal(m.matrix[8][1], 4);
  assert.equal(m.matrix[1][8], 2);
  assert.equal(m.perClass[8].count, 35);
  near(m.perClass[8].recall, 30 / 35);
  near(m.accuracy, 346 / 360);
  near(m.accuracy, model.metrics.accuracy);
  near(m.macroF1, model.metrics.macroF1);
  near(m.logLoss, model.metrics.logLoss);
});

test("softmax is normalized, ranking is consistent and shifting every score leaves it unchanged", () => {
  const shifted = { ...model, bias: model.bias.map((b) => b + 2000) };
  for (const [, , code] of model.samples) {
    const x = decode(code);
    const original = infer(model, x);
    const translated = infer(shifted, x);
    assert.equal(original.top, translated.top);
    assert.ok(
      original.probability.every((p) => Number.isFinite(p) && p >= 0 && p <= 1),
    );
    near(
      original.probability.reduce((a, b) => a + b),
      1,
    );
    assert.equal(new Set(original.ranking).size, 10);
    original.ranking.forEach((d, i) => {
      near(original.probability[d], translated.probability[d]);
      if (i)
        assert.ok(
          original.scores[d] <= original.scores[original.ranking[i - 1]],
        );
    });
  }
});

test("attribution conserves log odds on every holdout and reverses sign for the opposite comparison", () => {
  for (const [, , code] of model.samples) {
    const x = decode(code);
    const {
      ranking: [a, b],
      probability: p,
      scores,
    } = infer(model, x);
    const difference = explain(model, x, a, b);
    const opposite = explain(model, x, b, a);
    near(difference.total, Math.log(p[a] / p[b]));
    near(difference.total, scores[a] - scores[b]);
    near(difference.intercept, -opposite.intercept);
    difference.values.forEach((v, i) => {
      near(v, -opposite.values[i]);
      if (x[i] === 0) near(v, 0);
    });
  }
});

test("removing a pixel changes the fixed-class margin by exactly its own contribution", () => {
  const x = decode(model.samples.find((s) => s[0] === 955)[2]);
  const {
    ranking: [a, b],
    probability,
  } = infer(model, x);
  assert.equal(a, 8);
  assert.equal(b, 3);
  near(probability[a], 0.9585369366145227);
  const old = explain(model, x, a, b);
  for (let i = 0; i < 64; i++) {
    const edited = x.slice();
    edited[i] = 0;
    const { scores } = infer(model, edited);
    near(old.total - (scores[a] - scores[b]), old.values[i]);
  }
});

const mask = (fn, n = 160) =>
  Uint8Array.from({ length: n * n }, (_, i) =>
    fn((i % n) - n / 2, Math.floor(i / n) - n / 2) ? 255 : 0,
  );
test("normalization rejects blank and tiny marks, handles translated shapes and keeps the 17 ink levels", () => {
  assert.equal(
    normalize(
      mask(() => false),
      160,
    ),
    null,
  );
  assert.equal(
    normalize(
      mask((x, y) => x * x + y * y < 30),
      160,
    ),
    null,
  );
  const zero = (x, y) => Math.abs(Math.hypot(x / 37, y / 55) - 1) < 0.2;
  const centered = normalize(mask(zero), 160);
  const moved = normalize(
    mask((x, y) => zero(x + 24, y - 8)),
    160,
  );
  assert.deepEqual(moved, centered);
  assert.equal(centered.length, 64);
  assert.ok(centered.every((p) => Number.isInteger(p) && p >= 0 && p <= 16));
});

test("four synthetic brush fixtures exercise normalization through classification", () => {
  const fixtures = [
    [0, (x, y) => Math.abs(Math.hypot(x / 37, y / 55) - 1) < 0.2],
    [1, (x, y) => Math.abs(x) < 9 && Math.abs(y) < 59],
    [
      7,
      (x, y) =>
        (Math.abs(y + 54) < 8 && Math.abs(x) < 41) ||
        (Math.abs(y) < 61 && Math.abs(x + y * 0.57) < 10),
    ],
    [8, (x, y) => Math.abs(Math.hypot(x, Math.abs(y) - 27) - 27) < 9],
  ];
  for (const [expected, shape] of fixtures) {
    const pixels = normalize(mask(shape), 160);
    assert.equal(infer(model, pixels).top, expected);
  }
});

test("malformed inputs fail early", () => {
  assert.throws(() => decode("0".repeat(63) + "z"));
  assert.throws(() => decode("15"));
  assert.throws(() => infer(model, Array(64).fill(17)), RangeError);
  assert.throws(() => infer(model, Array(64).fill(NaN)), RangeError);
  assert.throws(() => normalize(new Uint8Array(16), 3), RangeError);
  assert.throws(() => explain(model, Array(64).fill(0), 0, 0), RangeError);
});
