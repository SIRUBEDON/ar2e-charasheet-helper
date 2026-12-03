'use strict';


const STORAGE_KEYS = {
    equipment: 'ytar2e_equipment_document_v1',
    skill: 'ytar2e_skill_document_v1',
    item: 'ytar2e_item_document_v1',
    favorites: 'ytar2e_favorites_v1',
    characterLevelOverride: 'ytar2e_character_level_override_v1'
  };

const CURRENT_SCHEMA_VERSION = 2;



const SEARCH_RENDER_DELAY = 200;

const RESULT_PAGE_SIZE = 50;

const PAGE_FUNCTION_REQUEST_EVENT = 'ytar2e:call-page-function';

const HANDLE_DB_NAME = 'ytar2e-equipment-helper';





const PANEL_WIDTH_STORAGE_KEY = 'ytar2e_panel_width_v1';

const PANEL_COLLAPSED_STORAGE_KEY = 'ytar2e_panel_collapsed_v1';

const VIEW_MODES_STORAGE_KEY = 'ytar2e_view_modes_v1';

const VIEW_MODE_VALUES = ['card', 'compact', 'table', 'line'];

const KIND_LABELS = {
    equipment: '装備',
    skill: 'スキル',
    item: 'アイテム'
  };

const NUMERIC_FIELDS = ['weight', 'acc', 'atk', 'eva', 'def', 'mdef', 'ini', 'move', 'price'];

const NUMERIC_FIELD_LABELS = {
    weight: '重量',
    acc: '命中',
    atk: '攻撃',
    eva: '回避',
    def: '物防',
    mdef: '魔防',
    ini: '行動',
    move: '移動',
    price: '価格'
  };

const EQUIPMENT_LEVEL_FIELD = 'equipLevel';

const EQUIPMENT_LEVEL_LABEL = '装備Lv';

const EQUIPMENT_FILTER_NUMERIC_FIELDS = [EQUIPMENT_LEVEL_FIELD, ...NUMERIC_FIELDS];

const EQUIPMENT_NUMERIC_FIELD_LABELS = {
    [EQUIPMENT_LEVEL_FIELD]: EQUIPMENT_LEVEL_LABEL,
    ...NUMERIC_FIELD_LABELS
  };

const EQUIPMENT_RANGE_PLACEHOLDERS = {
    [EQUIPMENT_LEVEL_FIELD]: ['1', '10'],
    weight: ['0', '20'],
    acc: ['-2', '2'],
    atk: ['0', '30'],
    eva: ['-2', '2'],
    def: ['0', '30'],
    mdef: ['0', '20'],
    ini: ['-2', '2'],
    move: ['-5', '5'],
    price: ['0', '5000']
  };

const RANGES = ['―', '10m', '20m', '30m', '至近', '効果参照'];

const WEAPON_TYPES = ['格闘', '短剣', '長剣', '両手剣', '斧', '打撃', '槍', '鞭', '弓', '刀', '魔導銃', '錬金銃', '錬金術', '召喚具', '魔導剣', '盾'];

const WEAPON_USAGES = ['片', '片（両）', '両', '双'];

const ARMOUR_USAGES = ['胴部', '全身'];

const EQUIPMENT_REGIONS = [
    '',
    'エリンディル大陸西方',
    'エリンディル大陸東方',
    'アルディオン大陸東方',
    'アースラン',
    'マジェラニカ大陸'
  ];

const TYPE_OPTIONS = [...WEAPON_TYPES, '防具', '装身具'];

const USAGE_OPTIONS = [...WEAPON_USAGES, '頭部', ...ARMOUR_USAGES, '補助防具', '装身具'];

const SEARCH_TARGETS = [
    { value: 'all', label: 'すべて' },
    { value: 'HandEither', label: '右手/左手', slots: ['HandR', 'HandL'] },
    ...['HandR', 'HandL', 'Head', 'Body', 'Sub', 'Other'].map(slot => ({ value: slot, label: null, slots: [slot] }))
  ];

const EQUIPMENT_MULTI_FILTER_KEYS = ['type', 'region', 'usage', 'range', 'magicItem', 'linkTag'];

const SKILL_MULTI_FILTER_KEYS = ['timing', 'roll', 'target', 'range', 'reqd', 'source', 'raceName', 'category'];

const ITEM_MULTI_FILTER_KEYS = ['kind', 'type', 'mountType', 'storageMode'];

