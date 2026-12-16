const shoppingList = document.querySelector('#shopping-list');
const shoppingGroupingButtons = document.querySelectorAll('[data-grouping]');
const shoppingProgressBar = document.querySelector('#shopping-progress-bar');
const shoppingGroupingKey = 'rezeptbuch-einkauf-sortierung-v1';
const wakeLockKey = 'rezeptbuch-bildschirm-an-v1';
const wakeLockToggle = document.querySelector('#wake-lock');
let shoppingGrouping = readLocalJson(shoppingGroupingKey, 'ingredient') === 'recipe' ? 'recipe' : 'ingredient';
let wakeLock = null;
const shoppingEmpty = document.querySelector('#shopping-empty');
const shoppingStatus = document.querySelector('#shopping-status');
const shoppingPantryList = document.querySelector('#shopping-pantry');
const shoppingProgress = document.querySelector('#shopping-progress');
const shoppingForm = document.querySelector('#shopping-add');
const shoppingInput = document.querySelector('#shopping-item');
const customShoppingKey = 'rezeptbuch-eigene-einkaufsartikel-v1';
let customShoppingItems = [];

const shoppingDepartments = [
  ['Obst & Gemüse', /apfel|äpfel|birne|banane|beere|zitrone|limette|orange|avocado|mango|tomate|kartoffel|zwiebel|schalotte|knoblauch|lauch|paprika(?!pulver)|gurke|karotte|möhre|zucchini|salat|brokkoli|blumenkohl|kohl|spinat|pilz|champignon|aubergine|kürbis|spargel|sellerie|fenchel|ingwer|petersilie|basilikum|schnittlauch|rucola/i],
  ['Brot & Backwaren', /brot|brötchen|baguette|toast|wrap|tortilla|croissant/i],
  ['Kühlregal & Eier', /milch|sahne|schmand|butter|käse|joghurt|jogurt|quark|mozzarella|parmesan|frischkäse|feta|skyr|kefir|^ei(er)?\b|tofu|margarine/i],
  ['Fleisch & Fisch', /fleisch|hack|hähnchen|hühnchen|pute|rind|schwein|speck|schinken|wurst|lachs|fisch|garnelen|kabeljau|forelle/i],
  ['Tiefkühlung', /\btk\b|tiefkühl|gefroren|eiscreme/i],
  ['Vorrat & Konserven', /nudel|pasta|spaghetti|penne|reis|couscous|bulgur|quinoa|linsen|bohnen|kichererbsen|konserve|dose|passiert|tomatenmark|kokosmilch|mehl|zucker|haferflock|backpulver|hefe|mandel|nuss|nüsse|schokolade|brühe/i],
  ['Öl, Essig & Gewürze', /\böl\b|öl$|essig|salz|pfeffer|pulver|curry|gewürz|paprikapulver|oregano|zimt|kreuzkümmel|kurkuma|sojasoße|senf/i],
  ['Getränke', /wasser|saft|limonade|bier|wein|kaffee|^tee\b/i],
  ['Haushalt & Drogerie', /spülmittel|klopapier|toilettenpapier|küchenrolle|müllbeutel|seife|zahnpasta|waschmittel|shampoo|backpapier/i],
  ['Sonstiges', /./]
];

