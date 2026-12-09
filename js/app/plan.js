// Weekly plan and Surprise Me.
// Private to this file except the names exported as App.plan at the
// bottom. Shared mutable state lives on App.state.
(function () {
// ═══════════════════════════════════════════════════
// WEEKLY PLAN + SURPRISE ME
// ═══════════════════════════════════════════════════
function planDistribution(goals) {
  let dist = { strength: 2, hiit: 1, conditioning: 1, functional: 1, yoga: 1, rest: 1 };
  if (goals.length === 0) return dist;
  const primary = goals[0];
  if (primary === 'strength') dist = { strength: 3, conditioning: 1, functional: 1, yoga: 1, rest: 1 };
  else if (primary === 'cardio-fitness') dist = { hiit: 2, conditioning: 2, strength: 1, yoga: 1, rest: 1 };
  else if (primary === 'weight-loss') dist = { hiit: 2, conditioning: 2, strength: 1, yoga: 1, rest: 1 };
  else if (primary === 'mobility' || primary === 'flexibility') dist = { yoga: 3, functional: 2, strength: 1, rest: 1 };
  else if (primary === 'recovery') dist = { yoga: 2, functional: 1, rest: 4 };
  return dist;
}

function getRecentSessionTypes(days) {
  if (!window.storage || !window.storage.loadSessions) return [];
  const sessions = window.storage.loadSessions();
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString();
  return sessions
    .filter(s => s.date && s.date >= cutoffStr)
    .map(s => s.type)
    .filter(Boolean);
}

function pickTypeForDay(dist, recentTypes, dayIndex) {
  // Build target counts from distribution, excluding rest
  const types = Object.keys(dist).filter(t => t !== 'rest');
  if (types.length === 0) return 'rest';

  // Count how many times each type appears in recent + already-planned days
  const counts = {};
  types.forEach(t => counts[t] = 0);
  recentTypes.forEach(t => { if (counts[t] !== undefined) counts[t]++; });

  // Rest days: if dist.rest > 0, distribute them evenly
  const restDays = dist.rest || 1; // always at least 1 rest day
  const restInterval = Math.max(2, Math.floor(7 / restDays));
  // Place rest on specific day indices (e.g., rest=1 → day 6, rest=2 → days 3,6)
  if ((dayIndex + 1) % restInterval === 0) {
    return 'rest';
  }

  // Find the type most under-represented relative to its target share
  const totalTarget = Object.values(dist).reduce((a, b) => a + b, 0) - (dist.rest || 0);
  let best = types[0];
  let bestDeficit = -Infinity;
  types.forEach(t => {
    const target = (dist[t] || 0) / totalTarget;
    const actual = (counts[t] || 0) / Math.max(1, recentTypes.length + dayIndex);
    const deficit = target - actual;
    if (deficit > bestDeficit) { bestDeficit = deficit; best = t; }
  });

  // Add to recentTypes so subsequent calls this cycle see it
  recentTypes.push(best);
  return best;
}

function generateWeeklyPlan() {
  const plan = [];
  const today = new Date();
  const dist = planDistribution(App.state.userGoals);
  const recentTypes = getRecentSessionTypes(7);
  const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

  // Check completed sessions today for marking
  const sessions = (window.storage && window.storage.loadSessions) ? window.storage.loadSessions() : [];
  const completedDates = new Set(sessions.map(s => s.date ? s.date.slice(0, 10) : null).filter(Boolean));

  for (let i = 0; i < 7; i++) {
    const date = new Date(today);
    date.setDate(today.getDate() + i);
    const dateStr = date.toISOString().slice(0, 10);
    const type = pickTypeForDay(dist, recentTypes, i);
    plan.push({
      date: dateStr,
      dayName: dayNames[date.getDay()],
      type: type,
      duration: 30,
      completed: completedDates.has(dateStr),
      rest: type === 'rest',
    });
  }
  return plan;
}

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

function loadOrGeneratePlan() {
  try {
    const raw = localStorage.getItem('wk_weekly_plan');
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && Array.isArray(saved.plan) && saved.weekStart) {
        const start = new Date(saved.weekStart);
        const now = new Date();
        const daysSince = Math.floor((now - start) / 86400000);
        // Regenerate if stale (>7 days) or if it's a new Monday
        if (daysSince <= 7) {
          // Update completed status from history
          const sessions = (window.storage && window.storage.loadSessions) ? window.storage.loadSessions() : [];
          const completedDates = new Set(sessions.map(s => s.date ? s.date.slice(0, 10) : null).filter(Boolean));
          saved.plan.forEach(d => { d.completed = completedDates.has(d.date); });
          localStorage.setItem('wk_weekly_plan', JSON.stringify(saved));
          App.watch.cloudPush('wk_weekly_plan');
          return saved.plan;
        }
      }
    }
  } catch (e) {}
  // Generate fresh
  const plan = generateWeeklyPlan();
  const payload = { weekStart: todayString(), plan: plan };
  localStorage.setItem('wk_weekly_plan', JSON.stringify(payload));
  App.watch.cloudPush('wk_weekly_plan');
  return plan;
}


