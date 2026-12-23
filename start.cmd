@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Paketlar o'rnatilmoqda...
  call npm install --no-audit --no-fund || exit /b 1
)
if not exist assets\models\tiny_face_detector_model-weights_manifest.json (
  echo Modellar yuklanmoqda...
  call node scripts\fetch-models.mjs || exit /b 1
)
if not exist dist\renderer.js (
  echo Renderer yig'ilmoqda...
  call node scripts\build.mjs || exit /b 1
)
call npm start
