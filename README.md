# SP_CE

A shared 3D room for up to 4 people. Create a room, share the 6-letter code, then build with
blocks, customise your character, teleport around and talk with proximity voice chat.

- `client/` – the front-end (React, Vite, three.js / react-three-fiber). Hosted on GitHub Pages.
- `server/` – the multiplayer server (Node + `ws`). Hosted on Render.

## Run it locally

```bash
cd server && npm install && node server.js      # http://localhost:3000
cd client && npm install && npm run dev         # http://localhost:5173
```

## Publish it

**Server (Render)** – New > Web Service > this repo. Root Directory `server`, Build Command
`npm install`, Start Command `npm start`. Render supplies the port automatically.

**Front-end (GitHub Pages)** – put the Render address in `client/.env.production`
(`VITE_WS_URL=wss://<your-service>.onrender.com`), push to `main`, and set
Settings > Pages > Source to **GitHub Actions**. The workflow in `.github/workflows` builds and
publishes `client/`.

## Notes

- Render's free plan puts the server to sleep when idle; the first connection after a pause can take
  about a minute while it wakes up.
- Voice chat needs HTTPS (GitHub Pages is) and a microphone. It uses a public STUN server, so it works on
  most home networks but may fail on strict ones.
