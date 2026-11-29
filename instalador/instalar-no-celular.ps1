<#
  Instalador do "servidor no celular" pelo PC (Windows).
  Uso: clique duas vezes em INSTALAR.bat (ou: powershell -ExecutionPolicy Bypass -File instalar-no-celular.ps1)

  O que faz, pedindo confirmação antes de cada mudança:
    1. acha (ou baixa) o ADB e espera o celular pelo cabo
    2. guarda a lista de apps (backup) e limpa os inúteis — lista segura por marca (tudo reversível)
    3. instala Termux, Termux:Boot e droidVNC-NG (tela remota) direto do GitHub oficial
    4. ajusta tela/energia/permissões para servidor
    5. envia o projeto para o celular e roda o instalador dentro do Termux
    6. mostra o endereço do painel e a senha inicial
  Não precisa de root. Nada de senha fica no repositório: as senhas são geradas aqui e vão só para o celular.
#>
param(
  [ValidateSet('perguntar', 'seguro', 'servidor', 'nenhuma')] [string]$Limpeza = 'perguntar',
  [string]$Adb = '',
  [switch]$SemApps,
  [switch]$Simular      # só mostra o que faria (detecta, lista a limpeza e os APKs), sem mudar nada
)
$ErrorActionPreference = 'Stop'
$Raiz = Split-Path -Parent $PSScriptRoot          # pasta do projeto (servidor-celular)
$Aqui = $PSScriptRoot
$Dados = Join-Path $Aqui 'dados'                  # downloads, backups e logs (fica fora do Git)
New-Item -ItemType Directory -Force $Dados | Out-Null
$Log = Join-Path $Dados ("instalacao-" + (Get-Date -Format 'yyyyMMdd-HHmm') + '.log')
Start-Transcript -Path $Log -Append | Out-Null

function Titulo($t) { Write-Host ""; Write-Host "==> $t" -ForegroundColor Green }
function Aviso($t)  { Write-Host "[!] $t" -ForegroundColor Yellow }
function Sim($pergunta, $padrao = 's') {
  $r = Read-Host "$pergunta [$(if ($padrao -eq 's') {'S/n'} else {'s/N'})]"
  if (-not $r) { $r = $padrao }
  return $r.Trim().ToLower().StartsWith('s')
}
function Senha($n = 14) { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count $n | ForEach-Object { [char]$_ }) }

# ---------------------------------------------------------------- 1. ADB e celular
Titulo '1/6 ADB e celular'
if (-not $Adb) {
  $c = Get-Command adb -ErrorAction SilentlyContinue
  if ($c) { $Adb = $c.Source }
  elseif (Test-Path "$Dados\platform-tools\adb.exe") { $Adb = "$Dados\platform-tools\adb.exe" }
  else {
    Aviso 'ADB não encontrado. Vou baixar o "platform-tools" oficial do Google (~7 MB).'
    if (-not (Sim 'Baixar agora?')) { throw 'Sem ADB não dá para continuar.' }
    $zip = "$Dados\platform-tools.zip"
    Invoke-WebRequest 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile $zip -UseBasicParsing
    Expand-Archive $zip -DestinationPath $Dados -Force; Remove-Item $zip
    $Adb = "$Dados\platform-tools\adb.exe"
  }
}
function A { & $Adb @args 2>&1 | ForEach-Object { "$_" } }
function Sh([string]$cmd) { (A shell $cmd) -join "`n" }
Write-Host "ADB: $Adb"
Write-Host 'No celular: Configurações → Sobre → toque 7x em "Número de compilação" → Opções do desenvolvedor → Depuração USB.'
Write-Host 'Conecte o cabo e toque em "Permitir" (marque "sempre permitir").'
$serial = $null
for ($i = 0; $i -lt 90 -and -not $serial; $i++) {
  $linhas = A devices | Select-String "`t(device|unauthorized)$"
  $ok = $linhas | Where-Object { $_ -match "`tdevice$" }
  if (@($ok).Count -gt 1) { Aviso 'Há mais de um aparelho conectado. Deixe só o celular que vai virar servidor.'; Start-Sleep 3; continue }
  if ($ok) { $serial = ($ok -split "`t")[0] }
  elseif ($linhas) { if ($i % 5 -eq 0) { Aviso 'Celular aguardando você tocar em "Permitir"…' }; Start-Sleep 2 }
  else { Start-Sleep 2 }
}
if (-not $serial) { throw 'Nenhum celular autorizado apareceu.' }
$env:ANDROID_SERIAL = $serial
$marca = (Sh 'getprop ro.product.brand').Trim().ToLower()
$modelo = (Sh 'getprop ro.product.model').Trim()
$android = (Sh 'getprop ro.build.version.release').Trim()
$sdk = [int](Sh 'getprop ro.build.version.sdk').Trim()
$abi = (Sh 'getprop ro.product.cpu.abi').Trim()
Write-Host "Celular: $marca $modelo · Android $android (API $sdk) · $abi"
if ($sdk -lt 24) { throw 'O Termux precisa de Android 7 ou mais novo.' }

