// BATIX PLAN V1.1 — géométrie, dessin au doigt, annuler/rétablir, sauvegarde auto et hors ligne. Serveur SIMULÉ.
const { chromium } = require('playwright'); const path = require('path'); const assert = require('assert');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const srv = { rows: [], posts: 0, patches: 0, down: false };
  await p.route(/^(?!file:)/, async (r) => { const u = r.request().url(), m = r.request().method();
    if (u.includes('/rest/v1/plans')) { if (srv.down) return r.abort();
      if (m === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(srv.rows) });
      const body = JSON.parse(r.request().postData());
      if (m === 'POST') { srv.posts++; const row = { id: 'p' + srv.posts, ...body }; srv.rows.unshift(row); return r.fulfill({ contentType: 'application/json', body: JSON.stringify([row]) }); }
      if (m === 'PATCH') { srv.patches++; const id = u.match(/id=eq\.([^&]+)/)[1]; Object.assign(srv.rows.find(x => x.id === id), body); return r.fulfill({ contentType: 'application/json', body: '[]' }); } }
    if (u.includes('/rest/v1/')) return r.fulfill({ contentType: 'application/json', body: '[]' });
    return r.abort(); });
  await p.goto('file://' + path.resolve(__dirname, '../index.html'));
  await p.evaluate(() => { S.company = { id: 'c1', nom: 'Test', subscription_status: 'active' }; S.user = { email: 't@t.fr' }; S.token = 'x'; S.devis = []; S.clients = []; S.biblio = [];
    document.getElementById('landing').classList.add('hidden'); document.getElementById('auth').classList.add('hidden'); document.getElementById('app').classList.remove('hidden'); });

  // 1) géométrie pure
  const g = await p.evaluate(() => { const rect = { id: 'r', pts: [[0, 0], [400, 0], [400, 300], [0, 300]] };
    const ops = [{ room: 'r', wall: 0, type: 'door', w: 83, h: 204, pos: 100 }, { room: 'r', wall: 1, type: 'window', w: 120, h: 125, pos: 50 }];
    const L = { id: 'l', pts: [[0, 0], [500, 0], [500, 200], [300, 200], [300, 400], [0, 400]] };
    const r2 = JSON.parse(JSON.stringify(rect)); plSetWallLen(r2, 0, 520); const L2 = JSON.parse(JSON.stringify(L)); plSetWallLen(L2, 0, 600);
    return { q: plQuant(rect, ops, 250), qL: plQuant(L, [], 250), r2: r2.pts, L2area: plArea(L2.pts) / 1e4, len: [plLen('4,2'), plLen('4.20'), plLen('420'), plLen('0,83'), plLen('abc')] }; });
  assert.deepEqual(g.q, { sol: 12, plafond: 12, murs: 31.81, perimetre: 14, plinthes: 13.17, portes: 1, fenetres: 1 });   // 14×2,5 − 0,83×2,04 − 1,2×1,25
  assert.deepEqual([g.qL.sol, g.qL.perimetre, g.qL.murs], [16, 18, 45]);                                                 // pièce en L
  assert.deepEqual(g.r2, [[0, 0], [520, 0], [520, 300], [0, 300]]); assert.equal(g.L2area, 18);
  assert.deepEqual(g.len, [420, 420, 420, 83, null]);
  // queue de 40 cm laissée par un doigt (cas réel sur iPhone) : retirée, périmètre juste
  const sp = await p.evaluate(() => { const c = plClean([[0, 0], [390, 0], [390, 300], [430, 300], [0, 300]]); return { c, per: plPerim(c) / 100, a: plArea(c) / 1e4, mid: plClean([[0, 0], [200, 0], [400, 0], [400, 300], [0, 300]]).length }; });
  assert.deepEqual(sp.c, [[0, 0], [390, 0], [390, 300], [0, 300]]); assert.equal(sp.per, 13.8); assert.equal(sp.a, 11.7); assert.equal(sp.mid, 4);

  // pièce de travers (cas réel : haut 4,20, bas 4,15) : redressée, et un angle déplacé garde l'équerre
  const sq = await p.evaluate(() => { const skew = [[0, 0], [420, 0], [415, 410], [0, 405]]; const o = plOrtho(skew);
    const pent = [[0, 0], [400, 0], [400, 300], [200, 450], [0, 300]];
    return { is: plIsOrtho(skew, 15), exact: plIsOrtho(skew, 0.6), o, oExact: plIsOrtho(o, 0.6), pent: plIsOrtho(pent, 15) }; });
  assert.equal(sq.is, true); assert.equal(sq.exact, false); assert.deepEqual(sq.o, [[0, 0], [420, 0], [420, 410], [0, 410]]); assert.equal(sq.oExact, true); assert.equal(sq.pent, false);
  // 2) dessin au doigt d'une pièce en L sur la grille, fermeture sur le premier point
  await p.evaluate(() => { go('plans'); }); await p.waitForTimeout(200); await p.evaluate(() => plOpen()); await p.waitForTimeout(100);
  await p.evaluate(() => plTool('draw'));
  const tap = async (x, y) => { const pos = await p.evaluate(([x, y]) => { const r = document.getElementById('pl-svg').getBoundingClientRect(), v = PL.vb; return [r.left + (x - v.x) / v.w * r.width, r.top + (y - v.y) / v.h * r.height]; }, [x, y]); await p.touchscreen.tap(pos[0], pos[1]); await p.waitForTimeout(40); };
  for (const [x, y] of [[0, 0], [503, 4], [497, 200], [300, 203], [300, 400], [2, 398], [0, 0]]) await tap(x, y);   // doigts imprécis : accroche à la grille et à l'équerre
  let st = await p.evaluate(() => ({ rooms: plS().rooms.map(r => r.pts), tool: PL.tool, t: plTotals() }));
  assert.deepEqual(st.rooms, [[[0, 0], [500, 0], [500, 200], [300, 200], [300, 400], [0, 400]]]); assert.equal(st.tool, 'select'); assert.equal(st.t.sol, 16);

  // doigt très imprécis (jusqu'à 30 cm d'écart) : la pièce fermée est quand même d'équerre
  await p.evaluate(() => { plPush(); plS().rooms = []; plTool('draw'); PL.vb.x = 900; PL.vb.y = 900; PL.vb.w = 800; plDraw(); });
  for (const [x, y] of [[1000, 1000], [1410, 1028], [1385, 1300], [1022, 1275], [1000, 1000]]) await tap(x, y);
  const fr = await p.evaluate(() => { const r = plS().rooms[0]; const ok = plIsOrtho(r.pts, 0.6), n = r.pts.length; plUndo(); plUndo(); plFit(); return { ok, n, back: plS().rooms.length }; });
  assert.equal(fr.ok, true); assert.equal(fr.n, 4); assert.equal(fr.back, 1);
  // bouton « Fermer la pièce » : 6 angles posés sans retoucher le premier point
  await p.evaluate(() => { plPush(); plS().rooms = []; plTool('draw'); PL.vb.x = 1900; PL.vb.y = 1900; PL.vb.w = 800; plDraw(); });
  for (const [x, y] of [[2000, 2000], [2500, 2000], [2500, 2200], [2300, 2200], [2300, 2400], [2000, 2400]]) await tap(x, y);
  const cb = await p.evaluate(() => { const txt = document.getElementById('pl-sel').textContent, hint = document.getElementById('pl-hint').textContent, dims = [...document.querySelectorAll('#pl-svg text.dim')].map(e => e.textContent);
    plCloseDraft(); const r = plS().rooms[0]; const o = { txt, hint, dims, area: plArea(r.pts) / 1e4, n: r.pts.length, tool: PL.tool }; plUndo(); plUndo(); plFit(); return o; });
  assert.ok(/Fermer la pièce/.test(cb.txt) && /6 angles posés/.test(cb.hint)); assert.deepEqual(cb.dims, ['5,00', '2,00', '2,00', '2,00', '3,00']); assert.equal(cb.area, 16); assert.equal(cb.n, 6); assert.equal(cb.tool, 'select');
  // boutons Porte / Fenêtre : on touche près d'un mur (doigt à 25 cm), l'ouverture se pose dessus
  await p.evaluate(() => { plPush(); plTool('door'); });
  const hintD = await p.evaluate(() => [document.getElementById('pl-hint').textContent, document.getElementById('pl-sel').textContent]);
  await tap(250, 25); await p.evaluate(() => plTool('window')); await tap(20, 300);
  const od = await p.evaluate(() => { const o = plS().openings.map(x => [x.type, x.wall, x.pos]); const t = plTotals(), tool = PL.tool, sel = document.getElementById('pl-sel').textContent; plUndo(); plUndo(); plUndo(); return { o, t, tool, sel, left: plS().openings.length }; });
  assert.ok(/Touchez le mur où poser la porte/.test(hintD[0]) && /Porte/.test(hintD[1]));
  assert.deepEqual(od.o, [['door', 0, 210], ['window', 5, 40]]); assert.equal(od.t.portes, 1); assert.equal(od.t.fenetres, 1); assert.equal(od.tool, 'select'); assert.ok(/Fenêtre/.test(od.sel) && /Largeur/.test(od.sel)); assert.equal(od.left, 0);
  // 3) mur : longueur en cm, porte ; annuler / rétablir
  await p.evaluate(() => { PL.sel = { t: 'wall', id: plS().rooms[0].id, wall: 0 }; plDraw(); plWallLen('600'); PL.sel = { t: 'wall', id: plS().rooms[0].id, wall: 0 }; plAddOpen('door'); });
  st = await p.evaluate(() => ({ t: plTotals(), n: plS().openings.length })); assert.equal(st.t.sol, 18); assert.equal(st.n, 1); assert.equal(st.t.plinthes, 19.17);
  await p.evaluate(() => { plUndo(); plUndo(); }); st = await p.evaluate(() => plTotals()); assert.equal(st.sol, 16); assert.equal(st.portes, 0);
  await p.evaluate(() => { plRedo(); plRedo(); }); st = await p.evaluate(() => plTotals()); assert.equal(st.sol, 18); assert.equal(st.portes, 1);
  await p.screenshot({ path: path.resolve(__dirname, 'ui-plan.png'), fullPage: true });

  // 4) pincement à deux doigts : zoom
  const w0 = await p.evaluate(() => PL.vb.w); await p.evaluate(() => plZoom(.8)); assert.ok(await p.evaluate(() => PL.vb.w) < w0);

  // 5) sauvegarde automatique : appareil d'abord, serveur ensuite, une seule création
  await p.waitForTimeout(4600);
  let sv = await p.evaluate(() => ({ id: PL.id, dirty: PL.dirty, status: document.getElementById('pl-status').textContent, local: Object.keys(plLocalAll()).length }));
  assert.equal(srv.posts, 1); assert.equal(sv.id, 'p1'); assert.equal(sv.dirty, false); assert.ok(/Enregistré/.test(sv.status)); assert.equal(sv.local, 0);
  await p.evaluate(async () => { await plSave(); await plSave(); }); assert.equal(srv.posts, 1);

  // 6) hors ligne : rien n'est perdu, envoi au retour du réseau
  srv.down = true; await ctx.setOffline(true);
  await p.evaluate(() => { plAddRectTest = () => { plPush(); plS().rooms.push({ id: 'x2', nom: 'Cuisine', pts: [[700, 0], [1000, 0], [1000, 300], [700, 300]] }); plDraw(); }; plAddRectTest(); });
  await p.waitForTimeout(4600);
  sv = await p.evaluate(() => ({ status: document.getElementById('pl-status').textContent, local: Object.values(plLocalAll()).map(d => d.data.states.actuel.rooms.length) }));
  assert.ok(/cet appareil/.test(sv.status)); assert.deepEqual(sv.local, [2]);
  await p.evaluate(() => plBack()); await p.waitForTimeout(300);
  assert.ok(/pas encore envoyé/.test(await p.evaluate(() => document.getElementById('pl-list').textContent)));
  srv.down = false; await ctx.setOffline(false); await p.evaluate(() => viewPlans()); await p.waitForTimeout(400);
  assert.equal(srv.rows[0].data.states.actuel.rooms.length, 2); assert.equal(srv.posts, 1); assert.equal(await p.evaluate(() => Object.keys(plLocalAll()).length), 0);
  assert.ok(!/pas encore envoyé/.test(await p.evaluate(() => document.getElementById('pl-list').textContent)));
  assert.deepEqual(errs, []);
  console.log('BATIX PLAN V1.1 OK', JSON.stringify({ L: g.qL, rect: g.q, posts: srv.posts, patches: srv.patches }));
  await b.close();
})().catch(e => { console.error('ECHEC', e.message.split('\n').slice(0, 6).join(' | ')); process.exit(1); });
