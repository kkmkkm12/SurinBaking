(() => {
  // ==========================================
  // -1. ACCESS LOCK (SHA-256 PIN: 1225)
  // ==========================================
  const LOCK_HASH = '6ecf763ff6e7cef7b47e6611e1bf76fe2608a2e32a97b2d88b083ae1d8d02c82';
  const UNLOCK_KEY = 'bakery_unlocked_v1';
  const lockScreen = document.getElementById('lock-screen');
  const lockInput = document.getElementById('lock-pin-input');
  const lockRemember = document.getElementById('lock-remember');
  const lockError = document.getElementById('lock-error');

  if (localStorage.getItem(UNLOCK_KEY) === LOCK_HASH) {
    lockScreen.classList.add('hidden');
  }

  async function sha256Hex(text) {
    if (window.crypto && window.crypto.subtle) {
      const buf = new TextEncoder().encode(text);
      const digest = await window.crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return text === '1225' ? LOCK_HASH : '';
  }

  async function tryUnlock() {
    const val = lockInput.value.trim();
    const hash = await sha256Hex(val);
    if (hash === LOCK_HASH) {
      if (lockRemember.checked) localStorage.setItem(UNLOCK_KEY, LOCK_HASH);
      lockScreen.classList.add('hidden');
      lockError.classList.add('hidden');
    } else {
      lockError.classList.remove('hidden');
      lockInput.value = '';
      lockInput.focus();
    }
  }

  document.getElementById('btn-unlock').addEventListener('click', tryUnlock);
  lockInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') tryUnlock();
  });

  // ==========================================
  // 0. PWA, WAKE LOCK, AUDIO & TOAST HELPERS
  // ==========================================
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2400);
  }

  // Web Audio API (unlocked on first user touch)
  let audioCtx = null;
  function unlockAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }
  document.addEventListener('touchstart', unlockAudio, { once: true, passive: true });
  document.addEventListener('click', unlockAudio, { once: true });

  function playAlarmChime() {
    unlockAudio();
    if (!audioCtx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = audioCtx.currentTime + i * 0.14;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  // Wake Lock API
  const wakeBtn = document.getElementById('btn-wakelock');
  const wakeLabel = document.getElementById('wakelock-label');
  let wakeWantOn = false;
  let wakeSentinel = null;

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeSentinel = await navigator.wakeLock.request('screen');
      wakeSentinel.addEventListener('release', () => {
        if (!wakeWantOn) updateWakeUI(false);
      });
      updateWakeUI(true);
    } catch (_) {
      updateWakeUI(false);
    }
  }

  function releaseWakeLock() {
    if (wakeSentinel) {
      wakeSentinel.release().catch(() => {});
      wakeSentinel = null;
    }
    updateWakeUI(false);
  }

  function updateWakeUI(active) {
    wakeBtn.classList.toggle('active', active);
    wakeBtn.setAttribute('aria-pressed', String(active));
    wakeLabel.textContent = active ? '화면 켜두기 ON' : '화면 켜두기 OFF';
  }

  wakeBtn.addEventListener('click', () => {
    if (!('wakeLock' in navigator)) {
      showToast('이 기기에서는 화면 켜두기를 지원하지 않아요');
      return;
    }
    wakeWantOn = !wakeWantOn;
    if (wakeWantOn) {
      requestWakeLock();
      showToast('작업 중 화면이 꺼지지 않도록 유지할게요');
    } else {
      releaseWakeLock();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wakeWantOn) {
      requestWakeLock();
    }
  });

  // Backup & Restore Modal (All 4 Tabs)
  const backupModal = document.getElementById('backup-modal');
  const closeBackup = () => backupModal.classList.add('hidden');
  document.getElementById('btn-backup').addEventListener('click', () => {
    backupModal.classList.remove('hidden');
  });
  document.getElementById('btn-backup-close').addEventListener('click', closeBackup);
  backupModal.querySelector('.modal-backdrop').addEventListener('click', closeBackup);

  document.getElementById('btn-export-backup').addEventListener('click', async () => {
    try {
      const notes = await window.BakeryDB.getAllNotes();
      const payload = {
        app: 'bakery-oven',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
          savedFormulas: JSON.parse(localStorage.getItem('bakery_saved_formulas_v1') || '[]'),
          timerPresets: JSON.parse(localStorage.getItem('bakery_timer_presets_v1') || '[]'),
          costMaster: JSON.parse(localStorage.getItem('bakery_cost_master_v1') || '[]'),
          costRecipe: JSON.parse(localStorage.getItem('bakery_cost_recipe_v1') || '[]'),
          notes
        }
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `오늘의오븐_백업_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('전체 백업 파일을 저장했어요! 💾');
    } catch (_) {
      showToast('백업 생성 중 오류가 발생했어요');
    }
  });

  document.getElementById('input-import-backup').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || parsed.app !== 'bakery-oven' || !parsed.data) {
        showToast('올바른 오늘의 오븐 백업 파일이 아니에요');
        return;
      }
      const d = parsed.data;
      if (Array.isArray(d.savedFormulas)) {
        localStorage.setItem('bakery_saved_formulas_v1', JSON.stringify(d.savedFormulas));
        savedFormulas = d.savedFormulas;
      }
      if (Array.isArray(d.timerPresets)) {
        localStorage.setItem('bakery_timer_presets_v1', JSON.stringify(d.timerPresets));
        presets = d.timerPresets;
        renderPresets();
      }
      if (Array.isArray(d.costMaster)) {
        localStorage.setItem('bakery_cost_master_v1', JSON.stringify(d.costMaster));
        masterList = d.costMaster;
      }
      if (Array.isArray(d.costRecipe)) {
        localStorage.setItem('bakery_cost_recipe_v1', JSON.stringify(d.costRecipe));
        costRecipe = d.costRecipe;
      }
      renderMaster();
      renderCostRecipe();
      if (Array.isArray(d.notes)) {
        localStorage.setItem('bakery_note_seeded', '1');
        await window.BakeryDB.replaceAllNotes(d.notes);
        await refreshNotes();
      }
      e.target.value = '';
      closeBackup();
      showToast('모든 데이터를 성공적으로 복원했어요! 🎉');
    } catch (_) {
      showToast('백업 파일을 읽는 중 오류가 발생했어요');
    }
  });

  // UI Manual Modal
  const manualModal = document.getElementById('manual-modal');
  const closeManual = () => manualModal.classList.add('hidden');
  document.getElementById('btn-manual').addEventListener('click', () => {
    manualModal.classList.remove('hidden');
  });
  document.getElementById('btn-manual-close').addEventListener('click', closeManual);
  document.getElementById('btn-manual-ok').addEventListener('click', closeManual);
  manualModal.querySelector('.modal-backdrop').addEventListener('click', closeManual);

  // Bottom Navigation
  const navBtns = document.querySelectorAll('.nav-btn');
  const tabPanels = {
    formula: document.getElementById('tab-formula'),
    timer: document.getElementById('tab-timer'),
    notes: document.getElementById('tab-notes'),
    cost: document.getElementById('tab-cost')
  };

  function switchTab(tabName) {
    navBtns.forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === tabName));
    Object.entries(tabPanels).forEach(([k, el]) => el.classList.toggle('active', k === tabName));
  }

  navBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  // ==========================================
  // 1. TAB 1: 원터치 배합비 & 틀 사이즈 계산기
  // ==========================================
  const SAVED_FORMULAS_KEY = 'bakery_saved_formulas_v1';
  const SAMPLE_SAVED_FORMULA = {
    id: 'sample_saltbread_formula',
    name: '소금빵 (기본 샘플)',
    ingredients: [
      { name: '강력분', weight: 300, isFlour: true },
      { name: '물', weight: 195, isFlour: false },
      { name: '우유', weight: 30, isFlour: false },
      { name: '무염버터', weight: 25, isFlour: false },
      { name: '설탕', weight: 15, isFlour: false },
      { name: '소금', weight: 6, isFlour: false },
      { name: '드라이이스트', weight: 4, isFlour: false },
      { name: '충전용 버터', weight: 60, isFlour: false }
    ],
    updatedAt: Date.now()
  };

  function loadSavedFormulas() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVED_FORMULAS_KEY) || 'null');
      if (Array.isArray(saved)) return saved;
    } catch (_) {}
    const initial = [SAMPLE_SAVED_FORMULA];
    localStorage.setItem(SAVED_FORMULAS_KEY, JSON.stringify(initial));
    return initial;
  }

  let savedFormulas = loadSavedFormulas();
  // Start empty until user adds ingredients or loads a saved recipe
  let formula = [];

  const menuNameInput = document.getElementById('formula-menu-name');
  const formulaListEl = document.getElementById('formula-list');
  const flourTotalEl = document.getElementById('formula-flour-total');
  const doughTotalEl = document.getElementById('formula-total-weight');
  const scaleRefSelect = document.getElementById('scale-ref-select');
  const portionCountIn = document.getElementById('portion-count');
  const portionEachEl = document.getElementById('portion-each-weight');
  const pickerModal = document.getElementById('formula-picker-modal');
  const savedFormulaListEl = document.getElementById('saved-formula-list');

  function round1(num) {
    return Math.round(num * 10) / 10;
  }

  function updateFormulaStats() {
    const flourSum = formula.reduce((s, item) => s + (item.isFlour ? Number(item.weight || 0) : 0), 0);
    const totalSum = formula.reduce((s, item) => s + Number(item.weight || 0), 0);

    flourTotalEl.textContent = `${round1(flourSum)}g`;
    doughTotalEl.textContent = `${round1(totalSum)}g`;

    const count = Math.max(1, Number(portionCountIn.value) || 1);
    portionEachEl.textContent = `${round1(totalSum / count)}g`;

    const pctEls = formulaListEl.querySelectorAll('.pct-badge');
    formula.forEach((item, idx) => {
      if (pctEls[idx]) {
        const pct = flourSum > 0 ? ((Number(item.weight || 0) / flourSum) * 100).toFixed(1) : '0.0';
        pctEls[idx].textContent = `${pct}%`;
      }
    });
  }

  function renderFormula() {
    formulaListEl.innerHTML = '';
    const prevRef = scaleRefSelect.value;
    scaleRefSelect.innerHTML = '';

    if (formula.length === 0) {
      formulaListEl.innerHTML = '<div class="muted-text" style="text-align:center;padding:12px 0;">아래에서 재료를 추가하거나, 위 <strong>불러오기</strong>를 눌러 저장된 메뉴를 열어보세요!</div>';
      updateFormulaStats();
      return;
    }

    formula.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'formula-row';
      row.innerHTML = `
        <input type="text" value="${escapeHtml(item.name)}" data-idx="${idx}" data-field="name" />
        <input type="number" inputmode="decimal" value="${item.weight}" data-idx="${idx}" data-field="weight" />
        <label class="check-cell" aria-label="기준 재료">
          <input type="checkbox" ${item.isFlour ? 'checked' : ''} data-idx="${idx}" data-field="isFlour" />
        </label>
        <span class="pct-badge">0.0%</span>
        <button class="icon-del-btn" type="button" data-del="${idx}" aria-label="삭제">✕</button>
      `;
      formulaListEl.appendChild(row);
      scaleRefSelect.add(new Option(item.name || `재료 ${idx + 1}`, String(idx)));
    });

    if (prevRef && Number(prevRef) < formula.length) {
      scaleRefSelect.value = prevRef;
    }
    updateFormulaStats();
  }

  // Update in-place without destroying focused inputs (fixes Korean IME & cursor loss)
  formulaListEl.addEventListener('input', (e) => {
    const idx = Number(e.target.getAttribute('data-idx'));
    const field = e.target.getAttribute('data-field');
    if (Number.isNaN(idx) || !field || !formula[idx]) return;
    if (field === 'name') {
      formula[idx].name = e.target.value;
      if (scaleRefSelect.options[idx]) {
        scaleRefSelect.options[idx].text = e.target.value || `재료 ${idx + 1}`;
      }
    } else if (field === 'weight') {
      formula[idx].weight = Math.max(0, Number(e.target.value) || 0);
      updateFormulaStats();
    }
  });

  formulaListEl.addEventListener('change', (e) => {
    const idx = Number(e.target.getAttribute('data-idx'));
    const field = e.target.getAttribute('data-field');
    if (field === 'isFlour' && formula[idx]) {
      formula[idx].isFlour = e.target.checked;
      updateFormulaStats();
    }
  });

  formulaListEl.addEventListener('click', (e) => {
    const delIdx = e.target.getAttribute('data-del');
    if (delIdx !== null) {
      formula.splice(Number(delIdx), 1);
      renderFormula();
    }
  });

  document.getElementById('btn-add-ing').addEventListener('click', () => {
    const nameIn = document.getElementById('new-ing-name');
    const weightIn = document.getElementById('new-ing-weight');
    const name = nameIn.value.trim();
    const weight = Number(weightIn.value);
    if (!name || Number.isNaN(weight) || weight <= 0) {
      showToast('재료명과 무게(g)를 입력해 주세요');
      return;
    }
    const isFlour = /가루|강력분|중력분|박력분|통밀|호밀|분말/.test(name);
    formula.push({ name, weight: round1(weight), isFlour });
    nameIn.value = '';
    weightIn.value = '';
    renderFormula();
  });

  // Scale modes
  document.querySelectorAll('.scale-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-scale-mode');
      document.querySelectorAll('.scale-mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.getElementById('scale-panel-ingredient').classList.toggle('hidden', m !== 'ingredient');
      document.getElementById('scale-panel-total').classList.toggle('hidden', m !== 'total');
    });
  });

  document.getElementById('btn-apply-ing-scale').addEventListener('click', () => {
    const idx = Number(scaleRefSelect.value);
    const target = Number(document.getElementById('scale-ref-weight').value);
    if (Number.isNaN(idx) || !formula[idx] || target <= 0 || formula[idx].weight <= 0) {
      showToast('목표 무게를 올바르게 입력해 주세요');
      return;
    }
    const ratio = target / formula[idx].weight;
    formula.forEach((item) => {
      item.weight = round1(item.weight * ratio);
    });
    renderFormula();
    showToast('기준 재료 비율로 환산했어요!');
  });

  document.getElementById('btn-apply-total-scale').addEventListener('click', () => {
    const targetTotal = Number(document.getElementById('scale-total-target').value);
    const currentTotal = formula.reduce((s, item) => s + Number(item.weight || 0), 0);
    if (targetTotal <= 0 || currentTotal <= 0) {
      showToast('목표 총 반죽 무게를 입력해 주세요');
      return;
    }
    const ratio = targetTotal / currentTotal;
    formula.forEach((item) => {
      item.weight = round1(item.weight * ratio);
    });
    renderFormula();
    showToast(`총 ${targetTotal}g 기준으로 환산했어요!`);
  });

  document.querySelectorAll('.mult-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (formula.length === 0) {
        showToast('먼저 재료를 추가하거나 불러와 주세요');
        return;
      }
      const mult = Number(btn.getAttribute('data-mult'));
      formula.forEach((item) => {
        item.weight = round1(item.weight * mult);
      });
      renderFormula();
      showToast(`전체 배합을 ×${mult}배로 바꿨어요!`);
    });
  });

  portionCountIn.addEventListener('input', updateFormulaStats);

  document.getElementById('btn-apply-portion').addEventListener('click', () => {
    const count = Math.max(1, Number(portionCountIn.value) || 1);
    const eachW = Number(document.getElementById('portion-target-each').value);
    const currentTotal = formula.reduce((s, item) => s + Number(item.weight || 0), 0);
    if (eachW <= 0 || currentTotal <= 0) {
      showToast('원하는 1개당 무게(g)와 재료를 확인해 주세요');
      return;
    }
    const targetTotal = count * eachW;
    const ratio = targetTotal / currentTotal;
    formula.forEach((item) => {
      item.weight = round1(item.weight * ratio);
    });
    renderFormula();
    showToast(`${eachW}g × ${count}개 (총 ${round1(targetTotal)}g)로 환산했어요!`);
  });

  document.getElementById('btn-formula-save').addEventListener('click', () => {
    const name = menuNameInput.value.trim();
    if (!name) {
      showToast('저장할 메뉴 이름을 먼저 입력해 주세요!');
      menuNameInput.focus();
      return;
    }
    if (formula.length === 0) {
      showToast('저장할 재료를 1개 이상 추가해 주세요!');
      return;
    }
    const existing = savedFormulas.find((f) => f.name === name);
    const cloned = formula.map((x) => ({ ...x }));
    if (existing) {
      existing.ingredients = cloned;
      existing.updatedAt = Date.now();
    } else {
      savedFormulas.unshift({
        id: `f_${Date.now()}`,
        name,
        ingredients: cloned,
        updatedAt: Date.now()
      });
    }
    localStorage.setItem(SAVED_FORMULAS_KEY, JSON.stringify(savedFormulas));
    showToast(`[${name}] 배합을 저장했어요 🌾`);
  });

  function renderSavedFormulas() {
    savedFormulaListEl.innerHTML = '';
    if (savedFormulas.length === 0) {
      savedFormulaListEl.innerHTML = '<p class="muted-text" style="text-align:center;">저장된 배합이 없어요.</p>';
      return;
    }
    savedFormulas.forEach((item, idx) => {
      const total = item.ingredients.reduce((s, ing) => s + Number(ing.weight || 0), 0);
      const row = document.createElement('div');
      row.className = 'saved-formula-item';
      row.innerHTML = `
        <div class="saved-formula-info" data-pick-f="${idx}">
          <strong>${escapeHtml(item.name)}</strong>
          <span>재료 ${item.ingredients.length}종 · 총 ${round1(total)}g</span>
        </div>
        <button class="btn-soft danger" type="button" data-del-f="${idx}">삭제</button>
      `;
      savedFormulaListEl.appendChild(row);
    });
  }

  document.getElementById('btn-formula-load').addEventListener('click', () => {
    savedFormulas = loadSavedFormulas();
    renderSavedFormulas();
    pickerModal.classList.remove('hidden');
  });

  const closePicker = () => pickerModal.classList.add('hidden');
  document.getElementById('btn-picker-close').addEventListener('click', closePicker);
  pickerModal.querySelector('.modal-backdrop').addEventListener('click', closePicker);

  savedFormulaListEl.addEventListener('click', (e) => {
    const pickEl = e.target.closest('[data-pick-f]');
    const delEl = e.target.closest('[data-del-f]');
    if (delEl) {
      const idx = Number(delEl.getAttribute('data-del-f'));
      savedFormulas.splice(idx, 1);
      localStorage.setItem(SAVED_FORMULAS_KEY, JSON.stringify(savedFormulas));
      renderSavedFormulas();
      return;
    }
    if (pickEl) {
      const idx = Number(pickEl.getAttribute('data-pick-f'));
      const chosen = savedFormulas[idx];
      if (!chosen) return;
      formula = chosen.ingredients.map((x) => ({ ...x }));
      menuNameInput.value = chosen.name;
      renderFormula();
      closePicker();
      showToast(`[${chosen.name}] 배합을 불러왔어요!`);
    }
  });

  document.getElementById('btn-formula-reset').addEventListener('click', () => {
    formula = [];
    menuNameInput.value = '';
    renderFormula();
    showToast('현재 입력 화면을 비웠어요');
  });

  renderFormula();

  // ==========================================
  // 2. TAB 2: 베이킹 전용 멀티 공정 타이머
  // ==========================================
  const PRESET_KEY = 'bakery_timer_presets_v1';
  const DEFAULT_PRESETS = [
    {
      id: 'saltbread',
      title: '🥐 소금빵 풀코스',
      steps: [
        { name: '1차 발효', min: 40 },
        { name: '분할/벤치타임', min: 15 },
        { name: '2차 발효', min: 50 },
        { name: '오븐 굽기', min: 12 }
      ]
    }
  ];

  const CHEER_MESSAGES = [
    '오븐 앞에서 고생 많아요! 잘 구워지고 있어요 🥐',
    '잠깐 물 한 모금 마시고 해요 ☕',
    '노릇노릇 맛있는 냄새가 여기까지 나네요! ✨',
    '오늘도 정성 가득한 빵이 완성되고 있어요 💛',
    '잠시 스트레칭 한 번 하고 다음 공정으로 가요! 💪'
  ];

  let presets = loadPresets();
  let timers = []; // { id, name, totalMs, remainingMs, endTime, running, done }

  function loadPresets() {
    try {
      const saved = JSON.parse(localStorage.getItem(PRESET_KEY) || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (_) {}
    return DEFAULT_PRESETS.map((p) => ({ ...p, steps: p.steps.map((s) => ({ ...s })) }));
  }

  const presetListEl = document.getElementById('preset-list');
  const activeTimersEl = document.getElementById('active-timers-list');
  const cheerModal = document.getElementById('cheer-modal');
  const cheerTitle = document.getElementById('cheer-title');
  const cheerMsg = document.getElementById('cheer-msg');

  document.getElementById('btn-cheer-close').addEventListener('click', () => {
    cheerModal.classList.add('hidden');
  });

  document.getElementById('btn-notify-perm').addEventListener('click', async () => {
    if (!('Notification' in window)) {
      showToast('이 브라우저는 알림 권한을 지원하지 않아요');
      return;
    }
    const res = await Notification.requestPermission();
    if (res === 'granted') showToast('타이머 완료 알림이 켜졌어요! 🔔');
    else showToast('알림 권한이 허용되지 않았어요 (소리/화면 알림은 동작해요)');
  });

  function sendTimerNotification(timerName) {
    if ('Notification' in window && Notification.permission === 'granted') {
      const body = `${timerName} 타이머가 끝났어요!`;
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification('🥐 오늘의 오븐', { body, icon: './icons/icon-192.png' });
        }).catch(() => {});
      } else {
        try { new Notification('🥐 오늘의 오븐', { body }); } catch (_) {}
      }
    }
  }

  function renderPresets() {
    presetListEl.innerHTML = '';
    presets.forEach((p, idx) => {
      const chip = document.createElement('div');
      chip.className = 'preset-chip';
      chip.innerHTML = `
        <span data-run-preset="${idx}">${escapeHtml(p.title)} (${p.steps.length}단계)</span>
        <span class="preset-del" data-del-preset="${idx}" title="삭제">✕</span>
      `;
      presetListEl.appendChild(chip);
    });
  }

  presetListEl.addEventListener('click', (e) => {
    const runIdx = e.target.getAttribute('data-run-preset');
    const delIdx = e.target.getAttribute('data-del-preset');
    if (runIdx !== null) {
      const preset = presets[Number(runIdx)];
      preset.steps.forEach((st) => addTimer(st.name, st.min * 60 * 1000, false));
      renderTimers();
      showToast(`${preset.title} 타이머 ${preset.steps.length}개를 불러왔어요!`);
    } else if (delIdx !== null) {
      presets.splice(Number(delIdx), 1);
      localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
      renderPresets();
    }
  });

  document.getElementById('btn-toggle-preset-form').addEventListener('click', () => {
    document.getElementById('preset-form').classList.toggle('hidden');
  });

  document.getElementById('btn-save-preset').addEventListener('click', () => {
    const title = document.getElementById('preset-title-input').value.trim();
    const raw = document.getElementById('preset-steps-input').value.trim();
    if (!title || !raw) {
      showToast('품목명과 단계:분 형식을 입력해 주세요');
      return;
    }
    const steps = raw.split(',').map((part) => {
      const [name, minStr] = part.split(':').map((s) => s.trim());
      return { name: name || '공정', min: Math.max(1, Number(minStr) || 10) };
    });
    presets.push({ id: `p_${Date.now()}`, title, steps });
    localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
    document.getElementById('preset-title-input').value = '';
    document.getElementById('preset-steps-input').value = '';
    document.getElementById('preset-form').classList.add('hidden');
    renderPresets();
    showToast('프리셋을 저장했어요!');
  });

  function addTimer(name, totalMs, autoStart = true) {
    if (totalMs <= 0) return;
    timers.push({
      id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name || '베이킹 타이머',
      totalMs,
      remainingMs: totalMs,
      endTime: autoStart ? Date.now() + totalMs : null,
      running: autoStart,
      done: false
    });
  }

  document.getElementById('btn-add-timer').addEventListener('click', () => {
    const name = document.getElementById('timer-name-input').value.trim() || '베이킹 공정';
    const min = Math.max(0, Number(document.getElementById('timer-min-input').value) || 0);
    const sec = Math.max(0, Number(document.getElementById('timer-sec-input').value) || 0);
    const ms = (min * 60 + sec) * 1000;
    if (ms <= 0) {
      showToast('1초 이상 시간을 입력해 주세요');
      return;
    }
    addTimer(name, ms, true);
    document.getElementById('timer-name-input').value = '';
    renderTimers();
  });

  function formatMs(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderTimers() {
    if (timers.length === 0) {
      activeTimersEl.innerHTML = '<div class="card muted-text" style="text-align:center;">실행 중인 타이머가 없어요. 위에서 추가하거나 프리셋을 눌러보세요!</div>';
      return;
    }
    activeTimersEl.innerHTML = '';
    const now = Date.now();
    timers.forEach((t) => {
      const rem = t.running ? Math.max(0, t.endTime - now) : t.remainingMs;
      const pct = t.totalMs > 0 ? Math.max(0, Math.min(100, (rem / t.totalMs) * 100)) : 0;

      const card = document.createElement('div');
      card.className = `timer-card ${t.done ? 'done' : ''}`;
      card.innerHTML = `
        <div class="timer-top">
          <span class="timer-name">${escapeHtml(t.name)}</span>
          <span class="timer-clock">${t.done ? '완료! 🎉' : formatMs(rem)}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="btn-row">
          <button class="btn-primary" type="button" data-t-toggle="${t.id}">${t.running ? '일시정지' : (t.done ? '다시 시작' : '시작')}</button>
          <button class="btn-soft" type="button" data-t-reset="${t.id}">초기화</button>
          <button class="btn-soft danger" type="button" data-t-del="${t.id}">삭제</button>
        </div>
      `;
      activeTimersEl.appendChild(card);
    });
  }

  activeTimersEl.addEventListener('click', (e) => {
    const toggleId = e.target.getAttribute('data-t-toggle');
    const resetId = e.target.getAttribute('data-t-reset');
    const delId = e.target.getAttribute('data-t-del');
    const now = Date.now();

    if (toggleId) {
      const t = timers.find((x) => x.id === toggleId);
      if (!t) return;
      if (t.done) {
        t.done = false;
        t.remainingMs = t.totalMs;
        t.endTime = now + t.totalMs;
        t.running = true;
      } else if (t.running) {
        t.remainingMs = Math.max(0, t.endTime - now);
        t.endTime = null;
        t.running = false;
      } else {
        t.endTime = now + t.remainingMs;
        t.running = true;
      }
      renderTimers();
    } else if (resetId) {
      const t = timers.find((x) => x.id === resetId);
      if (!t) return;
      t.running = false;
      t.done = false;
      t.remainingMs = t.totalMs;
      t.endTime = null;
      renderTimers();
    } else if (delId) {
      timers = timers.filter((x) => x.id !== delId);
      renderTimers();
    }
  });

  setInterval(() => {
    if (timers.length === 0) return;
    const now = Date.now();
    let changed = false;
    timers.forEach((t) => {
      if (t.running) {
        changed = true;
        const rem = t.endTime - now;
        if (rem <= 0) {
          t.running = false;
          t.done = true;
          t.remainingMs = 0;
          t.endTime = null;
          playAlarmChime();
          if (navigator.vibrate) navigator.vibrate([250, 100, 250]);
          cheerTitle.textContent = `⏰ [${t.name}] 완료!`;
          cheerMsg.textContent = CHEER_MESSAGES[Math.floor(Math.random() * CHEER_MESSAGES.length)];
          cheerModal.classList.remove('hidden');
          sendTimerNotification(t.name);
        }
      }
    });
    if (changed) renderTimers();
  }, 250);

  renderPresets();
  renderTimers();

  // ==========================================
  // 3. TAB 3: 나만의 레시피 테스트 & 시식 노트
  // ==========================================
  let notesCache = [];
  let selectedRating = 5;
  let pendingPhotos = [];
  let detailNoteId = null;

  const notesListEl = document.getElementById('notes-list');
  const noteFormCard = document.getElementById('note-form-card');
  const photoPreviewRow = document.getElementById('note-photo-preview');
  const detailModal = document.getElementById('note-detail-modal');
  const detailBody = document.getElementById('note-detail-body');
  const noteFormulaImportSel = document.getElementById('note-formula-import');

  function populateNoteFormulaSelect() {
    noteFormulaImportSel.innerHTML = '';
    if (formula.length > 0) {
      noteFormulaImportSel.add(new Option('현재 배합 계산기 화면', '__current__'));
    }
    savedFormulas.forEach((f, idx) => {
      noteFormulaImportSel.add(new Option(f.name, String(idx)));
    });
    if (noteFormulaImportSel.options.length === 0) {
      noteFormulaImportSel.add(new Option('저장된 배합 없음', ''));
    }
  }

  document.getElementById('btn-note-import-formula').addEventListener('click', () => {
    const val = noteFormulaImportSel.value;
    if (!val) {
      showToast('배합 계산기에 저장된 레시피가 없어요');
      return;
    }
    let chosenName = menuNameInput.value.trim();
    let list = formula;
    if (val !== '__current__') {
      const saved = savedFormulas[Number(val)];
      if (!saved) return;
      chosenName = saved.name;
      list = saved.ingredients;
    }
    const flourSum = list.reduce((s, item) => s + (item.isFlour ? Number(item.weight || 0) : 0), 0);
    const totalSum = list.reduce((s, item) => s + Number(item.weight || 0), 0);
    const lines = list.map((item) => {
      const pct = flourSum > 0 ? ` (${((Number(item.weight || 0) / flourSum) * 100).toFixed(1)}%)` : '';
      return `${item.name} ${item.weight}g${pct}`;
    });
    const text = `${lines.join(', ')}\n[총 반죽 무게: ${round1(totalSum)}g]`;
    const ingBox = document.getElementById('note-ingredients');
    ingBox.value = ingBox.value.trim() ? `${ingBox.value.trim()}\n${text}` : text;
    if (!document.getElementById('note-menu').value.trim() && chosenName) {
      document.getElementById('note-menu').value = chosenName;
    }
    showToast('배합 재료 목록을 불러왔어요 🌾');
  });

  function updateStarUI(val) {
    selectedRating = val;
    document.querySelectorAll('#star-picker button').forEach((btn) => {
      btn.classList.toggle('on', Number(btn.getAttribute('data-star')) <= val);
    });
  }

  document.querySelectorAll('#star-picker button').forEach((btn) => {
    btn.addEventListener('click', () => updateStarUI(Number(btn.getAttribute('data-star'))));
  });

  function renderPhotoPreviews() {
    photoPreviewRow.innerHTML = '';
    pendingPhotos.forEach((src) => {
      const img = document.createElement('img');
      img.src = src;
      photoPreviewRow.appendChild(img);
    });
  }

  document.getElementById('note-photos').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 2);
    if (files.length === 0) return;
    try {
      pendingPhotos = await Promise.all(files.map((f) => window.BakeryDB.compressImage(f, 800, 0.7)));
      renderPhotoPreviews();
    } catch (_) {
      showToast('사진 처리 중 오류가 발생했어요');
    }
  });

  function openNoteForm(note = null) {
    document.getElementById('note-form-title').textContent = note ? '레시피 기록 수정' : '새 레시피 테스트 기록';
    document.getElementById('note-id').value = note ? note.id : '';
    document.getElementById('note-menu').value = note ? note.menu : '';
    document.getElementById('note-version').value = note ? note.version : 'v1';
    document.getElementById('note-date').value = note ? note.date : new Date().toISOString().slice(0, 10);
    document.getElementById('note-temp').value = note ? note.temp : '';
    document.getElementById('note-bake-min').value = note ? note.bakeMin : '';
    document.getElementById('note-weather').value = note ? note.weather : '';
    document.getElementById('note-ingredients').value = note ? note.ingredients : '';
    document.getElementById('note-improve').value = note ? note.improve : '';
    document.getElementById('note-favorite').checked = note ? Boolean(note.favorite) : true;
    updateStarUI(note ? note.rating : 5);
    pendingPhotos = note && Array.isArray(note.photos) ? [...note.photos] : [];
    renderPhotoPreviews();
    populateNoteFormulaSelect();
    noteFormCard.classList.remove('hidden');
  }

  document.getElementById('btn-new-note').addEventListener('click', () => openNoteForm(null));
  document.getElementById('btn-cancel-note').addEventListener('click', () => noteFormCard.classList.add('hidden'));

  document.getElementById('btn-save-note').addEventListener('click', async () => {
    const menu = document.getElementById('note-menu').value.trim();
    if (!menu) {
      showToast('메뉴명을 입력해 주세요');
      return;
    }
    const existingId = document.getElementById('note-id').value;
    const note = {
      id: existingId || `n_${Date.now()}`,
      menu,
      version: document.getElementById('note-version').value.trim() || 'v1',
      date: document.getElementById('note-date').value || new Date().toISOString().slice(0, 10),
      temp: document.getElementById('note-temp').value,
      bakeMin: document.getElementById('note-bake-min').value,
      weather: document.getElementById('note-weather').value.trim(),
      ingredients: document.getElementById('note-ingredients').value.trim(),
      improve: document.getElementById('note-improve').value.trim(),
      rating: selectedRating,
      favorite: document.getElementById('note-favorite').checked,
      photos: pendingPhotos,
      createdAt: Date.now()
    };
    await window.BakeryDB.saveNote(note);
    noteFormCard.classList.add('hidden');
    await refreshNotes();
    showToast('레시피 노트를 저장했어요 📖');
  });

  function renderNotesList() {
    const q = document.getElementById('note-search').value.trim().toLowerCase();
    const filtered = notesCache.filter((n) =>
      `${n.menu} ${n.improve} ${n.weather} ${n.version}`.toLowerCase().includes(q)
    );
    if (filtered.length === 0) {
      notesListEl.innerHTML = '<div class="card muted-text" style="text-align:center;">아직 기록이 없어요. + 새 기록을 눌러 첫 테스트를 남겨보세요!</div>';
      return;
    }
    notesListEl.innerHTML = '';
    filtered.forEach((n) => {
      const card = document.createElement('article');
      card.className = 'note-card';
      const thumb = n.photos && n.photos[0]
        ? `<img src="${n.photos[0]}" alt="${escapeHtml(n.menu)}" />`
        : '🥐';
      const stars = '★'.repeat(n.rating || 5) + '☆'.repeat(5 - (n.rating || 5));
      card.innerHTML = `
        <div class="note-thumb">${thumb}</div>
        <div class="note-meta">
          <div class="note-title-line">
            <span>${escapeHtml(n.menu)}</span>
            <span class="ver-badge">${escapeHtml(n.version)}</span>
            ${n.favorite ? '<span>❤️</span>' : ''}
          </div>
          <div class="note-sub">${stars} · ${escapeHtml(n.date)} · ${n.temp || '-'}℃ / ${n.bakeMin || '-'}분</div>
          <div class="note-sub">${escapeHtml(n.improve || '개선 메모 없음')}</div>
        </div>
      `;
      card.addEventListener('click', () => openNoteDetail(n));
      notesListEl.appendChild(card);
    });
  }

  function openNoteDetail(n) {
    detailNoteId = n.id;
    const photosHtml = (n.photos || []).map((p) => `<img src="${p}" alt="완성 사진" style="width:100%;max-height:220px;object-fit:cover;border-radius:12px;margin-top:8px;" />`).join('');
    detailBody.innerHTML = `
      <h3>${escapeHtml(n.menu)} <span class="ver-badge">${escapeHtml(n.version)}</span> ${n.favorite ? '❤️' : ''}</h3>
      <p class="note-sub" style="margin:6px 0 10px;">${escapeHtml(n.date)} | 오븐 ${n.temp || '-'}℃ · ${n.bakeMin || '-'}분 | 평점 ${'★'.repeat(n.rating || 5)}</p>
      ${n.weather ? `<p><strong>🌤️ 날씨/습도:</strong> ${escapeHtml(n.weather)}</p>` : ''}
      ${n.ingredients ? `<p style="margin-top:8px;white-space:pre-line;"><strong>🌾 재료:</strong>\n${escapeHtml(n.ingredients)}</p>` : ''}
      ${n.improve ? `<p style="margin-top:8px;"><strong>💡 개선 메모:</strong> ${escapeHtml(n.improve)}</p>` : ''}
      ${photosHtml}
    `;
    detailModal.classList.remove('hidden');
  }

  document.getElementById('btn-detail-close').addEventListener('click', () => detailModal.classList.add('hidden'));
  document.getElementById('btn-detail-edit').addEventListener('click', () => {
    const found = notesCache.find((x) => x.id === detailNoteId);
    detailModal.classList.add('hidden');
    if (found) openNoteForm(found);
  });
  document.getElementById('btn-detail-delete').addEventListener('click', async () => {
    if (!detailNoteId) return;
    await window.BakeryDB.deleteNote(detailNoteId);
    detailModal.classList.add('hidden');
    await refreshNotes();
    showToast('기록을 삭제했어요');
  });

  document.getElementById('note-search').addEventListener('input', renderNotesList);

  async function refreshNotes() {
    notesCache = await window.BakeryDB.getAllNotes();
    if (notesCache.length === 0 && !localStorage.getItem('bakery_note_seeded')) {
      const sample = {
        id: 'sample_saltbread',
        menu: '바삭 소금빵',
        version: 'v1',
        date: new Date().toISOString().slice(0, 10),
        temp: '210',
        bakeMin: '12',
        weather: '맑음, 습도 45%',
        ingredients: '강력분 300g, 물 195g, 우유 30g, 버터 25g, 충전 버터 60g',
        improve: '바닥 버터 크런치가 완벽! 다음엔 소금만 살짝 덜 뿌리기',
        rating: 5,
        favorite: true,
        photos: [],
        createdAt: Date.now()
      };
      await window.BakeryDB.saveNote(sample);
      localStorage.setItem('bakery_note_seeded', '1');
      notesCache = [sample];
    }
    renderNotesList();
  }
  refreshNotes();

  // ==========================================
  // 4. TAB 4: 간이 재료 원가 계산기
  // ==========================================
  const MASTER_KEY = 'bakery_cost_master_v1';
  const COST_RECIPE_KEY = 'bakery_cost_recipe_v1';

  const DEFAULT_MASTER = [
    { id: 'm1', name: '강력분', price: 3200, size: 1000 },
    { id: 'm2', name: '무염버터', price: 9800, size: 450 },
    { id: 'm3', name: '우유', price: 2900, size: 1000 },
    { id: 'm4', name: '설탕', price: 2500, size: 1000 },
    { id: 'm5', name: '소금', price: 3000, size: 500 },
    { id: 'm6', name: '드라이이스트', price: 5500, size: 100 },
    { id: 'm7', name: '계란(1개)', price: 7500, size: 30 }
  ];

  const DEFAULT_COST_RECIPE = [
    { masterId: 'm1', usage: 300 },
    { masterId: 'm2', usage: 85 },
    { masterId: 'm3', usage: 30 },
    { masterId: 'm4', usage: 15 }
  ];

  let masterList = loadJSON(MASTER_KEY, DEFAULT_MASTER);
  let costRecipe = loadJSON(COST_RECIPE_KEY, DEFAULT_COST_RECIPE);

  function loadJSON(key, fallback) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (_) {}
    return fallback.map((x) => ({ ...x }));
  }

  const masterListEl = document.getElementById('master-list');
  const costSelectEl = document.getElementById('cost-ing-select');
  const costRecipeEl = document.getElementById('cost-recipe-list');
  const costYieldIn = document.getElementById('cost-yield');
  const costTotalEl = document.getElementById('cost-total');
  const costUnitEl = document.getElementById('cost-per-unit');
  const ratioSlider = document.getElementById('cost-ratio-slider');
  const ratioLabel = document.getElementById('cost-ratio-label');
  const simSellEl = document.getElementById('sim-sell-price');
  const simProfitEl = document.getElementById('sim-profit');

  document.getElementById('btn-toggle-master').addEventListener('click', () => {
    document.getElementById('master-body').classList.toggle('hidden');
  });

  function unitPrice(m) {
    return m.size > 0 ? m.price / m.size : 0;
  }

  function renderMaster() {
    masterListEl.innerHTML = '';
    costSelectEl.innerHTML = '';
    masterList.forEach((m, idx) => {
      const up = unitPrice(m);
      const row = document.createElement('div');
      row.className = 'master-item';
      row.innerHTML = `
        <span><strong>${escapeHtml(m.name)}</strong> (${m.price.toLocaleString()}원 / ${m.size}g·개)</span>
        <span>${up.toFixed(1)}원/단위 <button class="btn-soft danger" type="button" data-del-m="${idx}">삭제</button></span>
      `;
      masterListEl.appendChild(row);
      costSelectEl.add(new Option(`${m.name} (${up.toFixed(1)}원)`, m.id));
    });
  }

  masterListEl.addEventListener('click', (e) => {
    const idx = e.target.getAttribute('data-del-m');
    if (idx !== null) {
      const removed = masterList.splice(Number(idx), 1)[0];
      costRecipe = costRecipe.filter((r) => r.masterId !== removed.id);
      localStorage.setItem(MASTER_KEY, JSON.stringify(masterList));
      localStorage.setItem(COST_RECIPE_KEY, JSON.stringify(costRecipe));
      renderMaster();
      renderCostRecipe();
    }
  });

  document.getElementById('btn-add-master').addEventListener('click', () => {
    const name = document.getElementById('master-name').value.trim();
    const price = Number(document.getElementById('master-price').value);
    const size = Number(document.getElementById('master-size').value);
    if (!name || price <= 0 || size <= 0) {
      showToast('재료명, 구매가, 총용량을 입력해 주세요');
      return;
    }
    masterList.push({ id: `m_${Date.now()}`, name, price, size });
    localStorage.setItem(MASTER_KEY, JSON.stringify(masterList));
    document.getElementById('master-name').value = '';
    document.getElementById('master-price').value = '';
    document.getElementById('master-size').value = '';
    renderMaster();
    showToast('단가를 등록했어요!');
  });

  document.getElementById('btn-add-cost-item').addEventListener('click', () => {
    const masterId = costSelectEl.value;
    const usage = Number(document.getElementById('cost-ing-usage').value);
    if (!masterId || usage <= 0) {
      showToast('재료와 사용량을 입력해 주세요');
      return;
    }
    costRecipe.push({ masterId, usage });
    localStorage.setItem(COST_RECIPE_KEY, JSON.stringify(costRecipe));
    document.getElementById('cost-ing-usage').value = '';
    renderCostRecipe();
  });

  function renderCostRecipe() {
    costRecipeEl.innerHTML = '';
    let totalCost = 0;
    costRecipe.forEach((item, idx) => {
      const m = masterList.find((x) => x.id === item.masterId);
      if (!m) return;
      const cost = unitPrice(m) * item.usage;
      totalCost += cost;
      const row = document.createElement('div');
      row.className = 'cost-item';
      row.innerHTML = `
        <span>${escapeHtml(m.name)} × ${item.usage}</span>
        <span><strong>${Math.round(cost).toLocaleString()}원</strong> <button class="btn-soft danger" type="button" data-del-cr="${idx}">삭제</button></span>
      `;
      costRecipeEl.appendChild(row);
    });

    const yieldCount = Math.max(1, Number(costYieldIn.value) || 1);
    const perUnit = totalCost / yieldCount;
    costTotalEl.textContent = `${Math.round(totalCost).toLocaleString()}원`;
    costUnitEl.textContent = `${Math.round(perUnit).toLocaleString()}원`;

    const ratio = Number(ratioSlider.value) / 100;
    ratioLabel.textContent = `${ratioSlider.value}%`;
    const sellPrice = ratio > 0 ? Math.ceil((perUnit / ratio) / 100) * 100 : 0;
    const profit = sellPrice - perUnit;
    simSellEl.textContent = `${sellPrice.toLocaleString()}원`;
    simProfitEl.textContent = `${Math.round(profit).toLocaleString()}원`;
  }

  costRecipeEl.addEventListener('click', (e) => {
    const idx = e.target.getAttribute('data-del-cr');
    if (idx !== null) {
      costRecipe.splice(Number(idx), 1);
      localStorage.setItem(COST_RECIPE_KEY, JSON.stringify(costRecipe));
      renderCostRecipe();
    }
  });

  costYieldIn.addEventListener('input', renderCostRecipe);
  ratioSlider.addEventListener('input', renderCostRecipe);

  renderMaster();
  renderCostRecipe();

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();
