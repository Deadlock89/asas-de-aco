@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo A instalar dependencias...
  call npm install
)
start "" http://localhost:3000
node server.js
pause
