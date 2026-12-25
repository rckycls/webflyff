// Prints what a gateway log says about disconnects (src/logReport.ts):
//   npx tsx apps/gateway/scripts/logReport.ts C:\flyff-logs\gateway.log [worldPort] [loginPort]
// Reads the file only; writes nothing. The ports default to 5400 (the World's route) and 28000 (the login server's).

import { readFileSync } from 'node:fs';
import { parseGatewayLog, reportOf, reportText } from '../src/logReport';

const [file, worldPort, loginPort] = process.argv.slice(2);
if (file === undefined) {
  console.error('usage: npx tsx apps/gateway/scripts/logReport.ts <gateway.log> [worldPort] [loginPort]');
  process.exit(1);
}
const events = parseGatewayLog(readFileSync(file, 'utf8'));
if (events.length === 0) {
  console.error(`no open or close lines in ${file}`);
  process.exit(1);
}
console.log(reportText(reportOf(events, worldPort === undefined ? undefined : Number(worldPort), loginPort === undefined ? undefined : Number(loginPort))));