function shoppingIngredientName(line) {
  return line
    .replace(/^(?:\d+(?:[,.]\d+)?(?:\s+\d+\/\d+|\/\d+|\s*[½⅓⅔¼¾⅛⅜⅝⅞])?|[½⅓⅔¼¾⅛⅜⅝⅞])(?:\s*(?:[-–]|bis)\s*\d+(?:[,.]\d+)?)?\s*/iu, '')
    .replace(/^(?:kg|g|mg|l|ml|cl|el|tl|stk\.?|stück|prise[n]?|dose[n]?|packung(?:en)?|bund|scheibe[n]?)\s+(?:von\s+)?/iu, '')
    .replace(/\s*[,;(].*$/u, '').trim() || line;
}

function shoppingDepartment(name) {
  // Lagerungsart und verarbeitete Ware haben Vorrang vor der frischen Zutat.
  const priorities = [4, 8, 7, 6, 5, 1, 2, 3, 0, 9];
  return priorities.find(index => shoppingDepartments[index][1].test(name)) ?? 9;
}


const shoppingUnits = [
  [/^(?:g|gr\.?|gramm)$/i, 'g', 1], [/^kg$/i, 'g', 1000], [/^mg$/i, 'g', 0.001],
  [/^(?:ml)$/i, 'ml', 1], [/^(?:l|liter)$/i, 'ml', 1000], [/^cl$/i, 'ml', 10],
  [/^el$/i, 'EL', 1], [/^tl$/i, 'TL', 1], [/^prisen?$/i, 'Prise', 1],
  [/^dosen?$/i, 'Dose', 1], [/^(?:packung(?:en)?|pck\.?|päckchen|pkg\.?)$/i, 'Packung', 1],
  [/^bund$/i, 'Bund', 1], [/^scheiben?$/i, 'Scheibe', 1], [/^zehen?$/i, 'Zehe', 1],
  [/^becher$/i, 'Becher', 1], [/^(?:glas|gläser)$/i, 'Glas', 1], [/^tassen?$/i, 'Tasse', 1],
  [/^(?:stk\.?|stück)$/i, '', 1]
];
const shoppingFractions = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };

function shoppingAmount(text) {
  const fraction = text.slice(-1);
  if (shoppingFractions[fraction]) return Number(text.slice(0, -1).trim() || 0) + shoppingFractions[fraction];
  if (text.includes('/')) {
    const parts = text.replace(/\s*\/\s*/g, '/').trim().split(/\s+/);
    const [top, bottom] = parts.at(-1).split('/').map(Number);
    return bottom ? (parts.length === 2 ? Number(parts[0]) : 0) + top / bottom : NaN;
  }
  return Number(text.replace(',', '.'));
}

