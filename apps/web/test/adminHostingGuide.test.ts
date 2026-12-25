import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { ADMIN_CSP } from '../src/admin/adminServer';

// line ends as git checks the file out on Windows (CRLF) are read as \n, as deploy/Common.ps1 does
const guide = readFileSync(fileURLToPath(new URL('../../../docs/hosting.md', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
/** Every code block that starts with `first` (the line after its opening fence), up to its closing fence. */
function blocksStarting(first: string): string[] {
  return [...guide.matchAll(new RegExp(`\`\`\`\\n(${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?)\\n\`\`\``, 'g'))].map((m) => m[1]!);
}

it("step 8's Caddyfile keeps exactly one site line (deploy/Common.ps1 Get-Caddyfile needs it)", () => {
  const site = blocksStarting('(site-headers) {');
  expect(site).toHaveLength(1);
  expect(site[0]!.match(/^[a-z0-9.-]+\.[a-z]{2,63} \{$/gm)).toHaveLength(1);
});

it('step 8b has the admin site in its own block, with the panel\'s own headers', () => {
  const admin = blocksStarting('admin.play.example.com {');
  expect(admin).toHaveLength(1);
  const block = admin[0]!;
  expect(block).toContain(`Content-Security-Policy "${ADMIN_CSP}"`);
  for (const line of ['X-Frame-Options DENY', 'Referrer-Policy no-referrer', 'X-Robots-Tag noindex', 'max_size 16KB', 'reverse_proxy 127.0.0.1:8092']) {
    expect(block).toContain(line);
  }
  expect(guide).toContain('Install-AdminLogin.ps1');
  expect(guide).toContain('npm run admin:setup -- --file C:\\flyff-web\\admin-login.json');
});

it('Support / VIP: the receipt route and the QR upload get 8 MB, and the rest keeps its small limits', () => {
  const site = blocksStarting('(site-headers) {')[0]!;
  const receipt = site.slice(site.indexOf('handle /api/vip/requests {'), site.indexOf('handle /api/* {'));
  expect(receipt).toContain('max_size 8MB');
  expect(receipt).toContain('request_buffers 8MB');
  expect(site).toContain('max_size 4KB');
  const admin = blocksStarting('admin.play.example.com {')[0]!;
  expect(admin).toContain('@notQrUpload not path /api/vip.qrAdd\n\trequest_body @notQrUpload {\n\t\tmax_size 16KB');
  expect(admin).toContain('request_body /api/vip.qrAdd {\n\t\tmax_size 8MB');
  expect(guide).toContain('Install-Vip.ps1');
  expect(guide).toContain('"vip": { "uploadsDir": "C:\\\\flyff-web\\\\vip-uploads" }');
});

// 2026-12-25: on the live server the item log index ran past SqlCommand's default 30 seconds and the script gave up.
it('Install-AdminLogin.ps1 waits for a slow statement, such as an index on a big log', () => {
  const script = readFileSync(fileURLToPath(new URL('../sql/Install-AdminLogin.ps1', import.meta.url)), 'utf8');
  const loop = /foreach \(\$batch in \$batches\) \{([\s\S]*?)ExecuteNonQuery/.exec(script)?.[1] ?? '';
  expect(loop).toContain('$command.CommandTimeout = 0');
});
