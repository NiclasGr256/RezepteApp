// Navigation und Dialoge: Das Formular bleibt beim Schließen als Entwurf erhalten.
const menuDialog = document.querySelector('#menu-dialog');
const editorDialog = document.querySelector('#editor-dialog');
const cookingDialog = document.querySelector('#cooking-dialog');
const menuToggle = document.querySelector('#menu-toggle');
const accountDialog = document.querySelector('#account-dialog');
const weekSettingsDialog = document.querySelector('#week-settings-dialog');
const weekSettingsStatus = document.querySelector('#week-settings-status');
const hungerCard = document.querySelector('#hunger-card');
const hungerPhoto = document.querySelector('#hunger-photo');
const hungerPlaceholder = document.querySelector('#hunger-placeholder');
const hungerEmpty = document.querySelector('#hunger-empty');
const hungerTitle = document.querySelector('#hunger-recipe-title');
const hungerLabels = document.querySelector('#hunger-labels');
const hungerPosition = document.querySelector('#hunger-position');
const hungerDetails = document.querySelector('#hunger-details');
const hungerIngredients = document.querySelector('#hunger-ingredients');
const hungerControls = document.querySelector('#hunger-controls');
const hungerUndo = document.querySelector('#hunger-undo');
const hungerFilter = document.querySelector('#hunger-filter');
const hungerFeedback = document.querySelector('#hunger-feedback');
const hungerWeekList = document.querySelector('#hunger-week-list');
const hungerWeekEmpty = document.querySelector('#hunger-week-empty');
const hungerLimitForm = document.querySelector('#hunger-limit-form');
const hungerLimitInput = document.querySelector('#hunger-limit');
const hungerLimitStatus = document.querySelector('#hunger-limit-status');
const hungerProgressBar = document.querySelector('#hunger-progress-bar');
const hungerNewWeek = document.querySelector('#hunger-new-week');
const hungerStorageKey = 'rezeptbuch-hamster-wochenliste-v1';
const shoppingStorageKey = 'rezeptbuch-einkaufsstatus-v1';
const hungerLimitKey = 'rezeptbuch-wochenlimit-v1';
const hungerServingsKey = 'rezeptbuch-wochenportionen-v1';
const pantryStorageKey = 'rezeptbuch-vorrat-v1';
const defaultHungerLimit = 7;
const defaultPantry = ['salz', 'pfeffer', 'wasser'];
const hungerSkipped = new Set();
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let hungerLikes = new Set();
let hungerServings = new Map();
let hungerLimit = defaultHungerLimit;
let pantry = new Set(defaultPantry);
let hungerOrder = [];
let hungerHistory = [];
let shoppingChecks = new Map();
let hungerBusy = false;
let hungerPlanReady = false;
let hungerRecipe = null;
let hungerSwipe = null;
let hungerFilterValue = '';
let hungerFilterSignature = null;
let restoreCookingContent = null;
let activeView = null;
let planLoading = null;

function hungerRecipeKey(recipe) {
  return recipe.id ? 'id:' + recipe.id : 'local:' + JSON.stringify([recipe.title, recipe.ingredients, recipe.instructions]);
}

