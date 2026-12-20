@echo off
rem Mange ou Passe launcher (Windows): mop make episodes\demo.json, mop studio, mop categories, mop timeline ID, mop mcp, mop app, mop update
rem Uses the Node.js installed in .tools\node when there is one.
setlocal
if exist "%~dp0.tools\node\node.exe" set "PATH=%~dp0.tools\node;%PATH%"
cd /d "%~dp0"
node "%~dp0scripts\mop.mjs" %*
endlocal & exit /b %ERRORLEVEL%
