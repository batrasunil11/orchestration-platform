// One-off tidy-up of what earlier check runs left in a registry: rules tables, processes and forms made by the
// check scripts (limitBand…, limitBreach…, uploadedRisk…, waiverRequest…, controls…, rich…, imported…) and the
// "analysts…" data sources. Lists first; deletes with --yes. Run: npm run clean:tests [-- --yes]
const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const yes = process.argv.includes('--yes');
const STAMPED = /^(limitBand|limitBreach|uploadedRisk|waiverRequest|controls|rich|imported|actions|pickerOlder|pickerNewer)[0-9A-Za-z]{5}$/;

const models = await (await fetch(`${BASE}/api/models`)).json();
const targets = [...new Map(models.filter((m) => STAMPED.test(m.key)).map((m) => [`${m.type}/${m.key}`, m])).values()];
const lookups = (await (await fetch(`${BASE}/api/lookups`)).json().catch(() => [])).filter((l) => l.editable && /^analysts[0-9a-z]{5}$/i.test(l.name));
console.log(`${targets.length} test model(s) and ${lookups.length} test data source(s) found:`);
targets.forEach((m) => console.log(`  ${m.type.padEnd(5)} ${m.key}`));
lookups.forEach((l) => console.log(`  LOOKUP ${l.name}`));
if (!yes) {
  console.log('\nNothing deleted. Run again with --yes to delete them.');
  process.exit(0);
}
let removed = 0;
for (const m of targets) {
  const res = await fetch(`${BASE}/api/models/${m.type}/${encodeURIComponent(m.key)}?cascade=true`, { method: 'DELETE' });
  if (res.ok) removed++;
  else console.log(`  not deleted: ${m.key} (${res.status})`);
}
for (const l of lookups) {
  const res = await fetch(`${BASE}/api/lookups/${encodeURIComponent(l.name)}`, { method: 'DELETE' });
  if (res.ok) removed++;
}
console.log(`\nDeleted ${removed}.`);
