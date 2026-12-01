@echo off
setlocal
cd /d "%~dp0"
where cl.exe >nul 2>nul
if errorlevel 1 call :load_tools
if errorlevel 1 exit /b 1
if not defined FOUNDIT_BUILD_DIR set "FOUNDIT_BUILD_DIR=%~dp0build"
if not exist "%FOUNDIT_BUILD_DIR%" mkdir "%FOUNDIT_BUILD_DIR%"
pushd "%FOUNDIT_BUILD_DIR%" || exit /b 1
cl /nologo /std:c11 /W4 /O2 "%~dp0server.c" "%~dp0matcher.c" "%~dp0store.c" /Fe:foundit.exe /link Ws2_32.lib winsqlite3.lib
set "build_result=%errorlevel%"
popd
exit /b %build_result%

:load_tools
set "vswhere=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
if not exist "%vswhere%" goto :missing
for /f "usebackq delims=" %%I in (`"%vswhere%" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath`) do set "vs_install=%%I"
if not defined vs_install goto :missing
call "%vs_install%\Common7\Tools\VsDevCmd.bat" -arch=x64 -no_logo
exit /b %errorlevel%

:missing
echo Install Visual Studio Build Tools with Desktop development with C++ and a Windows SDK.
exit /b 1