// Zerlegt „1,5 kg Kartoffeln, festkochend“ in Menge, Einheit und Zutat.
function parseShoppingLine(text) {
  const match = text.match(/^(\d+\s+\d+\s*\/\s*\d+|\d+\s*[½⅓⅔¼¾⅛⅜⅝⅞]|\d+\s*\/\s*\d+|\d+(?:[,.]\d+)?|[½⅓⅔¼¾⅛⅜⅝⅞])\s*(.*)$/u);
  if (!match) return { quantity: null, unit: '', name: shoppingIngredientName(text) };
  let [, amount, rest] = match;
  if (/^(?:[-–—]|bis\b|[x×]\s*\d)/iu.test(rest)) return { quantity: null, unit: '', name: shoppingIngredientName(text), range: true };
  let quantity = shoppingAmount(amount);
  let unit = '';
  const word = rest.match(/^([A-Za-zÄÖÜäöüß]+\.?)\s+(?:von\s+)?(.*)$/u);
  if (word) {
    const known = shoppingUnits.find(([pattern]) => pattern.test(word[1]));
    if (known) {
      unit = known[1];
      quantity *= known[2];
      rest = word[2];
    }
  }
  if (!Number.isFinite(quantity)) return { quantity: null, unit: '', name: shoppingIngredientName(text) };
  return { quantity, unit, name: rest.replace(/\s*[,;(].*$/u, '').trim() || text };
}

// Einfacher Schlüssel, damit „Zwiebel“ und „Zwiebeln“ zusammenfallen.
function shoppingKey(name) {
  const key = name.toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();
  if (key === 'eier' || key === 'ei') return 'ei';
  return key.length > 4 ? key.replace(/(?:en|n|e|s)$/u, '') : key;
}

function formatShoppingQuantity(quantity, unit) {
  // Halbe Zwiebeln oder Dosen kauft man nicht: Stückzahlen aufrunden.
  let value = ['', 'Dose', 'Packung', 'Bund', 'Zehe', 'Becher', 'Glas', 'Scheibe'].includes(unit) ? Math.ceil(quantity - 1e-9) : quantity;
  let shown = unit;
  if (unit === 'g' && value >= 1000) { value /= 1000; shown = 'kg'; }
  if (unit === 'ml' && value >= 1000) { value /= 1000; shown = 'l'; }
  const number = value.toLocaleString('de-DE', { maximumFractionDigits: value < 10 ? 2 : 0, useGrouping: false });
  return shown ? number + ' ' + shown : number;
}

// Zutaten aller Wochenrezepte mit den geplanten Portionen umrechnen.
function weeklyShoppingSources() {
  const sources = [];
  for (const recipe of recipes) {
    const key = hungerRecipeKey(recipe);
    if (!hungerLikes.has(key)) continue;
    const original = validServings(recipe.servings) ? recipe.servings : null;
    const desired = plannedServings(recipe);
    const factor = original && desired ? desired / original : 1;
    recipe.ingredients.split(/\r?\n/).forEach((line, index) => {
      const text = line.trim();
      if (!text) return;
      const parsed = parseShoppingLine(text);
      if (parsed.quantity !== null) parsed.quantity *= factor;
      sources.push({ recipe, index, text, ...parsed, checked: shoppingChecks.get(key)?.get(index) === text,
        shown: factor === 1 ? text : scaleIngredient(text, original, desired).text });
    });
  }
  return sources;
}

function aggregateShoppingSources(sources) {
  const groups = new Map();
  for (const source of sources) {
    const key = shoppingKey(source.name) + '|' + (source.quantity === null ? (source.range ? source.text : '') : source.unit);
    if (!groups.has(key)) groups.set(key, { key: shoppingKey(source.name), name: source.name, sources: [], quantity: 0, unit: source.unit, counted: source.quantity !== null });
    const group = groups.get(key);
    group.sources.push(source);
    // Bei mehreren Schreibweisen gewinnt die längere, meist die Mehrzahl.
    if (source.name.length > group.name.length) group.name = source.name;
    if (group.counted) group.quantity += source.quantity;
  }
  return [...groups.values()].map(group => {
    const titles = [...new Set(group.sources.map(source => source.recipe.title))];
    return {
      key: group.key,
      name: group.name,
      sources: group.sources,
      text: group.counted ? formatShoppingQuantity(group.quantity, group.unit) + ' ' + group.name
        : group.sources.length === 1 ? group.sources[0].text : group.name,
      detail: titles.join(', '),
      checked: group.sources.every(source => source.checked)
    };
  });
}

function groupShoppingEntries(entries, mode) {
  const groups = new Map();
  for (const entry of entries) {
    const key = mode === 'recipe' ? entry.sources?.[0].recipe.id ?? entry.sources?.[0].recipe.title ?? 'custom' : shoppingDepartment(entry.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  const compare = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
  // Erledigtes rutscht nach unten, damit Offenes oben bleibt.
  const order = (a, b) => Number(a.checked) - Number(b.checked) || (mode === 'recipe' ? 0 : compare.compare(a.name, b.name));
  if (mode === 'recipe') {
    return [...groups.values()].map(items => ({ title: items[0].sources?.[0].recipe.title ?? 'Eigene Artikel', items: items.sort(order) }));
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([index, items]) => ({
    title: shoppingDepartments[index][0],
    items: items.sort(order)
  }));
}

async function fetchCustomShoppingItems() {
  return cloudPlanEnabled
    ? loadPlanRows('shopping_items?select=id,name,checked&order=added_at.asc,id.asc')
    : readLocalJson(customShoppingKey, []);
}

async function saveCustomShoppingItem(item, action) {
  return changeHungerPlan(async () => {
    const path = 'shopping_items?id=eq.' + encodeURIComponent(item.id);
    let updated;
    if (action === 'add') updated = [...customShoppingItems, item];
    else if (action === 'remove') updated = customShoppingItems.filter(row => row.id !== item.id);
    else updated = customShoppingItems.map(row => row.id === item.id ? item : row);

    if (!cloudPlanEnabled) localStorage.setItem(customShoppingKey, JSON.stringify(updated));
    else if (action === 'add') await planRequest('shopping_items', { method: 'POST', rows: [item] });
    else if (action === 'remove') await planRequest(path, { method: 'DELETE' });
    else await planRequest(path, { method: 'PATCH', values: { checked: item.checked } });
    customShoppingItems = updated;
  }, shoppingStatus);
}

// Eine zusammengefasste Zeile hakt alle Rezeptzeilen dahinter ab.
async function saveRecipeShoppingChecks(sources, checked) {
  return changeHungerPlan(async () => {
    const changed = sources.filter(source => source.checked !== checked);
    if (cloudPlanEnabled) {
      if (checked) {
        await planRequest('shopping_checks', { method: 'POST', merge: true,
          rows: changed.map(({ recipe, index, text }) => ({ recipe_id: recipe.id, line_index: index, ingredient: text })) });
      } else {
        for (const { recipe, index } of changed) {
          await planRequest('shopping_checks?recipe_id=eq.' + encodeURIComponent(recipe.id) +
            '&line_index=eq.' + index, { method: 'DELETE' });
        }
      }
    }
    const updated = new Map([...shoppingChecks].map(([key, lines]) => [key, new Map(lines)]));
    for (const { recipe, index, text } of changed) {
      const key = hungerRecipeKey(recipe);
      if (!updated.has(key)) updated.set(key, new Map());
      if (checked) updated.get(key).set(index, text);
      else updated.get(key).delete(index);
    }
    if (!cloudPlanEnabled) {
      localStorage.setItem(shoppingStorageKey, JSON.stringify([...updated].map(([id, rows]) => [id, [...rows]])));
    }
    shoppingChecks = updated;
  }, shoppingStatus);
}

function shoppingRow(entry, { inPantry = false } = {}) {
  const item = element('li');
  const label = element('label');
  const checkbox = element('input');
  const description = element('span', entry.text);
  checkbox.type = 'checkbox';
  checkbox.checked = entry.checked;
  checkbox.addEventListener('change', async () => {
    const checked = checkbox.checked;
    checkbox.disabled = true;
    const saved = entry.custom
      ? await saveCustomShoppingItem({ ...entry.custom, checked }, 'check')
      : await saveRecipeShoppingChecks(entry.sources, checked);
    checkbox.disabled = false;
    if (!saved) {
      checkbox.checked = entry.checked;
      return;
    }
    shoppingStatus.textContent = '';
    renderShoppingList();
  });
  if (entry.detail) description.append(element('small', entry.detail));
  label.append(checkbox, description);
  item.append(label);
  if (entry.custom) {
    const remove = element('button', '×', 'icon-button secondary');
    remove.type = 'button';
    remove.setAttribute('aria-label', entry.text + ' entfernen');
    remove.addEventListener('click', async () => {
      if (!await saveCustomShoppingItem(entry.custom, 'remove')) return;
      renderShoppingList();
      shoppingInput.focus();
      shoppingStatus.textContent = 'Artikel entfernt.';
    });
    item.append(remove);
  } else if (shoppingGrouping === 'ingredient') {
    const toggle = element('button', inPantry ? 'Auf die Liste' : 'Immer da', 'secondary pantry-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-label', inPantry ? `${entry.name} wieder auf die Einkaufsliste setzen` : `${entry.name} als Vorrat merken`);
    toggle.addEventListener('click', async () => {
      const updated = new Set(pantry);
      if (inPantry) updated.delete(entry.key);
      else updated.add(entry.key);
      if (!await savePantry(updated)) return;
      shoppingStatus.textContent = inPantry ? `${entry.name} steht wieder auf der Liste.` : `${entry.name} steht jetzt unter „Hast du meistens da“.`;
      renderShoppingList();
    });
    item.append(toggle);
  }
  return item;
}

function renderShoppingList() {
  const mode = shoppingGrouping;
  const sources = weeklyShoppingSources();
  const recipeEntries = mode === 'recipe'
    ? sources.map(source => ({ key: shoppingKey(source.name), name: source.name, text: source.shown, sources: [source], checked: source.checked }))
    : aggregateShoppingSources(sources);
  const pantryEntries = mode === 'ingredient' ? recipeEntries.filter(entry => pantry.has(entry.key)) : [];
  const entries = recipeEntries.filter(entry => !pantryEntries.includes(entry));
  for (const custom of customShoppingItems) {
    entries.push({ custom, text: custom.name, name: shoppingIngredientName(custom.name), checked: custom.checked });
  }

  shoppingList.replaceChildren();
  shoppingEmpty.hidden = entries.length + pantryEntries.length > 0 || !hungerPlanReady;
  const open = entries.filter(entry => !entry.checked).length;
  shoppingProgress.textContent = !hungerPlanReady ? '' : !entries.length ? 'Noch leer'
    : open ? `Noch ${open} von ${entries.length} Artikeln offen` : 'Alles im Wagen!';
  shoppingProgressBar.style.width = entries.length ? `${(entries.length - open) / entries.length * 100}%` : '0';
  const tabCount = document.querySelector('#tab-shopping-count');
  tabCount.hidden = !open;
  tabCount.textContent = open;
  for (const { title, items } of groupShoppingEntries(entries, mode)) {
    const group = element('section');
    const list = element('ul');
    for (const entry of items) list.append(shoppingRow(entry));
    group.append(element('h3', title), list);
    shoppingList.append(group);
  }

  shoppingPantryList.replaceChildren();
  shoppingPantryList.hidden = !pantryEntries.length;
  if (pantryEntries.length) {
    const summary = element('summary', `Hast du meistens da (${pantryEntries.length})`);
    const list = element('ul');
    for (const entry of pantryEntries.sort((a, b) => a.name.localeCompare(b.name, 'de'))) list.append(shoppingRow(entry, { inPantry: true }));
    shoppingPantryList.append(summary, element('p', 'Kurz prüfen, ob noch genug da ist.', 'storage-note'), list);
  }
}

function renderShoppingGrouping() {
  shoppingGroupingButtons.forEach(button => button.setAttribute('aria-checked', String(button.dataset.grouping === shoppingGrouping)));
}

async function enterShoppingView() {
  shoppingForm.inert = !hungerPlanReady;
  if (!hungerPlanReady) {
    shoppingList.hidden = true;
    shoppingEmpty.hidden = true;
    shoppingPantryList.hidden = true;
    shoppingStatus.textContent = 'Einkaufsliste wird geladen …';
  } else {
    renderShoppingList();
  }
  const loaded = await refreshPlan();
  if (activeView !== 'shopping') return;
  if (!loaded && !hungerPlanReady) {
    shoppingStatus.textContent = 'Einkaufsliste konnte nicht geladen werden. Tippe nochmal auf „Einkauf“, um es erneut zu versuchen.';
    return;
  }
  if (shoppingStatus.textContent === 'Einkaufsliste wird geladen …') shoppingStatus.textContent = '';
  shoppingForm.inert = false;
  shoppingList.hidden = false;
  renderShoppingList();
}

// Bildschirm beim Einkaufen anlassen, wo der Browser das unterstützt.
async function updateWakeLock() {
  const wanted = wakeLockToggle.checked && activeView === 'shopping' && document.visibilityState === 'visible';
  if (wanted && !wakeLock) {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch {
      wakeLock = null;
    }
  } else if (!wanted && wakeLock) {
    await wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

if ('wakeLock' in navigator) {
  document.querySelector('#wake-toggle').hidden = false;
  wakeLockToggle.checked = readLocalJson(wakeLockKey, false) === true;
  wakeLockToggle.addEventListener('change', () => {
    localStorage.setItem(wakeLockKey, JSON.stringify(wakeLockToggle.checked));
    updateWakeLock();
  });
  document.addEventListener('visibilitychange', updateWakeLock);
}

document.addEventListener('view-shown', event => {
  if (event.detail === 'shopping') enterShoppingView();
  if ('wakeLock' in navigator) updateWakeLock();
});

shoppingGroupingButtons.forEach(button => {
  button.addEventListener('click', () => {
    shoppingGrouping = button.dataset.grouping;
    try { localStorage.setItem(shoppingGroupingKey, JSON.stringify(shoppingGrouping)); } catch { /* privater Modus */ }
    renderShoppingGrouping();
    shoppingStatus.textContent = '';
    if (hungerPlanReady) renderShoppingList();
  });
});
renderShoppingGrouping();
document.addEventListener('recipes-rendered', () => {
  if (activeView === 'shopping' && hungerPlanReady) renderShoppingList();
});

shoppingForm.addEventListener('submit', async event => {
  event.preventDefault();
  const name = shoppingInput.value.trim();
  if (!name || hungerBusy || !hungerPlanReady) return;
  const item = { id: crypto.randomUUID(), name, checked: false };
  if (!await saveCustomShoppingItem(item, 'add')) return;
  if (shoppingInput.value.trim() === name) shoppingInput.value = '';
  shoppingStatus.textContent = 'Artikel hinzugefügt.';
  renderShoppingList();
});
