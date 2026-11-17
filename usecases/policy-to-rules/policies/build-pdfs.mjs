// Turns the sample policy documents (HTML) into the PDFs the policy workflow is tested with, and derives
// version 2.0 of the booking point policy from version 1.0 by applying the changes listed below, so the
// two versions differ in exactly those places.
//
//   node usecases/policy-to-rules/policies/build-pdfs.mjs      (from the repository root; uses platform-ui's Playwright)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '../../../platform-ui/package.json'));
const { chromium } = require('playwright');

/** What changed in version 2.0 of the booking point policy: [text in 1.0, text in 2.0] */
const BOOKING_V2 = [
  ['version 1.0', 'version 2.0'],
  ['<th>Version</th><td>1.0</td>', '<th>Version</th><td>2.0</td>'],
  ['1 March 2026', '1 September 2026'],
  ['<td>GB, IE, FR, DE, NL, LU, CH, ES, IT, SE</td>', '<td class="changed">GB, IE, FR, DE, NL, LU, CH, ES, IT, SE, AE</td>'],
  ['<td>250,000,000 or more</td>', '<td class="changed">150,000,000 or more</td>'],
  ['<td>Below 250,000,000</td>', '<td class="changed">Below 150,000,000</td>'],
  [
    '<tr><td>6.1(d)</td><td>Booking entity is NCM_SINGAPORE and notional of 100,000,000 or more</td><td>DESK_HEAD</td></tr>',
    '<tr><td>6.1(d)</td><td class="changed">Booking entity is NCM_SINGAPORE or NCM_PARIS and notional of 75,000,000 or more</td><td>DESK_HEAD</td></tr>'
  ],
  [
    '<h2>7. Review</h2>',
    `<h2>7. Changes in this version</h2>
<p>7.1 Version 2.0 replaces version 1.0 from its effective date. The changes are highlighted in the tables: (i) the United Arab Emirates (AE) is added to region EMEA in 3.1(a); (ii) the centralisation threshold in 5.2(b) and 5.2(c) is lowered from 250,000,000 to 150,000,000; (iii) desk head approval in 6.1(d) now also covers NCM_PARIS and starts at 75,000,000.</p>
<h2>8. Review</h2>`
  ],
  ['<p>7.1 This policy is reviewed annually by Booking Model Governance', '<p>8.1 This policy is reviewed annually by Booking Model Governance']
];

function deriveBookingV2() {
  let html = readFileSync(join(here, 'booking-point-policy-v1.html'), 'utf8');
  for (const [from, to] of BOOKING_V2) {
    if (!html.includes(from)) throw new Error(`Version 1.0 no longer contains: ${from}`);
    html = html.split(from).join(to);
  }
  writeFileSync(join(here, 'booking-point-policy-v2.html'), html);
}

deriveBookingV2();
const browser = await chromium.launch();
const page = await browser.newPage();
for (const name of ['booking-point-policy-v1', 'booking-point-policy-v2', 'leveraged-lending-policy-v1']) {
  await page.goto(pathToFileURL(join(here, `${name}.html`)).href);
  await page.pdf({ path: join(here, `${name}.pdf`), format: 'A4', printBackground: true });
  console.log(`wrote ${name}.pdf`);
}
await browser.close();
