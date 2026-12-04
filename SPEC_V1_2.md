# 星煎餅キャッチ v1.2 — 演出強化の実装指示

対象リポジトリ: ueda-misaki/hoshi-senbei-catch（GitHub Issue #5）
前提: SPEC.md（v1.1 仕様）がゲーム性の正本。**v1.2 ではゲーム性を一切変えない。**
変えるのは見た目と音だけ：表情アニメ、パーティクル、フラッシュ、HUD の動き、効果音。

配布予算: **全ファイル合計 200,000 B 以内**（現在 151,458 B。内訳: index.html 4548 / play.html 3444 / game.js 19486 / game.css 3220 / assets 計 120,760）。
**コミット・push はしないこと。** 作業ツリーに変更を残して報告する。

---

## A. 表情アセット（Codex の GPT imagegen で生成）

既存の `assets/misaki.webp`（192×144、皿を頭上に支えるちび美咲）を参照画像として使い、
**構図・ポーズ・衣装・画風を完全に維持したまま顔だけを変えた**差分を6枚生成する。

共通の不変条件（全枚）:
- 短い黒髪ボブ、大きな濃茶の目（差分指定がある場合を除く）、口元左下のほくろ
- 色控えめな花柄キャミソールワンピース、両腕を上げて頭上で水平な浅い皿を支える正面ポーズ
- **皿の上端が画像の最上端に接する**こと（v1 と同じ。皿の位置がずれると捕獲ラインの見た目が壊れる）
- 透過背景、192×144 px、WebP 書き出し、**各ファイル 6,000 B 以下**を目標
  （超える場合は quality を下げ、それでも超える場合は 160×120 px に縮小してよい）

| ファイル | 表情 |
| --- | --- |
| `assets/misaki_blink.webp` | まばたき。目は優しい弧で閉じ、口は通常と同じ小さな笑顔 |
| `assets/misaki_joy.webp` | キャッチ成功の喜び。^^型に閉じた嬉しそうな目、口は大きく開いた笑顔、頬の赤み少し強く |
| `assets/misaki_star.webp` | 黄金キャッチ。両目が金色の星型（★）に輝く興奮顔、口は開いた笑顔 |
| `assets/misaki_burnt.webp` | 焦げを取った顔。><型にぎゅっと閉じた目、波打つ困り口、小さな汗マーク1つ |
| `assets/misaki_sad.webp` | 落とした時のがっかり顔。下がり眉、視線は下向き、口は小さな逆弧（への字） |
| `assets/misaki_fever.webp` | フィーバー中の本気顔。目に大きなハイライトと星のきらめき、決意の笑顔（歯を見せる）、頬の赤み |

生成後、各ファイルを目視確認すること：キャラ同一性（髪・ほくろ・衣装）、皿の位置、透過の抜け漏れ。
構図がずれた枚は再生成する。参照画像と並べて違いが「顔だけ」になっていることを合格条件とする。

## B. game.js の変更

### B0. 絶対に守る制約（既存テストが依存）

- `tests/smoke.cjs` は Node の vm + スタブ DOM で game.js を実行する。**テストは変更禁止。全テスト通過が条件。**
- スタブの `classList` は `toggle(name, on)` のみ実装されている → クラス操作は `classList.toggle` だけを使う（add/remove 禁止）。
- スタブ要素に `style` プロパティは無い → `el.style` へのアクセス禁止。見た目の切替はクラスと CSS で行う。
- スタブの Canvas Proxy は未知メソッドを記録用関数として返す（戻り値は数値）→ `createRadialGradient` 等の「戻り値オブジェクトを使う API」は使用禁止。使う描画メソッドは fillRect / strokeRect / fillText（既存分のみ）/ drawImage / save / restore / translate / rotate / beginPath / moveTo / lineTo / quadraticCurveTo / closePath / fill / stroke / arc / ellipse の範囲に限る。
- **パーティクル等の視覚要素で `fillText` を使わない**（フィーバー中の fillText 回数を数えるテストがある）。星はパスで描く。
- `setTimeout` はスタブでは no-op → 状態管理に使わない（時刻ベースで判定する）。
- **`Math.random` の消費回数を既存ロジック以外で増やさない**（テストが乱数列を固定して出現・注文・風を検証している）。視覚用の乱数は B3 の専用 PRNG を使う。
- `finish()` は現行どおり `final-score` の textContent に最終得点を**同期で**セットする（テストが直後に照合する）。カウントアップは B6 のオーバーレイで別に行う。
- AudioContext はスタブ環境に存在しない → `typeof AudioContext === 'undefined'` チェックと try/catch で完全に無害化する。
- 得点・コンボ・注文・風・出現のロジック、イベント処理順、乱数の消費順は一切変更しない。