function shuffledRecipes(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function readLocalJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

async function changeHungerPlan(action, feedback = hungerFeedback) {
  if (hungerBusy || !hungerPlanReady) return false;
  hungerBusy = true;
  try {
    await action();
    return true;
  } catch {
    feedback.textContent = 'Die Änderung konnte nicht gespeichert werden. Bitte versuche es erneut.';
    return false;
  } finally {
    hungerBusy = false;
  }
}

function plannedServings(recipe) {
  return hungerServings.get(hungerRecipeKey(recipe)) ?? (validServings(recipe.servings) ? recipe.servings : null);
}

async function saveHungerLike(recipe, liked) {
  const key = hungerRecipeKey(recipe);
  return changeHungerPlan(async () => {
    const likes = new Set(hungerLikes);
    if (liked) likes.add(key);
    else likes.delete(key);
    if (cloudPlanEnabled) {
      if (liked) await planRequest('weekly_recipes', { method: 'POST', rows: [{ recipe_id: recipe.id }] });
      else await planRequest('weekly_recipes?recipe_id=eq.' + encodeURIComponent(recipe.id), { method: 'DELETE' });
    } else {
      localStorage.setItem(hungerStorageKey, JSON.stringify([...likes]));
    }
    hungerLikes = likes;
    if (!liked) {
      shoppingChecks.delete(key);
      hungerServings.delete(key);
    }
  });
}

async function saveHungerServings(recipe, servings) {
  const key = hungerRecipeKey(recipe);
  return changeHungerPlan(async () => {
    if (cloudPlanEnabled) {
      await planRequest('weekly_recipes?recipe_id=eq.' + encodeURIComponent(recipe.id), { method: 'PATCH', values: { servings } });
    } else {
      const saved = new Map(readLocalJson(hungerServingsKey, []));
      saved.set(key, servings);
      localStorage.setItem(hungerServingsKey, JSON.stringify([...saved]));
    }
    hungerServings.set(key, servings);
  });
}

async function savePantry(updated) {
  return changeHungerPlan(async () => {
    if (cloudPlanEnabled) {
      await planRequest('weekly_plan_settings', { method: 'POST', merge: true,
        rows: [{ recipe_limit: hungerLimit, pantry: [...updated] }] });
    } else {
      localStorage.setItem(pantryStorageKey, JSON.stringify([...updated]));
    }
    pantry = updated;
  }, shoppingStatus);
}

// Lädt den Plan ohne den Zustand anzufassen. applyHungerPlan übernimmt ihn danach.
async function fetchHungerPlan() {
  const saved = readLocalJson(hungerStorageKey, []);
  const localLikes = Array.isArray(saved) ? saved.filter(key => typeof key === 'string') : [];
  if (!cloudPlanEnabled) {
    const savedLimit = Number(localStorage.getItem(hungerLimitKey));
    const likes = new Set(localLikes);
    const savedPantry = readLocalJson(pantryStorageKey, null);
    return {
      limit: Number.isInteger(savedLimit) && savedLimit > 0 ? savedLimit : defaultHungerLimit,
      likes,
      servings: new Map(readLocalJson(hungerServingsKey, []).filter(([key]) => likes.has(key))),
      pantry: new Set(Array.isArray(savedPantry) ? savedPantry : defaultPantry),
      checks: new Map(readLocalJson(shoppingStorageKey, [])
        .filter(([key]) => likes.has(key)).map(([key, lines]) => [key, new Map(lines)]))
    };
  }
  const [rows, checks, settings] = await Promise.all([
    loadPlanRows('weekly_recipes?select=recipe_id,servings&order=added_at.asc,recipe_id.asc'),
    loadPlanRows('shopping_checks?select=recipe_id,line_index,ingredient&order=recipe_id.asc,line_index.asc'),
    planRequest('weekly_plan_settings?select=recipe_limit,pantry')
  ]);
  const limit = settings[0]?.recipe_limit ?? defaultHungerLimit;
  const likes = new Set(rows.map(row => 'id:' + row.recipe_id));
  const servings = new Map(rows.filter(row => validServings(row.servings)).map(row => ['id:' + row.recipe_id, row.servings]));
  // Auswahl aus der Zeit vor der Synchronisierung einmalig übernehmen.
  const pending = new Set(localLikes.filter(key => !likes.has(key)));
  const imports = recipes.filter(recipe => recipe.id && pending.has(hungerRecipeKey(recipe)))
    .slice(0, Math.max(0, limit - likes.size));
  if (imports.length) {
    await planRequest('weekly_recipes', { method: 'POST', rows: imports.map(recipe => ({ recipe_id: recipe.id })) });
    for (const recipe of imports) {
      const key = hungerRecipeKey(recipe);
      pending.delete(key);
      likes.add(key);
    }
  }
  if (pending.size !== localLikes.length) localStorage.setItem(hungerStorageKey, JSON.stringify([...pending]));
  const lines = new Map();
  for (const row of checks) {
    const key = 'id:' + row.recipe_id;
    if (!lines.has(key)) lines.set(key, new Map());
    lines.get(key).set(row.line_index, row.ingredient);
  }
  return { limit, likes, servings, checks: lines, pantry: new Set(settings[0]?.pantry ?? defaultPantry) };
}

function applyHungerPlan(plan) {
  hungerLimit = plan.limit;
  hungerLikes = plan.likes;
  hungerServings = plan.servings;
  shoppingChecks = plan.checks;
  pantry = plan.pantry;
}
function thumbnail(recipe) {
  const thumb = element('span', undefined, 'recipe-thumb');
  thumb.setAttribute('aria-hidden', 'true');
  if (isRecipePhoto(recipe.photo)) {
    const image = element('img');
    image.src = recipe.photo;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => image.remove());
    thumb.append(image);
  }
  return thumb;
}

