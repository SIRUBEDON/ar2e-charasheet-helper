'use strict';


function duplicateRecordKey(record, similar = false) {
    const canonicalize = (value, field = '') => {
      if (typeof value === 'string') return similar ? value.normalize('NFKC').replace(/\r\n?/g, '\n').trim() : value;
      if (Array.isArray(value)) {
        const entries = value.map(entry => canonicalize(entry));
        return similar && ['slots', 'itemIds', 'itemNames'].includes(field) ? entries.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : entries;
      }
      if (!value || typeof value !== 'object') return value;
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key], key)]));
    };
    const { id, createdAt, updatedAt, ...content } = record;
    return JSON.stringify(canonicalize(content));
  }

function createDuplicateRemovalPlan(kind, sourceDocument = currentDocument(kind)) {
    const documentValue = clone(sourceDocument);
    const replacements = new Map();
    const groups = [];
    const similarGroups = [];
    const deduplicate = (records, label, remapIds) => {
      const seen = new Map();
      return records.filter(record => {
        const key = duplicateRecordKey(record);
        const group = seen.get(key);
        if (!group) {
          seen.set(key, { id: record.id, name: record.name, label, count: 0 });
          return true;
        }
        if (group.count === 0) groups.push(group);
        group.count += 1;
        if (remapIds) replacements.set(record.id, group.id);
        return false;
      });
    };
    const recordsKey = kind === 'skill' ? 'skills' : kind === 'item' ? 'items' : 'equipment';
    const similarSeen = new Map();
    for (const record of documentValue[recordsKey]) {
      const key = duplicateRecordKey(record, true);
      const prior = similarSeen.get(key);
      if (prior && duplicateRecordKey(prior) !== duplicateRecordKey(record)) similarGroups.push(`${prior.name} / ${record.name}`);
      else if (!prior) similarSeen.set(key, record);
    }
    documentValue[recordsKey] = deduplicate(documentValue[recordsKey], KIND_LABELS[kind], true);
    if (kind === 'item') {
      const presets = (documentValue.presets || []).map(preset => ({
        ...preset,
        itemIds: uniqueValues((preset.itemIds || []).map(id => replacements.get(id) || id))
      }));
      documentValue.presets = deduplicate(presets, '所持品プリセット', false);
    }
    return {
      kind,
      sourceDocument: clone(sourceDocument),
      document: documentValue,
      replacements,
      groups,
      similarGroups,
      count: groups.reduce((sum, group) => sum + group.count, 0)
    };
  }