const EQUIPMENT_SORT_OPTIONS = [
    { value: 'typeLevelPrice', label: '種別＞装備Lv＞金額' },
    { value: 'favorite', label: 'お気に入り優先' },
    { value: 'nameAsc', label: '名称 あいうえお順' },
    { value: 'nameDesc', label: '名称 逆順' },
    { value: 'typeName', label: '種別＞名称' },
    { value: 'levelAsc', label: '装備Lv 低→高' },
    { value: 'levelDesc', label: '装備Lv 高→低' },
    { value: 'priceAsc', label: '金額 低→高' },
    { value: 'priceDesc', label: '金額 高→低' },
    { value: 'addedOld', label: '追加順 古い順' },
    { value: 'addedNew', label: '追加順 新しい順' }
  ];

const EQUIPMENT_INPUT_PRESETS = [
    { value: 'weapon-one-hand', label: '片手武器', fields: { slots: ['HandR', 'HandL'], range: '至近', usage: '片' } },
    { value: 'weapon-two-hand', label: '両手武器', fields: { slots: ['HandR', 'HandL'], range: '至近', usage: '両' } },
    { value: 'weapon-ranged', label: '射撃武器', fields: { slots: ['HandR', 'HandL'], range: '20m', usage: '両' } },
    { value: 'shield', label: '盾', fields: { slots: ['HandR', 'HandL'], type: '盾', range: '―', usage: '片' } },
    { value: 'armor-head', label: '頭部防具', fields: { slots: ['Head'], type: '防具', range: '―', usage: '頭部' } },
    { value: 'armor-body', label: '胴部防具', fields: { slots: ['Body'], type: '防具', range: '―', usage: '胴部' } },
    { value: 'armor-fullbody', label: '全身防具', fields: { slots: ['Body'], type: '防具', range: '―', usage: '全身' } },
    { value: 'armor-sub', label: '補助防具', fields: { slots: ['Sub'], type: '防具', range: '―', usage: '補助防具' } },
    { value: 'accessory', label: '装身具', fields: { slots: ['Other'], type: '装身具', range: '―', usage: '装身具' } }
  ];

const SLOT_DEFS = {
    HandR: {
      label: '右手',
      prefix: 'armamentHandR',
      fields: ['Name', 'Weight', 'Acc', 'Atk', 'Eva', 'Def', 'MDef', 'Ini', 'Move', 'Range', 'Type', 'Usage', 'Note']
    },
    HandL: {
      label: '左手',
      prefix: 'armamentHandL',
      fields: ['Name', 'Weight', 'Acc', 'Atk', 'Eva', 'Def', 'MDef', 'Ini', 'Move', 'Range', 'Type', 'Usage', 'Note']
    },
    Head: {
      label: '頭部',
      prefix: 'armamentHead',
      fields: ['Name', 'Weight', 'Acc', 'Atk', 'Eva', 'Def', 'MDef', 'Ini', 'Move', 'Type', 'Note']
    },
    Body: {
      label: '胴部',
      prefix: 'armamentBody',
      fields: ['Name', 'Weight', 'Acc', 'Atk', 'Eva', 'Def', 'MDef', 'Ini', 'Move', 'Type', 'Usage', 'Note']
    },
    Sub: {
      label: '補助防具',
      prefix: 'armamentSub',
      fields: ['Name', 'Weight', 'Acc', 'Atk', 'Eva', 'Def', 'MDef', 'Ini', 'Move', 'Type', 'Note']
    },
    Other: {
      label: '装身具',
      prefix: 'armamentOther',
      fields: ['Name', 'Weight', 'Acc', 'Atk', 'Eva', 'Def', 'MDef', 'Ini', 'Move', 'Type', 'Note']
    }
  };

const SLOT_ORDER = ['HandR', 'HandL', 'Head', 'Body', 'Sub', 'Other'];

const HOKANJO_SLOT_DEFS = {
    HandR: { code: 'R', prefix: 'IR', battlePrefix: 'BIR', hasRange: true },
    HandL: { code: 'L', prefix: 'IL', battlePrefix: 'BIL', hasRange: true },
    Head: { code: 'H', prefix: 'IH', battlePrefix: 'BIH', hasRange: false },
    Body: { code: 'B', prefix: 'IB', battlePrefix: 'BIB', hasRange: false },
    Sub: { code: 'S', prefix: 'IS', battlePrefix: 'BIS', hasRange: false },
    Other: { code: 'A', prefix: 'IA', battlePrefix: 'BIA', hasRange: false }
  };