function updateTabCounts() {
  const weekCount = document.querySelector('#tab-week-count');
  weekCount.hidden = !hungerPlanReady || !hungerLikes.size;
  weekCount.textContent = hungerLikes.size;
  // Hält auch die Zahl offener Einkaufsartikel im Tab aktuell.
  if (hungerPlanReady && typeof renderShoppingList === 'function') renderShoppingList();
}

function renderHungerWeek() {
  hungerWeekList.replaceChildren();
  const count = hungerLikes.size;
  hungerLimitStatus.textContent = hungerPlanReady
    ? (count >= hungerLimit ? `Woche komplett: ${count} von ${hungerLimit} Gerichten` : `${count} von ${hungerLimit} Gerichten ausgewählt`)
    : 'Was kommt diese Woche auf den Tisch?';
  hungerProgressBar.style.width = hungerPlanReady ? `${Math.min(100, count / hungerLimit * 100)}%` : '0';
  const savedRecipes = new Map(recipes.map(recipe => [hungerRecipeKey(recipe), recipe]));

  for (const key of hungerLikes) {
    const recipe = savedRecipes.get(key);
    if (!recipe) continue;

    const item = element('li', undefined, 'week-item');
    const servings = plannedServings(recipe);
    const text = element('div', undefined, 'week-item-text');
    const portions = element('div', undefined, 'week-portions');
    const fewer = element('button', '−', 'secondary');
    const more = element('button', '+', 'secondary');
    const countLabel = element('span', servings ? `${servings} ${servings === 1 ? 'Portion' : 'Portionen'}` : 'Portionen fehlen');
    fewer.type = more.type = 'button';
    fewer.setAttribute('aria-label', `Weniger Portionen für ${recipe.title}`);
    more.setAttribute('aria-label', `Mehr Portionen für ${recipe.title}`);
    fewer.disabled = !servings || servings <= 1;
    more.disabled = !servings || servings >= 1000;
    for (const [button, step] of [[fewer, -1], [more, 1]]) {
      button.addEventListener('click', async () => {
        const updated = plannedServings(recipe) + step;
        if (!validServings(updated) || !await saveHungerServings(recipe, updated)) return;
        renderHungerWeek();
        hungerWeekList.querySelector(`[aria-label="${button.getAttribute('aria-label')}"]`)?.focus();
      });
    }
    portions.append(fewer, countLabel, more);
    text.append(element('span', recipe.title, 'week-item-title'), portions);

    const remove = element('button', '×', 'icon-button secondary week-remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', `${recipe.title} aus der Wochenliste entfernen`);
    remove.addEventListener('click', async () => {
      if (!await saveHungerLike(recipe, false)) return;
      hungerFeedback.textContent = `„${recipe.title}“ wurde aus der Woche entfernt.`;
      renderHungerCard();
      renderHungerWeek();
      (hungerWeekList.querySelector('button') ?? document.querySelector('#hunger-title')).focus?.();
    });
    item.append(thumbnail(recipe), text, remove);
    hungerWeekList.append(item);
  }
  hungerWeekEmpty.hidden = hungerWeekList.childElementCount > 0;
  document.querySelector('#week-shopping-link').hidden = hungerWeekList.childElementCount === 0;
  updateTabCounts();
}

