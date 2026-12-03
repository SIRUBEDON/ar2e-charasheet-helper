'use strict';


function equipmentMeta(item) {
    const entries = [];
    const equipmentLevel = toNonNegativeInteger(item.equipLevel);
    if (equipmentLevel > 0) entries.push(`${EQUIPMENT_LEVEL_LABEL}:${formatEquipmentLevel(equipmentLevel)}`);
    const numberEntries = [
      ['weight', '重量', value => String(value)],
      ['acc', '命中', formatNumber],
      ['atk', '攻撃', formatNumber],
      ['eva', '回避', formatNumber],
      ['def', '物防', formatNumber],
      ['mdef', '魔防', formatNumber],
      ['ini', '行動', formatNumber],
      ['move', '移動', formatNumber]
    ];
    for (const [key, label, format] of numberEntries) {
      const value = toInteger(item[key]);
      if (value !== 0) entries.push(`${label}:${format(value)}`);
    }
    if (!isSkillEmptyMarker(item.range)) entries.push(`射程:${item.range}`);
    const price = toInteger(item.price);
    if (price !== 0) entries.push(`価格:${price}G`);
    return entries.join(' / ');
  }

function equipmentTag(item) {
    const slots = formatSlotsLabel(item.slots);
    const link = linkInfo(item);
    return [
      item.type,
      item.usage,
      normalizeBoolean(item.magicItem) ? 'マジックアイテム' : '',
      item.region,
      normalizeText(item.classRestriction) ? `制限: ${item.classRestriction}` : '',
      normalizeText(link.tag) ? `リンク: ${link.tag}` : '',
      slots
    ].filter(Boolean).join(' / ');
  }

function readDatalistOptions(id, fallback) {
    const datalist = document.getElementById(id);
    if (!datalist) return fallback;
    const values = Array.from(datalist.querySelectorAll('option'))
      .map(option => option.value || option.textContent || '')
      .map(normalizeText)
      .filter(Boolean);
    return values.length > 0 ? Array.from(new Set(values)) : fallback;
  }

function skillMeta(item) {
    const entries = [];
    const maxLevel = skillMaxLevel(item);
    if (maxLevel > 1 || typeof item.slMax === 'string') entries.push(`SL上限:${item.slMax}`);
    if (normalizeText(item.timing)) entries.push(`タイミング:${item.timing}`);
    if (!isSkillEmptyMarker(item.roll)) entries.push(`判定:${item.roll}`);
    if (!isSkillEmptyMarker(item.target)) entries.push(`対象:${item.target}`);
    if (!isSkillEmptyMarker(item.range)) entries.push(`射程:${item.range}`);
    if (!isSkillEmptyMarker(item.reqd)) entries.push(`条件:${item.reqd}`);
    const cost = item.cost;
    if (cost !== 0 && normalizeText(cost)) entries.push(`コスト:${cost}`);
    return entries.join(' / ');
  }

function skillTag(item) {
    const raceName = normalizeText(item.raceName);
    const sourceLabel = item.source === 'race' && raceName ? `種族: ${raceName}` : skillSourceLabel(item.source);
    return [
      sourceLabel,
      item.source === 'race' ? '' : raceName ? `種族: ${raceName}` : '',
      skillFormValue(item.category),
      skillFormValue(item.reqd)
    ].filter(Boolean).join(' / ');
  }

function itemMeta(item) {
    return [
      `Lv ${formatInventoryLevel(item.level)}`,
      `重量 ${formatInventoryNumber(item.weight)}`,
      `価格 ${formatInventoryPrice(item.price)}`,
      normalizeText(item.mountType) ? `サイズ ${item.mountType}` : ''
    ].filter(Boolean).join(' / ');
  }

function itemTag(item) {
    const storage = storageInfo(item);
    return [
      inventoryKindLabel(item.kind),
      item.type,
      storageModeLabel(storage.mode) !== 'なし' ? storageModeLabel(storage.mode) : '',
      toNonNegativeInteger(storage.capacityBonus) > 0 ? `収納 +${toNonNegativeInteger(storage.capacityBonus)}` : '',
      normalizeText(storage.targetType) ? `対象: ${storage.targetType}` : ''
    ].filter(Boolean).join(' / ');
  }

