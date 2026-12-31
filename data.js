// ===== お弁当屋さんタイピング データ定義 =====

/**
 * 報酬設定
 * - 4文字以内の単語：100円
 * - 5〜7文字の単語：150円
 * - 8文字以上の単語：200円
 * - お弁当完成ボーナス：制限時間 +1秒（スコア加算なし）
 * ※文字数は問題として設定したひらがなの読みを基準に数える。
 * ※後から変更しやすいように一元管理
 */
const REWARD_CONFIG = {
  shortWordMax: 4,
  shortWordReward: 100,
  midWordMax: 7,
  midWordReward: 150,
  longWordReward: 200,
  bentoBonus: 0,          // お弁当完成によるスコア加算はなし
  bentoTimeBonus: 1       // お弁当完成によるタイム加算（1秒）
};

/**
 * ひらがなの文字数から報酬金額を算出する
 * @param {string} kana 
 * @returns {number}
 */
function calculateWordReward(kana) {
  const len = (kana || '').length;
  if (len <= REWARD_CONFIG.shortWordMax) {
    return REWARD_CONFIG.shortWordReward;
  } else if (len <= REWARD_CONFIG.midWordMax) {
    return REWARD_CONFIG.midWordReward;
  } else {
    return REWARD_CONFIG.longWordReward;
  }
}

/**
 * 基本のひらがな → ローマ字変換テーブル
 * 一般的な表記ゆれ（ヘボン式、訓令式、日本式）および小文字・促音に対応
 */
const KANA_ROMAJI_TABLE = {
  'あ': ['a'], 'い': ['i', 'yi'], 'う': ['u', 'wu'], 'え': ['e'], 'お': ['o'],
  'か': ['ka', 'ca'], 'き': ['ki'], 'く': ['ku', 'cu', 'qu'], 'け': ['ke'], 'こ': ['ko', 'co'],
  'さ': ['sa'], 'し': ['si', 'shi', 'ci'], 'す': ['su'], 'せ': ['se', 'ce'], 'そ': ['so'],
  'た': ['ta'], 'ち': ['ti', 'chi'], 'つ': ['tu', 'tsu'], 'て': ['te'], 'と': ['to'],
  'な': ['na'], 'に': ['ni'], 'ぬ': ['nu'], 'ね': ['ne'], 'の': ['no'],
  'は': ['ha'], 'ひ': ['hi'], 'ふ': ['hu', 'fu'], 'へ': ['he'], 'ほ': ['ho'],
  'ま': ['ma'], 'み': ['mi'], 'む': ['mu'], 'め': ['me'], 'も': ['mo'],
  'や': ['ya'], 'ゆ': ['yu'], 'よ': ['yo'],
  'ら': ['ra'], 'り': ['ri'], 'る': ['ru'], 'れ': ['re'], 'ろ': ['ro'],
  'わ': ['wa'], 'を': ['wo'], 'ん': ['n', 'nn', 'xn'],
  'が': ['ga'], 'ぎ': ['gi'], 'ぐ': ['gu'], 'げ': ['ge'], 'ご': ['go'],
  'ざ': ['za'], 'じ': ['zi', 'ji'], 'ず': ['zu'], 'ぜ': ['ze'], 'ぞ': ['zo'],
  'だ': ['da'], 'ぢ': ['di'], 'づ': ['du'], 'で': ['de'], 'ど': ['do'],
  'ば': ['ba'], 'び': ['bi'], 'ぶ': ['bu'], 'べ': ['be'], 'ぼ': ['bo'],
  'ぱ': ['pa'], 'ぴ': ['pi'], 'ぷ': ['pu'], 'ぺ': ['pe'], 'ぽ': ['po'],
  'ぁ': ['xa', 'la'], 'ぃ': ['xi', 'li'], 'ぅ': ['xu', 'lu'], 'ぇ': ['xe', 'le'], 'ぉ': ['xo', 'lo'],
  'ゃ': ['xya', 'lya'], 'ゅ': ['xyu', 'lyu'], 'ょ': ['xyo', 'lyo'],
  'っ': ['xtsu', 'xtu', 'ltsu', 'ltu'],
  'ー': ['-']
};

