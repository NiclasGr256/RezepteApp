// Navigation und Dialoge: Das Formular bleibt beim Schließen als Entwurf erhalten.
const menuDialog = document.querySelector('#menu-dialog');
const editorDialog = document.querySelector('#editor-dialog');
const cookingDialog = document.querySelector('#cooking-dialog');
const menuToggle = document.querySelector('#menu-toggle');
const accountDialog = document.querySelector('#account-dialog');
const hungerDialog = document.querySelector('#hungry-hamster-dialog');
const hungerCard = document.querySelector('#hunger-card');
const hungerPhoto = document.querySelector('#hunger-photo');
const hungerPlaceholder = document.querySelector('#hunger-placeholder');
const hungerEmpty = document.querySelector('#hunger-empty');
const hungerTitle = document.querySelector('#hunger-recipe-title');
const hungerPosition = document.querySelector('#hunger-position');
const hungerControls = document.querySelector('#hunger-controls');
const hungerFeedback = document.querySelector('#hunger-feedback');
const hungerWeekList = document.querySelector('#hunger-week-list');
const hungerWeekEmpty = document.querySelector('#hunger-week-empty');
const hungerLimitForm = document.querySelector('#hunger-limit-form');
const hungerLimitInput = document.querySelector('#hunger-limit');
const hungerLimitStatus = document.querySelector('#hunger-limit-status');
const hungerStorageKey = 'rezeptbuch-hamster-wochenliste-v1';
const shoppingStorageKey = 'rezeptbuch-einkaufsstatus-v1';
const hungerLimitKey = 'rezeptbuch-wochenlimit-v1';
const defaultHungerLimit = 7;
const hungerSkipped = new Set();
let hungerLikes = new Set();
let hungerLimit = defaultHungerLimit;
let hungerOrder = [];
let shoppingChecks = new Map();
let hungerBusy = false;
let hungerPlanReady = false;
let hungerRecipe = null;
let hungerSwipe = null;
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
    if (!liked) shoppingChecks.delete(key);
  });
}

async function loadHungerPlan() {
  const saved = JSON.parse(localStorage.getItem(hungerStorageKey) ?? '[]');
  const localLikes = Array.isArray(saved) ? saved.filter(key => typeof key === 'string') : [];
  if (!cloudPlanEnabled) {
    const savedLimit = Number(localStorage.getItem(hungerLimitKey));
    hungerLimit = Number.isInteger(savedLimit) && savedLimit > 0 ? savedLimit : defaultHungerLimit;
    hungerLikes = new Set(localLikes);
    shoppingChecks = new Map(JSON.parse(localStorage.getItem(shoppingStorageKey) ?? '[]')
      .filter(([key]) => hungerLikes.has(key)).map(([key, lines]) => [key, new Map(lines)]));
    return;
  }
  const [likes, checks, settings] = await Promise.all([
    loadPlanRows('weekly_recipes?select=recipe_id&order=added_at.asc,recipe_id.asc'),
    loadPlanRows('shopping_checks?select=recipe_id,line_index,ingredient&order=recipe_id.asc,line_index.asc'),
    planRequest('weekly_plan_settings?select=recipe_limit')
  ]);
  hungerLimit = settings[0]?.recipe_limit ?? defaultHungerLimit;
  hungerLikes = new Set(likes.map(row => 'id:' + row.recipe_id));
  const pending = new Set(localLikes.filter(key => !hungerLikes.has(key)));
  const imports = recipes.filter(recipe => recipe.id && pending.has(hungerRecipeKey(recipe)))
    .slice(0, Math.max(0, hungerLimit - hungerLikes.size));
  if (imports.length) {
    await planRequest('weekly_recipes', { method: 'POST', rows: imports.map(recipe => ({ recipe_id: recipe.id })) });
    for (const recipe of imports) {
      const key = hungerRecipeKey(recipe);
      pending.delete(key);
      hungerLikes.add(key);
    }
  }
  if (pending.size !== localLikes.length) localStorage.setItem(hungerStorageKey, JSON.stringify([...pending]));
  shoppingChecks = new Map();
  for (const row of checks) {
    const key = 'id:' + row.recipe_id;
    if (!shoppingChecks.has(key)) shoppingChecks.set(key, new Map());
    shoppingChecks.get(key).set(row.line_index, row.ingredient);
  }
}

