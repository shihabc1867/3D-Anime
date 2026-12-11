# 3D Studio (3D Anime)

A local-first, offline-capable **3D Animation & Video Production PWA** built in plain JavaScript and **Three.js r128** with zero build step—designed specifically for **Android Chrome (touchscreen-first, 6 GB RAM)** and hosted on **GitHub Pages**.

> **Core Pipeline:** Write Code / Equations → Safe Web Worker Execution → Live 3D Preview → Optional Keyframe Bake → Offline Frame-by-Frame Render → Encode MP4 → Download

---

## Key Architecture & Design Principles

- **Zero Build Step:** Plain ES5/ES6 classic `<script>` modules; edit and upload files directly via GitHub on mobile.
- **Offline-First PWA:** `manifest.json` + versioned Service Worker (`sw.js`) with IndexedDB (`foundation.js`) for projects, scenes, version history, and backups.
- **Deterministic Evaluation:** Time-based evaluation (`t = frame / fps`) and seeded PRNGs so live preview and offline video export produce identical frames.
- **Touch-First UI:** Large tap targets, on-screen code symbol bar, no `prompt()` dependencies in modern dialogs, and runtime capability detection (`VideoEncoder.isConfigSupported`).

---

## Complete File & Phase Breakdown

### Core Baseline (Phases 0–3)
| File | Role |
| :--- | :--- |
| `index.html` | App shell, toolbar, viewport, timeline dock, and modal dialogs (`#codeDlg`, `#eqDlg`, `#vidDlg`, `#bridgeDlg`, `#charDlg`, `#proDlg`, `#mdlg`, etc.) |
| `style.css` | Dark-theme responsive layout, touch controls, dope sheet, graph editor, and code editor styling |
| `app.js` | Main Three.js r128 viewport, orbit/pan/zoom, transform gizmo, modeling tools, keyframe timeline, Dope Sheet, Graph view, `StudioAPI`, and `StudioHost` |
| `anim.js` | Pure animation math (keyframe sampling, easing/Bezier, layers, markers) — Node-testable |
| `mesh.js` | Editable mesh representation, vertex/edge/face operations, sculpt brushes, OBJ/STL/GLB/FBX helpers |
| `csg.js` | Boolean mesh operations (`union`, `subtract`, `intersect`) |
| `foundation.js` | IndexedDB persistence (`studio3d`), multi-scene management, autosave, version history, `.studio.json` backup/restore |
| `extras.js` | Asset library, quality settings, and optional GitHub Gist cloud sync |
| `sw.js` | Service Worker offline cache (`studio-v33`) |
| `manifest.json`, `icon-192.png`, `icon-512.png` | PWA manifest and app icons |

### Phase 4 — Code & Equation Engine + Video Export
| File | Role |
| :--- | :--- |
| `code.js` | Touch-first multi-tab code editor (`CodeAccess`, `CodeRunner`), syntax highlighting, find/replace, snippets, symbol bar, watch/log panels |
| `sandbox.js` | Safe Web Worker execution sandbox (blocks DOM, `fetch`, `XMLHttpRequest`, `WebSocket`, `indexedDB`, `localStorage`; enforces execution limits) |
| `mathlib.js` | Pure math library `M` (vectors, 4×4 matrices, quaternions, complex numbers, calculus/RK4 ODE solver, geometry generators, easing) |
| `equations.js` | Equation-to-3D/animation parser (explicit, parametric curves, surfaces, ODEs, physics templates) |
| `videoexport.js` | Offline frame-by-frame renderer (`VideoExport`) using `WebCodecs VideoEncoder` (H.264), PNG-ZIP (`fflate`), or WebM fallback |
| `mp4mux.js` | Lightweight in-browser MP4 muxer for silent H.264 video |

