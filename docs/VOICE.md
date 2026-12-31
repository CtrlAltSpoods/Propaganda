# Voice chat

Players hear each other by voice, louder the closer they are in the map.

## For players

- **Turn on microphone** is in the strip along the top of the lobby, at the top
  left over the game, and beside Menu and Chat on a touch screen. The browser
  asks once. A microphone left on comes back on the next visit where the browser
  does not need to ask again.
- At a keyboard, hold **V** to talk. Settings has "Send my voice: Whenever I
  speak" for an open microphone. A touch screen has no key to hold, so there the
  microphone always opens when the player speaks.
- Settings has a volume for other players' voices. Hearing needs no microphone.
- A voice is at full volume within 3 m and fades to nothing at 26 m
  (`VOICE_NEAR`, `VOICE_RANGE` in `shared/voice.ts`). It comes from the left or
  right as the speaker stands, and is muffled behind walls.
- The host can mute a player's voice for the whole room from the host menu. The
  server then drops it, and that player's microphone button says so.

## Who hears whom

| When | Rule |
| --- | --- |
| Lobby, loading, round over, match over | Everyone in the room hears everyone, as in one room. |
| Hiding | Nobody is shown where a prop is, not even other props. So props hear each other equally loud from anywhere, with no direction, and nobody else hears them. The waiting hunters hear each other by distance, and props do not hear them. |
| Hunting | Everyone still in the round hears everyone within earshot, either side. A prop that talks can be found by its voice. |
| Out of the round, or joined late | They talk among themselves and are never heard by those still playing. They hear the players near their camera; a hunter who is out hears hunters only, as that is all they can watch. |
| A prop that is flying | Its voice comes from the prop, not the camera. It hears whoever is near the camera, by the rules above. |
| Spectators, while hiding or hunting | They hear each other everywhere, and players still in the round near their camera, but no props while those hide. No player hears them. |

The interface names who is speaking only for the lobby, for one's own side and
for those watching. A hunter hears a hidden prop but is not told whose voice it is. Nor is another prop,
in the hunt, while the host hides props from each other (`hideProps`).

## How it travels

Voice goes through the game server on the WebSocket the game already uses, as
binary frames (text frames stay JSON). It was chosen over direct connections
between players because:

- it needs **no extra ports** and no STUN or TURN server: it works wherever the
  game works, including through the reverse proxy;
- players never learn each other's IP addresses;
- the **server decides** who is sent each voice, so a changed client cannot
  listen in on a hiding prop;
- a phone sends its voice once, not once per listener.

The cost is a little more delay than a direct connection, roughly 150 ms plus the
player's ping, which suits talk in a game.

The browser encodes Opus at 24 kbit/s in 20 ms packets with WebCodecs, two
packets to a frame. The server checks each frame's shape, meters it apart from
game messages, and passes it on unchanged with the speaker's id; it never
decodes sound. A full room of 16 all talking at once costs the server about
6 Mbit/s out at the very worst, and far less in play.

The client places a voice only where a snapshot has shown that player. It keeps
its own `AudioContext`, apart from the game's sound, in `client/voice/`.

## What the server needs

- **HTTPS.** Browsers give a page the microphone, and the audio codec, only on
  an `https://` address or on `localhost`. At a plain `http://` address such as
  `http://10.0.0.204:3000` the game works as before and the lobby says that
  voice needs the https address. Nothing else is needed: no new port, setting or
  volume.
- The reverse proxy already has to pass WebSockets; binary frames need nothing more.

## Browsers

Chrome, Edge and Firefox on computers and Android; Safari 26 and later on Mac,
iPhone and iPad (every iPhone browser is Safari underneath). Older browsers play
on without voice, and the lobby says why.

## Testing

`tests/voice.test.ts` covers the frames, the rules above and the server passing
voices on. `tools/playtest-voice.ts` runs two Chrome windows with pretend
microphones through the lobby, the hiding and the hunt. Nothing has been heard on
a real iPhone or iPad yet: there, an open microphone may change how loud the
game's own sound plays.
