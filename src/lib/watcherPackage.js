// Yeni bilgisayar kurulum paketi: watcher.py + Python kütüphaneleri + Windows
// yardımcı dosyaları (kurulum / başlat / açılışa ekle / durdur) + kullanım notu.

const toCrlf = (text) => String(text || '').replace(/\r?\n/g, '\r\n');

const REQUIREMENTS = `watchdog>=3.0.0
requests>=2.31.0
`;

const KURULUM = toCrlf(`@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"
title PoliceVeri Watcher - Kurulum
echo ============================================================
echo   PoliceVeri Watcher - Yeni Bilgisayar Kurulumu
echo ============================================================
echo.

set "PYCMD="

REM 1) py baslaticisi (varsa en guvenilir yol)
py -3 -c "import sys" >nul 2>nul
if not errorlevel 1 set "PYCMD=py -3"

REM 2) python komutu: Windows'un Microsoft Store taklidi de "python" adini tasir.
REM    Bu yuzden sadece varligina degil, gercekten calistigina bakilir.
if not defined PYCMD (
  python -c "import sys" >nul 2>nul
  if not errorlevel 1 set "PYCMD=python"
)

REM 3) Bilinen kurulum klasorleri
if not defined PYCMD (
  for %%P in (
    "%LOCALAPPDATA%\\Programs\\Python\\Python313\\python.exe"
    "%LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe"
    "%LOCALAPPDATA%\\Programs\\Python\\Python311\\python.exe"
    "C:\\Program Files\\Python312\\python.exe"
    "C:\\Python312\\python.exe"
  ) do (
    if not defined PYCMD if exist %%P set "PYCMD=%%~P"
  )
)

REM 4) Hicbiri calismiyorsa winget ile kur
if not defined PYCMD (
  echo [BILGI] Python bulunamadi, otomatik kurulum deneniyor...
  where winget >nul 2>nul
  if errorlevel 1 goto nopython
  winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements
  if exist "%LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe" set "PYCMD=%LOCALAPPDATA%\\Programs\\Python\\Python312\\python.exe"
)
if not defined PYCMD goto nopython
echo [OK] Python bulundu: %PYCMD%
goto pythonok

:nopython
echo [HATA] Python bulunamadi veya kurulamadi.
echo        1) https://www.python.org/downloads/ adresinden Python 3.12 indirin
echo        2) Kurulumda "Add python.exe to PATH" secenegini ISARETLEYIN
echo        3) Bu dosyayi tekrar calistirin
pause
exit /b 1

:pythonok
if not exist ".venv\\Scripts\\python.exe" (
  echo [1/3] Sanal ortam olusturuluyor...
  %PYCMD% -m venv .venv
)
set "VPY=.venv\\Scripts\\python.exe"
if not exist "%VPY%" (
  echo [HATA] Sanal ortam olusturulamadi.
  echo        Denenen komut: %PYCMD% -m venv .venv
  echo        Python kurulumu eksik olabilir; yukaridaki adimlari uygulayip
  echo        bu dosyayi tekrar calistirin.
  pause
  exit /b 1
)

echo [2/3] Gerekli kutuphaneler yukleniyor...
"%VPY%" -m pip install --upgrade pip --quiet
"%VPY%" -m pip install -r requirements.txt
if errorlevel 1 (
  echo [HATA] Kutuphaneler yuklenemedi. Internet baglantisini kontrol edin.
  pause
  exit /b 1
)

echo [3/3] OCR kutuphaneleri (taranmis PDF'ler icin, ~2 GB indirme)
choice /c EH /n /m "  EasyOCR kurulsun mu? [E=evet / H=hayir]: "
if errorlevel 2 goto noocr
"%VPY%" -m pip install easyocr PyMuPDF Pillow numpy
:noocr

echo.
echo ============================================================
echo   Kurulum tamamlandi.
echo   1) BASLAT.bat dosyasina cift tiklayin (arka planda calisir)
echo   2) Windows acilisinda otomatik baslamasi icin ACILISTA_EKLE.bat
echo ============================================================
pause
`);

const BASLAT = toCrlf(`@echo off
cd /d "%~dp0"
if not "%~1"=="loop" (
  start "PoliceVeri Watcher" /min cmd /c "%~f0" loop
  exit /b
)
set "VPY=%~dp0.venv\\Scripts\\python.exe"
if not exist "%VPY%" (
  echo [HATA] Once KURULUM.bat dosyasini calistirin.
  pause
  exit /b 1
)
:watchloop
echo ============================================================
echo  PoliceVeri Watcher calisiyor - %date% %time%
echo ============================================================
"%VPY%" "%~dp0watcher.py"
echo.
echo [WATCHER DURDU] Cikis kodu: %errorlevel% - %date% %time%
echo 10 saniye icinde otomatik yeniden baslatilacak...
timeout /t 10 /nobreak >nul
goto watchloop
`);

