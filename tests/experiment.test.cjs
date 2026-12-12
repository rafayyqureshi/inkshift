const test = require("node:test"),
  assert = require("node:assert/strict"),
  C = require("../web/core.js");
test("margin rises until flip", () => {
  const E = require("../web/engine"),
    M = require("../web/model"),
    p = E.decode(M.samples.find((s) => s[1] === 3)[2]),
    r = C.plan(M, p, 8, E.infer);
  assert.equal(r.at(-1).top, 8);
  assert.ok(r.every((v, i) => !i || v.margin > r[i - 1].margin));
});
test("no edits for existing class", () => {
  const E = require("../web/engine"),
    M = require("../web/model"),
    p = E.decode(M.samples[0][2]);
  assert.deepEqual(C.plan(M, p, E.infer(M, p).top, E.infer), []);
});
