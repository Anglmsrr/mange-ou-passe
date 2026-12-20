# One-line install for Windows (PowerShell):
#   irm https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.ps1 | iex
# Downloads the project into .\mange-ou-passe (or $env:MOP_DIR), or updates it, then runs install.ps1 (which asks
# what to do). Without the menu: $env:MOP_ARGS = "-Yes -NoApp" before the command.
$ErrorActionPreference = "Stop"
$Repo = "Anglmsrr/mange-ou-passe"
$Dir = if ($env:MOP_DIR) { $env:MOP_DIR } else { "mange-ou-passe" }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

if (Test-Path (Join-Path $Dir ".git")) {
  Write-Host "-> mise à jour de $Dir"
  & git -C $Dir pull --ff-only
  if ($LASTEXITCODE -ne 0) { throw "git pull a échoué" }
} elseif (Test-Path (Join-Path $Dir "install.ps1")) {
  Write-Host "-> $Dir existe déjà : l'installeur va le mettre à jour"
  $env:MOP_ARGS = "$env:MOP_ARGS -Update"
} elseif (Test-Path $Dir) {
  Write-Host "[x] $Dir existe déjà (choisis un autre dossier : `$env:MOP_DIR = 'autre-nom')" -ForegroundColor Red
  return
} elseif (Get-Command git -ErrorAction SilentlyContinue) {
  Write-Host "-> téléchargement dans $Dir"
  & git clone --depth 1 "https://github.com/$Repo.git" $Dir
  if ($LASTEXITCODE -ne 0) { throw "git clone a échoué" }
} else {
  Write-Host "-> téléchargement dans $Dir (archive, git absent)"
  $zip = Join-Path ([IO.Path]::GetTempPath()) "mange-ou-passe-$([guid]::NewGuid().ToString('N')).zip"
  $tmp = $zip -replace '\.zip$', ''
  $sha = (Invoke-RestMethod "https://api.github.com/repos/$Repo/commits/main").sha
  Invoke-WebRequest -UseBasicParsing "https://codeload.github.com/$Repo/zip/$sha" -OutFile $zip
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  $inner = Get-ChildItem $tmp | Select-Object -First 1
  Move-Item $inner.FullName $Dir
  Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
  [IO.File]::WriteAllText((Join-Path (Resolve-Path $Dir).Path ".mop-version"), $sha)   # tells the app which version this is
}

$installer = Join-Path (Resolve-Path $Dir).Path "install.ps1"
$opts = @(("$env:MOP_ARGS" -split '\s+') | Where-Object { $_ })
if ($env:MOP_TEST) { $opts += "-Test" }
& powershell -NoProfile -ExecutionPolicy Bypass -File $installer @opts
