import { Fragment } from 'react';

/**
 * Başlıkları kelime kelime saran yardımcı. Metin DOM'da aynen durur, böylece
 * SEO ve ekran okuyucular etkilenmez; animasyon yalnızca iç katmanı hareket ettirir.
 */
export function SplitWords({ text, className }: { text: string; className?: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <span className={className ? `qrd-words ${className}` : 'qrd-words'}>
      {words.map((word, index) => (
        <Fragment key={`${word}-${index}`}>
          {index > 0 ? ' ' : null}
          <span className="qrd-w">
            <span className="qrd-w__i">{word}</span>
          </span>
        </Fragment>
      ))}
    </span>
  );
}

const QR_SIZE = 21;

/** Deterministik sahte QR deseni: her render'da aynı çıktıyı verir, ağ isteği yok. */
function buildQrCells(): number[] {
  const cells: number[] = [];
  let seed = 19;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let y = 0; y < QR_SIZE; y += 1) {
    for (let x = 0; x < QR_SIZE; x += 1) {
      const inFinder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
      if (inFinder) continue;
      if (random() > 0.56) cells.push(y * QR_SIZE + x);
    }
  }
  return cells;
}

const QR_CELLS = buildQrCells();

export function QrGlyph({ className }: { className?: string }) {
  const size = QR_SIZE;
  const cells = QR_CELLS;
  return (
    <svg viewBox="0 0 21 21" className={className} aria-hidden="true" shapeRendering="crispEdges">
      <rect width="21" height="21" fill="#fff" />
      {cells.map((cell) => (
        <rect key={cell} x={cell % size} y={Math.floor(cell / size)} width="1" height="1" fill="#202a24" />
      ))}
      {[
        [0, 0],
        [14, 0],
        [0, 14],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="7" height="7" fill="#202a24" />
          <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
          <rect x={x + 2} y={y + 2} width="3" height="3" fill="#202a24" />
        </g>
      ))}
    </svg>
  );
}
