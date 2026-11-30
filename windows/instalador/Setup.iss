; Instalador do app "Servidor no celular" para Windows (Inno Setup 6).
; Gerado por windows\empacotar.ps1 — não rode direto: ele precisa da pasta "saida\app" montada pelo script.
#define Nome "Servidor no celular"
#ifndef Versao
  #define Versao "2.1.0"
#endif
#define Exe "ServidorCelular.exe"

[Setup]
AppId={{6C1F3A52-8E4D-4B8A-9A57-5E0C2D9C7A11}
AppName={#Nome}
AppVersion={#Versao}
AppVerName={#Nome} {#Versao}
AppPublisher=servidor-celular
AppPublisherURL=https://github.com/guxta-lima/servidor-celular
AppSupportURL=https://github.com/guxta-lima/servidor-celular/blob/main/docs/PROBLEMAS.md
DefaultDirName={localappdata}\Programs\ServidorCelular
DefaultGroupName={#Nome}
DisableProgramGroupPage=yes
DisableDirPage=yes
; instala só para o usuário: não pede administrador
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=..\saida
OutputBaseFilename=ServidorCelular-Setup-{#Versao}
SetupIconFile=..\ServidorCelular\Recursos\icone.ico
UninstallDisplayIcon={app}\{#Exe}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
WizardSizePercent=110
CloseApplications=yes

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Messages]
pt.WelcomeLabel2=Este assistente vai instalar o [name/ver] no seu computador.%n%nCom ele você transforma um celular ou tablet ANDROID (7 ou mais novo) num servidor de sites. iPhone e iPad (iOS) ainda não funcionam.%n%nJá vem junto tudo o que o PC precisa para falar com o celular (ADB e o espelhador de tela).

[Tasks]
Name: "atalho"; Description: "Criar atalho na área de trabalho"; GroupDescription: "Atalhos:"
Name: "iniciar"; Description: "Abrir junto com o Windows (fica perto do relógio e avisa se um servidor cair)"; GroupDescription: "Vigia:"

[Files]
Source: "..\saida\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\saida\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: PrecisaWebView2

[Icons]
Name: "{group}\{#Nome}"; Filename: "{app}\{#Exe}"
Name: "{group}\Desinstalar {#Nome}"; Filename: "{uninstallexe}"
Name: "{userdesktop}\{#Nome}"; Filename: "{app}\{#Exe}"; Tasks: atalho

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "ServidorCelular"; ValueData: """{app}\{#Exe}"" --bandeja"; Flags: uninsdeletevalue; Tasks: iniciar

[Run]
; WebView2 (mostra o painel dentro do app): já vem no Windows 11; no 10 pode faltar
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Instalando o WebView2 da Microsoft…"; Check: PrecisaWebView2; Flags: waituntilterminated
Filename: "{app}\{#Exe}"; Description: "Abrir o {#Nome} agora"; Flags: nowait postinstall skipifsilent
; atualização pelo próprio app (Setup /SILENT): reabre o app sozinho no fim, sem perguntar
Filename: "{app}\{#Exe}"; Flags: nowait skipifnotsilent

[UninstallRun]
Filename: "{app}\ferramentas\platform-tools\adb.exe"; Parameters: "kill-server"; Flags: runhidden skipifdoesntexist; RunOnceId: "adbkill"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\ferramentas"

[Code]
function PrecisaWebView2: Boolean;
var v: String;
begin
  Result := not (
    RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', v) and (v <> '') and (v <> '0.0.0.0')
    or RegQueryStringValue(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', v) and (v <> '') and (v <> '0.0.0.0'));
end;

// O ADB que o app usa (e o do espelhador) fica rodando sozinho depois que o app fecha, segurando o adb.exe da pasta do
// app: a atualização não conseguia trocar o arquivo e desistia (acontecia sempre que havia um celular no cabo).
// Desliga só os ADBs do próprio app, do jeito normal (kill-server), sem mexer em ADB de outros programas.
procedure PararAdbDoApp;
var r: Integer; base: String; f: TFindRec;
begin
  base := ExpandConstant('{localappdata}\Programs\ServidorCelular\ferramentas\');
  if FileExists(base + 'platform-tools\adb.exe') then
    Exec(base + 'platform-tools\adb.exe', 'kill-server', '', SW_HIDE, ewWaitUntilTerminated, r);
  // o espelhador vem numa pasta com a versão no nome (scrcpy-win64-vX.Y.Z)
  if FindFirst(base + 'scrcpy\scrcpy-win64-*', f) then
  try
    repeat
      if FileExists(base + 'scrcpy\' + f.Name + '\adb.exe') then
        Exec(base + 'scrcpy\' + f.Name + '\adb.exe', 'kill-server', '', SW_HIDE, ewWaitUntilTerminated, r);
    until not FindNext(f);
  finally
    FindClose(f);
  end;
  Exec('taskkill.exe', '/IM scrcpy.exe /F', '', SW_HIDE, ewWaitUntilTerminated, r);
end;

// o app fica rodando na bandeja: fecha antes de atualizar (e o ADB que ele deixou ligado)
function InitializeSetup: Boolean;
var r: Integer;
begin
  Exec('taskkill.exe', '/IM ServidorCelular.exe /F', '', SW_HIDE, ewWaitUntilTerminated, r);
  PararAdbDoApp;
  Result := True;
end;

// de novo logo antes de copiar os arquivos: a pessoa pode ter aberto o app enquanto o assistente estava na tela
function PrepareToInstall(var NeedsRestart: Boolean): String;
var r: Integer;
begin
  Exec('taskkill.exe', '/IM ServidorCelular.exe /F', '', SW_HIDE, ewWaitUntilTerminated, r);
  PararAdbDoApp;
  Result := '';
end;
