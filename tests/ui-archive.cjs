// Archiver une facture : invisible dans les listes, toujours comptée dans la Comptabilité
const { chromium } = require('playwright'); const assert = require('assert'); const path = require('path');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = [], patch = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^(?!file:)/, r => { if (r.request().method() === 'PATCH') patch.push(r.request().postData()); return r.request().url().includes('/rest/v1/') ? r.fulfill({ contentType: 'application/json', body: '[]' }) : r.abort(); });
  try {
    await p.goto('file://' + path.join(__dirname, '..', 'index.html')); await p.waitForTimeout(300);
    await p.evaluate(() => { document.getElementById('landing').classList.add('hidden'); document.getElementById('auth').classList.add('hidden'); document.getElementById('app').classList.remove('hidden');
      S.company = { id: 'c1', nom: 'T' }; S.clients = []; S.devis = []; S.depenses = []; S.heures = [];
      S.factures = [{ id: 'a', numero: 'FAC-1', total: 3600, statut: 'payee', date_facture: '2026-12-27', clients: { nom: 'Clem' } }, { id: 'b', numero: 'FAC-2', total: 7000, statut: 'payee', date_facture: '2026-12-27', clients: { nom: 'Mari' } }]; viewFactures(); });
    const txt = () => p.evaluate(() => document.getElementById('view').textContent.replace(/\s/g, ' '));
    assert.ok(!/Archivées/.test(await txt()));
    await p.locator('.fc', { hasText: 'Clem' }).getByText('Archiver').click(); await p.waitForTimeout(150);
    assert.deepEqual(patch, ['{"archivee":true}']); let t = await txt(); assert.ok(!/Clem|FAC-1/.test(t) && /Mari/.test(t) && /Archivées 1/.test(t), t);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 0, 'débordement ' + over);
    await p.evaluate(() => viewCompta()); t = await txt(); assert.ok(/10 600,00 €/.test(t) && /Factures archivées \(1\)/.test(t) && !/Clem/.test(t), t);
    assert.equal(await p.evaluate(() => nextNum('FAC', S.factures).length > 0), true);
    await p.evaluate(() => { viewFactures(); setFacFilter('arch'); }); assert.ok(/Clem/.test(await txt()));
    await p.screenshot({ path: '/tmp/arch.png' });
    await p.getByText('Remettre').click(); await p.waitForTimeout(150); t = await txt(); assert.ok(/Clem/.test(t) && /Mari/.test(t) && !/Archivées/.test(t));
    assert.deepEqual(errs, []); console.log('ARCHIVE OK');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
