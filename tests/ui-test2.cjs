// Test d'interface étape 2 — photo seule, double clic, panne réseau. Serveur SIMULÉ avec rules.js (modèle = stub).
const { chromium } = require('playwright'); const path = require('path'); const assert = require('assert');
(async () => {
  const { buildDraft, toLegacy } = await import('../supabase/functions/ai-devis-v2/rules.js');
  const stub = { lines: [{ designation: 'Peinture murs', description: 'surface estimée ~12 m²', quantity: 12, unit: 'm²', unit_price_ht: 30, price_basis: 'estimate', evidence: null, library_ref: null, origin: 'photo' }], questions: ['Quelle surface de murs à peindre ?'], suggestions: [] };
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  let calls = 0, mode = 'ok', lastBody = null;
  await p.route(/^(?!file:)/, async (r) => {
    const u = r.request().url();
    if (u.includes('/functions/v1/ai-devis-v2')) { calls++; if (mode === 'down') return r.abort();
      lastBody = JSON.parse(r.request().postData()); await new Promise(z => setTimeout(z, 300));
      const d = buildDraft(stub, { description: lastBody.description, bibliotheque: lastBody.bibliotheque, hasImages: lastBody.images.length > 0, photos: lastBody.images.length, channel: lastBody.channel });
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ draft: d, lignes: toLegacy(d), quota: { used: 1, limit: 50 } }) }); }
    if (u.includes('/rest/v1/')) return r.fulfill({ contentType: 'application/json', body: '[]' });
    return r.abort();
  });
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  await p.evaluate(() => { S.company = { id: 'c1', nom: 'Test', subscription_status: 'active' }; S.user = { email: 't@t.fr' }; S.token = 'x'; S.devis = []; S.clients = []; S.biblio = [];
    document.getElementById('auth').classList.add('hidden'); document.getElementById('app').classList.remove('hidden'); });
  // 1) photo seule + double clic : un seul appel, quantité non devinée
  const out = await p.evaluate(async () => {
    const img = 'data:image/png;base64,iVBORw0KGgo='; const a = fetchAILines('', [img]); let second = '';
    try { await fetchAILines('', [img]); } catch (e) { second = e.message; }
    const lines = await a; applyAILines(lines, '');
    return { second, l: ED.lignes.map(x => ({ q: x.quantite, src: x.src, origin: x.origin, m: x.montant })), meta: document.querySelector('.ligne-meta').textContent, notes: ED.aiNotes || '', tot: document.getElementById('e-totbox').textContent };
  });
  assert.equal(calls, 1, 'un seul appel malgré le double clic'); assert.ok(/déjà en cours/.test(out.second));
  assert.equal(lastBody.channel, 'photo'); assert.equal(out.l[0].q, ''); assert.equal(out.l[0].origin, 'photo'); assert.equal(out.l[0].src, 'ia');
  assert.ok(/Vu sur photo/.test(out.meta)); assert.ok(/Quelle surface/.test(out.notes) && /non mesurable sur photo/.test(out.notes));
  await p.screenshot({ path: path.resolve(__dirname, 'ui-test2.png'), fullPage: true });
  // 2) panne réseau : message clair, texte conservé, aucun document créé
  mode = 'down';
  const out2 = await p.evaluate(async () => { go('accueil'); await new Promise(z => setTimeout(z, 50)); const ta = document.getElementById('assist-txt'); ta.value = 'Peinture 20 m² à 25 €'; await assistAI();
    return { txt: document.getElementById('assist-txt').value, msg: document.getElementById('assist-msg').textContent, n: S.devis.length }; });
  assert.equal(out2.txt, 'Peinture 20 m² à 25 €'); assert.ok(/conservé/.test(out2.msg) && /Continuer à la main/.test(out2.msg)); assert.equal(out2.n, 0);
  const out3 = await p.evaluate(() => { manualFromAssist(); return { d: ED.descChantier, n: ED.lignes.length }; });
  assert.equal(out3.d, 'Peinture 20 m² à 25 €'); assert.deepEqual(errs, []);
  // 3) photo seule, le modèle ne renvoie que des suggestions : on choisit, puis le devis s'ouvre avec « Prix à saisir »
  mode = 'ok'; stub.lines = []; stub.suggestions = ['Remplacement carrelage sol', 'Faïence murale']; stub.questions = ['Dimensions de la pièce ?'];
  const out4 = await p.evaluate(async () => { go('accueil'); await new Promise(z => setTimeout(z, 50)); document.getElementById('assist-txt').value = ''; _assistImgs = ['data:image/png;base64,iVBORw0KGgo=']; await assistAI();
    const m = document.getElementById('assist-msg').textContent; aiSuggest(0, 1); assistOpenExtra();
    return { m, l: ED.lignes.map(x => [x.categorie, x.src, x.montant]) }; });
  assert.ok(/Dimensions de la pièce/.test(out4.m) && /Remplacement carrelage sol/.test(out4.m)); assert.deepEqual(out4.l, [['Remplacement carrelage sol', 'todo', '']]);
  console.log('UI test étape 2 OK', JSON.stringify({ calls, ligne: out.l[0], panne: out2.msg.slice(0, 60) }));
  await b.close();
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
