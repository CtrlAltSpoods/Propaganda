<p align="center">
  <img src="assets/branding/propergander-logo.png" alt="Propergander" width="560">
</p>

<p align="center">
  <strong>A 3D multiplayer prop hunt that runs in the browser. Trust no chair.</strong><br>
  Half of you hide as furniture. The other half stamp anything suspicious.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#how-a-round-works">How to play</a> ·
  <a href="#features">Features</a> ·
  <a href="#maps">Maps</a> ·
  <a href="#settings">Settings</a>
</p>

![The title screen: furniture creeping up on an inspector](docs/images/title.webp)

Propergander is a game for up to 16 players. You host it yourself in one Docker container, and your
friends open a link. Players install nothing and need no account.

## How a round works

1. **Hide.** Props turn into an object from the map and find a place where it belongs. The hunters wait blindfolded.
2. **Hunt.** The hunters come in and stamp whatever looks wrong. Each innocent object they stamp costs
   them 7 of their 100 health, and at zero they are out.
3. **Win.** Props win if any of them lasts until the clock runs out. Hunters win by catching them all.

Turns at hunting go round between rounds. By default, a caught prop joins the hunters.

That is the classic game. The host can pick [five other modes](#six-game-modes).

| Hide in plain sight | Stamp the impostors |
| --- | --- |
| ![A player disguised as a stool at the night market](docs/images/prop.webp) | ![A hunter catches a player who was disguised as a dustbin](docs/images/caught.webp) |

<details>
<summary><strong>Controls</strong></summary>

| Everyone | |
| --- | --- |
| <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>, <kbd>Shift</kbd>, <kbd>Space</kbd>, <kbd>C</kbd> | Move, sprint, jump, crouch |
| <kbd>V</kbd> | Hold to talk by voice |
| <kbd>Enter</kbd>, <kbd>Tab</kbd>, <kbd>Esc</kbd> | Chat, scores, menu |
| <kbd>H</kbd> | Host menu, if you are the host |

| Props | |
| --- | --- |
| <kbd>E</kbd> | Become the outlined object |
| <kbd>F</kbd> | Hold your angle and look around |
| <kbd>X</kbd> | Pin your prop and fly a camera, or come back |
| <kbd>1</kbd> to <kbd>8</kbd>, <kbd>T</kbd> | Taunt for points, or pick one at random |
| <kbd>Q</kbd> | Leave a decoy, twice a round |
| <kbd>G</kbd> | Throw leaflets that blind nearby hunters, once a round |
| Mouse wheel | Move the camera in or out |

| Hunters | |
| --- | --- |
| Click | Stamp. Hold to repeat |
| <kbd>Q</kbd> | Megaphone: props nearby must make a noise |

On a touch screen everything has a button.

</details>

## Features

### Quick to join

![The home screen with quick play and a list of open rooms](docs/images/home.webp)

- **Quick play**, a list of open rooms, private rooms, and invite links or room codes.
- **Play as a guest** by typing a name, or **sign in with Discord** to use your Discord name and picture and
  keep your level. The game asks Discord only for your id, name and picture.
- **Bots** fill empty places on either side, so even one person can start a match.

### A lobby that suits your group

![The lobby with the map, rules, players and chat](docs/images/lobby.webp)

- Set the rounds, hiding time, hunting time, number of hunters, bots and room size.
- **Say which side you would rather play.** It makes that side more likely, but not certain.
- Text chat, and **voice chat** where the nearer someone stands, the louder they are. Walls muffle voices, and
  hunters cannot hear props while they hide. [More about voice chat](docs/VOICE.md).

### Six game modes

![Prop Heist: an alarm shows the hunter where a golden egg was stolen](docs/images/heist.webp)

| Mode | How it goes |
| --- | --- |
| **Classic** | Props hide and the hunters stamp them all before time runs out. |
| **Hide and Hunt** | Everyone hides a prop at the same time, leaves it there, and then hunts for everyone else's. The last prop standing wins. |
| **Outbreak** | One hunter starts. Everyone they catch joins the hunt, and the clock runs faster with each catch. The last survivor wins. |
| **Hot Potato** | One player hunts. Catch someone and you swap places. Whoever spends the least time hunting wins. |
| **Prop Heist** | Props win by stealing golden eggs, so nobody can sit still all round. |
| **Musical Chairs** | Music plays every 45 seconds. Before it stops, every prop must become a different object somewhere else, or lose half its health. |

### More to do than sit still

![A disguised player has pinned their prop and flies a camera around it](docs/images/fly.webp)

- **Prop camera:** pin your disguise in place and fly around to watch the hunters. You can still be caught.
- **Taunts** earn points, but others hear where they come from. Stay quiet too long and you taunt by accident.
- **Decoys and leaflets** for props, and a **megaphone** for hunters.

### Levels and hunter models

![Choosing a hunter: the Inspector, the Gander, the Constable, the Gorilla and two that are locked](docs/images/hunters.webp)

- Rounds earn points towards 50 levels, and levels unlock six hunters, from the Inspector to a suit of armour.
- A model changes only how you look, never your size, speed or reach.
- Levels are saved for players who sign in with Discord. A guest's level is not kept.

### Spectators

![A spectator watches the Gander search the turnip farm](docs/images/spectator.webp)

- If the host allows it, up to 8 people signed in with Discord can fly through the map and watch.
- They take no player's place. Hunters never see their cameras, and players in the round do not hear them.

### Your own maps

![Choosing which objects of an imported map can be used as a disguise](docs/images/props.webp)

- **Import any `.glb` map**, cartoon or realistic, up to 200 MB. It keeps its own materials and lighting.
- **Choose its props** by ticking pictures of the objects in the map.
- **Source engine `.bsp` maps** can be imported too. They come in with plain colours, because a BSP does not contain
  the game's textures or models. This has been tried only on sample maps made for the purpose.
- [How to make a map](docs/MAPS.md), including rain and snow.

### Tools for the host and the admin

| Host menu | Admin menu |
| --- | --- |
| ![The host menu during a match](docs/images/host.webp) | ![The admin's list of bans](docs/images/admin-bans.webp) |

- **The host** can kick, ban, mute or hand over the room, lock it, end or restart a round, and choose the next map without
  stopping the match. Open the menu with <kbd>H</kbd>.
- **The admin** of the server sees every ban, and can lift it or extend it to the whole server.
- **Hidden props:** nobody sees where the others hide. In the hunt other props look like ordinary furniture to a prop,
  so a caught prop who joins the hunters gives nobody away. The host can switch that off, with or without name tags.
  Spectators always see the names.
- **The host comes back:** if the host drops out, someone else stands in until they rejoin.
- **Discord only:** with Discord sign-in set up, the admin can turn off guest play.
- **Custom sounds:** the admin can replace the music, taunts, alerts and effects with MP3, M4A or WAV files, and rename
  the taunts they replace.
- **Cheat detection:** a hunter who removes their blindfold from the page is banned from the room, with a siren and
  a big notice for everyone. The server also sends blindfolded hunters no props at all, runs all movement and shooting itself, and bans
  speed hacks, aimbots and players who keep shooting bait that only a cheat can see. The admin's ban list says what
  each one was caught at. No check catches every cheat.

![The admin's page of sounds](docs/images/admin-sounds.webp)

### Phones and tablets

![The touch controls on a phone-sized screen](docs/images/touch.webp)

- A stick to move, drag to look, pinch to move the camera, and a button for everything else.
- On an iPhone or iPad, choose **Share > Add to Home Screen** for a full screen.
- The picture above is Chrome imitating a phone. See [what has been tested](#what-has-been-tested).

## Maps

Twenty-one maps come with the game, and the host picks one for the room. Tabs sort them into poster, realistic and imported maps.

**Poster style:** bold colours and ink outlines, straight from the Ministry of Furniture.

| | |
| :---: | :---: |
| ![The Print Works](docs/images/maps/print_works.webp)<br>**The Print Works** | ![Contentment Square](docs/images/maps/town.webp)<br>**Contentment Square** |
| ![Glorious Turnip Farm](docs/images/maps/harvest.webp)<br>**Glorious Turnip Farm** | ![Central Station](docs/images/maps/metro.webp)<br>**Central Station** |
| ![The Model Home](docs/images/maps/showroom.webp)<br>**The Model Home** (small) | ![Museum of Approved Objects](docs/images/maps/museum.webp)<br>**Museum of Approved Objects** (small) |
| ![Port Compliance](docs/images/maps/harbour.webp)<br>**Port Compliance** (big) | ![Merriment Sands](docs/images/maps/resort.webp)<br>**Merriment Sands** (big) |

**Realistic style:** detailed materials, reflections and animated people. A player's browser downloads each map when it is
first needed. Phones and the Low quality setting get a smaller version.

| | |
| :---: | :---: |
| ![Grand Hotel](docs/images/maps/hotel.webp)<br>**Grand Hotel** | ![Torchlit Castle](docs/images/maps/castle.webp)<br>**Torchlit Castle** |
| ![Antarctic Station](docs/images/maps/antarctic.webp)<br>**Antarctic Station** | ![Night Market](docs/images/maps/nightmarket.webp)<br>**Night Market** |
| ![Halcyon Station](docs/images/maps/spacestation.webp)<br>**Halcyon Station** | ![Red Dirt Roadhouse](docs/images/maps/roadhouse.webp)<br>**Red Dirt Roadhouse** |
| ![Everjoy Park](docs/images/maps/themepark.webp)<br>**Everjoy Park** | ![Breaker's Yard](docs/images/maps/salvage.webp)<br>**Breaker's Yard** |
| ![Mercy Junction](docs/images/maps/wildwest.webp)<br>**Mercy Junction** | ![Moonglow Mall](docs/images/maps/mall.webp)<br>**Moonglow Mall** |
| ![Abandoned Hospital](docs/images/maps/hospital.webp)<br>**Abandoned Hospital** | ![The Sunken Tomb](docs/images/maps/tomb.webp)<br>**The Sunken Tomb** |
| ![Hyperglow Arcade](docs/images/maps/arcade.webp)<br>**Hyperglow Arcade** | |

## Install

The game is one container that serves everything on one port. It needs no database, and every setting is optional.
The image is `ghcr.io/ctrlaltspoods/propergander:latest`, for 64-bit Intel and AMD computers (`amd64`).

### Docker

```sh
docker run -d --name propergander --restart unless-stopped \
  -p 3000:3000 -v propergander-data:/data \
  ghcr.io/ctrlaltspoods/propergander:latest
```

Open `http://<your server's address>:3000` and play as a guest.

### Docker Compose

Save this as `compose.yaml` in a folder of its own, then run `docker compose up -d` there:

```yaml
services:
  propergander:
    image: ghcr.io/ctrlaltspoods/propergander:latest
    container_name: propergander
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - ./data:/data
    environment:
      PUBLIC_URL: ""            # such as https://propergander.example.com
      TRUST_PROXY: ""           # 1 when all traffic comes through your own reverse proxy
      DISCORD_CLIENT_ID: ""
      DISCORD_CLIENT_SECRET: "" # keep this private
      ADMIN_DISCORD_ID: ""
```

To update, run `docker compose pull` and then `docker compose up -d`. Your data stays in `./data`.

### Unraid

1. In an Unraid terminal, add the template. Do this only once, because running it again resets your settings:

   ```sh
   wget -O /boot/config/plugins/dockerMan/templates-user/my-Propergander.xml https://raw.githubusercontent.com/CtrlAltSpoods/Propaganda/main/unraid/propergander.xml
   ```

2. Open **Docker > Add Container** and pick **Propergander** under *User templates*.
3. Check that the port is free and choose **Apply**. The game is at `http://<unraid address>:3000`.

[The Unraid guide](docs/UNRAID.md) has the details.

### Playing over the internet, and voice chat

**Voice chat needs an `https://` address**, because browsers allow a microphone nowhere else (except on `localhost`).
The rest of the game works without one. Put the container behind a reverse proxy with HTTPS, such as Nginx Proxy
Manager or SWAG, and then:

1. Turn on **WebSocket support** for the site in the proxy, or nobody can join a room.
2. Allow uploads of at least 200 MB and a read timeout of at least 300 seconds, for map imports.
3. Set `PUBLIC_URL` to the https address and `TRUST_PROXY` to `1`.

From then on everyone must use the https address, also at home. Voice needs no extra ports.

### Discord sign-in

Optional. Spectating, saved levels and the admin menu need it.

1. Create an application in the [Discord developer portal](https://discord.com/developers/applications).
2. On its **OAuth2** page, add your address followed by `/api/auth/discord/callback` as a redirect, such as
   `https://propergander.example.com/api/auth/discord/callback`. The first part must match `PUBLIC_URL` exactly.
3. Set `PUBLIC_URL`, `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` for the container, and start it again with them.

[Step by step, with what to do when it fails](docs/DISCORD.md).

### Becoming the admin

With Discord sign-in working, set `ADMIN_DISCORD_ID` to your Discord user ID. That is the long number from
**Copy User ID** in Discord (turn on **Developer Mode** under **Advanced** first), not your name. Start the
container with it, sign in, and **Admin** appears at the top of the home screen.
[More about it](docs/UNRAID.md#the-admin-menu).

### Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:3000` | The address players open. Needed for Discord sign-in. |
| `TRUST_PROXY` | off | `1` when all traffic comes through your own reverse proxy. |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | empty | Set both to turn on Discord sign-in. |
| `ADMIN_DISCORD_ID` | empty | Discord user ID of the admin, or several with commas. |
| `SESSION_SECRET` | made for you | Signs the sign-in cookies. Kept in the data folder. |
| `PUID`, `PGID` | `99`, `100` | Owner of the data folder. The defaults suit Unraid. |

Everything worth backing up is in `/data`: imported maps, levels, bans, custom sounds, the admin's settings and the sign-in key.

### Without Docker

Needs [Node.js](https://nodejs.org) 22.18 or newer.

```sh
git clone https://github.com/CtrlAltSpoods/Propaganda.git
cd Propaganda
npm install
npm run packs    # downloads the realistic maps; leave it out for the poster maps only
npm start        # then open http://localhost:3000
```

For the settings above, copy `.env.example` to `.env` and fill in what you need.

## What has been tested

- The game is tested by automated play in **Chrome on Windows**, which also took the pictures on this page.
- The touch controls have been tested with Chrome imitating a phone. The newest features, such as voice chat, the prop
  camera, spectators and the host menu, have **not been tried on a real phone or tablet, in Safari or in Firefox**.
- Voice chat is made for current Chrome, Edge and Firefox, and Safari 26 or later. Older browsers play without it.

If something does not work for you, please [open an issue](https://github.com/CtrlAltSpoods/Propaganda/issues).

## For developers

```sh
npm run dev        # develop at http://localhost:5173
npm test
npm run typecheck
```

Built with TypeScript, three.js and Node.js. Read [how it is put together](docs/ARCHITECTURE.md),
[how the realistic maps are made](docs/REALISTIC.md) and [who builds what](docs/PARTS.md).

The realistic maps and people use assets from [Poly Haven](https://polyhaven.com) and
[Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox). [Full credits and licences](docs/ASSETS.md).

The Ministry of Furniture is fictional and very silly. It has nothing to do with real politics or people.
