// Der Publishable Key ist für Browser vorgesehen. Zugriffsrechte erzwingt Postgres.
const cloudUrl = 'https://toqdzgxitihqxywwyoqd.supabase.co';
const cloudKey = 'sb_publishable_W681rZjSREDHEFZUm6ieRg_RuKV2EJy';
const cloud = location.protocol === 'https:';
const cloudPlanEnabled = cloud || typeof previewRecipes !== 'undefined';
const cloudFields = 'id,title,ingredients,instructions,servings,labels,photo';
const photoBucket = 'recipe-photos';
const photoUrlPrefix = cloudUrl + '/storage/v1/object/public/' + photoBucket + '/';
const householdStorageKey = 'rezeptbuch-plan-browser-key';
// Fehlen die neuen Spalten noch in der Datenbank, arbeitet die App wie vorher weiter.
let cloudLegacy = false;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Fotos liegen entweder im Supabase-Speicher (neu) oder noch als Text im Rezept (alt).
function isRecipePhoto(photo) {
  return typeof photo === 'string' && (/^data:image\/(jpeg|png|webp);base64,/.test(photo) ||
    (photo.startsWith(photoUrlPrefix) && /^[0-9a-f-]+\.jpg$/i.test(photo.slice(photoUrlPrefix.length))));
}

async function restRequest(path, options = {}) {
  const headers = { apikey: cloudKey, ...options.headers };
  let body;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (options.prefer) headers.Prefer = options.prefer;
  const response = await fetch(cloudUrl + '/rest/v1/' + path, { method: options.method ?? 'GET', headers, body, cache: 'no-store' });
  if (!response.ok) throw Object.assign(new Error('Supabase-Anfrage fehlgeschlagen: ' + response.status), { status: response.status });
  return options.method && options.method !== 'GET' ? undefined : response.json();
}

// Ein Haushalt teilt Wochenliste und Einkaufszettel. Der Schlüssel steckt im geteilten Link.
function householdKey() {
  let key = localStorage.getItem(householdStorageKey);
  if (!uuidPattern.test(key ?? '')) {
    key = crypto.randomUUID();
    localStorage.setItem(householdStorageKey, key);
  }
  return key.toLowerCase();
}

function setHouseholdKey(key) {
  localStorage.setItem(householdStorageKey, key.toLowerCase());
}

function householdLink(key = householdKey()) {
  return location.origin + location.pathname + '?haushalt=' + key;
}

async function planRequest(path, options = {}) {
  const browserKey = householdKey();
  const request = { method: options.method, headers: { 'x-client-info': 'rezepte-plan:' + browserKey } };
  if (options.rows) {
    request.prefer = 'resolution=' + (options.merge ? 'merge-duplicates' : 'ignore-duplicates');
    request.body = options.rows.map(row => ({ ...row, browser_key: browserKey }));
  } else if (options.values) {
    request.body = options.values;
  }
  try {
    return await restRequest(path, request);
  } catch {
    throw new Error('Einkaufsplan konnte nicht synchronisiert werden.');
  }
}

async function loadPlanRows(path) {
  const rows = [];
  for (let offset = 0; ; offset += 250) {
    const page = await planRequest(path + '&limit=250&offset=' + offset);
    rows.push(...page);
    if (page.length < 250) return rows;
  }
}

async function withLegacyFallback(modern, legacy) {
  if (!cloudLegacy) {
    try {
      return await modern();
    } catch (error) {
      if (error.status !== 400) throw error;
      cloudLegacy = true;
    }
  }
  return legacy();
}

async function loadCloudRecipes(deleted = false) {
  if (cloudLegacy && deleted) return [];
  return withLegacyFallback(() => loadCloudPages(deleted), async () => deleted ? [] : loadCloudPages(false, true));
}

async function loadCloudPages(deleted, legacy = false) {
  const pageSize = 50;
  const result = [];
  const fields = deleted ? cloudFields + ',deleted_at' : cloudFields;
  const filter = legacy ? 'order=created_at.desc' : deleted ? 'deleted_at=not.is.null&order=deleted_at.desc' : 'deleted_at=is.null&order=created_at.desc';
  for (let offset = 0; ; offset += pageSize) {
    const data = await restRequest(`shared_recipes?select=${fields}&${filter},id.desc&limit=${pageSize}&offset=${offset}`);
    result.push(...data);
    if (data.length < pageSize) return result;
  }
}

