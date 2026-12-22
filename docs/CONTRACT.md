# How the pieces fit

Plain scripts share one global scope and load in the order listed in `index.html`. There is no build step. Every URL is relative, so the game runs from any path, inside an iframe, and with no backend.

## The game in one paragraph

A 60-second co-op climb for two chameleons. You climb the branches of your own colour on your side of the tree; your buddy climbs theirs. **Tap** slings you to the next branch, **hold** reels you in for a soft landing, **swipe down** drops one branch. Each side has gaps too big to jump: when your buddy is above you, **TONGUE TWIST** yanks you to them and slings you past. Flytraps snap on a rhythm and birds cross; both knock you into a fall you can catch. The water rises behind you. When either of you reaches the top, you both win.

## Who owns what

| File | Role |
|---|---|
| `js/game.js` | Rules, level, physics, CPU buddy, camera, placing 3D objects. Draws no text. Publishes `__game.hud`, `__game.result`, `__game.death`. |
| `js/net.js`, `css/lobby.css`, `api/` | Play with a Friend: lobby, pairing, state sync, reconnects. |
| `js/cham.js` | `CHAM`: the chameleon model, tongue and poses. |
| `js/world.js` | `WORLD`: tree, branches, flytraps, birds, water, goal, sky. |
| `js/music.js` | `MUSIC`: song, ambience, sound effects. |
| `index.html`, `css/shell.css`, `css/ui.css`, `js/ui.js`, `js/shell.js`, `js/frame.js`, `js/main.js` | Page, screens, HUD, input, state machine, loop. |
| `js/world3d.js`, `vendor/`, `scripts/`, `test/`, CI | Engine, quality levels, tools. |

## Shared facts

- Physics units x 0.2 = 3D units. Tree is the plane z = 0, x in [-8, 8]. `T.FINISH` (physics) is the top; `WORLD.build` gets `{ top: T.FINISH * 0.2 }` and must look right for any top from 100 to 200.
- A clean run takes a first-time player 45 to 60 s. The water always reaches the top by 75 s: that is the hard limit on a round.
- Colours: six chameleon colours in `CHAM.cols`. `__game.look = { me, buddy }` holds the two colour indexes and they always differ. Branches on a side match the chameleon who climbs it, and the two sides also differ in shape, so nobody needs to tell colours apart.
- Local player is always on the left and always `players[0]`.
- No screen shake above 1 unit. No text over the chameleons. Respect `prefers-reduced-motion`.
- localStorage and sessionStorage can throw (iframes): always try/catch. Keys start with `tt-`.

## Calls

`asset('NAME', 'fn', ...)` is the only way game code calls art and audio. Missing or throwing means a placeholder, never a crash.

- `CHAM.build(W3, k) -> Group`, `CHAM.pose(g, { t, state, dir, ang, speed, tongue, side, vy, load, bonk, look, charge }) -> true when it drew the tongue`
  - `state`: `idle` `sit` `reel` (tongue attached, being pulled) `fly` (slung, `vy` tells rising or falling) `twist` (being slung past the buddy) `drop` `fall` (knocked) `out` (floating in the water) `cheer` `sad`. Unknown states fall back to the closest one. The old names `swing` and `dead` still work.
  - `tongue`: mouth-to-target vector `{ x, y, z, thick }` in the group's space, or null; `thick` when it holds the buddy. `look`: world-space point to look at, or null.
  - The body colour never changes with speed. Speed shows as stretch, pose and soft streaks.
- `WORLD.build(W3, { top })`, `.anchor(W3, { side, col })`, `.trap(W3, { side, col })`, `.bird`, `.goal`, `.water`, `.pose(g, kind, { t, side, open, warn, grabbed, aimed, dir })`, `.update(t, camY, { water })`
  - `warn` 0 to 1 rises in the last 0.5 s before a trap snaps shut. `aimed` is the branch the next tap goes to.
- `MUSIC.init(ctx, dest, { muted })`, `.start(seed)`, `.stop()`, `.intensity(0..1)`, `.danger(0..1)` (water close), `.mute(bool)`, `.duck(bool)` (paused)
  - `MUSIC.sfx(name, ...)`: `thwip` `grab` `land` `fling` `twist` `gap` (nothing to grab) `bonk` `squawk` `chomp` `snapwarn` `splash` `win` `lose` `countdown` `go` `ui`

## `window.__game`: what the UI and tests read

- `state`: `title` `play` `over`; `paused`; `mode`: `cpu` `friend`; `t`; `players`
- `hud` (fresh each frame in play): `{ toTop, progress, buddy, water, time, canTwist, atGap, misses, aim, tip, meK, buddyK, buddyName, danger }`. `progress`, `buddy` and `water` are 0 to 1 up the tree. `tip` is null or one of `climb` `swipe` `twist` `wait` `trap` `bird`: which lesson to show now. `misses` counts taps at a gap that could reach nothing; `aim` is the next branch `{ x, y }` or null.
- `death`: `{ cause: 'trap' | 'bird' | 'flood', t, gap }`, a new object for each event; `gap` is true when I drowned stuck at a gap
- `sticker`: `{ cause: 'twist' }`, a new object each time my buddy slings me: the UI shows a comic sticker
- `result`: `{ win, why: 'sky' | 'flood' | 'time', time, height, best, newBest, twists, finisher: 'me' | 'buddy' }`
- `actions`: `play(mode)` `again()` `home()` `pause()` `resume()` `twist()` `mute(bool)` `colour(k)`

The game never draws text or buttons; the UI never changes game state except through `actions`.

## Tone

Co-op and cheerful: "Climb again", never "Rematch"; "You made it!", never "WE WIN"; "Splash! So close", never "WE LOSE". Few words, big and readable. No pixel art, no clutter.
