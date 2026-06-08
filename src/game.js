(() => {
  "use strict";

  const WORLD = { width: 1200, height: 720 };
  const STORAGE_BEST = "pitStopPanicBestScore";
  const STORAGE_BADGES = "pitStopPanicBadges";

  const BAY_LAYOUT = [
    { x: 198, y: 298, w: 248, h: 328 },
    { x: 476, y: 298, w: 248, h: 328 },
    { x: 754, y: 298, w: 248, h: 328 },
  ];

  const CAR_TYPES = [
    {
      key: "compact",
      label: "Compact",
      color: "#f2b705",
      accent: "#171819",
      value: 150,
      patience: 26,
      serviceScale: 0.92,
      window: 10,
      weight: 42,
    },
    {
      key: "taxi",
      label: "Taxi",
      color: "#f7d84a",
      accent: "#222222",
      value: 190,
      patience: 21,
      serviceScale: 0.98,
      window: 9,
      weight: 24,
    },
    {
      key: "van",
      label: "Work Van",
      color: "#f4f7f8",
      accent: "#087f72",
      value: 235,
      patience: 31,
      serviceScale: 1.22,
      window: 11,
      weight: 18,
    },
    {
      key: "sport",
      label: "Track Day",
      color: "#d84242",
      accent: "#ffffff",
      value: 310,
      patience: 19,
      serviceScale: 1.05,
      window: 7,
      weight: 10,
    },
    {
      key: "vip",
      label: "Gold Card",
      color: "#c5921d",
      accent: "#ffffff",
      value: 440,
      patience: 24,
      serviceScale: 1.12,
      window: 8,
      weight: 6,
    },
  ];

  const UPGRADES = [
    {
      key: "wrench",
      name: "Air Wrench",
      copy: "Drain and filter work runs faster.",
    },
    {
      key: "funnel",
      name: "Smart Funnel",
      copy: "Oil target gets wider and fill control improves.",
    },
    {
      key: "foreman",
      name: "Pit Captain",
      copy: "Customers lose patience more slowly.",
    },
  ];

  const STEP_LABELS = {
    drain: "Drain",
    filter: "Filter",
    fill: "Fill",
    check: "Check",
    clean: "Clean",
  };

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const els = {
    time: document.getElementById("timeMetric"),
    score: document.getElementById("scoreMetric"),
    cars: document.getElementById("carsMetric"),
    streak: document.getElementById("streakMetric"),
    rep: document.getElementById("repMetric"),
    best: document.getElementById("bestMetric"),
    startOverlay: document.getElementById("startOverlay"),
    endOverlay: document.getElementById("endOverlay"),
    startButton: document.getElementById("startButton"),
    restartButton: document.getElementById("restartButton"),
    playPauseButton: document.getElementById("playPauseButton"),
    playPauseIcon: document.getElementById("playPauseIcon"),
    playPauseText: document.getElementById("playPauseText"),
    durationTabs: Array.from(document.querySelectorAll(".duration-tab")),
    bayTabs: Array.from(document.querySelectorAll(".bay-tab")),
    toolButtons: Array.from(document.querySelectorAll(".tool-button")),
    upgradeDrawer: document.getElementById("upgradeDrawer"),
    upgradeMilestone: document.getElementById("upgradeMilestone"),
    upgradeOptions: document.getElementById("upgradeOptions"),
    selectedBayLabel: document.getElementById("selectedBayLabel"),
    bayReadout: document.getElementById("bayReadout"),
    eventLog: document.getElementById("eventLog"),
    multiplierLabel: document.getElementById("multiplierLabel"),
    endEyebrow: document.getElementById("endEyebrow"),
    endTitle: document.getElementById("endTitle"),
    finalScore: document.getElementById("finalScore"),
    finalCars: document.getElementById("finalCars"),
    finalStreak: document.getElementById("finalStreak"),
    finalBadge: document.getElementById("finalBadge"),
    finalLine: document.getElementById("finalLine"),
  };

  let selectedDuration = 75;
  let lastFrame = 0;
  let audioCtx = null;

  let state = createState(selectedDuration);

  function createState(duration) {
    return {
      status: "ready",
      duration,
      timeLeft: duration,
      score: 0,
      completed: 0,
      streak: 0,
      bestStreak: 0,
      perfectStreak: 0,
      reputation: 100,
      selectedBay: 0,
      queue: [],
      bays: BAY_LAYOUT.map((bay, index) => ({
        ...bay,
        index,
        car: null,
        task: null,
        spill: 0,
        shake: 0,
      })),
      nextCarId: 1,
      spawnTimer: 0,
      fillHeld: false,
      fillSource: null,
      upgrades: { wrench: 0, funnel: 0, foreman: 0 },
      offeredMilestones: new Set(),
      offerActive: false,
      log: [],
      effects: [],
      particles: [],
      bestScore: readNumber(STORAGE_BEST),
      badges: readBadges(),
      runBadge: "Rookie",
      endReason: "Shift complete",
    };
  }

  function readNumber(key) {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) ? value : 0;
  }

  function readBadges() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_BADGES) || "[]");
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function writeBadges() {
    localStorage.setItem(STORAGE_BADGES, JSON.stringify(Array.from(state.badges)));
  }

  function startGame(duration = selectedDuration) {
    ensureAudio();
    state = createState(duration);
    state.status = "running";
    state.log = [];
    logEvent("Shift started.");
    for (let i = 0; i < 6; i += 1) {
      spawnCar();
    }
    assignCarsToBays();
    hideOverlay(els.startOverlay);
    hideOverlay(els.endOverlay);
    updateControls();
    playTone(480, 0.08, "triangle", 0.05);
  }

  function togglePause() {
    if (state.status === "ready" || state.status === "over") {
      startGame(selectedDuration);
      return;
    }

    if (state.status === "running") {
      state.status = "paused";
      state.fillHeld = false;
      logEvent("Shift paused.");
    } else if (state.status === "paused") {
      state.status = "running";
      logEvent("Back on the clock.");
    }
    updateControls();
  }

  function endGame(reason) {
    if (state.status === "over") return;
    state.status = "over";
    state.fillHeld = false;
    state.endReason = reason || "Shift complete";

    const previousBest = state.bestScore;
    if (state.score > previousBest) {
      state.bestScore = state.score;
      localStorage.setItem(STORAGE_BEST, String(state.score));
      awardBadge("Record Run");
    }

    state.runBadge = getRunBadge();
    if (state.completed >= 10) awardBadge("Double Digits");
    if (state.completed >= 20) awardBadge("Oil Baron");
    if (state.bestStreak >= 8) awardBadge("Streak Machine");
    if (state.reputation >= 95 && state.completed >= 12) awardBadge("Spotless Shop");
    writeBadges();

    els.endEyebrow.textContent = state.endReason;
    els.endTitle.textContent = state.score > previousBest ? "New shop record" : "Shift complete";
    els.finalScore.textContent = formatNumber(state.score);
    els.finalCars.textContent = String(state.completed);
    els.finalStreak.textContent = String(state.bestStreak);
    els.finalBadge.textContent = state.runBadge;
    els.finalLine.textContent = getFinalLine(previousBest);
    showOverlay(els.endOverlay);
    updateControls();
    playTone(220, 0.11, "sawtooth", 0.04);
    setTimeout(() => playTone(330, 0.13, "triangle", 0.04), 110);
  }

  function getFinalLine(previousBest) {
    const badgeCount = state.badges.size;
    if (state.score > previousBest) {
      return `Best score saved. ${badgeCount} badge${badgeCount === 1 ? "" : "s"} earned overall.`;
    }
    if (state.completed === 0) return "The shop is ready for a cleaner run.";
    if (state.reputation < 50) return "Fast hands, rough reviews. Keep spills and bailouts down.";
    return `${badgeCount} badge${badgeCount === 1 ? "" : "s"} earned overall.`;
  }

  function getRunBadge() {
    const rate = state.completed / Math.max(1, state.duration / 60);
    if (state.reputation <= 0) return "Closed Shop";
    if (rate >= 22 && state.reputation >= 85) return "Legend";
    if (rate >= 16 && state.reputation >= 75) return "Pro Tech";
    if (rate >= 11) return "Grease Ace";
    if (state.completed >= 5) return "Solid Shift";
    return "Rookie";
  }

  function awardBadge(name) {
    state.badges.add(name);
  }

  function spawnDelay() {
    const elapsedRatio = 1 - state.timeLeft / state.duration;
    const base = 2.8 - elapsedRatio * 1.35;
    return Math.max(0.86, base + randomBetween(-0.35, 0.3));
  }

  function spawnCar(forceVip = false) {
    if (state.queue.length >= 7) return;
    const type = forceVip ? CAR_TYPES.find((car) => car.key === "vip") : pickCarType();
    const elapsedRatio = 1 - state.timeLeft / state.duration;
    const patienceTuning = 1 - elapsedRatio * 0.18 + state.upgrades.foreman * 0.045;
    const car = {
      id: state.nextCarId,
      type: type.key,
      label: type.label,
      color: type.color,
      accent: type.accent,
      value: type.value,
      maxPatience: Math.max(13, type.patience * patienceTuning),
      patience: Math.max(13, type.patience * patienceTuning),
      serviceScale: Math.max(0.74, type.serviceScale + elapsedRatio * 0.12),
      window: type.window,
      step: "drain",
      fill: 0,
      mistakes: 0,
      perfectEligible: true,
      queueBob: Math.random() * Math.PI * 2,
    };
    state.nextCarId += 1;
    state.queue.push(car);
  }

  function pickCarType() {
    const elapsedRatio = 1 - state.timeLeft / state.duration;
    const weighted = CAR_TYPES.map((type) => {
      let weight = type.weight;
      if (type.key === "sport" || type.key === "vip") weight += elapsedRatio * 14;
      if (type.key === "compact") weight -= elapsedRatio * 12;
      return { type, weight: Math.max(2, weight) };
    });
    const total = weighted.reduce((sum, item) => sum + item.weight, 0);
    let roll = Math.random() * total;
    for (const item of weighted) {
      roll -= item.weight;
      if (roll <= 0) return item.type;
    }
    return CAR_TYPES[0];
  }

  function assignCarsToBays() {
    for (const bay of state.bays) {
      if (!bay.car && state.queue.length > 0) {
        bay.car = state.queue.shift();
        bay.car.step = "drain";
        bay.car.fill = 0;
        bay.task = null;
        bay.spill = Math.max(0, bay.spill - 0.35);
        popText(bay.x + bay.w / 2, bay.y + 52, "New ride", "#087f72");
      }
    }
  }

  function tick(timestamp) {
    if (!lastFrame) lastFrame = timestamp;
    const dt = Math.min(0.05, (timestamp - lastFrame) / 1000);
    lastFrame = timestamp;

    if (state.status === "running") {
      update(dt);
    }

    draw();
    requestAnimationFrame(tick);
  }

  function update(dt) {
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    state.spawnTimer -= dt;

    if (state.spawnTimer <= 0) {
      const elapsed = state.duration - state.timeLeft;
      const forceVip = elapsed > 10 && Math.floor(elapsed) % 24 === 0;
      spawnCar(forceVip);
      state.spawnTimer = spawnDelay();
    }

    updateTasks(dt);
    updateFill(dt);
    updatePatience(dt);
    updateEffects(dt);
    assignCarsToBays();
    updateControls();

    if (state.timeLeft <= 0) {
      endGame("Shift complete");
    } else if (state.reputation <= 0) {
      state.reputation = 0;
      endGame("Garage closed");
    }
  }

  function updateTasks(dt) {
    const speedBoost = state.perfectStreak >= 3 ? 1.08 : 1;
    for (const bay of state.bays) {
      if (bay.shake > 0) bay.shake = Math.max(0, bay.shake - dt * 5);
      if (!bay.task) continue;
      bay.task.elapsed += dt * speedBoost;
      if (bay.task.elapsed >= bay.task.duration) {
        const action = bay.task.action;
        bay.task = null;
        finishAction(bay, action);
      }
    }
  }

  function updateFill(dt) {
    if (!state.fillHeld || state.status !== "running") return;
    if (!applyFillToSelectedBay(dt)) {
      state.fillHeld = false;
    }
  }

  function applyFillToSelectedBay(dt) {
    const bay = state.bays[state.selectedBay];
    const car = bay?.car;
    if (!car || bay.task || bay.spill > 0 || car.step !== "fill") {
      return false;
    }

    const fillRate = 54 * (1 + state.upgrades.funnel * 0.05) / Math.max(0.8, car.serviceScale);
    const controlDrag = car.fill > 92 ? 0.84 + state.upgrades.funnel * 0.03 : 1;
    car.fill += fillRate * controlDrag * dt;
    if (car.fill > 128) {
      car.fill = 112;
      bay.spill = 1;
      car.mistakes += 1;
      car.perfectEligible = false;
      state.reputation = Math.max(0, state.reputation - 3);
      state.fillHeld = false;
      bay.shake = 1;
      popText(bay.x + bay.w / 2, bay.y + 96, "Spill", "#d84242");
      logEvent(`Bay ${bay.index + 1}: overfilled and spilled.`);
      playTone(110, 0.1, "sawtooth", 0.035);
    }
    return true;
  }

  function updatePatience(dt) {
    const elapsedRatio = 1 - state.timeLeft / state.duration;
    const pressure = 0.92 + elapsedRatio * 0.44;
    const foreman = Math.max(0.76, 1 - state.upgrades.foreman * 0.07);

    for (let i = state.queue.length - 1; i >= 0; i -= 1) {
      const car = state.queue[i];
      car.patience -= dt * pressure * foreman * 0.72;
      if (car.patience <= 0) {
        state.queue.splice(i, 1);
        loseCustomer(car, null);
      }
    }

    for (const bay of state.bays) {
      if (!bay.car) continue;
      const taskRelief = bay.task ? 0.82 : 1;
      bay.car.patience -= dt * pressure * foreman * taskRelief;
      if (bay.car.patience <= 0) {
        const car = bay.car;
        bay.car = null;
        bay.task = null;
        loseCustomer(car, bay);
      }
    }
  }

  function updateEffects(dt) {
    for (let i = state.effects.length - 1; i >= 0; i -= 1) {
      const effect = state.effects[i];
      effect.life -= dt;
      effect.y += effect.vy * dt;
      if (effect.life <= 0) state.effects.splice(i, 1);
    }

    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const particle = state.particles[i];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 240 * dt;
      if (particle.life <= 0) state.particles.splice(i, 1);
    }
  }

  function useAction(action) {
    if (state.status === "ready" || state.status === "over") {
      startGame(selectedDuration);
      return;
    }
    if (state.status !== "running") return;

    const bay = state.bays[state.selectedBay];
    if (!bay) return;

    if (action === "fill") {
      beginFill("button");
      return;
    }

    if (action === "clean") {
      if (bay.spill > 0) {
        startTask(bay, "clean");
      } else {
        miss(bay, "No spill in this bay.");
      }
      return;
    }

    const car = bay.car;
    if (!car) {
      miss(bay, "Empty bay.");
      return;
    }

    if (bay.spill > 0) {
      miss(bay, "Clean the spill first.");
      return;
    }

    if (action === "check") {
      checkCar(bay);
      return;
    }

    if (action !== car.step) {
      miss(bay, `Needs ${STEP_LABELS[car.step].toLowerCase()} next.`);
      return;
    }

    startTask(bay, action);
  }

  function beginFill(source) {
    if (state.status !== "running") return;
    const bay = state.bays[state.selectedBay];
    const car = bay?.car;
    if (!car || bay.task || bay.spill > 0 || car.step !== "fill") {
      if (bay) miss(bay, car ? "Not ready to fill." : "Empty bay.");
      return;
    }
    state.fillHeld = true;
    state.fillSource = source;
    applyFillToSelectedBay(0.12);
  }

  function stopFill() {
    state.fillHeld = false;
    state.fillSource = null;
  }

  function startTask(bay, action) {
    if (bay.task) return;
    const car = bay.car;
    if (action !== "clean" && !car) return;
    const duration = getActionDuration(action, car);
    bay.task = {
      action,
      duration,
      elapsed: 0,
    };
    playTone(action === "clean" ? 360 : 260 + duration * 90, 0.045, "square", 0.025);
  }

  function finishAction(bay, action) {
    const car = bay.car;
    if (action === "clean") {
      bay.spill = 0;
      popText(bay.x + bay.w / 2, bay.y + 100, "Clean", "#2f8f46");
      logEvent(`Bay ${bay.index + 1}: spill cleared.`);
      playTone(520, 0.06, "triangle", 0.04);
      return;
    }
    if (!car) return;

    if (action === "drain") {
      car.step = "filter";
      popText(bay.x + bay.w / 2, bay.y + 100, "Drained", "#087f72");
    } else if (action === "filter") {
      car.step = "fill";
      car.fill = 0;
      popText(bay.x + bay.w / 2, bay.y + 100, "Filter on", "#087f72");
    }
    playTone(410, 0.055, "triangle", 0.035);
  }

  function getActionDuration(action, car) {
    if (action === "clean") return Math.max(0.48, 0.92 - state.upgrades.foreman * 0.05);
    const serviceScale = car?.serviceScale || 1;
    const wrench = 1 - state.upgrades.wrench * 0.085;
    if (action === "drain") return Math.max(0.55, 1.12 * serviceScale * wrench);
    if (action === "filter") return Math.max(0.5, 1.0 * serviceScale * wrench);
    return 0.5;
  }

  function checkCar(bay) {
    const car = bay.car;
    if (!car) return;
    if (car.step !== "fill") {
      miss(bay, `Needs ${STEP_LABELS[car.step].toLowerCase()} next.`);
      return;
    }

    const window = targetWindow(car);
    const low = 100 - window;
    const high = 100 + window;
    if (car.fill >= low && car.fill <= high) {
      completeCar(bay, Math.abs(100 - car.fill) <= 4 && car.perfectEligible);
    } else if (car.fill < low) {
      car.mistakes += 1;
      car.perfectEligible = false;
      state.reputation = Math.max(0, state.reputation - 1);
      bay.shake = 1;
      popText(bay.x + bay.w / 2, bay.y + 106, "Top off", "#d84242");
      logEvent(`Bay ${bay.index + 1}: checked too early.`);
      playTone(150, 0.07, "sawtooth", 0.032);
    } else {
      bay.spill = 1;
      car.fill = 104;
      car.mistakes += 1;
      car.perfectEligible = false;
      state.reputation = Math.max(0, state.reputation - 2);
      bay.shake = 1;
      popText(bay.x + bay.w / 2, bay.y + 106, "Too much", "#d84242");
      logEvent(`Bay ${bay.index + 1}: overfill caught at check.`);
      playTone(130, 0.08, "sawtooth", 0.035);
    }
  }

  function targetWindow(car) {
    return car.window + state.upgrades.funnel * 1.7;
  }

  function completeCar(bay, perfect) {
    const car = bay.car;
    if (!car) return;
    const patienceBonus = Math.round((car.patience / car.maxPatience) * 70);
    const base = car.value + patienceBonus;
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.perfectStreak = perfect ? state.perfectStreak + 1 : 0;

    const multiplier = getMultiplier();
    const perfectBonus = perfect ? 120 : 0;
    const points = Math.round((base + perfectBonus) * multiplier);
    state.score += points;
    state.completed += 1;
    state.reputation = Math.min(100, state.reputation + (perfect ? 2 : 1));

    popText(bay.x + bay.w / 2, bay.y + 80, `+${points}`, perfect ? "#c5921d" : "#087f72");
    if (perfect) {
      burst(bay.x + bay.w / 2, bay.y + 120, ["#f2b705", "#087f72", "#d84242", "#ffffff"]);
      logEvent(`Perfect ${car.label.toLowerCase()} service for ${points}.`);
      playTone(660, 0.05, "triangle", 0.045);
      setTimeout(() => playTone(880, 0.055, "triangle", 0.035), 60);
    } else {
      logEvent(`${car.label} out the door for ${points}.`);
      playTone(520, 0.06, "triangle", 0.035);
    }

    bay.car = null;
    bay.task = null;
    bay.spill = Math.max(0, bay.spill - 0.4);
    maybeOfferUpgrade();
  }

  function maybeOfferUpgrade() {
    if (state.completed > 0 && state.completed % 5 === 0 && !state.offeredMilestones.has(state.completed)) {
      state.offeredMilestones.add(state.completed);
      showUpgradeOffer(state.completed);
    }
  }

  function showUpgradeOffer(milestone) {
    state.offerActive = true;
    els.upgradeMilestone.textContent = `${milestone} cars`;
    els.upgradeOptions.replaceChildren();
    const ordered = [...UPGRADES].sort((a, b) => state.upgrades[a.key] - state.upgrades[b.key]);
    for (const upgrade of ordered) {
      const level = state.upgrades[upgrade.key] + 1;
      const button = document.createElement("button");
      button.className = "upgrade-button";
      button.type = "button";
      button.innerHTML = `<strong>${upgrade.name} L${level}</strong><span>${upgrade.copy}</span>`;
      button.addEventListener("click", () => {
        state.upgrades[upgrade.key] += 1;
        state.offerActive = false;
        els.upgradeDrawer.hidden = true;
        logEvent(`${upgrade.name} upgraded.`);
        playTone(740, 0.08, "triangle", 0.045);
        updateControls();
      });
      els.upgradeOptions.appendChild(button);
    }
    els.upgradeDrawer.hidden = false;
  }

  function loseCustomer(car, bay) {
    state.streak = 0;
    state.perfectStreak = 0;
    state.score = Math.max(0, state.score - 70);
    state.reputation = Math.max(0, state.reputation - 8);
    if (bay) {
      bay.shake = 1;
      popText(bay.x + bay.w / 2, bay.y + 90, "Bailed", "#d84242");
    }
    logEvent(`${car.label} bailed. Reputation took a hit.`);
    playTone(95, 0.11, "sawtooth", 0.035);
  }

  function miss(bay, message) {
    bay.shake = 1;
    state.score = Math.max(0, state.score - 12);
    state.streak = 0;
    state.perfectStreak = 0;
    if (bay.car) {
      bay.car.patience = Math.max(0, bay.car.patience - 0.6);
      bay.car.perfectEligible = false;
      bay.car.mistakes += 1;
    }
    popText(bay.x + bay.w / 2, bay.y + 112, "Miss", "#d84242");
    logEvent(message);
    playTone(120, 0.055, "sawtooth", 0.03);
  }

  function getMultiplier() {
    return 1 + Math.min(0.85, Math.floor(state.streak / 3) * 0.12);
  }

  function logEvent(text) {
    state.log.unshift(text);
    state.log = state.log.slice(0, 6);
    renderLog();
  }

  function renderLog() {
    els.eventLog.replaceChildren();
    for (const item of state.log) {
      const li = document.createElement("li");
      li.textContent = item;
      els.eventLog.appendChild(li);
    }
  }

  function selectBay(index) {
    state.selectedBay = Math.max(0, Math.min(state.bays.length - 1, index));
    stopFill();
    updateControls();
  }

  function updateControls() {
    els.time.textContent = formatClock(state.timeLeft);
    els.score.textContent = formatNumber(state.score);
    els.cars.textContent = String(state.completed);
    els.streak.textContent = `${state.streak}x`;
    els.rep.textContent = String(Math.round(state.reputation));
    els.best.textContent = formatNumber(Math.max(state.bestScore, state.score));
    els.multiplierLabel.textContent = `${getMultiplier().toFixed(2)}x`;

    const running = state.status === "running";
    const paused = state.status === "paused";
    els.playPauseText.textContent = running ? "Pause" : paused ? "Resume" : "Start";
    els.playPauseIcon.setAttribute("d", running ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5v14l11-7z");

    els.durationTabs.forEach((button) => {
      const duration = Number(button.dataset.duration);
      button.classList.toggle("is-active", duration === selectedDuration);
      button.disabled = state.status === "running" || state.status === "paused";
    });

    els.bayTabs.forEach((button) => {
      const index = Number(button.dataset.bay);
      button.classList.toggle("is-active", index === state.selectedBay);
    });

    const bay = state.bays[state.selectedBay];
    const car = bay?.car;
    els.selectedBayLabel.textContent = `Bay ${state.selectedBay + 1}`;
    els.bayReadout.textContent = describeBay(bay);

    els.toolButtons.forEach((button) => {
      const action = button.dataset.action;
      const active = action === "fill" && state.fillHeld;
      const urgent = action === "clean" && bay?.spill > 0;
      button.classList.toggle("is-active", active);
      button.classList.toggle("is-urgent", urgent);
      button.disabled = state.status === "paused";
    });

    if (!state.offerActive) {
      els.upgradeDrawer.hidden = true;
    }
  }

  function describeBay(bay) {
    if (!bay) return "No bay selected.";
    if (bay.spill > 0) return "Spill blocking work. Clean it before the next step.";
    if (!bay.car) return "Open lift. The queue will roll a car in automatically.";
    const car = bay.car;
    if (bay.task) {
      const pct = Math.round((bay.task.elapsed / bay.task.duration) * 100);
      return `${car.label}: ${STEP_LABELS[bay.task.action]} in progress, ${pct}% done.`;
    }
    if (car.step === "fill") {
      const window = targetWindow(car);
      return `${car.label}: oil at ${Math.round(car.fill)}%. Check between ${Math.round(100 - window)}% and ${Math.round(100 + window)}%.`;
    }
    return `${car.label}: ready for ${STEP_LABELS[car.step].toLowerCase()}.`;
  }

  function draw() {
    const scaleX = canvas.width / WORLD.width;
    const scaleY = canvas.height / WORLD.height;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.clearRect(0, 0, WORLD.width, WORLD.height);

    drawGarage();
    drawQueue();
    drawBays();
    drawParticles();
    drawEffects();

    if (state.status === "paused") {
      drawPauseOverlay();
    }
  }

  function drawGarage() {
    ctx.fillStyle = "#dfe5e7";
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    ctx.fillStyle = "#2c2e31";
    ctx.fillRect(0, 72, WORLD.width, 146);

    ctx.fillStyle = "#f2b705";
    for (let x = 28; x < WORLD.width; x += 86) {
      ctx.fillRect(x, 142, 46, 8);
    }

    ctx.strokeStyle = "rgba(23, 24, 25, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < WORLD.width; x += 48) {
      line(x, 238, x, WORLD.height);
    }
    for (let y = 238; y < WORLD.height; y += 48) {
      line(0, y, WORLD.width, y);
    }

    ctx.fillStyle = "#c8d0d2";
    ctx.fillRect(0, 218, WORLD.width, 20);
    ctx.fillStyle = "#171819";
    ctx.font = "800 28px Inter, system-ui, sans-serif";
    ctx.fillText("QUEUE", 34, 54);
    ctx.fillText("SERVICE FLOOR", 34, 272);

    drawBench();
  }

  function drawBench() {
    ctx.fillStyle = "#8e4f37";
    roundRect(1052, 286, 104, 346, 8, true);
    ctx.fillStyle = "#5b3428";
    roundRect(1066, 310, 76, 42, 6, true);
    roundRect(1066, 368, 76, 42, 6, true);
    roundRect(1066, 426, 76, 42, 6, true);
    ctx.fillStyle = "#f2b705";
    roundRect(1074, 496, 60, 82, 8, true);
    ctx.fillStyle = "#171819";
    ctx.font = "800 18px Inter, system-ui, sans-serif";
    ctx.fillText("OIL", 1085, 546);
  }

  function drawQueue() {
    const startX = 126;
    const gap = 148;
    state.queue.forEach((car, index) => {
      const x = startX + index * gap;
      const y = 145 + Math.sin(performance.now() / 320 + car.queueBob) * 2;
      drawCar(x, y, 120, 58, car, false);
      drawPatienceBar(x - 56, y - 46, 112, 8, car.patience / car.maxPatience);
    });
  }

  function drawBays() {
    for (const bay of state.bays) {
      drawBay(bay);
    }
  }

  function drawBay(bay) {
    const selected = bay.index === state.selectedBay;
    const shake = bay.shake ? Math.sin(performance.now() / 34) * bay.shake * 4 : 0;
    const x = bay.x + shake;
    const y = bay.y;

    ctx.fillStyle = selected ? "#f8fdff" : "#edf2f3";
    ctx.strokeStyle = selected ? "#087f72" : "#aebabe";
    ctx.lineWidth = selected ? 5 : 2;
    roundRect(x, y, bay.w, bay.h, 8, true, true);

    ctx.strokeStyle = "#667075";
    ctx.lineWidth = 8;
    line(x + 58, y + 72, x + 58, y + bay.h - 44);
    line(x + bay.w - 58, y + 72, x + bay.w - 58, y + bay.h - 44);

    ctx.fillStyle = selected ? "#087f72" : "#2c2e31";
    roundRect(x + 16, y + 16, 80, 30, 6, true);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 17px Inter, system-ui, sans-serif";
    ctx.fillText(`BAY ${bay.index + 1}`, x + 27, y + 37);

    if (bay.car) {
      drawCar(x + bay.w / 2, y + 162, 104, 178, bay.car, true);
      drawPatienceBar(x + 118, y + 24, 108, 10, bay.car.patience / bay.car.maxPatience);
      drawStepBadge(bay, x, y);
      if (bay.car.step === "fill") drawFillGauge(bay, x, y);
    } else {
      ctx.fillStyle = "#667075";
      ctx.font = "800 24px Inter, system-ui, sans-serif";
      ctx.fillText("READY", x + 84, y + 180);
    }

    if (bay.task) drawTaskProgress(bay, x, y);
    if (bay.spill > 0) drawSpill(x + bay.w / 2, y + 238, bay.spill);
  }

  function drawStepBadge(bay, x, y) {
    const car = bay.car;
    const step = bay.spill > 0 ? "clean" : car.step;
    const color = step === "clean" ? "#d84242" : step === "fill" ? "#f2b705" : "#087f72";
    ctx.fillStyle = color;
    roundRect(x + 74, y + bay.h - 46, 100, 28, 6, true);
    ctx.fillStyle = step === "fill" ? "#171819" : "#ffffff";
    ctx.font = "800 15px Inter, system-ui, sans-serif";
    ctx.fillText(STEP_LABELS[step].toUpperCase(), x + 92, y + bay.h - 27);
  }

  function drawFillGauge(bay, x, y) {
    const car = bay.car;
    const gx = x + 32;
    const gy = y + 250;
    const gw = bay.w - 64;
    const gh = 16;
    const window = targetWindow(car);
    ctx.fillStyle = "#171819";
    roundRect(gx, gy, gw, gh, 5, true);
    const targetX = gx + ((100 - window) / 130) * gw;
    const targetW = (window * 2 / 130) * gw;
    ctx.fillStyle = "#2f8f46";
    roundRect(targetX, gy, targetW, gh, 5, true);
    ctx.fillStyle = car.fill > 112 ? "#d84242" : "#f2b705";
    roundRect(gx, gy, Math.min(gw, (car.fill / 130) * gw), gh, 5, true);
    ctx.fillStyle = "#171819";
    ctx.font = "800 13px Inter, system-ui, sans-serif";
    ctx.fillText(`${Math.round(car.fill)}%`, gx, gy - 7);
  }

  function drawTaskProgress(bay, x, y) {
    const pct = Math.min(1, bay.task.elapsed / bay.task.duration);
    const px = x + 28;
    const py = y + bay.h - 78;
    const pw = bay.w - 56;
    ctx.fillStyle = "#171819";
    roundRect(px, py, pw, 12, 6, true);
    ctx.fillStyle = bay.task.action === "clean" ? "#d84242" : "#087f72";
    roundRect(px, py, pw * pct, 12, 6, true);
  }

  function drawCar(cx, cy, w, h, car, vertical) {
    ctx.save();
    ctx.translate(cx, cy);
    if (!vertical) {
      ctx.rotate(0);
    }

    const bodyW = w;
    const bodyH = h;
    ctx.fillStyle = "#171819";
    if (vertical) {
      roundRect(-bodyW / 2 - 12, -bodyH / 2 + 26, 18, 44, 6, true);
      roundRect(bodyW / 2 - 6, -bodyH / 2 + 26, 18, 44, 6, true);
      roundRect(-bodyW / 2 - 12, bodyH / 2 - 70, 18, 44, 6, true);
      roundRect(bodyW / 2 - 6, bodyH / 2 - 70, 18, 44, 6, true);
    } else {
      roundRect(-bodyW / 2 + 18, -bodyH / 2 - 10, 34, 16, 6, true);
      roundRect(bodyW / 2 - 52, -bodyH / 2 - 10, 34, 16, 6, true);
      roundRect(-bodyW / 2 + 18, bodyH / 2 - 6, 34, 16, 6, true);
      roundRect(bodyW / 2 - 52, bodyH / 2 - 6, 34, 16, 6, true);
    }

    ctx.fillStyle = car.color;
    roundRect(-bodyW / 2, -bodyH / 2, bodyW, bodyH, 18, true);
    ctx.fillStyle = car.accent;
    if (vertical) {
      roundRect(-bodyW / 2 + 17, -bodyH / 2 + 30, bodyW - 34, 42, 8, true);
      roundRect(-bodyW / 2 + 17, bodyH / 2 - 76, bodyW - 34, 42, 8, true);
      ctx.fillStyle = "#ffffff";
      roundRect(-bodyW / 2 + 20, -bodyH / 2 + 6, 22, 8, 4, true);
      roundRect(bodyW / 2 - 42, -bodyH / 2 + 6, 22, 8, 4, true);
    } else {
      roundRect(-bodyW / 2 + 34, -bodyH / 2 + 10, 28, bodyH - 20, 7, true);
      roundRect(bodyW / 2 - 62, -bodyH / 2 + 10, 28, bodyH - 20, 7, true);
      ctx.fillStyle = "#ffffff";
      roundRect(bodyW / 2 - 12, -bodyH / 2 + 10, 8, 12, 4, true);
      roundRect(bodyW / 2 - 12, bodyH / 2 - 22, 8, 12, 4, true);
    }

    ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
    if (vertical) {
      roundRect(-bodyW / 2 + 26, -bodyH / 2 + 38, bodyW - 52, 12, 6, true);
      roundRect(-bodyW / 2 + 26, bodyH / 2 - 68, bodyW - 52, 12, 6, true);
    } else {
      roundRect(-bodyW / 2 + 40, -bodyH / 2 + 16, 12, bodyH - 32, 6, true);
      roundRect(bodyW / 2 - 52, -bodyH / 2 + 16, 12, bodyH - 32, 6, true);
    }

    ctx.restore();
  }

  function drawPatienceBar(x, y, w, h, pct) {
    const clamped = Math.max(0, Math.min(1, pct));
    ctx.fillStyle = "#171819";
    roundRect(x, y, w, h, h / 2, true);
    ctx.fillStyle = clamped > 0.5 ? "#2f8f46" : clamped > 0.25 ? "#f2b705" : "#d84242";
    roundRect(x, y, w * clamped, h, h / 2, true);
  }

  function drawSpill(cx, cy, size) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = "rgba(23, 24, 25, 0.82)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 38 * size, 18 * size, -0.1, 0, Math.PI * 2);
    ctx.ellipse(-22, 9, 20 * size, 11 * size, 0.35, 0, Math.PI * 2);
    ctx.ellipse(25, -6, 18 * size, 12 * size, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.beginPath();
    ctx.ellipse(-8, -4, 14 * size, 5 * size, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    for (const particle of state.particles) {
      ctx.globalAlpha = Math.max(0, particle.life);
      ctx.fillStyle = particle.color;
      roundRect(particle.x, particle.y, 8, 8, 2, true);
      ctx.globalAlpha = 1;
    }
  }

  function drawEffects() {
    for (const effect of state.effects) {
      ctx.globalAlpha = Math.max(0, Math.min(1, effect.life / effect.maxLife));
      ctx.fillStyle = effect.color;
      ctx.font = "900 26px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(effect.text, effect.x, effect.y);
      ctx.textAlign = "start";
      ctx.globalAlpha = 1;
    }
  }

  function drawPauseOverlay() {
    ctx.fillStyle = "rgba(244, 247, 248, 0.72)";
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    ctx.fillStyle = "#171819";
    ctx.font = "900 72px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PAUSED", WORLD.width / 2, WORLD.height / 2);
    ctx.textAlign = "start";
  }

  function popText(x, y, text, color) {
    state.effects.push({
      x,
      y,
      text,
      color,
      life: 0.82,
      maxLife: 0.82,
      vy: -34,
    });
  }

  function burst(x, y, colors) {
    for (let i = 0; i < 22; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randomBetween(70, 230);
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        color: colors[i % colors.length],
        life: randomBetween(0.45, 0.9),
      });
    }
  }

  function showOverlay(el) {
    el.classList.add("is-visible");
  }

  function hideOverlay(el) {
    el.classList.remove("is-visible");
  }

  function formatClock(seconds) {
    const safe = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(safe / 60);
    const remainder = safe % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  function formatNumber(value) {
    return Math.round(value).toLocaleString("en-US");
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function line(x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function roundRect(x, y, w, h, r, fill = false, stroke = false) {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WORLD.width,
      y: ((event.clientY - rect.top) / rect.height) * WORLD.height,
    };
  }

  function handleCanvasPointer(event) {
    const point = canvasPoint(event);
    for (const bay of state.bays) {
      if (point.x >= bay.x && point.x <= bay.x + bay.w && point.y >= bay.y && point.y <= bay.y + bay.h) {
        selectBay(bay.index);
        if (state.status === "ready") startGame(selectedDuration);
        break;
      }
    }
  }

  function ensureAudio() {
    if (!audioCtx && window.AudioContext) {
      audioCtx = new AudioContext();
    }
  }

  function playTone(freq, duration, type = "sine", gain = 0.03) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const volume = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    volume.gain.setValueAtTime(0.0001, now);
    volume.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(volume);
    volume.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function wireEvents() {
    els.startButton.addEventListener("click", () => startGame(selectedDuration));
    els.restartButton.addEventListener("click", () => startGame(selectedDuration));
    els.playPauseButton.addEventListener("click", togglePause);
    canvas.addEventListener("pointerdown", handleCanvasPointer);
    window.addEventListener("resize", resizeCanvas);

    els.durationTabs.forEach((button) => {
      button.addEventListener("click", () => {
        if (state.status === "running" || state.status === "paused") return;
        selectedDuration = Number(button.dataset.duration);
        state.timeLeft = selectedDuration;
        state.duration = selectedDuration;
        updateControls();
      });
    });

    els.bayTabs.forEach((button) => {
      button.addEventListener("click", () => selectBay(Number(button.dataset.bay)));
    });

    els.toolButtons.forEach((button) => {
      const action = button.dataset.action;
      if (action === "fill") {
        button.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          beginFill("button");
        });
        button.addEventListener("pointerup", stopFill);
        button.addEventListener("pointercancel", stopFill);
        button.addEventListener("pointerleave", stopFill);
      } else {
        button.addEventListener("click", () => useAction(action));
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.repeat && event.key.toLowerCase() !== "o") return;
      const key = event.key.toLowerCase();
      if (key >= "1" && key <= "3") {
        selectBay(Number(key) - 1);
      } else if (key === " " || key === "enter") {
        event.preventDefault();
        togglePause();
      } else if (key === "d") {
        useAction("drain");
      } else if (key === "f") {
        useAction("filter");
      } else if (key === "o") {
        beginFill("keyboard");
      } else if (key === "q") {
        useAction("check");
      } else if (key === "c") {
        useAction("clean");
      }
    });

    document.addEventListener("keyup", (event) => {
      if (event.key.toLowerCase() === "o" && state.fillSource === "keyboard") {
        stopFill();
      }
    });
  }

  resizeCanvas();
  wireEvents();
  renderLog();
  updateControls();
  requestAnimationFrame(tick);
})();
