# Inkshift

A greedy coordinate search tries black and white at every pixel and chooses the edit with the biggest gain in the target logit margin. Edits are not guaranteed minimal or human-readable. The original sample belongs to the UCI handwritten digits dataset.

## Lab companion

Open [Handwriting lab](web/lab.html) for the separate GlyphLab workspace. The following notes refer to that companion.

# GlyphLab

An interactive handwritten digit recognizer and error-analysis workbench. Training runs locally in Python. The browser uses an exported, ten-class logistic regression model and evaluates every held-out example without contacting a server.

## Try it

Open `web/index.html` in a modern browser or serve the contents of `web/` on any static host. Assets use relative URLs. The studio requires JavaScript and canvas. It has no API key, remote inference service, runtime package installation, telemetry or persistence.

1. The first sample is UCI row 955 in scikit-learn’s zero-based ordering. Its label is 8. The trained model assigns 95.85% probability to 8 and 2.54% to the runner-up, 3. The interface rounds these percentages to one decimal place.
2. Draw a single large digit with a finger, mouse or pen. The first stroke replaces the sample. Additional strokes accumulate. Undo removes the last stroke and Clear empties the pad. Tiny marks do not produce a prediction.
3. Compare the dark input grid with the blue and orange attribution grid. Select a cell in either grid, use the arrow keys to move between cells, and adjust the ink slider. The input, confidence and explanation update together. The drawing pad keeps the original preview. The circular control next to the slider restores every pixel.
4. Compare the predicted digit with a specific rival or leave the default runner-up selected. If the rival becomes the new winner, the comparison returns to automatic selection.
5. Filter the gallery by digit or error, page through the holdout and try random samples within the current filter. Reset returns the opening studio sample and clears the filter.
6. In Evaluation, switch the matrix between counts and percentages. Select any occupied cell and open its examples in Studio. Four true 8s were read as 1, the largest off-diagonal count. Explore which pixels make a particular handwriting style difficult.

## Implementation

The model sees 64 input features from a single 8 × 8 grayscale image. Each source cell is an integer from 0 to 16. Training and inference divide every value by 16, using a fixed scale independent of the train/test split.

- `training/train.py` loads the digits bundled with scikit-learn, stratifies by label, fits the training rows only and exports weights, biases, reference metrics and holdout fixtures. The 360 images use one base-17 character per cell. Each fixture retains the original row index and true label.
- `web/model.js` contains 640 coefficients and 10 biases rounded to eight decimal places, plus the data needed for in-browser evaluation. The entire artifact is about 35 kB. The trainer checks its rounded probabilities against the fitted estimator before writing the file.
- `web/engine.js` is a dependency-free numerical module. It decodes images, normalizes new drawings, computes class probabilities and pairwise attributions, and recomputes the confusion matrix, accuracy, macro F1 and mean log loss from the exported parameters.
- `web/app.js` connects pointer events, canvas, pixel editing, the sample gallery and the evaluation view. Studio edits modify a separate copy of the input. The immutable source fixtures drive evaluation. The application compares its computed matrix with the Python reference and reports a model mismatch on load.

### From strokes to pixels

The dark blue test previews use a smooth cubic interpolation with a soft threshold. Their visual contours are illustrative reconstructions. Classification uses the 64 original values directly.

For a new drawing, the engine reads the alpha channel of a 480 × 480 canvas and ignores nearly transparent edges when estimating foreground bounds. It rejects empty input and marks shorter than 17% of the pad height. The crop is centered horizontally by ink mass. Width and height are scaled to approximate the tall glyphs in the source data. A 128 × 128 sampling lattice estimates coverage, and every 16 × 16 group of samples becomes one ink level from 0 to 16. This is a browser-side heuristic. UCI used a separate handwriting normalization process with 32 × 32 bitmaps and 4 × 4 pixel blocks.

### Prediction and explanation

For raw pixel values x and class k, the score is

```text
z[k] = b[k] + sum_i W[k,i] × x[i] / 16
p[k] = exp(z[k] − max(z)) / sum_j exp(z[j] − max(z))
```

Subtracting the largest score preserves the probabilities and avoids overflow. Taking the largest score gives the same class as taking the largest probability.

