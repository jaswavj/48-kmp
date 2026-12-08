@echo off
setlocal EnableExtensions
cd /d "%~dp0..\android"

set "JAVA_HOME=C:\Program Files\Java\jdk-21"
if not exist "%JAVA_HOME%\bin\jlink.exe" set "JAVA_HOME=C:\Program Files\Java\jdk-17"
if not exist "%JAVA_HOME%\bin\jlink.exe" set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"

if not exist "%JAVA_HOME%\bin\jlink.exe" (
  echo ERROR: No JDK with jlink.exe found. Install JDK 17/21 or Android Studio.
  exit /b 1
)

set "PATH=%JAVA_HOME%\bin;%PATH%"
echo Using JAVA_HOME=%JAVA_HOME%
"%JAVA_HOME%\bin\java.exe" -version

call gradlew.bat --stop
call gradlew.bat assembleDebug --no-daemon
exit /b %ERRORLEVEL%
