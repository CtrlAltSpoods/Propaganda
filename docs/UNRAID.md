# Running on Unraid

The container serves the game, the API and multiplayer on one port. Everything
it must keep lives in `/data`: imported maps, levels, the ban list, custom sounds and the key that signs sessions.

## Install

The image is `ghcr.io/ctrlaltspoods/propergander:latest`.

1. In an Unraid terminal, add the template:

       wget -O /boot/config/plugins/dockerMan/templates-user/my-Propergander.xml https://raw.githubusercontent.com/CtrlAltSpoods/Propaganda/main/unraid/propergander.xml

   Keep the name `my-Propergander.xml`. Unraid saves your settings as `my-<container name>.xml`,
   so any other name leaves a second, unused copy in the list. Run this only for the first
   install: running it again replaces your saved settings with the defaults.

2. Open **Docker > Add Container** and pick **Propergander** under *User templates*.
3. Check that the port is free, then **Apply**. The game is at `http://<unraid address>:3000`.

To build it on the server yourself instead, clone the repository
there and run `docker compose up -d --build` (needs the Compose plugin).

## Playing over the internet

Put it behind your reverse proxy (such as Nginx Proxy Manager or SWAG) with
HTTPS, and:

- turn on **WebSocket support** for the proxy host, or nobody can join a room;
- allow request bodies of at least 200 MB, or larger map imports fail (some proxy services set a lower limit of their own);
- set the proxy's read timeout to at least 300 seconds, because a queued map import sends nothing until it finishes;
- set **Public address** to the HTTPS address, and **Behind a reverse proxy** to `1`.

Discord sign-in also needs an application; see [Discord sign-in](DISCORD.md).

Once **Public address** is an HTTPS address, everyone must use it, including at home.
Sign-in, even as a guest, no longer works at `http://<unraid address>:3000`.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:<port>` | Address players open. HTTPS here makes cookies HTTPS-only. |
| `TRUST_PROXY` | off | `1` reads the player's address from the proxy's headers. |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | empty | Both set turns on Discord sign-in. |
| `ADMIN_DISCORD_ID` | empty | Discord user ID of the admin, or several with commas. See [below](#the-admin-menu). |
| `SESSION_SECRET` | created in `/data` | Signs session cookies. |
| `PUID`, `PGID` | `99`, `100` | Owner of the data folder. |
| `PORT`, `DATA_DIR` | `3000`, `/data` | Leave alone in Docker. |

## The admin menu

The admin is whoever signs in with the Discord account you name here, so
[Discord sign-in](DISCORD.md) must work first. A guest is never the admin.

1. In Discord, open **User Settings > Advanced** and turn on **Developer Mode**.
2. Right-click your own name or picture in any chat and choose **Copy User ID**. On a phone, open
   your profile, tap the three dots and choose **Copy User ID**. It is a number of 17 to 20 digits.
3. In Unraid, open **Docker**, click the Propergander icon and choose **Edit**.
4. Paste the number into **Admin's Discord user ID** and choose **Apply**.

A container installed before this setting existed does not show the field. Add it once:
at the bottom of the same page choose **Add another Path, Port, Variable, Label or Device**,
set *Config Type* to **Variable**, *Name* to `Admin's Discord user ID`, *Key* to
`ADMIN_DISCORD_ID` and *Value* to the number, then **Add** and **Apply**.

Sign in to the game with Discord. **Admin** appears at the top of the home screen, and
**Admin menu** in the settings window during a game. If it does not, look in the container's log:
its line `Propergander is running` should include `"admins":1`.

To let in only players who sign in with Discord, open **Sign-in** in the admin menu and turn off
**Let people play as guests**. If Discord sign-in ever stops working and nobody can get in, empty
**Discord client ID** and **Discord client secret** in the container's settings: guests can then play again.
