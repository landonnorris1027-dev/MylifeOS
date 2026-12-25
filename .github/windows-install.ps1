# Run only in the dedicated disposable hosted Windows job.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:MYLIFEOS_RUNNER -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'Requires a GitHub-hosted Windows runner'
}
$root = (Resolve-Path 'out/nsis-vm').Path
$testProfile = Join-Path $root 'profile'
$newVersion = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
$old = Join-Path $root 'windows-baseline/0.1.10'
$new = Join-Path $root "windows-candidate/$newVersion"
$links = @('DesktopDirectory','Programs') | ForEach-Object {
    Join-Path ([Environment]::GetFolderPath($_)) 'MyLifeOS.lnk'
}
$shell = New-Object -ComObject WScript.Shell
function Get-MyLifeRegistration {
    $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
    if (Test-Path $key) {
        Get-ItemProperty "$key\*" | Where-Object {
            $_.DisplayName -eq 'MyLifeOS' -or $_.DisplayName -eq "MyLifeOS $($_.DisplayVersion)"
        }
    }
}
function Assert-MyLifeAbsent {
    if ((Get-MyLifeRegistration) -or ($links | Where-Object { Test-Path -LiteralPath $_ })) {
        throw 'Existing registration or shortcut'
    }
}
function Invoke-MyLifeSetup($file) {
    $process = Start-Process -FilePath $file -ArgumentList '/S','/currentuser' -WindowStyle Hidden -PassThru
    if (!$process.WaitForExit(120000) -or $process.ExitCode -ne 0) { throw "Setup failed: $file" }
}
function Install-MyLifeBuild($dir, $commit) {
    $meta = Get-Content "$dir/verification.json" -Raw | ConvertFrom-Json
    $setup = Join-Path $dir "MyLifeOS Setup $($meta.version).exe"
    if ($meta.sourceCommit -ne $commit -or $meta.packagedChecks -ne 'passed' -or
        (Get-FileHash $setup).Hash -ne $meta.installerSha256) { throw 'Unexpected build identity' }
    Invoke-MyLifeSetup $setup
    $registration = @(Get-MyLifeRegistration)
    if ($registration.Count -ne 1 -or $registration[0].DisplayVersion -ne $meta.version) {
        throw 'Missing or ambiguous NSIS registration'
    }
    $targets = foreach ($link in $links) {
        if (!(Test-Path -LiteralPath $link)) { throw "Missing $link" }
        $shell.CreateShortcut($link).TargetPath
    }
    $exe = $targets[0]
    if ($exe -ne $targets[1] -or (Split-Path $exe -Leaf) -ne 'MyLifeOS.exe' -or
        !(Test-Path -LiteralPath $exe)) { throw 'Wrong shortcut target' }
    $asar = Join-Path (Split-Path $exe) 'resources/app.asar'
    $digest = (Get-FileHash $asar).Hash
    if ($digest -ne (Get-Content "$dir/asar.sha256" -Raw).Trim()) { throw 'Installed ASAR mismatch' }
    Write-Host "Installed $commit $($meta.version) $exe installer=$($meta.installerSha256) asar=$digest"
    return $exe
}
function Uninstall-MyLifeBuild($exe) {
    $uninstaller = Join-Path (Split-Path $exe) 'Uninstall MyLifeOS.exe'
    Invoke-MyLifeSetup $uninstaller
    for ($i=0; $i -lt 60; $i++) {
        if (!(Test-Path $exe) -and !(Get-MyLifeRegistration) -and !($links | Where-Object { Test-Path $_ })) { break }
        Start-Sleep 1
    }
    Assert-MyLifeAbsent
    if (Test-Path $exe) { throw 'Installation still present' }
    Write-Host 'PASS uninstall and shortcut removal'
}
$base = '0b11810a672e3cf768225b27c7171f5cbdd218f7'
Assert-MyLifeAbsent
$exe = Install-MyLifeBuild $new $env:GITHUB_SHA
$env:MYLIFEOS_SMOKE_EXE = $exe
node scripts/smoke-packaged.js
Uninstall-MyLifeBuild $exe
$exe = Install-MyLifeBuild $old $base
$env:MYLIFEOS_SMOKE_EXE = $exe
$env:MYLIFEOS_REGRESSION_FIXTURE_OUT = $testProfile
node "$old/scripts/regression-packaged.js"
Remove-Item Env:MYLIFEOS_REGRESSION_FIXTURE_OUT
node .github/windows-profile.cjs $exe $testProfile old
Copy-Item $testProfile "$root/rollback" -Recurse
if ((Get-Content "$old/asar.sha256") -eq (Get-Content "$new/asar.sha256")) { throw 'Identical payloads' }
$upgraded = Install-MyLifeBuild $new $env:GITHUB_SHA
if ($upgraded -ne $exe) { throw 'Upgrade changed the installation path' }
node .github/windows-profile.cjs $upgraded $testProfile upgrade
node .github/windows-profile.cjs $upgraded $testProfile restart
Uninstall-MyLifeBuild $upgraded
$restored = Install-MyLifeBuild $old $base
node .github/windows-profile.cjs $restored "$root/rollback" rollback
Uninstall-MyLifeBuild $restored
