'use strict';


function normalizeFavorites(input) {
    const raw = input && typeof input === 'object' ? input : {};
    return {
      equipment: Array.isArray(raw.equipment) ? uniqueValues(raw.equipment) : [],
      skill: Array.isArray(raw.skill) ? uniqueValues(raw.skill) : [],
      item: Array.isArray(raw.item) ? uniqueValues(raw.item) : []
    };
  }

function isFavorite(kind, id) {
    const ids = state.favorites[kind] || [];
    return ids.includes(id);
  }

function setFavorite(kind, id, enabled) {
    if (!id) return;
    const ids = new Set(state.favorites[kind] || []);
    if (enabled) {
      ids.add(id);
    } else {
      ids.delete(id);
    }
    state.favorites[kind] = Array.from(ids);
  }

function removeFavorite(kind, id) {
    setFavorite(kind, id, false);
  }

function favoriteRecordKey(kind, id) {
    return `ytar2e_favorite_v2:${kind}:${encodeURIComponent(id)}`;
  }

async function persistFavorites() {
    try {
      for (const kind of ['equipment', 'skill', 'item']) {
        const before = new Set(state.favoriteBaseline[kind]);
        const after = new Set(state.favorites[kind]);
        for (const id of new Set([...before, ...after])) {
          if (before.has(id) === after.has(id)) continue;
          const enabled = after.has(id);
          await storageSet(favoriteRecordKey(kind, id), enabled);
        }
        state.favoriteBaseline[kind] = [...state.favorites[kind]];
      }
      // Keep the old aggregate readable for existing installations; v2 records are authoritative.
      await storageSet(STORAGE_KEYS.favorites, normalizeFavorites(state.favorites));
    } catch (error) {
      state.favorites = clone(state.favoriteBaseline);
      handleBrowserSaveError(error);
    }
  }

async function toggleFavorite(kind, id) {
    setFavorite(kind, id, !isFavorite(kind, id));
    await persistFavorites();
  }

async function loadFavorites() {
    try {
      state.favorites = normalizeFavorites(await storageGet(STORAGE_KEYS.favorites));
      const all = await storageGetAll();
      for (const [key, enabled] of Object.entries(all)) {
        const match = key.match(/^ytar2e_favorite_v2:(equipment|skill|item):(.+)$/);
        if (match) setFavorite(match[1], decodeURIComponent(match[2]), enabled === true);
      }
      state.favoriteBaseline = clone(state.favorites);
    } catch (error) {
      handleBrowserSaveError(error);
      state.favorites = normalizeFavorites(null);
    }
  }

function cleanupFavorites() {
    const idsByKind = {
      equipment: new Set(state.equipment.map(item => item.id)),
      skill: new Set(state.skills.map(item => item.id)),
      item: new Set(state.items.map(item => item.id))
    };
    let changed = false;
    for (const kind of ['equipment', 'skill', 'item']) {
      if (state.blockedKinds[kind]) continue;
      const before = state.favorites[kind] || [];
      const after = before.filter(id => idsByKind[kind].has(id));
      if (after.length !== before.length) {
        state.favorites[kind] = after;
        changed = true;
      }
    }
    return changed;
  }

function cleanupFavoritesForKind(kind) {
    const source = kind === 'skill' ? state.skills : kind === 'item' ? state.items : state.equipment;
    const ids = new Set(source.map(item => item.id));
    const before = state.favorites[kind] || [];
    const after = before.filter(id => ids.has(id));
    if (after.length === before.length) return false;
    state.favorites[kind] = after;
    return true;
  }

function characterLevelStorageKey(targetWindow = window) {
    const location = targetWindow.location || {};
    const params = new URLSearchParams(location.search || '');
    const id = params.get('id') || params.get('pcid') || params.get('character');
    if (!id) return STORAGE_KEYS.characterLevelOverride;
    return `${STORAGE_KEYS.characterLevelOverride}:${location.origin || ''}:${location.pathname || ''}:${encodeURIComponent(id)}`;
  }

async function saveCharacterLevelOverride(value) {
    const previous = state.characterLevelOverride;
    state.characterLevelOverride = normalizeText(value);
    try {
      const key = characterLevelStorageKey();
      if (key) await storageSet(key, state.characterLevelOverride);
    } catch (error) {
      state.characterLevelOverride = previous;
      handleBrowserSaveError(error);
    }
  }
