@echo off
rem Runs a command with the MSVC build tools on PATH, for when Rust cannot find link.exe by itself.
rem Usage: scripts\msvc.cmd npm run tauri dev
for %%d in ("%ProgramFiles(x86)%\Microsoft Visual Studio\2022\BuildTools" "%ProgramFiles%\Microsoft Visual Studio\2022\Community" "%ProgramFiles%\Microsoft Visual Studio\18\Insiders") do if exist "%%~d\VC\Auxiliary\Build\vcvars64.bat" (
  call "%%~d\VC\Auxiliary\Build\vcvars64.bat" >nul
  goto run
)
:run
%*
