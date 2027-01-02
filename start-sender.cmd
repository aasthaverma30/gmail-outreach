@echo off
title Gmail Outreach sender - keep this window open
cd /d "%~dp0"
rem Links in sent emails must point at the live site, not localhost.
set "APP_BASE_URL=https://gmail-outreach-five.vercel.app"
echo Emails are sent only while this window is open and the PC is awake and online.
echo Close this window to stop sending.
:run
call npm run worker:prod
echo.
echo The sender stopped. Restarting in 20 seconds...
ping -n 21 127.0.0.1 >nul
goto run