/**
 * 複合音（2文字のカナ）
 */
const MULTI_KANA_ROMAJI_TABLE = {
  'うぃ': ['wi', 'ui', 'uxi', 'uli'],
  'うぇ': ['we', 'ue', 'uxe', 'ule'],
  'うぉ': ['wo', 'uxo', 'ulo'],
  'きゃ': ['kya'], 'きゅ': ['kyu'], 'きょ': ['kyo'],
  'しゃ': ['sha', 'sya'], 'しゅ': ['shu', 'syu'], 'しょ': ['sho', 'syo'],
  'ちゃ': ['cha', 'tya'], 'ちゅ': ['chu', 'tyu'], 'ちょ': ['cho', 'tyo'],
  'にゃ': ['nya'], 'にゅ': ['nyu'], 'にょ': ['nyo'],
  'ひゃ': ['hya'], 'ひゅ': ['hyu'], 'ひょ': ['hyo'],
  'みゃ': ['mya'], 'みゅ': ['myu'], 'みょ': ['myo'],
  'りゃ': ['rya'], 'りゅ': ['ryu'], 'りょ': ['ryo'],
  'ぎゃ': ['gya'], 'ぎゅ': ['gyu'], 'ぎょ': ['gyo'],
  'じゃ': ['ja', 'zya', 'jya'], 'じゅ': ['ju', 'zyu', 'jyu'], 'じょ': ['jo', 'zyo', 'jyo'],
  'びゃ': ['bya'], 'びゅ': ['byu'], 'びょ': ['byo'],
  'ぴゃ': ['pya'], 'ぴゅ': ['pyu'], 'ぴょ': ['pyo'],
};

/**
 * かな文字列から許容される全ローマ字候補を展開・生成
 * @param {string} kana 
 * @param {string} defaultRomaji 
 * @param {string[]} customCandidates 
 * @returns {string[]}
 */
function generateRomajiCandidatesFromKana(kana, defaultRomaji = '', customCandidates = []) {
  const candidatesSet = new Set();

  if (defaultRomaji) {
    candidatesSet.add(defaultRomaji.toLowerCase());
  }
  if (Array.isArray(customCandidates)) {
    customCandidates.forEach(c => candidatesSet.add(c.toLowerCase()));
  }

  function expandKana(idx, currentStr) {
    if (idx >= kana.length) {
      candidatesSet.add(currentStr);
      return;
    }

    const ch = kana[idx];
    const nextCh = idx + 1 < kana.length ? kana[idx + 1] : null;
    const twoChars = nextCh ? (ch + nextCh) : null;

    // 2文字複合音チェック（例: 「うぃ」「しゃ」など）
    if (twoChars && MULTI_KANA_ROMAJI_TABLE[twoChars]) {
      MULTI_KANA_ROMAJI_TABLE[twoChars].forEach(pat => {
        expandKana(idx + 2, currentStr + pat);
      });
    }

    // 促音「っ」
    if (ch === 'っ' && nextCh) {
      // 促音の次の文字が複合音の場合のチェック
      const threeChars = idx + 2 < kana.length ? (nextCh + kana[idx + 2]) : null;
      if (threeChars && MULTI_KANA_ROMAJI_TABLE[threeChars]) {
        MULTI_KANA_ROMAJI_TABLE[threeChars].forEach(pat => {
          expandKana(idx + 3, currentStr + pat[0] + pat);
        });
      }

      const nextPatterns = KANA_ROMAJI_TABLE[nextCh];
      if (nextPatterns) {
        nextPatterns.forEach(pat => {
          const firstConsonant = pat[0];
          expandKana(idx + 2, currentStr + firstConsonant + pat);
        });
        expandKana(idx + 1, currentStr + 'xtsu');
        expandKana(idx + 1, currentStr + 'xtu');
        expandKana(idx + 1, currentStr + 'ltsu');
        expandKana(idx + 1, currentStr + 'ltu');
        return;
      }
    }

    // 長音「ー」：のばしぼう（-）
    if (ch === 'ー') {
      expandKana(idx + 1, currentStr + '-');
      return;
    }

    // 「ん」
    if (ch === 'ん') {
      if (idx === kana.length - 1) {
        expandKana(idx + 1, currentStr + 'nn');
        expandKana(idx + 1, currentStr + 'xn');
      } else {
        expandKana(idx + 1, currentStr + 'n');
        expandKana(idx + 1, currentStr + 'nn');
      }
      return;
    }

    // 通常の1文字
    const patterns = KANA_ROMAJI_TABLE[ch] || [ch];
    patterns.forEach(pat => {
      expandKana(idx + 1, currentStr + pat);
    });
  }

  expandKana(0, '');
  return Array.from(candidatesSet);
}