function renderHungerWeek() {
  hungerWeekList.replaceChildren();
  hungerLimitForm.hidden = !hungerPlanReady;
  hungerLimitStatus.textContent = hungerPlanReady ? `${hungerLikes.size} von ${hungerLimit} Gerichten ausgewählt` : '';
  const savedRecipes = new Map(recipes.map(recipe => [hungerRecipeKey(recipe), recipe]));

  for (const key of hungerLikes) {
    const recipe = savedRecipes.get(key);
    if (!recipe) continue;

    const item = element('li');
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
    item.append(element('span', recipe.title), remove);
    hungerWeekList.append(item);
  }
  hungerWeekEmpty.hidden = hungerWeekList.childElementCount > 0;

}

function renderHungerCard() {
  const available = new Map(recipes.map(recipe => [hungerRecipeKey(recipe), recipe]));
  hungerOrder = hungerOrder.filter(key => available.has(key));
  const known = new Set(hungerOrder);
  hungerOrder.push(...shuffledRecipes([...available.keys()].filter(key => !known.has(key))));
  const remaining = hungerOrder.filter(key => !hungerLikes.has(key) && !hungerSkipped.has(key));
  const limitReached = hungerLikes.size >= hungerLimit;
  const recipe = hungerPlanReady && !limitReached ? available.get(remaining[0]) : undefined;
  hungerRecipe = recipe;
  hungerEmpty.hidden = Boolean(recipe) || !hungerPlanReady;
  if (limitReached) hungerEmpty.textContent = 'Deine Wochenliste ist voll. Entferne ein Gericht oder passe das Limit an.';
  else hungerEmpty.textContent = recipes.length ? 'Du bist mit allen Rezepten durch.' : 'Hier erscheinen deine gespeicherten Rezepte.';
  hungerCard.hidden = !recipe;
  if (!recipe && hungerControls.contains(document.activeElement)) {
    hungerDialog.querySelector('[data-close-dialog]').focus();
  }
  hungerControls.hidden = !recipe;

  const photo = recipe?.photo;
  const hasPhoto = typeof photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(photo);
  if (hasPhoto) {
    if (hungerPhoto.getAttribute('src') !== photo) hungerPhoto.src = photo;
  } else {
    hungerPhoto.removeAttribute('src');
  }
  hungerPhoto.hidden = !hasPhoto || (hungerPhoto.complete && hungerPhoto.naturalWidth === 0);
  hungerPlaceholder.hidden = !hungerPhoto.hidden;
  hungerTitle.textContent = recipe?.title ?? '';
  hungerPosition.textContent = recipe ? `Noch ${remaining.length} von ${recipes.length} Rezepten` : '';
}

async function decideHungerCard(liked) {
  if (!hungerRecipe || hungerBusy || !hungerPlanReady) return;
  const recipe = hungerRecipe;
  if (liked) {
    if (hungerLikes.size >= hungerLimit) return;
    if (!await saveHungerLike(recipe, true)) return;
    hungerFeedback.textContent = `„${recipe.title}“ ist auf deiner Wochenliste.`;
    renderHungerWeek();
  } else {
    hungerSkipped.add(hungerRecipeKey(recipe));
    hungerFeedback.textContent = '';
  }
  renderHungerCard();
}

document.querySelector('#show-hungry-hamster').addEventListener('click', async () => {
  if (hungerBusy) return;
  menuDialog.close();
  hungerSkipped.clear();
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
document.querySelector('#hunger-previous').addEventListener('click', () => decideHungerCard(false));
document.querySelector('#hunger-next').addEventListener('click', () => decideHungerCard(true));
hungerDialog.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  decideHungerCard(event.key === 'ArrowRight');
});
hungerCard.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || !hungerRecipe) return;
  hungerSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  hungerCard.setPointerCapture(event.pointerId);
});
hungerCard.addEventListener('pointerup', event => {
  if (hungerSwipe?.id !== event.pointerId) return;
  const x = event.clientX - hungerSwipe.x;
  const y = event.clientY - hungerSwipe.y;
  hungerSwipe = null;
  if (Math.abs(x) >= 45 && Math.abs(x) > Math.abs(y) * 1.25) {
    decideHungerCard(x > 0);
  }
});
hungerCard.addEventListener('lostpointercapture', event => {
  if (hungerSwipe?.id === event.pointerId) hungerSwipe = null;
});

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
