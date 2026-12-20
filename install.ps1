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
function Run($exe, [string[]]$a) { & $exe @a; if ($LASTEXITCODE -ne 0) { Die "échec : $exe $($a -join ' ')" } }

Step "Mange ou Passe - installation (Windows)"

# ---------------------------------------------------------------- prerequisites
Step "1/6 Prérequis"
$PyExe = $null; $PyArgs = @()
foreach ($c in @("py -3", "python", "python3")) {
  $parts = $c.Split(" ")
  if (Get-Command $parts[0] -ErrorAction SilentlyContinue) {
    $rest = @($parts | Select-Object -Skip 1)
    & $parts[0] @rest -c "import sys; sys.exit(sys.version_info < (3, 10))" 2>$null
    if ($LASTEXITCODE -eq 0) { $PyExe = $parts[0]; $PyArgs = $rest; break }
  }
}
if (-not $PyExe) { Die "Python 3.10+ introuvable : winget install Python.Python.3.12  (ou https://www.python.org, cocher 'Add to PATH')" }
Ok ("Python " + (& $PyExe @PyArgs -c "import platform; print(platform.python_version())"))

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Die "Node.js 18+ introuvable : winget install OpenJS.NodeJS.LTS  (ou https://nodejs.org)" }
$NodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 18) { Die "Node.js $NodeMajor trop ancien (18+ requis) : winget install OpenJS.NodeJS.LTS" }
Ok ("Node.js " + (node -v))

# ---------------------------------------------------------------- python
Step "2/6 Environnement Python (.venv)"
$VPy = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $VPy)) { Run $PyExe ($PyArgs + @("-m", "venv", ".venv")) }
Run $VPy @("-m", "pip", "install", "--quiet", "--upgrade", "pip")
Run $VPy @("-m", "pip", "install", "--quiet", "-r", "requirements.txt")
Ok "edge-tts, Pillow, mcp installés"

# ---------------------------------------------------------------- node
Step "3/6 Dépendances Node (Remotion)"
if (Test-Path "package-lock.json") { Run "npm.cmd" @("ci", "--no-audit", "--no-fund", "--loglevel=error") }
else { Run "npm.cmd" @("install", "--no-audit", "--no-fund", "--loglevel=error") }
Ok "Remotion installé"

Step "4/6 Navigateur de rendu (Chrome Headless Shell)"
& node "node_modules\@remotion\cli\remotion-cli.js" browser ensure *> $null
if ($LASTEXITCODE -eq 0) { Ok "navigateur prêt" } else { Warn "téléchargement impossible pour l'instant : retenté au premier rendu" }

# ---------------------------------------------------------------- config
Step "5/6 Configuration"
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env"; Ok ".env créé (ajoute une clé Pexels gratuite pour de meilleures photos)" }
$Server = Join-Path $Root "mcp_server.py"
$mcp = @{ mcpServers = @{ "eat-or-pass" = @{ command = $VPy; args = @($Server) } } } | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $Root ".mcp.json"), $mcp, (New-Object System.Text.UTF8Encoding $false))
Ok ".mcp.json écrit (serveur MCP pour Claude Code ouvert dans ce dossier)"

# ---------------------------------------------------------------- check
Step "6/6 Vérification"
Run $VPy @("-c", "import edge_tts, PIL, mcp, certifi"); Ok "modules Python OK"
Run "node" @("node_modules\typescript\bin\tsc", "-p", "."); Ok "projet Remotion OK"
& $VPy "scripts\build_episode.py" --list-categories *> $null
if ($LASTEXITCODE -eq 0) { Ok "dataset OK (504 aliments)" } else { Die "dataset illisible" }

if ($Test) {
  Step "Rendu de la vidéo de démo..."
  Run "node" @("scripts\make.mjs", "episodes\demo.json")
}

$J = ($VPy -replace '\\', '\\'); $S = ($Server -replace '\\', '\\')
Write-Host ""
Step "Installation terminée"
Write-Host @"

  Créer une vidéo :      npm run make -- episodes/demo.json
  Vidéo aléatoire :      npm run make -- --random 8 --category desserts
  Éditeur visuel :       npm run studio

  Serveur MCP (agents IA)
    Claude Code :        claude mcp add eat-or-pass -- "$VPy" "$Server"
    Claude Desktop :     "eat-or-pass": { "command": "$J", "args": ["$S"] }

"@
