(() => {
  const canvas = document.getElementById('relay-canvas');
  const ctx = canvas.getContext('2d');
  const stageFrame = document.getElementById('stage-frame');
  const timerBar = document.getElementById('micro-timer-bar');
  const cmdBanner = document.getElementById('command-banner');
  const cmdText = document.getElementById('command-text');
  const cmdKeys = document.getElementById('command-keys');
  const overlay = document.getElementById('relay-overlay');
  const overlayCard = document.getElementById('overlay-card');

  const hudStage = document.getElementById('hud-stage');
  const hudLives = document.getElementById('hud-lives');
  const hudSpeed = document.getElementById('hud-speed');
  const hudBest = document.getElementById('hud-best');

  const W = canvas.width;
  const H = canvas.height;
  const BEST_KEY = 'christmas_relay_best_v1';

  let bestScore = Number(localStorage.getItem(BEST_KEY) || '0');
  hudBest.textContent = String(bestScore);

  const keys = {};
  const justPressed = {};

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!keys[e.code]) justPressed[e.code] = true;
    keys[e.code] = true;
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  function consumePress(code) {
    if (justPressed[code]) {
      justPressed[code] = false;
      return true;
    }
    return false;
  }

  function clearPresses() {
    for (const k of Object.keys(justPressed)) justPressed[k] = false;
  }

  // Game loop state
  // phase: 'idle' | 'intro' | 'play' | 'result' | 'gameover' | 'victory'
  let phase = 'idle';
  let mode = 'clear'; // 'clear' (10 stages) | 'endless'
  let stage = 0;
  let lives = 3;
  let speedMult = 1.0;
  let phaseTimer = 0;
  let microDuration = 5.2;
  let microTimeLeft = 5.2;
  let lastResultSuccess = true;
  let lastResultMsg = '';
  let lastGameIdx = -1;
  let particles = [];
  let fireworks = [];
  let currentMicro = null;
  let rafId = null;
  let lastTs = 0;

  function spawnConfetti(x, y, count = 24) {
    const colors = ['#ffd166', '#ff4d6d', '#06d6a0', '#72efdd', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 90 + Math.random() * 220;
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 80,
        color: colors[i % colors.length],
        size: 4 + Math.random() * 5,
        life: 0.9
      });
    }
  }

  function spawnFirework() {
    const cx = 140 + Math.random() * (W - 280);
    const cy = 90 + Math.random() * (H * 0.45);
    const colors = ['#ffd166', '#ff4d6d', '#06d6a0', '#72efdd', '#ffffff'];
    const c = colors[Math.floor(Math.random() * colors.length)];
    for (let i = 0; i < 28; i++) {
      const a = (Math.PI * 2 * i) / 28;
      const sp = 80 + Math.random() * 140;
      fireworks.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color: c, life: 1.2 });
    }
  }

  function triggerShake() {
    stageFrame.classList.remove('shake');
    void stageFrame.offsetWidth;
    stageFrame.classList.add('shake');
  }

  function updateHud() {
    hudStage.textContent = mode === 'clear' ? `${stage} / 10` : String(stage);
    hudLives.textContent = lives > 0 ? '❤️'.repeat(lives) : '💔';
    hudSpeed.textContent = `${speedMult.toFixed(1)}x`;
    if (stage > bestScore) {
      bestScore = stage;
      localStorage.setItem(BEST_KEY, String(bestScore));
      hudBest.textContent = String(bestScore);
    }
  }

  function drawPlayers(p1, p2) {
    for (const p of [p1, p2]) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.font = '30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.emoji, p.x, p.y + 2);
      ctx.font = 'bold 13px "Noto Sans KR", sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(p.label, p.x, p.y - p.r - 12);
      ctx.restore();
    }
  }

  function makePlayer(id, x, y) {
    return {
      id,
      label: id === 1 ? '1P' : '2P',
      emoji: id === 1 ? '🎅' : '🧝',
      color: id === 1 ? '#ff6b6b' : '#4ecdc4',
      x, y, vx: 0, vy: 0, r: 24
    };
  }

  function move2D(p, up, down, left, right, speed, dt, minY = 70, maxY = H - 36) {
    let dx = 0;
    let dy = 0;
    if (left) dx -= 1;
    if (right) dx += 1;
    if (up) dy -= 1;
    if (down) dy += 1;
    if (dx !== 0 && dy !== 0) {
      dx *= 0.7071;
      dy *= 0.7071;
    }
    p.x = Math.max(p.r + 12, Math.min(W - p.r - 12, p.x + dx * speed * dt));
    p.y = Math.max(minY, Math.min(maxY, p.y + dy * speed * dt));
  }

  // ========================
  // 8 CO-OP 5-SECOND MICROGAMES
  // ========================
  const MICROGAMES = [
    // 1. SYNC JUMP
    () => {
      const groundY = H - 70;
      const p1 = makePlayer(1, W * 0.35, groundY);
      const p2 = makePlayer(2, W * 0.65, groundY);
      const waves = [
        { x: W + 40, speed: 410 * speedMult, hit: false },
        { x: W + 480, speed: 440 * speedMult, hit: false }
      ];
      return {
        title: '눈덩이 피해 점프!',
        keysHint: '1P: W  |  2P: ↑',
        update(dt) {
          if (consumePress('KeyW') && p1.y >= groundY - 2) { p1.vy = -610; window.CoupleAudio.jump(); }
          if (consumePress('ArrowUp') && p2.y >= groundY - 2) { p2.vy = -610; window.CoupleAudio.jump(); }
          for (const p of [p1, p2]) {
            p.vy += 1550 * dt;
            p.y += p.vy * dt;
            if (p.y > groundY) { p.y = groundY; p.vy = 0; }
          }
          for (const w of waves) {
            w.x -= w.speed * dt;
            for (const p of [p1, p2]) {
              if (Math.hypot(p.x - w.x, p.y - (groundY - 4)) < p.r + 22) {
                return endMicro(false, '앗! 눈덩이에 맞았어요! ❄️');
              }
            }
          }
        },
        onTimeUp() { return endMicro(true, '완벽한 동시 점프! 🦘'); },
        draw() {
          ctx.fillStyle = '#d9f0ff';
          ctx.fillRect(0, groundY + 24, W, H - groundY);
          for (const w of waves) {
            ctx.font = '46px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('⚪', w.x, groundY - 4);
            ctx.fillText('❄️', w.x, groundY - 4);
          }
          drawPlayers(p1, p2);
        }
      };
    },

    // 2. BOMB RELAY BUMP
    () => {
      const p1 = makePlayer(1, 180, H / 2);
      const p2 = makePlayer(2, W - 180, H / 2);
      let passes = 0;
      let cooldown = 0;
      return {
        title: '서로 3번 부딪혀 폭탄 해체!',
        keysHint: '1P: WASD  |  2P: 방향키',
        update(dt) {
          const sp = 370 * speedMult;
          move2D(p1, keys['KeyW'], keys['KeyS'], keys['KeyA'], keys['KeyD'], sp, dt);
          move2D(p2, keys['ArrowUp'], keys['ArrowDown'], keys['ArrowLeft'], keys['ArrowRight'], sp, dt);
          if (cooldown > 0) cooldown -= dt;
          const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
          if (dist < p1.r + p2.r + 4 && cooldown <= 0) {
            passes += 1;
            cooldown = 0.4;
            window.CoupleAudio.bump();
            spawnConfetti((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, 14);
            const nx = (p2.x - p1.x) / (dist || 1);
            const ny = (p2.y - p1.y) / (dist || 1);
            p1.x -= nx * 45; p1.y -= ny * 45;
            p2.x += nx * 45; p2.y += ny * 45;
            if (passes >= 3) {
              return endMicro(true, '폭탄 해체 성공! 💣✨');
            }
          }
        },
        onTimeUp() { return endMicro(false, '콰광! 폭탄이 터졌어요! 💥'); },
        draw() {
          ctx.font = 'bold 48px "Jua", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffd166';
          ctx.fillText(`💣 패스: ${passes} / 3`, W / 2, 115);
          drawPlayers(p1, p2);
        }
      };
    },

    // 3. MASH SNOWMAN
    () => {
      let leftX = 160;
      let rightX = W - 160;
      const step = 28 / Math.max(1, speedMult * 0.85);
      let merged = false;
      return {
        title: '연타해서 눈사람 합체!',
        keysHint: '1P: W 연타!  |  2P: ↑ 연타!',
        update() {
          if (consumePress('KeyW')) { leftX += step; window.CoupleAudio.pop(); }
          if (consumePress('ArrowUp')) { rightX -= step; window.CoupleAudio.pop(); }
          if (rightX - leftX <= 54 && !merged) {
            merged = true;
            spawnConfetti(W / 2, H / 2, 36);
            return endMicro(true, '거대 눈사람 완성! ☃️');
          }
        },
        onTimeUp() { return endMicro(false, '시간 초과! 눈사람이 녹았어요 😢'); },
        draw() {
          ctx.fillStyle = '#dff3ff';
          ctx.fillRect(0, H / 2 + 55, W, H);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = '68px sans-serif';
          ctx.fillText('⚪', leftX, H / 2 + 15);
          ctx.fillText('⚪', rightX, H / 2 + 15);
          ctx.font = 'bold 20px "Noto Sans KR", sans-serif';
          ctx.fillStyle = '#ff6b6b';
          ctx.fillText('1P (W 연타!)', leftX, H / 2 - 48);
          ctx.fillStyle = '#4ecdc4';
          ctx.fillText('2P (↑ 연타!)', rightX, H / 2 - 48);
        }
      };
    },

    // 4. COLOR ZONE
    () => {
      const zones = [
        { name: '빨강', color: '#ef476f', x: 110, w: 210 },
        { name: '노랑', color: '#ffd166', x: 375, w: 210 },
        { name: '초록', color: '#06d6a0', x: 640, w: 210 }
      ];
      const target = zones[Math.floor(Math.random() * zones.length)];
      const p1 = makePlayer(1, W / 2 - 80, 140);
      const p2 = makePlayer(2, W / 2 + 80, 140);
      return {
        title: `둘 다 [${target.name}] 발판으로 모여!`,
        keysHint: '1P: WASD  |  2P: 방향키',
        update(dt) {
          const sp = 390 * speedMult;
          move2D(p1, keys['KeyW'], keys['KeyS'], keys['KeyA'], keys['KeyD'], sp, dt);
          move2D(p2, keys['ArrowUp'], keys['ArrowDown'], keys['ArrowLeft'], keys['ArrowRight'], sp, dt);
        },
        onTimeUp() {
          const inZone = (p) => p.x >= target.x && p.x <= target.x + target.w && p.y >= 240 && p.y <= 460;
          if (inZone(p1) && inZone(p2)) return endMicro(true, '찰떡 호흡! 둘 다 세이프! 🎯');
          return endMicro(false, `앗! [${target.name}] 발판에 못 모였어요!`);
        },
        draw() {
          for (const z of zones) {
            ctx.save();
            ctx.fillStyle = z.color;
            ctx.globalAlpha = z === target ? 0.9 : 0.35;
            ctx.fillRect(z.x, 240, z.w, 220);
            ctx.strokeStyle = z === target ? '#ffffff' : 'rgba(255,255,255,0.3)';
            ctx.lineWidth = z === target ? 5 : 2;
            ctx.strokeRect(z.x, 240, z.w, 220);
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#0b1824';
            ctx.font = 'bold 28px "Jua", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(z.name, z.x + z.w / 2, 355);
            ctx.restore();
          }
          drawPlayers(p1, p2);
        }
      };
    },

    // 5. LIGHT ALL CANDLES
    () => {
      const p1 = makePlayer(1, W * 0.25, H / 2);
      const p2 = makePlayer(2, W * 0.75, H / 2);
      const candles = Array.from({ length: 5 }, (_, i) => ({
        x: 130 + i * 175 + (Math.random() * 40 - 20),
        y: 140 + Math.random() * 290,
        lit: false
      }));
      return {
        title: '촛불 5개를 전부 켜!',
        keysHint: '1P: WASD  |  2P: 방향키',
        update(dt) {
          const sp = 410 * speedMult;
          move2D(p1, keys['KeyW'], keys['KeyS'], keys['KeyA'], keys['KeyD'], sp, dt);
          move2D(p2, keys['ArrowUp'], keys['ArrowDown'], keys['ArrowLeft'], keys['ArrowRight'], sp, dt);
          for (const c of candles) {
            if (!c.lit && (Math.hypot(p1.x - c.x, p1.y - c.y) < 42 || Math.hypot(p2.x - c.x, p2.y - c.y) < 42)) {
              c.lit = true;
              window.CoupleAudio.pop();
              spawnConfetti(c.x, c.y, 10);
            }
          }
          if (candles.every((c) => c.lit)) {
            return endMicro(true, '반짝반짝 촛불 점등 완료! 🕯️✨');
          }
        },
        onTimeUp() { return endMicro(false, '촛불이 아직 남아있어요! 🕯️'); },
        draw() {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const c of candles) {
            if (c.lit) {
              ctx.beginPath();
              ctx.arc(c.x, c.y, 32, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(255, 209, 102, 0.35)';
              ctx.fill();
            }
            ctx.font = '38px sans-serif';
            ctx.fillText(c.lit ? '🔥' : '🕯️', c.x, c.y);
          }
          drawPlayers(p1, p2);
        }
      };
    },

    // 6. SLEIGH BALANCE
    () => {
      let tilt = 0; // -100 .. 100, safe: -45 .. 45
      let wind = (Math.random() > 0.5 ? 1 : -1) * 42 * speedMult;
      let windTimer = 0.9;
      return {
        title: '썰매 균형을 지켜라!',
        keysHint: '1P: A / D  |  2P: ← / →',
        update(dt) {
          windTimer -= dt;
          if (windTimer <= 0) {
            wind = (Math.random() > 0.5 ? 1 : -1) * (45 + Math.random() * 25) * speedMult;
            windTimer = 0.8;
          }
          let force = wind;
          if (keys['KeyA']) force -= 65;
          if (keys['KeyD']) force += 65;
          if (keys['ArrowLeft']) force -= 65;
          if (keys['ArrowRight']) force += 65;
          tilt += force * dt;
          if (Math.abs(tilt) > 95) {
            return endMicro(false, '으악! 썰매가 뒤집혔어요! 🛷💥');
          }
        },
        onTimeUp() { return endMicro(true, '완벽한 썰매 밸런스! 🛷✨'); },
        draw() {
          // Gauge bar
          const gx = W / 2 - 220;
          const gy = 140;
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(gx, gy, 440, 30);
          ctx.fillStyle = 'rgba(6, 214, 160, 0.55)';
          ctx.fillRect(W / 2 - 100, gy, 200, 30);
          const px = W / 2 + (tilt / 100) * 210;
          ctx.fillStyle = '#ffd166';
          ctx.fillRect(px - 8, gy - 6, 16, 42);

          // Tilting sleigh
          ctx.save();
          ctx.translate(W / 2, H / 2 + 80);
          ctx.rotate((tilt / 100) * 0.45);
          ctx.font = '90px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('🛷', 0, 0);
          ctx.font = '44px sans-serif';
          ctx.fillText('🎅', -32, -45);
          ctx.fillText('🧝', 32, -45);
          ctx.restore();
        }
      };
    },

    // 7. FREEZE SANTA (RED LIGHT GREEN LIGHT)
    () => {
      const p1 = makePlayer(1, 110, H / 2 - 55);
      const p2 = makePlayer(2, 110, H / 2 + 55);
      let looking = false;
      let toggleTimer = 1.1;
      const goalX = W - 120;
      return {
        title: '산타가 볼 땐 멈춰! (오른쪽 끝까지)',
        keysHint: '1P: D  |  2P: →',
        update(dt) {
          toggleTimer -= dt;
          if (toggleTimer <= 0) {
            looking = !looking;
            toggleTimer = looking ? 0.85 : 1.05;
            window.CoupleAudio.pop();
          }
          const sp = 285 * speedMult;
          const m1 = keys['KeyD'];
          const m2 = keys['ArrowRight'];
          if (looking && (m1 || m2)) {
            return endMicro(false, '들켰다! 산타가 보고 있었어요! 👀');
          }
          if (m1) p1.x = Math.min(goalX, p1.x + sp * dt);
          if (m2) p2.x = Math.min(goalX, p2.x + sp * dt);
          if (p1.x >= goalX - 10 && p2.x >= goalX - 10) {
            return endMicro(true, '무사히 트리 도착! 🎄✨');
          }
        },
        onTimeUp() { return endMicro(false, '시간 초과! 조금만 더 빨리! ⏱️'); },
        draw() {
          ctx.fillStyle = looking ? 'rgba(255, 77, 109, 0.2)' : 'rgba(6, 214, 160, 0.14)';
          ctx.fillRect(0, 0, W, H);
          ctx.font = '72px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('🎄', goalX + 20, H / 2);
          ctx.font = 'bold 34px "Jua", sans-serif';
          ctx.fillStyle = looking ? '#ff4d6d' : '#06d6a0';
          ctx.fillText(looking ? '👀 멈춰!! 움직이지 마!' : '🎵 지금이야! 달려!', W / 2, 130);
          drawPlayers(p1, p2);
        }
      };
    },

    // 8. CATCH 6 HEARTS
    () => {
      const p1 = makePlayer(1, W * 0.3, H - 64);
      const p2 = makePlayer(2, W * 0.7, H - 64);
      let caught = 0;
      let spawnT = 0;
      const hearts = [];
      return {
        title: '하트 6개를 합작해!',
        keysHint: '1P: A / D  |  2P: ← / →',
        update(dt) {
          const sp = 440 * speedMult;
          if (keys['KeyA']) p1.x -= sp * dt;
          if (keys['KeyD']) p1.x += sp * dt;
          if (keys['ArrowLeft']) p2.x -= sp * dt;
          if (keys['ArrowRight']) p2.x += sp * dt;
          for (const p of [p1, p2]) p.x = Math.max(36, Math.min(W - 36, p.x));

          spawnT -= dt;
          if (spawnT <= 0) {
            hearts.push({ x: 60 + Math.random() * (W - 120), y: -20, vy: (230 + Math.random() * 110) * speedMult });
            spawnT = 0.42 / speedMult;
          }
          for (let i = hearts.length - 1; i >= 0; i--) {
            const h = hearts[i];
            h.y += h.vy * dt;
            if (Math.hypot(p1.x - h.x, p1.y - h.y) < 42 || Math.hypot(p2.x - h.x, p2.y - h.y) < 42) {
              caught += 1;
              window.CoupleAudio.pop();
              spawnConfetti(h.x, h.y, 10);
              hearts.splice(i, 1);
              if (caught >= 6) return endMicro(true, '사랑의 하트 6개 완성! 💖');
            } else if (h.y > H + 30) {
              hearts.splice(i, 1);
            }
          }
        },
        onTimeUp() { return endMicro(false, `아쉽! 하트 ${caught}/6개 모았어요!`); },
        draw() {
          ctx.font = 'bold 34px "Jua", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffd166';
          ctx.fillText(`💖 ${caught} / 6`, W / 2, 120);
          ctx.font = '34px sans-serif';
          ctx.textBaseline = 'middle';
          for (const h of hearts) ctx.fillText('💖', h.x, h.y);
          drawPlayers(p1, p2);
        }
      };
    }
  ];

  function endMicro(success, msg) {
    if (phase !== 'play') return;
    phase = 'result';
    phaseTimer = 1.35;
    lastResultSuccess = success;
    lastResultMsg = msg;
    cmdBanner.classList.add('hidden');

    if (success) {
      window.CoupleAudio.success();
      spawnConfetti(W / 2, H / 2, 30);
    } else {
      lives -= 1;
      window.CoupleAudio.fail();
      triggerShake();
    }
    updateHud();
  }

  function startNextStage() {
    if (lives <= 0) {
      showGameOver(false);
      return;
    }
    if (mode === 'clear' && stage >= 10) {
      showGameOver(true);
      return;
    }

    stage += 1;
    speedMult = 1 + Math.floor((stage - 1) / 3) * 0.18;
    microDuration = Math.max(3.4, 5.2 - Math.floor((stage - 1) / 3) * 0.4);
    updateHud();

    if (stage > 1 && (stage - 1) % 3 === 0) {
      window.CoupleAudio.speedUp();
    } else {
      window.CoupleAudio.stageStart();
    }

    // Pick random microgame (avoid immediate repeat)
    let idx = Math.floor(Math.random() * MICROGAMES.length);
    if (idx === lastGameIdx) idx = (idx + 1) % MICROGAMES.length;
    lastGameIdx = idx;

    clearPresses();
    currentMicro = MICROGAMES[idx]();
    phase = 'intro';
    phaseTimer = 1.15;
    cmdBanner.classList.add('hidden');
  }

  function showGameOver(cleared) {
    phase = cleared ? 'victory' : 'gameover';
    cmdBanner.classList.add('hidden');
    if (cleared) {
      window.CoupleAudio.fanfare();
      spawnFirework();
    }

    overlayCard.innerHTML = `
      <div class="party-badge">${cleared ? '🎆 10스테이지 완벽 클리어!' : '💥 게임 오버'}</div>
      <h2>${cleared ? '환상의 크리스마스 콤비! 🏆' : `${stage}스테이지까지 도전!`}</h2>
      <p class="overlay-desc">
        ${cleared
          ? '둘이 손발을 맞춰 10개의 5초 릴레이를 모두 돌파했어요!<br/>준비된 크리스마스 편지를 확인해 보세요 💌'
          : '아쉽지만 호흡이 점점 맞아가는 중이에요! 한 번 더 도전해 볼까요?'}
      </p>
      <div class="mode-buttons">
        ${cleared ? '<button id="btn-win-letter" class="play-btn" type="button">💌 크리스마스 편지 열기</button>' : ''}
        <button id="btn-retry-clear" class="play-btn" type="button">🎯 10스테이지 다시 도전</button>
        <button id="btn-retry-endless" class="pill-btn gold-btn" type="button">🔥 무한 스피드업 모드</button>
      </div>
    `;
    overlay.classList.remove('hidden');

    const winLetter = document.getElementById('btn-win-letter');
    if (winLetter) winLetter.addEventListener('click', () => window.openChristmasLetter());
    document.getElementById('btn-retry-clear').addEventListener('click', () => startRelay('clear'));
    document.getElementById('btn-retry-endless').addEventListener('click', () => startRelay('endless'));
  }

  function startRelay(selectedMode) {
    mode = selectedMode;
    stage = 0;
    lives = 3;
    speedMult = 1.0;
    particles = [];
    fireworks = [];
    overlay.classList.add('hidden');
    startNextStage();
  }

  document.getElementById('btn-start-clear').addEventListener('click', () => startRelay('clear'));
  document.getElementById('btn-start-endless').addEventListener('click', () => startRelay('endless'));

  function update(dt) {
    particles.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.life -= dt;
    });
    particles = particles.filter((p) => p.life > 0);

    if (phase === 'victory') {
      if (Math.random() < 0.08) spawnFirework();
      fireworks.forEach((f) => {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += 120 * dt;
        f.life -= dt;
      });
      fireworks = fireworks.filter((f) => f.life > 0);
      return;
    }

    if (phase === 'intro') {
      phaseTimer -= dt;
      if (phaseTimer <= 0) {
        phase = 'play';
        microTimeLeft = microDuration;
        cmdText.textContent = currentMicro.title;
        cmdKeys.textContent = currentMicro.keysHint;
        cmdBanner.classList.remove('hidden');
      }
      return;
    }

    if (phase === 'play') {
      microTimeLeft -= dt;
      timerBar.style.width = `${Math.max(0, (microTimeLeft / microDuration) * 100)}%`;
      currentMicro.update(dt);
      if (phase === 'play' && microTimeLeft <= 0) {
        currentMicro.onTimeUp();
      }
      return;
    }

    if (phase === 'result') {
      phaseTimer -= dt;
      if (phaseTimer <= 0) {
        startNextStage();
      }
    }
  }

  function draw() {
    // Festive gradient background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#10253a');
    bg.addColorStop(1, '#1b3b4e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (phase === 'play' || phase === 'result') {
      if (currentMicro) currentMicro.draw();
    }

    if (phase === 'intro') {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 54px "Jua", sans-serif';
      ctx.fillText(`STAGE ${stage}`, W / 2, H / 2 - 42);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px "Jua", sans-serif';
      ctx.fillText(currentMicro.title, W / 2, H / 2 + 18);
      if (stage > 1 && (stage - 1) % 3 === 0) {
        ctx.fillStyle = '#ff4d6d';
        ctx.font = 'bold 26px "Jua", sans-serif';
        ctx.fillText('⚡ SPEED UP! 빨라집니다!', W / 2, H / 2 + 72);
      }
    }

    if (phase === 'result') {
      ctx.fillStyle = 'rgba(7, 15, 23, 0.6)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.font = 'bold 52px "Jua", sans-serif';
      ctx.fillStyle = lastResultSuccess ? '#06d6a0' : '#ff4d6d';
      ctx.fillText(lastResultSuccess ? '⭕ CLEAR!' : '❌ FAIL!', W / 2, H / 2 - 22);
      ctx.font = 'bold 28px "Noto Sans KR", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(lastResultMsg, W / 2, H / 2 + 34);
    }

    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.restore();
    }

    for (const fw of fireworks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, fw.life);
      ctx.fillStyle = fw.color;
      ctx.beginPath();
      ctx.arc(fw.x, fw.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }

  lastTs = performance.now();
  rafId = requestAnimationFrame(loop);
})();
