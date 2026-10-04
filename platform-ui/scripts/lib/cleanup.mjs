// Removes what a check run created: models, forms and data sources whose key or name ends with the run's
// stamp, so the check scripts do not fill the registry (and the pickers) with test leftovers.
export async function cleanupStamp(base, stamp, log = console.log) {
  const tail = stamp.toLowerCase();
  let removed = 0;
  try {
    const models = await (await fetch(`${base}/api/models`)).json();
    const targets = new Map(models.filter((m) => m.key.toLowerCase().endsWith(tail)).map((m) => [`${m.type}/${m.key}`, m]));
    for (const m of targets.values()) {
      const res = await fetch(`${base}/api/models/${m.type}/${encodeURIComponent(m.key)}?cascade=true`, { method: 'DELETE' });
      if (res.ok) removed++;
      else log(`cleanup: ${m.type} ${m.key} not deleted (${res.status})`);
    }
    const lookups = await (await fetch(`${base}/api/lookups`)).json().catch(() => []);
    for (const l of lookups.filter((l) => l.editable && l.name.toLowerCase().endsWith(tail))) {
      const res = await fetch(`${base}/api/lookups/${encodeURIComponent(l.name)}`, { method: 'DELETE' });
      if (res.ok) removed++;
    }
  } catch (e) {
    log(`cleanup skipped: ${e.message}`);
  }
  log(`cleanup: removed ${removed} test model(s) and data source(s) of this run`);
}
