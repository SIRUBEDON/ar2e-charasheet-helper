'use strict';




function appendFilterMultiSelect(parent, labelText, filterObject, key, options, onChange) {
    if (!options.some(option => normalizeText(typeof option === 'object' ? option.value : option))) return null;
    const wrap = createElement('details', 'ytar2e-multi-filter ytar2e-filter-group');
    const values = new Set(normalizeFilterValues(filterObject[key]));
    const optionLabels = new Map(options.map(optionDef => [
      typeof optionDef === 'object' ? optionDef.value : optionDef,
      typeof optionDef === 'object' ? optionDef.label : optionDef
    ]));
    const summaryText = () => summarizeFilterValues(
      normalizeFilterValues(filterObject[key]).map(value => optionLabels.get(value) || value)
    );
    wrap.open = values.size > 0;
    const summary = createSummaryState(labelText, values.size, summaryText());
    wrap.appendChild(summary);
    const checks = createElement('div', 'ytar2e-checks ytar2e-filter-checks');
    for (const optionDef of options) {
      const optionValue = typeof optionDef === 'object' ? optionDef.value : optionDef;
      const optionLabel = typeof optionDef === 'object' ? optionDef.label : optionDef;
      if (!normalizeText(optionValue)) continue;
      const label = createElement('label', `ytar2e-check ytar2e-filter-pill${values.has(optionValue) ? ' ytar2e-active' : ''}`);
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.name = `filter-${key}`;
      checkbox.value = optionValue;
      checkbox.checked = values.has(optionValue);
      checkbox.addEventListener('change', () => {
        const next = normalizeFilterValues(filterObject[key]);
        if (checkbox.checked) {
          next.push(checkbox.value);
        } else {
          const index = next.indexOf(checkbox.value);
          if (index >= 0) next.splice(index, 1);
        }
        setFilterValues(filterObject, key, next);
        label.classList.toggle('ytar2e-active', checkbox.checked);
        updateSummaryState(summary, normalizeFilterValues(filterObject[key]).length, summaryText());
        onChange();
      });
      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(filterDisplayValue(optionLabel)));
      checks.appendChild(label);
    }
    wrap.appendChild(checks);
    parent.appendChild(wrap);
    return wrap;
  }



function appendFilterRange(parent, labelText, filterObject, key, placeholders, onChange) {
    const wrap = createElement('div', 'ytar2e-range-filter');
    const label = createElement('div', 'ytar2e-range-label', labelText);
    const inputs = createElement('div', 'ytar2e-range-inputs');
    const minInput = createElement('input', 'ytar2e-input ytar2e-range-input');
    const maxInput = createElement('input', 'ytar2e-input ytar2e-range-input');
    minInput.type = 'number';
    maxInput.type = 'number';
    minInput.setAttribute('inputmode', 'numeric');
    maxInput.setAttribute('inputmode', 'numeric');
    minInput.name = `filter-${key}Min`;
    maxInput.name = `filter-${key}Max`;
    minInput.value = filterObject[`${key}Min`] || '';
    maxInput.value = filterObject[`${key}Max`] || '';
    minInput.placeholder = placeholders?.[0] || '下限';
    maxInput.placeholder = placeholders?.[1] || '上限';
    minInput.setAttribute('aria-label', `${labelText}下限`);
    maxInput.setAttribute('aria-label', `${labelText}上限`);
    const error = createElement('div', 'ytar2e-range-error');
    error.setAttribute('aria-live', 'polite');
    const notify = debounce(() => { if (wrap.isConnected) onChange(); }, SEARCH_RENDER_DELAY);
    const syncActive = () => {
      const invalid = minInput.value !== '' && maxInput.value !== '' && Number(minInput.value) > Number(maxInput.value);
      error.textContent = invalid ? '下限は上限以下にしてください' : '';
      minInput.setAttribute('aria-invalid', String(invalid));
      maxInput.setAttribute('aria-invalid', String(invalid));
      wrap.classList.toggle('ytar2e-active', hasFilterValue(filterObject[`${key}Min`]) || hasFilterValue(filterObject[`${key}Max`]));
    };
    minInput.addEventListener('input', () => {
      filterObject[`${key}Min`] = minInput.value;
      syncActive();
      notify();
    });
    maxInput.addEventListener('input', () => {
      filterObject[`${key}Max`] = maxInput.value;
      syncActive();
      notify();
    });
    inputs.appendChild(minInput);
    inputs.appendChild(createElement('span', 'ytar2e-range-separator', '〜'));
    inputs.appendChild(maxInput);
    wrap.appendChild(label);
    wrap.appendChild(inputs);
    wrap.appendChild(error);
    syncActive();
    parent.appendChild(wrap);
    return wrap;
  }