# ---------------------------------------------------------------- 2. limpeza
Titulo '2/6 Limpeza de apps (opcional, reversível)'
$pacotes = (Sh 'pm list packages') -split "`n" | ForEach-Object { $_ -replace '^package:', '' } | Where-Object { $_ }
$bkp = Join-Path $Dados ("pacotes-original-$($modelo -replace '\W','_')-" + (Get-Date -Format 'yyyyMMdd-HHmm') + '.txt')
$pacotes | Set-Content $bkp -Encoding UTF8
Write-Host "Backup da lista de apps ($($pacotes.Count)): $bkp"
if ($Limpeza -eq 'perguntar') {
  Write-Host '  seguro   = só propaganda, telemetria e serviços de fundo (recomendado para qualquer aparelho)'
  Write-Host '  servidor = seguro + câmera, galeria, música, loja… (para celular DEDICADO a servidor)'
  Write-Host '  nenhuma  = não remove nada'
  $Limpeza = Read-Host 'Qual limpeza? [seguro/servidor/nenhuma] (Enter = seguro)'
  if (-not $Limpeza) { $Limpeza = 'seguro' }
}
if ($Limpeza -ne 'nenhuma') {
  $listas = @(Join-Path $Aqui 'limpeza\generica.txt')
  if (Test-Path (Join-Path $Aqui "limpeza\$marca.txt")) { $listas += Join-Path $Aqui "limpeza\$marca.txt" }
  $niveis = if ($Limpeza -eq 'servidor') { @('seguro', 'servidor') } else { @('seguro') }
  $alvo = foreach ($l in $listas) {
    Get-Content $l -Encoding UTF8 | Where-Object { $_ -match '^\s*[a-z]' } | ForEach-Object {
      $p = $_ -split '\|' | ForEach-Object { $_.Trim() }
      if ($niveis -contains $p[1] -and $pacotes -contains $p[0]) { [pscustomobject]@{ Pacote = $p[0]; Nivel = $p[1]; O_que_e = $p[2] } }
    }
  }
  $alvo = @($alvo | Sort-Object Pacote -Unique)
  if ($alvo.Count -eq 0) { Write-Host 'Nada da lista está instalado. Pulando.' }
  else {
    $alvo | Format-Table -AutoSize | Out-Host
    if ($Simular) { Write-Host "[simulação] removeria $($alvo.Count) apps" }
    elseif (Sim "Remover estes $($alvo.Count) apps? (voltam com: adb shell cmd package install-existing PACOTE)") {
      $rem = Join-Path $Dados ("removidos-$($modelo -replace '\W','_')-" + (Get-Date -Format 'yyyyMMdd-HHmm') + '.txt')
      foreach ($a in $alvo) {
        $r = (Sh "pm uninstall -k --user 0 $($a.Pacote)").Trim()
        if ($r -eq 'Success') { $a.Pacote | Add-Content $rem; Write-Host "  - $($a.Pacote)" } else { Aviso "$($a.Pacote): $r" }
      }
      Write-Host "Lista do que saiu: $rem"
    }
  }
}

# ---------------------------------------------------------------- 3. apps
Titulo '3/6 Apps: Termux, Termux:Boot e droidVNC-NG (GitHub oficial)'
function Baixar-Release($repo, $filtro) {
  $rel = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'servidor-celular-instalador' }
  $asset = $rel.assets | Where-Object { $_.name -like '*.apk' -and (& $filtro $_.name) } | Select-Object -First 1
  if (-not $asset) { throw "Não achei o APK em $repo" }
  $dest = Join-Path $Dados $asset.name
  if (-not (Test-Path $dest)) { Write-Host "  baixando $($asset.name)…"; Invoke-WebRequest $asset.browser_download_url -OutFile $dest -UseBasicParsing }
  return $dest
}
$instalados = $pacotes
if (-not $SemApps) {
  $apps = @(
    @{ Pac = 'com.termux'; Nome = 'Termux'; Repo = 'termux/termux-app'; F = { param($n) $n -like "*$abi*" -or ($n -like '*universal*') } },
    @{ Pac = 'com.termux.boot'; Nome = 'Termux:Boot'; Repo = 'termux/termux-boot'; F = { param($n) $true } },
    @{ Pac = 'net.christianbeier.droidvnc_ng'; Nome = 'droidVNC-NG'; Repo = 'bk138/droidVNC-NG'; F = { param($n) $true } }
  )
  foreach ($app in $apps) {
    if ($instalados -contains $app.Pac) { Write-Host "  $($app.Nome): já instalado"; continue }
    if ($Simular) {
      $rel = Invoke-RestMethod "https://api.github.com/repos/$($app.Repo)/releases/latest" -Headers @{ 'User-Agent' = 'servidor-celular-instalador' }
      $n = ($rel.assets | Where-Object { $_.name -like '*.apk' -and (& $app.F $_.name) } | Select-Object -First 1).name
      Write-Host "  [simulação] $($app.Nome): baixaria $n ($($rel.tag_name))"; continue
    }
    $apk = Baixar-Release $app.Repo $app.F
    $r = (A install -r -g $apk) -join ' '
    if ($r -match 'Success') { Write-Host "  $($app.Nome): instalado" }
    else { Aviso "$($app.Nome): $r"; if ($r -match 'SIGNATURE|signatures') { Aviso 'Já existe uma versão de outra origem (ex.: Play Store/F-Droid). Desinstale-a e rode de novo.' } }
  }
}

