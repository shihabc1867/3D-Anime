3D Studio - Phase 5 (External AI Project Bridge) - complete file set
NEW in this zip (were missing): apimanifest.js, bridgecore.js, tests/apimanifest.test.js, tests/bridgecore.test.js, tests/bridgeui.test.js, tests/three-stub.js
FIXED (found while reviewing): mathlib.js (spring damping), equations.js (surface faces were inside-out)
UNCHANGED from your upload: index.html style.css sw.js foundation.js app.js code.js bridge.js + tests/domids.test.js tests/bridgemodel.test.js tests/mp4.test.js mp4mux.js videoexport.js
FROM your Drive folder (unchanged): sandbox.js mesh.js csg.js extras.js manifest.json icon-192.png icon-512.png
Run tests (from this folder):  for t in tests/*.test.js; do node $t; done   (bridgeui needs: NODE_PATH=$(npm root -g) node tests/bridgeui.test.js)
Put every file at the repository root (tests/ in a tests folder).
