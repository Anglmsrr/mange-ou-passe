# One-line install for Windows (PowerShell):
#   irm https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.ps1 | iex
# Downloads the project into .\mange-ou-passe (or $env:MOP_DIR), then runs install.ps1.
$ErrorActionPreference = "Stop"
$Repo = "Anglmsrr/mange-ou-passe"
$Dir = if ($env:MOP_DIR) { $env:MOP_DIR } else { "mange-ou-passe" }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

if (Test-Path (Join-Path $Dir ".git")) {
  Write-Host "-> mise à jour de $Dir"
  & git -C $Dir pull --ff-only
  if ($LASTEXITCODE -ne 0) { throw "git pull a échoué" }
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
  Invoke-WebRequest -UseBasicParsing "https://codeload.github.com/$Repo/zip/refs/heads/main" -OutFile $zip
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  $inner = Get-ChildItem $tmp | Select-Object -First 1
  Move-Item $inner.FullName $Dir
  Remove-Item $zip, $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

$installer = Join-Path (Resolve-Path $Dir).Path "install.ps1"
& powershell -NoProfile -ExecutionPolicy Bypass -File $installer
