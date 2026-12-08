// 2026-12-09 (bot service): a worker thread for pool.test.ts: says it is ready (with its regions), and on `stop` says
// it stopped. TypeScript, so it runs only through tsx (as the real worker does).
import { parentPort, workerData } from 'node:worker_threads';

const regions: string[] = (workerData as { regions: string[] }).regions;
parentPort!.on('message', (msg: { type: string }) => {
  if (msg.type === 'stop') parentPort!.postMessage({ type: 'stopped' });
});
parentPort!.postMessage({ type: 'ready' });
parentPort!.postMessage({ type: 'log', line: `regions ${regions.join(',')}` });