// Nur Labels anbieten, die auch bei mindestens einem Rezept vorkommen.
function renderHungerFilters() {
  const used = [...allowedLabels].filter(label => recipes.some(recipe => getLabels(recipe).includes(label)));
  if (hungerFilterValue && !used.includes(hungerFilterValue)) hungerFilterValue = '';
  const full = hungerPlanReady && hungerLikes.size >= hungerLimit;
  const signature = used.join('|') + '#' + hungerFilterValue + '#' + full;
  if (signature === hungerFilterSignature) return;
  hungerFilterSignature = signature;
  hungerFilter.hidden = used.length === 0 || full;
  hungerFilter.replaceChildren(...['', ...used].map(label => {
    const chip = element('button', label || 'Alle', 'chip');
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(label === hungerFilterValue));
    chip.addEventListener('click', () => {
      hungerFilterValue = label;
      hungerFeedback.textContent = '';
      renderHungerCard();
      hungerFilter.querySelector('[aria-pressed="true"]')?.focus();
    });
    return chip;
  }));
}

function showHungerDetails(show) {
  hungerDetails.hidden = !show;
  hungerCard.classList.toggle('flipped', show);
}

function renderHungerCard() {
  renderHungerFilters();
  const available = new Map(recipes.map(recipe => [hungerRecipeKey(recipe), recipe]));
  hungerOrder = hungerOrder.filter(key => available.has(key));
  const known = new Set(hungerOrder);
  hungerOrder.push(...shuffledRecipes([...available.keys()].filter(key => !known.has(key))));
  const label = hungerFilterValue;
  const matching = hungerOrder.filter(key => !label || getLabels(available.get(key)).includes(label));
  const remaining = matching.filter(key => !hungerLikes.has(key) && !hungerSkipped.has(key));
  const limitReached = hungerLikes.size >= hungerLimit;
  const recipe = hungerPlanReady && !limitReached ? available.get(remaining[0]) : undefined;
  const changed = recipe !== hungerRecipe;
  hungerRecipe = recipe;
  hungerEmpty.hidden = Boolean(recipe) || !hungerPlanReady;
  const skippedLeft = matching.some(key => hungerSkipped.has(key) && !hungerLikes.has(key));
  let title, text;
  if (limitReached) {
    title = 'Woche komplett!';
    text = `Der Hamster ist satt: ${hungerLikes.size} Gerichte sind ausgewählt. Die Zutaten stehen schon auf der Einkaufsliste.`;
  } else if (!recipes.length) {
    title = 'Noch keine Rezepte';
    text = 'Lege unter „Rezepte“ dein erstes Rezept an. Danach kannst du hier wischen.';
  } else if (label && !matching.length) {
    title = 'Nichts gefunden';
    text = `Es gibt noch kein Rezept mit dem Label „${label}“.`;
  } else {
    title = 'Alle Rezepte angeschaut';
    text = label ? `Du bist mit allen Rezepten mit „${label}“ durch.` : 'Du bist mit allen Rezepten durch.';
  }
  document.querySelector('#hunger-empty-title').textContent = title;
  document.querySelector('#hunger-empty-text').textContent = text;
  document.querySelector('#hunger-to-shopping').hidden = hungerLikes.size === 0;
  document.querySelector('#hunger-restart').hidden = limitReached || !skippedLeft;
  document.querySelector('#hunger-filter-reset').hidden = limitReached || !label;
  hungerCard.hidden = !recipe;
  if (!recipe && hungerControls.contains(document.activeElement)) {
    document.querySelector('#hunger-empty-title').focus?.();
  }
  hungerControls.hidden = !recipe;
  hungerUndo.disabled = !hungerHistory.length || !hungerPlanReady;
  if (changed) showHungerDetails(false);

  const photo = recipe?.photo;
  const hasPhoto = isRecipePhoto(photo);
  if (hasPhoto) {
    if (hungerPhoto.getAttribute('src') !== photo) hungerPhoto.src = photo;
  } else {
    hungerPhoto.removeAttribute('src');
  }
  hungerPhoto.hidden = !hasPhoto || (hungerPhoto.complete && hungerPhoto.naturalWidth === 0);
  hungerPlaceholder.hidden = !hungerPhoto.hidden;
  hungerCard.classList.toggle('no-photo', hungerPhoto.hidden);
  hungerTitle.textContent = recipe?.title ?? '';
  hungerLabels.replaceChildren(...(recipe ? getLabels(recipe) : []).map(name => element('span', name, 'recipe-label-badge')));
  hungerIngredients.replaceChildren(...(recipe?.ingredients ?? '').split(/\r?\n/)
    .map(line => line.trim()).filter(Boolean).map(line => element('li', line)));
  hungerPosition.textContent = recipe ? `Noch ${remaining.length} von ${matching.length}` : '';
  // Nächstes Foto schon vorladen, damit die nächste Karte sofort ein Bild hat.
  const next = available.get(remaining[1])?.photo;
  if (isRecipePhoto(next) && !next.startsWith('data:')) new Image().src = next;
}

