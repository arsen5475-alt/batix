// Marge : Studio Pro (Pilotage et Marge chantier) doit donner le même chiffre que l'onglet Chantiers
const { chromium } = require('playwright'); const assert = require('assert'); const path = require('path');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^(?!file:)/, r => r.request().url().includes('/rest/v1/') ? r.fulfill({ contentType: 'application/json', body: '[]' }) : r.abort());
  try {
    await p.goto('file://' + path.join(__dirname, '..', 'index.html')); await p.waitForTimeout(300);
    const o = await p.evaluate(() => {
      S.company = { id: 'c1', nom: 'T' }; S.clients = []; S.factures = [];
      S.devis = [{ id: 'z', numero: 'VIDE', total: 0, statut: 'brouillon', clients: null }, { id: 'a', numero: 'D-011', total: 3600, statut: 'accepte', clients: { nom: 'Clem' } }, { id: 'n', numero: 'PERTE', total: 100, statut: 'accepte', clients: { nom: 'X' } }];
      S.depenses = [{ devis_id: 'a', montant: 600 }]; S.heures = [{ devis_id: 'a', heures: 8, taux_horaire: 130 }, { devis_id: 'n', heures: 2, taux_horaire: 100 }];
      const lire = t => { renderProTab(t); return [...document.querySelectorAll('#pro-body .pro-item')].map(e => e.textContent.replace(/\s/g, ' ')); };
      return { ref: chantierNums(S.devis[1]).marge, pil: lire('pilotage'), mar: lire('marge') };
    });
    assert.equal(o.ref, 1960);
    assert.ok(/^D-011.*1 960,00 €$/.test(o.pil[0]), o.pil[0]);
    assert.ok(o.pil[1].startsWith('PERTE') && /-100,00/.test(o.pil[1]), o.pil[1]);
    const m = o.mar.find(x => x.startsWith('D-011')); assert.ok(/1 960,00 € \(54\.4%\)/.test(m), m);
    assert.ok(!/NaN|Infinity|undefined/.test(o.mar.concat(o.pil).join())); assert.deepEqual(errs, []);
    console.log('MARGE OK', JSON.stringify(o.mar));
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
