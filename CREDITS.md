# Credits

## Character models — CC0 1.0 (public domain)

The adult characters in `assets/characters/` are low-poly models by
**Quaternius** (https://quaternius.com), released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| File | Original model |
| --- | --- |
| `man_explorer.glb` | Quaternius "Adventurer" |
| `woman_explorer.glb` | Quaternius "Hooded Adventurer" (sword removed) |
| `man_casual.glb` | Quaternius "Worker" (Animated Human) |

They were taken from the optimized copies in the npm package
[`@netforge/asset-library-files`](https://www.npmjs.com/package/@netforge/asset-library-files) v0.2.0.
That package's NOTICE lists them as Quaternius CC0 models from Poly Pizza
(https://poly.pizza/u/Quaternius). For this game, the unused animation clips and
props were removed, and the files were re-compressed with meshopt.
CC0 does not require credit, but thank you, Quaternius!

## Code libraries

- **three.js** r187: MIT License, © three.js authors. See `js/vendor/THREE_LICENSE.txt`.
  `js/vendor/three-addons.min.js` bundles three.js's GLTFLoader and SkeletonUtils (MIT).
- **meshoptimizer** decoder (bundled in `three-addons.min.js`): MIT License,
  © 2016-2026 Arseny Kapoulkine.

## Everything else

The island, buildings, fish, rods, hats, sound effects and music are made in code
for this game (procedural Three.js models and WebAudio synthesis).