const UI_ICON_PATHS = {
    star: ['M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z'],
    edit: ['M4 20h4L19 9l-4-4L4 16z', 'm13.5 6.5 4 4'],
    copy: ['M10.5 8.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2'],
    trash: ['M4.5 7h15M10 11v6M14 11v6', 'M6.5 7l.9 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.5 7M9.5 7V4.5h5V7'],
    coin: ['M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0', 'M14.8 9.3A3 3 0 0 0 12 8c-1.7 0-3 .9-3 2s1.3 1.7 3 2 3 .9 3 2-1.3 2-3 2a3 3 0 0 1-2.8-1.3M12 6.5V8M12 16v1.5'],
    arrow: ['M5 12h13M13 7l5 5-5 5'],
    plus: ['M12 5v14M5 12h14'],
    search: ['M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0', 'm20 20-3.5-3.5'],
    filter: ['M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1', 'M13 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
    layers: ['M12 3.5 3.5 8 12 12.5 20.5 8z', 'm3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5'],
    close: ['M6 6l12 12M18 6 6 18'],
    shield: ['M12 3.5 5 6.3v5.4c0 4.2 2.9 7.3 7 8.8 4.1-1.5 7-4.6 7-8.8V6.3z'],
    spark: ['M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6-5.6-1.9 5.6-1.9z'],
    bag: ['M5.5 8.5h13l-1 11.5h-11z', 'M9 8.5V7a3 3 0 0 1 6 0v1.5'],
    alert: ['M10.3 4.2 2.6 17.6A2 2 0 0 0 4.3 20.6h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z', 'M12 9.5v4M12 17h.01'],
    chevron: ['m9 6 6 6-6 6']
  };

function createIcon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', `ytar2e-icon ytar2e-icon-${name}`);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const d of UI_ICON_PATHS[name] || []) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

function createIconButton(icon, label, className = '') {
    const button = createElement('button', `ytar2e-button ytar2e-icon-button${className ? ` ${className}` : ''}`);
    button.type = 'button';
    button.title = label;
    button.appendChild(createIcon(icon));
    button.appendChild(createElement('span', 'ytar2e-sr-only', label));
    return button;
  }

function setButtonContent(button, icon, label) {
    clearElement(button);
    button.appendChild(createIcon(icon));
    button.appendChild(createElement('span', '', label));
    return button;
  }

function createFavoriteButton(kind, item, onChange) {
    const active = isFavorite(kind, item.id);
    const button = createIconButton('star', active ? '★ お気に入り' : '☆ お気に入り', `ytar2e-button-favorite${active ? ' ytar2e-active' : ''}`);
    button.title = active ? 'お気に入りから外す' : 'お気に入りに追加';
    button.setAttribute('aria-pressed', String(active));
    button.addEventListener('click', async () => {
      await toggleFavorite(kind, item.id);
      preservePanelScroll(typeof onChange === 'function' ? onChange : renderCurrentTab);
    });
    return button;
  }

function createCardActions(card) {
    const actions = createElement('div', 'ytar2e-actions');
    const tools = createElement('div', 'ytar2e-card-tools');
    const primary = createElement('div', 'ytar2e-card-primary');
    actions.appendChild(tools);
    actions.appendChild(primary);
    card.appendChild(actions);
    return { actions, tools, primary };
  }

function appendCardFavorite(card, button) {
    const head = card.querySelector(':scope > .ytar2e-card-head');
    (head || card).appendChild(button);
    return button;
  }

function appendQuickChip(host, label, count, pressed, onToggle, options = {}) {
    const chip = createElement('button', `ytar2e-quick-chip${pressed ? ' ytar2e-active' : ''}`);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(Boolean(pressed)));
    if (options.icon) chip.appendChild(createIcon(options.icon));
    chip.appendChild(createElement('span', 'ytar2e-quick-chip-label', label));
    if (count != null) chip.appendChild(createElement('span', 'ytar2e-quick-chip-count', String(count)));
    chip.disabled = Boolean(options.disabled) && !pressed;
    if (options.title) chip.title = options.title;
    chip.addEventListener('click', onToggle);
    host.appendChild(chip);
    return chip;
  }

