@echo off
chcp 65001 >nul
title QRders POS Koprusu
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js bulunamadi. https://nodejs.org adresinden 18 veya uzeri surumu kurun.
  echo.
  pause
  exit /b 1
)

if not exist "bridge.config.json" (
  echo bridge.config.json bulunamadi, ornek dosyadan olusturuluyor...
  copy /y "bridge.config.example.json" "bridge.config.json" >nul
  echo.
  echo ONEMLI: bridge.config.json dosyasini Not Defteri ile acip
  echo adapter, deviceHost ve devicePort alanlarini cihaziniza gore duzenleyin.
  echo.
  pause
)

echo QRders POS koprusu baslatiliyor...
echo Bu pencereyi kapatmayin. Kapatirsaniz panel cihaza baglanamaz.
echo.
node src\index.mjs
echo.
echo Kopru durdu. Hata mesajini yukarida gorebilirsiniz.
pause