function appendFilterRangeGroup(parent, labelText, filterObject, keys, labels, placeholders, onChange) {
    const details = createElement('details', 'ytar2e-filter-group ytar2e-range-filter-group');
    const rangeCount = () => activeRangeFilterCount(filterObject, keys);
    const rangeSummary = () => summarizeRangeFilters(filterObject, keys, labels);
    const summary = createSummaryState(labelText, rangeCount(), rangeSummary());
    details.open = rangeCount() > 0;
    details.appendChild(summary);
    const grid = createElement('div', 'ytar2e-range-grid');
    const handleRangeChange = () => {
      updateSummaryState(summary, rangeCount(), rangeSummary());
      onChange();
    };
    for (const key of keys) {
      appendFilterRange(grid, labels[key] || key, filterObject, key, placeholders?.[key], handleRangeChange);
    }
    details.appendChild(grid);
    parent.appendChild(details);
    return details;
  }

function appendFilterChip(parent, text, onClear) {
    const chip = createElement('button', 'ytar2e-chip', `${text} ×`);
    chip.type = 'button';
    chip.addEventListener('click', onClear);
    parent.appendChild(chip);
  }

function renderFilterChips(parent, entries, onChange) {
    const active = entries.filter(entry => hasFilterValue(entry.value));
    if (active.length === 0) return;
    const wrap = createElement('div', 'ytar2e-filter-chips');
    for (const entry of active) {
      if (Array.isArray(entry.value)) {
        for (const value of normalizeFilterValues(entry.value)) {
          const displayValue = entry.formatValue ? entry.formatValue(value) : value;
          appendFilterChip(wrap, `${entry.label}: ${filterDisplayValue(displayValue)}`, () => {
            if (entry.clearValue) {
              entry.clearValue(value);
            } else {
              entry.clear();
            }
            onChange();
          });
        }
      } else {
        appendFilterChip(wrap, `${entry.label}: ${filterDisplayValue(entry.value)}`, () => {
          entry.clear();
          onChange();
        });
      }
    }
    parent.appendChild(wrap);
  }

function createFilterSummary(count) {
    return createSummaryState('絞り込み', count, '');
  }

function createSummaryState(labelText, count, detailText) {
    const summary = createElement('summary');
    const main = createElement('span', 'ytar2e-summary-main');
    main.appendChild(createElement('span', 'ytar2e-summary-label', labelText));
    main.appendChild(createElement('span', 'ytar2e-summary-values'));
    summary.appendChild(main);
    updateSummaryState(summary, count, detailText);
    return summary;
  }

function updateSummaryState(summary, count, detailText) {
    const detail = summary.querySelector('.ytar2e-summary-values');
    if (detail) {
      detail.textContent = detailText || '';
      detail.hidden = !detailText;
    }
    summary.classList.toggle('ytar2e-summary-active', count > 0);
    updateSummaryCount(summary, count);
  }

function updateSummaryCount(summary, count) {
    const existing = summary.querySelector('.ytar2e-count-badge');
    if (existing) existing.remove();
    if (count > 0) {
      summary.appendChild(createElement('span', 'ytar2e-count-badge', String(count)));
    }
  }

function appendFilterResetAction(parent, isEnabled, onReset) {
    const actions = createElement('div', 'ytar2e-filter-actions');
    const resetButton = createElement('button', 'ytar2e-button ytar2e-button-small ytar2e-filter-reset', '条件をリセット');
    resetButton.type = 'button';
    resetButton.disabled = !isEnabled;
    resetButton.addEventListener('click', () => {
      if (resetButton.disabled) return;
      onReset();
    });
    actions.appendChild(resetButton);
    parent.appendChild(actions);
    return resetButton;
  }

