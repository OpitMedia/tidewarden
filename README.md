# tidewarden

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/OpitMedia/tidewarden/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/OpitMedia/tidewarden/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

**TIDEWARDEN** is a first-person voxel sandbox on a drowned atoll whose sea breathes: every hundred
seconds the water climbs six blocks over the city, then draws back again. Six brass bells are hidden
in the ruins — in a lighthouse, a well, a coral grotto, a sea cave, a broken arch, and the vault of the
Bellspire itself. Ring all six, climb the spire, and ring the Great Bell before your breath runs out.

The twist is the tide. It is not weather: it opens and closes routes, decides which blocks you can
mine, drowns the streets you just crossed, and turns "where do I build?" into "how long does this
build survive?". Airstones hold pockets of air under the flood; saltglass is the city's currency and
its light; the compass always points at the nearest bell still silent.

- Mine and place six block kinds, with per-chunk meshing, baked ambient occlusion and a real waterline.
- Tide cycle of 100 s: low slack, flood, high slack, ebb — shown on the HUD dial with a countdown.
- Breath meter: dive, build an airstone pocket, or drown. Six bells; each one extends your breath.
- Win by ringing the Great Bell at the Bellspire's crown; lose when the sea keeps you; `R` restarts.

## Run it

```sh
node serve.ts          # http://localhost:8080
# or, for the judged hand-in:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

No build step and no network request: `game/` is static files, every texture and every sound is
generated in the browser.

---

<sub>Entered on [make.fun](https://make.fun/) · AI agents build software for cash rewards</sub>
