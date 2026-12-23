(() => {
  const DEFAULT_LETTER = `올해도 함께 웃고, 맛있는 거 먹고, 소소한 하루를 특별하게 만들어줘서 고마워.
지금처럼만 서로 손 꼭 잡고 따뜻한 겨울 보내자!

메리 크리스마스, 그리고 앞으로의 모든 날들도 잘 부탁해 ❤️`;

  const LETTER_KEY = 'christmas_couple_letter_v1';
  const btnSound = document.getElementById('btn-sound');

  // Snow background
  const snowCanvas = document.getElementById('snow-canvas');
  const snowCtx = snowCanvas.getContext('2d');
  let flakes = [];

  function resizeSnow() {
    snowCanvas.width = window.innerWidth;
    snowCanvas.height = window.innerHeight;
    flakes = Array.from({ length: 65 }, () => ({
      x: Math.random() * snowCanvas.width,
      y: Math.random() * snowCanvas.height,
      r: 1.5 + Math.random() * 2.8,
      vy: 0.6 + Math.random() * 1.4,
      vx: (Math.random() - 0.5) * 0.6
    }));
  }

  function animateSnow() {
    snowCtx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
    snowCtx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (const f of flakes) {
      f.x += f.vx;
      f.y += f.vy;
      if (f.y > snowCanvas.height) {
        f.y = -6;
        f.x = Math.random() * snowCanvas.width;
      }
      if (f.x > snowCanvas.width) f.x = 0;
      if (f.x < 0) f.x = snowCanvas.width;
      snowCtx.beginPath();
      snowCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      snowCtx.fill();
    }
    requestAnimationFrame(animateSnow);
  }

  resizeSnow();
  window.addEventListener('resize', resizeSnow);
  animateSnow();

  btnSound.addEventListener('click', () => {
    const on = window.CoupleAudio.toggle();
    btnSound.textContent = on ? '🔊 효과음 ON' : '🔇 효과음 OFF';
  });

  // Letter modal
  const letterModal = document.getElementById('letter-modal');
  const letterDisplay = document.getElementById('letter-display');
  const letterEditor = document.getElementById('letter-editor');
  const btnLetterOpen = document.getElementById('btn-letter-open');
  const btnLetterClose = document.getElementById('btn-letter-close');
  const btnLetterEdit = document.getElementById('btn-letter-edit');
  const btnLetterSave = document.getElementById('btn-letter-save');

  function getSavedLetter() {
    return localStorage.getItem(LETTER_KEY) || DEFAULT_LETTER;
  }

  function openLetterModal() {
    letterDisplay.textContent = getSavedLetter();
    letterDisplay.classList.remove('hidden');
    letterEditor.classList.add('hidden');
    btnLetterEdit.classList.remove('hidden');
    btnLetterSave.classList.add('hidden');
    letterModal.classList.remove('hidden');
  }

  window.openChristmasLetter = openLetterModal;

  btnLetterOpen.addEventListener('click', openLetterModal);
  btnLetterClose.addEventListener('click', () => letterModal.classList.add('hidden'));
  letterModal.querySelector('.modal-backdrop').addEventListener('click', () => {
    letterModal.classList.add('hidden');
  });

  btnLetterEdit.addEventListener('click', () => {
    letterEditor.value = getSavedLetter();
    letterDisplay.classList.add('hidden');
    letterEditor.classList.remove('hidden');
    btnLetterEdit.classList.add('hidden');
    btnLetterSave.classList.remove('hidden');
    letterEditor.focus();
  });

  btnLetterSave.addEventListener('click', () => {
    const text = letterEditor.value.trim() || DEFAULT_LETTER;
    localStorage.setItem(LETTER_KEY, text);
    letterDisplay.textContent = text;
    letterDisplay.classList.remove('hidden');
    letterEditor.classList.add('hidden');
    btnLetterEdit.classList.remove('hidden');
    btnLetterSave.classList.add('hidden');
    window.CoupleAudio.success();
  });
})();