### B1. アセット読み込み

読み込み対象に `face-blink` `face-joy` `face-star` `face-burnt` `face-sad` `face-fever` を追加し、
ファイル名 `assets/misaki_blink.webp` 等（アンダースコア）と対応させる。既存の読み込みパターンを踏襲する。

### B2. ラウンドの視覚状態（round に追加、初期値は start() のオブジェクトリテラルで初期化）

- `face`: 現在のリアクション表情キー（null で通常）、`faceUntil`: その表情が有効なゲーム内時刻
- `particles`: パーティクル配列
- `prngState`: PRNG の種（start 時に `0x9e3779b9` で初期化）
- `goldFlashAt`: 黄金キャッチ時刻（null）、`feverFlashAt`: フィーバー開始時刻（null）
- `scorePopUntil`: 得点ポップが有効な時刻、`multGlowUntil`: 倍率発光が有効な時刻

PRNG（mulberry32）:
```js
function prng() {
  round.prngState = (round.prngState + 0x6d2b79f5) | 0;
  let t = round.prngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
```

### B3. cross() への視覚フック（ロジック変更なし、得点計算の後に副作用として追加）

捕獲位置は `(windX(item, item.crossing), catchY)`。

- 通常（type 0）捕獲: `face='face-joy'`, `faceUntil=crossing+0.25`。パーティクル `min(8, 4+floor(combo/2))` 個（combo は加算後の値）。色は `#fff3c4` `#d9a441` `#d98a9e` から PRNG で選択。キャッチ音。
- 黄金（type 1）捕獲: `face='face-star'`, `faceUntil=crossing+0.35`。パーティクル 8 個（金色中心）。`goldFlashAt=crossing`。黄金音。
- 焦げ（type 2）捕獲: `face='face-burnt'`, `faceUntil=crossing+0.4`。暗色パフ 3 個（`#4c3731`）。焦げ音。
- 通常/黄金の取り逃し（!caught かつ type!==2）: `face='face-sad'`, `faceUntil=crossing+0.4`。
- 焦げ回避: 何もしない。
- フィーバー開始時（既存の `feverStart` セット箇所）: `feverFlashAt=feverStart`。フィーバー・ジングル。
- 倍率ティア上昇時（この捕獲で `multiplier(combo)` が捕獲前より上がった場合）: `multGlowUntil=crossing+0.45`。
- 得点が変化した捕獲すべて: `scorePopUntil=crossing+0.25`。

パーティクル生成（1個）: 位置は捕獲位置、`vx=(prng()-0.5)*160`、`vy=-(40+prng()*90)`、
`born=item.crossing`、`life=0.4+prng()*0.15`、`size=2+prng()*2.5`、色は上記から選択。

### B4. drawCatcher のアニメーション化

`paint(elapsed)` から `drawCatcher(round.trayX, elapsed)` と時刻を渡す。

表情の選択（優先順）:
1. `face` があり `elapsed < faceUntil` → その表情
2. フィーバー中 → `face-fever`
3. `elapsed % 3 >= 2.85` → `face-blink`（約3秒に1回、0.15秒のまばたき）
4. 通常 → `misaki`

位置オフセット（描画座標に加算）:
- 待機ボブ（リアクションなし・フィーバーでない時）: `dy += sin(elapsed * 2π / 1.8) * 1.5`
- joy のホップ: 窓内の進行 `p = 1 - (faceUntil - elapsed) / 0.25` に対し `dy -= sin(p * π) * 7`
- star の小ホップ: 同様に窓 0.35 で `dy -= sin(p * π) * 5`
- burnt の震え: `dx += sin(elapsed * 80) * 1.3`
- sad: `dy += 3`
- フィーバー中: `dy -= abs(sin(elapsed * 2π / 0.34)) * 2.5`（小刻みな弾み）

