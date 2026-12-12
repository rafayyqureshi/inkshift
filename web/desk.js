const el = (id) => document.getElementById(id),
  css = getComputedStyle(document.body),
  accent = css.getPropertyValue("--hi").trim(),
  c = el("stage"),
  g = c.getContext("2d"),
  W = c.width,
  H = c.height,
  seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)),
  clip = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  fmt = (x) => x.toFixed(1),
  esc = (t) =>
    String(t).replace(/[&<>"']/g, (m) => "&#" + m.charCodeAt(0) + ";");
function panel(title, view, tools, controls) {
  el("title").textContent = title;
  el("extra").innerHTML = view;
  el("tools").innerHTML = tools;
  el("ctrl").innerHTML = controls + '<div role="alert" id="alert"></div>';
  if (view && !view.includes("data-canvas")) c.hidden = true;
  if (c.hidden) c.style.display = "none";
}
function btn(id, t, primary = false) {
  return (
    '<button id="' +
    id +
    '" class="' +
    (primary ? "primary" : "") +
    '">' +
    t +
    "</button>"
  );
}
function stat(title) {
  return (
    '<div class="stat"><span>' +
    title +
    '</span><strong id="result"></strong><p id="detail"></p></div>'
  );
}
function slider(id, t, min, max, value) {
  return (
    "<label>" +
    t +
    '<output id="' +
    id +
    'Val">' +
    value +
    '</output><input type="range" id="' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    value +
    '"></label>'
  );
}
function bind(id, fn, suffix = "") {
  const f = () => {
    el(id + "Val").textContent = el(id).value + suffix;
    fn(+el(id).value);
  };
  el(id).oninput = f;
  f();
}
function text(id, t) {
  el(id).textContent = t;
}
function note(t) {
  text("alert", t);
}
function save(name, data, type = "application/json") {
  let a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function file(id, label, accept) {
  return (
    '<label class="btn">' +
    label +
    '<input id="' +
    id +
    '" type="file" hidden accept="' +
    accept +
    '"></label>'
  );
}
function read(id, fn, max = 12e6) {
  el(id).onchange = async (e) => {
    let f = e.target.files[0];
    if (!f) return;
    e.target.value = "";
    note("");
    try {
      if (f.size > max)
        throw Error("Choose a file under " + max / 1e6 + " MB.");
      await fn(f);
    } catch (err) {
      note(err.message);
    }
  };
}
function point(e) {
  let r = c.getBoundingClientRect();
  return [
    clip((e.clientX - r.left) / r.width) * W,
    clip((e.clientY - r.top) / r.height) * H,
  ];
}
function pointer(fn, drag = false) {
  c.classList.add("touch");
  c.onpointerdown = (e) => {
    c.setPointerCapture(e.pointerId);
    fn(...point(e), true);
  };
  if (drag)
    c.onpointermove = (e) => {
      if (c.hasPointerCapture(e.pointerId)) fn(...point(e), false);
    };
}
function clear() {
  g.clearRect(0, 0, W, H);
}
function rect(x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
function dot(x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
function line(points, color, width = 2) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = "round";
  g.stroke();
}
function label(t, x, y, color = "#e6e9eb", size = 18, align = "left") {
  g.fillStyle = color;
  g.font = "500 " + size + "px I, sans-serif";
  g.textAlign = align;
  g.fillText(t, x, y);
}
let audio, source, frame;
function stop() {
  cancelAnimationFrame(frame);
  if (source) {
    source.onended = null;
    source.stop();
    source = null;
  }
}
function listen(samples, rate, paint, done) {
  stop();
  audio ??= new AudioContext();
  audio.resume();
  let buffer = audio.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples, 0);
  source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(audio.destination);
  let start = audio.currentTime;
  source.start();
  function tick() {
    paint(clip((audio.currentTime - start) / buffer.duration));
    frame = requestAnimationFrame(tick);
  }
  source.onended = () => {
    cancelAnimationFrame(frame);
    source = null;
    done();
  };
  tick();
}
function wav(samples, rate) {
  const bytes = new ArrayBuffer(44 + 2 * samples.length),
    d = new DataView(bytes),
    str = (i, s) =>
      [...s].forEach((ch, j) => d.setUint8(i + j, ch.charCodeAt(0))),
    u = (i, n) => d.setUint32(i, n, true),
    v = (i, n) => d.setUint16(i, n, true);
  str(0, "RIFF");
  u(4, bytes.byteLength - 8);
  str(8, "WAVEfmt ");
  u(16, 16);
  v(20, 1);
  v(22, 1);
  u(24, rate);
  u(28, 2 * rate);
  v(32, 2);
  v(34, 16);
  str(36, "data");
  u(40, 2 * samples.length);
  samples.forEach((s, i) =>
    d.setInt16(44 + i * 2, clip(s, -1, 1) * 32767, true),
  );
  return bytes;
}
