panel(
  "Pixel editor",
  "",
  btn("next", "Next sample") +
    btn("reset", "Reset") +
    btn("step", "Step →") +
    btn("auto", "Play edits", true),
  '<h2>Target prediction</h2><label>Digit<select id="digit">' +
    seq(10, (i) => "<option>" + i + "</option>").join("") +
    "</select></label>" +
    stat("Current prediction") +
    '<div id="bars"></div>' +
    btn("save", "↓  Save edit sequence") +
    '<p class="note">Tap cells on the left to draw or erase. Cyan outlines show the proposed edits on the right.</p>',
);
let original,
  base,
  steps,
  n,
  index = 0,
  timer;
function select() {
  original = GlyphEngine.decode(glyphModel.samples[index][2]);
  base = original.slice();
  el("digit").value = GlyphEngine.infer(glyphModel, base).top === 8 ? "3" : "8";
  plan();
}
function plan() {
  clearInterval(timer);
  steps = Core.plan(glyphModel, base, +el("digit").value, GlyphEngine.infer);
  n = 0;
  draw();
}
function draw() {
  clear();
  let current = n ? steps[n - 1].pixels : base,
    dest = steps.at(-1)?.pixels ?? base,
    guess = GlyphEngine.infer(glyphModel, current),
    final = GlyphEngine.infer(glyphModel, dest);
  for (let j = 0; j < 2; j++) {
    let x = j ? 530 : 46;
    label(
      j ? "PROPOSED   /   " + final.top : "EDITABLE   /   " + guess.top,
      x,
      40,
      j ? accent : "#eee",
      21,
    );
    (j ? dest : current).forEach((v, i) => {
      let a = x + 48 * (i % 8),
        b = 72 + Math.floor(i / 8) * 48;
      if (j && v !== base[i]) rect(a - 2, b - 2, 48, 48, "#76ffd4");
      rect(a, b, 44, 44, "#20252e");
      rect(a, b, 44, 44, "rgba(142,192,255," + v / 16 + ")");
    });
  }
  label("→", 477, 280, accent, 40, "center");
  text(
    "result",
    guess.top + "   ·   " + fmt(guess.probability[guess.top] * 100) + "%",
  );
  text("detail", n + " of " + steps.length + " changes applied");
  text(
    "status",
    guess.top === +el("digit").value
      ? "Target reached"
      : final.top === +el("digit").value
        ? "Target " + el("digit").value
        : "Search stalled",
  );
  el("bars").innerHTML = guess.ranking
    .slice(0, 3)
    .map(
      (i) =>
        "<small>Digit " +
        i +
        " · " +
        fmt(guess.probability[i] * 100) +
        '%</small><div class="bar"><i style="width:' +
        guess.probability[i] * 100 +
        '%"></i></div>',
    )
    .join("");
  el("step").disabled = n >= steps.length;
  el("auto").disabled = !steps.length;
  text("auto", n === steps.length ? "Replay edits" : "Play edits");
}
pointer((x, y) => {
  let col = Math.floor((x - 46) / 48),
    r = Math.floor((y - 72) / 48);
  if (col < 0 || r < 0 || col > 7 || r > 7) return;
  let i = r * 8 + col;
  base[i] = base[i] > 7 ? 0 : 16;
  plan();
});
el("digit").onchange = plan;
el("next").onclick = () => {
  index = (index + 1) % glyphModel.samples.length;
  select();
};
el("step").onclick = () => {
  clearInterval(timer);
  if (n < steps.length) n++;
  draw();
};
el("reset").onclick = () => {
  base = original.slice();
  plan();
};
el("auto").onclick = () => {
  clearInterval(timer);
  if (n >= steps.length) n = 0;
  draw();
  timer = setInterval(() => {
    n++;
    draw();
    if (n >= steps.length) clearInterval(timer);
  }, 450);
};
el("save").onclick = () =>
  save(
    "inkshift.json",
    JSON.stringify({ base, target: +el("digit").value, steps }, null, 2),
  );
index = glyphModel.samples.findIndex((a) => a[1] === 3);
select();
