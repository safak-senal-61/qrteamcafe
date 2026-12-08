/**
 * Kategoriye göre görsel önerisi.
 *
 * Görsellerin etiketleri dosya adından çıkarılır; kategori adı da (kullanıcı
 * kendi kategorisini oluştursa bile) anahtar kelimelerle etiketlere çevrilir.
 * Böylece "Sıcak İçecekler" seçildiğinde pizza gibi alakasız görseller öne
 * çıkmaz.
 */

export type ImageCandidate = { url: string; name: string };

const TAG_KEYWORDS: Record<string, string[]> = {
  'sicak-icecek': [
    'espresso',
    'americano',
    'latte',
    'cappuccino',
    'mocha',
    'turk kahvesi',
    'cay',
    'sicak cikolata',
    'sahlep',
    'filtre kahve',
    'kahve',
    'bitki cayi',
  ],
  'soguk-icecek': [
    'milkshake',
    'limonata',
    'portakal',
    'meyve suyu',
    'su',
    'soda',
    'ayran',
    'smoothie',
    'ice latte',
    'frappe',
    'soguk kahve',
    'kola',
    'ice tea',
    'gazoz',
    'salep',
  ],
  firin: ['kruvasan', 'pogaca', 'borek', 'simit', 'ekmek', 'kek', 'kurabiye', 'corek'],
  kahvalti: ['kahvalti', 'menemen', 'omlet', 'yumurta', 'tost', 'gozleme', 'serpme', 'sucuk'],
  corba: ['corba', 'mercimek', 'ezogelin', 'tarhana'],
  'ana-yemek': [
    'kofte',
    'tavuk',
    'sis',
    'sote',
    'manti',
    'pilav',
    'kebap',
    'lahmacun',
    'pide',
    'balik',
    'izgara',
    'et',
    'kuru fasulye',
    'guvec',
  ],
  'fast-food': [
    'hamburger',
    'burger',
    'pizza',
    'patates',
    'nugget',
    'sandvic',
    'durum',
    'doner',
    'tost',
    'lahmacun',
  ],
  makarna: ['makarna', 'penne', 'spagetti', 'spaghetti', 'fettuccine', 'lazanya', 'fusilli'],
  salata: ['salata', 'sezar', 'gavurdagi', 'coban'],
  atistirmalik: ['patates', 'nugget', 'sogan halkasi', 'borek', 'citir', 'kuruyemis', 'cips'],
  tatli: [
    'cheesecake',
    'tiramisu',
    'brownie',
    'dondurma',
    'kurabiye',
    'sufle',
    'waffle',
    'baklava',
    'kunefe',
    'sutlac',
    'profiterol',
    'magnolia',
    'trilece',
    'kek',
    'pasta',
  ],
  deniz: ['balik', 'somon', 'levrek', 'karides', 'kalamar', 'midye'],
  vegan: ['vegan', 'vejetaryen', 'salata', 'sebze', 'falafel'],
  cocuk: ['cocuk', 'nugget', 'patates', 'milkshake', 'dondurma', 'pizza'],
  'alkol/bar': ['bira', 'sarap', 'kokteyl', 'viski', 'rakı', 'raki'],
};

/** Kategori adını karşılaştırmak için sadeleştirir (TR karakterler, noktalama). */
export const normalizeText = (value: string): string =>
  (value || '')
    .toLocaleLowerCase('tr-TR')
    .replaceAll('ı', 'i')
    .replaceAll('İ', 'i')
    .replaceAll('ş', 's')
    .replaceAll('ğ', 'g')
    .replaceAll('ü', 'u')
    .replaceAll('ö', 'o')
    .replaceAll('ç', 'c')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Kategori adından hangi görsel etiketlerinin aranacağını bulur. */
export const tagsForCategory = (categoryName: string): string[] => {
  const text = normalizeText(categoryName);
  if (!text) return [];

  const tags = new Set<string>();

  const add = (...values: string[]) => values.forEach((v) => tags.add(v));

  const hotOnly = /sicak/.test(text);
  const coldOnly = /soguk/.test(text);
  if (hotOnly) add('sicak-icecek');
  if (coldOnly) add('soguk-icecek');
  if (/kahve|cafe|espresso/.test(text)) add('sicak-icecek');
  if (/cay/.test(text)) add('sicak-icecek');
  if (/tatli|dessert|pasta|kek/.test(text)) add('tatli');
  if (/firin|pastane|borek|hamur/.test(text)) add('firin');
  if (/kahvalti|breakfast/.test(text)) add('kahvalti', 'firin');
  if (/corba|soup/.test(text)) add('corba');
  if (/salata/.test(text)) add('salata');
  if (/makarna|pasta\b/.test(text)) add('makarna');
  if (/pizza/.test(text)) add('fast-food');
  if (/burger|fast|sandvic|doner|durum/.test(text)) add('fast-food');
  if (/atistirma|snack|aperatif/.test(text)) add('atistirmalik');
  if (/ana yemek|anayemek|izgara|kebap|et|tavuk|kofte/.test(text)) add('ana-yemek');
  if (/deniz|balik/.test(text)) add('deniz');
  if (/vegan|vejetaryen|vegetarian/.test(text)) add('vegan');
  if (/cocuk|kids/.test(text)) add('cocuk');
  if (/alkol|bar|kokteyl/.test(text)) add('alkol/bar');
  // Yalnızca "İçecekler" gibi genel bir kategori ise iki grubu birlikte göster.
  if (/icecek|drink|mesrubat/.test(text) && !hotOnly && !coldOnly) add('sicak-icecek', 'soguk-icecek');

  return [...tags];
};

/** Görsel adından etiket üretir. */
export const tagsForImage = (name: string): string[] => {
  const text = normalizeText(name);
  const tags: string[] = [];
  Object.entries(TAG_KEYWORDS).forEach(([tag, keywords]) => {
    if (keywords.some((keyword) => text.includes(normalizeText(keyword)))) tags.push(tag);
  });
  return tags;
};

type RankOptions = {
  categoryName?: string;
  productName?: string;
};

/**
 * Görselleri kategori ve ürün adına göre sıralar.
 * Eşleşen görseller önce gelir, kalanlar sonra eklenir; böylece sonuç hiçbir
 * zaman boş kalmaz.
 */
export const rankImages = <T extends ImageCandidate>(items: T[], options: RankOptions): T[] => {
  const wanted = new Set(tagsForCategory(options.categoryName ?? ''));
  const productText = normalizeText(options.productName ?? '');

  if (wanted.size === 0 && !productText) return items;

  const scored = items.map((item) => {
    const tags = tagsForImage(`${item.name} ${item.url}`);
    let score = 0;
    tags.forEach((tag) => {
      if (wanted.has(tag)) score += 10;
    });
    if (productText) {
      const nameText = normalizeText(item.name);
      if (nameText.includes(productText) || productText.includes(nameText)) score += 25;
      productText.split(' ').forEach((word) => {
        if (word.length > 2 && nameText.includes(word)) score += 6;
      });
    }
    return { item, score };
  });

  const sorted = scored.sort((a, b) => b.score - a.score);
  const matched = sorted.filter((entry) => entry.score > 0);

  // Kategori için yeterli sayıda eşleşme varsa alakasız görselleri hiç
  // gösterme; az sayıda eşleşme varsa kalanlarla listeyi tamamla.
  if (matched.length >= 4) return matched.map((entry) => entry.item);

  return sorted.map((entry) => entry.item);
};
