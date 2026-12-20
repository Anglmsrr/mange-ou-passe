# Mange ou Passe — installer for Windows (PowerShell 5.1+).
#   .\install.ps1            install everything      (or double-click install.cmd)
#   .\install.ps1 -Test      install, then render the demo video (needs internet, ~2 min)
param([switch]$Test)
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
$Root = (Get-Location).Path
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONUTF8 = "1"; $env:PYTHONIOENCODING = "utf-8"

function Step($t) { Write-Host $t -ForegroundColor White }
function Ok($t)   { Write-Host "  [ok] $t" -ForegroundColor Green }
function Warn($t) { Write-Host "  [!]  $t" -ForegroundColor Yellow }
function Die($t)  { Write-Host "  [x]  $t" -ForegroundColor Red; exit 1 }
function Quiet($exe, [string[]]$a) {  # exit code of a native command, output hidden, never throws
  $old = $ErrorActionPreference; $ErrorActionPreference = "Continue"; $global:LASTEXITCODE = 1
  try { & $exe @a *> $null } catch { }
  $ErrorActionPreference = $old; return $LASTEXITCODE
}
function Run($exe, [string[]]$a) { & $exe @a; if ($LASTEXITCODE -ne 0) { Die "échec : $exe $($a -join ' ')" } }

Step "Mange ou Passe - installation (Windows)"

# ---------------------------------------------------------------- prerequisites
# Missing or too old Python / Node are installed automatically, without admin rights, inside this folder (.tools\):
#   Python 3.12 through uv (https://docs.astral.sh/uv), Node.js 22 LTS from nodejs.org (checksum verified).
# $env:MOP_FORCE_LOCAL = 1 forces those local copies even when suitable versions are already installed.
Step "1/7 Python et Node.js"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = "SilentlyContinue"   # Invoke-WebRequest is very slow with its progress bar
$Tools = Join-Path $Root ".tools"
$Force = [bool]$env:MOP_FORCE_LOCAL
$Uv = Join-Path $Tools "uv\uv.exe"

