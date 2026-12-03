'use strict';

(function () {
  const get = (id) => document.getElementById(id);
  const field = get('field');
  const context = field.getContext('2d');
  const mascot = get('mascot');
  const mascotContext = mascot.getContext('2d');
  if (!context || !mascotContext) return;

  const waiting = get('waiting');
  const hud = get('hud');
  const results = get('results');
  const scoreLabel = get('score');
  const timeLabel = get('time');
  const comboLabel = get('combo');
  const feverLabel = get('fever');
  const windLabel = get('wind');
  const windArrow = get('wind-arrow');
  const windMessage = get('wind-message');
  const orderLabel = get('order');
  const reactionLabel = get('reaction');
  const share = get('share');
  const copyStatus = get('status');
  const boardSize = 480;
  const duration = 24;
  const catchY = 400;
  const trayRadius = 48;
  const startX = boardSize / 2;
  const pageUrl = 'https://ueda-misaki.github.io/hoshi-senbei-catch/';

  const crackers = [
    { asset: 'senbei', size: 40, points: [8, 10, 14], color: '#c68547' },
    { asset: 'gold', size: 44, points: [32, 40, 56], color: '#d9a441' },
    { asset: 'burnt', size: 40, points: [-20, -20, -20], color: '#4c3731' },
  ];
  const sizes = [
    { scale: .8, speed: 1.15, tolerance: 40, dots: 1 },
    { scale: 1, speed: 1, tolerance: 48, dots: 0 },
    { scale: 1.2, speed: .85, tolerance: 56, dots: 3 },
  ];
  const orders = [
    { line: '黄金、2枚ちょうだい！', goal: 2, bonus: 90, matches: (item, caught) => caught && item.type === 1 },
    { line: '大きいの、3枚お願い！', goal: 3, bonus: 65, matches: (item, caught) => caught && item.type !== 2 && item.size === 2 },
    { line: 'ちび星、3枚お願い！', goal: 3, bonus: 75, matches: (item, caught) => caught && item.type !== 2 && item.size === 0 },
    { line: '星を5枚、続けてね！', goal: 5, bonus: 80, streak: true, matches: (item, caught) => caught && item.type !== 2 },
    { line: '醤油の星、6枚ね！', goal: 6, bonus: 60, matches: (item, caught) => caught && item.type === 0 },
    { line: '焦げ、3枚よけて！', goal: 3, bonus: 50, matches: (item, caught) => !caught && item.type === 2 },
  ];
  const gusts = [
    { warning: 6.2, start: 7, end: 8.6, sign: 1 },
    { warning: 14.2, start: 15, end: 16.6, sign: -1 },
  ];
  const spawnSlots = [];
  for (let time = .25; time <= 22;) {
    spawnSlots.push({ time, extra: false });
    const next = time + (.96 - .48 * (time / duration));
    if (next <= 22) spawnSlots.push({ time: (time + next) / 2, extra: true });
    time = next;
  }

  const orderReactions = ['注文ぴったり！', 'お届けできた！'];
  const reactions = [
    ['落とすよ〜、ほんとに落とすよ〜', '次の小ロット、焼けました！'],
    ['おっ、一枚目！', 'ぱりっ。いい入り！'],
    ['黄金っ！ 私も食べたい', 'きらっ。今のは当たり！'],
    ['あっ、それ試作品！', 'こげっ。次はよけよ！'],
  ];
  const verdicts = [
    ['私の初焼きもこんな感じ！ もう一枚いこ？', '焦げたのまで拾ってくれたの？ 先輩、やさしすぎ！'],
    ['お皿、あったまってきましたね。次はもう一枚！', '星、ちゃんと拾えてる！ 私の初焼きより順調です'],
    ['お皿からいい音しそう。液体金属マリンバにしちゃう？', '先輩、そのお皿さばき、私にも教えて？'],
    ['いい焼き上がり！ 私のおやつ分、一枚残してね？', '終盤の星まで拾うんだ。先輩、手つきが本気！'],
    ['えっ、私の煎餅、全部持ってく気ですか？', '先輩、次の窯は私が見張りますからね！'],
  ];
  const records = ['新記録！ 私、ちゃんと測りましたよ', '更新！ 今の焼き加減、覚えとこ'];
  const thresholds = [1, 200, 450, 750];
  const rotation = new Map();
  const images = new Map();

  let round = null;
  let best = null;
  let frameId = 0;
  let pointerId = null;

  function nextLine(lines) {
    const index = rotation.get(lines) ?? 0;
    rotation.set(lines, (index + 1) % lines.length);
    return lines[index];
  }

  function drawImage(ctx, asset, x, y, width, height) {
    const image = images.get(asset);
    if (!image) return false;
    ctx.drawImage(image, x, y, width, height);
    return true;
  }

  function drawCracker(ctx, kind, x, y, size) {
    if (drawImage(ctx, kind.asset, x - size / 2, y - size / 2, size, size)) return;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 40, size / 40);
    ctx.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const angle = Math.PI * (point / 5 - .5);
      const radius = point % 2 === 0 ? 19 : 10;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fillStyle = kind.color;
    ctx.strokeStyle = '#3a2f2a';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();

    const burnt = kind === crackers[2];
    ctx.fillStyle = burnt ? '#fffaf0' : '#3a2f2a';
    for (const eye of [-4, 4]) {
      ctx.beginPath();
      ctx.arc(eye, 0, 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, burnt ? 7 : 3, 2.6, burnt ? Math.PI : 0, burnt ? 2 * Math.PI : Math.PI);
    ctx.stroke();
    if (!burnt) {
      ctx.fillStyle = kind === crackers[1] ? '#fffaf0' : '#3a2f2a';
      for (const [seedX, seedY] of [[0, -10], [-10, -4], [9, -3], [7, 10], [-7, 10]]) {
        ctx.fillRect(seedX, seedY, 1.5, 2);
      }
    }
    ctx.restore();
  }

  function drawCatcher(x) {
    if (drawImage(context, 'misaki', x - trayRadius, catchY, 96, 72)) return;
    context.fillStyle = '#d98a9e';
    context.beginPath();
    context.ellipse(x, catchY + 57, 22, 15, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#3a2f2a';
    context.beginPath();
    context.ellipse(x, catchY + 30, 19, 22, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f0c5ab';
    context.beginPath();
    context.ellipse(x, catchY + 34, 13, 12, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#9a6747';
    context.beginPath();
    context.moveTo(x - trayRadius, catchY);
    context.lineTo(x + trayRadius, catchY);
    context.quadraticCurveTo(x + 44, catchY + 9, x + 34, catchY + 9);
    context.lineTo(x - 34, catchY + 9);
    context.quadraticCurveTo(x - 44, catchY + 9, x - trayRadius, catchY);
    context.closePath();
    context.fill();
  }

  function paint(elapsed = 0) {
    if (!drawImage(context, 'paper', 0, 0, boardSize, boardSize)) {
      context.fillStyle = '#fffaf0';
      context.fillRect(0, 0, boardSize, boardSize);
    }
    if (!round) return;
    if (isFever(elapsed)) {
      context.strokeStyle = '#d9a441';
      context.lineWidth = 3;
      context.strokeRect(4, 4, 472, 472);
      context.fillStyle = '#d9a441';
      context.font = '20px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      for (const x of [13, 467]) {
        for (const y of [13, 467]) context.fillText('★', x, y);
      }
    }
    for (const item of round.items) {
      const kind = crackers[item.type];
      const size = sizes[item.size];
      const x = windX(item, elapsed);
      const y = fallY(elapsed, item);
      const width = kind.size * size.scale;
      drawCracker(context, kind, x, y, width);
      context.fillStyle = '#3a2f2a';
      const dotX = Math.min(x + width * .27, boardSize - size.dots * 6);
      for (let dot = 0; dot < size.dots; dot += 1) {
        context.beginPath();
        context.arc(dotX + dot * 6, y - width * .37, 2, 0, Math.PI * 2);
        context.fill();
      }
    }
    drawCatcher(round.trayX);
  }

  function paintMascot() {
    mascotContext.clearRect(0, 0, 144, 144);
    drawCracker(mascotContext, crackers[0], 72, 72, 144);
  }

  function fallY(time, item) {
    const spawn = item.spawn;
    return -22 + sizes[item.size].speed *
      (180 * (time - spawn) + 80 * (time ** 3 - spawn ** 3) / duration ** 2);
  }

  function crossingTime(item) {
    if (fallY(duration, item) < catchY) return Infinity;
    let before = item.spawn;
    let after = duration;
    while (true) {
      const midpoint = (before + after) / 2;
      if (midpoint === before || midpoint === after) return after;
      if (fallY(midpoint, item) < catchY) before = midpoint;
      else after = midpoint;
    }
  }

  function windX(item, time) {
    let x = item.x;
    for (const { start, end, sign } of gusts) {
      const seconds = Math.max(0, Math.min(time, end) - Math.max(item.spawn, start));
      x = Math.max(24, Math.min(456, x + seconds * 70 * round.windDirection * sign));
    }
    return x;
  }

  function spawnItem(spawn) {
    const typeRoll = Math.random();
    const sizeRoll = Math.random();
    const item = {
      spawn,
      type: typeRoll < .72 ? 0 : typeRoll < .82 ? 1 : 2,
      size: sizeRoll < .25 ? 0 : sizeRoll < .75 ? 1 : 2,
      x: 24 + Math.random() * 432,
      missed: false,
    };
    item.crossing = crossingTime(item);
    round.items.push(item);
  }

  function multiplier(combo) {
    return combo >= 7 ? 2 : combo >= 4 ? 1.5 : 1;
  }

  function isFever(time) {
    return round.feverStart !== null && time >= round.feverStart && time < round.feverStart + 4;
  }

  function drawOrder(previous) {
    const candidates = orders.filter((order) => order !== previous);
    round.order = candidates[Math.floor(Math.random() * candidates.length)];
    round.orderProgress = 0;
  }

  function cross(item, x, notify) {
    const caught = Math.abs(windX(item, item.crossing) - x) <= sizes[item.size].tolerance;
    const burnt = item.type === 2;
    const comboBreak = burnt ? caught : !caught;
    if (comboBreak) {
      round.combo = 0;
      if (round.order.streak) round.orderProgress = 0;
    }

    if (caught) {
      const points = crackers[item.type].points[item.size];
      if (burnt) {
        round.score += points;
      } else {
        round.combo += 1;
        round.maxCombo = Math.max(round.combo, round.maxCombo);
        if (round.combo === 7 && round.feverStart === null && item.crossing <= 20) {
          round.feverStart = item.crossing;
        }
        round.score += points * multiplier(round.combo) * (isFever(item.crossing) ? 2 : 1);
      }
      if (item.type !== 0 || !round.firstNormal) notify(item.type + 1);
      if (item.type === 0) round.firstNormal = true;
    }

    const order = round.order;
    if (order.matches(item, caught)) {
      round.orderProgress += 1;
      if (round.orderProgress === order.goal) {
        round.score += order.bonus;
        round.ordersDone += 1;
        round.orderHighlightUntil = item.crossing + .6;
        notify(4, order.bonus);
        drawOrder(order);
      }
    }
    return caught;
  }

  function timeAt(timestamp) {
    return Math.max(0, Math.min(duration, ((round.pausedAt ?? timestamp) - round.startedAt) / 1000));
  }

  function tick(timestamp) {
    frameId = 0;
    if (!round || round.pausedAt !== null) return;
    advance(timeAt(timestamp));
    if (round) frameId = requestAnimationFrame(tick);
  }

  function advance(elapsed) {
    let reaction = null;
    function notify(priority, bonus) {
      if (!reaction || priority >= reaction.priority) reaction = { priority, bonus };
    }

    let sampleIndex = 0;
    const samples = round.samples;

    // Merge scheduled spawns and crossings. Size can reverse crossing order,
    // so find the earliest pending crossing, keeping spawn order for ties.
    while (true) {
      const slot = spawnSlots[round.spawnIndex];
      const spawnTime = slot?.time ?? Infinity;
      const windDraw = round.windDirection === 0 ? gusts[0].warning : Infinity;
      let crossingIndex = -1;
      let crossing = Infinity;
      for (const [index, item] of round.items.entries()) {
        if (!item.missed && item.crossing < crossing) {
          crossing = item.crossing;
          crossingIndex = index;
        }
      }
      const time = Math.min(windDraw, crossing, spawnTime);
      if (time > elapsed) break;
      if (time === windDraw) {
        round.windDirection = Math.random() < .5 ? -1 : 1;
      } else if (time === crossing) {
        while (sampleIndex + 1 < samples.length && samples[sampleIndex + 1].time <= time) {
          sampleIndex += 1;
        }
        const item = round.items[crossingIndex];
        if (cross(item, samples[sampleIndex].x, notify)) round.items.splice(crossingIndex, 1);
        else item.missed = true;
      } else {
        round.spawnIndex += 1;
        if (!slot.extra || isFever(time)) spawnItem(time);
      }
    }

    round.items = round.items.filter((item) => fallY(elapsed, item) < 502);
    while (sampleIndex + 1 < samples.length && samples[sampleIndex + 1].time <= elapsed) {
      sampleIndex += 1;
    }
    round.samples = samples.slice(sampleIndex);

    if (reaction && (reaction.priority === 4 || !round.reactionIsOrder || elapsed >= round.reactionUntil)) {
      const { priority, bonus } = reaction;
      reactionLabel.textContent = priority === 4
        ? `${nextLine(orderReactions)} +${bonus}点`
        : nextLine(reactions[priority]);
      round.reactionUntil = elapsed + 1.2;
      round.reactionIsOrder = priority === 4;
    } else if (elapsed >= round.reactionUntil) {
      reactionLabel.textContent = '';
    }

    updateHud(elapsed);
    if (elapsed >= duration) finish();
    else paint(elapsed);
  }

  function updateHud(elapsed) {
    scoreLabel.textContent = scoreText(round.score);
    timeLabel.textContent = `あと${Math.ceil(duration - elapsed)}秒`;
    comboLabel.textContent = `${round.combo}連 ×${multiplier(round.combo)}`;
    feverLabel.textContent = isFever(elapsed)
      ? `星屑フィーバー あと${Math.ceil(4 - (elapsed - round.feverStart))}秒`
      : '';
    const gust = gusts.find(({ warning, end }) => elapsed >= warning && elapsed < end);
    const blowing = Boolean(gust && elapsed >= gust.start);
    windLabel.classList.toggle('blowing', blowing);
    windArrow.textContent = gust ? (round.windDirection * gust.sign < 0 ? '←' : '→') : '';
    windMessage.textContent = gust ? (blowing ? '風きたっ' : '風くるよ') : '';
    const { order, orderProgress } = round;
    orderLabel.textContent = `注文　${order.line}　${orderProgress}/${order.goal}`;
    orderLabel.classList.toggle('completed', elapsed < round.orderHighlightUntil);
  }

  function scoreText(points) {
    return `${String(points).replace('-', '−')}点`;
  }

  function start() {
    if (round) return;
    const startedAt = performance.now();
    round = {
      startedAt, pausedAt: document.hidden ? startedAt : null,
      score: 0, trayX: startX, spawnIndex: 0, items: [], firstNormal: false,
      combo: 0, maxCombo: 0, feverStart: null, windDirection: 0,
      ordersDone: 0, orderHighlightUntil: 0, reactionIsOrder: false,
      samples: [{ time: 0, x: startX }], reactionUntil: 1.2,
    };
    waiting.hidden = true;
    results.hidden = true;
    hud.hidden = false;
    copyStatus.textContent = '';
    drawOrder();
    updateHud(0);
    reactionLabel.textContent = nextLine(reactions[0]);
    paint();
    if (round.pausedAt === null) frameId = requestAnimationFrame(tick);
  }

  function finish() {
    releasePointer();
    const { score: points, ordersDone, maxCombo } = round;
    round = null;
    hud.hidden = true;
    results.hidden = false;
    get('final-score').textContent = scoreText(points);
    const band = thresholds.filter((threshold) => points >= threshold).length;
    get('verdict').textContent = nextLine(verdicts[band]);
    get('record').textContent = best !== null && points > best ? nextLine(records) : '';
    best = best === null ? points : Math.max(best, points);
    get('stats').textContent = `注文 ${ordersDone}件 ・ 最大 ${maxCombo}連`;
    share.textContent = `星煎餅キャッチで${points}点・注文${ordersDone}件。超えられる？ #星煎餅キャッチ\n${pageUrl}`;
    paint();
  }

  function releasePointer() {
    const id = pointerId;
    pointerId = null;
    if (id !== null && field.hasPointerCapture(id)) field.releasePointerCapture(id);
  }

  function moveTray(event) {
    const rect = field.getBoundingClientRect();
    if (!rect.width) return;
    const x = (event.clientX - rect.left) * boardSize / rect.width;
    round.trayX = Math.max(trayRadius, Math.min(boardSize - trayRadius, x));
    round.samples.push({ time: timeAt(event.timeStamp), x: round.trayX });
  }

  field.addEventListener('pointerdown', (event) => {
    if (!round || round.pausedAt !== null || pointerId !== null || event.button !== 0) return;
    field.setPointerCapture(event.pointerId);
    pointerId = event.pointerId;
    moveTray(event);
  });
  field.addEventListener('pointermove', (event) => {
    if (round && event.pointerId === pointerId) {
      if (event.pointerType === 'mouse' && !(event.buttons & 1)) releasePointer();
      else moveTray(event);
    }
  });
  field.addEventListener('pointerup', (event) => {
    if (round && event.pointerId === pointerId) {
      moveTray(event);
      releasePointer();
    }
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    field.addEventListener(type, (event) => {
      if (event.pointerId === pointerId) releasePointer();
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (!round) return;
    const now = performance.now();
    if (document.hidden) {
      if (round.pausedAt !== null) return;
      releasePointer();
      cancelAnimationFrame(frameId);
      frameId = 0;
      advance(timeAt(now));
      if (round) round.pausedAt = now;
    } else if (round.pausedAt !== null) {
      round.startedAt += now - round.pausedAt;
      round.pausedAt = null;
      frameId = requestAnimationFrame(tick);
    }
  });

  let currentCopy = null;
  get('replay').addEventListener('click', () => {
    currentCopy = null;
    start();
  });
  get('copy').addEventListener('click', async () => {
    const attempt = {};
    currentCopy = attempt;
    try {
      await navigator.clipboard.writeText(share.textContent);
      if (currentCopy === attempt && !results.hidden) copyStatus.textContent = 'コピーしたよ！';
    } catch {
      if (currentCopy !== attempt || results.hidden) return;
      copyStatus.textContent = '長押しでコピーしてね';
      try {
        share.focus();
        const range = document.createRange();
        range.selectNodeContents(share);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      } catch {
        // The visible text remains directly selectable.
      }
    }
  });

  paint();
  paintMascot();
  field.hidden = false;
  mascot.hidden = false;
  get('start').addEventListener('click', start);
  get('start').disabled = false;
  get('init-error').hidden = true;
  setTimeout(() => {
    if (!waiting.hidden) get('idle').textContent = 'お皿、私が持ってますよ〜';
  }, 8000);

  for (const asset of ['paper', 'senbei', 'gold', 'burnt', 'misaki']) {
    const image = new Image();
    image.addEventListener('load', () => {
      images.set(asset, image);
      if (!round) paint();
      if (asset === 'senbei') paintMascot();
    });
    image.src = `assets/${asset}.webp`;
  }
})();
