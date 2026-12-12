# Inkshift
 
**Change the machine’s mind.** Edit a digit pixel by pixel. Pick the number you want the model to see and watch it find a route to that prediction.

[Live demo](https://inkshift-rafay.netlify.app/) · [Technical notes](GUIDE.md) · [Release notes](RELEASE.md)

![Inkshift workspace](preview.webp)

## Try it

Turn a 3 into an 8. Step through the changed pixels until the classifier switches.

## Approach

A greedy coordinate search tries black and white at every pixel and chooses the edit with the biggest gain in the target logit margin. Edits are not guaranteed minimal or human-readable. The original sample belongs to the UCI handwritten digits dataset.

The companion **Handwriting lab** view lets you explore a second workflow. Draw a digit and inspect the features behind its prediction. Replay mistakes on real handwritten samples.

## Run locally

Serve the static directory with Python 3 and open [localhost](http://127.0.0.1:8000/).

    python -m http.server 8000 --bind 127.0.0.1 --directory web

Run the 10 checks with Node.js 22 or newer.

    npm test

## Layout

- `web/core.js` implements the new experiment, with interaction and rendering in `web/tool.js`.
- `web/lab.html` contains the companion workspace.
- `tests/` includes automated numerical and behavior checks.
- `GUIDE.md` documents the method, limitations and data.

Inputs are processed locally. No hosted API, secret or package installation is required for the demo. See the bundled notices for font, icon and data credits.

Part of Rafay Qureshi’s studio. Built with AI assistance.
