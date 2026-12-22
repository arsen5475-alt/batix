// Test d'interface étape 3 — historique, proposition approchante, « Mémoriser ce prix ». Serveur SIMULÉ avec rules.js (modèle = stub).
const { chromium } = require('playwright'); const path = require('path'); const assert = require('assert');
(async () => {
  const { buildDraft, toLegacy } = await import('../supabase/functions/ai-devis-v2/rules.js');
  const H = [{ designation: 'Peinture des murs', unite: 'm²', prix: 24, date: '2026-09-01', mat: 'entreprise' }, { designation: 'Peinture murs', unite: 'm²', prix: 26, date: '2026-10-12', mat: 'entreprise' }, { designation: 'Peinture des murs', unite: 'm²', prix: 30, date: '2026-11-03', mat: 'entreprise' }, { designation: 'Pose carrelage sol', unite: 'm²', prix: 45, date: '2026-08-02', mat: 'entreprise' }];
  const stub = { lines: [{ designation: 'Peinture murs', description: '', quantity: 20, unit: 'm²', unit_price_ht: null, price_basis: 'none', evidence: null, library_ref: null, origin: 'text' },
    { designation: 'Pose carrelage sol cuisine', description: '', quantity: 9, unit: 'm²', unit_price_ht: null, price_basis: 'none', evidence: null, library_ref: null, origin: 'text' }] };
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const sent = { biblio: [], feedback: [], body: null };
  await p.route(/^(?!file:)/, async (r) => {
    const u = r.request().url(), m = r.request().method();
    if (u.includes('/functions/v1/ai-devis-v2')) { sent.body = JSON.parse(r.request().postData());
      const d = buildDraft(stub, { description: sent.body.description, bibliotheque: sent.body.bibliotheque, history: H, mat: sent.body.mat });
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ draft: d, lignes: toLegacy(d), quota: { used: 1, limit: 50 } }) }); }
    if (u.includes('/rest/v1/bibliotheque') && m !== 'GET') { sent.biblio.push([m, JSON.parse(r.request().postData())]); return r.fulfill({ contentType: 'application/json', body: '[{"id":"b9","designation":"Pose carrelage sol cuisine","unite":"m²","prix_unitaire":48}]' }); }
    if (u.includes('/rest/v1/price_feedback')) { sent.feedback.push(JSON.parse(r.request().postData())); return r.fulfill({ contentType: 'application/json', body: '[]' }); }
    if (u.includes('/rest/v1/')) return r.fulfill({ contentType: 'application/json', body: '[]' });
    return r.abort();
  });
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  const out = await p.evaluate(async () => { S.company = { id: 'c1', nom: 'Test', subscription_status: 'active' }; S.user = { email: 't@t.fr' }; S.token = 'x'; S.devis = []; S.clients = []; S.biblio = [];
    document.getElementById('auth').classList.add('hidden'); document.getElementById('app').classList.remove('hidden');
    const t = 'Peinture murs 20 m² et pose carrelage sol cuisine 9 m²'; applyAILines(await fetchAILines(t), t);
    const metas = () => [...document.querySelectorAll('.ligne-meta')].map(e => e.textContent);
    const r = { l: ED.lignes.map(x => [x.src, +x.prix_unitaire || null, +x.montant || null]), m0: metas(), tot0: document.getElementById('e-totbox').textContent };
    useOption(1, 0); r.l2 = ED.lignes.map(x => [x.src, +x.prix_unitaire, +x.montant]); r.tot1 = document.getElementById('e-totbox').textContent;
    // prix ajusté à la main puis mémorisé
    ED.lignes[1].prix_unitaire = 48; ED.lignes[1].src = 'user'; updateAmt(1); refreshMeta(1); r.m1 = metas()[1];
    await saveToBiblio(1); await new Promise(z => setTimeout(z, 100)); r.m2 = metas()[1]; r.src = ED.lignes[1].src; return r; });
  await p.screenshot({ path: path.resolve(__dirname, 'ui-test3.png'), fullPage: true });
  assert.equal(sent.body.mat, 'entreprise');
  assert.deepEqual(out.l[0], ['hist', 26, 520]); assert.ok(/Historique · médiane de 3 devis · dernier le 03\/11\/2026/.test(out.m0[0]));
  assert.deepEqual(out.l[1], ['todo', null, null]); assert.ok(/45,00.*Pose carrelage sol/.test(out.m0[1])); assert.ok(/incomplet/.test(out.tot0));
  assert.deepEqual(out.l2[1], ['hist', 45, 405]); assert.ok(/925,00/.test(out.tot1) && !/incomplet/.test(out.tot1));
  assert.ok(/Mémoriser ce prix/.test(out.m1)); assert.ok(/Prix mémorisé/.test(out.m2)); assert.equal(out.src, 'biblio');
  assert.equal(sent.biblio[0][0], 'POST'); assert.equal(sent.biblio[0][1].prix_unitaire, 48);
  assert.deepEqual([sent.feedback[0].work_key, sent.feedback[0].old_price, sent.feedback[0].new_price, sent.feedback[0].unit, sent.feedback[0].scope], ['carrelage cuisine pose sol', null, 48, 'm²', 'entreprise']);
  assert.deepEqual(errs, []);
  console.log('UI test étape 3 OK', JSON.stringify({ ligne1: out.l[0], ligne2: out.l2[1], feedback: sent.feedback[0].work_key }));
  await b.close();
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
