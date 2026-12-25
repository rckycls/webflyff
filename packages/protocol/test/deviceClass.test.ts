import { describe, expect, it } from 'vitest';
import { deviceClass } from '../src/net/deviceClass';

describe('deviceClass', () => {
  it.each([
    ['Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 'android-chrome'],
    ['Mozilla/5.0 (Linux; Android 13; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36', 'android-samsung'],
    ['Mozilla/5.0 (Linux; Android 12; V2110; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/440.0]', 'android-inapp'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', 'ios-safari'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1', 'ios-chrome'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'windows-edge'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0', 'windows-firefox'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', 'mac-safari'],
    ['curl/8.0', 'other-other'],
  ])('%s', (agent, kind) => {
    expect(deviceClass(agent)).toBe(kind);
  });

  it('gives nothing without a header, and never text of the header itself', () => {
    expect(deviceClass(undefined)).toBeUndefined();
    expect(deviceClass('')).toBeUndefined();
    expect(deviceClass('x y\r\nclose 1.2.3.4 z')).toBe('other-other');
    expect(deviceClass(['Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0', 'second'])).toBe('linux-chrome');
  });
});
