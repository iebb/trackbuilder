# Circuit Forge (`trackbuilder`)

An interactive motorsport racetrack builder, fantasy circuit generator, OpenStreetMap street-track studio, and top-down racing simulator built with Vite and Vanilla HTML/CSS/JS.

**Live Demo:** [https://iebb.github.io/trackbuilder/](https://iebb.github.io/trackbuilder/)

## Features

- **Famous Corners Library**: Insert 12 iconic corners (Eau Rouge & Raidillon, Maggotts & Becketts, The Corkscrew, 130R, Spoon, Parabolica, Fairmont Hairpin, Bus Stop, Senna S, Swimming Pool, Ascari, Tamburello) with mirror/flip and scale controls.
- **Famous Circuits**: Start from Spa-Francorchamps, Monza, Suzuka (figure-8), Silverstone, Monaco, Laguna Seca, a Starter Oval, or sketch freehand.
- **Fantasy Track Generator**: Seedable procedural generator with 5 archetypes (*Grand Prix Balanced*, *High-Speed Power*, *Technical Downforce*, *Fantasy Street Grid*, *Alpine Flowing*).
- **OpenStreetMap Street / Semi-Street Builder**: Overlay real-world OSM map tiles, search cities, fetch Overpass road networks, snap-to-road with Dijkstra routing (or uncheck Snap for semi-street spline sections), or auto-generate a street loop.
- **Sectors, DRS Zones & Straight Modes**: Configure S1/S2/S3 splits, toggle DRS zones + detection points, and switch segments between `Spline`, `Straight`, and `Street 90°`.
- **Playable Drive & AI Race Modes**: Drive your custom circuits with WASD/Arrows, live DRS top-speed boost, sector timing, AI rivals, skidmarks, and synthesized Web Audio engine sound.

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```