$PyExe = $null; $PyArgs = @()
if (-not $Force) {
  foreach ($c in @("py -3", "python", "python3")) {
    $parts = $c.Split(" ")
    if (Get-Command $parts[0] -ErrorAction SilentlyContinue) {
      $rest = @($parts | Select-Object -Skip 1)
      $code = Quiet $parts[0] ($rest + @("-c", "import sys, venv, ensurepip; sys.exit(sys.version_info < (3, 10))"))
      if ($code -eq 0) { $PyExe = $parts[0]; $PyArgs = $rest; break }
    }
  }
}
if ($PyExe) {
  Ok ("Python " + (& $PyExe @PyArgs -c "import platform; print(platform.python_version())") + " (déjà installé)")
} else {
  Write-Host "  -> installation de Python 3.12 (uv, sans droits administrateur)..."
  if (-not (Test-Path $Uv)) {
    $env:UV_INSTALL_DIR = Join-Path $Tools "uv"; $env:UV_NO_MODIFY_PATH = "1"
    try { Invoke-RestMethod https://astral.sh/uv/install.ps1 | Invoke-Expression | Out-Null }
    catch { Die "installation de uv impossible. Installe Python 3.10+ : winget install Python.Python.3.12" }
  }
  Run $Uv @("python", "install", "3.12", "--quiet")
  Ok "Python 3.12 installé (géré par uv)"
}

$NodeOk = $false
if (-not $Force -and (Get-Command node -ErrorAction SilentlyContinue) -and (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
  if ([int](node -p "process.versions.node.split('.')[0]") -ge 18) { $NodeOk = $true; Ok ("Node.js " + (node -v) + " (déjà installé)") }
}
if (-not $NodeOk) {
  $NodeDir = Join-Path $Tools "node"
  if (-not (Test-Path (Join-Path $NodeDir "node.exe"))) {
    Write-Host "  -> installation de Node.js 22 LTS (nodejs.org, sans droits administrateur)..."
    $Arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
    $Base = "https://nodejs.org/dist/latest-v22.x"
    $Sums = (Invoke-WebRequest "$Base/SHASUMS256.txt" -UseBasicParsing).Content
    $Line = ($Sums -split "`n") | Where-Object { $_.Trim() -like "*-win-$Arch.zip" } | Select-Object -First 1
    if (-not $Line) { Die "version de Node introuvable sur nodejs.org" }
    $Line = $Line.Trim(); $Sum = $Line.Split(" ")[0]; $File = $Line.Split(" ")[-1]
    $Zip = Join-Path $env:TEMP $File
    Invoke-WebRequest "$Base/$File" -OutFile $Zip -UseBasicParsing
    if ((Get-FileHash $Zip -Algorithm SHA256).Hash.ToLower() -ne $Sum) { Die "somme de contrôle Node invalide (téléchargement corrompu)" }
    $Tmp = Join-Path $env:TEMP ("mop-node-" + [guid]::NewGuid().ToString("N"))
    Expand-Archive $Zip -DestinationPath $Tmp -Force
    New-Item -ItemType Directory -Force -Path $Tools | Out-Null
    Move-Item (Get-ChildItem $Tmp | Select-Object -First 1).FullName $NodeDir
    Remove-Item $Zip, $Tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
  $env:Path = "$NodeDir;$env:Path"
  Ok ("Node.js " + (node -v) + " installé dans .tools\node")
}

# ---------------------------------------------------------------- python
Step "2/7 Environnement Python (.venv)"
$VPy = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $VPy)) {
  if ($PyExe) { Run $PyExe ($PyArgs + @("-m", "venv", ".venv")) }
  else { Run $Uv @("venv", "--quiet", "--seed", "--python", "3.12", ".venv") }
}
Run $VPy @("-m", "pip", "install", "--quiet", "--upgrade", "pip")
Run $VPy @("-m", "pip", "install", "--quiet", "-r", "requirements.txt")
Ok "edge-tts, Pillow, mcp installés"

# ---------------------------------------------------------------- node
Step "3/7 Dépendances Node (Remotion)"
if (Test-Path "package-lock.json") { Run "npm.cmd" @("ci", "--no-audit", "--no-fund", "--loglevel=error") }
else { Run "npm.cmd" @("install", "--no-audit", "--no-fund", "--loglevel=error") }
Ok "Remotion installé"

Step "4/7 Navigateur de rendu (Chrome Headless Shell)"
if ((Quiet "node" @("node_modules\@remotion\cli\remotion-cli.js", "browser", "ensure")) -eq 0) { Ok "navigateur prêt" } else { Warn "téléchargement impossible pour l'instant : retenté au premier rendu" }

# ---------------------------------------------------------------- desktop app
Step "5/7 App de bureau (Mange ou Passe Studio)"
$AppOk = $false
$npmVerb = if (Test-Path "app\package-lock.json") { "ci" } else { "install" }
& npm.cmd $npmVerb --prefix app --no-audit --no-fund --loglevel=error
if ($LASTEXITCODE -eq 0) {
  # npm 11 may skip Electron's postinstall: install.js downloads the binary when it is missing
  & node "app\node_modules\electron\install.js"
  if ($LASTEXITCODE -eq 0) {
    $AppOk = $true
    & node "app\setup.cjs"
    if ($LASTEXITCODE -eq 0) { Ok "app installée" } else { Warn "app installée, mais sans raccourci : lance-la avec .\mop app" }
  }
}
if (-not $AppOk) { Warn "installation de l'app impossible pour l'instant (réseau ?) : relance install.cmd plus tard" }

# ---------------------------------------------------------------- config
Step "6/7 Configuration"
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env"; Ok ".env créé (ajoute une clé Pexels gratuite pour de meilleures photos)" }
$Server = Join-Path $Root "mcp_server.py"
$mcp = @{ mcpServers = @{ "eat-or-pass" = @{ command = $VPy; args = @($Server) } } } | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $Root ".mcp.json"), $mcp, (New-Object System.Text.UTF8Encoding $false))
Ok ".mcp.json écrit (serveur MCP pour Claude Code ouvert dans ce dossier)"

# ---------------------------------------------------------------- check
Step "7/7 Vérification"
Run $VPy @("-c", "import edge_tts, PIL, mcp, certifi"); Ok "modules Python OK"
Run "node" @("node_modules\typescript\bin\tsc", "-p", "."); Ok "projet Remotion OK"
if ((Quiet $VPy @("scripts\build_episode.py", "--list-categories")) -eq 0) { Ok "dataset OK (504 aliments)" } else { Die "dataset illisible" }

if ($Test) {
  Step "Rendu de la vidéo de démo..."
  Run "node" @("scripts\make.mjs", "episodes\demo.json")
}

$J = ($VPy -replace '\\', '\\'); $S = ($Server -replace '\\', '\\')
Write-Host ""
Step "Installation terminée"
Write-Host @"

  Aller dans le dossier : cd "$Root"
  App de bureau :        $(if ($AppOk) { "« Mange ou Passe Studio » dans le menu Démarrer et sur le Bureau (ou .\mop app)" } else { "non installée : relance install.cmd" })
  Créer une vidéo :      .\mop make episodes\demo.json
  Vidéo aléatoire :      .\mop make --random 8 --category desserts
  Éditeur visuel :       .\mop studio

  Serveur MCP (agents IA)
    Claude Code :        claude mcp add eat-or-pass -- "$VPy" "$Server"
    Claude Desktop :     "eat-or-pass": { "command": "$J", "args": ["$S"] }

"@
