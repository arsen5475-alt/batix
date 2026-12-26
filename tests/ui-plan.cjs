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
      if (m === 'DELETE') { const id = u.match(/id=eq\.([^&]+)/)[1]; srv.deleted = (srv.deleted || []).concat(id); srv.rows = srv.rows.filter(x => x.id !== id); return r.fulfill({ contentType: 'application/json', body: '[]' }); }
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

  // 3 bis) vue 3D : faces triées du fond vers l'avant, murs de devant transparents, rotation au doigt
  const v3 = await p.evaluate(() => { plView('3d'); const F = pl3dFaces(); const walls = F.filter(f => f.t === 'wall'); const svg = document.getElementById('pl-3d');
    const o = { n: F.length, floors: F.filter(f => f.t === 'floor').length, walls: walls.length, front: walls.filter(w => w.front).length, back: walls.filter(w => !w.front).length, doors: F.filter(f => f.t === 'door').length,
      order: F.findIndex(f => f.front) > F.map(f => !f.front && f.t !== 'floor').lastIndexOf(true), first: F[0].t, polys: svg.querySelectorAll('polygon').length, shown: svg.style.display !== 'none' && document.getElementById('pl-svg').style.display === 'none' };
    const az0 = PL3.az; PL3.az = (PL3.az + 180) % 360; const F2 = pl3dFaces().filter(f => f.t === 'wall'); o.flip = F2.filter(w => w.front).length; PL3.az = az0; plView('2d'); o.back2d = document.getElementById('pl-svg').style.display !== 'none'; return o; });
  assert.equal(v3.floors, 1); assert.equal(v3.walls, 6); assert.equal(v3.doors, 1); assert.equal(v3.front + v3.back, 6); assert.ok(v3.front >= 2 && v3.back >= 2); assert.equal(v3.flip, v3.back);
  assert.equal(v3.first, 'floor'); assert.ok(v3.order); assert.ok(v3.polys >= v3.n); assert.ok(v3.shown && v3.back2d);
  // existant / projeté : on abat la cloison entre deux pièces, on ajoute une porte -> démolition et pose calculées, l'existant ne bouge pas
  const df = await p.evaluate(() => { const keep = JSON.stringify(PL.data), act = PL.data.active;
    PL.data = { v: 1, h: 250, active: 'actuel', states: { actuel: { objects: [], rooms: [{ id: 'a', nom: 'Séjour', pts: [[0, 0], [400, 0], [400, 300], [0, 300]] }, { id: 'b', nom: 'Chambre', pts: [[400, 0], [700, 0], [700, 300], [400, 300]] }], openings: [{ id: 'd1', room: 'a', wall: 1, type: 'door', w: 80, h: 204, pos: 100 }, { id: 'w1', room: 'a', wall: 0, type: 'window', w: 120, h: 120, pos: 100 }] } } };
    const walls0 = plStateWalls(PL.data.states.actuel).reduce((s, w) => s + w.len, 0);
    plEtat('projete'); const same = plDiff(); const B = PL.data.states.projete;
    B.rooms = [{ id: 'a', nom: 'Pièce de vie', pts: [[0, 0], [700, 0], [700, 300], [0, 300]] }]; B.openings = [{ id: 'w1', room: 'a', wall: 0, type: 'window', w: 120, h: 120, pos: 100 }, { id: 'n1', room: 'a', wall: 2, type: 'door', w: 90, h: 204, pos: 50 }];
    plDraw(); const d = plDiff(), works = plWorks().map(w => [w.lbl, w.u, w.qty, w.on]);
    const o = { walls0, same: [same.demo_ml, same.neuf_ml, same.portes_dep, same.portes_pose], d: [d.demo_ml, d.demo_m2, d.neuf_ml, d.portes_dep, d.portes_pose, d.fen_dep, d.fen_pose, d.sol_avant, d.sol_apres], works,
      red: document.querySelectorAll('#pl-svg .df.demo').length, green: document.querySelectorAll('#pl-svg .df.neuf').length, panel: document.getElementById('pl-diff').textContent, on: document.getElementById('pl-e-projete').classList.contains('on') };
    B.rooms.push({ id: 'c', nom: 'Bureau', pts: [[500, 0], [700, 0], [700, 150], [500, 150]] }); const d2 = plDiff(); o.d2 = [d2.demo_ml, d2.neuf_ml, d2.neuf_m2];
    plEtat('actuel'); o.exist = [plS().rooms.length, plS().openings.length, document.getElementById('pl-diff').innerHTML, document.querySelectorAll('#pl-svg .df').length];
    // aimant : un point à 7 cm d'un mur voisin s'y colle ; à 40 cm il reste sur la grille
    o.snap = [plSnapPt(407, 152, 'b'), plSnapPt(440, 152, 'b'), plSnapPt(396, 4, 'b')];
    PL.data = JSON.parse(keep); PL.data.active = act; plDraw(); return o; });
  assert.equal(df.walls0, 2300);                                         // 1400 + 1000 - cloison commune comptée une seule fois (300) ... = 2300
  assert.deepEqual(df.same, [0, 0, 0, 0]);
  assert.deepEqual(df.d, [3, 7.5, 0, 1, 1, 0, 0, 21, 21]);              // cloison de 3 m × 2,50 m ; porte de la cloison déposée, une porte neuve
  assert.deepEqual(df.works.slice(0, 3), [['Démolition de murs et cloisons', 'm²', 7.5, true], ['Dépose de portes', 'u', 1, true], ['Fourniture et pose de portes', 'u', 1, true]]);
  assert.ok(!df.works.some(w => w[0] === 'Portes')); assert.equal(df.red, 1); assert.equal(df.green, 0); assert.ok(/Démolition/.test(df.panel) && df.on);
  assert.deepEqual(df.d2, [3, 3.5, 8.75]);                                // bureau 2 × 1,5 m dans l'angle : 2 + 1,5 m de cloisons neuves
  assert.deepEqual(df.exist, [2, 2, '', 0]);
  assert.deepEqual(df.snap, [[400, 150], [440, 150], [400, 0]]);
  // cloisons : un grand contour 10 × 6 m découpé en trois, puis réuni en L, puis en un seul
  const cl = await p.evaluate(() => { const keep = JSON.stringify(PL.data); const o = {};
    PL.data = { v: 1, h: 250, active: 'actuel', states: { actuel: { objects: [], rooms: [{ id: 'A', nom: 'Logement', pts: [[0, 0], [1000, 0], [1000, 600], [0, 600]] }], openings: [{ id: 'd', room: 'A', wall: 0, type: 'door', w: 90, h: 204, pos: 700 }, { id: 'f', room: 'A', wall: 2, type: 'window', w: 120, h: 120, pos: 100 }] } } };
    const st = plS(), areas = () => st.rooms.map(r => Math.round(plArea(r.pts) / 100) / 100), where = id => { const x = st.openings.find(q => q.id === id); if (!x) return null; const r = st.rooms.find(q => q.id === x.room), w = plWalls(r.pts)[x.wall], u = [(w.b[0] - w.a[0]) / w.len, (w.b[1] - w.a[1]) / w.len]; return [Math.round(w.a[0] + u[0] * x.pos), Math.round(w.a[1] + u[1] * x.pos), Math.round(w.a[0] + u[0] * (x.pos + x.w)), Math.round(w.a[1] + u[1] * (x.pos + x.w))]; };
    const d0 = where('d'), f0 = where('f');
    plTool('part'); PL.part = { room: 'A', wall: 0, pos: 600 }; plDraw(); o.preview = document.querySelectorAll('#pl-svg .pv').length; o.txt = document.getElementById('pl-sel').textContent; plPartGo();
    o.s1 = areas(); o.n1 = st.rooms.length; o.d1 = [where('d'), d0]; o.f1 = [where('f'), f0]; o.tot1 = plTotals().sol;
    const small = st.rooms.find(r => r.id !== 'A'); const wi = plWalls(small.pts).findIndex(w => Math.abs(w.a[0] - w.b[0]) < 1 && Math.abs(w.a[0] - 1000) < 1);     // mur de droite de la petite pièce
    PL.tool = 'part'; PL.part = { room: small.id, wall: wi, pos: 200 }; plPartGo(); o.s2 = areas().sort((x, y) => x - y); o.n2 = st.rooms.length; o.d2 = where('d'); o.f2 = where('f');
    o.walls = Math.round(plStateWalls(st).reduce((s, w) => s + w.len, 0));                    // 32 m de contour + 6 m + 4 m de cloisons
    // réunion : la grande pièce + la partie basse de droite = un L
    const low = st.rooms.filter(r => r.id !== 'A').sort((x, y) => plCentroid(y.pts)[1] - plCentroid(x.pts)[1])[0]; const lw = plWalls(low.pts).findIndex(w => Math.abs(w.a[0] - 600) < 1 && Math.abs(w.b[0] - 600) < 1);
    PL.tool = 'select'; PL.sel = { t: 'wall', id: low.id, wall: lw }; o.can = !!plMergeFind(low, lw); plDraw(); o.btn = /Supprimer cette cloison/.test(document.getElementById('pl-sel').textContent); plMerge();
    o.s3 = areas().sort((x, y) => x - y); o.n3 = st.rooms.length; o.L = st.rooms.find(r => plArea(r.pts) > 3e5).pts.length; o.d3 = where('d'); o.f3 = where('f');
    // puis la dernière cloison : tout redevient une seule pièce
    const last = st.rooms.find(r => plArea(r.pts) < 3e5), k = plWalls(last.pts).findIndex(w => plMergeFind(last, w.i)); PL.sel = { t: 'wall', id: last.id, wall: k }; plMerge(); o.s4 = areas(); o.n4 = st.rooms.length; o.pts4 = st.rooms[0].pts.length; o.d4 = where('d'); o.f4 = where('f'); o.op4 = st.openings.length;
    plUndo(); o.undo = plS().rooms.length; PL.data = JSON.parse(keep); PL.tool = 'select'; PL.sel = null; PL.part = null; plDraw(); return o; });
  assert.equal(cl.preview, 1); assert.ok(/Créer la cloison/.test(cl.txt) && /6,00/.test(cl.txt));
  assert.deepEqual(cl.s1, [36, 24]); assert.equal(cl.n1, 2); assert.equal(cl.tot1, 60); assert.deepEqual(cl.d1[0], cl.d1[1]); assert.deepEqual(cl.f1[0], cl.f1[1]);
  assert.deepEqual(cl.s2, [8, 16, 36]); assert.equal(cl.n2, 3); assert.deepEqual(cl.d2, cl.d1[1]); assert.deepEqual(cl.f2, cl.f1[1]); assert.equal(cl.walls, 4200);
  assert.ok(cl.can && cl.btn); assert.equal(cl.n3, 2); assert.equal(cl.L, 6); assert.deepEqual(cl.d3, cl.d1[1]); assert.deepEqual(cl.f3, cl.f1[1]);
  assert.equal(cl.s3[0] + cl.s3[1], 60); assert.deepEqual(cl.s4, [60]); assert.equal(cl.n4, 1); assert.equal(cl.pts4, 4); assert.deepEqual(cl.d4, cl.d1[1]); assert.deepEqual(cl.f4, cl.f1[1]); assert.equal(cl.op4, 2); assert.equal(cl.undo, 2);
  // plein écran : la scène couvre tout l'écran, puis revient à sa place
  const fs = await p.evaluate(() => { plView('3d'); plFull(); const st = document.querySelector('.pl-stage'), r = st.getBoundingClientRect(); const o = { cover: r.left === 0 && r.top === 0 && Math.round(r.width) === innerWidth && Math.round(r.height) === innerHeight, top: document.elementFromPoint(20, 20).closest('.pl-stage') === st, dims: document.querySelectorAll('#pl-3d .d3').length, wood: document.querySelectorAll('#pl-3d .fl').length };
    plFull(); o.back = document.querySelector('#pl-quant').previousElementSibling === st || !!st.parentElement.closest('#view'); o.n = document.querySelectorAll('.pl-stage').length; plView('2d'); return o; });
  assert.ok(fs.cover && fs.top && fs.back); assert.equal(fs.n, 1); assert.ok(fs.dims >= 2); assert.equal(fs.wood, 1);
  // 3 ter) du plan au devis : quantités du plan, prix de la bibliothèque, « prix à saisir » sinon
  const dv = await p.evaluate(async () => { S.biblio = [{ id: 'b1', designation: 'Peinture des murs', unite: 'm²', prix_unitaire: 20 }, { id: 'b2', designation: 'Peinture plafond — 2 couches', unite: 'm²', prix_unitaire: 25 }, { id: 'b3', designation: 'Plinthes', unite: 'forfait', prix_unitaire: 300 }];
    const keep = PL, t = plTotals(); PL.nom = 'Appartement Dupont'; plToDevis(); const rows = document.querySelectorAll('.pl-dv-row').length, pr = [...document.querySelectorAll('.pl-dv-row .pr')].map(e => e.textContent);
    await plDevisGo(); const o = { t, rows, pr, view: S.view, desc: ED.descChantier, l: ED.lignes.map(x => [x.categorie, x.quantite, x.unite, x.prix_unitaire, x.montant, x.src, x.origin, (x.options || []).length]) };
    PL = keep; plEditor(); plFit(); plTouch(); return o; });
  assert.equal(dv.rows, 6); assert.ok(/20,00/.test(dv.pr[0]) && /prix à saisir/.test(dv.pr[1]));
  assert.deepEqual(dv.l[0], ['Peinture murs', dv.t.murs, 'm²', 20, Math.round(dv.t.murs * 20 * 100) / 100, 'biblio', 'plan', 0]);
  assert.deepEqual(dv.l[1], ['Peinture plafond', 18, 'm²', '', '', 'todo', 'plan', 1]);           // « 2 couches » : proposé, pas appliqué
  assert.deepEqual(dv.l[2].slice(0, 6), ['Revêtement de sol', 18, 'm²', '', '', 'todo']); assert.deepEqual(dv.l[3].slice(0, 6), ['Plinthes', dv.t.plinthes, 'ml', '', '', 'todo']);   // unité différente : pas de reprise
  assert.equal(dv.l.length, 4); assert.equal(dv.desc, 'Relevé : Appartement Dupont');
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
  // suppression d'un plan : refus -> rien ne bouge ; confirmation -> effacé du serveur et de la liste
  assert.equal(await p.locator('.pl-del').count(), 1);
  p.once('dialog', d => d.dismiss()); await p.locator('.pl-del').click(); await p.waitForTimeout(200); assert.equal(srv.rows.length, 1); assert.equal(await p.evaluate(() => !!PL), false);
  p.once('dialog', d => d.accept()); await p.locator('.pl-del').click(); await p.waitForTimeout(400);
  assert.deepEqual(srv.deleted, ['p1']); assert.equal(srv.rows.length, 0); assert.ok(/Aucun plan/.test(await p.evaluate(() => document.getElementById('pl-list').textContent)));
  assert.deepEqual(errs, []);
  console.log('BATIX PLAN V1.1 OK', JSON.stringify({ L: g.qL, rect: g.q, posts: srv.posts, patches: srv.patches }));
  await b.close();
})().catch(e => { console.error('ECHEC', e.message.split('\n').slice(0, 6).join(' | ')); process.exit(1); });