function countWithFilterOverride(filterObject, key, value, countFn) {
    const previous = filterObject[key];
    filterObject[key] = value;
    try {
      return countFn();
    } finally {
      filterObject[key] = previous;
    }
  }

function renderQuickChips(host, kind, rerender) {
    clearElement(host);
    host.setAttribute('role', 'group');
    const filters = kind === 'skill' ? state.skillFilters : kind === 'item' ? state.itemFilters : state.equipmentFilters;
    const records = kind === 'skill' ? state.skills : kind === 'item' ? state.items : state.equipment;
    const filterFn = kind === 'skill' ? filterSkillsForManage : kind === 'item' ? filterInventoryForManage : filterEquipmentForManage;
    const count = () => filterFn(records).length;
    const favoriteCount = countWithFilterOverride(filters, 'favoriteOnly', true, count);
    appendQuickChip(host, 'お気に入り', favoriteCount, filters.favoriteOnly, () => {
      filters.favoriteOnly = !filters.favoriteOnly;
      rerender();
    }, { icon: 'star', title: 'お気に入りだけ表示', disabled: favoriteCount === 0 });

    if (kind === 'equipment') {
      host.setAttribute('aria-label', '転記先で絞り込み');
      host.appendChild(createElement('span', 'ytar2e-quick-label', '転記先'));
      const previousSlot = state.searchSlot;
      for (const target of SEARCH_TARGETS) {
        let targetCount;
        try {
          state.searchSlot = target.value;
          targetCount = count();
        } finally {
          state.searchSlot = previousSlot;
        }
        appendQuickChip(host, target.label || slotLabel(target.value), targetCount, previousSlot === target.value, () => {
          state.searchSlot = target.value;
          state.equipmentManageLimit = RESULT_PAGE_SIZE;
          rerender();
        }, { disabled: targetCount === 0 && target.value !== 'all' });
      }
      return host;
    }

    const key = kind === 'skill' ? 'timing' : 'type';
    const label = kind === 'skill' ? 'タイミング' : '種別';
    host.setAttribute('aria-label', `${label}で絞り込み`);
    host.appendChild(createElement('span', 'ytar2e-quick-label', label));
    const order = kind === 'skill' ? SKILL_TIMINGS : INVENTORY_TYPE_OPTIONS;
    const present = uniqueValues(records.map(item => normalizeText(item[key])).filter(Boolean));
    present.sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? order.length : ia) - (ib < 0 ? order.length : ib) || a.localeCompare(b, 'ja');
    });
    const selected = normalizeFilterValues(filters[key]);
    for (const value of uniqueValues([...selected, ...present])) {
      const valueCount = countWithFilterOverride(filters, key, [value], count);
      const pressed = selected.includes(value);
      appendQuickChip(host, value, valueCount, pressed, () => {
        const next = normalizeFilterValues(filters[key]);
        setFilterValues(filters, key, pressed ? next.filter(entry => entry !== value) : [...next, value]);
        rerender();
      }, { disabled: valueCount === 0 });
    }
    return host;
  }

function createSearchField(placeholder, value) {
    const searchWrap = createElement('label', 'ytar2e-search-field');
    searchWrap.appendChild(createIcon('search'));
    searchWrap.appendChild(createElement('span', 'ytar2e-label ytar2e-sr-only', '検索'));
    const searchInput = createElement('input', 'ytar2e-input ytar2e-search-input');
    searchInput.type = 'search';
    searchInput.placeholder = placeholder;
    searchInput.value = value;
    searchInput.autocomplete = 'off';
    searchWrap.appendChild(searchInput);
    return { searchWrap, searchInput };
  }