For winner a and rival b, each pixel contributes

```text
contribution[i] = (W[a,i] − W[b,i]) × x[i] / 16
log(p[a] / p[b]) = bias[a] − bias[b] + sum_i contribution[i]
```

Blue favors the winner, orange favors the rival and a neutral cell contributes zero. Color intensity uses the square root of the magnitude divided by the map’s largest magnitude, with an all-neutral fallback. The selected value reports the unscaled signed contribution. For a fixed pair, setting a pixel to zero reduces the score gap by exactly its old contribution. The predicted class or automatic rival may change after an edit, so recheck the legend before comparing maps.

## Validation

The source is the 1,797-image subset supplied by `sklearn.datasets.load_digits`. It corresponds to UCI’s original test set. This project makes a **new stratified random split** within that subset using seed 42. There are 1,437 training images and 360 holdout images. These results apply to that split only.

The training configuration uses multinomial logistic regression, L2 regularization, C = 2, the L-BFGS solver, a tolerance of 1e−9 and a maximum of 1,000 iterations. Metrics were computed using the rounded parameters in the browser artifact.

| Metric | Result |
| --- | ---: |
| Correct classifications | 346 / 360 |
| Errors | 14 |
| Accuracy | 96.11% |
| Macro F1 | 0.96061 |
| Mean multiclass log loss | 0.12710 |
| Recall for digit 8 | 30 / 35 |

Rows in the confusion matrix represent true labels, and columns represent predictions. Precision divides the diagonal count by its column total. Recall divides the same count by its row total. Macro F1 averages the ten class-level harmonic means of precision and recall. Log loss averages the negative natural logarithm of each true-label probability.

Eight Node tests cover all holdout IDs and pixel encodings, exact cell-by-cell agreement with Python, metric agreement, numerical stability, attribution conservation and sign reversal, single-pixel removal, normalization, four synthetic brush masks and malformed inputs. The four synthetic sketches are deterministic regression fixtures. They do not estimate real-world handwriting accuracy.

## Reproduce

Use Python 3.12 and a current Node.js runtime. The recorded run used Python 3.12.16 and Node.js 24.24.0. Run these commands from the project root in an isolated Python environment.

```sh
python -m pip install -r training/requirements.txt
python training/train.py
node --test tests/*.test.cjs
```

To run the studio without retraining, open `web/index.html`. The trainer overwrites `web/model.js`. Two consecutive runs in the same environment produced exactly the same file. Floating-point results can vary slightly across platforms or numerical libraries. Training and tests require no network after dependencies are installed.

## Limits and interview discussion

- The split is at image level. Handwriting from a single writer may appear on both sides. A writer-disjoint study would require writer identifiers or a different source split.
- Drawings on a phone differ from scanned forms in stroke width, device resolution and writing style. Benchmark the actual drawing interface with separate consenting writers before making deployment claims.
- The model is linear in its input and has no learned translation or rotation invariance. Test whether training-only augmentation or a small convolutional model improves robust accuracy enough to justify the additional complexity.
- Softmax gives a distribution over ten digits. Letters and doodles may still receive high confidence. A rejection threshold needs a separate validation set with both familiar and unfamiliar inputs.
- The attribution is an exact decomposition of a specified score difference. It describes the classifier’s arithmetic. It cannot identify why a person drew a symbol in a particular way, and editing one cell may create an unrealistic glyph.
- A strong demonstration is to select a misclassification, compare the predicted and true classes, identify a high-impact cell and predict the signed score change before editing it.

## Sources and credits

- Alpaydin, E. & Kaynak, C. (1998). [Optical Recognition of Handwritten Digits](https://doi.org/10.24432/C50P49). UCI Machine Learning Repository. Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The adapted subset was reshuffled, split, encoded and used for model fitting. Keep `web/DATA-CREDITS.txt` with the distributed asset.
- scikit-learn documents the [digits subset](https://scikit-learn.org/stable/modules/generated/sklearn.datasets.load_digits.html), [logistic regression](https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.LogisticRegression.html) and [confusion matrix](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.confusion_matrix.html).
- The UI uses local Inter and DM Sans typefaces and Lucide icons. Preserve the accompanying font and icon license notices when distributing the project.
