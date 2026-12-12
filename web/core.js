const Core = (() => {
  function plan(model, input, target, infer) {
    let pixels = input.slice(),
      steps = [];
    const margin = (r) =>
      r.scores[target] - Math.max(...r.scores.filter((_, j) => j !== target));
    for (let k = 0; k < 64; k++) {
      const before = infer(model, pixels);
      if (before.top === target) break;
      let best = margin(before),
        choice;
      for (let i = 0; i < 64; i++)
        for (let value of [0, 16]) {
          if (pixels[i] === value) continue;
          const trial = pixels.slice();
          trial[i] = value;
          const guess = infer(model, trial),
            m = margin(guess);
          if (m > best + 1e-8) {
            best = m;
            choice = { i, value, pixels: trial, top: guess.top, margin: m };
          }
        }
      if (!choice) break;
      steps.push(choice);
      pixels = choice.pixels;
    }
    return steps;
  }
  return { plan };
})();
if (typeof module !== "undefined") module.exports = Core;
