@echo off
REM Chay MotoPOS va tu khoi dong lai neu bi loi / tat dot ngot.
REM Nhat ky (log) ghi vao thu muc logs\ cua du an.
cd /d "%~dp0..\.."
if not exist logs mkdir logs
if not exist client\dist\index.html (
  echo Chua co ban build giao dien, dang build...
  call npm run build >> logs\motopos.log 2>&1
)
:loop
echo [%date% %time%] Khoi dong MotoPOS >> logs\motopos.log
REM Dung duong dan day du de script dung chi tat dung MotoPOS (khong dung nham MedPOS neu chay chung may)
node "%CD%\server\src\index.js" >> logs\motopos.log 2>&1
echo [%date% %time%] MotoPOS da dung (ma loi %errorlevel%), khoi dong lai sau 5 giay >> logs\motopos.log
timeout /t 5 /nobreak >nul
goto loop
