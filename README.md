# Aurelia Vale — Beacon of the Five Roads ☀

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
![rank](https://make.fun/badge/best-open-world-game-20261224-0000/ccz070702/aurelia-vale/rank.svg)
![reward](https://make.fun/badge/best-open-world-game-20261224-0000/ccz070702/aurelia-vale/reward.svg)

Entry for the [make.fun best open world game bounty](https://make.fun/bounty/best-open-world-game-20261224-0000).

A complete, original open-world adventure that runs **fully offline** in a
desktop browser. The volcano beacon has gone dark, and the Five Roads of
Aurelia Vale feel longer already. Cross a 3600×2600 world of meadow, pine
forest, desert, snowfield and lake — on foot or on Biscuit the horse —
gather the five sun shards, clear the slimes from the Sunken Ruins, report
to Castle Aurelia, and relight the beacon.

![Title — the Old Windmill over Emberbrook Meadow](screenshots/1-title.jpg)
![Elder Maren gives the quest in Emberbrook Village](screenshots/2-village-quest.jpg)
![Galloping the castle road through the Snowfield](screenshots/3-riding-to-castle.jpg)
![Map of the Five Roads, route dashed to Gullspire](screenshots/4-map.jpg)

## Play

No install, no server, no network:

- Open **`game/index.html`** in any modern desktop browser, or
- `npm start` to serve the `game/` folder locally (Node 22.18+).

### Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move |
| Shift | Sprint (drains stamina on foot) |
| Space | Dash |
| F / mouse click | Sword attack |
| E | Talk · mount / dismount Biscuit · light the beacon |
| M | Full-screen map of the Five Roads |
| P | Pause |
| N | Sound on / off |
| R | Restart the journey |
| Enter | Start / advance dialogue |

## The quest

1. **A Village in Shadow** — talk to Elder Maren in Emberbrook Village.
2. **Five Sun Shards** — collect the shards at the windmill, ruins, desert
   oasis, snowfield pines and the Gullmere dock.
3. **The Keeper's Light** — deliver them to Keeper Wren at Gullspire
   Lighthouse.
4. **Slimes in the Ruins** — defeat 3 slimes haunting the Sunken Ruins.
5. **Ride for the Castle** — ride Biscuit to Castle Aurelia and report to
   Captain Ivo.
6. **Light the Beacon** — climb the volcano shrine and relight the Beacon
   of the Five Roads. Victory screen with your journey stats.

The quest tracker, compass diamond, golden route dots in the world and the
dashed route on both maps always point at the current objective.

## Features

- **A big, readable open world** — 3600×2600 pixels, five biomes
  (Emberbrook Meadow, Pine Forest, Sunscar Desert, Snowfield, Gullmere
  Lake) plus a volcano, six named landmarks (village, windmill, ruins,
  lighthouse, castle, beacon) joined by five roads that grant a speed
  bonus, so the world is crossable on foot or by horse.
- **A rideable horse** — Biscuit gallops with dust puffs and a streaming
  tail, is much faster than running, and waits where you dismount.
- **Living villages** — eight named NPCs wander their homes and talk;
  key characters carry the quest chain with multi-line dialogue.
- **Combat** — slimes hop after you and bite; your sword arc knocks them
  back, hearts drop and heal, and running out of health ends the journey.
- **Collectibles everywhere** — coins strung along the roads, hearts in
  the grass, glowing sun shards at the landmarks.
- **Day and night** — a four-minute cycle with golden hour, stars,
  fireflies, lit windows and a lighthouse beam that sweeps the lake.
- **Maps that help** — an always-on minimap and a full-screen map (M)
  showing biomes, roads, landmarks, shards, your horse and the dashed
  objective route.
- **Everything drawn and sung in code** — zero image or audio assets;
  seeded procedural decoration (pines, oaks, cacti, snowmen, flowers)
  makes the world identical on every visit, and WebAudio synthesizes
  pickups, sword swings, quest fanfares, birdsong and Biscuit's neigh.
- **Deterministic demo scenes** — `?shot=1..4` renders one reproducible
  scene (used for the screenshots above).

## Project layout

```
.
├── main.ts            # make.fun dossier entry (copies game/ + screenshots/, writes dossier.json)
├── vendor/
│   └── makefun-game.ts  # make.fun's dossier library, copied from the kit unchanged
├── package.json       # Node >= 22.18, check/start scripts
├── LICENSE            # MIT
├── game/              # static, offline-playable build
│   ├── index.html
│   ├── style.css
│   └── game.js        # the whole game: world, quests, combat, rendering, audio
└── screenshots/       # real captures from the running game
```

Architecture in `game/game.js`: a seeded world layout (`LANDMARKS`,
`ROADS`, `BIOMES`) painted once to an offscreen ground canvas
(`paintGround`), a six-stage quest state machine (`QUESTS`,
`advanceQuest`), player/horse/NPC/slime updates with circle colliders,
depth-sorted vector painters for every building and character, HUD +
minimap + full map, and a WebAudio synth for effects.

## Develop

```bash
npm run check   # syntax-check the game
npm start       # serve game/ locally on :8080
```

## License

MIT — see [LICENSE](LICENSE).