function renderEquipmentFilterChips(parent, onChange) {
    const filters = state.equipmentFilters;
    const entries = [
      {
        label: '検索',
        value: state.searchQuery,
        clear: () => {
          state.searchQuery = '';
        }
      },
      {
        label: '転記先',
        value: state.searchSlot === 'all' ? '' : (SEARCH_TARGETS.find(target => target.value === state.searchSlot)?.label || slotLabel(state.searchSlot)),
        clear: () => {
          state.searchSlot = 'all';
        }
      },
      {
        label: 'お気に入り',
        value: filters.favoriteOnly ? '表示中' : '',
        clear: () => {
          filters.favoriteOnly = false;
        }
      },
      {
        label: '種別',
        value: filters.type,
        clear: () => {
          clearFilterValues(filters, 'type');
        },
        clearValue: value => removeFilterValue(filters, 'type', value)
      },
      {
        label: '地域',
        value: filters.region,
        clear: () => {
          clearFilterValues(filters, 'region');
        },
        clearValue: value => removeFilterValue(filters, 'region', value)
      },
      {
        label: '装備部位',
        value: filters.usage,
        clear: () => {
          clearFilterValues(filters, 'usage');
        },
        clearValue: value => removeFilterValue(filters, 'usage', value)
      },
      {
        label: '射程',
        value: filters.range,
        clear: () => {
          clearFilterValues(filters, 'range');
        },
        clearValue: value => removeFilterValue(filters, 'range', value)
      },
      {
        label: 'マジックアイテム',
        value: filters.magicItem,
        clear: () => {
          clearFilterValues(filters, 'magicItem');
        },
        clearValue: value => removeFilterValue(filters, 'magicItem', value)
      },
      {
        label: 'リンク',
        value: filters.linkTag,
        clear: () => {
          clearFilterValues(filters, 'linkTag');
        },
        clearValue: value => removeFilterValue(filters, 'linkTag', value)
      }
    ];
    for (const key of EQUIPMENT_FILTER_NUMERIC_FIELDS) {
      entries.push({
        label: `${EQUIPMENT_NUMERIC_FIELD_LABELS[key]}下限`,
        value: filters[`${key}Min`],
        clear: () => {
          filters[`${key}Min`] = '';
        }
      });
      entries.push({
        label: `${EQUIPMENT_NUMERIC_FIELD_LABELS[key]}上限`,
        value: filters[`${key}Max`],
        clear: () => {
          filters[`${key}Max`] = '';
        }
      });
    }
    renderFilterChips(parent, entries, onChange);
  }

function renderSkillFilterChips(parent, onChange) {
    const filters = state.skillFilters;
    const entries = [
      {
        label: '検索',
        value: state.skillSearchQuery,
        clear: () => {
          state.skillSearchQuery = '';
        }
      },
      {
        label: 'お気に入り',
        value: filters.favoriteOnly ? '表示中' : '',
        clear: () => {
          filters.favoriteOnly = false;
        }
      },
      {
        label: 'タイミング',
        value: filters.timing,
        clear: () => {
          clearFilterValues(filters, 'timing');
        },
        clearValue: value => removeFilterValue(filters, 'timing', value)
      },
      {
        label: '判定',
        value: filters.roll,
        clear: () => {
          clearFilterValues(filters, 'roll');
        },
        clearValue: value => removeFilterValue(filters, 'roll', value)
      },
      {
        label: '対象',
        value: filters.target,
        clear: () => {
          clearFilterValues(filters, 'target');
        },
        clearValue: value => removeFilterValue(filters, 'target', value)
      },
      {
        label: '射程',
        value: filters.range,
        clear: () => {
          clearFilterValues(filters, 'range');
        },
        clearValue: value => removeFilterValue(filters, 'range', value)
      },
      {
        label: '使用条件',
        value: filters.reqd,
        clear: () => {
          clearFilterValues(filters, 'reqd');
        },
        clearValue: value => removeFilterValue(filters, 'reqd', value)
      },
      {
        label: '取得元',
        value: filters.source,
        clear: () => {
          clearFilterValues(filters, 'source');
        },
        clearValue: value => removeFilterValue(filters, 'source', value),
        formatValue: skillSourceLabel
      },
      {
        label: '種族',
        value: filters.raceName,
        clear: () => {
          clearFilterValues(filters, 'raceName');
        },
        clearValue: value => removeFilterValue(filters, 'raceName', value)
      },
      {
        label: '分類',
        value: filters.category,
        clear: () => {
          clearFilterValues(filters, 'category');
        },
        clearValue: value => removeFilterValue(filters, 'category', value)
      },
      {
        label: 'SL上限の最小値',
        value: filters.lvMin,
        clear: () => {
          filters.lvMin = '';
        }
      },
      {
        label: 'SL上限の最大値',
        value: filters.lvMax,
        clear: () => {
          filters.lvMax = '';
        }
      },
      {
        label: 'コスト下限',
        value: filters.costMin,
        clear: () => {
          filters.costMin = '';
        }
      },
      {
        label: 'コスト上限',
        value: filters.costMax,
        clear: () => {
          filters.costMax = '';
        }
      }
    ];
    renderFilterChips(parent, entries, onChange);
  }

