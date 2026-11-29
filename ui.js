// Navigation und Dialoge: Das Formular bleibt beim Schließen als Entwurf erhalten.
const menuDialog = document.querySelector('#menu-dialog');
const editorDialog = document.querySelector('#editor-dialog');
const cookingDialog = document.querySelector('#cooking-dialog');
const menuToggle = document.querySelector('#menu-toggle');
const accountDialog = document.querySelector('#account-dialog');
const householdDialog = document.querySelector('#household-dialog');
const householdStatus = document.querySelector('#household-status');
const householdLinkField = document.querySelector('#household-link');
const householdJoin = document.querySelector('#household-join');
const householdCode = document.querySelector('#household-code');
const hungerDialog = document.querySelector('#hungry-hamster-dialog');
const hungerCard = document.querySelector('#hunger-card');
const hungerPhoto = document.querySelector('#hunger-photo');
const hungerPlaceholder = document.querySelector('#hunger-placeholder');
const hungerEmpty = document.querySelector('#hunger-empty');
const hungerTitle = document.querySelector('#hunger-recipe-title');
const hungerLabels = document.querySelector('#hunger-labels');
const hungerPosition = document.querySelector('#hunger-position');
const hungerControls = document.querySelector('#hunger-controls');
const hungerUndo = document.querySelector('#hunger-undo');
const hungerFilter = document.querySelector('#hunger-filter');
const hungerFeedback = document.querySelector('#hunger-feedback');
const hungerWeekList = document.querySelector('#hunger-week-list');
const hungerWeekEmpty = document.querySelector('#hunger-week-empty');
const hungerLimitForm = document.querySelector('#hunger-limit-form');
const hungerLimitInput = document.querySelector('#hunger-limit');
const hungerLimitStatus = document.querySelector('#hunger-limit-status');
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
let planRevision = 0;
let restoreCookingContent = null;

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
  planRevision++;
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

async function loadHungerPlan() {
  applyHungerPlan(await fetchHungerPlan());
}

function planSignature() {
  return JSON.stringify([hungerLimit, [...hungerLikes], [...hungerServings], [...pantry],
    [...shoppingChecks].map(([key, lines]) => [key, [...lines]]), customShoppingItems]);
}

// Während Wochenliste oder Einkaufszettel offen sind, kommen Änderungen vom anderen Handy dazu.
async function refreshPlanFromCloud() {
  if (!cloudPlanEnabled || document.hidden || hungerBusy || !hungerPlanReady) return;
  if (!hungerDialog.open && !shoppingDialog.open) return;
  const revision = planRevision;
  try {
    const [plan, items] = await Promise.all([fetchHungerPlan(), fetchCustomShoppingItems()]);
    if (revision !== planRevision || hungerBusy) return;
    const before = planSignature();
    applyHungerPlan(plan);
    customShoppingItems = items;
    if (before === planSignature()) return;
    if (hungerDialog.open) {
      renderHungerCard();
      renderHungerWeek();
    }
    if (shoppingDialog.open) renderShoppingList();
  } catch {
    // Beim nächsten Durchlauf erneut versuchen.
  }
}
setInterval(refreshPlanFromCloud, 8000);
document.addEventListener('visibilitychange', refreshPlanFromCloud);

function renderHungerWeek() {
  hungerWeekList.replaceChildren();
  hungerLimitForm.hidden = !hungerPlanReady;
  hungerLimitStatus.textContent = hungerPlanReady ? `${hungerLikes.size} von ${hungerLimit} Gerichten ausgewählt` : '';
  const savedRecipes = new Map(recipes.map(recipe => [hungerRecipeKey(recipe), recipe]));

  for (const key of hungerLikes) {
    const recipe = savedRecipes.get(key);
    if (!recipe) continue;

    const item = element('li');
    const servings = plannedServings(recipe);
    const portions = element('div', undefined, 'week-portions');
    const fewer = element('button', '−', 'secondary');
    const more = element('button', '+', 'secondary');
    const count = element('span', servings ? `${servings} Port.` : 'Portionen fehlen');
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
    portions.append(fewer, count, more);

    const remove = element('button', 'Entfernen', 'secondary');
    remove.type = 'button';
    remove.setAttribute('aria-label', `${recipe.title} aus der Wochenliste entfernen`);
    remove.addEventListener('click', async () => {
      if (!await saveHungerLike(recipe, false)) return;
      hungerFeedback.textContent = `„${recipe.title}“ wurde aus der Wochenliste entfernt.`;
      renderHungerCard();
      renderHungerWeek();
      (hungerWeekList.querySelector('button') ?? hungerDialog.querySelector('[data-close-dialog]')).focus();
    });
    item.append(element('span', recipe.title), portions, remove);
    hungerWeekList.append(item);
  }
  hungerWeekEmpty.hidden = hungerWeekList.childElementCount > 0;
  hungerNewWeek.hidden = !hungerPlanReady || hungerLikes.size === 0;
}