if ($Simular) {
  foreach ($app in $apps) {   # mostra também o que baixaria para os apps já instalados (confere os nomes no GitHub)
    $rel = Invoke-RestMethod "https://api.github.com/repos/$($app.Repo)/releases/latest" -Headers @{ 'User-Agent' = 'servidor-celular-instalador' }
    Write-Host "  [simulação] release atual de $($app.Nome): $(($rel.assets | Where-Object { $_.name -like '*.apk' -and (& $app.F $_.name) } | Select-Object -First 1).name)"
  }
  Write-Host ''; Write-Host '[simulação] parou aqui: ajustes, envio do projeto e instalação não foram feitos.' -ForegroundColor Yellow
  Stop-Transcript | Out-Null; return
}
# ---------------------------------------------------------------- 4. ajustes de servidor
Titulo '4/6 Ajustes de servidor (tela, energia, permissões)'
$VncSenha = Senha 10; $VncChave = Senha 24; $SenhaPainel = Senha 12
Sh 'settings put global stay_on_while_plugged_in 3' | Out-Null      # tela não apaga na tomada (reinício remoto)
Sh 'settings put global auto_time 1' | Out-Null                       # relógio certo (TLS, logs, banco)
if (Sim 'Deixar o brilho no mínimo (servidor fica com a tela preta ligada)?') { Sh 'settings put system screen_brightness_mode 0; settings put system screen_brightness 0' | Out-Null }
foreach ($p in 'com.termux', 'com.termux.boot', 'net.christianbeier.droidvnc_ng') { Sh "dumpsys deviceidle whitelist +$p" | Out-Null }   # sem economia de bateria
Sh 'appops set net.christianbeier.droidvnc_ng PROJECT_MEDIA allow' | Out-Null                    # tela remota sem pedir a cada boot
$acc = (Sh 'settings get secure enabled_accessibility_services').Trim()
if ($acc -notmatch 'droidvnc_ng') {
  $novo = if ($acc -and $acc -ne 'null') { "net.christianbeier.droidvnc_ng/.InputService:$acc" } else { 'net.christianbeier.droidvnc_ng/.InputService' }
  Sh "settings put secure enabled_accessibility_services $novo; settings put secure accessibility_enabled 1" | Out-Null
}
if ($sdk -ge 30) { Sh 'appops set com.termux MANAGE_EXTERNAL_STORAGE allow' | Out-Null }
else { Sh 'pm grant com.termux android.permission.READ_EXTERNAL_STORAGE; pm grant com.termux android.permission.WRITE_EXTERNAL_STORAGE' | Out-Null }
# droidVNC-NG: só por dentro do celular (interface lo), senha e início automático — via defaults.json documentado pelo app
$def = @{ interfaceName = 'lo'; port = 5900; password = $VncSenha; accessKey = $VncChave; startOnBoot = $true; startOnBootDelay = 30 } | ConvertTo-Json
$tmp = Join-Path $Dados 'defaults.json'; [IO.File]::WriteAllText($tmp, $def)
Sh 'mkdir -p /sdcard/Android/data/net.christianbeier.droidvnc_ng/files' | Out-Null
$r = (A push $tmp /sdcard/Android/data/net.christianbeier.droidvnc_ng/files/defaults.json) -join ' '
Remove-Item $tmp
if ($r -notmatch 'pushed') { Aviso "Não consegui pré-configurar a tela remota ($r). Configure no app: interface lo, senha e iniciar no arranque." }
Write-Host 'ok'

