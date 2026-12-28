// Placeholder; the client netcode part joins renderer, interface, audio and network here.
import { createRenderer } from './render/index.ts';

createRenderer(document.querySelector<HTMLCanvasElement>('#view')!);
document.querySelector('#ui')!.textContent = 'PROPERGANDER';
