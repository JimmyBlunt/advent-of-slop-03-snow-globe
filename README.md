# Snow globe: Forchheim im Schnee

Day 3 of [Advent of AI Slop](https://advent-of-slop.quesma.com), "Snow globe".

**Live:** https://jimmyblunt.github.io/advent-of-slop-03-snow-globe/

A snowstorm of racing clouds and blown snow dies down and opens onto a winter clearing at night. In the middle stands a
glass snow globe holding the old town of Forchheim in Upper Franconia, built like a model railway miniature: the
timber-framed town hall with its Advent calendar windows (windows up to today are open), St. Martin's church with its
tall spire, the Kaiserpfalz, a tower of the town wall, the Wiesent with a bridge, a Christmas market and a little
steam train running round the town. Two children build a snowman, and two others go sledging down a hill.

Move the mouse over the globe and a large glowing hand reaches down from the sky. Press and hold, and it grips the
globe. The globe then follows the mouse, and the snow inside whirls up with the motion and settles slowly again.
The mouse wheel zooms in on the miniature. On a phone, touch and drag the globe.

## How it works

- [three.js](https://threejs.org): cel-shaded (toon) materials with ink outlines for the vector look; all buildings,
  figures and textures (facades, faces, clock, name plate) are made in code, with no image files.
- Glass: physically based transmission plus a shader shell for rim light, reflections, rainbow sheen and sparkles.
- Snow in the globe: about 2,600 flakes and glitter, simulated on the CPU. They sink through the liquid, settle
  on the roofs and the ground, and are lifted by the globe's acceleration and the swirl it leaves behind.
- Post-processing: bloom, a tilt-shift blur that makes it look like a photo of a miniature, and a full-screen
  storm shader for the intro.
- On the horizon: the Walberla with its chapel.

## Sources

- [three.js](https://github.com/mrdoob/three.js) (MIT licence), with its post-processing add-ons.
- No external data, pictures or sounds. The town is modelled freely after Forchheim's landmarks.

## How it was made

- Model: Claude Opus 5.5
- Agent: Claude Code, in VS Code
- Tokens: an estimate, as the session gave no exact count: about 3 million input tokens (most of them cached) and
  about 70,000 output tokens.

## Development

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build
```

URL flags for checking states without a mouse: `?skip` (no intro), `?hover` (hand shown), `?grab` (hand grips),
`?shake` (shakes by itself), `?it=5` (intro frozen at 5 s), `?zoom=2.6`, `?noglass`, `?shot` (no hints).