描画は選択した表情アセット→無ければ `misaki`→無ければ既存の図形フォールバック、の順。
整数座標への丸めはしない（既存どおり）。

### B5. paint() への追加（順序: 背景→フィーバー枠→アイテム→フラッシュ→パーティクル→キャッチャー）

- 黄金フラッシュ: `goldFlashAt` から 0.35 秒間、`alpha=(1-t/0.35)*0.28`、`#d9a441` で盤面の四辺に幅 10 の帯を fillRect（globalAlpha 使用、save/restore）。
- フィーバーフラッシュ: `feverFlashAt` から 0.6 秒間、`alpha=(1-t/0.6)*0.30`、`#d9a441` で盤面全体を fillRect。
- パーティクル: `age=elapsed-born` が `[0, life)` のものを描く。位置 `x+vx*age`、`y+vy*age+90*age*age`。
  `alpha=1-age/life`、大きさ `size*(1-age/life*0.5)`。4点星（ひし形スパークル）をパスで描く:
  中心 (x,y)、半径 r として `(x, y-r) (x+r*0.32, y-r*0.32) (x+r, y) (x+r*0.32, y+r*0.32) (x, y+r) (x-r*0.32, y+r*0.32) (x-r, y) (x-r*0.32, y-r*0.32)` の閉パスを fill。
- `advance()` の既存フィルタ箇所で、寿命切れパーティクルも除去する。

### B6. 終了時のカウントアップ（オーバーレイ方式）

両 HTML の結果パネルに `<span id="countup" class="countup" hidden></span>` を `final-score` の直後に追加。
`finish()` の処理（final-score への同期セットは現行維持のうえ追加）:
- `countup` 要素があり、得点 > 0 の場合のみ: `countup.hidden=false` にし、requestAnimationFrame ループで
  `performance.now()` 基準 900ms、`eased = 1-(1-p)^3`、`countup.textContent = scoreText(floor(points*eased))` を表示。
  完了（p>=1）したら最終値を表示して `countup.hidden=true`。
- ループの frame id を保持し、`start()` 冒頭でキャンセル＋ `countup.hidden=true` に戻す（リプレイ対策）。
- 要素が無い／例外時は静かに何もしない（try/catch）。

### B7. 効果音（WebAudio 合成のみ、音声ファイル禁止）

- モジュール内変数 `audioCtx=null`、`muted=false`。
- `ensureAudio()`: 既にあれば何もしない。`typeof AudioContext === 'undefined'` なら何もしない。
  try で `new AudioContext()`。`state === 'suspended'` なら `resume()` を試みる（例外は握りつぶす）。
  呼び出し元はユーザー操作ハンドラのみ：`start` ボタンの click、`field` の pointerdown。
- `tone(f0, f1, dur, type, peak, delay=0)`: audioCtx が無い／muted なら即 return。
  oscillator（type、周波数を f0→f1 に指数ランプ）＋ gain（0→peak を 0.01 秒、以後 dur まで指数減衰）を
  `audioCtx.currentTime + delay` から開始し、`dur+0.05` で stop。全て try/catch 内。
- 音の定義:
  - キャッチ（通常）: `tone(620, 990, 0.09, 'triangle', 0.16)`
  - 黄金: `tone(880, 1560, 0.12, 'sine', 0.16)` ＋ `tone(1320, 1980, 0.10, 'sine', 0.10, 0.03)`
  - 焦げ: `tone(160, 90, 0.14, 'sawtooth', 0.10)`
  - フィーバー: `[523.25, 659.25, 783.99, 1046.5]` を各 0.09 秒ずつ delay をずらして `tone(f, f, 0.12, 'triangle', 0.13, i*0.09)`
- 発火点は B3 のフックと同時（cross 内）。cross はテスト環境でも走るため、audioCtx が無い場合は完全な no-op であること。

