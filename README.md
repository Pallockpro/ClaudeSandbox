# 🎣 Lucky Lagoon 3D

A 3D fishing game that runs in the browser: on PC, Mac, iPad and phones.
Cast your line from the dock, win the reeling mini-game, sell your catch at the
fish market, and spend the coins on better rods, bait and clothes. Rarer fish
give more XP, which raises your rank.

Built with [three.js](https://threejs.org). There is no build step and no
server: it's plain HTML, CSS and JavaScript modules, so GitHub Pages can host it.

## Features

- **Characters**: pick a man or a woman (adult, rigged and animated 3D models).
  Choose skin, hair colour, a hat and an outfit, and recolour the clothes.
  Marina, the woman, was modelled from scratch in Blender: long hair, a choker,
  anime-style eyes and her own idle, walk, run, wave and cheer animations.
- **Low-poly style**: faceted, flat-shaded island, props and characters, and a
  faceted ocean. Turn on **Retro pixels** in the ⚙️ menu for a chunky low-res look.
- **6 save slots**: each character has its own coins, gear, bucket, fish index
  and rank. Everything saves automatically in the browser (localStorage).
- **37 fish in 7 rarities**: Common, Uncommon, Rare, Epic, Legendary, Mythic and
  **Secret**. Some appear only by day or by night, and one needs a special bait.
  Rare "shiny" fish are worth 3×.
- **RNG luck system**: total luck = rod × bait × rank bonus × perfect-cast bonus.
  Higher luck makes rarer fish more likely; the Index → Luck & Odds tab shows the live odds.
- **Clicking mini-game**: tap fast and hit the moving green zone for perfect pulls
  and combos before the fish escapes. Harder fish fight harder.
- **Tackle Shop**: 10 fishing rods (more luck, more pulling power, flashier looks),
  7 baits and bigger buckets.
- **Fish Market**: sell fish for coins based on species, rarity and weight.
  You can lock favourites so they never get sold.
- **Fish Index**: every species you have discovered, with records and hints for secrets.
- **Ranks**: 11 ranks from Rookie to Lord of the Lagoon. Rarer fish give much more XP.
- **Wardrobe**: buy outfits and hats.
- **Day and night**: an 8-minute cycle with lanterns, a campfire, a lighthouse and stars.
- **Sound**: synthesized sound effects, ambience and music, each with its own volume slider.

## Controls

| | PC / Mac | iPad / phone |
| --- | --- | --- |
| Move | WASD / arrow keys, or click the ground | Joystick (bottom-left), or tap the ground |
| Camera | Drag to look, scroll to zoom | Drag to look, pinch to zoom |
| Interact | **E** or click the prompt | Tap the prompt button |
| Cast | Hold and release click or **Space** | Hold and release the big button |
| Hook / reel | Click or **Space** | Tap |

Tip: let go of the cast while the meter is in the green zone for a **perfect cast** (+20% luck).

## Play it on GitHub Pages

1. On GitHub, open the repository → **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Pick the branch with the game (for example `main`) and the **/ (root)** folder, then **Save**.
4. After a minute or so the game is at `https://<your-username>.github.io/<repo-name>/`.

## Run it locally

Browsers block ES modules on `file://` URLs, so serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Project layout

```
index.html           page + UI markup
css/style.css        all styling (responsive for PC, iPad and phones)
js/main.js           renderer, game loop, boot
js/world.js          island, dock, water, sky, day/night, buildings, NPCs
js/player.js         movement, camera, mouse/touch/keyboard input
js/fishing.js        casting, bites, reeling mini-game
js/game.js           economy, luck/RNG, XP and levels
js/data.js           fish, rods, bait, outfits, hats, ranks
js/save.js           save slots (localStorage)
js/humans.js         loads and rigs the adult character models
js/models.js         characters, hats, rods, fish
js/ui.js             menus, shop, market, index, ranks, HUD
js/audio.js          WebAudio sound effects and music
js/thumbs.js         small 3D pictures for menus
assets/characters/   character models (Marina made in Blender, men CC0)
js/vendor/           three.js and its loaders (MIT)
tools/blender/       Blender script that builds Marina from scratch
```

## Credits

Marina, the woman, was built from scratch in Blender (`tools/blender/build_marina.py`). The men are by Quaternius (CC0), and three.js is MIT-licensed.
See [CREDITS.md](CREDITS.md) for details.
