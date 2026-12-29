# Discord sign-in

Optional. Without it, everyone plays as a guest. With it, players can also sign
in and use their Discord name and picture. The game asks Discord only for
`identify` (id, name and picture): no email, servers or messages.

## Set it up

1. Decide the address players will open, such as `https://propergander.example.com`.
2. Open the [Discord developer portal](https://discord.com/developers/applications),
   choose **New Application** and name it. Players see this name when they sign in.
3. On the **OAuth2** page, under **Redirects**, add that address followed by
   `/api/auth/discord/callback`, and save. It must match exactly:

       https://propergander.example.com/api/auth/discord/callback

4. On the same page, copy the **Client ID**, then choose **Reset Secret** and copy
   the **Client Secret**. Discord shows the secret only once.
5. Give the game its settings.

   **Unraid:** edit the container and fill in *Public address*, *Discord client ID*
   and *Discord client secret*.

   **Anywhere else:** copy `.env.example` to `.env` and fill in:

       PUBLIC_URL=https://propergander.example.com
       DISCORD_CLIENT_ID=...
       DISCORD_CLIENT_SECRET=...

6. Restart the game. Its first log line should include `"discord":true`.

The secret belongs only in `.env` or the container's settings. Never commit it or
post it. If it leaks, choose **Reset Secret** again and update the setting.

To be the admin, also set `ADMIN_DISCORD_ID` to your Discord user ID; see [the admin menu](UNRAID.md#the-admin-menu).

## Trying it on your own computer

Each address needs its own redirect in the portal. An application can have several.

| Started with | Redirect to add |
| --- | --- |
| `npm start` | `http://localhost:3000/api/auth/discord/callback` |
| `npm run dev` | `http://localhost:5173/api/auth/discord/callback` |

## When it does not work

- **There is no Discord button.** One of the two settings is empty. The log says so.
- **Discord shows "Invalid OAuth2 redirect_uri".** The redirect in the portal does not
  match `PUBLIC_URL` exactly. Check `http` or `https`, the port and the spelling.
- **The game says Discord sign-in failed.** The log gives the reason. `Discord answered
  401 to /api/v10/oauth2/token` means the ID or secret is wrong.
- **Players on the home network cannot stay signed in, even as guests.** With an
  `https` `PUBLIC_URL`, cookies work only over HTTPS. Open that address instead of
  the server's local one.