### B8. ミュートボタン

両 HTML の `</main>` 直前に `<button type="button" id="mute" class="mute" aria-label="音のオン・オフ" aria-pressed="false">♪</button>` を追加。
game.js: 要素があれば click で `muted` を反転し、`classList.toggle('off', muted)` と `aria-pressed` の文字列、`textContent` は '♪' のまま（見た目は CSS の .off で変える）。`setAttribute` はスタブに無い可能性があるため使わず、`muteButton.setAttribute` が必要な場合は存在チェック付きで（aria-pressed は `muteButton['aria-pressed']` ではなく、可能なら省略可。最低限 toggle と muted 反転が動けばよい）。

## C. game.css の追加

- `.score.pop { animation: score-pop .25s ease-out; }` `@keyframes score-pop { 30% { transform: scale(1.18); } }`
- `.combo.glow { color: #8a6414; text-shadow: 0 0 6px #f3d98b, 0 0 3px var(--paper); animation: combo-glow .45s ease-out; }` `@keyframes combo-glow { 40% { transform: scale(1.22); } }`（.play-status は中央配置の div。transform-origin は center）
- `.time.urgent { color: var(--rose); border-color: var(--rose); animation: time-pulse 1s ease-in-out infinite; }` `@keyframes time-pulse { 50% { transform: scale(1.10); } }`
- `.time.fever-time { color: #8a6414; border-color: #d9a441; background: #fdf3d8; }`
- `.final-score { animation: score-in .5s ease-out; }` `@keyframes score-in { 0% { transform: scale(.6); opacity: 0; } 60% { transform: scale(1.08); opacity: 1; } }`
- `.verdict` を吹き出し化: `background: var(--paper); border: 1px dashed var(--pink); border-radius: 12px; padding: 1.2cqw 2cqw; animation: bubble-in .45s cubic-bezier(.2,1.4,.4,1);` ＋ `.verdict::after` で下向きの小さな三角（border トリック、色は var(--pink) 系）。`@keyframes bubble-in { from { opacity: 0; transform: translateY(10px) scale(.92); } }`
  ※ `.verdict` は他要素と共有のレイアウト規則（left/width/font-size）があるので、それらは壊さないこと。空の record 行など既存表示に影響しないこと。
- `.countup { top: 5.5556%; left: 0; width: 100%; text-align: center; font-size: 10cqw; font-weight: 700; line-height: 1.15; color: var(--ink); background: var(--paper); z-index: 2; }`（.panel>* で position:absolute になる前提。final-score と同じ位置に重ねて覆う）
- `.mute { position: absolute; right: 2%; bottom: 2%; width: 9cqw; height: 9cqw; padding: 0; font-size: 4.5cqw; line-height: 1; color: var(--rose); background: var(--cream); border: 1px dashed var(--rose); border-radius: 50%; z-index: 3; }` `.mute.off { opacity: .45; text-decoration: line-through; }`
  ※ .mute は .board の子。board は container-type: inline-size なので cqw が使える。button の共通規則（ピンク背景）は .mute で上書きすること。
- `@media (prefers-reduced-motion: reduce)` で上記アニメーションを `animation: none` にする。

## D. SPEC.md の更新

- タイトルを「実装仕様 v1.2」にし、セクション7の配布上限を 200,000 B に更新、新アセット6枚の行と v1.2 の実績バイト数を追記。
- 「点滅・音声なし」という v1.1 の記述（セクション2.3）など、演出追加と矛盾する箇所に v1.2 で変更された旨を注記する。

## E. 自己検証（Codex 側で実施して報告）

1. `node --test tests/smoke.cjs` が全通過すること（テストファイルは変更していないこと）。
2. 配布ファイルのバイト合計（index.html + play.html + game.css + game.js + assets/* ）が 200,000 B 以下であること。実数を報告。
3. 生成した6枚の表情画像を1枚ずつ目視し、A の合格条件を満たすことを確認した旨を報告。
4. 変更ファイルの一覧と、各仕様項目（B1〜B8、C）への対応を報告。

不明点があれば推測で進めず、報告に「要確認」として残すこと。
