@echo off
cd /d "%~dp0"
python -m pip install faster-whisper && python transcript.py
pause