function renderItemFilterChips(parent, onChange) {
    const filters = state.itemFilters;
    const entries = [
      {
        label: '検索',
        value: state.itemSearchQuery,
        clear: () => {
          state.itemSearchQuery = '';
        }
      },
      {
        label: 'お気に入り',
        value: filters.favoriteOnly ? '表示中' : '',
        clear: () => {
          filters.favoriteOnly = false;
        }
      },
      {
        label: '区分',
        value: filters.kind,
        clear: () => {
          clearFilterValues(filters, 'kind');
        },
        clearValue: value => removeFilterValue(filters, 'kind', value)
      },
      {
        label: '種別',
        value: filters.type,
        clear: () => {
          clearFilterValues(filters, 'type');
        },
        clearValue: value => removeFilterValue(filters, 'type', value)
      },
      {
        label: '乗物サイズ',
        value: filters.mountType,
        clear: () => {
          clearFilterValues(filters, 'mountType');
        },
        clearValue: value => removeFilterValue(filters, 'mountType', value)
      },
      {
        label: '収納タイプ',
        value: filters.storageMode,
        clear: () => {
          clearFilterValues(filters, 'storageMode');
        },
        clearValue: value => removeFilterValue(filters, 'storageMode', value)
      }
    ];
    for (const key of ITEM_FILTER_NUMERIC_FIELDS) {
      entries.push({
        label: `${ITEM_NUMERIC_FIELD_LABELS[key]}下限`,
        value: filters[`${key}Min`],
        clear: () => {
          filters[`${key}Min`] = '';
        }
      });
      entries.push({
        label: `${ITEM_NUMERIC_FIELD_LABELS[key]}上限`,
        value: filters[`${key}Max`],
        clear: () => {
          filters[`${key}Max`] = '';
        }
      });
    }
    renderFilterChips(parent, entries, onChange);
  }

function renderEquipmentFilterControls(onChange, onReset = onChange) {
    const details = createElement('details', 'ytar2e-filter-panel ytar2e-section');
    const summary = createFilterSummary(activeEquipmentFilterCount());
    let resetButton = null;
    const updatePanelState = () => {
      updateSummaryState(summary, activeEquipmentFilterCount(), '');
      if (resetButton) resetButton.disabled = activeEquipmentConditionCount() === 0;
    };
    const handleChange = () => {
      updatePanelState();
      onChange();
    };
    details.appendChild(summary);
    resetButton = appendFilterResetAction(details, activeEquipmentConditionCount() > 0, () => {
      resetEquipmentConditions();
      onReset();
    });
    const filters = state.equipmentFilters;
    const selectGrid = createElement('div', 'ytar2e-grid ytar2e-section');
    appendFilterMultiSelect(selectGrid, '種別', filters, 'type', optionDefs([...TYPE_OPTIONS, ...state.equipment.map(item => item.type)]), handleChange);
    appendFilterMultiSelect(selectGrid, '地域', filters, 'region', optionDefs([...EQUIPMENT_REGIONS, ...state.equipment.map(item => item.region)]), handleChange);
    appendFilterMultiSelect(selectGrid, '装備部位', filters, 'usage', optionDefs([...USAGE_OPTIONS, ...state.equipment.map(item => item.usage)]), handleChange);
    appendFilterMultiSelect(selectGrid, '射程', filters, 'range', optionDefs([...RANGES, ...state.equipment.map(item => item.range)]), handleChange);
    appendFilterMultiSelect(selectGrid, 'マジックアイテム', filters, 'magicItem', optionDefs(['マジックアイテム']), handleChange);
    appendFilterMultiSelect(selectGrid, 'リンク', filters, 'linkTag', optionDefs(state.equipment.map(item => linkInfo(item).tag)), handleChange);
    details.appendChild(selectGrid);

    appendFilterRangeGroup(details, '詳細条件', filters, EQUIPMENT_FILTER_NUMERIC_FIELDS, EQUIPMENT_NUMERIC_FIELD_LABELS, EQUIPMENT_RANGE_PLACEHOLDERS, handleChange);
    return details;
  }

