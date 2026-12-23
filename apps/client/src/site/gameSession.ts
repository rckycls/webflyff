// custom (owner 2026-12-23, VIP Drops): calls on the website's session from inside the game. The session must be the game
// account's own (another tab may have logged another account in), and one that ran out is asked for once more; after that
// the answer is `session`, and the caller asks for the password or says so. An answer that never comes is `unreachable`.

import type { Answer } from './vipApi';

const TIMEOUT_MS = 15_000;
const UNREACHABLE = { ok: false, error: 'unreachable' } as const;

export interface SessionApi {
  session(): Promise<string | undefined>;
  login(account: string, password: string): Promise<Answer<string>>;
}

function timed<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), TIMEOUT_MS);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

export class GameSession {
  private ready = false;

  constructor(private readonly api: SessionApi, private readonly account: () => string) {}

  private async own(): Promise<boolean> {
    return (await timed(this.api.session(), undefined))?.toLowerCase() === this.account().toLowerCase();
  }

  async call<T>(run: () => Promise<Answer<T>>): Promise<Answer<T>> {
    for (let again = false; ; again = true) {
      if (!this.ready) this.ready = await this.own();
      const answer: Answer<T> = this.ready ? await timed<Answer<T>>(run(), UNREACHABLE) : { ok: false, error: 'session' };
      if (answer.ok || (answer.error !== 'session' && answer.error !== 'forbidden')) return answer;
      this.ready = false;
      if (again) return { ok: false, error: 'session' };
    }
  }

  async login(password: string): Promise<Answer<string>> {
    const answer = await timed<Answer<string>>(this.api.login(this.account(), password), UNREACHABLE);
    this.ready = answer.ok;
    return answer;
  }
}
