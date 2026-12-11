Phase 8 - Character & Creature Animation
Replace ALL files in your GitHub repo with the files in this zip (tests/ folder is optional).
NEW: rig.js, face.js, character.js, tests/rig.test.js, tests/face.test.js, tests/character.test.js, tests/characterui.test.js
CHANGED: app.js, foundation.js, index.html, style.css, sw.js (cache studio-v32)
UNCHANGED: all other files.

Use: File bar -> "Character". Add rig -> pick motion -> Bake. Select a mesh -> Bind. Add face -> sliders/expressions/lip-sync.

On-device checklist (Android Chrome) - NOT testable here:
1. Character dialog opens and scrolls; buttons are tappable.
2. Add humanoid: bones are visible through the body (drawn on top). Select a bone in the Bone list, rotate it.
3. Bake "walk": press Play - legs swing alternately, no foot sinking through the floor.
4. Add a cylinder/sphere, scale it around the arm, select it, Bind: moving the arm bones bends the mesh. Check speed on your phone.
5. Add face, move sliders, apply expressions, Blink here.
6. Lip-sync with a short audio file (+ optional text).
7. Export video: bones must NOT appear.
8. Reload the page: rig, face, skin and keys must come back.
Limits: 30000 vertices per skinned mesh, 64 bones, 1500 baked frames, audio 60 s, 700 objects.