function renderHungerCard() {
  const available = new Map(recipes.map(recipe => [hungerRecipeKey(recipe), recipe]));
  hungerOrder = hungerOrder.filter(key => available.has(key));
  const known = new Set(hungerOrder);
  hungerOrder.push(...shuffledRecipes([...available.keys()].filter(key => !known.has(key))));
  const label = hungerFilter.value;
  const matching = hungerOrder.filter(key => !label || getLabels(available.get(key)).includes(label));
  const remaining = matching.filter(key => !hungerLikes.has(key) && !hungerSkipped.has(key));
  const limitReached = hungerLikes.size >= hungerLimit;
  const recipe = hungerPlanReady && !limitReached ? available.get(remaining[0]) : undefined;
  hungerRecipe = recipe;
  hungerEmpty.hidden = Boolean(recipe) || !hungerPlanReady;
  if (limitReached) hungerEmpty.textContent = 'Deine Wochenliste ist voll. Entferne ein Gericht oder passe das Limit an.';
  else if (!recipes.length) hungerEmpty.textContent = 'Hier erscheinen deine gespeicherten Rezepte.';
  else if (label && !matching.length) hungerEmpty.textContent = `Es gibt noch kein Rezept mit dem Label „${label}“.`;
  else hungerEmpty.textContent = label ? `Du bist mit allen Rezepten mit „${label}“ durch.` : 'Du bist mit allen Rezepten durch.';
  hungerCard.hidden = !recipe;
  if (!recipe && hungerControls.contains(document.activeElement)) {
    hungerDialog.querySelector('[data-close-dialog]').focus();
  }
  hungerControls.hidden = !recipe;
  hungerUndo.hidden = !hungerHistory.length || !hungerPlanReady;

  const photo = recipe?.photo;
  const hasPhoto = isRecipePhoto(photo);
  if (hasPhoto) {
    if (hungerPhoto.getAttribute('src') !== photo) hungerPhoto.src = photo;
  } else {
    hungerPhoto.removeAttribute('src');
  }
  hungerPhoto.hidden = !hasPhoto || (hungerPhoto.complete && hungerPhoto.naturalWidth === 0);
  hungerPlaceholder.hidden = !hungerPhoto.hidden;
  hungerTitle.textContent = recipe?.title ?? '';
  hungerLabels.replaceChildren(...(recipe ? getLabels(recipe) : []).map(name => element('span', name, 'recipe-label-badge')));
  hungerPosition.textContent = recipe ? `Noch ${remaining.length} von ${matching.length} Rezepten` : '';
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
    hungerFeedback.textContent = `„${recipe.title}“ ist auf eurer Wochenliste.`;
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
  });
  if (!saved) return;
  hungerSkipped.clear();
  hungerHistory = [];
  hungerOrder = [];
  hungerFeedback.textContent = 'Neue Woche! Wisch los und such euch Gerichte aus.';
  renderHungerCard();
  renderHungerWeek();
}

for (const label of allowedLabels) hungerFilter.append(new Option(label, label));
hungerFilter.addEventListener('change', () => {
  hungerFeedback.textContent = '';
  renderHungerCard();
});

document.querySelector('#show-hungry-hamster').addEventListener('click', async () => {
  if (hungerBusy) return;
  menuDialog.close();
  hungerSkipped.clear();
  hungerHistory = [];
  hungerOrder = [];
  hungerPlanReady = false;
  hungerBusy = true;
  hungerFeedback.textContent = 'Wochenliste wird geladen …';
  hungerDialog.showModal();
  renderHungerCard();
  renderHungerWeek();
  try {
    await loadHungerPlan();
    hungerPlanReady = true;
    hungerLimitInput.value = hungerLimit;
    hungerFeedback.textContent = '';
  } catch {
    hungerFeedback.textContent = 'Wochenliste konnte nicht geladen werden. Schließe die Ansicht und öffne sie erneut.';
  } finally {
    hungerBusy = false;
  }
  renderHungerCard();
  renderHungerWeek();
});

