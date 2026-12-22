# Gameplay notes

- **Tune by measurement.** `test/game-harness.mjs` plays the real `js/game.js` headlessly with bots (trivial, masher, careful, average person). Change a number in `T`, run `node --test test/game.test.mjs`, read the printed times. Pace comes from the height, the sling time and the hazards, never from slow controls.
- **Two moves, two risks.** A sling is quick but commits you: it can come down on a trap that has just shut. A reel is safe under traps (you hang until they open) but spends longer in a bird's path.
- **Gaps.** They alternate sides, are at most two rungs long, and leave at least two shared rungs in between. Whoever is stuck, the other can always pass them. With one player left, both ladders become climbable.
- **Waiting is the fun killer.** When you stand at a gap below a slow buddy, the CPU twists up to you, even in mid-air, and gets slung past. That keeps the wait near 1 s at most.
- **Water** = a straight schedule that covers the top at 75 s, plus a rubber band behind the lowest human. It speeds up when you run away and eases off when you are caught out.
- **Time.** Traps, birds and water read `GAME.clock` only. The hit-pause lives inside `GAME.update`, so the clock keeps running through it and two phones stay in step.
- **Two phones.** Ladder 0 belongs to the host. The guest builds the same tree mirrored, so everybody sees themselves on the left. Positions on the wire therefore need `x` and `vx` negated for the friend.
- **Warm-up.** Every hazard is built once and its shaders compiled at load. Without it the first bird cost a half-second hitch in the middle of a climb.

## Chameleon and sound wiring
- The model reads `vy` 30 as flat out, so the game sends half its own units. The turn at the top of the arc then shows as a pose of its own.
- `SEAT.LIFT` raises the model so its feet (`CHAM.foot`) rest on the leaf. If the feet move, change this number only: it is drawing, not physics.
- A buddy's tongue holds the tail (`gripOf`): behind a level body, below one shooting upwards. Aimed at the chest, it looked like the other chameleon's own tongue.
- Every arrival on a branch sends `land`, because the song's melody moves one note per landing. The buddy's sounds go out with `{ far: true }`.
- Tests share one GAME object. Anything a scene replaces must be put back, or later tests quietly run without it.