/**
 * 具材データ一覧
 * A〜Fの6種類のお弁当で使用される全具材
 */
const INGREDIENTS = [
  // A：みそづけたんぽ弁当
  {
    id: 'misozuketanpo',
    name: 'みそづけたんぽ',
    kana: 'みそづけたんぽ',
    defaultRomaji: 'misozuketanpo',
    emoji: '🍢',
    imagePath: '',
    color: '#d97706',
    customCandidates: ['misoduketanpo']
  },
  {
    id: 'tamagoyaki',
    name: 'たまご焼き',
    kana: 'たまごやき',
    defaultRomaji: 'tamagoyaki',
    emoji: '🍳',
    imagePath: 'images/ingredients/tamagoyaki.png',
    color: '#fbbf24',
    customCandidates: ['tamagoyaci']
  },
  {
    id: 'uinna-',
    name: 'ウインナー',
    kana: 'うぃんなー',
    defaultRomaji: 'uinna-',
    emoji: '🌭',
    imagePath: 'images/ingredients/winner.png',
    color: '#f43f5e',
    customCandidates: ['winna-', 'uinnna-', 'winnna-']
  },

  // B：とんぶり弁当
  {
    id: 'tonburi',
    name: 'とんぶり',
    kana: 'とんぶり',
    defaultRomaji: 'tonburi',
    emoji: '🥣',
    imagePath: '',
    color: '#10b981',
    customCandidates: ['tonnburi']
  },
  {
    id: 'onigiri',
    name: 'おにぎり',
    kana: 'おにぎり',
    defaultRomaji: 'onigiri',
    emoji: '🍙',
    imagePath: 'images/ingredients/onigiri.png',
    color: '#38bdf8',
    customCandidates: ['onigiri']
  },
  {
    id: 'karaage',
    name: 'からあげ',
    kana: 'からあげ',
    defaultRomaji: 'karaage',
    emoji: '🍗',
    imagePath: 'images/ingredients/karaage.png',
    color: '#f59e0b',
    customCandidates: ['caraage']
  },
  {
    id: 'minitomato',
    name: 'ミニトマト',
    kana: 'みにとまと',
    defaultRomaji: 'minitomato',
    emoji: '🍅',
    imagePath: 'images/ingredients/tomato.png',
    color: '#ef4444',
    customCandidates: ['puchitomato', 'putitomato']
  },

  // C：やきざけ弁当
  {
    id: 'yakizake',
    name: '焼き鮭',
    kana: 'やきざけ',
    defaultRomaji: 'yakizake',
    emoji: '🐟',
    imagePath: 'images/ingredients/yakizake.png',
    color: '#f97316',
    customCandidates: ['yakisake', 'yacizake']
  },
  {
    id: 'iburigakko',
    name: 'いぶりがっこ',
    kana: 'いぶりがっこ',
    defaultRomaji: 'iburigakko',
    emoji: '🥒',
    imagePath: '',
    color: '#ca8a04',
    customCandidates: ['iburigacco']
  },
  {
    id: 'shiitake',
    name: 'しいたけ',
    kana: 'しいたけ',
    defaultRomaji: 'shiitake',
    emoji: '🍄',
    imagePath: '',
    color: '#78350f',
    customCandidates: ['siitake', 'ciitake']
  },

  // D：はんばーぐ弁当
  {
    id: 'hanba-gu',
    name: 'ハンバーグ',
    kana: 'はんばーぐ',
    defaultRomaji: 'hanba-gu',
    emoji: '🥩',
    imagePath: '',
    color: '#b45309',
    customCandidates: ['hamba-gu', 'hanba-gu', 'hanbaagu']
  },
  {
    id: 'ninjin',
    name: 'にんじん',
    kana: 'にんじん',
    defaultRomaji: 'ninjinn',
    emoji: '🥕',
    imagePath: 'images/ingredients/ninjin.png',
    color: '#fb923c',
    customCandidates: ['ninjinn', 'ninnjinn', 'ninzinn']
  },
  {
    id: 'potetosarada',
    name: 'ポテトサラダ',
    kana: 'ぽてとさらだ',
    defaultRomaji: 'potetosarada',
    emoji: '🥔',
    imagePath: '',
    color: '#eab308',
    customCandidates: ['potatosalad']
  },

  // E：えびふらい弁当
  {
    id: 'ebifurai',
    name: 'エビフライ',
    kana: 'えびふらい',
    defaultRomaji: 'ebifurai',
    emoji: '🍤',
    imagePath: '',
    color: '#f59e0b',
    customCandidates: ['ebihurai']
  },
  {
    id: 'yudetamago',
    name: 'ゆでたまご',
    kana: 'ゆでたまご',
    defaultRomaji: 'yudetamago',
    emoji: '🥚',
    imagePath: '',
    color: '#facc15',
    customCandidates: []
  },
  {
    id: 'burokkori-',
    name: 'ブロッコリー',
    kana: 'ぶろっこりー',
    defaultRomaji: 'burokkori-',
    emoji: '🥦',
    imagePath: 'images/ingredients/broccoli.png',
    color: '#22c55e',
    customCandidates: ['buroccori-']
  },
  {
    id: 'naporitan',
    name: 'ナポリタン',
    kana: 'なぽりたん',
    defaultRomaji: 'naporitann',
    emoji: '🍝',
    imagePath: '',
    color: '#ef4444',
    customCandidates: []
  },

  // F：ひないじどり弁当
  {
    id: 'hinaijidori',
    name: '比内地鶏',
    kana: 'ひないじどり',
    defaultRomaji: 'hinaijidori',
    emoji: '🍗',
    imagePath: '',
    color: '#854d0e',
    customCandidates: ['hinaizidori']
  },
  {
    id: 'junsai',
    name: 'じゅんさい',
    kana: 'じゅんさい',
    defaultRomaji: 'junsai',
    emoji: '🌿',
    imagePath: '',
    color: '#15803d',
    customCandidates: ['zyunsai', 'junnsai']
  },
  {
    id: 'sunomono',
    name: '酢の物',
    kana: 'すのもの',
    defaultRomaji: 'sunomono',
    emoji: '🥗',
    imagePath: '',
    color: '#0d9488',
    customCandidates: []
  },
  {
    id: 'renkon',
    name: 'れんこん',
    kana: 'れんこん',
    defaultRomaji: 'renkonn',
    emoji: '🪷',
    imagePath: '',
    color: '#a16207',
    customCandidates: ['rennkonn']
  },
  {
    id: 'kinpira',
    name: 'きんぴら',
    kana: 'きんぴら',
    defaultRomaji: 'kinpira',
    emoji: '🥢',
    imagePath: '',
    color: '#c2410c',
    customCandidates: ['kinnpira']
  },
  {
    id: 'ume',
    name: 'うめ',
    kana: 'うめ',
    defaultRomaji: 'ume',
    emoji: '🔴',
    imagePath: '',
    color: '#e11d48',
    customCandidates: []
  }
];

