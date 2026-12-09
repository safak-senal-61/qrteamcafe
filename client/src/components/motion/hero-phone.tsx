'use client';

import { QrGlyph } from './split-words';

/**
 * Ana sayfa kahraman görselindeki yüzen telefon. İçerik gerçek müşteri menüsü
 * akışını temsil eder: masa başlığı, kategoriler, ürün satırları ve sepet.
 * Hareket CSS ile yapılır; eğim ana bileşenden CSS değişkenleriyle beslenir.
 */
export default function HeroPhone() {
  return (
    <div className="qrd-hero-phone" aria-hidden="true">
      <div className="qrd-hero-phone__float">
        <div className="qrd-device qrd-device--sm">
          <span className="qrd-device__notch" />
          <div className="qrd-device__screen">
            <div className="qrd-mini">
              <div className="qrd-mini__bar">
                <span>Masa 12</span>
                <span className="qrd-mini__cart">2</span>
              </div>
              <div className="qrd-mini__chips">
                <b>Sıcak</b>
                <span>Tatlı</span>
                <span>İçecek</span>
              </div>
              <div className="qrd-mini__row">
                <span className="qrd-mini__thumb" />
                <div>
                  <strong>Türk Kahvesi</strong>
                  <small>₺45,00</small>
                </div>
                <em>+</em>
              </div>
              <div className="qrd-mini__row">
                <span className="qrd-mini__thumb qrd-mini__thumb--2" />
                <div>
                  <strong>Cheesecake</strong>
                  <small>₺85,00</small>
                </div>
                <em>+</em>
              </div>
              <div className="qrd-mini__qr">
                <QrGlyph />
              </div>
              <div className="qrd-mini__btn">Sepeti görüntüle · ₺130</div>
            </div>
          </div>
        </div>
      </div>
      <div className="qrd-hero-phone__toast">
        <i />
        <div>
          <strong>Yeni sipariş</strong>
          <span>Masa 12 · Türk Kahvesi</span>
        </div>
      </div>
    </div>
  );
}
