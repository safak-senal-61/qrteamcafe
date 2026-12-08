/**
 * Kategori ve ürün önerileri.
 *
 * Kategoriler serbest metin olarak da eklenebilir; buradaki liste yalnızca
 * hızlı başlangıç için öneri niteliğindedir. Görsel önerileri için bkz.
 * `src/lib/image-tags.ts`.
 */

export const CATEGORY_SUGGESTIONS = [
  "Sıcak İçecekler",
  "Soğuk İçecekler",
  "Kahveler",
  "Çaylar",
  "Kahvaltılıklar",
  "Çorbalar",
  "Ana Yemekler",
  "Izgara & Kebap",
  "Ev Yemekleri",
  "Makarnalar",
  "Pizzalar",
  "Burgerler",
  "Fast Food",
  "Sandviç & Dürüm",
  "Salatalar",
  "Atıştırmalıklar",
  "Deniz Ürünleri",
  "Vejetaryen",
  "Tatlılar",
  "Fırın & Pastane",
  "Çocuk Menüsü",
  "Alkollü İçecekler",
  "Set Menüler"
];

export const PRODUCT_SUGGESTIONS: Record<string, string[]> = {
  "Sıcak İçecekler": ["Çay", "Türk Kahvesi", "Latte", "Cappuccino", "Espresso", "Americano", "Filtre Kahve", "Sıcak Çikolata", "Sahlep", "Bitki Çayı"],
  "Soğuk İçecekler": ["Su", "Soda", "Ayran", "Limonata", "Soğuk Kahve", "Ice Latte", "Frappe", "Milkshake", "Taze Portakal Suyu", "Kola", "Fanta", "Ice Tea", "Smoothie"],
  "Kahveler": ["Espresso", "Americano", "Cappuccino", "Caffe Latte", "Mocha", "Flat White", "Türk Kahvesi", "Filtre Kahve", "Ice Latte", "Cold Brew"],
  "Çaylar": ["Demleme Çay", "Türk Çayı", "Yeşil Çay", "Nane Limon", "Ihlamur", "Kuşburnu", "Bitki Çayı", "Chai Tea Latte"],
  "Kahvaltılıklar": ["Serpme Kahvaltı", "Kahvaltı Tabağı", "Menemen", "Sahanda Yumurta", "Omlet", "Tost", "Bazlama Tost", "Gözleme", "Su Böreği", "Sigara Böreği", "Simit"],
  "Çorbalar": ["Mercimek Çorbası", "Ezogelin Çorbası", "Tarhana Çorbası", "Domates Çorbası", "Tavuk Suyu Çorba", "İşkembe Çorbası"],
  "Ana Yemekler": ["Izgara Köfte", "Tavuk Şiş", "Çökertme Kebabı", "Kari Soslu Tavuk", "Mantı", "Et Sote", "Tavuk Sote", "Kuru Fasulye", "Pilav", "Karnıyarık"],
  "Izgara & Kebap": ["Adana Kebap", "Urfa Kebap", "Tavuk Şiş", "Kuzu Şiş", "Kanat", "Köfte", "Karışık Izgara"],
  "Ev Yemekleri": ["Kuru Fasulye", "Nohut", "Türlü", "Karnıyarık", "İmam Bayıldı", "Dolma", "Sarma", "Bamya"],
  "Makarnalar": ["Spaghetti Bolognese", "Penne Arrabbiata", "Fettuccine Alfredo", "Penne Alfredo", "Mantı", "Lazanya", "Fusilli"],
  "Pizzalar": ["Margarita", "Karışık Pizza", "Pepperoni Pizza", "Vejetaryen Pizza", "Dört Peynirli Pizza", "Ton Balıklı Pizza"],
  "Burgerler": ["Cheeseburger", "Hamburger", "Tavuk Burger", "Mexican Burger", "Steak Burger"],
  "Fast Food": ["Patates Kızartması", "Nugget", "Soğan Halkası", "Çıtır Tavuk", "Dürüm", "Lahmacun", "Pide"],
  "Sandviç & Dürüm": ["Tavuk Dürüm", "Et Dürüm", "Tost", "Sandviç", "Wrap", "Bazlama Dürüm"],
  "Salatalar": ["Sezar Salata", "Ton Balıklı Salata", "Hellim Salata", "Çoban Salata", "Mevsim Salata", "Gavurdağı Salata"],
  "Atıştırmalıklar": ["Patates Kızartması", "Soğan Halkası", "Nugget", "Sosis Tabağı", "Paçanga Böreği", "Sigara Böreği", "Çıtır Tavuk"],
  "Deniz Ürünleri": ["Izgara Somon", "Levrek", "Hamsi Tava", "Karides Güveç", "Kalamar Tava", "Midye"],
  "Vejetaryen": ["Falafel", "Vejetaryen Pizza", "Sebze Sote", "Mercimek Köftesi", "Humus", "Sezar Salata"],
  "Tatlılar": ["Cheesecake", "Tiramisu", "Brownie", "Magnolia", "Sufle", "Waffle", "Künefe", "Baklava", "Sütlaç", "Kazandibi", "Trileçe", "Profiterol", "Dondurma", "Kurabiye"],
  "Fırın & Pastane": ["Kruvasan", "Poğaça", "Börek", "Kek", "Kurabiye", "Simit", "Ekmek"],
  "Çocuk Menüsü": ["Nugget Menü", "Küçük Burger", "Patates Kızartması", "Makarna", "Milkshake", "Dondurma"],
  "Alkollü İçecekler": ["Bira", "Şarap", "Kokteyl", "Viski", "Rakı"],
  "Set Menüler": ["Kahvaltı Menüsü", "Öğle Menüsü", "Akşam Menüsü", "2 Kişilik Menü", "Çocuk Menüsü"]
};

/** Kategori adından (serbest metin olabilir) ürün önerileri üretir. */
export const getProductSuggestions = (categoryName: string) => {
  if (!categoryName) return [];

  if (PRODUCT_SUGGESTIONS[categoryName]) return PRODUCT_SUGGESTIONS[categoryName];

  const lowerCat = categoryName.toLowerCase();
  let suggestions: string[] = [];

  Object.keys(PRODUCT_SUGGESTIONS).forEach(key => {
    if (key.toLowerCase().includes(lowerCat) || lowerCat.includes(key.toLowerCase())) {
      suggestions = [...suggestions, ...PRODUCT_SUGGESTIONS[key]];
    }
  });

  // Tekrar edenleri temizle
  return [...new Set(suggestions)];
};
