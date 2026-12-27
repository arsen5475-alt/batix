// Documents légaux : fenêtre, onglets, lien direct, case d'acceptation à l'inscription
const { chromium } = require('playwright'); const assert = require('assert'); const path = require('path');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const calls = [];
  await p.route(/^(?!file:)/, r => { const u = r.request().url(), m = r.request().method();
    if (u.includes('/auth/v1/signup')) { calls.push(JSON.parse(r.request().postData())); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: 't', refresh_token: 'r', user: { id: 'u1', email: 'a@b.fr' } }) }); }
    if (u.includes('/rest/v1/rpc/create_company')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'c1', nom: 'Test', subscription_status: 'active' }) });
    if (u.includes('/rest/v1/')) return r.fulfill({ contentType: 'application/json', body: '[]' }); return r.abort(); });
  const file = 'file://' + path.join(__dirname, '..', 'index.html');
  try {
    // lien direct : ?legal=cgv ouvre les CGV par-dessus la vitrine
    await p.goto(file + '?legal=cgv'); await p.waitForTimeout(300);
    assert.ok(await p.locator('#legal.on').isVisible()); assert.equal(await p.locator('#lg-body h1').textContent(), 'Conditions générales de vente');
    assert.ok(/Projet de document/.test(await p.locator('.lg-draft').textContent()));
    // les cinq documents s'affichent, sans « undefined » ni gabarit non résolu
    const docs = await p.evaluate(() => LEGAL_ORDER.map(k => { openLegal(k); const t = document.getElementById('lg-body'); return { k, h1: t.querySelector('h1').textContent, len: t.textContent.length, h2: t.querySelectorAll('h2').length, bad: /undefined|\$\{|NaN/.test(t.textContent), todo: t.querySelectorAll('.lg-todo').length, on: document.querySelector('.lg-tabs .on').textContent }; }));
    assert.equal(docs.length, 5); docs.forEach(d => { assert.ok(d.len > 900, d.k); assert.ok(d.h2 >= 4, d.k); assert.ok(!d.bad, d.k); assert.equal(d.on, d.h1); });
    assert.ok(docs.find(d => d.k === 'mentions').todo >= 5);
    // faits propres à Batix repris dans les textes
    const txt = await p.evaluate(() => LEGAL_ORDER.map(k => { openLegal(k); return document.getElementById('lg-body').textContent; }).join('\n'));
    for (const w of ['105 512 776', '29,90 euros hors taxes par mois', '35,88', '30 jours', 'Supabase', 'Stripe', 'Anthropic', 'article 28', 'CNIL', 'contact@fixar-pro.fr', 'porteurs']) assert.ok(txt.includes(w), w);
    await p.keyboard.press('Escape'); assert.ok(!(await p.locator('#legal.on').count()));
    for (const w of ['2023/2854', '30 jours calendaires', 'Banque centrale européenne', 'majoré de 10 points', 'hors établissement', 'QUALITÉ DE COMMERÇANT', '65 Chulia Street', 'Anthropic Ireland']) assert.ok(txt.includes(w), w);
    for (const w of ['décision 2021/914', 'Cadre de protection des données UE–États-Unis', '15 jours à l\'avance']) assert.ok(txt.includes(w), w);
    assert.ok(!/garantie à confirmer/.test(txt));
    assert.ok(!/970 Toa Payoh|sauvegardes assurées/.test(txt)); assert.ok(!/Sauvegarde quotidienne/.test(await p.content()));
    // export : toutes les familles de données annoncées dans les CGV y figurent
    const exp = await p.evaluate(async () => { const o = window.dlFile, c = S.company; let out; S.company = { id: 'c1', nom: 'T' }; window.dlFile = (n, x) => { out = JSON.parse(x); }; await exportBackup(); window.dlFile = o; S.company = c; return out ? Object.keys(out) : null; });
    for (const k of ['company', 'clients', 'devis', 'factures', 'depenses', 'heures', 'ouvriers', 'paies', 'rapports', 'photos', 'events', 'biblio', 'plans']) assert.ok(exp && exp.includes(k), k);
    // nom : FIXAR Devis partout, plus aucune mention visible de l'ancien nom ; engagement de séparation présent
    assert.ok(txt.includes('FIXAR Devis') && txt.includes('plateforme de mise en relation')); assert.ok(!/batix/i.test(txt));
    assert.ok(!/batix/i.test(await p.evaluate(() => [document.title, document.getElementById('landing').textContent, document.getElementById('auth').textContent].join(' ').replace(/https?:\S+/g, ''))));
    // vitrine : liens du pied de page
    await p.goto(file); await p.waitForTimeout(200); assert.equal(await p.locator('.lp-legal a').count(), 5);
    await p.locator('.lp-legal a', { hasText: 'Confidentialité' }).click(); assert.equal(await p.locator('#lg-body h1').textContent(), 'Politique de confidentialité');
    const box = await p.locator('.lg-box').boundingBox(); assert.ok(box.width <= 390 && box.height <= 844);
    await p.locator('.lg-x').click(); assert.ok(!(await p.locator('#legal.on').count()));
    // inscription : refusée sans la case, acceptée avec, date et version envoyées
    await p.evaluate(() => lpGo('signup')); assert.ok(await p.locator('#cgu-fld').isVisible());
    await p.fill('#a-company', 'Test'); await p.fill('#a-email', 'a@b.fr'); await p.fill('#a-pass', 'secret12');
    await p.click('#a-submit'); await p.waitForTimeout(150); assert.equal(calls.length, 0); assert.ok(/Cochez la case/.test(await p.locator('#auth-msg').textContent()));
    await p.locator('#cgu-fld a').first().click(); assert.ok(await p.locator('#legal.on').isVisible()); await p.locator('.lg-x').click(); assert.equal(await p.locator('#a-cgu').isChecked(), false);   // ouvrir le document ne coche pas la case
    await p.check('#a-cgu'); await p.click('#a-submit'); await p.waitForTimeout(300);
    assert.equal(calls.length, 1); assert.equal(calls[0].data.cgu_version, await p.evaluate(() => LEGAL_VERSION)); assert.ok(Math.abs(Date.now() - Date.parse(calls[0].data.cgu_accepted_at)) < 60000);
    // connexion : pas de case
    await p.goto(file); await p.evaluate(() => lpGo('login')); assert.ok(!(await p.locator('#cgu-fld').isVisible()));
    // polices : servies par Batix, aucun appel à Google
    const src = require('fs').readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'); assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(src));
    for (const f of src.match(/fonts\/[a-z-]+\.woff2/g)) assert.ok(require('fs').statSync(path.join(__dirname, '..', f)).size > 10000, f);
    const fonts = await p.evaluate(async () => { await document.fonts.ready; await Promise.all([document.fonts.load('600 16px Inter', 'é€'), document.fonts.load('700 16px "Space Grotesk"', 'é€'), document.fonts.load('400 16px Inter', 'Привет')]); return [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')); });
    assert.ok(fonts.includes('Inter') && fonts.includes('Space Grotesk'), JSON.stringify(fonts)); assert.ok(fonts.filter(f => f === 'Inter').length >= 2);
    assert.ok(!(await p.evaluate(() => LEGAL_ORDER.map(k => LEGAL[k].h()).join('')).then(x => /Google/.test(x))));
    assert.deepEqual(errs, []);
    console.log('LEGAL OK', JSON.stringify(docs.map(d => [d.k, d.len, d.todo])));
  } catch (e) { console.error('ECHEC', e.message.split('\n').slice(0, 6).join(' | '), errs); process.exitCode = 1; }
  await b.close();
})();