// 各具材の文字数基準の報酬と全ローマ字候補を初期化
INGREDIENTS.forEach(ing => {
  ing.kanaLength = ing.kana.length;
  ing.price = calculateWordReward(ing.kana);
  ing.allCandidates = generateRomajiCandidatesFromKana(ing.kana, ing.defaultRomaji, ing.customCandidates);
});

/**
 * 具材IDからの高速参照マップ
 */
const INGREDIENT_MAP = {};
INGREDIENTS.forEach(ing => {
  INGREDIENT_MAP[ing.id] = ing;
});

/**
 * 料理方法の選択問題データ
 * 対象の料理名・具材名と、2つの料理方法の候補（正解・不正解）
 */
const COOKING_CHOICES = {
  'shiitake': {
    targetId: 'shiitake',
    targetName: 'しいたけ',
    correctMethod: 'にる',
    correctKana: 'にる',
    correctRomaji: 'niru',
    wrongMethod: 'あげる',
    wrongKana: 'あげる',
    wrongRomaji: 'ageru'
  },
  'hanba-gu': {
    targetId: 'hanba-gu',
    targetName: 'はんばーぐ',
    correctMethod: 'やく',
    correctKana: 'やく',
    correctRomaji: 'yaku',
    wrongMethod: 'ゆでる',
    wrongKana: 'ゆでる',
    wrongRomaji: 'yuderu'
  },
  'ninjin': {
    targetId: 'ninjin',
    targetName: 'にんじん',
    correctMethod: 'きる',
    correctKana: 'きる',
    correctRomaji: 'kiru',
    wrongMethod: 'あげる',
    wrongKana: 'あげる',
    wrongRomaji: 'ageru'
  },
  'ebifurai': {
    targetId: 'ebifurai',
    targetName: 'えびふらい',
    correctMethod: 'あげる',
    correctKana: 'あげる',
    correctRomaji: 'ageru',
    wrongMethod: 'ゆでる',
    wrongKana: 'ゆでる',
    wrongRomaji: 'yuderu'
  }
};

