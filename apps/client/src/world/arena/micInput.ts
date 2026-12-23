// custom (owner 2026-12-23): Arena 6v6's open mic: the browser's microphone (asked for on the player's own press) through
// the worklet, in 60 ms pieces. The browser takes the game's own sound and the room's noise out of it. The site must allow
// it: siteHeaders.ts `microphone=(self)`.

import workletUrl from './micWorklet.js?url&no-inline';

export interface Mic { stop(): void }

/** Rejects as `getUserMedia` does (NotAllowedError, NotFoundError, ...). `ended`: the microphone went away by itself. */
export async function openMic(frame: (samples: Float32Array) => void, ended: () => void): Promise<Mic> {
  if (navigator.mediaDevices?.getUserMedia === undefined || typeof AudioWorkletNode === 'undefined') {
    throw new DOMException('this browser has no microphone for pages', 'NotSupportedError');
  }
  const context = new AudioContext(); // here, in the press: iPhones let no sound start later
  let stream: MediaStream | null = null;
  const stop = (): void => {
    for (const track of stream?.getTracks() ?? []) {
      track.onended = null;
      track.stop();
    }
    if (context.state !== 'closed') void context.close().catch(() => {});
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    await context.audioWorklet.addModule(workletUrl);
    const node = new AudioWorkletNode(context, 'arena-mic', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
    node.port.onmessage = (event: MessageEvent<Float32Array>) => frame(event.data);
    // to the speaker, though it puts out only silence: a browser runs what leads there
    context.createMediaStreamSource(stream).connect(node).connect(context.destination);
    for (const track of stream.getTracks()) track.onended = ended;
    if (context.state !== 'running') await context.resume();
  } catch (error) {
    stop();
    throw error;
  }
  return { stop };
}
