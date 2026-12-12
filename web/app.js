"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const icon = (name) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24">' + shapes[name] + "</svg>";
  const pad = $("pad"),
    ctx = pad.getContext("2d", { willReadFrequently: true });
  const S = pad.width;
  const digits = Array.from({ length: 10 }, (_, i) => i);
  const percent = (n) => (100 * n).toFixed(1) + "%";
  const sampleNumber = (n) => "#" + String(n).padStart(4, "0");
  const formatScore = (n) =>
    (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(3);
  const error = (reason) => {
    $("problem").textContent = reason;
    $("problem").hidden = false;
  };
  try {
    document.querySelectorAll("[data-i]").forEach((e) => {
      e.innerHTML = icon(e.dataset.i);
    });
    if (!ctx) throw new Error("Drawing canvas unavailable");
    const E = GlyphEngine,
      model = glyphModel;
    const evaluation = E.evaluate(model);
    const wrong = evaluation.rows.filter((r) => r.top !== r.label);
    if (
      JSON.stringify(evaluation.matrix) !== JSON.stringify(model.metrics.matrix)
    ) {
      throw new Error("Model and holdout files are out of sync");
    }

    const firstId = 955;
    const chosen = evaluation.rows.find((r) => r.id === firstId);
    // Interleave classes so the opening gallery includes all ten labels.
    const queues = digits.map((i) =>
      evaluation.rows.filter((r) => r.label === i && r.id !== firstId),
    );
    queues[chosen.label].unshift(chosen);
    const gallery = [];
    while (gallery.length < evaluation.rows.length) {
      for (const q of queues) if (q.length) gallery.push(q.shift());
    }

    let sample = chosen,
      strokes = [],
      drawingId = null,
      drawTick = 0;
    let base = null,
      pixels = null,
      selected = 0,
      rival = null,
      current = null,
      evidence = null;
    let page = 0,
      filtered = gallery,
      matrixSelection = [8, 1];
    const bars = digits.map((i) => {
      const el = document.createElement("div");
      el.className = "bar";
      el.innerHTML =
        '<span class="digit">' +
        i +
        '</span><span class="track"><b></b></span><span class="prob"></span>';
      $("bars").append(el);
      $("filter").add(new Option("Digit " + i, String(i)));
      return el;
    });

    const grids = ["inputGrid", "attributionGrid"].map((id) =>
      Array.from({ length: 64 }, (_, index) => {
        const b = document.createElement("button");
        b.tabIndex = -1;
        b.addEventListener("click", () => {
          selected = index;
          updateReadout();
        });
        b.addEventListener("keydown", (ev) => {
          const delta = {
            ArrowUp: -8,
            ArrowDown: 8,
            ArrowLeft: -1,
            ArrowRight: 1,
          }[ev.key];
          if (!delta) return;
          ev.preventDefault();
          const k = selected + delta;
          if (
            k < 0 ||
            k > 63 ||
            (Math.abs(delta) === 1 && k >> 3 !== selected >> 3)
          )
            return;
          selected = k;
          updateReadout();
          $(id).children[k].focus();
        });
        $(id).append(b);
        return b;
      }),
    );

    // A smooth contour makes the small source files easier to read on the pad.
    // Classification always uses the untouched source samples, never this rendering.
    function preview(canvas, data, color, large) {
      const g = canvas.getContext("2d");
      const n = canvas.width;
      const img = g.createImageData(n, n);
      const extent = large ? 10.75 : 9.6;
      const points = Array.from({ length: n }, (_, i) => {
        const coord = ((i + 0.5) / n - 0.5) * extent + 3.5;
        const k = Math.floor(coord),
          t = coord - k;
        return [k, t];
      });
      const cubic = (a, b, c, d, t) =>
        b +
        0.5 *
          t *
          (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
      const horiz = Array.from({ length: 8 }, (_, row) => {
        const get = (col) =>
          col < 0 || col >= 8 ? 0 : data[row * 8 + col] / 16;
        return points.map(([k, t]) =>
          cubic(get(k - 1), get(k), get(k + 1), get(k + 2), t),
        );
      });
      const softness = large ? 0.075 : 0.16;
      for (let y = 0; y < n; y++) {
        const [k, t] = points[y];
        for (let x = 0; x < n; x++) {
          const v = cubic(
            horiz[k - 1]?.[x] || 0,
            horiz[k]?.[x] || 0,
            horiz[k + 1]?.[x] || 0,
            horiz[k + 2]?.[x] || 0,
            t,
          );
          const a = Math.max(0, Math.min(1, (v - 0.31) / softness + 0.5));
          const offset = 4 * (y * n + x);
          img.data[offset] = color[0];
          img.data[offset + 1] = color[1];
          img.data[offset + 2] = color[2];
          img.data[offset + 3] = Math.round(255 * a * a * (3 - 2 * a));
        }
      }
      g.putImageData(img, 0, 0);
    }
    function paintSketch() {
      ctx.clearRect(0, 0, S, S);
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = S * 0.115;
      ctx.strokeStyle = "#254edf";
      for (const line of strokes) {
        ctx.beginPath();
        ctx.moveTo(...line[0]);
        if (line.length === 1) ctx.lineTo(line[0][0] + 0.01, line[0][1]);
        for (const point of line.slice(1)) ctx.lineTo(...point);
        ctx.stroke();
      }
    }
    function readSketch() {
      const rgba = ctx.getImageData(0, 0, S, S).data;
      const alpha = new Uint8Array(S * S);
      for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[4 * i + 3];
      return E.normalize(alpha, S);
    }
    function refreshBase(input, autoSelect = true) {
      base = input ? input.slice() : null;
      pixels = input ? input.slice() : Array(64).fill(0);
      rival = null;
      renderPrediction(autoSelect);
    }
    function edited() {
      return !!base && base.some((v, i) => v !== pixels[i]);
    }
    function updateReadout() {
      const row = (selected >> 3) + 1,
        col = (selected % 8) + 1;
      const v = pixels[selected],
        intensity = $("intensity");
      for (const cells of grids)
        cells.forEach((b, k) => {
          b.tabIndex = k === selected ? 0 : -1;
          b.setAttribute("aria-pressed", String(k === selected));
        });
      $("location").textContent = "Row " + row + " · Col " + col;
      $("effect").textContent = evidence
        ? formatScore(evidence.values[selected]) + " score"
        : "—";
      $("effect").style.color =
        evidence?.values[selected] < 0 ? "var(--rust)" : "var(--cobalt)";
      intensity.value = v;
      intensity.style.setProperty("--fraction", (v / 16) * 100 + "%");
      intensity.disabled = !base;
      $("value").textContent = v + " / 16";
      $("revert").disabled = !edited();
      $("hint").textContent = !base
        ? "Draw a digit or choose a test sample."
        : edited()
          ? "Edited input. The pad shows the original."
          : "Select a cell and adjust its ink level.";
    }
    function mix(end, strength) {
      const neutral = [236, 236, 230];
      const rgb = end.map((value, i) =>
        Math.round(neutral[i] + (value - neutral[i]) * strength),
      );
      return "rgb(" + rgb.join(",") + ")";
    }
    function renderPrediction(autoSelect = false) {
      const changed = edited();
      current = pixels.some(Boolean) ? E.infer(model, pixels) : null;
      const top = current?.top,
        alt = current
          ? rival === null || rival === top
            ? current.ranking[1]
            : rival
          : null;
      if (top === rival) rival = null;
      evidence = current ? E.explain(model, pixels, top, alt) : null;
      const evidenceMax = evidence
        ? Math.max(...evidence.values.map(Math.abs))
        : 0;
      if (autoSelect)
        selected = evidenceMax
          ? evidence.values.findIndex((x) => Math.abs(x) === evidenceMax)
          : 0;
      $("prediction").textContent = current ? top : "–";
      $("confidence").textContent = current
        ? percent(current.probability[top])
        : "–";
      $("verdict").className = "result";
      $("verdict").textContent = "";
      if (sample && current && !changed) {
        const correct = sample.label === top;
        $("verdict").classList.toggle("miss", !correct);
        $("verdict").innerHTML =
          icon(correct ? "check" : "circle-alert") +
          (correct ? "Correct" : "Incorrect");
      }
      $("empty").hidden = !!sample || !!strokes.length;
      $("undo").disabled = strokes.length === 0;
      $("clear").disabled = !sample && !strokes.length;
      $("source").textContent = sample
        ? "Sample " + sampleNumber(sample.id)
        : "Your sketch";
      $("verified").innerHTML = sample
        ? "True label <b>" + sample.label + "</b>"
        : !strokes.length
          ? "Ready to draw"
          : !base
            ? "Try a taller stroke"
            : "Custom input";
      bars.forEach((bar, i) => {
        const p = current?.probability[i] || 0;
        bar.classList.toggle("win", i === top);
        bar.querySelector(".track b").style.width = p * 100 + "%";
        bar.querySelector(".prob").textContent = !current
          ? "–"
          : p < 0.0005
            ? "<0.1%"
            : percent(p);
      });
      const select = $("other");
      select.disabled = !current;
      $("topDigit").textContent = current
        ? "Compare " + top + " against"
        : "Compare digits";
      if (select.dataset.top !== String(top) || !select.length) {
        select.replaceChildren();
        select.dataset.top = String(top);
        if (current) {
          select.add(
            new Option("Runner-up (" + current.ranking[1] + ")", "auto"),
          );
          digits
            .filter((d) => d !== top)
            .forEach((d) => select.add(new Option("Digit " + d, String(d))));
        } else select.add(new Option("No input", "auto"));
      } else if (current)
        select.options[0].textContent =
          "Runner-up (" + current.ranking[1] + ")";
      select.value = rival === null ? "auto" : String(rival);
      $("against").textContent = current ? alt : "−";
      $("for").textContent = current ? top : "+";
      for (let k = 0; k < 64; k++) {
        const contribution = evidence?.values[k] || 0;
        const ratio = evidenceMax
          ? Math.sqrt(Math.abs(contribution) / evidenceMax)
          : 0;
        grids[0][k].style.background = mix([32, 37, 30], pixels[k] / 16);
        grids[1][k].style.background = mix(
          contribution < 0 ? [214, 97, 50] : [37, 78, 223],
          ratio,
        );
        const name = "Row " + ((k >> 3) + 1) + ", column " + ((k % 8) + 1);
        const details = [
          "ink " + pixels[k] + " of 16",
          "score " + formatScore(contribution),
        ];
        grids.forEach((grid, i) => {
          grid[k].title = name + ", " + details[i];
          grid[k].setAttribute("aria-label", grid[k].title);
        });
      }
      updateReadout();
    }

    function drawFrame() {
      if (drawTick) cancelAnimationFrame(drawTick);
      drawTick = 0;
      if (sample) return;
      paintSketch();
      refreshBase(readSketch());
    }
    function point(event) {
      const bounds = pad.getBoundingClientRect();
      const size = Math.min(bounds.width, bounds.height);
      const x = event.clientX - bounds.left - (bounds.width - size) / 2;
      const y = event.clientY - bounds.top - (bounds.height - size) / 2;
      return [(x / size) * S, (y / size) * S];
    }
    function cancelDrawing() {
      if (drawTick) cancelAnimationFrame(drawTick);
      drawTick = 0;
      drawingId = null;
    }
    pad.addEventListener("pointerdown", (event) => {
      if (drawingId !== null || event.button !== 0) return;
      const first = point(event);
      if (first.some((v) => v < 0 || v > S)) return;
      event.preventDefault();
      drawingId = event.pointerId;
      pad.setPointerCapture(event.pointerId);
      sample = null;
      strokes.push([first]);
      markTile();
      drawFrame();
    });
    pad.addEventListener("pointermove", (event) => {
      if (event.pointerId !== drawingId) return;
      const points = event.getCoalescedEvents?.() || [];
      for (const e of points.length ? points : [event])
        strokes[strokes.length - 1].push(point(e));
      if (!drawTick) drawTick = requestAnimationFrame(drawFrame);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      pad.addEventListener(type, (event) => {
        if (event.pointerId !== drawingId) return;
        if (type === "pointerup")
          strokes[strokes.length - 1].push(point(event));
        drawingId = null;
        drawFrame();
      });
    }
    $("undo").onclick = () => {
      cancelDrawing();
      strokes.pop();
      drawFrame();
    };
    $("clear").onclick = () => {
      cancelDrawing();
      sample = null;
      strokes = [];
      drawFrame();
      markTile();
    };
    $("intensity").oninput = (event) => {
      pixels[selected] = Number(event.currentTarget.value);
      renderPrediction();
    };
    $("revert").onclick = () => {
      pixels = base.slice();
      renderPrediction();
    };
    $("other").onchange = (event) => {
      rival =
        event.currentTarget.value === "auto"
          ? null
          : Number(event.currentTarget.value);
      renderPrediction();
    };

    function loadSample(row, reveal = false) {
      cancelDrawing();
      strokes = [];
      sample = row;
      preview(pad, row.pixels, [37, 78, 223], true);
      refreshBase(row.pixels);
      markTile();
      if (reveal && $("surface").getBoundingClientRect().top < 0) {
        $("studio").scrollIntoView({ block: "start" });
      }
    }
    function makeTile(row, select, mark = false) {
      const button = document.createElement("button");
      const wrong = row.top !== row.label;
      button.className = "tile";
      button.dataset.id = row.id;
      if (mark)
        button.setAttribute("aria-pressed", String(row.id === sample?.id));
      button.title =
        "Sample " +
        sampleNumber(row.id) +
        ", true " +
        row.label +
        ", predicted " +
        row.top +
        " at " +
        percent(row.probability);
      button.setAttribute("aria-label", button.title);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      preview(canvas, row.pixels, [42, 48, 53], false);
      button.innerHTML =
        "<small>" +
        row.label +
        "</small>" +
        (wrong
          ? '<span class="alert">' + icon("circle-alert") + "</span>"
          : "");
      button.append(canvas);
      button.onclick = () => select(row);
      return button;
    }
    function markTile() {
      for (const tile of $("tiles").children) {
        tile.setAttribute(
          "aria-pressed",
          String(Number(tile.dataset.id) === sample?.id),
        );
      }
    }
    function renderGallery() {
      const pages = Math.ceil(filtered.length / 10);
      $("prev").disabled = page === 0;
      $("next").disabled = page === pages - 1;
      $("page").textContent = page + 1 + " / " + pages;
      $("count").textContent = filtered.length;
      $("tiles").replaceChildren(
        ...filtered
          .slice(page * 10, page * 10 + 10)
          .map((r) => makeTile(r, (row) => loadSample(row, true), true)),
      );
    }
    function setGallery(filter, row = null) {
      $("filter").value = filter;
      filtered =
        filter === "all"
          ? gallery
          : filter === "errors"
            ? wrong
            : gallery.filter((r) => r.label === Number(filter));
      page = row ? Math.max(0, Math.floor(filtered.indexOf(row) / 10)) : 0;
      renderGallery();
    }
    $("filter").onchange = (ev) => setGallery(ev.currentTarget.value);
    $("prev").onclick = () => {
      page--;
      renderGallery();
    };
    $("next").onclick = () => {
      page++;
      renderGallery();
    };
    $("shuffle").onclick = () => {
      const options = filtered.filter((r) => r !== sample);
      const row = options[Math.floor(Math.random() * options.length)];
      setGallery($("filter").value, row);
      loadSample(row);
    };
    $("reset").onclick = () => {
      setGallery("all");
      loadSample(chosen);
    };

    function openView(name) {
      const studio = name === "studio";
      $("studio").hidden = !studio;
      $("evaluation").hidden = studio;
      $("toStudio").setAttribute("aria-pressed", String(studio));
      $("toEvaluation").setAttribute("aria-pressed", String(!studio));
      window.scrollTo(0, 0);
    }
    $("toStudio").onclick = () => openView("studio");
    $("toEvaluation").onclick = () => openView("evaluation");
    function review(row) {
      openView("studio");
      setGallery(row.top === row.label ? "all" : "errors", row);
      loadSample(row);
    }
    $("reviewErrors").onclick = () => review(wrong[0]);
    function selectCell(actual, predicted) {
      matrixSelection = [actual, predicted];
      const rows = evaluation.rows.filter(
        (r) => r.label === actual && r.top === predicted,
      );
      const stats = evaluation.perClass[actual];
      $("caseTitle").textContent =
        "True " + actual + " · Predicted " + predicted;
      $("caseSummary").textContent =
        rows.length +
        " of " +
        stats.count +
        " images labeled " +
        actual +
        " received this prediction. Open a sample in Studio to inspect it.";
      $("caseStats").innerHTML =
        "<span>Recall for " +
        actual +
        "<b>" +
        percent(stats.recall) +
        "</b></span><span>Precision for " +
        actual +
        "<b>" +
        percent(stats.precision) +
        "</b></span>";
      $("caseTiles").replaceChildren(
        ...rows.map((row) => makeTile(row, review)),
      );
      $("caseTiles").scrollTop = 0;
      $("matrix")
        .querySelectorAll("button")
        .forEach((b) =>
          b.setAttribute(
            "aria-pressed",
            String(b.dataset.key === actual + "," + predicted),
          ),
        );
    }
    function renderMatrix() {
      const matrix = $("matrix");
      matrix.replaceChildren(document.createElement("b"));
      for (const d of digits) {
        const heading = document.createElement("b");
        heading.textContent = d;
        matrix.append(heading);
      }
      evaluation.matrix.forEach((row, r) => {
        const heading = document.createElement("b");
        heading.textContent = r;
        matrix.append(heading);
        row.forEach((count, c) => {
          const cell = document.createElement(count ? "button" : "span");
          const total = evaluation.perClass[r].count;
          cell.textContent =
            $("units").value === "count"
              ? count
              : Math.round((count * 100) / total) + "%";
          if (count) {
            cell.dataset.key = r + "," + c;
            cell.title =
              "True " + r + ", predicted " + c + " · " + count + " of " + total;
            cell.setAttribute("aria-label", cell.title);
            if (r !== c) cell.className = "off";
            cell.onclick = () => selectCell(r, c);
          }
          matrix.append(cell);
        });
      });
      selectCell(...matrixSelection);
    }
    $("units").onchange = renderMatrix;
    for (const [name, value] of [
      ["Accuracy", percent(evaluation.accuracy)],
      ["Macro F1", evaluation.macroF1.toFixed(4)],
      ["Log loss", evaluation.logLoss.toFixed(4)],
      [
        "Correct predictions",
        evaluation.correct + " / " + evaluation.rows.length,
      ],
    ]) {
      const card = document.createElement("div");
      card.innerHTML =
        "<span>" + name + "</span><strong>" + value + "</strong>";
      $("metrics").append(card);
    }
    $("openCard").onclick = () => {
      $("card").showModal();
      $("card").scrollTop = 0;
    };
    $("info").onclick = () => {
      $("card").showModal();
      $("pixelHelp").querySelector("h3").scrollIntoView({ block: "start" });
    };
    $("close").onclick = () => $("card").close();
    $("card").addEventListener("click", (ev) => {
      const b = $("card").getBoundingClientRect();
      if (
        ev.target === $("card") &&
        (ev.clientX < b.left ||
          ev.clientX > b.right ||
          ev.clientY < b.top ||
          ev.clientY > b.bottom)
      )
        $("card").close();
    });
    renderGallery();
    renderMatrix();
    loadSample(chosen);
  } catch (err) {
    console.error(err);
    error(
      "The local studio could not load. Check that all files are present and reload this page in a browser with canvas support.",
    );
  }
})();
