'use client';

import type { Cafe, Category, Product } from '@/components/menu/templates/types';

interface MenuPrintSheetProps {
  cafe: Cafe;
  categories: Category[];
  products: Product[];
  tableNumber?: string | null;
}

const formatPrice = (value: number) =>
  `${value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;

/**
 * Print-only menu layout.
 *
 * The interactive menu is built for screens (sticky headers, sheets, dialogs), so printing it
 * used to spill over several pages and cut product cards in half. This sheet renders a compact,
 * paper-friendly version that is hidden on screen and only visible when the page is printed or
 * saved as PDF, with page-break rules that keep every product intact.
 */
export function MenuPrintSheet({ cafe, categories, products, tableNumber }: MenuPrintSheetProps) {
  const availableProducts = products.filter((product) => product.isAvailable);

  const knownCategoryIds = new Set(categories.map((category) => category.id));
  const groups = categories
    .map((category) => ({
      id: category.id,
      name: category.name,
      items: availableProducts.filter((product) => product.categoryId === category.id),
    }))
    .filter((group) => group.items.length > 0);

  const uncategorized = availableProducts.filter((product) => !knownCategoryIds.has(product.categoryId));

  if (groups.length === 0 && uncategorized.length === 0) {
    return null;
  }

  return (
    <div className="menu-print-sheet hidden print:block">
      <header className="menu-print-header">
        <p className="menu-print-eyebrow">{cafe.name}</p>
        <h1 className="menu-print-title">Menü</h1>
        <div className="menu-print-meta">
          {tableNumber ? <span>Masa {tableNumber}</span> : null}
          {cafe.wifiPassword ? <span>Wi-Fi: {cafe.wifiSsid || 'misafir'} / {cafe.wifiPassword}</span> : null}
        </div>
      </header>

      {groups.map((group) => (
        <section key={group.id} className="menu-print-section">
          <h2 className="menu-print-section-title">{group.name}</h2>
          <div className="menu-print-grid">
            {group.items.map((product) => (
              <article key={product.id} className="menu-print-item">
                <div className="menu-print-item-head">
                  <span className="menu-print-item-name">{product.name}</span>
                  <span className="menu-print-leader" aria-hidden="true" />
                  <span className="menu-print-price">{formatPrice(product.price)}</span>
                </div>
                {product.description ? (
                  <p className="menu-print-desc">{product.description}</p>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ))}

      {uncategorized.length > 0 ? (
        <section className="menu-print-section">
          <h2 className="menu-print-section-title">Diğer</h2>
          <div className="menu-print-grid">
            {uncategorized.map((product) => (
              <article key={product.id} className="menu-print-item">
                <div className="menu-print-item-head">
                  <span className="menu-print-item-name">{product.name}</span>
                  <span className="menu-print-leader" aria-hidden="true" />
                  <span className="menu-print-price">{formatPrice(product.price)}</span>
                </div>
                {product.description ? (
                  <p className="menu-print-desc">{product.description}</p>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <footer className="menu-print-footer">
        <span>{cafe.name}</span>
        {cafe.website ? <span>{cafe.website}</span> : null}
        <span>qrders.com.tr</span>
      </footer>
    </div>
  );
}

export default MenuPrintSheet;
