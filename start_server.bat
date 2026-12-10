@echo off
chcp 65001 > nul
cd /d "%~dp0"

where py > nul 2>&1
if errorlevel 1 (
    echo [错误] 需要 Python 3.10 或更高版本。
    pause
    exit /b 1
)

if not exist ".venv" (
    py -3 -m venv .venv
    if errorlevel 1 exit /b 1
)
call .venv\Scripts\activate.bat
python -m pip install -r requirements.txt
if errorlevel 1 (
    echo [错误] 后端依赖安装失败。
    pause
    exit /b 1
)

if not exist ".env" (
    copy .env.example .env > nul
    echo 已创建 .env，请填写 DASHSCOPE_API_KEY。
)

cd web
if not exist "node_modules" (
    call npm install
    if errorlevel 1 exit /b 1
)
start "YT2Poster Frontend" cmd /c "npm run dev -- --host 127.0.0.1"
cd ..
start "YT2Poster Backend" cmd /c ".venv\Scripts\uvicorn.exe server.main:app --host 127.0.0.1 --port 8765 --reload"
timeout /t 3 /nobreak > nul
start "" "http://127.0.0.1:5173/yt/"
echo YT2Poster 已启动。关闭 Backend 和 Frontend 窗口即可停止服务。
pause