// Kleine Abfrage: Hat sich seit dem letzten Laden etwas geändert?
async function loadCloudSignature() {
  // Ohne updated_at lässt sich nichts vergleichen: dann wie früher jedes Mal neu laden.
  return withLegacyFallback(loadCloudSignatureRows, async () => String(Date.now()));
}

async function loadCloudSignatureRows() {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await restRequest(`shared_recipes?select=id,updated_at&deleted_at=is.null&order=id.asc&limit=1000&offset=${offset}`);
    rows.push(...page);
    if (page.length < 1000) return JSON.stringify(rows);
  }
}

async function uploadRecipePhoto(dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  const name = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}.jpg`;
  const response = await fetch(cloudUrl + '/storage/v1/object/' + photoBucket + '/' + name, {
    method: 'POST', headers: { apikey: cloudKey, 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000' }, body: blob
  });
  // Gleicher Inhalt ergibt denselben Namen. Ein vorhandenes Bild ist deshalb kein Fehler.
  if (!response.ok && response.status !== 409 && !(await response.text()).includes('Duplicate')) {
    throw new Error('Foto konnte nicht hochgeladen werden.');
  }
  return photoUrlPrefix + name;
}

async function preparedCloudRecipe(recipe) {
  if (cloudLegacy || !recipe.photo.startsWith('data:image/jpeg')) return recipe;
  try {
    return { ...recipe, photo: await uploadRecipePhoto(recipe.photo) };
  } catch {
    // Klappt der Fotospeicher nicht, bleibt das Foto wie bisher im Rezept.
    return recipe;
  }
}

async function saveCloudRecipe(recipe, isEdit) {
  const prepared = await preparedCloudRecipe(recipe);
  if (isEdit) await restRequest('shared_recipes?id=eq.' + recipe.id, { method: 'PATCH', body: prepared, prefer: 'return=minimal' });
  else await restRequest('shared_recipes', { method: 'POST', body: [prepared], prefer: 'resolution=merge-duplicates' });
  return prepared;
}

// Löschen verschiebt nur in den Papierkorb. Wiederherstellen ist jederzeit möglich.
async function deleteCloudRecipe(id) {
  if (cloudLegacy) return restRequest('shared_recipes?id=eq.' + id, { method: 'DELETE' });
  await restRequest('shared_recipes?id=eq.' + id, { method: 'PATCH', body: { deleted_at: new Date().toISOString() } });
}

async function restoreCloudRecipe(id) {
  await restRequest('shared_recipes?id=eq.' + id, { method: 'PATCH', body: { deleted_at: null } });
}

// Alte Rezepte mit eingebettetem Foto ziehen nach und nach in den Fotospeicher um.
async function moveEmbeddedPhotos(list) {
  const moved = [];
  if (cloudLegacy) return moved;
  for (const recipe of list) {
    if (!recipe.photo?.startsWith('data:image/jpeg')) continue;
    const photo = await uploadRecipePhoto(recipe.photo);
    await restRequest('shared_recipes?id=eq.' + recipe.id, { method: 'PATCH', body: { photo } });
    moved.push(recipe.id);
  }
  return moved;
}

async function copyCloudRecipes(local) {
  // Stabile IDs machen erneute Importe und Wiederholungen nach einem Abbruch sicher.
  const copies = new Map();
  for (const recipe of [...local].reverse()) {
    const key = JSON.stringify(recipe);
    const occurrence = (copies.get(key) ?? 0) + 1;
    copies.set(key, occurrence);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${occurrence}:${key}`));
    const hex = Array.from(new Uint8Array(digest).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
    const prepared = await preparedCloudRecipe({ ...recipe, id });
    await restRequest('shared_recipes', { method: 'POST', body: [prepared], prefer: 'resolution=ignore-duplicates' });
  }
}
