# How Propergander is put together

A 3D multiplayer prop hunt. Props disguise themselves as furniture; hunters
stamp anything suspicious. The setting is the fictional, very silly Ministry of
Furniture: no real-world politics, symbols or people.

## Shape

- `shared/`: rules, message types, physics, props and maps. Runs in Node and the browser.
- `server/`: one Node process serving the built client, the HTTP API and `/ws`.
- `client/`: Vite + three.js, no UI framework.

Files marked `CONTRACT FILE` are the interfaces between modules.

## Authority and movement

The server owns everything. Clients simulate their own movement with the same
`CollisionWorld.step` at a fixed 60 Hz, send the `InputCmd`s, and on each
snapshot rewind to the server's state and replay unacknowledged commands. The
server runs at most 60 commands per second per player (with a small burst
allowance), so sending faster does not move faster. Other players are drawn
`INTERP_MS` in the past; shots are checked against that past.

## Round flow

lobby -> loading -> hiding -> hunting -> roundEnd -> (loading | matchEnd -> lobby)

- **loading**: server sends `round`; clients load the map and answer `loaded`.
- **hiding**: props pick disguises; hunters are frozen, blindfolded, and are sent no prop data.
  Props are sent nobody either: no players, no one else's decoys, taunts or disguises, and no flying
  props' cameras. So a changed page cannot show where the others hide, and a caught prop who joins
  the hunters does not know it. As two may pick the same spot, `server/game/crowd.ts` moves them
  apart at the end. It walks one of them aside, so never into or through a wall; with no room
  within about four metres they stay.
- **hunting**: props win if any survive the clock; hunters win by catching all.
- Hitting an innocent object costs a hunter health. A hunter at zero health is out for the round.
- Hunters rotate between rounds so everyone gets a turn. A player may prefer a
  side in the lobby: preferring hunter makes their turn come round three times
  as often, preferring prop a third as often. It never changes how many hunt.

## Game modes

`RoomSettings.mode` is the room's game mode, one of `MODE_IDS` in `shared/modes/index.ts`. The host
picks it in the lobby and the host menu, with a line that says what it is; during a match it counts
from the next round, like the map, so `RoomState.mode` is the one being played. `classic` is the
default and plays as the game always has. Only modes marked `built` are offered, and the server takes
no other.

A mode is three files with its id as their name, and the lists that join them already name all six:

