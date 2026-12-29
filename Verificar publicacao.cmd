@echo off
echo === Atualizando cache DNS local ===
ipconfig /flushdns
echo.
echo === DNS pelo resolvedor padrao ===
nslookup inimigosdogol.com.br
nslookup gestao.inimigosdogol.com.br
echo.
echo === HTTPS direto na VPS, com verificacao do certificado ===
curl.exe -fsS --connect-timeout 10 --max-time 20 --resolve inimigosdogol.com.br:443:163.176.244.14 https://inimigosdogol.com.br/api/health
echo.
echo Publico: codigo %ERRORLEVEL%
curl.exe -fsS --connect-timeout 10 --max-time 20 --resolve gestao.inimigosdogol.com.br:443:163.176.244.14 https://gestao.inimigosdogol.com.br/api/health
echo.
echo Gestao: codigo %ERRORLEVEL%
echo.
echo === HTTPS usando DNS normal ===
curl.exe -fsS --connect-timeout 10 --max-time 20 https://inimigosdogol.com.br/api/health
echo.
echo Publico: codigo %ERRORLEVEL%
curl.exe -fsS --connect-timeout 10 --max-time 20 https://gestao.inimigosdogol.com.br/api/health
echo.
echo Gestao: codigo %ERRORLEVEL%
pause