function renderSkillFilterControls(onChange, onReset = onChange) {
    const details = createElement('details', 'ytar2e-filter-panel ytar2e-section');
    const summary = createFilterSummary(activeSkillFilterCount());
    let resetButton = null;
    const updatePanelState = () => {
      updateSummaryState(summary, activeSkillFilterCount(), '');
      if (resetButton) resetButton.disabled = activeSkillConditionCount() === 0;
    };
    const handleChange = () => {
      updatePanelState();
      onChange();
    };
    details.appendChild(summary);
    resetButton = appendFilterResetAction(details, activeSkillConditionCount() > 0, () => {
      resetSkillConditions();
      onReset();
    });
    const filters = state.skillFilters;
    const selectGrid = createElement('div', 'ytar2e-grid ytar2e-section');
    appendFilterMultiSelect(selectGrid, 'タイミング', filters, 'timing', optionDefs([...SKILL_TIMINGS, ...state.skills.map(item => item.timing)]), handleChange);
    appendFilterMultiSelect(selectGrid, '判定', filters, 'roll', optionDefs([...SKILL_ROLLS, ...state.skills.map(item => item.roll)]), handleChange);
    appendFilterMultiSelect(selectGrid, '対象', filters, 'target', optionDefs([...SKILL_TARGETS, ...state.skills.map(item => item.target)]), handleChange);
    appendFilterMultiSelect(selectGrid, '射程', filters, 'range', optionDefs([...SKILL_RANGES, ...state.skills.map(item => item.range)]), handleChange);
    appendFilterMultiSelect(selectGrid, '使用条件', filters, 'reqd', optionDefs([...SKILL_REQDS, ...state.skills.map(item => item.reqd)]), handleChange);
    appendFilterMultiSelect(selectGrid, '取得元', filters, 'source', getSkillSourceOptions(), handleChange);
    appendFilterMultiSelect(selectGrid, '種族', filters, 'raceName', optionDefs(getSkillRaceOptions()), handleChange);
    appendFilterMultiSelect(selectGrid, '分類', filters, 'category', optionDefs(['―', ...SKILL_CATEGORIES.filter(Boolean), ...state.skills.map(item => item.category)]), handleChange);
    details.appendChild(selectGrid);

    appendFilterRangeGroup(details, '詳細条件', filters, ['lv', 'cost'], { lv: 'SL上限', cost: 'コスト' }, SKILL_RANGE_PLACEHOLDERS, handleChange);
    return details;
  }

function renderItemFilterControls(onChange, onReset = onChange) {
    const details = createElement('details', 'ytar2e-filter-panel ytar2e-section');
    const summary = createFilterSummary(activeItemFilterCount());
    let resetButton = null;
    const updatePanelState = () => {
      updateSummaryState(summary, activeItemFilterCount(), '');
      if (resetButton) resetButton.disabled = activeItemConditionCount() === 0;
    };
    const handleChange = () => {
      updatePanelState();
      onChange();
    };
    details.appendChild(summary);
    resetButton = appendFilterResetAction(details, activeItemConditionCount() > 0, () => {
      resetItemConditions();
      onReset();
    });
    const filters = state.itemFilters;
    const selectGrid = createElement('div', 'ytar2e-grid ytar2e-section');
    appendFilterMultiSelect(selectGrid, '区分', filters, 'kind', optionDefs([...INVENTORY_KIND_OPTIONS.map(option => option.label), ...state.items.map(item => inventoryKindLabel(item.kind))]), handleChange);
    appendFilterMultiSelect(selectGrid, '種別', filters, 'type', optionDefs([...INVENTORY_TYPE_OPTIONS, ...state.items.map(item => item.type)]), handleChange);
    appendFilterMultiSelect(selectGrid, '乗物サイズ', filters, 'mountType', optionDefs([...MOUNT_TYPE_OPTIONS, ...state.items.map(item => item.mountType)]), handleChange);
    appendFilterMultiSelect(selectGrid, '収納タイプ', filters, 'storageMode', optionDefs([...STORAGE_MODE_OPTIONS.map(option => option.label), ...state.items.map(item => storageModeLabel(itemStorageMode(item)))]), handleChange);
    details.appendChild(selectGrid);

    appendFilterRangeGroup(details, '詳細条件', filters, ITEM_FILTER_NUMERIC_FIELDS, ITEM_NUMERIC_FIELD_LABELS, ITEM_RANGE_PLACEHOLDERS, handleChange);
    return details;
  }