// 選択問題用の料理方法ローマ字候補を事前生成（正解・不正解両方）
Object.values(COOKING_CHOICES).forEach(choice => {
  choice.correctCandidates = generateRomajiCandidatesFromKana(choice.correctKana, choice.correctRomaji);
  choice.wrongCandidates = generateRomajiCandidatesFromKana(choice.wrongKana, choice.wrongRomaji);
  choice.allCandidates = [...choice.correctCandidates];
});

/**
 * お弁当レシピデータ (A〜Fの6種類)
 * 各お弁当には3つの枠（slots）がある。
 * 「または」「いずれか」の枠は ingredientIds 配列に候補具材を登録。
 */
const RECIPES = [
  {
    id: 'bento_a',
    code: 'A',
    name: 'A：みそづけたんぽ弁当',
    shortName: 'A弁当',
    emoji: '🍱',
    imagePath: 'images/bento/bento_a.png',
    color: '#f59e0b',
    slots: [
      { id: 'slot_1', name: 'みそづけたんぽ', ingredientIds: ['misozuketanpo'] },
      { id: 'slot_2', name: 'たまごやき', ingredientIds: ['tamagoyaki'] },
      { id: 'slot_3', name: 'うぃんなー', ingredientIds: ['uinna-'] }
    ]
  },
  {
    id: 'bento_b',
    code: 'B',
    name: 'B：とんぶり弁当',
    shortName: 'B弁当',
    emoji: '🍱',
    imagePath: 'images/bento/bento_b.png',
    color: '#06b6d4',
    slots: [
      { id: 'slot_1', name: 'とんぶり / おにぎり', ingredientIds: ['tonburi', 'onigiri'] },
      { id: 'slot_2', name: 'からあげ', ingredientIds: ['karaage'] },
      { id: 'slot_3', name: 'みにとまと', ingredientIds: ['minitomato'] }
    ]
  },
  {
    id: 'bento_c',
    code: 'C',
    name: 'C：やきざけ弁当',
    shortName: 'C弁当',
    emoji: '🍱',
    imagePath: 'images/bento/bento_c.png',
    color: '#f97316',
    slots: [
      { id: 'slot_1', name: 'やきざけ', ingredientIds: ['yakizake'] },
      { id: 'slot_2', name: 'いぶりがっこ', ingredientIds: ['iburigakko'] },
      { id: 'slot_3', name: 'しいたけ', ingredientIds: ['shiitake'] }
    ]
  },
  {
    id: 'bento_d',
    code: 'D',
    name: 'D：はんばーぐ弁当',
    shortName: 'D弁当',
    emoji: '🍱',
    imagePath: '',
    color: '#eab308',
    slots: [
      { id: 'slot_1', name: 'はんばーぐ', ingredientIds: ['hanba-gu'] },
      { id: 'slot_2', name: 'にんじん', ingredientIds: ['ninjin'] },
      { id: 'slot_3', name: 'ぽてとさらだ', ingredientIds: ['potetosarada'] }
    ]
  },
  {
    id: 'bento_e',
    code: 'E',
    name: 'E：えびふらい弁当',
    shortName: 'E弁当',
    emoji: '🍱',
    imagePath: '',
    color: '#ec4899',
    slots: [
      { id: 'slot_1', name: 'えびふらい', ingredientIds: ['ebifurai'] },
      { id: 'slot_2', name: 'ゆでたまご', ingredientIds: ['yudetamago'] },
      { id: 'slot_3', name: 'ぶろっこりー / なぽりたん', ingredientIds: ['burokkori-', 'naporitan'] }
    ]
  },
  {
    id: 'bento_f',
    code: 'F',
    name: 'F：ひないじどり弁当',
    shortName: 'F弁当',
    emoji: '🍱',
    imagePath: '',
    color: '#a855f7',
    slots: [
      { id: 'slot_1', name: 'ひないじどり', ingredientIds: ['hinaijidori'] },
      { id: 'slot_2', name: 'じゅんさい / すのもの / れんこん / きんぴら', ingredientIds: ['junsai', 'sunomono', 'renkon', 'kinpira'] },
      { id: 'slot_3', name: 'うめ', ingredientIds: ['ume'] }
    ]
  }
];