hungerLimitForm.addEventListener('submit', async event => {
  event.preventDefault();
  const limit = hungerLimitInput.valueAsNumber;
  if (!hungerLimitInput.checkValidity() || !Number.isInteger(limit)) return;
  const saved = await changeHungerPlan(async () => {
    if (cloudPlanEnabled) {
      await planRequest('weekly_plan_settings', { method: 'POST', merge: true, rows: [{ recipe_limit: limit }] });
    } else {
      localStorage.setItem(hungerLimitKey, String(limit));
    }
    hungerLimit = limit;
  });
  if (!saved) return;
  hungerFeedback.textContent = 'Wochenlimit gespeichert.';
  renderHungerCard();
  renderHungerWeek();
});
document.addEventListener('recipes-rendered', () => {
  if (!hungerDialog.open) return;
  renderHungerCard();
  renderHungerWeek();
});
hungerPhoto.addEventListener('error', () => {
  hungerPhoto.hidden = true;
  hungerPlaceholder.hidden = false;
});
hungerPhoto.addEventListener('load', () => {
  hungerPhoto.hidden = false;
  hungerPlaceholder.hidden = true;
});
hungerNewWeek.addEventListener('click', startNewWeek);
hungerUndo.addEventListener('click', undoHungerDecision);
document.querySelector('#hunger-previous').addEventListener('click', () => swipeHungerCard(false));
document.querySelector('#hunger-next').addEventListener('click', () => swipeHungerCard(true));
hungerDialog.addEventListener('keydown', event => {
  if (event.target.closest('input, select, textarea')) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  swipeHungerCard(event.key === 'ArrowRight');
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
  else setCardOffset(0, true);
});
hungerCard.addEventListener('lostpointercapture', event => {
  if (hungerSwipe?.id !== event.pointerId) return;
  hungerSwipe = null;
  setCardOffset(0, true);
});

// Gemeinsamer Haushalt: Beide Handys nutzen denselben Schlüssel für Wochenliste und Einkauf.
function showHousehold(message = '') {
  householdLinkField.value = householdLink();
  householdStatus.textContent = message;
  if (menuDialog.open) menuDialog.close();
  if (!householdDialog.open) householdDialog.showModal();
}

function joinHousehold(value) {
  const key = value.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0]?.toLowerCase();
  if (!key) return 'Das ist kein gültiger Code. Kopiere den ganzen Link vom anderen Gerät.';
  if (key === householdKey()) return 'Dieses Gerät ist schon mit diesem Haushalt verbunden.';
  if (!window.confirm('Mit diesem Haushalt verbinden? Dieses Gerät zeigt danach die gemeinsame Wochenliste und Einkaufsliste.')) return '';
  setHouseholdKey(key);
  // Lokale Reste des alten Haushalts nicht in den neuen übernehmen.
  localStorage.removeItem(hungerStorageKey);
  planRevision++;
  hungerPlanReady = false;
  householdLinkField.value = householdLink();
  return 'Verbunden! Wochenliste und Einkaufsliste sind jetzt auf beiden Geräten gleich.';
}

document.querySelectorAll('[data-show-household]').forEach(button => {
  button.addEventListener('click', () => {
    button.closest('dialog')?.close();
    showHousehold();
  });
});
document.querySelector('#household-share').addEventListener('click', async () => {
  const url = householdLink();
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Unser Wochenplan', text: 'Öffne den Link, dann planen wir zusammen.', url });
      return;
    }
    await navigator.clipboard.writeText(url);
    householdStatus.textContent = 'Link kopiert. Schick ihn an dein zweites Gerät.';
  } catch (error) {
    if (error?.name === 'AbortError') return;
    householdLinkField.select();
    householdStatus.textContent = 'Kopiere den Link aus dem Feld und schick ihn an dein zweites Gerät.';
  }
});
householdJoin.addEventListener('submit', event => {
  event.preventDefault();
  const message = joinHousehold(householdCode.value);
  if (message) householdStatus.textContent = message;
  if (message.startsWith('Verbunden')) householdCode.value = '';
});

if (cloudPlanEnabled) {
  const invite = new URLSearchParams(location.search).get('haushalt');
  if (invite) {
    const url = new URL(location.href);
    url.searchParams.delete('haushalt');
    history.replaceState(null, '', url);
    const message = joinHousehold(invite);
    if (message) showHousehold(message);
  }
}

function openRecipeEditor() {
  if (menuDialog.open) menuDialog.close();
  if (!editorDialog.open) editorDialog.showModal();
}

function closeRecipeEditor() {
  if (editorDialog.open) editorDialog.close();
  document.querySelector('#new-recipe').focus();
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
document.querySelector('#show-recipes').addEventListener('click', () => {
  menuDialog.close();
  search.focus();
});
document.querySelector('#clear-active-filters').addEventListener('click', () => {
  clearFilters();
  renderRecipes();
  search.focus();
});
document.querySelectorAll('[data-close-dialog]').forEach(button => {
  button.addEventListener('click', () => button.closest('dialog').close());
});
cookingDialog.addEventListener('close', () => {
  restoreCookingContent?.();
  restoreCookingContent = null;
});
cancelEdit.addEventListener('click', closeRecipeEditor);
