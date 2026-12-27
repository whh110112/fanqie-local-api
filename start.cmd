@echo off
setlocal
set "NODE_EXE=node"
if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
"%NODE_EXE%" "%~dp0server.mjs" %*
endlocal