const RECIPE_MAP = {};
RECIPES.forEach(rec => {
  RECIPE_MAP[rec.id] = rec;
});

/**
 * ゲーム基本設定
 */
const GAME_CONFIG = {
  gameDuration: 90,                  // プレイ時間（秒）
  timerWarningAt: 10,                // 警告表示秒数
  choiceQuestionProbability: 0.10,   // 3問目以降の選択問題の出題確率 (10%)
  shortWordMaxForFirstTwo: 4         // 最初の2問の最大文字数 (4文字以内)
};

/**
 * 具材ID -> images/guzai/ 画像パス マッピング
 */
const GUZAI_IMAGE_MAP = {
  misozuketanpo: 'images/guzai/kiritanpo.png',
  tamagoyaki: 'images/guzai/tamagoyaki.png',
  'uinna-': 'images/guzai/takosanuxinnna.png',
  tonburi: 'images/guzai/tonburinoonigiri.png',
  onigiri: 'images/guzai/tonburinoonigiri.png',
  karaage: 'images/guzai/karaage.png',
  minitomato: 'images/guzai/minitomato.png',
  yakizake: 'images/guzai/yakizake.png',
  iburigakko: 'images/guzai/iburigakko.png',
  shiitake: 'images/guzai/siitake.png',
  'hanba-gu': 'images/guzai/hanba-gu.png',
  ninjin: 'images/guzai/ninzin.png',
  potetosarada: 'images/guzai/potetosarada.png',
  ebifurai: 'images/guzai/ebihurai.png',
  yudetamago: 'images/guzai/yudetamago.png',
  'burokkori-': 'images/guzai/burokkori-.png',
  naporitan: 'images/guzai/naporitan.png',
  hinaijidori: 'images/guzai/hinaizidori.png',
  junsai: 'images/guzai/zyunsainosunomono.png',
  sunomono: 'images/guzai/zyunsainosunomono.png',
  renkon: 'images/guzai/renkonnokinpira.png',
  kinpira: 'images/guzai/renkonnokinpira.png',
  ume: 'images/guzai/ume.png'
};

