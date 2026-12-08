#!/bin/bash
# QRders POS köprüsünü macOS ve Linux'ta başlatır.
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js bulunamadı. https://nodejs.org adresinden 18 veya üzeri sürümü kurun."
  read -r -p "Kapatmak için Enter'a basın..."
  exit 1
fi

if [ ! -f bridge.config.json ]; then
  cp bridge.config.example.json bridge.config.json
  echo "bridge.config.json oluşturuldu. adapter, deviceHost ve devicePort alanlarını düzenleyin."
  read -r -p "Devam etmek için Enter'a basın..."
fi

echo "QRders POS köprüsü başlatılıyor. Bu pencereyi kapatmayın."
exec node src/index.mjs