# ---------------------------------------------------------------- 5. projeto → Termux
Titulo '5/6 Enviando o projeto e instalando dentro do Termux'
$pacote = Join-Path $Dados 'servidor-celular.tar.gz'
Push-Location $Raiz
if (Test-Path (Join-Path $Raiz '.git')) { git archive --format=tar.gz -o $pacote HEAD }
else { tar -czf $pacote --exclude=.git --exclude=instalador/dados --exclude=testes/.env --exclude=app-android/obj --exclude=app-android/saida . }
Pop-Location
$D = '/sdcard/Download/servidor-celular'
Sh "mkdir -p $D; rm -f $D/pronto.txt $D/instalacao.log" | Out-Null
A push $pacote "$D/servidor-celular.tar.gz" | Out-Null
A push (Join-Path $Raiz 'celular\iniciar-do-pc.sh') "$D/iniciar.sh" | Out-Null
$val = Join-Path $Dados 'valores.env'
[IO.File]::WriteAllText($val, "SENHA_INICIAL=$SenhaPainel`nVNC_SENHA=$VncSenha`n")
A push $val "$D/valores.env" | Out-Null; Remove-Item $val
# chave SSH do PC (para entrar no celular sem senha)
$pub = Get-ChildItem "$HOME\.ssh\id_ed25519_celular.pub", "$HOME\.ssh\id_ed25519.pub" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $pub) {
  if (Sim 'Criar uma chave SSH no PC para entrar no celular (recomendado)?') {
    New-Item -ItemType Directory -Force "$HOME\.ssh" | Out-Null
    # pelo cmd: no PowerShell o -N '""' vira uma senha de duas aspas (erro que já aconteceu neste projeto)
    cmd /c "ssh-keygen -q -t ed25519 -N `"`" -C servidor-celular -f `"$HOME\.ssh\id_ed25519_celular`""
    $pub = Get-Item "$HOME\.ssh\id_ed25519_celular.pub" -ErrorAction SilentlyContinue
  }
}
if ($pub) { A push $pub.FullName "$D/chave-pc.pub" | Out-Null }
# abre o Termux:Boot uma vez (necessário para os scripts de boot) e o Termux
Sh 'am start -n com.termux.boot/.BootActivity' | Out-Null; Start-Sleep 3
Sh 'input keyevent 3; am start -n com.termux/.app.TermuxActivity' | Out-Null
Write-Host 'Esperando o Termux terminar a primeira abertura (até ~40 s)…'
Start-Sleep 35
Sh 'input text "sh%s/sdcard/Download/servidor-celular/iniciar.sh"; input keyevent 66' | Out-Null
Write-Host 'Instalando dentro do celular (10 a 30 min, depende da internet e do aparelho). Pode acompanhar na tela do celular.'
$fim = (Get-Date).AddMinutes(45); $ultima = ''
while ((Get-Date) -lt $fim) {
  Start-Sleep 15
  $pronto = Sh "cat $D/pronto.txt 2>/dev/null"
  if ($pronto -match 'resultado=') { break }
  $l = (Sh "tail -n 1 $D/instalacao.log 2>/dev/null").Trim()
  if ($l -and $l -ne $ultima) { Write-Host "  … $l"; $ultima = $l }
  if (-not $l -and (Get-Date) -gt $fim.AddMinutes(-42)) {
    Aviso 'O instalador ainda não começou. Se o Termux pedir algo, toque na tela dele; se não abriu, abra o Termux e digite:'
    Write-Host '      sh /sdcard/Download/servidor-celular/iniciar.sh'
  }
}

# ---------------------------------------------------------------- 6. resultado
Titulo '6/6 Resultado'
$info = @{}; ($pronto -split "`n") | ForEach-Object { if ($_ -match '^(\w+)=(.*)$') { $info[$Matches[1]] = $Matches[2].Trim() } }
if ($info.resultado -eq '0') {
  Write-Host "Servidor instalado!" -ForegroundColor Green
  Write-Host "  Painel:        $($info.painel)   (usuário root)"
  Write-Host "  Senha inicial: $($info.senha_inicial)   ← troque no primeiro acesso"
  Write-Host "  Tela remota:   senha $VncSenha (já configurada no celular)"
  Write-Host "  SSH:           ssh -p 8022 $($info.usuario_ssh)@$($info.ip)"
  Write-Host ''
  Write-Host 'Próximo passo: no painel, menu "Acesso", escolha como acessar de fora (Cloudflare Tunnel ou VPS).'
  $cred = Join-Path $Dados ("credenciais-$($modelo -replace '\W','_').txt")
  "painel=$($info.painel)`nusuario=root`nsenha_inicial=$($info.senha_inicial)`nvnc_senha=$VncSenha`nvnc_chave_api=$VncChave`nssh=ssh -p 8022 $($info.usuario_ssh)@$($info.ip)" | Set-Content $cred -Encoding UTF8
  Write-Host "Guardei esses dados em: $cred (fora do Git — mova para um lugar seguro)"
  if (Sim 'Abrir o painel no navegador?') { Start-Process $info.painel }
} else {
  Aviso "A instalação não terminou (resultado: $($info.resultado)). Veja o log no celular: $D/instalacao.log"
  Aviso "Log deste PC: $Log"
}
Stop-Transcript | Out-Null
