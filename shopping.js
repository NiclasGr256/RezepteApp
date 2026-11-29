const shoppingDialog = document.querySelector('#shopping-dialog');
const shoppingList = document.querySelector('#shopping-list');
const shoppingGrouping = document.querySelector('#shopping-grouping');
const shoppingEmpty = document.querySelector('#shopping-empty');
const shoppingStatus = document.querySelector('#shopping-status');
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

function groupShoppingEntries(entries, mode) {
  const groups = new Map();
  for (const entry of entries) {
    const key = mode === 'recipe' ? entry.recipe?.id ?? entry.recipe ?? 'custom' : shoppingDepartment(entry.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  if (mode === 'recipe') {
    return [...groups.values()].map(items => ({ title: items[0].recipe?.title ?? 'Eigene Artikel', items }));
  }
  const compare = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([index, items]) => ({
    title: shoppingDepartments[index][0],
    items: items.sort((a, b) => compare.compare(a.name, b.name))
  }));
}

async function loadCustomShoppingItems() {
  customShoppingItems = cloudPlanEnabled
    ? await loadPlanRows('shopping_items?select=id,name,checked&order=added_at.asc,id.asc')
    : JSON.parse(localStorage.getItem(customShoppingKey) ?? '[]');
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

async function saveRecipeShoppingCheck(entry, checked) {
  return changeHungerPlan(async () => {
    const { recipe, index, text } = entry;
    const key = hungerRecipeKey(recipe);
    const lines = new Map(shoppingChecks.get(key));
    if (checked) lines.set(index, text);
    else lines.delete(index);
    if (cloudPlanEnabled) {
      if (checked) {
        await planRequest('shopping_checks', { method: 'POST', merge: true,
          rows: [{ recipe_id: recipe.id, line_index: index, ingredient: text }] });
      } else {
        await planRequest('shopping_checks?recipe_id=eq.' + encodeURIComponent(recipe.id) +
          '&line_index=eq.' + index, { method: 'DELETE' });
      }
    } else {
      const updated = new Map(shoppingChecks).set(key, lines);
      localStorage.setItem(shoppingStorageKey, JSON.stringify([...updated].map(([id, rows]) => [id, [...rows]])));
    }
    shoppingChecks.set(key, lines);
  }, shoppingStatus);
}

function renderShoppingList() {
  const entries = [];
  for (const recipe of recipes) {
    const key = hungerRecipeKey(recipe);
    if (!hungerLikes.has(key)) continue;
    recipe.ingredients.split(/\r?\n/).forEach((line, index) => {
      const text = line.trim();
      if (text) entries.push({ recipe, text, index, name: shoppingIngredientName(text),
        checked: shoppingChecks.get(key)?.get(index) === text });
    });
  }
  for (const custom of customShoppingItems) {
    entries.push({ custom, text: custom.name, name: shoppingIngredientName(custom.name), checked: custom.checked });
  }

  shoppingList.replaceChildren();
  shoppingEmpty.hidden = entries.length > 0 || !hungerPlanReady;
  for (const { title, items } of groupShoppingEntries(entries, shoppingGrouping.value)) {
    const group = element('section');
    const list = element('ul');
    for (const entry of items) {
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
          : await saveRecipeShoppingCheck(entry, checked);
        if (saved) {
          entry.checked = checked;
          if (entry.custom) entry.custom = { ...entry.custom, checked };
          shoppingStatus.textContent = '';
        }
        checkbox.checked = entry.checked;
        checkbox.disabled = false;
      });
      if (shoppingGrouping.value === 'ingredient' && entry.recipe) {
        description.append(element('small', entry.recipe.title));
      }
      label.append(checkbox, description);
      item.append(label);
      if (entry.custom) {
        const remove = element('button', 'Entfernen', 'secondary');
        remove.type = 'button';
        remove.setAttribute('aria-label', entry.text + ' entfernen');
        remove.addEventListener('click', async () => {
          if (!await saveCustomShoppingItem(entry.custom, 'remove')) return;
          renderShoppingList();
          shoppingInput.focus();
          shoppingStatus.textContent = 'Artikel entfernt.';
        });
        item.append(remove);
      }
      list.append(item);
    }
    group.append(element('h3', title), list);
    shoppingList.append(group);
  }
}

document.querySelector('#show-shopping').addEventListener('click', async () => {
  if (hungerBusy) return;
  menuDialog.close();
  hungerPlanReady = false;
  hungerBusy = true;
  shoppingForm.inert = true;
  shoppingList.hidden = true;
  shoppingEmpty.hidden = true;
  shoppingStatus.textContent = 'Einkaufsliste wird geladen …';
  shoppingDialog.showModal();
  try {
    await Promise.all([loadHungerPlan(), loadCustomShoppingItems()]);
    hungerPlanReady = true;
    shoppingStatus.textContent = '';
    shoppingForm.inert = false;
    shoppingList.hidden = false;
    renderShoppingList();
  } catch {
    shoppingStatus.textContent = 'Einkaufsliste konnte nicht geladen werden. Öffne sie erneut, um es noch einmal zu versuchen.';
  } finally {
    hungerBusy = false;
  }
});

shoppingGrouping.addEventListener('change', renderShoppingList);
document.addEventListener('recipes-rendered', () => {
  if (shoppingDialog.open && hungerPlanReady) renderShoppingList();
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
