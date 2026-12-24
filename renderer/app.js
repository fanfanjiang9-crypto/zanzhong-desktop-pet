(() => {
  'use strict';

  const STORAGE_KEY = 'zanzhong.timer.v1';
  const MAX_VALUE = 1_000_000;
  const MS_PER_HOUR = 3_600_000;
  const JAR_FILL_HEIGHT = 220;
  const JAR_BOTTOM = 294;
  const JAR_COIN_BOTTOM = 280;
  const JAR_COIN_RANGE = 165;
  const MAX_RENDERED_COINS = 500;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const defaults = { hourlyRate: 120, targetAmount: 600, elapsedMs: 0, startedAtMs: null, status: 'idle' };
  const els = {
    rate: document.getElementById('hourlyRate'),
    target: document.getElementById('targetAmount'),
    rateField: document.querySelector('.field[for="hourlyRate"]'),
    targetField: document.querySelector('.field[for="targetAmount"]'),
    rateError: document.getElementById('rateError'),
    targetError: document.getElementById('targetError'),
    earned: document.getElementById('earnedAmount'),
    goal: document.getElementById('goalAmount'),
    remaining: document.getElementById('remainingAmount'),
    percent: document.getElementById('percentLabel'),
    progress: document.getElementById('progressFill'),
    progressTrack: document.getElementById('progressTrack'),
    perMinute: document.getElementById('perMinuteAmount'),
    remainingTime: document.getElementById('remainingTime'),
    elapsed: document.getElementById('elapsedTime'),
    timeNote: document.getElementById('timeNote'),
    statusLabel: document.getElementById('statusLabel'),
    petMessage: document.getElementById('petMessage'),
    petStage: document.getElementById('petStage'),
    jarLiquid: document.getElementById('jarLiquid'),
    coinTokens: document.getElementById('coinTokens'),
    depositCoin: document.getElementById('depositCoin'),
    coinCount: document.getElementById('coinCount'),
    totalCoinCount: document.getElementById('totalCoinCount'),
    nextCoinCountdown: document.getElementById('nextCoinCountdown'),
    mainButton: document.getElementById('mainButton'),
    mainButtonText: document.getElementById('mainButtonText'),
    mainButtonIcon: document.getElementById('mainButtonIcon'),
    resetButton: document.getElementById('resetButton'),
    settingsHint: document.getElementById('settingsHint'),
    formMessage: document.getElementById('formMessage'),
  };

  let state = loadState();
  let lastSavedSecond = -1;
  let lastVisualCoinCount = null;
  let renderedCoinCount = -1;
  let renderedTotalCoinCount = -1;
  let depositResetTimer = null;

  function isReasonable(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 && number <= MAX_VALUE;
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return { ...defaults };
      const candidate = { ...defaults, ...saved };
      if (!isReasonable(candidate.hourlyRate) || !isReasonable(candidate.targetAmount)) return { ...defaults };
      if (!Number.isFinite(Number(candidate.elapsedMs)) || Number(candidate.elapsedMs) < 0) return { ...defaults };
      if (!['idle', 'running', 'paused', 'done'].includes(candidate.status)) return { ...defaults };
      if (candidate.status === 'running' && !Number.isFinite(candidate.startedAtMs)) return { ...defaults };
      return {
        ...candidate,
        hourlyRate: Number(candidate.hourlyRate),
        targetAmount: Number(candidate.targetAmount),
        elapsedMs: Number(candidate.elapsedMs),
      };
    } catch {
      return { ...defaults };
    }
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* Private browsing may block storage. */ }
  }

  function normalizeNumberText(raw) {
    // Accept half-width and full-width decimal points typed on various keyboards.
    return String(raw).trim().replace(/。|．|,/g, '.').replace(/\s+/g, '');
  }

  function numberFrom(input) {
    const raw = normalizeNumberText(input.value);
    if (raw === '') return { value: NaN, error: '请填写金额。' };
    if (!/^\d*(\.\d*)?$/.test(raw) || raw === '.') return { value: NaN, error: '请输入数字，可带小数点。' };
    const value = Number(raw);
    if (!Number.isFinite(value)) return { value, error: '请输入有效数字。' };
    if (value <= 0) return { value, error: '金额需要大于 0。' };
    if (value > MAX_VALUE) return { value, error: '单次金额请控制在 ¥1,000,000 以内。' };
    return { value, error: '' };
  }

  // Round money-like inputs to at most 2 decimals for display/storage,
  // while keeping full precision available for tiny per-minute values:
  // rate/target themselves are kept as entered (up to 4 decimals tolerated).
  function roundMoneyInput(value) {
    return Math.round(value * 10000) / 10000;
  }

  function validateInputs(showMessage = false, quiet = false) {
    const rate = numberFrom(els.rate);
    const target = numberFrom(els.target);
    if (!quiet) {
      setFieldError(els.rateField, els.rateError, rate.error);
      setFieldError(els.targetField, els.targetError, target.error);
    }
    const valid = !rate.error && !target.error;
    if (!valid && showMessage) {
      setMessage('请先修正时薪或目标金额，再开始计时。', 'error');
      (!rate.error ? els.target : els.rate).focus();
    }
    return { valid, hourlyRate: rate.value, targetAmount: target.value };
  }

  function setFieldError(field, errorNode, message) {
    field.classList.toggle('has-error', Boolean(message));
    errorNode.textContent = message;
    const input = field.querySelector('input');
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function setMessage(text, kind = '') {
    els.formMessage.textContent = text;
    els.formMessage.classList.toggle('is-error', kind === 'error');
    els.formMessage.classList.toggle('is-success', kind === 'success');
  }

  function money(value) {
    return new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.max(0, value));
  }

  function duration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
  }

  function shortDuration(ms) {
    const mins = Math.max(0, Math.ceil(ms / 60_000));
    if (mins === 0) return '不到 1 分钟';
    const hours = Math.floor(mins / 60);
    const rest = mins % 60;
    if (hours && rest) return `${hours}小时${rest}分`;
    if (hours) return `${hours}小时`;
    return `${mins}分钟`;
  }

  function currentElapsed(now = Date.now()) {
    if (state.status === 'running' && Number.isFinite(state.startedAtMs)) {
      return state.elapsedMs + Math.max(0, now - state.startedAtMs);
    }
    return state.elapsedMs;
  }

  function randomFor(index, salt) {
    const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
    return value - Math.floor(value);
  }

  function updateCoinTokens(coinCount, totalCoins) {
    if (coinCount === renderedCoinCount && totalCoins === renderedTotalCoinCount) return;
    els.coinTokens.replaceChildren();

    const visibleCount = Math.min(coinCount, MAX_RENDERED_COINS);
    const columns = Math.min(14, Math.max(4, Math.ceil(Math.sqrt(totalCoins * 0.8))));
    const rows = Math.max(1, Math.ceil(totalCoins / columns));
    const rowSpacing = JAR_COIN_RANGE / Math.max(1, rows - 1);
    const middle = Math.floor((columns - 1) / 2);
    const columnOrder = [middle];
    for (let distance = 1; columnOrder.length < columns; distance += 1) {
      if (middle - distance >= 0) columnOrder.push(middle - distance);
      if (middle + distance < columns) columnOrder.push(middle + distance);
    }
    const radius = Math.max(3.5, Math.min(7.4, 45 / Math.sqrt(Math.min(totalCoins, 500))));
    for (let slot = 1; slot <= visibleCount; slot += 1) {
      const minute = coinCount <= MAX_RENDERED_COINS ? slot : Math.round(slot * coinCount / visibleCount);
      const gridIndex = minute - 1;
      const row = Math.floor(gridIndex / columns);
      const column = columnOrder[gridIndex % columns];
      const y = JAR_COIN_BOTTOM - Math.min(JAR_COIN_RANGE, row * rowSpacing);
      const halfWidth = y < 145 ? 42 : y < 165 ? 63 : 79;
      const columnGap = columns > 1 ? Math.min(19, (2 * halfWidth) / (columns - 1)) : 0;
      const x = 150 + (column - (columns - 1) / 2) * columnGap + (randomFor(minute, 1) - 0.5) * 1.4;
      const rotation = (randomFor(minute, 2) - 0.5) * 16;
      const token = document.createElementNS(SVG_NS, 'g');
      token.setAttribute('class', 'gold-coin');
      token.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rotation.toFixed(1)})`);

      const face = document.createElementNS(SVG_NS, 'circle');
      face.setAttribute('class', 'coin-face');
      face.setAttribute('r', radius.toFixed(2));
      const rim = document.createElementNS(SVG_NS, 'circle');
      rim.setAttribute('class', 'coin-rim');
      rim.setAttribute('r', (radius * 0.72).toFixed(2));
      const symbol = document.createElementNS(SVG_NS, 'text');
      symbol.setAttribute('class', 'coin-symbol');
      symbol.setAttribute('x', '0');
      symbol.setAttribute('y', (radius * 0.36).toFixed(2));
      symbol.textContent = '¥';
      token.append(face, rim, symbol);
      token.style.animationDelay = `${(randomFor(minute, 3) * 1.5).toFixed(2)}s`;
      els.coinTokens.appendChild(token);
    }

    renderedCoinCount = coinCount;
    renderedTotalCoinCount = totalCoins;
  }

  function playDepositAnimation() {
    window.clearTimeout(depositResetTimer);
    els.depositCoin.classList.remove('is-falling');
    void els.depositCoin.getBoundingClientRect();
    els.depositCoin.classList.add('is-falling');
    depositResetTimer = window.setTimeout(() => {
      els.depositCoin.classList.remove('is-falling');
    }, 1_000);
  }

  function clockText(milliseconds) {
    const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function syncCoinLedger(elapsed) {
    const valuePerCoin = state.hourlyRate / 60;
    const totalCoins = Math.max(1, Math.ceil(state.targetAmount / valuePerCoin));
    let coinCount = Math.floor(elapsed / 60_000);
    if (state.status === 'done' && elapsed % 60_000 > 1) coinCount += 1;
    coinCount = Math.min(totalCoins, coinCount);

    if (lastVisualCoinCount === null) {
      lastVisualCoinCount = coinCount;
    } else if (coinCount > lastVisualCoinCount) {
      playDepositAnimation();
      lastVisualCoinCount = coinCount;
    } else if (coinCount < lastVisualCoinCount) {
      lastVisualCoinCount = coinCount;
    }

    updateCoinTokens(coinCount, totalCoins);
    els.coinCount.textContent = String(coinCount);
    els.totalCoinCount.textContent = String(totalCoins);
    els.petStage.setAttribute('aria-label', `透明玻璃罐：每枚金币代表一分钟薪资，已入罐${coinCount}枚，共${totalCoins}枚，进度${Math.floor(coinCount / totalCoins * 100)}%`);

    const untilNextCoin = 60_000 - (elapsed % 60_000);
    if (state.status === 'done') {
      els.nextCoinCountdown.textContent = '本罐已完成';
    } else if (state.status === 'idle') {
      els.nextCoinCountdown.textContent = '开工后 01:00 落入';
    } else if (state.status === 'paused') {
      els.nextCoinCountdown.textContent = `暂停中 · ${clockText(untilNextCoin)}`;
    } else {
      els.nextCoinCountdown.textContent = `下一枚 ${clockText(untilNextCoin)}`;
    }
  }

  function completeSession() {
    state.elapsedMs = (state.targetAmount / state.hourlyRate) * MS_PER_HOUR;
    state.startedAtMs = null;
    state.status = 'done';
    persist();
    setMessage('这一罐金币攒满啦，今天辛苦了！可以安心下班。', 'success');
  }

  function updateJar(percent) {
    const height = JAR_FILL_HEIGHT * percent / 100;
    const top = JAR_BOTTOM - height;
    els.jarLiquid.setAttribute('y', String(top));
    els.jarLiquid.setAttribute('height', String(height));
  }

  function setView(view) {
    document.body.dataset.view = view;
  }

  function render() {
    const elapsed = currentElapsed();
    const rawEarned = state.status === 'done' ? state.targetAmount : state.hourlyRate * elapsed / MS_PER_HOUR;
    const earned = Math.min(state.targetAmount, Math.max(0, rawEarned));
    const percent = state.targetAmount > 0 ? Math.min(100, Math.max(0, earned / state.targetAmount * 100)) : 0;
    const remaining = Math.max(0, state.targetAmount - earned);
    const nearFull = state.status === 'running' && percent >= 80;

    if (state.status === 'running' && rawEarned >= state.targetAmount) {
      completeSession();
      return render();
    }

    document.body.dataset.status = state.status;
    document.body.classList.toggle('is-near-full', nearFull);
    els.earned.textContent = money(earned);
    els.goal.textContent = money(state.targetAmount);
    els.remaining.textContent = money(remaining);
    els.percent.textContent = `${Math.floor(percent)}%`;
    els.progress.style.width = `${percent}%`;
    els.progressTrack.setAttribute('aria-valuenow', String(Math.floor(percent)));
    updateJar(percent);
    syncCoinLedger(elapsed);
    els.elapsed.textContent = duration(elapsed);
    els.perMinute.textContent = money(state.hourlyRate / 60);
    els.remainingTime.textContent = state.status === 'done' ? '已装满' : shortDuration(remaining / state.hourlyRate * MS_PER_HOUR);
    // Only sync inputs from state when the user is not editing them;
    // otherwise typing (especially '.' and intermediate states) gets clobbered.
    if (document.activeElement !== els.rate) els.rate.value = String(state.hourlyRate);
    if (document.activeElement !== els.target) els.target.value = String(state.targetAmount);

    const statusContent = {
      idle: ['准备开工', '设置时薪和目标，保存后金币罐就会在桌面陪你工作。'],
      running: nearFull
        ? ['快装满了', '金币罐快满啦，最后几分钟冲刺！']
        : ['正在攒钱', '每分钟一枚薪资金币，落入罐中后会留下来。'],
      paused: ['暂停休息', '先歇一会儿，下一枚薪资金币等你回来。'],
      done: ['今天下班', '金币装满啦！今天的努力已经好好收下。'],
    };
    const [label, message] = statusContent[state.status];
    els.statusLabel.textContent = label;
    els.petMessage.textContent = message;
    els.timeNote.textContent = state.status === 'running' ? '正在计时' : state.status === 'paused' ? '已暂停' : state.status === 'done' ? '本罐已完成' : '准备计时';

    const locked = state.status === 'running' || state.status === 'paused' || state.status === 'done';
    els.rate.disabled = locked;
    els.target.disabled = locked;
    els.settingsHint.textContent = locked ? '重置后可调整设置' : '可以随时调整目标';

    els.mainButton.disabled = false;
    if (document.body.dataset.view === 'settings' && state.status !== 'idle') {
      els.mainButtonText.textContent = '保存完成，返回桌宠';
      els.mainButtonIcon.innerHTML = '<path d="m7.2 4.8 8 5.2-8 5.2V4.8Z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/>';
    } else if (state.status === 'running') {
      els.mainButtonText.textContent = '暂停一下';
      els.mainButtonIcon.innerHTML = '<path d="M6 4.8h3.1v10.4H6zm4.9 0H14v10.4h-3.1z" fill="currentColor"/>';
    } else if (state.status === 'paused') {
      els.mainButtonText.textContent = '继续攒钱';
      els.mainButtonIcon.innerHTML = '<path d="m7.2 4.8 8 5.2-8 5.2V4.8Z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/>';
    } else if (state.status === 'done') {
      els.mainButtonText.textContent = '金币已装满，下班啦';
      els.mainButtonIcon.innerHTML = '<path d="m4.5 10.3 3.6 3.5 7.5-7.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
    } else {
      els.mainButtonText.textContent = '保存设置并显示桌宠';
      els.mainButtonIcon.innerHTML = '<path d="m7.2 4.8 8 5.2-8 5.2V4.8Z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/>';
    }

    if (state.status === 'running') {
      const second = Math.floor(elapsed / 1000);
      if (second !== lastSavedSecond) {
        persist();
        lastSavedSecond = second;
      }
    }
  }

  function handleInputChange() {
    const values = validateInputs(false, true);
    if (!values.valid) return;
    state.hourlyRate = roundMoneyInput(values.hourlyRate);
    state.targetAmount = roundMoneyInput(values.targetAmount);
    persist();
    setMessage('设置已更新。保存后金币会按分钟一枚落进罐子。');
    // Light-weight render without touching input values (render() already
    // skips the focused field, so intermediate text like '120.' survives).
    render();
  }

  function handleInputCommit(event) {
    // On blur/Enter, normalize display: '120.' -> '120', '.5' -> '0.5', '120.50' -> '120.5'
    const input = event.target;
    const result = numberFrom(input);
    if (!result.error) {
      input.value = String(roundMoneyInput(result.value));
      const values = validateInputs(false);
      if (values.valid) {
        state.hourlyRate = roundMoneyInput(values.hourlyRate);
        state.targetAmount = roundMoneyInput(values.targetAmount);
        persist();
      }
    }
    render();
  }

  function handleMainAction() {
    if (document.body.dataset.view === 'settings' && state.status !== 'idle') {
      setView('widget');
      return;
    }
    if (state.status === 'running') {
      state.elapsedMs = currentElapsed();
      state.startedAtMs = null;
      state.status = 'paused';
      persist();
      setMessage('已暂停。按空格键或点击罐子可继续计时。');
      render();
      return;
    }
    if (state.status === 'paused') {
      state.startedAtMs = Date.now();
      state.status = 'running';
      persist();
      setMessage('回来啦，金币继续一枚一枚落进罐子。');
      render();
      return;
    }
    const values = validateInputs(true);
    if (!values.valid) return;
    state.hourlyRate = roundMoneyInput(values.hourlyRate);
    state.targetAmount = roundMoneyInput(values.targetAmount);
    state.elapsedMs = 0;
    state.startedAtMs = Date.now();
    state.status = 'running';
    lastSavedSecond = -1;
    persist();
    setMessage('设置已保存，桌宠已显示；每分钟一枚金币。按 Esc 或双击罐子返回设置。', 'success');
    setView('widget');
    render();
  }

  function resetSession() {
    const values = validateInputs(false);
    setFieldError(els.rateField, els.rateError, '');
    setFieldError(els.targetField, els.targetError, '');
    state = {
      ...defaults,
      hourlyRate: values.valid ? values.hourlyRate : defaults.hourlyRate,
      targetAmount: values.valid ? values.targetAmount : defaults.targetAmount,
    };
    setView('settings');
    lastSavedSecond = -1;
    persist();
    setMessage('本次计时已重置。检查或调整好设置后，随时可以重新开始。');
    render();
    els.mainButton.focus();
  }

  els.rate.addEventListener('input', handleInputChange);
  els.target.addEventListener('input', handleInputChange);
  els.rate.addEventListener('blur', handleInputCommit);
  els.target.addEventListener('blur', handleInputCommit);
  [els.rate, els.target].forEach((input) => {
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); input.blur(); }
    });
  });
  els.mainButton.addEventListener('click', handleMainAction);
  els.resetButton.addEventListener('click', resetSession);
  els.petStage.addEventListener('dblclick', () => {
    if (document.body.dataset.view === 'widget') setView('settings');
  });
  window.addEventListener('keydown', (event) => {
    if (document.body.dataset.view !== 'widget') return;
    if (event.key === 'Escape') {
      setView('settings');
      return;
    }
    if (event.code === 'Space' && (state.status === 'running' || state.status === 'paused')) {
      event.preventDefault();
      handleMainAction();
    }
  });
  window.addEventListener('pagehide', persist);

  if (state.status === 'running' && state.hourlyRate * currentElapsed() / MS_PER_HOUR >= state.targetAmount) {
    completeSession();
  }
  render();
  window.setInterval(render, 250);
})();