async function decideHungerCard(liked) {
  if (!hungerRecipe || hungerBusy || !hungerPlanReady) return false;
  const recipe = hungerRecipe;
  const key = hungerRecipeKey(recipe);
  if (liked) {
    if (hungerLikes.size >= hungerLimit) return false;
    if (!await saveHungerLike(recipe, true)) return false;
    hungerFeedback.textContent = `„${recipe.title}“ ist auf deiner Wochenliste.`;
    renderHungerWeek();
  } else {
    hungerSkipped.add(key);
    hungerFeedback.textContent = '';
  }
  hungerHistory.push({ key, liked });
  return true;
}

function setCardOffset(x, animate) {
  hungerCard.classList.toggle('animating', Boolean(animate));
  hungerCard.style.transform = x ? `translateX(${x}px) rotate(${x / 16}deg)` : '';
  const strength = Math.min(1, Math.abs(x) / 90);
  hungerCard.style.setProperty('--like', x > 0 ? strength : 0);
  hungerCard.style.setProperty('--nope', x < 0 ? strength : 0);
}

let hungerSwiping = false;
// Karte fliegt in Wischrichtung hinaus. Danach erscheint die nächste.
async function swipeHungerCard(liked) {
  if (!hungerRecipe || hungerBusy || hungerSwiping || !hungerPlanReady) return;
  if (liked && hungerLikes.size >= hungerLimit) {
    setCardOffset(0, true);
    hungerFeedback.textContent = 'Deine Wochenliste ist voll. Entferne ein Gericht oder passe das Limit an.';
    return;
  }
  hungerSwiping = true;
  const distance = (liked ? 1 : -1) * Math.max(window.innerWidth, 500);
  const flight = reduceMotion.matches ? Promise.resolve() : new Promise(resolve => setTimeout(resolve, 220));
  if (!reduceMotion.matches) setCardOffset(distance, true);
  const [decided] = await Promise.all([decideHungerCard(liked), flight]);
  setCardOffset(0, false);
  renderHungerCard();
  if (decided && !reduceMotion.matches && !hungerCard.hidden) {
    hungerCard.classList.remove('arriving');
    void hungerCard.offsetWidth;
    hungerCard.classList.add('arriving');
  }
  hungerSwiping = false;
}

async function undoHungerDecision() {
  const last = hungerHistory.at(-1);
  if (!last || hungerBusy || hungerSwiping) return;
  if (last.liked) {
    const recipe = recipes.find(item => hungerRecipeKey(item) === last.key);
    if (recipe && !await saveHungerLike(recipe, false)) return;
    renderHungerWeek();
  } else {
    hungerSkipped.delete(last.key);
  }
  hungerHistory.pop();
  hungerOrder = [last.key, ...hungerOrder.filter(key => key !== last.key)];
  hungerFeedback.textContent = 'Letzte Entscheidung rückgängig gemacht.';
  renderHungerCard();
}

