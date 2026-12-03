'use strict';

// Run with node --test tests/smoke.cjs. No package installation needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const root = join(__dirname, '..');
const html = readFileSync(join(root, 'play.html'), 'utf8');
const source = readFileSync(join(root, 'game.js'), 'utf8');
const instrumented = source.replace(/\}\)\(\);\s*$/, `
  globalThis.inspect = {
    get round() { return round; },
    spawnSlots, crossingTime, fallY, windX, sizes,
  };
})();`);

function harness(random = () => .5, clipboard, width = 480) {
  const nodes = {};
  let now = 0;
  let frame;
  let selected;
  const drawings = [];
  const ctx = new Proxy({}, {
    get: (target, key) => target[key] ?? ((...args) => drawings.push([key, ...args])),
  });
  function element(hidden) {
    let capture;
    const handlers = {};
    const classes = new Set();
    return {
      hidden, textContent: '', classes,
      addEventListener: (name, fn) => { handlers[name] = fn; },
      emit: (name, event) => handlers[name]?.(event),
      getContext: () => ctx,
      getBoundingClientRect: () => ({ left: 10, width }),
      setPointerCapture: (id) => { capture = id; },
      hasPointerCapture: (id) => capture === id,
      releasePointerCapture: () => { capture = undefined; },
      focus() { this.focused = true; },
      classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
    };
  }
  for (const [tag, id] of Array.from(html.matchAll(/(<[^>]+\bid="([^"]+)"[^>]*>)/g), (m) => m.slice(1))) {
    nodes[id] = element(/\bhidden\b/.test(tag));
  }
  const document = Object.assign(element(false), {
    getElementById: (id) => nodes[id],
    createRange: () => ({ selectNodeContents: (node) => { selected = node.textContent; } }),
  });
  const sandbox = {
    document, navigator: { clipboard }, Math: Object.assign(Object.create(Math), { random }),
    performance: { now: () => now }, setTimeout() {},
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    cancelAnimationFrame: () => { frame = null; },
    window: { getSelection: () => ({ removeAllRanges() {}, addRange() {} }) },
    Image: class {
      addEventListener(name, fn) { this.onLoad = fn; }
      set src(path) { this.path = path; this.onLoad(); }
    },
  };
  vm.runInNewContext(instrumented, sandbox);
  function pointer(name, x, time, id = 1) {
    nodes.field.emit(name, {
      clientX: 10 + x * width / 480, pointerId: id, button: 0,
      pointerType: 'mouse', buttons: 1, timeStamp: time * 1000,
    });
  }
  return {
    nodes, drawings, ...sandbox.inspect,
    get round() { return sandbox.inspect.round; },
    get selected() { return selected; },
    start: () => nodes.start.emit('click'),
    step(seconds) {
      now = seconds * 1000;
      drawings.length = 0;
      assert.ok(frame, 'animation frame scheduled');
      frame(now);
    },
    hide(hidden, seconds) {
      now = seconds * 1000;
      document.hidden = hidden;
      document.emit('visibilitychange');
    },
    pointer,
    tap(x, time) {
      pointer('pointerdown', x, time);
      pointer('pointerup', x, time);
    },
  };
}

const text = (game, id) => game.nodes[id].textContent;
const basicTimes = [];
for (let t = .25; t <= 22; t += .96 - .48 * (t / 24)) basicTimes.push(t);

function scripted(initial, rolls, fallback = .5) {
  const queue = [initial, ...rolls];
  return harness(() => queue.shift() ?? fallback);
}

// Synthetic timed crossings exercise exact boundaries through the frame loop.
// Separate tests below use naturally spawned items and real crossing times.
function crossing(game, time, type = 0, size = 1, x = 240) {
  game.round.items.push({ spawn: time - 1, crossing: time, type, size, x, missed: false });
}

test('combo increments, both multiplier transitions, all reset rules and max combo', () => {
  const game = harness(() => .01);
  game.start();
  game.round.spawnIndex = game.spawnSlots.length;
  for (let i = 1; i <= 7; i++) {
    crossing(game, i / 2, i === 2 ? 1 : 0);
    game.step(i / 2);
    assert.equal(text(game, 'combo'), `${i}連 ×${i < 4 ? 1 : i < 7 ? 1.5 : 2}`);
    assert.equal(game.round.score, [10, 50, 60, 75, 90, 105, 145][i - 1]);
  }
  for (const [i, type, x, combo] of [
    [4, 2, 420, 7], [5, 0, 420, 0], [6, 0, 240, 1],
    [7, 1, 420, 0], [8, 0, 240, 1], [9, 2, 240, 0],
  ]) {
    crossing(game, i, type, 1, x);
    if (i === 9) game.tap(198, 9);
    if (i === 8) game.tap(170, 8);
    game.step(i);
    assert.equal(game.round.combo, combo);
  }
  game.step(24);
  assert.equal(text(game, 'stats'), '注文 0件 ・ 最大 7連');
});

test('fever starts at 20 inclusive, scores golden ×4, survives burnt and ends at 4 seconds', () => {
  const game = harness(() => 0);
  game.start();
  game.round.spawnIndex = game.spawnSlots.length;
  for (let i = 0; i < 6; i++) crossing(game, 1 + i);
  crossing(game, 20, 1);
  game.step(20);
  assert.equal(game.round.score, 235);
  assert.equal(text(game, 'fever'), '星屑フィーバー あと4秒');
  assert.equal(game.drawings.filter(([method]) => method === 'fillText').length, 4);
  crossing(game, 21, 2);
  game.step(21);
  assert.equal(game.round.score, 215);
  assert.equal(text(game, 'fever'), '星屑フィーバー あと3秒');
  crossing(game, 22);
  game.step(22);
  assert.equal(game.round.score, 235);
  crossing(game, 24);
  game.step(24);
  assert.equal(text(game, 'final-score'), '245点');
});

test('fever cannot retrigger and first combo seven after 20 seconds is too late', () => {
  for (const time of [7, 20.001]) {
    const game = harness(() => 0);
    game.start();
    game.round.spawnIndex = game.spawnSlots.length;
    for (let i = 1; i <= 6; i++) crossing(game, i);
    crossing(game, time);
    game.step(time);
    assert.equal(game.round.feverStart, time === 7 ? 7 : null);
    if (time !== 7) continue;
    crossing(game, 8, 2);
    for (let i = 12; i <= 18; i++) crossing(game, i);
    game.tap(170, 8);
    game.tap(240, 12);
    game.tap(310, 16);
    game.tap(282, 17);
    game.tap(240, 18);
    game.step(18);
    assert.equal(game.round.combo, 7);
    assert.equal(game.round.feverStart, 7);
    assert.equal(text(game, 'fever'), '');
  }
});

test('31 basic spawn times and only eligible midpoint spawns, including skipped frames', () => {
  for (const phase of [null, 'early', 'late']) {
    let calls = 0;
    const game = harness(() => { calls++; return .5; });
    game.start();
    const slots = Array.from(game.spawnSlots);
    const base = slots.filter(({ extra }) => !extra).map(({ time }) => time);
    assert.deepEqual(base, basicTimes);
    assert.equal(base.length, 31);
    assert.ok(Math.abs(base.at(-1) - 21.953) < .001);
    // Use a fixed fever start to test an inclusive midpoint and a late window.
    const start = phase === 'early' ? slots[17].time : 20;
    game.round.feverStart = phase === null ? null : start;
    let previous = 0;
    for (const { time, extra } of slots) {
      const count = calls;
      game.step(time + 1e-9);
      const spawned = !extra || (phase !== null && time >= start && time < start + 4);
      assert.equal(calls - count, (spawned ? 3 : 0) + (time >= 6.2 && previous < 6.2 ? 1 : 0));
      previous = time;
      // Isolate spawn cadence from completed orders and automatic fever.
      game.round.items.length = 0;
    }
  }
  function play(skipped) {
    const game = harness(() => .5);
    game.start();
    if (!skipped) for (let i = 1; i < 2400; i++) game.step(i / 100);
    game.step(24);
    return ['final-score', 'stats', 'share'].map((id) => text(game, id));
  }
  assert.deepEqual(play(true), play(false));
});

test('all six orders show progress, award fixed bonuses and draw a different order', () => {
  const orders = [
    ['黄金、2枚ちょうだい！', 2, 90, 1, 1, 240, 80],
    ['大きいの、3枚お願い！', 3, 65, 0, 2, 240, 42],
    ['ちび星、3枚お願い！', 3, 75, 0, 0, 240, 24],
    ['星を5枚、続けてね！', 5, 80, 0, 1, 240, 60],
    ['醤油の星、6枚ね！', 6, 60, 0, 1, 240, 75],
    ['焦げ、3枚よけて！', 3, 50, 2, 1, 420, 0],
  ];
  for (const [index, [line, goal, bonus, type, size, x, points]] of orders.entries()) {
    const game = scripted((index + .5) / 6, [0]);
    game.start();
    game.round.spawnIndex = game.spawnSlots.length;
    const label = (n) => `注文　${line}　${n}/${goal}`;
    assert.equal(text(game, 'order'), label(0));
    for (let i = 1; i <= goal; i++) {
      crossing(game, i, type, size, x);
      game.step(i);
      if (i < goal) assert.equal(text(game, 'order'), label(i));
    }
    assert.equal(game.round.score, points + bonus);
    assert.equal(game.round.ordersDone, 1);
    assert.equal(text(game, 'order'), index === 0 ? '注文　大きいの、3枚お願い！　0/3' : '注文　黄金、2枚ちょうだい！　0/2');
    assert.equal(text(game, 'reaction'), `注文ぴったり！ +${bonus}点`);
    assert.ok(game.nodes.order.classes.has('completed'));
    crossing(game, goal + .2, 2);
    game.step(goal + .6);
    assert.ok(!game.nodes.order.classes.has('completed'));
    assert.equal(text(game, 'reaction'), `注文ぴったり！ +${bonus}点`);
  }
});

test('streak order resets while other order progress is retained', () => {
  for (const [roll, initialType, retained] of [[.58, 0, 0], [0, 1, 1]]) {
    const game = harness(() => roll);
    game.start();
    game.round.spawnIndex = game.spawnSlots.length;
    for (const [time, type, x, progress] of [
      [1, initialType, 240, 1], [2, 2, 420, 1], [3, 0, 420, retained],
      [4, retained ? 0 : initialType, 240, 1], [5, 2, 240, retained],
    ]) {
      crossing(game, time, type, 1, x);
      game.step(time);
      assert.equal(game.round.orderProgress, progress);
    }
  }
});

test('wind warning, opposite arrows, 70 units/s, clamping, and catch-time X during fever', () => {
  const game = harness(() => .5);
  game.start();
  game.round.spawnIndex = game.spawnSlots.length;
  game.round.feverStart = 6;
  game.step(6.199);
  assert.equal(text(game, 'wind-message'), '');
  game.step(6.2);
  assert.equal(text(game, 'wind-message'), '風くるよ');
  assert.equal(text(game, 'wind-arrow'), '→');
  assert.match(text(game, 'fever'), /星屑フィーバー/);
  game.step(7);
  assert.equal(text(game, 'wind-message'), '風きたっ');
  assert.ok(game.nodes.wind.classes.has('blowing'));
  const item = { spawn: 6.5, x: 240 };
  assert.equal(game.windX(item, 7.5), 275);
  assert.equal(game.windX({ spawn: 7.25, x: 240 }, 7.5), 257.5);
  assert.equal(game.windX({ spawn: 6, x: 440 }, 8.6), 456);
  assert.equal(game.windX(item, 8.6), 352);
  assert.equal(game.windX(item, 9), 352);
  crossing(game, 7.5, 0, 1, 190); // Spawns at 6.5, drifts to X=225.
  game.step(7.5);
  assert.equal(game.round.score, 20);
  game.step(8.6);
  assert.equal(text(game, 'wind-message'), '');
  game.step(14.2);
  assert.equal(text(game, 'wind-message'), '風くるよ');
  assert.equal(text(game, 'wind-arrow'), '←');
  game.step(15);
  assert.equal(text(game, 'wind-message'), '風きたっ');
  assert.equal(game.windX({ spawn: 6, x: 440 }, 15.5), 421);
  game.step(16.6);
  assert.equal(text(game, 'wind-message'), '');
});

test('all nine size scores, RNG boundaries, sprite scale, fall speed and catch boundaries', () => {
  for (const [type, typeRoll] of [0, .72, .82].entries()) {
    for (const [size, sizeRoll] of [0, .25, .75].entries()) {
      const tolerance = [40, 48, 56][size];
      for (const offset of [0, .01]) {
        const game = scripted(.2, [typeRoll, sizeRoll, .5]);
        game.start();
        game.step(.75);
        const item = game.round.items[0];
        assert.equal(item.type, type);
        assert.equal(item.size, size);
        assert.equal(item.x, 240);
        assert.equal(item.spawn, .25);
        const draw = game.drawings.find(([method, image]) => method === 'drawImage' && image.path === `assets/${['senbei', 'gold', 'burnt'][type]}.webp`);
        assert.equal(draw[4], (type === 1 ? 44 : 40) * [.8, 1, 1.2][size]);
        const expectedY = -22 + [1.15, 1, .85][size] * (90 + 80 * (.75 ** 3 - .25 ** 3) / 24 ** 2);
        assert.ok(Math.abs(draw[3] + draw[5] / 2 - expectedY) < 1e-10);
        assert.equal(game.drawings.filter(([method]) => method === 'arc').length, [1, 0, 3][size]);
        game.tap(240 + tolerance + offset, .76);
        game.step(item.crossing + .001);
        assert.equal(game.round.score, offset ? 0 : [[8, 10, 14], [32, 40, 56], [-20, -20, -20]][type][size]);
      }
    }
  }
});

test('same-time crossings use spawn order and the latest pointer sample before the crossing', () => {
  const game = harness(() => .5, undefined, 320);
  game.start();
  game.round.spawnIndex = game.spawnSlots.length;
  for (let i = 1; i < 5; i++) crossing(game, i / 2);
  crossing(game, 3, 2, 1, 100);
  crossing(game, 3, 0, 1, 100);
  game.tap(100, 3);
  game.tap(432, 3.01);
  game.step(3.5);
  assert.equal(game.round.combo, 1);
  assert.equal(game.round.orderProgress, 1);
  assert.equal(game.round.score, 35);
  assert.equal(text(game, 'reaction'), 'あっ、それ試作品！');
});

test('full loop, exact share text, copy fallback and replay reset', async () => {
  const game = harness(() => .5, { writeText: async () => { throw Error('blocked'); } });
  game.start();
  for (let tick = 1; tick <= 120; tick++) {
    const time = tick / 10;
    const item = game.round.items.find(({ crossing, missed }) => !missed && crossing <= time);
    if (item) game.tap(game.windX(item, item.crossing), time - .1);
    game.step(time);
  }
  assert.ok(game.round.ordersDone > 0);
  assert.ok(game.round.feverStart !== null);
  game.step(23.999);
  const { score, maxCombo, ordersDone } = game.round;
  assert.equal(game.nodes.results.hidden, true);
  game.step(24);
  assert.equal(game.nodes.results.hidden, false);
  assert.equal(text(game, 'record'), '');
  assert.equal(text(game, 'final-score'), `${score}点`);
  assert.equal(text(game, 'stats'), `注文 ${ordersDone}件 ・ 最大 ${maxCombo}連`);
  assert.equal(text(game, 'share'), `星煎餅キャッチで${score}点・注文${ordersDone}件。超えられる？ #星煎餅キャッチ\nhttps://ueda-misaki.github.io/hoshi-senbei-catch/`);
  await game.nodes.copy.emit('click');
  assert.equal(text(game, 'status'), '長押しでコピーしてね');
  assert.equal(game.selected, text(game, 'share'));
  assert.ok(game.nodes.share.focused);
  game.nodes.replay.emit('click');
  assert.equal(text(game, 'score'), '0点');
  assert.equal(text(game, 'time'), 'あと24秒');
  assert.equal(text(game, 'combo'), '0連 ×1');
  assert.equal(text(game, 'fever'), '');
  assert.equal(text(game, 'wind-message'), '');
  assert.match(text(game, 'order'), /0\/5$/);
  assert.equal(game.round.maxCombo, 0);
  assert.equal(game.round.feverStart, null);
  assert.equal(game.round.windDirection, 0);
  assert.equal(game.round.ordersDone, 0);
  assert.equal(game.round.trayX, 240);
  assert.equal(game.round.items.length, 0);
  assert.equal(text(game, 'status'), '');
});

test('pause freezes time, wind and fever, releases pointer and resumes in place', () => {
  const game = harness(() => .5);
  game.start();
  game.round.feverStart = 6;
  game.pointer('pointerdown', 300, 6.7);
  game.step(6.9);
  game.hide(true, 6.9);
  assert.equal(game.nodes.field.hasPointerCapture(1), false);
  game.hide(false, 56.9);
  game.step(56.9);
  assert.equal(text(game, 'wind-message'), '風くるよ');
  assert.equal(text(game, 'time'), 'あと18秒');
  assert.equal(text(game, 'fever'), '星屑フィーバー あと4秒');
  assert.equal(game.round.trayX, 300);
  game.step(57.1);
  assert.equal(text(game, 'wind-message'), '風きたっ');
  assert.equal(text(game, 'time'), 'あと17秒');
});

test('fever midpoint starts inclusive and ends exclusive, after tied crossings', () => {
  for (const activeAtSlot of [true, false]) {
    let calls = 0;
    const game = harness(() => { calls++; return 0; });
    game.start();
    const offset = 25;
    const { time, extra } = game.spawnSlots[offset];
    assert.ok(extra);
    game.round.spawnIndex = offset;
    if (activeAtSlot) {
      game.round.combo = 6;
      crossing(game, time);
    } else {
      game.round.feverStart = time - 4;
    }
    game.step(time - .01);
    const before = calls;
    game.step(time + 1e-9);
    assert.equal(calls - before, activeAtSlot ? 3 : 0);
    if (activeAtSlot) assert.equal(game.round.score, 40);
  }
});

test('tied catches can advance a new order and final completion wins reaction priority', () => {
  const game = scripted(0, [.85, 0]);
  game.start();
  game.round.spawnIndex = game.spawnSlots.length;
  crossing(game, 1, 1);
  game.step(1);
  crossing(game, 2, 1);
  for (let i = 0; i < 3; i++) crossing(game, 2, 2, 1, 420);
  game.step(2);
  assert.equal(game.round.ordersDone, 2);
  assert.equal(game.round.score, 220);
  assert.equal(text(game, 'reaction'), '注文ぴったり！ +50点');
  assert.equal(text(game, 'order'), '注文　黄金、2枚ちょうだい！　0/2');
  crossing(game, 3, 1);
  crossing(game, 3, 1);
  game.step(3);
  assert.equal(text(game, 'reaction'), 'お届けできた！ +90点');
});

test('copy success preserves exact text and a late rejection cannot change replay', async () => {
  let copied;
  let reject;
  const game = harness(() => .5, {
    writeText(value) {
      if (copied) return new Promise((resolve, fail) => { reject = fail; });
      copied = value;
      return Promise.resolve();
    },
  });
  game.start();
  game.step(24);
  await game.nodes.copy.emit('click');
  assert.equal(copied, text(game, 'share'));
  assert.equal(text(game, 'status'), 'コピーしたよ！');
  const pending = game.nodes.copy.emit('click');
  game.nodes.replay.emit('click');
  reject(Error('blocked'));
  await pending;
  assert.equal(text(game, 'status'), '');
});

test('both pages share the same game body and mock keeps the five X sandbox frames', () => {
  const index = readFileSync(join(root, 'index.html'), 'utf8');
  assert.equal(index.split('<body>')[1], html.split('<body>')[1]);
  for (const page of [index, html]) {
    assert.equal(Array.from(page.matchAll(/<button\b/g)).length, 3);
    assert.match(page, /href="game\.css"/);
    assert.match(page, /src="game\.js"/);
  }
  const mock = readFileSync(join(root, 'tests', 'mock.html'), 'utf8');
  const frames = Array.from(mock.matchAll(/<iframe[^>]+>/g), ([tag]) => tag);
  assert.equal(frames.length, 5);
  ['480×480', '381×381', '320×320', '381×480', '320×480'].forEach((frame, i) => {
    assert.ok(frames[i].includes(`title="${frame}"`));
    assert.ok(frames[i].includes('sandbox="allow-popups allow-same-origin allow-scripts allow-presentation"'));
    assert.ok(frames[i].includes('allow="autoplay; fullscreen; web-share"'));
    assert.ok(frames[i].includes('src="../play.html?autoplay=1&amp;auto_play=true"'));
  });
});

test('result bands rotate independently and records only appear for a strictly higher score', () => {
  const game = harness(() => .5);
  game.start();
  const outcomes = [
    [-20, '私の初焼きもこんな感じ！ もう一枚いこ？', ''],
    [0, '焦げたのまで拾ってくれたの？ 先輩、やさしすぎ！', '新記録！ 私、ちゃんと測りましたよ'],
    [0, '私の初焼きもこんな感じ！ もう一枚いこ？', ''],
    [199, 'お皿、あったまってきましたね。次はもう一枚！', '更新！ 今の焼き加減、覚えとこ'],
    [200, 'お皿からいい音しそう。液体金属マリンバにしちゃう？', '新記録！ 私、ちゃんと測りましたよ'],
    [449, '先輩、そのお皿さばき、私にも教えて？', '更新！ 今の焼き加減、覚えとこ'],
    [450, 'いい焼き上がり！ 私のおやつ分、一枚残してね？', '新記録！ 私、ちゃんと測りましたよ'],
    [749, '終盤の星まで拾うんだ。先輩、手つきが本気！', '更新！ 今の焼き加減、覚えとこ'],
    [750, 'えっ、私の煎餅、全部持ってく気ですか？', '新記録！ 私、ちゃんと測りましたよ'],
  ];
  for (const [index, [score, verdict, record]] of outcomes.entries()) {
    game.round.spawnIndex = game.spawnSlots.length;
    game.round.score = score;
    game.step((index + 1) * 24);
    assert.equal(text(game, 'verdict'), verdict);
    assert.equal(text(game, 'record'), record);
    game.nodes.replay.emit('click');
  }
});
