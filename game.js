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
    { asset: 'senbei', size: 40, points: 10, color: '#c68547' },
    { asset: 'gold', size: 44, points: 40, color: '#d9a441' },
    { asset: 'burnt', size: 40, points: -20, color: '#4c3731' },
  ];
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
  const thresholds = [1, 80, 160, 240];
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
    for (const item of round.items) {
      drawCracker(context, item.kind, item.x, fallY(elapsed, item.spawn), item.kind.size);
    }
    drawCatcher(round.trayX);
  }

  function paintMascot() {
    mascotContext.clearRect(0, 0, 144, 144);
    drawCracker(mascotContext, crackers[0], 72, 72, 144);
  }

  function fallY(time, spawn) {
    return -22 + 180 * (time - spawn) + 80 * (time ** 3 - spawn ** 3) / duration ** 2;
  }

  function crossingTime(spawn) {
    if (fallY(duration, spawn) < catchY) return Infinity;
    let before = spawn;
    let after = duration;
    while (after - before > 1e-10) {
      const midpoint = (before + after) / 2;
      if (fallY(midpoint, spawn) < catchY) before = midpoint;
      else after = midpoint;
    }
    return after;
  }

  function spawnUntil(elapsed) {
    while (round.nextSpawn <= 22 && round.nextSpawn <= elapsed) {
      const spawn = round.nextSpawn;
      const roll = Math.random();
      const kind = crackers[roll < .72 ? 0 : roll < .82 ? 1 : 2];
      const x = 24 + Math.random() * 432;
      round.items.push({ spawn, x, kind, crossing: crossingTime(spawn), missed: false });
      round.nextSpawn += .96 - .48 * (spawn / duration);
    }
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
    spawnUntil(elapsed);
    let priority = -1;
    let sampleIndex = 0;
    const samples = round.samples;

    // Earlier spawns are always lower on the board at a given time.
    round.items = round.items.filter((item) => {
      if (!item.missed && item.crossing <= elapsed) {
        while (sampleIndex + 1 < samples.length && samples[sampleIndex + 1].time <= item.crossing) {
          sampleIndex += 1;
        }
        if (Math.abs(item.x - samples[sampleIndex].x) <= trayRadius) {
          round.score += item.kind.points;
          const event = crackers.indexOf(item.kind) + 1;
          if (event !== 1 || !round.firstNormal) priority = Math.max(priority, event);
          if (event === 1) round.firstNormal = true;
          return false;
        }
        item.missed = true;
      }
      return fallY(elapsed, item.spawn) < 502;
    });
    while (sampleIndex + 1 < samples.length && samples[sampleIndex + 1].time <= elapsed) {
      sampleIndex += 1;
    }
    round.samples = samples.slice(sampleIndex);

    if (priority >= 0) {
      reactionLabel.textContent = nextLine(reactions[priority]);
      round.reactionUntil = elapsed + 1.2;
    } else if (elapsed >= round.reactionUntil) {
      reactionLabel.textContent = '';
    }
    scoreLabel.textContent = scoreText(round.score);
    timeLabel.textContent = `あと${Math.ceil(duration - elapsed)}秒`;

    if (elapsed >= duration) finish();
    else paint(elapsed);
  }

  function scoreText(points) {
    return `${String(points).replace('-', '−')}点`;
  }

  function start() {
    if (round) return;
    const startedAt = performance.now();
    round = {
      startedAt, pausedAt: document.hidden ? startedAt : null,
      score: 0, trayX: startX, nextSpawn: .25, items: [], firstNormal: false,
      samples: [{ time: 0, x: startX }], reactionUntil: 1.2,
    };
    waiting.hidden = true;
    results.hidden = true;
    hud.hidden = false;
    copyStatus.textContent = '';
    scoreLabel.textContent = scoreText(0);
    timeLabel.textContent = 'あと24秒';
    reactionLabel.textContent = nextLine(reactions[0]);
    paint();
    if (round.pausedAt === null) frameId = requestAnimationFrame(tick);
  }

  function finish() {
    releasePointer();
    const points = round.score;
    round = null;
    hud.hidden = true;
    results.hidden = false;
    get('final-score').textContent = scoreText(points);
    const band = thresholds.filter((threshold) => points >= threshold).length;
    get('verdict').textContent = nextLine(verdicts[band]);
    get('record').textContent = best !== null && points > best ? nextLine(records) : '';
    best = best === null ? points : Math.max(best, points);
    share.textContent = `星煎餅キャッチで${points}点。超えられる？ #星煎餅キャッチ\n${pageUrl}`;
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
