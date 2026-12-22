/* global T, on */
// Dev only: stands in for the gameplay file while it does not publish __game.hud yet, and forces HUD states for tests and screenshots.
// force(page, { hud: {...}, death: 'trap', result: {...} }) overrides what the game says until it is called again.
export async function stub(page) {
  await page.evaluate(() => {
    const g = window.__game, F = window.__force = {};
    const legacy = !GAME.publishHud;
    if (legacy) {                                           // build-night gameplay: hide its own canvas HUD and button
      GAME.hud = () => {}; if (GAME.twBtn) GAME.twBtn.style.cssText = 'display:none';
      GAME.pickKs = () => [g.look.me, g.look.buddy];
    }
    on('update', () => {
      if (legacy) { const me = GAME.me(), b = GAME.buddy(me), up = y => Math.max(0, Math.min(1, y / T.FINISH)); GAME.popT = 0;
        g.hud = { toTop: Math.ceil((T.FINISH - me.y) / 5), progress: up(me.y), buddy: up(b.y), water: up(GAME.water), time: GAME.el, canTwist: GAME.canTwist(me), atGap: !GAME.next(me, me.y - 1.2), tip: GAME.el < 4 ? 'climb' : null, meK: me.k, buddyK: b.k, buddyName: 'Buddy', danger: me.y - GAME.water < 45 ? 1 : 0 }; }
      if (F.hud) Object.assign(g.hud, F.hud);
    });
    on('over', () => { if (F.result) g.result = { ...g.result, ...F.result }; });
  });
}
export const force = (page, f) => page.evaluate(f => { Object.assign(window.__force, f); if (f.death) window.__game.death = { cause: f.death, t: window.__game.t }; if (f.hud && window.__game.hud) Object.assign(window.__game.hud, f.hud); }, f);
