// The home page's server status (website spec §3.2): `GET /api/status` (the web service, apps/web) now and every 60 s
// while the page is visible, and at once when it becomes visible again. 2026-12-03 (owner): and the online peak, today
// and the record, on a line of its own under it.

/**
 * The web service's answer (apps/web/src/status.ts has the same type: the client and the service share no package for it).
 * 2026-11-26: `maintenance`, true while the game is closed for maintenance.
 * 2026-12-03: `peak`, the highest `players` today (Manila; null before any count today) and ever; none before any count.
 */
export interface StatusAnswer {
  online: boolean; players: number | null; checkedAt: string; maintenance?: true;
  peak?: { today: number | null; record: number };
}

export const STATUS_EVERY_MS = 60_000;

/** What the box says for an answer, for a service that could not be reached, and before the first answer. */
export function statusText(answer: StatusAnswer | 'unreachable' | 'checking'): string {
  if (answer === 'checking') return 'Checking…';
  if (answer === 'unreachable') return 'Status unavailable';
  if (answer.maintenance === true) return 'Maintenance';
  if (!answer.online) return 'Offline';
  if (answer.players === null) return 'Online';
  return `Online · ${answer.players} ${answer.players === 1 ? 'player' : 'players'}`;
}

/** The peak line for an answer: '' (hidden) without a peak or while the status is not known. */
export function peakText(answer: StatusAnswer | 'unreachable' | 'checking'): string {
  if (typeof answer === 'string' || answer.peak === undefined) return '';
  const { today, record } = answer.peak;
  return today === null ? `Record ${record} online` : `Peak today ${today} · Record ${record}`;
}

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

function isPeak(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const { today, record } = value as Record<string, unknown>;
  return isCount(record) && (today === null || isCount(today));
}

function isStatusAnswer(value: unknown): value is StatusAnswer {
  if (typeof value !== 'object' || value === null) return false;
  const { online, players, checkedAt, maintenance, peak } = value as Record<string, unknown>;
  return typeof online === 'boolean' && typeof checkedAt === 'string' && (maintenance === undefined || maintenance === true)
    && (players === null || isCount(players)) && (peak === undefined || isPeak(peak));
}

async function askStatus(fetchFn: typeof fetch): Promise<StatusAnswer | 'unreachable'> {
  try {
    const response = await fetchFn('/api/status', { cache: 'no-store' });
    if (!response.ok) return 'unreachable';
    const body: unknown = await response.json();
    return isStatusAnswer(body) ? body : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

/**
 * Keeps `el`'s text on the status while `doc` is visible, and `peakEl`'s on the peak (hidden while it has none);
 * returns the function that stops it.
 */
export function watchStatus(el: HTMLElement, fetchFn: typeof fetch, doc: Document, peakEl?: HTMLElement): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  const show = (answer: StatusAnswer | 'unreachable' | 'checking') => {
    el.textContent = statusText(answer);
    if (peakEl !== undefined) {
      peakEl.textContent = peakText(answer);
      peakEl.hidden = peakEl.textContent === '';
    }
    // for the page's dot: green online, red offline, amber maintenance, none when not known
    el.dataset.state = answer === 'checking' ? 'checking' : answer === 'unreachable' ? 'unknown'
      : answer.maintenance === true ? 'maintenance' : answer.online ? 'online' : 'offline';
  };
  show('checking');
  const ask = async () => {
    const answer = await askStatus(fetchFn);
    if (!stopped) show(answer);
  };
  const follow = () => {
    clearInterval(timer);
    timer = undefined;
    if (stopped || doc.visibilityState !== 'visible') return;
    void ask();
    timer = setInterval(() => void ask(), STATUS_EVERY_MS);
  };
  doc.addEventListener('visibilitychange', follow);
  follow();
  return () => {
    stopped = true;
    clearInterval(timer);
    doc.removeEventListener('visibilitychange', follow);
  };
}
