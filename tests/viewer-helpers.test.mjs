// Checks for the pure helpers behind the continuous-scroll PDF viewer (0.44.4).
// Run: node tests/viewer-helpers.test.mjs
import assert from 'node:assert/strict';
import { rdp, segDist, smoothPath, mergeLineRects, markBox, hitMark, topHit, inkHex, INK } from '../js/annots.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('rdp keeps the ends and drops points on a straight line', () => {
  const pts = Array.from({ length: 20 }, (_, i) => ({ x: i, y: 0 }));
  const out = rdp(pts, 0.3);
  assert.equal(out.length, 2); assert.deepEqual(out[0], pts[0]); assert.deepEqual(out[1], pts[19]);
});
ok('rdp keeps a real corner', () => {
  const out = rdp([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 10, y: 10 }], 0.3);
  assert.equal(out.length, 3);
});
ok('segDist is the distance to the segment, not the line', () => {
  assert.equal(segDist({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 3);
  assert.equal(segDist({ x: 14, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 5);
});
ok('smoothPath: one point is a dot, two points a line, more are curves through midpoints', () => {
  assert.match(smoothPath([{ x: 1, y: 2 }]), /^M1 2l/);
  assert.equal(smoothPath([{ x: 0, y: 0 }, { x: 4, y: 4 }]), 'M0 0L4 4');
  assert.match(smoothPath([{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 4, y: 0 }]), /^M0 0Q2 2 3 1L4 0$/);
  assert.equal(smoothPath([]), '');
});
ok('mergeLineRects joins pieces on a line and keeps lines apart', () => {
  const out = mergeLineRects([{ x: .1, y: .1, w: .1, h: .02 }, { x: .2, y: .101, w: .1, h: .02 }, { x: .1, y: .14, w: .2, h: .02 }]);
  assert.equal(out.length, 2); assert.ok(Math.abs(out[0].w - .2) < 1e-9);
});
ok('mergeLineRects stops a bar from reaching into the next line', () => {
  const out = mergeLineRects([{ x: .1, y: .1, w: .3, h: .03 }, { x: .1, y: .12, w: .3, h: .03 }]);
  assert.equal(out.length, 2); assert.ok(out[0].y + out[0].h <= out[1].y + 1e-9);
});
ok('hitMark: pen is hit near the stroke, not away from it', () => {
  const m = { type: 'pen', w: 2.6, path: [[.1, .5], [.9, .5]] };
  assert.ok(hitMark(m, { x: 300, y: 395 }, 600, 800, 4));
  assert.ok(!hitMark(m, { x: 300, y: 420 }, 600, 800, 4));
});
ok('hitMark: a box is hit on its edge, not inside', () => {
  const m = { type: 'rect', w: 2, rects: [[.1, .1, .5, .5]] };
  assert.ok(hitMark(m, { x: 60, y: 200 }, 600, 800, 4));
  assert.ok(!hitMark(m, { x: 200, y: 300 }, 600, 800, 4));
});
ok('hitMark: an oval is hit on its outline', () => {
  const m = { type: 'ellipse', w: 2, rects: [[.2, .2, .4, .2]] };   // 240 x 160 at (120,160)
  assert.ok(hitMark(m, { x: 120, y: 240 }, 600, 800, 4));
  assert.ok(!hitMark(m, { x: 240, y: 240 }, 600, 800, 4));
});
ok('hitMark: highlight and note use their boxes', () => {
  assert.ok(hitMark({ type: 'highlight', rects: [[.1, .1, .3, .02]] }, { x: 100, y: 88 }, 600, 800, 2));
  assert.ok(hitMark({ type: 'note', rects: [[.5, .5, .01, .01]] }, { x: 310, y: 410 }, 600, 800, 2));
});
ok('topHit returns the mark drawn last', () => {
  const a = { id: 'a', page: 1, type: 'highlight', rects: [[.1, .1, .3, .02]] }, b = { id: 'b', page: 1, type: 'highlight', rects: [[.1, .1, .3, .02]] };
  assert.equal(topHit([a, b], 1, { x: 100, y: 88 }, 600, 800, 2).id, 'b');
  assert.equal(topHit([a, b], 2, { x: 100, y: 88 }, 600, 800, 2), null);
});
ok('markBox covers a pen stroke with its width', () => {
  const b = markBox({ type: 'pen', w: 4, path: [[.1, .1], [.2, .3]] }, 600, 800);
  assert.ok(b.x < 60 && b.y < 80 && b.x + b.w > 120 && b.y + b.h > 240);
});
ok('old colour ids still resolve to an ink colour', () => {
  for (const id of ['yellow', 'green', 'pink', 'blue']) assert.match(inkHex(id), /^#[0-9a-f]{6}$/i);
  assert.equal(INK.length, 5);
});
console.log(n + ' checks passed');
