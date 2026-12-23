# Tongue Twister

**[Play it](https://tongue-twister-lime.vercel.app)**

A co-op climb for two chameleons. Sling yourselves up the tree by your tongues, twist past your buddy at the gaps, and reach the sky before the water does. A round takes about a minute. Phone first, and it plays on a computer too.

Built live in 60 minutes at **Vibers League VBL 002** on December 12, 2026, then polished. The original entry is [vbl-002](https://github.com/NathanPannell/vbl-002).

![Tongue Twister](og.png)

## How to play

| | Phone | Keyboard |
|---|---|---|
| Sling to your next branch | Tap | Space or Up |
| Reel in for a soft landing | Hold | Hold |
| Drop a branch | Swipe down | Down |
| **TONGUE TWIST** past a gap, off your buddy | The button | T or Enter |
| Pause / sound | Buttons | P / M |

Climb the branches of your own colour. When your side runs out, your buddy is your ladder. If either of you reaches the top, you both win.

## Host it

The game is plain files: no build step, no server, no keys. Copy the repository to any static host and open `index.html`.

- **Vercel:** import the repository and deploy. `vercel.json` has the settings.
- **Netlify, Cloudflare Pages, GitHub Pages:** import the repository, choose no framework, leave the build command empty, and serve the root folder.
- **Under a sub-path** such as `yoursite.com/games/tongue-twister/`: works as is, every URL is relative.
- **In an iframe:** `<iframe src="…/tongue-twister/" allow="autoplay; clipboard-write; web-share; fullscreen"></iframe>`

You only need `index.html`, `manifest.webmanifest`, `og.png`, `icons/`, `css/`, `js/` and `vendor/`. Add `api/` if you want the optional relay described below. Everything else is for development.

Link previews need the full address of your copy. On Vercel, `scripts/site.mjs` fills in the project's own address when it deploys; set `SITE_URL` if players reach the game at another one, and `WEB_ANALYTICS=1` if you turn on Vercel Web Analytics. Elsewhere, put the full address in the `og:image` tag in `index.html`.

### Play with a Friend

Works with no setup, using WebRTC and the free public [PeerJS](https://peerjs.com) services. Nothing below is contacted until a player opens Play with a Friend:

- `0.peerjs.com` pairs the two phones by room code.
- `stun.l.google.com` helps them find a direct route to each other.
- `eu-0.turn.peerjs.com` and `us-0.turn.peerjs.com` pass the game's messages along if there is no direct route.

If your site has a content security policy, allow `connect-src https://0.peerjs.com wss://0.peerjs.com`, `img-src data:`, `font-src data:` and `style-src 'unsafe-inline'`.

Some mobile networks block all of that. To cover those too, deploy on Vercel with a Postgres database on [Neon](https://neon.tech): set `DATABASE_URL`, and redeploy. The relay makes its own table, and the game looks for it at `api/room` next to its `js/` folder, so under a sub-path the function has to be served there too. Without it, a pair who can't connect are told so and each can play with the CPU buddy.

## Develop

```
npm ci
npm start               # http://localhost:5180
npm test                # rules, level fairness, netcode
npm run test:browser    # the real game in headless Chrome (NO_DRAW=1 on a machine without a GPU)
npm run lint
npm run shots -- out --scene home,play,win --auto --sheet sheet.jpg
```

`docs/CONTRACT.md` explains how the files fit together. Add `?y=60` to start higher up the tree and `?quality=0` to `3` to fix the graphics level.

## Credits

Made by [Nathan Pannell](https://github.com/NathanPannell) with Claude Code. All art, animation, music and sound are generated in code. Uses [three.js](https://threejs.org) and [PeerJS](https://peerjs.com) (MIT), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), and the fonts Lilita One and Nunito (SIL Open Font License).

MIT licensed. See `LICENSE`.