function renderPlanCard(plan) {
  if (!plan) plan = loadOrGeneratePlan();
  const btn = document.getElementById('suggested-btn');
  if (!btn) return;

  const today = todayString();
  const todayPlan = plan.find(d => d.date === today);

  if (todayPlan && !todayPlan.rest && !todayPlan.completed) {
    const typeName = todayPlan.type.charAt(0).toUpperCase() + todayPlan.type.slice(1);
    btn.textContent = 'Suggested for you today: ' + typeName + ' ' + todayPlan.duration + 'min';
    btn.style.display = '';
    btn.disabled = false;
  } else if (todayPlan && todayPlan.rest) {
    btn.textContent = 'Today is a rest day';
    btn.style.display = '';
    btn.disabled = true;
  } else {
    btn.style.display = 'none';
  }
}

function applyPlanSuggestion() {
  const plan = loadOrGeneratePlan();
  const today = todayString();
  const todayPlan = plan.find(d => d.date === today);
  if (!todayPlan || todayPlan.rest) return;

  // Pre-fill config
  App.state.config.type = todayPlan.type;
  App.state.config.duration = todayPlan.duration;

  // Update UI pills
  document.querySelectorAll('#type-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === App.state.config.type);
  });
  App.setupUi.toggleYogaUI(App.state.config.type === 'yoga');
  App.equipment.rebuildBuildEquipment();

  document.querySelectorAll('#duration-pills .pill').forEach(p => {
    p.classList.toggle('selected', p.dataset.value === String(App.state.config.duration));
  });
}

function applySuggestionAndGenerate() {
  applyPlanSuggestion();
  App.generatorUi.generateWorkout();
}


function surpriseMe() {
  App.generatorUi.clearGenError();
  // Pool: saved workouts + all templates that match the user's equipment
  const pool = [];
  // Add saved workouts
  App.state.savedWorkouts.forEach(w => pool.push({ source: 'saved', data: w }));
  // Add templates filtered by user's equipment and fitness
  const fitnessLevel = App.state.userProfile.fitness_level || 'untrained';
  const allTemplates = window.templates.TEMPLATES;
  allTemplates.forEach(tpl => {
    if (window.templates.getTemplatesForType(tpl.type, App.state.selectedEquipment, fitnessLevel).find(t => t.id === tpl.id)) {
      pool.push({ source: 'template', data: tpl });
    }
  });
  if (pool.length === 0) {
    // Fallback: just generate a random workout
    App.generatorUi.generateWorkout();
    return;
  }
  // Pick a random one
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick.source === 'saved') {
    App.library.replaySavedWorkout(pick.data.id);
  } else {
    // Apply template
    const tpl = pick.data;
    App.state.config.type = tpl.type;
    App.state.config.duration = tpl.duration_min;
    document.querySelectorAll('#type-pills .pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.value === tpl.type);
    });
    document.querySelectorAll('#duration-pills .pill').forEach(p => {
      p.classList.toggle('selected', String(p.dataset.value) === String(tpl.duration_min));
    });
    App.setupUi.toggleYogaUI(tpl.type === 'yoga');
    if (tpl.type === 'yoga' && tpl.yoga_style) {
      App.state.config.yogaStyle = tpl.yoga_style;
      document.querySelectorAll('#yoga-style-pills .pill').forEach(p => {
        p.classList.toggle('selected', p.dataset.value === tpl.yoga_style);
      });
    }
    App.equipment.rebuildBuildEquipment();
    App.state.activeTemplateName = tpl.name;
    App.state.workout = window.templates.buildWorkoutFromTemplate(tpl);
    if (App.state.workout.length === 0) {
      App.generatorUi.showGenError('Could not build this template — try Generate Workout instead.');
      return;
    }
    App.preview.applyInterSetRest();
    App.setupUi.showScreen('preview');
    App.preview.renderPreview();
  }
}


App.plan = {
  applySuggestionAndGenerate,
  generateWeeklyPlan,
  pickTypeForDay,
  planDistribution,
  renderPlanCard,
  surpriseMe
};
})();
