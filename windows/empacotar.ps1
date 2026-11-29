<#
  Monta o instalador do app para Windows: windows\saida\ServidorCelular-Setup-<versão>.exe

  1. publica o app (.NET 10, um .exe autossuficiente — o PC não precisa ter .NET)
  2. junta as ferramentas: ADB (Google) e scrcpy (GitHub oficial)
  3. junta os arquivos do servidor que vão para o celular (git archive de celular/ e painel/) e as listas de limpeza
  4. baixa o instalador do WebView2 (só roda no PC que não tiver)
  5. compila o Setup com o Inno Setup 6

  Uso:  powershell -ExecutionPolicy Bypass -File windows\empacotar.ps1
  Precisa: .NET SDK 10, git e Inno Setup 6 (winget install JRSoftware.InnoSetup).
#>
param([switch]$SemBaixar)   # reaproveita ferramentas já baixadas em windows\saida\cache
$ErrorActionPreference = 'Stop'
$Aqui = $PSScriptRoot
$Raiz = Split-Path -Parent $Aqui
$Saida = Join-Path $Aqui 'saida'
$App = Join-Path $Saida 'app'
$Cache = Join-Path $Saida 'cache'
$Proj = Join-Path $Aqui 'ServidorCelular\ServidorCelular.csproj'
$Versao = ([xml](Get-Content $Proj)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
function Passo($t) { Write-Host "==> $t" -ForegroundColor Green }

if (Test-Path $App) { Remove-Item $App -Recurse -Force }
New-Item -ItemType Directory -Force $App, $Cache | Out-Null

Passo "1/5 publicando o app $Versao"
dotnet publish $Proj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=none -o $App -nologo -v q
if ($LASTEXITCODE) { throw 'dotnet publish falhou' }
Remove-Item (Join-Path $App '*.xml') -ErrorAction SilentlyContinue   # documentação das bibliotecas: não precisa ir junto

Passo '2/5 ferramentas (ADB e scrcpy)'
$ua = @{ 'User-Agent' = 'servidor-celular-empacotar' }
$pt = Join-Path $Cache 'platform-tools.zip'
if (-not ($SemBaixar -and (Test-Path $pt))) { Invoke-WebRequest 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile $pt -UseBasicParsing }
Expand-Archive $pt -DestinationPath (Join-Path $App 'ferramentas') -Force
$sc = Get-ChildItem $Cache -Filter 'scrcpy-win64-*.zip' | Select-Object -First 1
if (-not ($SemBaixar -and $sc)) {
  $rel = Invoke-RestMethod 'https://api.github.com/repos/Genymobile/scrcpy/releases/latest' -Headers $ua
  $a = $rel.assets | Where-Object { $_.name -like 'scrcpy-win64-*.zip' } | Select-Object -First 1
  $sc = Join-Path $Cache $a.name
  Invoke-WebRequest $a.browser_download_url -OutFile $sc -UseBasicParsing
  $sc = Get-Item $sc
}
Expand-Archive $sc.FullName -DestinationPath (Join-Path $App 'ferramentas\scrcpy') -Force

Passo '3/5 arquivos do servidor (para o celular)'
$p = Join-Path $App 'projeto'
New-Item -ItemType Directory -Force (Join-Path $p 'limpeza') | Out-Null
git -C $Raiz archive --format=tar.gz -o (Join-Path $p 'servidor-celular.tar.gz') HEAD celular painel
if ($LASTEXITCODE) { throw 'git archive falhou' }
Copy-Item (Join-Path $Raiz 'celular\iniciar-do-pc.sh') $p
Copy-Item (Join-Path $Raiz 'instalador\limpeza\*.txt') (Join-Path $p 'limpeza')
$aviso = git -C $Raiz status --porcelain -- celular painel instalador/limpeza
if ($aviso) { Write-Host '[!] Há mudanças não commitadas em celular/painel: o pacote usa o último commit.' -ForegroundColor Yellow }

Passo '4/5 instalador do WebView2'
$wv = Join-Path $Saida 'MicrosoftEdgeWebview2Setup.exe'
if (-not ($SemBaixar -and (Test-Path $wv))) { Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $wv -UseBasicParsing }

Passo '5/5 compilando o Setup'
$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw 'Inno Setup 6 não encontrado (winget install JRSoftware.InnoSetup)' }
& $iscc /Q "/DVersao=$Versao" (Join-Path $Aqui 'instalador\Setup.iss')
if ($LASTEXITCODE) { throw 'Inno Setup falhou' }
$setup = Get-Item (Join-Path $Saida "ServidorCelular-Setup-$Versao.exe")
Write-Host ''
Write-Host ("Pronto: {0}  ({1:N1} MB)" -f $setup.FullName, ($setup.Length / 1MB)) -ForegroundColor Green