### Phase 5 — External AI Project Bridge
| File | Role |
| :--- | :--- |
| `apimanifest.js` | Single source of truth (`ApiManifest`) for the Studio scripting API, autocomplete, and AI compatibility validation |
| `bridgecore.js` | Compact project context exporter, AI reply parser, syntax/API checker, and line-by-line diff engine |
| `bridge.js` | Copy/paste AI workflow UI (`#bridgeDlg`) with review checkbox, apply, and rollback |

### Phase 6 — Materials & Lighting
| File | Role |
| :--- | :--- |
| `matlib.js` | Pure PBR material, procedural texture, node-shader, and light parameter validation logic |
| `look.js` | Materials, lighting, environment, and Three.js post-processing (`EffectComposer`, `UnrealBloomPass`) integration (`Look`) |

### Phase 7 — Physics & VFX
| File | Role |
| :--- | :--- |
| `physics.js` | Pure deterministic physics solver (`Physics`): rigid bodies, rope, cloth, soft body, particle fluid (PBF), shatter, and bake |
| `vfx.js` | Closed-form time-evaluated VFX particle layers (`Vfx`): fire, smoke, explosions, sparks |
| `simstudio.js` | Scene integration, simulation cache/bake, and Physics & VFX UI (`Sim`) |
| `physui.js` | Alternative standalone Physics & VFX dialog controller |

### Phase 8 — Character & Creature Animation
| File | Role |
| :--- | :--- |
| `rig.js` | Pure skeleton math (`Rig`): bone hierarchy, FK/IK solvers, retargeting |
| `face.js` | Pure facial rig and lip-sync engine (`Face`) |
| `character.js` | Character rig attachment, motion library, and UI (`Character`, `#charDlg`) |

### Phase 9 — Procedural Studio
| File | Role |
| :--- | :--- |
| `procgen.js` | Seeded procedural generators (geometry-nodes style, nature/plants, cosmic/planets) |
| `procstudio.js` | Procedural Studio UI, node graph editor, and asset library |

### Phase 10 — Movie Production Studio
| File | Role |
| :--- | :--- |
| `movie.js` | Pure multi-scene movie data model (storyboard, shots, transitions, multi-camera) |
| `audiomix.js` | Multi-track audio mixer (voice-over, music, volume envelopes) |
| `movmux.js` | MP4 muxer supporting H.264 video + optional AAC audio track |
| `movieexport.js` | Full movie renderer across shots, transitions, and audio |
| `movieui.js` | Movie Studio UI (`MovieUI`): storyboard, NLE timeline, audio, and render queue |

### Phase 11 — Professional Expansion
| File | Role |
| :--- | :--- |
| `pro.js` | Pure professional pipeline logic (shot/task tracking, collaboration, device profiles, render-farm prep) (`Pro`) |
| `plugins.js` | Sandboxed plugin API (`Plugins`) |
| `prodlg.js` | Pro Tools dialog UI (`ProUI`, `#proDlg`) |

---

## Running Locally & Testing

1. **Serve via HTTP** (Service Workers and Web Workers require HTTP/HTTPS, not `file://`):
   ```bash
   npx serve .
   # or
   python3 -m http.server 8080
   ```
2. **Open in Chrome** (desktop or Android) at `http://localhost:8080`.
3. **Node Unit Tests** (for pure-JS modules in `tests/`):
   ```bash
   node tests/anim.test.js
   node tests/physics.test.js
   node tests/foundation.sim.test.js
   ```

---

## Current Integration Note

All Phase 0–11 module files exist in the repository folder. Depending on which release snapshot of `index.html` and `sw.js` is active (currently wired for Phases 0–5, 8, and 11 in `index.html` / `sw.js`), ensure any optional phase modules you want active (`look.js`/`matlib.js`, `physics.js`/`vfx.js`/`simstudio.js`, `procgen.js`/`procstudio.js`, `movie*.js`/`audiomix.js`/`movmux.js`) are included in both `index.html` `<script>` tags and `sw.js` cache list `A` with a bumped cache version.

---

## Reference Specification

Design rules, Android Chrome constraints, and phase completion gates are documented in `3D Studio — Master Prompt v3 (Code → Animation → Video).pdf`.