function createCompactControl(labelText, control, className = '') {
    const wrap = createElement('label', `ytar2e-control ytar2e-control-compact${className ? ` ${className}` : ''}`);
    wrap.appendChild(createElement('span', 'ytar2e-label ytar2e-sr-only', labelText));
    control.title = labelText;
    wrap.appendChild(control);
    return wrap;
  }

function createViewSelect(value) {
    return createSelectFromOptions([
      { value: 'card', label: '標準' },
      { value: 'compact', label: 'コンパクト' },
      { value: 'table', label: '一覧' },
      { value: 'line', label: '1行' }
    ], value, 'view');
  }

const SKILL_TIMING_TONES = [
    [/^メジャー/, 'major'],
    [/^(マイナー|ムーブ)/, 'minor'],
    [/^リアクション/, 'reaction'],
    [/^(セットアップ|イニシアチブ|クリンナップ)/, 'process'],
    [/^(判定の|DRの)/, 'trigger']
  ];

function skillTimingTone(timing) {
    const text = normalizeText(timing);
    for (const [pattern, tone] of SKILL_TIMING_TONES) if (pattern.test(text)) return tone;
    return 'passive';
  }

function createBadge(text, tone) {
    return createElement('span', `ytar2e-badge${tone ? ` ytar2e-badge-${tone}` : ''}`, text);
  }

function createCardHead(card, title, badge, sub) {
    const head = createElement('div', 'ytar2e-card-head');
    if (badge) head.appendChild(badge);
    head.appendChild(createElement('h3', 'ytar2e-card-title', title || '(名称未設定)'));
    if (sub) head.appendChild(sub);
    card.appendChild(head);
    return head;
  }

function appendCardStats(card, entries) {
    const visible = entries.filter(entry => entry && entry[1] != null && String(entry[1]) !== '');
    if (visible.length === 0) return null;
    const stats = createElement('dl', 'ytar2e-stats');
    for (const [label, value, tone] of visible) {
      const cell = createElement('div', 'ytar2e-stat');
      cell.appendChild(createElement('dt', '', label));
      const dd = createElement('dd', tone ? `ytar2e-stat-${tone}` : '', String(value));
      dd.title = String(value);
      cell.appendChild(dd);
      stats.appendChild(cell);
    }
    card.appendChild(stats);
    return stats;
  }

function appendCardSummary(card, text) {
    if (!text) return null;
    return card.appendChild(createElement('div', 'ytar2e-card-meta ytar2e-card-summary', text));
  }

function getApplySlotsForTarget(item, target) {
    const targetSlots = searchTargetSlots(target);
    const candidates = targetSlots.length > 0 ? targetSlots : SLOT_ORDER;
    return candidates.filter(slot => isCompatible(item, slot));
  }

