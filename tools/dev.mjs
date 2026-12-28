// Runs the game server (restarting on change) and the Vite dev server together.
import { spawn } from 'node:child_process';

const bin = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const { fileURLToPath } = await import('node:url');
const run = (args) =>
  spawn(process.execPath, args, { stdio: 'inherit', env: { ...process.env, PUBLIC_URL: process.env.PUBLIC_URL ?? 'http://localhost:5173' } });

const children = [
  run([fileURLToPath(bin('tsx/dist/cli.mjs')), 'watch', 'server/index.ts']),
  run([fileURLToPath(bin('vite/bin/vite.js'))]),
];
const stop = () => children.forEach((c) => c.kill());
children.forEach((c) => c.on('exit', () => { stop(); process.exit(); }));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