async function startNewWeek() {
  if (!window.confirm('Neue Woche starten? Die Wochenliste, abgehakte Zutaten und erledigte eigene Artikel werden geleert.')) return;
  const saved = await changeHungerPlan(async () => {
    if (cloudPlanEnabled) {
      await planRequest('weekly_recipes?recipe_id=not.is.null', { method: 'DELETE' });
      await planRequest('shopping_items?checked=is.true', { method: 'DELETE' });
    } else {
      localStorage.setItem(hungerStorageKey, '[]');
      localStorage.setItem(shoppingStorageKey, '[]');
      localStorage.setItem(hungerServingsKey, '[]');
      localStorage.setItem(customShoppingKey, JSON.stringify(customShoppingItems.filter(item => !item.checked)));
    }
    hungerLikes = new Set();
    hungerServings = new Map();
    shoppingChecks = new Map();
    customShoppingItems = customShoppingItems.filter(item => !item.checked);
  }, weekSettingsStatus);
  if (!saved) return;
  hungerSkipped.clear();
  hungerHistory = [];
  hungerOrder = [];
  hungerFeedback.textContent = 'Neue Woche! Wisch los und such dir Gerichte aus.';
  weekSettingsStatus.textContent = '';
  renderHungerCard();
  renderHungerWeek();
}

// Plan und eigene Artikel gemeinsam laden. Mehrfaches Antippen der Tabs lädt nur einmal.
function refreshPlan() {
  planLoading ??= (async () => {
    const firstLoad = !hungerPlanReady;
    while (hungerBusy) await new Promise(resolve => setTimeout(resolve, 50));
    hungerBusy = true;
    try {
      const [plan, items] = await Promise.all([fetchHungerPlan(), fetchCustomShoppingItems()]);
      applyHungerPlan(plan);
      customShoppingItems = items;
      hungerPlanReady = true;
      hungerLimitInput.value = hungerLimit;
      return true;
    } catch {
      if (firstLoad) hungerPlanReady = false;
      return false;
    } finally {
      hungerBusy = false;
      planLoading = null;
    }
  })();
  return planLoading;
}

async function enterWeekView() {
  if (!hungerPlanReady) hungerFeedback.textContent = 'Wochenliste wird geladen …';
  renderHungerCard();
  renderHungerWeek();
  const loaded = await refreshPlan();
  if (activeView !== 'week') return;
  if (!loaded) hungerFeedback.textContent = 'Wochenliste konnte nicht geladen werden. Tippe nochmal auf „Woche“, um es erneut zu versuchen.';
  else if (hungerFeedback.textContent === 'Wochenliste wird geladen …') hungerFeedback.textContent = '';
  renderHungerCard();
  renderHungerWeek();
}

document.querySelector('#hunger-restart').addEventListener('click', () => {
  hungerSkipped.clear();
  hungerHistory = hungerHistory.filter(entry => entry.liked);
  hungerFeedback.textContent = '';
  renderHungerCard();
});
document.querySelector('#hunger-filter-reset').addEventListener('click', () => {
  hungerFilterValue = '';
  renderHungerCard();
});

function openWeekSettings() {
  if (menuDialog.open) menuDialog.close();
  hungerLimitInput.value = hungerLimit;
  weekSettingsStatus.textContent = hungerPlanReady ? '' : 'Wochenplan wird geladen …';
  weekSettingsDialog.showModal();
  if (!hungerPlanReady) refreshPlan().then(loaded => {
    weekSettingsStatus.textContent = loaded ? '' : 'Wochenplan konnte nicht geladen werden.';
    hungerLimitInput.value = hungerLimit;
  });
}
document.querySelector('#week-settings').addEventListener('click', openWeekSettings);
document.querySelector('#show-week-settings').addEventListener('click', openWeekSettings);
hungerLimitForm.querySelectorAll('[data-step]').forEach(button => {
  button.addEventListener('click', () => {
    const value = (hungerLimitInput.valueAsNumber || hungerLimit) + Number(button.dataset.step);
    hungerLimitInput.value = Math.min(50, Math.max(1, value));
  });
});

