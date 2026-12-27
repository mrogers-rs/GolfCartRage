# Golf Cart Rage

An open-world golf cart game set in Westbrook Village, Peoria, Arizona. Everyone is old. Everyone is sassy. See [docs/CONCEPT.md](docs/CONCEPT.md) for the concept.

## Run it

It is a static site with no build step. Serve `public/` with any web server:

```bash
npx serve public
```

To deploy on Cloudflare Pages, leave the build command empty and set the output folder to `public`.

## Controls

| Key | Action |
|---|---|
| W A S D or arrows | Drive or walk |
| Space | Brake and slide; swing in games |
| Shift | Rage boost |
| E | Talk, toss, fill up, play |
| F | Hop out, hop in, borrow a cart |
| H / C / R / M | Horn, camera, radio, map |
| Esc | Pause |

Phones get on-screen controls. Gamepads work too.

## What is where

| File in `public/js` | What it does |
|---|---|
| `world.js` | Map data, ground types, heights, streets, routes, collisions. No rendering |
| `actors.js` | Cart physics, walking, traffic, residents, HOA and Posse. No rendering |
| `missions.js`, `story.js` | The fifteen errands, the cast and their portraits |
| `sports.js` | Golf, tennis, pickleball, bowls, billiards, swimming, repairs |
| `ground.js`, `town.js`, `venues.js`, `vehicles.js`, `people.js`, `sky.js` | Drawing |
| `main.js` | Screens, input, camera, rules, saving |

Add `?debug` to the address for the `GCR` test object. `node tools/smoke.mjs` runs a quick check with no browser.

## Map data

`public/data/world.json` is made from OpenStreetMap by the scripts in `tools/`. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL; the derived `world.json` is under the same license. Shop names were removed and replaced with made-up ones.

three.js (MIT) and the Fredoka font (OFL) are included with their licenses. Carts, golfers and driving are adapted from Golf Cart Racing.
