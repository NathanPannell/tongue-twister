# Play with a Friend: what to know before changing it

- **Three ways to connect, one interface.** `js/net.js` talks to a "link" (`send`, `close`, `onmsg`, `onclose`). PeerJS is the default, `api/room.js` is the optional relay, `test/net-sim.mjs` is the test wire. A new transport only needs `host()` and `join()`.
- **A win needs no permission, a loss does.** `GAME.finish` is wrapped: a win is announced at once, a loss waits until the buddy confirms they have not won. That is why the two phones cannot disagree.
- **Coordinates carry the sender's side.** Each phone puts its own player on the left, so the receiver mirrors x whenever the sides differ. The level itself is mirrored by `GAME.init` when `NET.guest` is true.
- **The guest follows the host's `GAME.clock`.** Anything timed must be a function of that clock, or traps and birds drift apart.
- **Clocks:** `performance.now()` differs between phones by hours. Never compare a buddy's time without `theirNow()`, which is null until the first ping returns.
- **Say goodbye, then close.** Closing a data channel right after sending drops the last message. Links wait 300 ms.
- **Changing messages?** Raise `V`. Two phones on different versions then get "refresh both" instead of a broken round. Leave `NS` alone, or they cannot meet to find out.
- **Relay:** each post carries every unconfirmed message, so a lost request costs time, never data. The table is created on first use.
- **Testing:** `node --test test/net.test.mjs test/friend.spec.mjs`. In the browser console, `NET.stats()` shows the connection kind, round trip and playback delay, and `simNet` changes the test wire.

- **Two 3D pages in one browser stall each other's frames.** Never check "is the game still running?" by reading the clock after a fixed wait; wait for the clock to pass a value, with a deadline. A freeze never reaches it, a slow frame only delays it.
- **`api/room.sql` must stay in `.vercelignore`.** Vercel refuses to build when two files in `api/` differ only by extension.