hungerLimitForm.addEventListener('submit', async event => {
  event.preventDefault();
  const limit = hungerLimitInput.valueAsNumber;
  if (!hungerLimitInput.checkValidity() || !Number.isInteger(limit)) {
    weekSettingsStatus.textContent = 'Bitte eine ganze Zahl von 1 bis 50 eingeben.';
    return;
  }
  const saved = await changeHungerPlan(async () => {
    if (cloudPlanEnabled) {
      await planRequest('weekly_plan_settings', { method: 'POST', merge: true, rows: [{ recipe_limit: limit }] });
    } else {
      localStorage.setItem(hungerLimitKey, String(limit));
    }
    hungerLimit = limit;
  }, weekSettingsStatus);
  if (!saved) return;
  weekSettingsStatus.textContent = `Gespeichert: ${limit} Gerichte pro Woche.`;
  renderHungerCard();
  renderHungerWeek();
});
document.addEventListener('recipes-rendered', () => {
  if (activeView !== 'week') return;
  renderHungerCard();
  renderHungerWeek();
});
hungerPhoto.addEventListener('error', () => {
  hungerPhoto.hidden = true;
  hungerPlaceholder.hidden = false;
  hungerCard.classList.add('no-photo');
});
hungerPhoto.addEventListener('load', () => {
  hungerPhoto.hidden = false;
  hungerPlaceholder.hidden = true;
  hungerCard.classList.remove('no-photo');
});
hungerNewWeek.addEventListener('click', async () => {
  await startNewWeek();
  if (!hungerLikes.size) weekSettingsDialog.close();
});
hungerUndo.addEventListener('click', undoHungerDecision);
document.querySelector('#hunger-previous').addEventListener('click', () => swipeHungerCard(false));
document.querySelector('#hunger-next').addEventListener('click', () => swipeHungerCard(true));
document.addEventListener('keydown', event => {
  if (activeView !== 'week' || document.querySelector('dialog[open]')) return;
  if (event.target.closest('input, select, textarea, [contenteditable]')) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  swipeHungerCard(event.key === 'ArrowRight');
});
hungerCard.tabIndex = 0;
hungerCard.setAttribute('aria-describedby', 'hunger-position');
hungerCard.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  showHungerDetails(hungerDetails.hidden);
});
hungerCard.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || !hungerRecipe || hungerSwiping) return;
  hungerSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  hungerCard.setPointerCapture(event.pointerId);
  setCardOffset(0, false);
});
hungerCard.addEventListener('pointermove', event => {
  if (hungerSwipe?.id !== event.pointerId) return;
  setCardOffset(event.clientX - hungerSwipe.x, false);
});
hungerCard.addEventListener('pointerup', event => {
  if (hungerSwipe?.id !== event.pointerId) return;
  const x = event.clientX - hungerSwipe.x;
  const y = event.clientY - hungerSwipe.y;
  hungerSwipe = null;
  if (Math.abs(x) >= 70 && Math.abs(x) > Math.abs(y) * 1.25) swipeHungerCard(x > 0);
  else {
    setCardOffset(0, true);
    // Kurzes Antippen dreht die Karte und zeigt die Zutaten.
    if (Math.abs(x) < 8 && Math.abs(y) < 8) showHungerDetails(hungerDetails.hidden);
  }
});
hungerCard.addEventListener('lostpointercapture', event => {
  if (hungerSwipe?.id !== event.pointerId) return;
  hungerSwipe = null;
  setCardOffset(0, true);
});

