// How the run before this one ended (2026-12-25, diagnostics). A page that crashes, freezes or is killed for memory
// cannot say so, so every run keeps a small mark in localStorage as it goes: when it started, when it was last alive,
// whether it was hidden, whether it had entered the world, and whether it said goodbye (`pagehide`). The next run reads
// the mark before writing its own:
//
//   clean   the page was closed, reloaded or left
//   shown   no goodbye, and it was on screen: a crash, a freeze the player killed, the browser out of memory
//   hidden  no goodbye, and it was in the background: the phone took the memory back, or the app was swiped away
//   first   no mark (a first visit, or storage the browser does not keep)
//
// Two game tabs in one browser share the mark and can blur each other's ending; the game does not let one account play
// twice, so that is rare. This only records: nothing here changes a setting.

export const RUN_KEY = 'flyffweb.run';
export type LastRunEnd = 'first' | 'clean' | 'shown' | 'hidden';

export interface LastRun {
  last: LastRunEnd;
  /** How long that run lasted, in seconds (to its last sign of life). */
  lastSec: number;
  /** Whether it had entered the world. */
  lastWorld: boolean;
}

/** `s` started, `t` last alive (ms since 1970); `h` hidden, `w` entered the world, `e` ended with a goodbye. */
interface Mark { s: number; t: number; h: boolean; w: boolean; e: boolean }

export class RunMark {
  private mark: Mark = { s: 0, t: 0, h: false, w: false, e: false };

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null, private readonly now: () => number) {}

  /** Reads how the run before ended, then starts this run's mark. */
  begin(hidden: boolean): LastRun {
    let last: LastRun = { last: 'first', lastSec: 0, lastWorld: false };
    try {
      const raw = this.storage?.getItem(RUN_KEY);
      if (raw !== null && raw !== undefined) {
        const old = JSON.parse(raw) as Partial<Mark>;
        if (typeof old.s === 'number' && typeof old.t === 'number') {
          last = {
            last: old.e === true ? 'clean' : old.h === true ? 'hidden' : 'shown',
            lastSec: Math.max(0, Math.round((old.t - old.s) / 1000)),
            lastWorld: old.w === true,
          };
        }
      }
    } catch { /* blocked storage or a broken mark: a first visit */ }
    const at = this.now();
    this.mark = { s: at, t: at, h: hidden, w: false, e: false };
    this.write();
    return last;
  }

  /** Still alive. */
  beat(): void {
    this.write();
  }

  setHidden(hidden: boolean): void {
    this.mark.h = hidden;
    this.write();
  }

  enteredWorld(): void {
    if (this.mark.w) return;
    this.mark.w = true;
    this.write();
  }

  /** The goodbye (`pagehide`). */
  end(): void {
    this.mark.e = true;
    this.write();
  }

  /** The page came back from the browser's back-forward cache: the goodbye is taken back. */
  resume(): void {
    this.mark.e = false;
    this.write();
  }

  private write(): void {
    this.mark.t = this.now();
    try {
      this.storage?.setItem(RUN_KEY, JSON.stringify(this.mark));
    } catch { /* storage full or blocked: the next run sees a first visit */ }
  }
}
