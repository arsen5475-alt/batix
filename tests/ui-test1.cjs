// Test d'interface n°1 — le serveur est SIMULÉ avec le vrai module rules.js (réponse du modèle = stub).
// Lancer : node tests/ui-test1.cjs   (Playwright + Chromium requis)
const { chromium } = require('playwright'); const path = require('path'); const assert = require('assert');
(async () => {
  const { buildDraft, toLegacy } = await import('../supabase/functions/ai-devis-v2/rules.js');
  const T1 = 'TEST BATIX — Peinture murs 20 m² à 25 €/m² HT et pose de plinthes 10 ml à 8 €/ml HT. Deux lignes uniquement.';
  const stub = { lines: [ // le modèle « se trompe » exprès : estimation + 2 couches
    { designation: 'Peinture des murs', description: '2 couches', quantity: 20, unit: 'm²', unit_price_ht: 25, price_basis: 'estimate', evidence: '20 m² à 25 €/m² HT', library_ref: null },
    { designation: 'Pose de plinthes', description: '', quantity: 10, unit: 'ml', unit_price_ht: 8, price_basis: 'estimate', evidence: '10 ml à 8 €/ml HT', library_ref: null }], questions: [], suggestions: [] };
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let posted = null;
  await p.route(/^(?!file:)/, async (r) => {
    const u = r.request().url();
    if (u.includes('/functions/v1/ai-devis-v2')) { const body = JSON.parse(r.request().postData()); const d = buildDraft(stub, { description: body.description, bibliotheque: body.bibliotheque, tvaRate: body.tva });
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ draft: d, lignes: toLegacy(d), quota: { used: 1, limit: 50 } }) }); }
    if (u.includes('/rest/v1/devis_lignes') && r.request().method() === 'POST') { posted = JSON.parse(r.request().postData()); return r.fulfill({ contentType: 'application/json', body: '[]' }); }
    if (u.includes('/rest/v1/devis') && r.request().method() === 'POST') return r.fulfill({ contentType: 'application/json', body: '[{"id":"d1"}]' });
    if (u.includes('/rest/v1/')) return r.fulfill({ contentType: 'application/json', body: '[]' });
    return r.abort();
  });
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  const out = await p.evaluate(async (T1) => {
    S.company = { id: 'c1', nom: 'Test', subscription_status: 'active', tva_applicable: false }; S.user = { email: 't@t.fr' }; S.token = 'x';
    S.devis = []; S.clients = [{ id: 'cl1', nom: 'Client test' }]; S.biblio = [{ designation: 'Peinture des murs', unite: 'm²', prix_unitaire: 32 }];
    document.getElementById('auth').classList.add('hidden'); document.getElementById('app').classList.remove('hidden');
    const lines = await fetchAILines(T1); applyAILines(lines, T1);
    const res = { n: ED.lignes.length, src: ED.lignes.map(l => l.src), pu: ED.lignes.map(l => +l.prix_unitaire), m: ED.lignes.map(l => +l.montant),
      desc: ED.lignes.map(l => l.categorie + ' ' + l.description).join('|'), meta: [...document.querySelectorAll('.ligne-meta')].map(e => e.textContent), ht: document.getElementById('e-totbox').textContent };
    ED.tva = 10; calcTotal(); res.t10 = document.getElementById('e-totbox').textContent.replace(/\s/g, ' ');
    ED.tva = 0; calcTotal(); document.getElementById('e-client').value = 'cl1';
    return res;
  }, T1);
  await p.screenshot({ path: path.resolve(__dirname, 'ui-test1.png'), fullPage: true });
  await p.evaluate(() => saveDevis()); await p.waitForTimeout(500);
  assert.equal(out.n, 2); assert.deepEqual(out.src, ['user', 'user']); assert.deepEqual(out.pu, [25, 8]); assert.deepEqual(out.m, [500, 80]);
  assert.ok(!/couche/i.test(out.desc), 'pas de couches inventées'); assert.ok(out.meta.every(t => /Prix saisi/.test(t) && !/estim/i.test(t)));
  assert.ok(/580,00/.test(out.ht)); assert.ok(/58,00/.test(out.t10) && /638,00/.test(out.t10));
  assert.deepEqual(posted.map(r => r.price_source), ['user', 'user']); assert.deepEqual(posted.map(r => r.montant), [500, 80]);
  assert.deepEqual(errs, []);
  console.log('UI test n°1 OK', JSON.stringify({ src: out.src, ht: out.ht.trim(), t10: out.t10.trim(), saved: posted.map(r => [r.categorie, r.montant, r.price_source]) }));
  await b.close();
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
