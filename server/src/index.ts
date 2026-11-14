import { createServer } from 'node:http';
import os from 'node:os';
import express from 'express';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { registerGameHandlers } from './game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.join(__dirname, '../../client/dist');

const app = express();
app.use(express.static(clientDist));

const distIndex = path.join(clientDist, 'index.html');
const buildHint = `
<div style="font-family: system-ui, sans-serif; background: #0b0d17; color: #e8eaf6; min-height: 100vh; display: grid; place-items: center; text-align: center; padding: 24px;">
  <div>
    <h1>Among Us Live</h1>
    <p>The web client is not built yet.</p>
    <p><b>Development:</b> run <code>npm run dev:client</code> (and keep this server running).</p>
    <p><b>Production:</b> stop this server and run <code>npm run build</code>, then <code>npm start</code>.</p>
  </div>
</div>`;

function lanAddresses(): string[] {
  const score = (addr: string): number => {
    if (addr.startsWith('192.168.')) return 3;
    if (addr.startsWith('10.')) return 2;
    if (addr.startsWith('172.')) {
      const second = Number(addr.split('.')[1]);
      if (second >= 16 && second <= 31) return 1;
    }
    return 0;
  };
  const out: string[] = [];
  for (const infos of Object.values(os.networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      out.push(info.address);
    }
  }
  return out.sort((a, b) => score(b) - score(a));
}

app.get('/api/lan', (_req, res) => {
  res.json({ port: Number(process.env.PORT ?? 3001), addresses: lanAddresses() });
});

app.get('*', (_req, res) => {
  res.sendFile(distIndex, (err) => {
    if (err) {
      res.status(200).type('html').send(buildHint);
    }
  });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: true },
  pingInterval: 25000,
  pingTimeout: 60000,
});

registerGameHandlers(io);

const PORT = Number(process.env.PORT ?? 3001);
httpServer.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use — an older server instance is probably still running.`);
    console.error(`Stop it first, e.g.:  kill $(lsof -ti:${PORT})   (or: fuser -k ${PORT}/tcp)`);
    console.error(`Or start this server on another port:  PORT=3002 npm start\n`);
    process.exit(1);
  }
  throw err;
});
httpServer.listen(PORT, () => {
  console.log(`among-us-live server listening on http://0.0.0.0:${PORT}`);
  const addresses = lanAddresses();
  if (addresses.length > 0) {
    for (const address of addresses) {
      console.log(`  phones join via:  http://${address}:${PORT}`);
    }
  } else {
    console.log('  no LAN network interface found \u2014 phones on the same Wi-Fi cannot reach this server.');
  }
});
