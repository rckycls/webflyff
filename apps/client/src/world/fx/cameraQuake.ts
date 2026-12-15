// custom (owner 2026-12-15): Frozen Kebaras. The camera's shake, as Neuz has it (`CCamera::SetQuake` and the start of
// `CCamera::Transform`, Camera.cpp:21-38, :71-78): while it runs, each frame the camera's eye is drawn a random bit off on
// x, y and z. The client's frames here are the rules steps, 60 a second, so a shake is as long on every screen.

export class CameraQuake {
  /** `m_nQuakeSec`: the frames left. */
  private frames = 0;
  /** `m_fQuakeSize`: the width of the shake, in metres. */
  private size = 0;

  /** `SetQuake`: a shake of `frames` frames, ignored while one runs. */
  start(frames: number, size: number): void {
    if (this.frames > 0) return;
    this.frames = frames;
    this.size = size;
  }

  /** The next frame's offset, up to half the size either way on each axis; null when no shake runs. `random`: 0 to 1. */
  next(random: () => number): [number, number, number] | null {
    if (this.frames <= 0) return null;
    this.frames--;
    const off = (): number => this.size / 2 - random() * this.size;
    return [off(), off(), off()];
  }
}
