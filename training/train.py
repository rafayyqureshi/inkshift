"""Train a ten-way linear classifier and export a portable JavaScript fixture."""

import json
from pathlib import Path

import numpy as np
from sklearn.datasets import load_digits
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, log_loss
from sklearn.model_selection import train_test_split
from threadpoolctl import threadpool_limits

DEST = Path(__file__).resolve().parents[1] / "web" / "model.js"
SEED = 42


def main():
    pixels, y = load_digits(return_X_y=True)
    train, test = train_test_split(
        np.arange(len(y)), test_size=0.2, random_state=SEED, stratify=y
    )
    assert not np.intersect1d(train, test).size
    x = pixels / 16.0
    model = LogisticRegression(C=2.0, solver="lbfgs", max_iter=1000, tol=1e-9)
    with threadpool_limits(limits=1):
        model.fit(x[train], y[train])
    assert np.array_equal(model.classes_, np.arange(10))

    # Measure the exact rounded parameters that will ship to the browser.
    weights = np.round(model.coef_, 8)
    bias = np.round(model.intercept_, 8)
    scores = x[test] @ weights.T + bias
    exp = np.exp(scores - scores.max(axis=1, keepdims=True))
    prob = exp / exp.sum(axis=1, keepdims=True)
    np.testing.assert_allclose(prob, model.predict_proba(x[test]), atol=1e-7)
    pred = np.argmax(prob, axis=1)
    labels = y[test]
    metrics = {
        "accuracy": accuracy_score(labels, pred),
        "macroF1": f1_score(labels, pred, average="macro"),
        "logLoss": log_loss(labels, prob),
        "matrix": confusion_matrix(labels, pred).tolist(),
    }
    # Each character stores one raw pixel, 0..9 or a..g for values 10..16.
    samples = [
        [int(i), int(y[i]), "".join("0123456789abcdefg"[int(p)] for p in pixels[i])]
        for i in test
    ]
    artifact = {
        "seed": SEED,
        "trainSize": len(train),
        "weights": weights.tolist(),
        "bias": bias.tolist(),
        "metrics": metrics,
        "samples": samples,
    }
    data = json.dumps(artifact, separators=(",", ":"), allow_nan=False)
    DEST.write_text(
        "// UCI Optical Recognition of Handwritten Digits, Alpaydin & Kaynak (1998).\n"
        "// Adapted subset, CC BY 4.0. Source and license in DATA-CREDITS.txt.\n"
        f"const glyphModel={data};\n"
        'if(typeof module!=="undefined") module.exports=glyphModel;\n',
        encoding="utf-8",
    )
    print(f"{len(train)} training samples, {len(test)} held out")
    print(f"{(labels == pred).sum()} correct, {(labels != pred).sum()} incorrect")
    print(json.dumps(metrics))


if __name__ == "__main__":
    main()