/**
 * レシピID -> テーブル上の作り途中弁当レイヤー & 完成時miseru画像 マッピング
 * 対応:
 *   bento_a (みそづけたんぽ弁当) -> B
 *   bento_b (とんぶり弁当)       -> A
 *   bento_c (やきざけ弁当)       -> D
 *   bento_d (はんばーぐ弁当)     -> E
 *   bento_e (えびふらい弁当)     -> F
 *   bento_f (ひないじどり弁当)   -> C
 */
const BENTO_VISUAL_MAP = {
  bento_a: {
    miseruImage: 'images/kyara/miseruB.png',
    topZIndex: 4,
    alwaysParts: [
      { src: 'images/bentou/B2kyabetu.png', z: 2 }
    ],
    slotParts: {
      slot_1: [{ src: 'images/bentou/B1misoduketanpo.png', z: 1 }],
      slot_2: [{ src: 'images/bentou/B3tamagoyaki.png', z: 3 }],
      slot_3: [{ src: 'images/bentou/B5takosanuxinnna.png', z: 5 }]
    }
  },
  bento_b: {
    miseruImage: 'images/kyara/miseruA.png',
    topZIndex: 4,
    alwaysParts: [
      { src: 'images/bentou/A5kiku.png', z: 5 }
    ],
    slotParts: {
      slot_1: [{ src: 'images/bentou/A1tonburinoonigiri.png', z: 1 }],
      slot_2: [{ src: 'images/bentou/A2karaage.png', z: 2 }],
      slot_3: [{ src: 'images/bentou/A3minitomato.png', z: 3 }]
    }
  },
  bento_c: {
    miseruImage: 'images/kyara/miseruD.png',
    topZIndex: 6,
    alwaysParts: [
      { src: 'images/bentou/D1hourensounogomaae.png', z: 1 },
      { src: 'images/bentou/D3kome.png', z: 3 }
    ],
    slotParts: {
      slot_1: [{ src: 'images/bentou/D4yakizyake.png', z: 4 }],
      slot_2: [{ src: 'images/bentou/D5iburigakko.png', z: 5 }],
      slot_3: [{ src: 'images/bentou/D2siitake.png', z: 2 }]
    }
  },
  bento_d: {
    miseruImage: 'images/kyara/miseruE.png',
    topZIndex: 3,
    alwaysParts: [
      { src: 'images/bentou/E2kome.png', z: 2 }
    ],
    slotParts: {
      slot_1: [{ src: 'images/bentou/E5hanba-gu.png', z: 5 }],
      slot_2: [{ src: 'images/bentou/E4ninzin.png', z: 4 }],
      slot_3: [{ src: 'images/bentou/E1potetosarada.png', z: 1 }]
    }
  },
  bento_e: {
    miseruImage: 'images/kyara/miseruF.png',
    topZIndex: 3,
    alwaysParts: [
      { src: 'images/bentou/F2kome.png', z: 2 }
    ],
    slotParts: {
      slot_1: [{ src: 'images/bentou/F5ebihurai.png', z: 5 }],
      slot_2: [{ src: 'images/bentou/F4yudetamago.png', z: 4 }],
      slot_3: {
        'burokkori-': { src: 'images/bentou/F6burokkori-.png', z: 6 },
        naporitan: { src: 'images/bentou/F1naporitan.png', z: 1 }
      }
    }
  },
  bento_f: {
    miseruImage: 'images/kyara/miseruC.png',
    topZIndex: 4,
    alwaysParts: [
      { src: 'images/bentou/C3kome.png', z: 3 },
      { src: 'images/bentou/C6kabotya.png', z: 6 }
    ],
    slotParts: {
      slot_1: [{ src: 'images/bentou/C5hinaizidori.png', z: 5 }],
      slot_2: {
        junsai: { src: 'images/bentou/C2zyunsainosunomono.png', z: 2 },
        sunomono: { src: 'images/bentou/C2zyunsainosunomono.png', z: 2 },
        renkon: { src: 'images/bentou/C1renkonnokinpira.png', z: 1 },
        kinpira: { src: 'images/bentou/C1renkonnokinpira.png', z: 1 }
      },
      slot_3: [{ src: 'images/bentou/C7ume.png', z: 7 }]
    }
  }
};