const SKILL_TIMINGS = [
    'パッシブ', 'ムーブ', 'マイナー', 'メジャー', 'リアクション', 'フリー', 'レガシー',
    'セットアップ', 'イニシアチブ', 'クリンナップ', '判定の直前', '判定の直後',
    'DRの直前', 'DRの直後', '《》', '戦闘不能', 'アイテム', '戦闘前', '効果参照',
    'メイキング', 'パッシブ／メイキング', '効果参照／メイキング', 'ムーブ／メイキング',
    'セットアップ／メイキング', 'イニシアチブ／メイキング', '判定の直後／メイキング'
  ];

const SKILL_ROLLS = ['―', '自動成功', '命中判定', '魔術判定', '錬金術判定', '呪歌判定', '回避判定', '筋力', '器用', '敏捷', '知力', '感知', '精神', '幸運', '効果参照'];

const SKILL_TARGETS = ['―', '自身', '単体', 'SL体', '[SL+1]体', '範囲', '範囲（選択）', '範囲（[SL×2]体）', '場面', '場面（選択）', '十字', '十字（選択）', '直線', '直線（選択）', '効果参照'];

const SKILL_RANGES = ['―', '10m', '20m', '30m', '至近', '武器', '視界', 'シーン', '効果参照'];

const SKILL_REQDS = ['―', '装備', '使用', '防御中1回', 'ラウンド1回', 'シーン1回', 'シーンSL回', 'シナリオ1回', 'シナリオSL回', '隠密'];

const SKILL_CATEGORIES = ['', '魔術', '魔術〈〉', '錬金術', '呪歌', 'ロール'];

const SKILL_RACES = [
    'ヒューリン',
    'エルダナーン',
    'ネヴァーフ',
    'フィルボル',
    'ヴァーナ',
    'ドゥアン',
    'アーシアン',
    'サハギン',
    'ネフィリム',
    'フェイ',
    'グライアイ',
    'アルカード',
    'ホブゴブリン',
    'ホーカスポーカス',
    'ジェルボア',
    'ドゥームガード',
    'ディーバ',
    'レムレス',
    'ベスティア',
    'エクスマキナ',
    'ドラゴネット'
  ];

const SKILL_SOURCE_LABELS = {
    '': 'なし',
    general: '一般',
    race: '種族',
    style: '流派',
    faith: '天恵',
    geis: '誓約',
    add: '他スキル',
    power: 'パワー（共通）',
    another: '異才'
  };

const SKILL_SOURCE_FIXED = Object.keys(SKILL_SOURCE_LABELS);

const SKILL_ADVANCED_CLASS_SOURCES = [
    'ウォーロード', 'ナイト', 'パラディン', 'プリースト',
    'ウィザード', 'ソーサラー', 'エクスプローラー', 'スカウト'
  ];

const SKILL_FATE_CLASS_SOURCES = [
    'ドレッドノート', 'バナレット', 'クルセイダー', 'ビショップ',
    'エレメンタリスト', 'メイガス', 'ランペイジ', 'デッドアイ'
  ];

const SKILL_CLASS_SOURCES = [...SKILL_ADVANCED_CLASS_SOURCES, ...SKILL_FATE_CLASS_SOURCES];

const SKILL_FIELD_SUFFIXES = ['Name', 'Lv', 'Timing', 'Roll', 'Target', 'Range', 'Cost', 'Reqd', 'Type', 'Category', 'Note'];

const SKILL_SORT_OPTIONS = [
    { value: 'sourceTimingLvName', label: '取得元＞タイミング＞SL上限＞名称' },
    { value: 'favorite', label: 'お気に入り優先' },
    { value: 'nameAsc', label: '名称 あいうえお順' },
    { value: 'nameDesc', label: '名称 逆順' },
    { value: 'timingLvName', label: 'タイミング＞SL上限＞名称' },
    { value: 'lvAsc', label: 'SL上限 低→高' },
    { value: 'lvDesc', label: 'SL上限 高→低' },
    { value: 'costAsc', label: 'コスト 低→高' },
    { value: 'costDesc', label: 'コスト 高→低' },
    { value: 'addedOld', label: '追加順 古い順' },
    { value: 'addedNew', label: '追加順 新しい順' }
  ];