const ACILISTA = toCrlf(`@echo off
set "DIR=%~dp0"
set "STARTUP=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"
set "TARGET=%STARTUP%\\PoliceVeri Watcher.bat"
> "%TARGET%" echo @echo off
>>"%TARGET%" echo start "" /min cmd /c "%DIR%BASLAT.bat"
echo Windows acilisina eklendi:
echo   %TARGET%
echo Kaldirmak icin bu dosyayi silin.
pause
`);

const DURDUR = toCrlf(`@echo off
echo Watcher durduruluyor...
taskkill /F /T /FI "WINDOWTITLE eq PoliceVeri Watcher" >nul 2>nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'python.exe' -and $_.CommandLine -like '*watcher.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>nul
echo Durduruldu.
timeout /t 4 >nul
`);

const OKUBENI = (version) => `POLICEVERI WATCHER - YENI BILGISAYAR KURULUM PAKETI
Surum: ${version}
============================================================

PAKETTE NE VAR?
  watcher.py         Klasorleri izleyip PDF'leri sisteme yukleyen program
  requirements.txt   Gerekli Python kutuphaneleri listesi
  KURULUM.bat        Python + kutuphaneleri kurar (bir kez calistirilir)
  BASLAT.bat         Watcher'i arka planda baslatir
  ACILISTA_EKLE.bat  Bilgisayar acildiginda otomatik baslatir
  DURDUR.bat         Watcher'i durdurur
  OKUBENI.txt        Bu dosya

KURULUM (5 dakika)
  1. Bu ZIP dosyasini bir klasore cikarin. Ornek: C:\\PoliceVeriWatcher
     (Masaustu de olur, ama klasor yolunu sonradan degistirmeyin.)
  2. KURULUM.bat dosyasina cift tiklayin.
     - Python yoksa otomatik kurulmaya calisir (internet gerekir).
     - Kutuphaneler indirilir (birkac dakika).
     - "EasyOCR kurulsun mu?" sorusuna: taranmis/fotokopi PDF'ler icin E,
       bilmiyorsaniz H yazip Enter'a basin. Sonradan KURULUM.bat'i tekrar
       calistirip E diyerek kurabilirsiniz.
  3. BASLAT.bat dosyasina cift tiklayin. Watcher kucultulmus bir pencerede
     arka planda calismaya baslar.
  4. Bilgisayar her acildiginda otomatik baslamasi icin ACILISTA_EKLE.bat
     dosyasina bir kez cift tiklayin.

ONEMLI
  - Ajan anahtari watcher.py icine gomuludur; ayri token dosyasi gerekmez.
  - Bu paketteki watcher.py'yi baska bir bilgisayara kopyalamayin; her yeni
    bilgisayar icin bu sayfadan yeni paket indirin.
  - Klasor yollari sistemden (Subeler) okunur. Kullanici adi bilgisayara gore
    degisiyorsa yolu ~\\YandexDisk\\Policeler seklinde tanimlayin.
  - Watcher'in calistigini gormek icin uygulamadaki Watcher Durumu kartina
    bakin (son sinyal / online).

DURDURMA
  DURDUR.bat dosyasina cift tiklayin.

SORUN GIDERME
  - "Python bulunamadi" / "Sanal ortam kurulamadi" hatasi: bilgisayarda
    Microsoft Store'un bos "python" kisayolu olabilir. https://www.python.org/downloads/
    adresinden Python 3.12 kurun, kurulumda "Add python.exe to PATH" secenegini
    isaretleyin ve KURULUM.bat dosyasini tekrar calistirin.
  - Konsol penceresi hemen kapaniyorsa: BASLAT.bat yerine KURULUM.bat'i
    tekrar calistirip hata mesajini okuyun.
  - Ayrintili hata kaydi: paket klasorundeki watcher_crash.log dosyasi.
`;

export function buildWatcherPackageFiles({ scriptText, version }) {
  return [
    { name: 'watcher.py', content: scriptText },
    { name: 'requirements.txt', content: REQUIREMENTS },
    { name: 'KURULUM.bat', content: KURULUM },
    { name: 'BASLAT.bat', content: BASLAT },
    { name: 'ACILISTA_EKLE.bat', content: ACILISTA },
    { name: 'DURDUR.bat', content: DURDUR },
    // BOM: NotDefteri'nin Türkçe karakterleri doğru göstermesi için
    { name: 'OKUBENI.txt', content: '\ufeff' + toCrlf(OKUBENI(version)) },
  ];
}