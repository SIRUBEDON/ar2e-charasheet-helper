'use strict';


function normalizeSkillTextOption(value) {
    const text = normalizeText(value);
    if (!text || isDashMarker(text)) return '―';
    return text;
  }

function normalizeSkillSource(value) {
    const text = normalizeText(value);
    if (!text || text === 'なし') return '';
    for (const [source, label] of Object.entries(SKILL_SOURCE_LABELS)) {
      if (text === label) return source;
    }
    return text;
  }

function isSkillEmptyMarker(value) {
    const text = normalizeText(value);
    return !text || isDashMarker(text);
  }

function skillFormValue(value) {
    return isSkillEmptyMarker(value) ? '' : value;
  }

function normalizeSkillCategory(value) {
    const text = normalizeText(value);
    if (isSkillEmptyMarker(text)) return '―';
    return text;
  }

function skillMaxLevel(item) {
    const value = item && (item.slMax ?? item.maxLv ?? item.lvMax ?? item.lv);
    return Number.isFinite(Number(value)) ? toPositiveInteger(value, 1) : 1;
  }

function skillAcquireLevel() {
    return 1;
  }

function createBlankSkill() {
    return stampNewRecord({
      id: generateId(),
      name: '',
      slMax: 1,
      timing: '',
      roll: '',
      target: '',
      range: '',
      cost: 0,
      reqd: '',
      source: '',
      raceName: '',
      category: '',
      effect: ''
    });
  }

function normalizeSkillItem(raw, index, warnings) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      warnings.push(`skills[${index}] がオブジェクトではないため空データに置換しました`);
      raw = {};
    }

    const item = createBlankSkill();
    item.id = normalizeText(raw.id) || generateId();
    item.name = String(raw.name ?? '');
    item.slMax = normalizeSkillScalar(raw.slMax, 1, true);
    item.timing = String(raw.timing ?? '');
    item.roll = normalizeSkillTextOption(raw.roll);
    item.target = normalizeSkillTextOption(raw.target);
    item.range = normalizeSkillTextOption(raw.range);
    item.cost = normalizeSkillScalar(raw.cost, 0);
    item.reqd = normalizeSkillTextOption(raw.reqd);
    item.source = normalizeSkillSource(raw.source);
    item.raceName = normalizeText(raw.raceName);
    item.category = normalizeSkillCategory(raw.category);
    item.effect = String(raw.effect ?? '');
    return stampExistingRecord(item, raw);
  }

function migrateSkillV0ToV1(raw, warnings) {
    let skillsRaw;
    if (Array.isArray(raw)) {
      skillsRaw = raw;
      warnings.push('配列のみの旧形式を schemaVersion: 1 形式として読み込みました');
    } else if (raw && typeof raw === 'object' && Array.isArray(raw.skills)) {
      skillsRaw = raw.skills;
      warnings.push('schemaVersion 未指定のスキルJSONを schemaVersion: 1 形式として読み込みました');
    } else {
      throw new Error('JSONは { "schemaVersion": 2, "skills": [...] } 形式である必要があります');
    }
    return {
      ...(!Array.isArray(raw) ? raw : {}),
      schemaVersion: 1,
      skills: skillsRaw.map(entry => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
        const migrated = { ...entry };
        if (migrated.slMax == null) migrated.slMax = entry.maxLv ?? entry.lvMax ?? entry.lv;
        if (migrated.source == null) migrated.source = entry.type;
        if (migrated.raceName == null) migrated.raceName = entry.race ?? entry.raceType;
        if (migrated.effect == null) migrated.effect = entry.note;
        return migrated;
      })
    };
  }

function migrateSkillV1ToV2(raw) {
    if (!Array.isArray(raw.skills)) throw new Error('skills の配列が必要です。元データは変更していません。');
    raw = { ...raw, ...migrateSkillV0ToV1(raw, []) };
    return {
      ...raw,
      schemaVersion: 2,
      skills: Array.isArray(raw.skills) ? raw.skills : []
    };
  }

function migrateSkillDocument(rawInput, warnings) {
    let raw = parseInputDocument(rawInput);
    let version = documentSchemaVersion(raw);
    if (version === 0) {
      raw = migrateSkillV0ToV1(raw, warnings);
      version = 1;
    }
    if (version === 1) {
      raw = migrateSkillV1ToV2(raw);
      version = 2;
    }
    if (version !== CURRENT_SCHEMA_VERSION || !raw || typeof raw !== 'object' || !Array.isArray(raw.skills)) {
      throw new Error('JSONは { "schemaVersion": 2, "skills": [...] } 形式である必要があります');
    }
    return raw;
  }

function normalizeSkillDocument(input, options = {}) {
    const warnings = [];
    const migrated = migrateSkillDocument(input, warnings);
    const skillsRaw = migrated.skills;
    validateRecords(skillsRaw, 'skills', options);

    const usedIds = new Set();
    const skills = skillsRaw.map((entry, index) => {
      const item = normalizeSkillItem(entry, index, warnings);
      if (usedIds.has(item.id)) {
        warnings.push(`skills[${index}].id が重複していたため再生成しました`);
        item.id = generateId();
      }
      usedIds.add(item.id);
      return item;
    });

    return {
      document: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        meta: clone(migrated.meta || {}),
        skills
      },
      warnings
    };
  }

function normalizeSkillScalar(value, fallback, positive = false) {
    const text = normalizeText(value).normalize('NFKC');
    if (isSkillEmptyMarker(text)) return fallback;
    const number = Number(text);
    if (!Number.isFinite(number)) return text;
    if (number < 0 || (positive && (number < 1 || !Number.isInteger(number)))) return positive ? Math.max(1, Math.trunc(number)) : 0;
    return number;
  }
