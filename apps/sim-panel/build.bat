@echo off
setlocal
rem Glidepath Copilot: builds the MSFS toolbar panel with Microsoft's free MSFS SDK, then makes the
rem zip to upload to flightsim.to. Double-click this file. Needs the MSFS SDK installed (see BUILD.md).
cd /d "%~dp0"
set "TOOL="
if defined MSFS_SDK if exist "%MSFS_SDK%\Tools\bin\fspackagetool.exe" set "TOOL=%MSFS_SDK%\Tools\bin\fspackagetool.exe"
if not defined TOOL if defined MSFS2024_SDK if exist "%MSFS2024_SDK%\Tools\bin\fspackagetool.exe" set "TOOL=%MSFS2024_SDK%\Tools\bin\fspackagetool.exe"
if not defined TOOL (
  echo.
  echo Couldn't find the MSFS SDK on this PC.
  echo Install it from the sim: Options, General, Developers: turn on Developer Mode, then in the
  echo Developer Mode menu bar choose Help, SDK Installer. Then run this file again.
  echo.
  pause
  exit /b 1
)
echo Building with "%TOOL%" ...
echo (The SDK's packager may start the simulator in the background for a moment. That's normal.)
if exist "Packages" rmdir /s /q "Packages"
"%TOOL%" "glidepath-copilot.xml" -nomirroring
if errorlevel 1 (
  echo.
  echo The build didn't finish. The messages above say why. Send them to me and I'll fix it.
  pause
  exit /b 1
)
if not exist "Packages\glidepath-copilot\manifest.json" (
  echo.
  echo The SDK finished but the package isn't in Packages\glidepath-copilot. Send me the messages above.
  pause
  exit /b 1
)
if exist "glidepath-copilot.zip" del "glidepath-copilot.zip"
powershell -NoProfile -Command "Compress-Archive -Path 'Packages\glidepath-copilot' -DestinationPath 'glidepath-copilot.zip' -Force"
echo.
echo Done.
echo  - To try it: copy the folder Packages\glidepath-copilot into your MSFS Community folder.
echo  - To publish: upload glidepath-copilot.zip to flightsim.to (description in FLIGHTSIM-TO.md).
echo.
pause