| File | Holds |
| --- | --- |
| `shared/modes/<id>.ts` | `info`: name, the host's one line, `built`, the rules it sets itself (`fixed`, which the lobby then hides) and `minPlayers`. Also the shape of its HUD state and any numbers both sides need. |
| `server/game/modes/<id>.ts` | `mode.create(room)`, called at the start of every round. It returns the hooks, and keeps the round's state in its closure. |
| `client/modes/<id>.ts` | What the HUD shows differently (`hud`), the wording and sounds of its events (`event`), and one panel of its own if it needs one (`panel`). Also `tag` (the words over another player, or none), `solids` (what stands in the way besides the map) and `hunterTaunt` (a hunter's taunt key sends the mode message `taunt`). |

To build one, write those three files and set `built: true`. Nothing else has to change, so modes
built side by side do not collide.

`server/game/modes/api.ts` lists the hooks, all optional, with what each is told and may answer:

| Hook | When `Room` calls it |
| --- | --- |
| `roles` | Sides are drawn: the mode may choose them itself, from the fair rotation it is handed. |
| `hideSeconds`, `huntSeconds` | The length of each phase, in place of the settings. |
| `roundStart`, `huntStart`, `tick` | Hiding begins, the hunt begins, and every tick of both. |
| `mayFly` | A prop wants to pin itself and fly its camera; the mode may refuse. |
| `mayShoot`, `hit`, `catch`, `caught`, `hunterDown`, `taunted`, `tauntFrom` | A stamp is fired, strikes a player, takes their last health (`catch` replaces the usual outcome and points, `caught` follows it), a hunter runs out of health, a prop taunts. |
| `targets`, `struck`, `megaphone` | `targets` lists things a stamp can strike besides the props: each is sent with the players as a prop under a made-up name, to everyone who is sent props, and bots try them like objects. `struck` is told when a stamp strikes one; answering false means the stamp was not fired, so nobody sees it and it is not spent. `megaphone` follows a hunter's megaphone. |
| `winCheck`, `roundEnd` | Whether the round is over, in place of the usual check, and the last word on a result however it was decided. |
| `view` | The mode's state for one player's HUD, sent in `snap.mode` when it changes. |
| `spared` | Whether stamps do nothing to a player just now, so that bots leave them alone. |
| `errand` | Where a bot prop has business. It sneaks there, freezes while watched, and hides in between (`BotView.errand`). |
| `act` | A `mode` message from a player: `{ t: 'mode', kind, n?, id?, pos? }`, checked for shape in `validate.ts` and for sense by the mode. |
| `bot` | A bot is about to act; the mode may have it do something else. `BotView` carries `mode` and `modeView`. |

A mode touches the room only through `ModeRoom` (clock, players, `decoys`, `setClock`, `emit`, `event`, `setRole`,
`respawn`, `endRound`, `noise`, `taunt`; and for props `land`, `loseTrack` and `putOut`) and players through `ModePlayer`. A result may name its winners one by one
(`RoundResult.winners`), for modes where players win and not sides, and bring its own `headline` and
`text`; experience follows `winners`. Mode events travel as `{ e: 'mode', mode, kind, ... }`. If a mode
needs more, add an optional hook or method there, call it from `room.ts`, and add it to this table.
`tests/game-modes.test.ts` tries the hooks with a made-up mode.

**Outbreak** (`outbreak`): one hunter starts and everyone caught joins the hunt. The clock counts
its own seconds, which pass faster with every catch, slowly at first and up to three a second with one survivor left
(`outbreakRate`); the server shortens the phase to match, so the time shown never jumps. Survivors
win when it runs out, and a sole survivor is named the winner. If nobody survives, the first hunter
and everyone who caught somebody win. A hunter who stamps away their health starts again at the
hunters' spawn and cannot stamp for a few seconds, so the hunt cannot end by itself.

**Hide and Hunt** (`hide_and_hunt`): everyone hides at once, as a prop, and nobody is blindfolded.
When the hunt begins each disguise stays where it stood as a statue, and its player becomes a
hunter at the hunters' entrance, who cannot stamp for three seconds. Whoever chose no disguise
leaves the kind of object that stood nearest. The rules are in `server/game/hide-and-hunt.ts`,
without the room, and `server/game/modes/hide_and_hunt.ts` joins them to it.

- One stamp finds a statue, for the points of a catch. Its owner keeps hunting. A hunter who stamps
  away their health is out, but their statue stays in play.
- A stamp that would strike the hunter's own statue is not fired at all, and their page says so.
- A hunter who stays within `GUARD_RADIUS` of their own statue for `GUARD_GRACE_MS` in all has it
  taunt, and again every `GUARD_REPEAT_MS` while they stay. Statues also taunt by themselves as
  props do, and at a megaphone. The taunt key has the hunter's own statue taunt, for a prop's points.
- The round ends with one statue left (its owner wins, with `SCORE_LAST` on top of the points for
  surviving), when time runs out or no hunter has health left (everyone still standing shares the
  win), or when the last statues leave with their players (nobody wins).
- A statue is sent as a prop under a name made up like the cheat checks' bait (`ghostId`), never
  its owner's id. Only the owner is told which is theirs (`view.mine`); spectators are told all
  (`view.owners`). So a changed page learns no more than in Classic: which objects are players'.
- Statues and decoys are solid during the hunt, or walking into things would show which are not
  furniture. `CollisionWorld.setSolids` holds such boxes apart from the map: movement meets them and
  rays pass through. The server sets them in the mode and the page in `solids`, from the same
  numbers, so the two agree on where a player stands.

**Hot Potato** (`hot_potato`): there is always exactly one hunter, and whoever is caught takes over.
Every player has a clock (`StampClock`) that runs while they hunt, and the shortest time wins, level
on whole seconds going to whoever taunted most of their own accord. The numbers are in `HOT_POTATO`.

- After a catch the old hunter is a prop where they stand, and cannot be caught back for `safeMs`. The
  new one starts at a hunters' spawn, blindfolded for `foldMs` while their clock already runs.
- A hunter without health is never out: they wait `deskMs` under the blindfold and carry on.
- A hunter who leaves, loses the connection for `awayMs` or does nothing for `idleMs` drops the stamp.
  It goes to whoever has hunted least, and a player who dropped it has `quitCostMs` added.
- When one turn drags on, props are made to taunt more often (`quietFor`).

`ModeRoom.fold(hunter, ms)` is that blindfold, for any mode. Until `ModePlayer.foldedUntil`
(`SelfSnap.foldedUntil` in the page) the hunter can neither move, stamp nor use the megaphone, and
**the server sends them no props and no events that would give one away** (`PROP_EVENTS`), as while
hiding. `ModeHud.blindfold` words it. `ModePlayer.autoTauntAt` is when a prop is next made to taunt.
`tools/sim-hot-potato.ts` plays rounds with bots and prints the turns; `MODE=hot_potato npx tsx
tools/sim-cheats.ts` tries the cheat checks in the mode, and `tools/playtest-hot-potato.ts` plays a
round in Chrome.

**Musical Chairs** (`musical_chairs`): 45 seconds into the hunt, and every 45 after that, music plays
for 15 seconds. When it stops, a prop must be another kind of object than when it began, and at least
8 m from where it stood. Each prop is sent its own old place in the mode's `view`, and the page works out
from that what is still to do. One that made it gets 20 points; one that did not loses half of full
health and blurts out a taunt, so a second miss puts it out (`putOut`), with nobody credited. The
numbers are in `shared/modes/musical_chairs.ts`.

- For the first 10 seconds sheet music covers every hunter's view; bot rounds with 5 gave hunters nearly
  every round, and 10 came near Classic. It is the same cover as leaflets
  (`blindedUntil`), so the server sends hunters no props meanwhile and the check for a hidden cover holds.
- When the music starts, flying props are put back in their bodies, and they cannot fly again until they
  have done what they must. Taunts that would fall due while it plays wait until after it.
- No music starts that would leave under 10 seconds after it, so a hunt under 70 seconds has none.
- The page plays the tune (`ModeHud.tune`, sound `tune_change`) in place of the round's music. An admin
  can replace it and the scratch that ends it (`music_stop`).

**Prop Heist** (`heist`): the props win by stealing golden eggs, and the hunters by running out the
clock. A prop steals one by staying beside it for three seconds, with no button, so touch and bots do
the same as a keyboard; being hit starts it over. A caught thief goes back to a props' spawn far from
the hunters, and for ten seconds cannot be stamped or steal. `eggGoal` follows the props, the hunters
and the length of the hunt, and was measured with `tools/playtest-bots.ts <map> 4 9 heist`.
`server/game/heist.ts` finds the places: open floor on the bots' grid that can be walked to and away
from, with objects around, so any map will do, imported ones too. That is why the mode sets
`ModeDef.needsNav`, which has the grid built even when no bot plays. Only props get markers over the
eggs. Everyone hears a theft, and hunters see the place for six seconds; the thief is not named. An egg
rocks while it is stolen, and only those within 12 m are told. A page draws eggs from
`ClientMode.scene` and markers from `ClientMode.marks`, which any mode may use.
`tools/playtest-heist.ts` plays it in a browser and `tools/heist-spots.ts` lists the places on a map.

## Spectators

The host turns on `RoomSettings.allowSpectators`, which is off by default and may be
changed at any time. Turning it off sends the spectators out. They join with `watch`
instead of `join`, and the server accepts only a Discord identity, never one that is
banned or removed. They are in `RoomState.watchers` and not in `players`, so they
take no player's place and change neither the number of hunters nor the start. A
room holds `MAX_WATCHERS`. (The role `spectator` is something else: a player who is
out, or waiting for the next round.)

The client flies the camera through walls and sends `camera`; the server keeps it near
the map and passes it on in `snap.cameras` to props and spectators. **Hunters are never
sent a camera**, not even once they are out. As spectators may tell their friends what
they see, they are sent no props while those hide. Once the hunt is on they see the name
over every prop, whatever `propNames` says. During a round, what
spectators say or write reaches only other spectators. `tools/playtest-spectators.ts`
plays a round with two of them.

A disguised prop can fly too, whatever the host set: `fly` pins the disguise
(`SelfSnap.flying`) and the server holds the body still. It stays a target, and taunts,
decoys, leaflets and the player's voice come from it. The flight ends when the player
asks, lets go of the angle, is hit or drops out, and when the round ends. Spectators are
sent such a camera only once it is `CAMERA_CLEAR` metres from its prop, or it would
show them which object is the player.

## Cheating and bans

The server is what keeps secrets: while a hunter is blindfolded or under leaflets
it sends them no props. The page also watches its own covers
(`client/anticheat/covers.ts`). If one that must be up has been hidden for a full
second, it sends `tampered`, which the server believes only about the sender and
only while that sender has a cover. A changed client can stay silent, so this
catches people who hide elements, not people who rewrite the game.

The server runs all movement, hits, ranges and cooldowns itself, so a changed page cannot
move faster, shoot more often or reach further. What a page still decides is when it sends
its moves and where it looks, and it is told where the hiding players are, as it must be to
draw them. `server/game/watch.ts` holds a `Suspect` for each person, with four checks.
Each counts many separate events before it bans, and bots are never judged.

| Check | What it sees | Ban when |
| --- | --- | --- |
| Pace | Moves arriving faster than 66 a second, which is 60 plus a tenth. Everything a stall held back is forgiven, however much arrives at once. | Three seconds ahead of the clock, four times in three minutes |
| Shots | A shot waits, 150 ms at most, for the shooter's next move. It must lie on the way from the view before it to the view after it. If not, it is fired from the nearest view on that way. | 5 such shots, and a quarter of all their shots |
| Aim | A hit on a hiding player where the view turned 8 degrees or more in one step and then stopped dead, or only followed, near the middle of the target. A hand slows down first. Pages under about 25 frames a second are not judged. | 6 such hits, and a fifth of their hits |
| Bait | Up to three ordinary objects are sent to hunters as hiding players, at the object's own place, so the page draws the same thing twice and nothing shows. Shooting one costs what any object costs. It is then taken away and another put out under a new id. | 4 or more, so many that an honest player's chance was under one in a million |

Bait goes only to hunters who are still in and are being sent the props, never under the
blindfold or leaflets. It is chosen at random among objects without glass whose place
survives the rounding of snapshots, and only on maps with 30 or more of those, so the share
that is bait stays under 5%. That share is what the ban is reckoned from: a player who cannot
tell bait from objects hits it that often, whatever they choose to shoot at.
`tools/playtest-bait.ts` makes every object near a hunter bait and compares pictures.

Near misses are logged at the end of each round (`Cheat checks: noticed, not banned`), and
each ban with its counts. `tools/sim-cheats.ts` plays whole matches with made-up honest
players on bad connections and seven kinds of cheat. The code is public and none of this
relies on secrecy. It does not catch a cheat that only marks the players for a person who then
plays by hand and leaves out anyone standing exactly where an object stands, nor an aimbot
that turns as a hand does. A hunter who is out is still sent the props, with names.

`Room` keeps one list of bans: `ban(id, 'cheating' | 'host', detail?)`, `unban(id)` and
`bans`. `detail` says in a sentence what the game caught them at, for the host and the admin. Only cheating raises the alarm (`cheater`), which fills the middle of every
screen but lets clicks and touches through. A ban lasts as long as the
room and covers the player's id and their browser, which `/api/me` marks with a
cookie that outlives signing out. A guest who clears their cookies or opens a
private window is a stranger again.

`server/admin/bans.ts` remembers every ban in `DATA_DIR/bans.json`: name, player id, browser
mark, room, reason and times, and nothing else. Past bans go after 90 days. The admin can lift
any ban, one for cheating included, and extend one to the whole server, which then lasts until
it is lifted. The browser marks are never sent to the page. `tools/playtest-cheat.ts` tries the cheats and
the honest cases that must never be taken for one.

## Levels and hunters

`shared/levels.ts` says what a round is worth and how much each level takes;
`shared/hunters.ts` lists the hunter models and the level that unlocks each. A
model changes only how a hunter looks, never their size, speed or reach.

`Room` counts what each player does (`RoundTally`) and gives experience when a
round ends, to people who are still connected and who took part. A round earns
at most one point per second of hunting. With no other active person in it, it
earns a quarter, and at most 100 a day. A cheat loses all they earned in that
match. Spectators earn nothing, and nor does anyone in a round the host ends
or restarts before it is over. A round that was played out stays earned when
the host has it played again, although its score is taken back. The server checks every choice of hunter against the level, and a choice
made during a match is worn from the next round.

`server/levels/book.ts` keeps the levels of Discord accounts in
`DATA_DIR/levels.json`. A guest's level is held in memory only and forgotten a few
minutes after they leave. `tools/playtest-levels.ts` plays a round and checks all this.

## The host

One person in the room is the host: whoever made it, until they hand it over,
leave, or are gone for ten seconds; then whoever has been there longest stands in.
When the host comes back to the room to play, they are the host again, even if it is
locked. They are known by the id in their signed session (Discord account, or guest
in the same browser), never by name. The claim (`Room.owner`) moves only when the host
hands the room over with `makeHost`, and a ban ends it.
The host menu (`client/ui/host.ts`) opens from the lobby, from the menu during a
match, or with **H**. The round carries on meanwhile. It shows names and rules
only, never sides, places or disguises, so a hunting host learns nothing from it.
Whatever affects someone else is asked about first, and the answer cannot be
pressed for half a second.

The server takes each of these only from the current host (`Room.handle`):

| Message | What it does |
| --- | --- |
| `kick` | Out for `KICK_MS` (a minute), then welcome back. During a match bots change through `settings` instead. |
| `ban`, `unban` | Out until lifted. The host cannot lift a ban for cheating. Only the host is sent the list (`bans`), without anything about browsers. |
| `mute` | Nobody is sent that player's voice. It outlasts leaving and coming back. |
| `makeHost` | Hands over to a person who is connected. |
| `settings` | Also during a match, for the next round: the current one keeps its map, times and rules (`Room.rules`), so `RoomState.mapId` may differ from `settings.mapId`. `locked`, `maxPlayers`, `allowSpectators`, `hideProps` and `propNames` count at once. |
| `matchControl` | `end` skips to the next round with no winner, `restart` plays the round again with its points taken back, `lobby` stops the match. It names the round, so a late or doubled press cannot hit the next one, and it is rate limited. |

With `hideProps` on, as it is by default, a prop in the hunt knows no more about the others than a hunter
does: they look like furniture, without name tags, their flying cameras are not sent, and a voice
nearby is not named. A prop can copy a disguised player or a decoy like any object (`client/game/target.ts`),
or pointing at things would show which are real. As with hunters, the page is sent where they are,
because it draws them, so a changed page could mark them in the hunt, though not while they hide.

`propNames` matters only with `hideProps` off, and the menus grey it out otherwise. With `propNames` off, no player sees name tags on other props, not even once they are
out; spectators still do (`client/game/names.ts`). The tags on flying cameras stay, and a flying prop
still sees its own name over its disguise. This only changes what the page draws:
props are sent each other's places and names as before.

A locked room is left out of the public list and quick play and refuses anyone
new, to play or to watch; those who drop keep their place, and those inside may
still swap playing for watching. Kick, ban and mute work on spectators as well. `tools/playtest-host.ts`
uses the menu in a real match.

## The admin

`ADMIN_DISCORD_ID` names the Discord accounts that may use the admin menu. `api()` in
`server/http/app.ts` checks this on every request under `/api/admin/`, so routes added there need
no check of their own. The menu's pages are the `pages` list in `client/ui/admin.ts`.

`server/admin/settings.ts` keeps what the admin sets for the whole server in `DATA_DIR/settings.json`.
So far that is `guests`: whether people may play without signing in. `guestsAllowed()` is the one answer,
and it is always yes without Discord sign-in, or nobody could play. While it is no, `/api/guest` refuses,
and a guest's cookie counts only while they have a place in a room: they keep it until they leave,
through a dropped connection or a reload, and can enter no other. `tools/playtest-guests.ts` tries this in Chrome.

## HTTP API

| Route | Purpose |
| --- | --- |
| `GET /api/me` | `{ identity: Identity \| null, discordEnabled: boolean, guestsOff?: true, admin?: true }` |
| `POST /api/guest` `{ name }` | Creates a guest session, returns `{ identity }`; 403 while the admin has guests turned off |
| `GET /api/auth/discord` | Starts Discord sign-in |
| `GET /api/auth/discord/callback` | Finishes it, redirects to `/` (or `/?error=discord`) |
| `POST /api/logout` | Ends the session |
| `GET /api/health` | `{ ok: true }` with status 200 once the server can take players |
| `GET /api/rooms` | `RoomSummary[]` |
| `GET /api/maps` | `MapSummary[]` |
| `POST /api/maps?name=...` | Raw GLB or Source BSP body, returns `{ summary, warnings }` |
| `GET /api/maps/:id/file.glb` | Imported map file (`MapDef.glbUrl`) |
| `GET /api/maps/:id/props` | The uploader's `PropChoices` for an imported map |
| `PUT /api/maps/:id/props` `PropChoices` | Uploader only, returns `{ summary, warnings }` |
| `DELETE /api/maps/:id` | Uploader only |
| `GET /api/sounds` | `CustomSounds`: the admin's own sounds, by sound |
| `GET /api/sounds/<file>` | One of them; the address changes with its content, so it is cached for good |
| `PUT /api/admin/sounds/:id?name=...` | Admin only. Raw MP3, M4A or WAV body, returns the new `CustomSounds` |
| `PUT /api/admin/sounds/:id/name` | Admin only: `{ name }` for a replaced taunt, empty for its usual name; returns the new `CustomSounds` |
| `DELETE /api/admin/sounds/:id` | Admin only: back to the default, returns the new `CustomSounds` |
| `GET /api/admin/settings`, `PUT` with `ServerSettings` | Admin only: `{ guests: boolean }`; 409 when turning guests off without Discord sign-in |
| `GET /api/admin/bans` | Admin only: `BanRecord[]`, current and past, newest first |
| `POST /api/admin/bans/:id/lift`, `.../extend` | Admin only: lift it, or extend it to the whole server; returns the new list |
| `DELETE /api/admin/bans/:id` | Admin only: delete a past ban; returns the new list |
| `GET /packs/index.json` | `PackIndex`: the realistic maps and people that ship with the game |
| `GET /packs/<name>?v=<hash>` | One of its files, cached for good; an old hash gives 404 |

Errors are `{ error: string }` with a message fit for players. A share link is `/?room=CODE`.

## Settings and hosting

It ships as one Docker container for Unraid ([UNRAID.md](UNRAID.md)). The server reads:

- `PORT` (3000) and `DATA_DIR` (`./data`; `/data` in Docker). Write nothing outside `DATA_DIR`.
- `PUBLIC_URL` (`http://localhost:PORT`): builds the Discord redirect; `https:` turns on Secure cookies. Empty means unset.
- `TRUST_PROXY=1`: take the client address from `X-Forwarded-For`. Otherwise ignore that header.
- `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`: both or neither; empty means unset.
- `ADMIN_DISCORD_ID`: the admin's Discord user ID, or several with commas; empty means there is no admin.
- `SESSION_SECRET`: if unset, create a random one and keep it in `DATA_DIR`, so restarts do not sign players out.

On `SIGTERM` the server closes rooms and exits within five seconds. Runtime code may
import only `dependencies`, not `devDependencies`.

## Custom sounds

The admin may replace any default sound, for the whole server. `shared/sounds.ts`
lists them with the longest and largest file each takes; a new `Sfx` must be added
there, or the type check fails. Files live in `DATA_DIR/sounds`, and `index.json`
there says which is which. The server tells the kind and length from the bytes
(`server/sounds/probe.ts`) and takes only what every browser plays.

A replaced taunt may have a name of its own (`label`), kept when its file is
replaced again and gone with the file. Read names through `watchTauntNames` in
`client/ui/taunts.ts`, not from `TAUNT_NAMES`, which holds the usual ones.

Pages fetch the list when they open, on connecting and at the start of each round.
`client/audio/custom.ts` brings each file to the loudness of the sound it replaces
and cuts it at its limit. It then goes through the same path as the default, so
volume settings, distance, direction and walls apply alike. Until a file has
loaded, or if it cannot be played, the default is heard. Only one piece of custom
music is kept decoded at a time, because five minutes take about 75 MB, or 50 MB
on phones. `tools/playtest-sounds.ts` tries all this in Chrome.

## Touch screens

Phones and tablets cannot give a page the mouse pointer, so `client/game/touch.ts`
draws its own controls: a stick on the left, drag to look everywhere else, pinch
for camera distance, and a button for each key. `Input` joins them with the
keyboard and mouse, and reports `locked` while they are in charge, so the rest of
the client does not know the difference. They begin in charge where the main
pointer is a finger (`startsWithTouch` in `client/ui/device.ts`); elsewhere a
finger on the view brings them and a mouse click takes them away. The interface
root carries the class `touch` meanwhile, and `for-keys` / `for-touch` mark
wording meant for one or the other.

An iPhone lets no page fill the screen, and an iPad does so only with its own
warnings and swipe to leave. The page therefore also works as a Home Screen web
app (`manifest.webmanifest` and the Apple tags in `index.html`), and keeps
clear of notches with the safe-area insets. `tools/playtest-touch.ts` plays a
round by touch in Chrome; it cannot stand in for Safari.

## Main menu

Behind the title and home screens plays a scene of its own,
`client/render/menu-stage.ts`: furniture creeping up on an inspector. It is made
of the game's own shapes, so it needs no download, and it is worked out from the
time alone, so reduced motion simply freezes it. Each menu leaves a `stageView()`
element empty, and the camera fits the scene into that part of the screen.

## Map styles

Built-in maps use the retro `poster` look. Imported maps can be anything from
low-poly to photorealistic, so they default to `look.style = 'natural'`:

- **Import** keeps the file's materials, textures, vertex colours and lights. A
  `look` object in the GLB scene's `extras` may override any `MapLook` field,
  including `style`; every value is validated. Draco, Meshopt, WebP and KTX2
  content should load. All decoders are bundled, never fetched from a CDN.
  Collision prefers `COL_` meshes when a map has them, so detailed scenery need
  not be collided with. Limits are in `GLB_LIMITS`; going over one gives a clear message.
- **Renderer** draws `natural` maps with physically based materials, image-based
  ambient light and tone mapping, and no poster effects on the scene. Built-in
  props and players take the same lighting, so disguises do not stand out by
  shading. Outlines and the interface stay the game's own. Quality settings scale
  texture size, shadows and draw distance, because these maps can be heavy.
- **Source BSP** uploads are converted to a GLB once, at import, and only the GLB
  is kept, so nothing else knows about the format ([MAPS.md](MAPS.md#source-engine-maps)).
- **Server** handles uploads of up to `MAX_GLB_BYTES` without holding several in
  memory at once: one import at a time, with others queued.
- **Fairness**: custom `PROP_` objects from the map make the best disguises in a
  realistic map. A map with none uses catalogue props, and says so in a warning.

A third style, `realistic`, is `natural` with realistic animated people, light
reflected from the map itself and shaded corners. It is for **packed maps**: GLB
files baked from scanned assets that ship with the game. `MapDef.packed` marks
one, so it is listed as built in even though it has a `glbUrl`, and it must
bring every prop itself. `glbLiteUrl` is the same map with smaller textures, for
phones and Low quality; its geometry must be identical, because both sides build
collision from it. The baked files are not in git: `packs.lock.json` names a
GitHub release by checksum, and `npm run packs` and the Dockerfile fetch it into
`packs/`. The plan is in [REALISTIC.md](REALISTIC.md).