function createEquipmentCard(item, variant) {
    const card = createElement('div', 'ytar2e-card');
    if (variant) card.classList.add(`ytar2e-card-${variant}`);
    const typeLabel = [normalizeText(item.type), normalizeText(item.usage) && item.usage !== item.type ? item.usage : ''].filter(Boolean).join(' · ');
    const level = toNonNegativeInteger(item.equipLevel);
    let levelBadge = null;
    if (level > 0) {
      const warn = shouldWarnEquipmentLevel(item);
      levelBadge = createBadge(`Lv${level}`, warn ? 'warn' : 'outline');
      levelBadge.title = warn ? `装備Lvが現在のキャラクターLv（${getCurrentCharacterLevel()}）を超えています` : EQUIPMENT_LEVEL_LABEL;
      if (warn) levelBadge.prepend(createIcon('alert'));
    }
    createCardHead(card, item.name, typeLabel ? createBadge(typeLabel) : null, levelBadge);
    appendCardSummary(card, equipmentMeta(item));
    const statDefs = [['acc', '命中'], ['atk', '攻撃'], ['eva', '回避'], ['def', '物防'], ['mdef', '魔防'], ['ini', '行動'], ['move', '移動']];
    const stats = [['重量', String(toInteger(item.weight))]];
    for (const [key, label] of statDefs) {
      const value = toInteger(item[key]);
      if (value !== 0) stats.push([label, formatNumber(value), value < 0 ? 'minus' : '']);
    }
    if (!isSkillEmptyMarker(item.range)) stats.push(['射程', item.range]);
    if (toInteger(item.price) !== 0) stats.push(['価格', `${toInteger(item.price)}G`]);
    appendCardStats(card, stats);
    const description = equipmentDescription(item);
    if (description) card.appendChild(createElement('div', 'ytar2e-card-note', description));
    const link = linkInfo(item);
    if (hasLinkInfo(item)) {
      const threshold = toNonNegativeInteger(link.threshold);
      const label = threshold > 0 ? `リンク: ${link.tag || '未設定'}（${threshold}個）` : `リンク: ${link.tag || '未設定'}`;
      card.appendChild(createElement('div', 'ytar2e-card-note ytar2e-card-subnote', normalizeText(link.effect) ? `${label} / ${link.effect}` : label));
    }
    const tags = [
      normalizeBoolean(item.magicItem) ? 'マジックアイテム' : '',
      item.region,
      normalizeText(item.classRestriction) ? `制限: ${item.classRestriction}` : '',
      formatSlotsLabel(item.slots)
    ].filter(Boolean).join(' / ');
    if (tags) card.appendChild(createElement('div', 'ytar2e-card-meta ytar2e-card-tags', tags));
    return card;
  }

function createSkillCard(item, variant) {
    const card = createElement('div', 'ytar2e-card');
    if (variant) card.classList.add(`ytar2e-card-${variant}`);
    const timing = normalizeText(item.timing);
    const sl = createElement('span', 'ytar2e-card-sub', `SL${typeof item.slMax === 'string' && normalizeText(item.slMax) ? item.slMax : skillMaxLevel(item)}`);
    sl.title = 'SL上限';
    createCardHead(card, item.name, timing ? createBadge(timing, skillTimingTone(timing)) : null, sl);
    appendCardSummary(card, skillMeta(item));
    const show = value => (isSkillEmptyMarker(value) ? '―' : String(value));
    appendCardStats(card, [
      ['判定', show(item.roll)],
      ['対象', show(item.target)],
      ['射程', show(item.range)],
      ['コスト', normalizeText(item.cost) === '' ? '0' : String(item.cost)],
      ['制限', show(item.reqd)]
    ]);
    if (item.effect) {
      card.appendChild(createElement('div', 'ytar2e-card-note ytar2e-skill-effect', item.effect));
    }
    const tag = skillTag(item);
    if (tag) card.appendChild(createElement('div', 'ytar2e-card-meta ytar2e-card-tags', tag));
    return card;
  }

function createInventoryItemCard(item, variant) {
    const card = createElement('div', 'ytar2e-card');
    if (variant) card.classList.add(`ytar2e-card-${variant}`);
    const badgeText = normalizeText(item.type) || inventoryKindLabel(item.kind);
    const level = createElement('span', 'ytar2e-card-sub', `Lv${formatInventoryLevel(item.level)}`);
    createCardHead(card, item.name, badgeText ? createBadge(badgeText) : null, level);
    appendCardSummary(card, itemMeta(item));
    const storage = storageInfo(item);
    appendCardStats(card, [
      ['重量', formatInventoryNumber(item.weight)],
      ['価格', formatInventoryPrice(item.price)],
      normalizeText(item.mountType) ? ['サイズ', item.mountType] : null,
      toNonNegativeInteger(storage.capacityBonus) > 0 ? ['収納', `+${toNonNegativeInteger(storage.capacityBonus)}`] : null
    ]);
    if (item.effect) {
      card.appendChild(createElement('div', 'ytar2e-card-note', item.effect));
    }
    if (normalizeText(storage.note)) {
      card.appendChild(createElement('div', 'ytar2e-card-note ytar2e-card-subnote', `収納メモ: ${storage.note}`));
    }
    card.appendChild(createElement('div', 'ytar2e-card-meta ytar2e-card-tags', itemTag(item)));
    return card;
  }