// Drei Hauptansichten über die Leiste unten. Der Hash hält die Ansicht beim Neuladen.
const views = { week: '#view-week', shopping: '#view-shopping', recipes: '#view-recipes' };
const viewHashes = { '#woche': 'week', '#einkauf': 'shopping', '#rezepte': 'recipes' };
const lastViewKey = 'rezeptbuch-ansicht-v1';

function showView(name) {
  if (!views[name]) name = 'week';
  const changed = name !== activeView;
  activeView = name;
  for (const [key, selector] of Object.entries(views)) document.querySelector(selector).hidden = key !== name;
  document.querySelectorAll('.tab-bar .tab').forEach(tab => {
    if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  document.querySelector('#new-recipe').hidden = name !== 'recipes';
  try { localStorage.setItem(lastViewKey, name); } catch { /* privater Modus */ }
  if (changed) window.scrollTo(0, 0);
  if (name === 'week') enterWeekView();
  document.dispatchEvent(new CustomEvent('view-shown', { detail: name }));
}

window.addEventListener('hashchange', () => showView(viewHashes[location.hash]));
document.querySelectorAll('.tab-bar .tab').forEach(tab => {
  // Erneutes Antippen des aktiven Tabs lädt neu und springt nach oben.
  tab.addEventListener('click', event => {
    if (location.hash !== tab.getAttribute('href')) return;
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    showView(tab.dataset.view);
  });
});
window.addEventListener('DOMContentLoaded', () => {
  let start = viewHashes[location.hash];
  if (!start) {
    try { start = localStorage.getItem(lastViewKey); } catch { start = null; }
    if (!views[start]) start = 'week';
    history.replaceState(null, '', Object.keys(viewHashes).find(hash => viewHashes[hash] === start));
  }
  showView(start);
});

function openRecipeEditor() {
  if (menuDialog.open) menuDialog.close();
  if (!editorDialog.open) editorDialog.showModal();
}

function closeRecipeEditor() {
  if (editorDialog.open) editorDialog.close();
  document.querySelector(activeView === 'recipes' ? '#new-recipe' : '#menu-toggle').focus();
}


function startNewRecipe() {
  const hasDraft = editingRecipe || currentPhoto || saveButton.disabled ||
    [...labelInputs.values()].some(input => input.checked) ||
    form.elements.servings.value !== form.elements.servings.defaultValue ||
    [form.elements.title, form.elements.ingredients, form.elements.instructions].some(input => input.value.trim());
  if (hasDraft && !window.confirm('Aktuelle Eingaben verwerfen und ein neues Rezept beginnen?')) return;
  resetEditor();
  openRecipeEditor();
  form.elements.title.focus();
}

function openCookingView(title, content, trigger) {
  document.querySelector('#cooking-title').textContent = title;
  const placeholder = document.createComment('Rezeptinhalt in der Kochansicht');
  content.replaceWith(placeholder);
  document.querySelector('#cooking-content').append(content);
  restoreCookingContent = () => {
    placeholder.replaceWith(content);
    if (trigger.isConnected) trigger.focus();
  };
  cookingDialog.showModal();
}

document.querySelector('#new-recipe').addEventListener('click', startNewRecipe);
document.querySelector('#menu-new-recipe').addEventListener('click', startNewRecipe);
document.querySelector('#show-account').addEventListener('click', () => {
  menuDialog.close();
  accountDialog.showModal();
});
menuToggle.addEventListener('click', () => {
  menuDialog.showModal();
  menuToggle.setAttribute('aria-expanded', 'true');
});
menuDialog.addEventListener('close', () => menuToggle.setAttribute('aria-expanded', 'false'));
menuDialog.addEventListener('click', event => {
  if (event.target !== menuDialog) return;
  const bounds = menuDialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) menuDialog.close();
});
document.querySelectorAll('[data-close-dialog]').forEach(button => {
  button.addEventListener('click', () => button.closest('dialog').close());
});
cookingDialog.addEventListener('close', () => {
  restoreCookingContent?.();
  restoreCookingContent = null;
});
cancelEdit.addEventListener('click', closeRecipeEditor);
