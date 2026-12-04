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
  const countup = get('countup');
  const muteButton = get('mute');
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
  let countupFrame = null;
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (audioCtx || typeof AudioContext === 'undefined') return;
    try {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') audioCtx.resume()?.catch(() => {});
    } catch {}
  }

  function tone(f0, f1, dur, type, peak, delay = 0) {
    if (!audioCtx || muted) return;
    try {
      const time = audioCtx.currentTime + delay;
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(f0, time);
      oscillator.frequency.exponentialRampToValueAtTime(f1, time + dur);
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(peak, time + .01);
      gain.gain.exponentialRampToValueAtTime(.001, time + dur);
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.start(time);
      oscillator.stop(time + dur + .05);
    } catch {}
  }

  function prng() {
    round.prngState = (round.prngState + 0x6d2b79f5) | 0;
    let t = round.prngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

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
    const scale = size / 40;
    ctx.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const angle = Math.PI * (point / 5 - .5);
      const radius = (point % 2 === 0 ? 19 : 10) * scale;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fillStyle = kind.color;
    ctx.strokeStyle = '#3a2f2a';
    ctx.lineWidth = 1.5 * scale;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();

    const burnt = kind === crackers[2];
    ctx.fillStyle = burnt ? '#fffaf0' : '#3a2f2a';
    for (const eye of [-4, 4]) {
      ctx.beginPath();
      ctx.arc(eye * scale, 0, scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = scale;
    ctx.beginPath();
    ctx.arc(0, (burnt ? 7 : 3) * scale, 2.6 * scale, burnt ? Math.PI : 0, burnt ? 2 * Math.PI : Math.PI);
    ctx.stroke();
    if (!burnt) {
      ctx.fillStyle = kind === crackers[1] ? '#fffaf0' : '#3a2f2a';
      for (const [seedX, seedY] of [[0, -10], [-10, -4], [9, -3], [7, 10], [-7, 10]]) {
        ctx.fillRect(seedX * scale, seedY * scale, 1.5 * scale, 2 * scale);
      }
    }
    ctx.restore();
  }

  function drawCatcher(x, elapsed) {
    const reacting = round.face && elapsed < round.faceUntil;
    const fever = isFever(elapsed);
    const face = reacting ? round.face : fever ? 'face-fever' :
      elapsed % 3 >= 2.85 ? 'face-blink' : 'misaki';
    let y = catchY;
    if (!reacting && !fever) y += Math.sin(elapsed * 2 * Math.PI / 1.8) * 1.5;
    if (face === 'face-joy' || face === 'face-star') {
      const joy = face === 'face-joy';
      const p = 1 - (round.faceUntil - elapsed) / (joy ? .25 : .35);
      y -= Math.sin(p * Math.PI) * (joy ? 7 : 5);
    }
    if (face === 'face-burnt') x += Math.sin(elapsed * 80) * 1.3;
    if (face === 'face-sad') y += 3;
    if (fever) y -= Math.abs(Math.sin(elapsed * 2 * Math.PI / .34)) * 2.5;
    const asset = images.has(face) ? face : 'misaki';
    if (drawImage(context, asset, x - trayRadius, y, 96, 72)) return;
    context.fillStyle = '#d98a9e';
    context.beginPath();
    context.ellipse(x, y + 57, 22, 15, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#3a2f2a';
    context.beginPath();
    context.ellipse(x, y + 30, 19, 22, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f0c5ab';
    context.beginPath();
    context.ellipse(x, y + 34, 13, 12, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#9a6747';
    context.beginPath();
    context.moveTo(x - trayRadius, y);
    context.lineTo(x + trayRadius, y);
    context.quadraticCurveTo(x + 44, y + 9, x + 34, y + 9);
    context.lineTo(x - 34, y + 9);
    context.quadraticCurveTo(x - 44, y + 9, x - trayRadius, y);
    context.closePath();
    context.fill();
  }

  function paintEffects(elapsed) {
    context.save();
    context.fillStyle = '#d9a441';
    const goldAge = elapsed - round.goldFlashAt;
    if (round.goldFlashAt !== null && goldAge >= 0 && goldAge < .35) {
      context.globalAlpha = (1 - goldAge / .35) * .28;
      context.fillRect(0, 0, boardSize, 10);
      context.fillRect(0, boardSize - 10, boardSize, 10);
      context.fillRect(0, 10, 10, boardSize - 20);
      context.fillRect(boardSize - 10, 10, 10, boardSize - 20);
    }
    const feverAge = elapsed - round.feverFlashAt;
    if (round.feverFlashAt !== null && feverAge >= 0 && feverAge < .6) {
      context.globalAlpha = (1 - feverAge / .6) * .30;
      context.fillRect(0, 0, boardSize, boardSize);
    }
    for (const particle of round.particles) {
      const age = elapsed - particle.born;
      if (age < 0 || age >= particle.life) continue;
      const x = particle.x + particle.vx * age;
      const y = particle.y + particle.vy * age + 90 * age * age;
      const p = age / particle.life;
      const r = particle.size * (1 - p * .5);
      const inner = r * .32;
      context.globalAlpha = 1 - p;
      context.fillStyle = particle.color;
      context.beginPath();
      if (particle.puff) {
        context.arc(x, y, r, 0, Math.PI * 2);
      } else {
        context.moveTo(x, y - r);
        context.lineTo(x + inner, y - inner);
        context.lineTo(x + r, y);
        context.lineTo(x + inner, y + inner);
        context.lineTo(x, y + r);
        context.lineTo(x - inner, y + inner);
        context.lineTo(x - r, y);
        context.lineTo(x - inner, y - inner);
        context.closePath();
      }
      context.fill();
    }
    context.restore();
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
    paintEffects(elapsed);
    drawCatcher(round.trayX, elapsed);
  }

  function paintMascot() {
    mascot.width = 144;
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
    const catchX = windX(item, item.crossing);
    const previousScore = round.score;
    const previousMultiplier = multiplier(round.combo);
    const previousFeverStart = round.feverStart;
    const caught = Math.abs(catchX - x) <= sizes[item.size].tolerance;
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
    if (caught) {
      showCatch(item, catchX);
      if (round.score !== previousScore) round.scorePopUntil = item.crossing + .25;
      if (multiplier(round.combo) > previousMultiplier) round.multGlowUntil = item.crossing + .45;
      if (round.feverStart !== previousFeverStart) {
        round.feverFlashAt = round.feverStart;
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, f, .12, 'triangle', .13, i * .09));
      }
    } else if (!burnt) {
      round.face = 'face-sad';
      round.faceUntil = item.crossing + .4;
    }
    return caught;
  }

  function showCatch(item, x) {
    const { type, crossing: born } = item;
    let count;
    let colors;
    if (type === 0) {
      round.face = 'face-joy';
      round.faceUntil = born + .25;
      count = Math.min(8, 4 + Math.floor(round.combo / 2));
      colors = ['#fff3c4', '#d9a441', '#d98a9e'];
      tone(620, 990, .09, 'triangle', .16);
    } else if (type === 1) {
      round.face = 'face-star';
      round.faceUntil = born + .35;
      round.goldFlashAt = born;
      count = 8;
      colors = ['#d9a441', '#d9a441', '#fff3c4'];
      tone(880, 1560, .12, 'sine', .16);
      tone(1320, 1980, .10, 'sine', .10, .03);
    } else {
      round.face = 'face-burnt';
      round.faceUntil = born + .4;
      count = 3;
      colors = ['#4c3731'];
      tone(160, 90, .14, 'sawtooth', .10);
    }
    for (let i = 0; i < count; i += 1) {
      round.particles.push({
        x, y: catchY, born, vx: (prng() - .5) * 160, vy: -(40 + prng() * 90),
        life: .4 + prng() * .15, size: 2 + prng() * 2.5,
        color: colors[Math.floor(prng() * colors.length)], puff: type === 2,
      });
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
    round.particles = round.particles.filter(({ born, life }) => elapsed - born < life);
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
    const fever = isFever(elapsed);
    scoreLabel.classList.toggle('pop', elapsed < round.scorePopUntil);
    comboLabel.classList.toggle('glow', elapsed < round.multGlowUntil);
    timeLabel.classList.toggle('urgent', duration - elapsed <= 5);
    timeLabel.classList.toggle('fever-time', fever);
    feverLabel.textContent = fever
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
    try {
      if (countupFrame !== null) cancelAnimationFrame(countupFrame);
      if (countup) countup.hidden = true;
    } catch {}
    countupFrame = null;
    const startedAt = performance.now();
    round = {
      startedAt, pausedAt: document.hidden ? startedAt : null,
      score: 0, trayX: startX, spawnIndex: 0, items: [], firstNormal: false,
      combo: 0, maxCombo: 0, feverStart: null, windDirection: 0,
      ordersDone: 0, orderHighlightUntil: 0, reactionIsOrder: false,
      samples: [{ time: 0, x: startX }], reactionUntil: 1.2,
      face: null, faceUntil: 0, particles: [], prngState: 0x9e3779b9,
      goldFlashAt: null, feverFlashAt: null, scorePopUntil: 0, multGlowUntil: 0,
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
    showCountup(points);
  }

  function showCountup(points) {
    if (!countup || points <= 0) return;
    try {
      const startedAt = performance.now();
      function step() {
        countupFrame = null;
        try {
          const p = Math.min(1, (performance.now() - startedAt) / 900);
          countup.textContent = scoreText(Math.floor(points * (1 - (1 - p) ** 3)));
          if (p < 1) countupFrame = requestAnimationFrame(step);
          else countup.hidden = true;
        } catch {
          countup.hidden = true;
        }
      }
      countup.textContent = scoreText(0);
      countup.hidden = false;
      countupFrame = requestAnimationFrame(step);
    } catch {
      countup.hidden = true;
    }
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
    ensureAudio();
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
  get('start').addEventListener('click', () => {
    ensureAudio();
    start();
  });
  muteButton?.addEventListener('click', () => {
    muted = !muted;
    muteButton.classList.toggle('off', muted);
    if (typeof muteButton.setAttribute === 'function') {
      muteButton.setAttribute('aria-pressed', String(muted));
    }
  });
  get('start').disabled = false;
  get('init-error').hidden = true;
  setTimeout(() => {
    if (!waiting.hidden) get('idle').textContent = 'お皿、私が持ってますよ〜';
  }, 8000);

  for (const asset of ['paper', 'senbei', 'gold', 'burnt', 'misaki',
    'face-blink', 'face-joy', 'face-star', 'face-burnt', 'face-sad', 'face-fever']) {
    const image = new Image();
    image.addEventListener('load', () => {
      images.set(asset, image);
      if (!round) paint();
      if (asset === 'senbei') paintMascot();
    });
    image.src = `assets/${asset.replace('face-', 'misaki_')}.webp`;
  }
})();
