@echo off
chcp 65001 >nul
title 大学课程个人知识库 (http://localhost:5173)
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "D:\UniversityKB\site"
echo ================================================
echo   大学课程个人知识库 - 本地预览服务启动中...
echo   预览地址: http://localhost:5173
echo   注意: 请保持本窗口开启，关闭窗口即停止网站
echo ================================================
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:5173"
"C:\Program Files\nodejs\node.EXE" "D:\UniversityKB\site\node_modules\vite\bin\vite.js" --port 5173 --host
pause