const SKILL_INPUT_PRESETS = [
    { value: 'passive', label: 'パッシブ', fields: { slMax: 1, timing: 'パッシブ', roll: '―', target: '自身', range: '―', cost: 0, reqd: '―' } },
    { value: 'making-race', label: 'メイキング/種族', fields: { slMax: 1, timing: 'メイキング', roll: '―', target: '自身', range: '―', cost: 0, reqd: '―', source: 'race' } },
    { value: 'major-weapon', label: 'メジャー/武器攻撃', fields: { slMax: 1, timing: 'メジャー', roll: '命中判定', target: '単体', range: '武器', cost: 0, reqd: '―' } },
    { value: 'major-magic', label: 'メジャー/魔術', fields: { slMax: 1, timing: 'メジャー', roll: '魔術判定', target: '単体', range: '20m', cost: 0, reqd: '―', category: '魔術' } },
    { value: 'setup-self', label: 'セットアップ/自身', fields: { slMax: 1, timing: 'セットアップ', roll: '自動成功', target: '自身', range: '―', cost: 0, reqd: '―' } },
    { value: 'minor-self', label: 'マイナー/自身', fields: { slMax: 1, timing: 'マイナー', roll: '自動成功', target: '自身', range: '―', cost: 0, reqd: '―' } },
    { value: 'reaction-dodge', label: 'リアクション/回避', fields: { slMax: 1, timing: 'リアクション', roll: '回避判定', target: '自身', range: '―', cost: 0, reqd: '―' } },
    { value: 'before-roll', label: '判定の直前', fields: { slMax: 1, timing: '判定の直前', roll: '自動成功', target: '単体', range: '20m', cost: 0, reqd: '―' } },
    { value: 'before-dr', label: 'DRの直前', fields: { slMax: 1, timing: 'DRの直前', roll: '自動成功', target: '単体', range: '20m', cost: 0, reqd: '―' } }
  ];

const INVENTORY_KIND_OPTIONS = [
    { value: 'item', label: 'アイテム' },
    { value: 'mount', label: '乗物' }
  ];

const INVENTORY_ITEM_TYPE_OPTIONS = ['道具', 'ポーション', '食糧', '装飾品', '収納', '矢弾', 'サービス', '現代アイテム'];

const INVENTORY_MOUNT_TYPE_OPTIONS = ['乗物', 'オブジェクト', 'パーティション'];

const INVENTORY_TYPE_OPTIONS = [...INVENTORY_ITEM_TYPE_OPTIONS, ...INVENTORY_MOUNT_TYPE_OPTIONS];

const MOUNT_TYPE_OPTIONS = ['個人', '大型', '超大型'];

const ITEM_MARKER_OPTIONS = ['―'];

const ITEM_PRICE_OPTIONS = ['購入不可', '―'];

const STORAGE_MODE_OPTIONS = [
    { value: 'none', label: 'なし' },
    { value: 'capacity', label: '携帯可能重量を増やす' },
    { value: 'zeroWeight', label: '指定アイテムの重量を0扱い' }
  ];

const STORAGE_EDIT_MODE_OPTIONS = STORAGE_MODE_OPTIONS.filter(option => option.value !== 'none');

const ITEM_FILTER_NUMERIC_FIELDS = ['level', 'weight', 'price', 'storageCapacity', 'storageMaxCount'];

const ITEM_NUMERIC_FIELD_LABELS = {
    level: 'レベル',
    weight: '重量',
    price: '価格',
    storageCapacity: '収納重量',
    storageMaxCount: '収納個数'
  };

const ITEM_RANGE_PLACEHOLDERS = {
    level: ['1', '10'],
    weight: ['0', '20'],
    price: ['0', '5000'],
    storageCapacity: ['0', '20'],
    storageMaxCount: ['1', '10']
  };

const SKILL_RANGE_PLACEHOLDERS = {
    lv: ['1', '5'],
    cost: ['0', '10']
  };

const ITEM_SORT_OPTIONS = [
    { value: 'typeLevelPrice', label: '種別＞Lv＞価格' },
    { value: 'favorite', label: 'お気に入り優先' },
    { value: 'nameAsc', label: '名称 あいうえお順' },
    { value: 'nameDesc', label: '名称 逆順' },
    { value: 'kindTypeName', label: '区分＞種別＞名称' },
    { value: 'levelAsc', label: 'Lv 低→高' },
    { value: 'levelDesc', label: 'Lv 高→低' },
    { value: 'weightAsc', label: '重量 軽→重' },
    { value: 'weightDesc', label: '重量 重→軽' },
    { value: 'priceAsc', label: '価格 低→高' },
    { value: 'priceDesc', label: '価格 高→低' },
    { value: 'addedOld', label: '追加順 古い順' },
    { value: 'addedNew', label: '追加順 新しい順' }
  ];

const TOTAL_NOTE_FIELD_CANDIDATES = ['battleOtherNote', 'freeNote'];
