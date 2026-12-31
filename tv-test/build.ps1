# Builds duck-tv-test.apk with the tools that come with Android Studio.
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$project = Split-Path $here
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$tools = "$sdk\build-tools\36.0.0"
$platform = "$sdk\platforms\android-36\android.jar"
$env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr"
$java = "$env:JAVA_HOME\bin"
$out = "$here\build"
$apk = "$here\duck-tv-test.apk"

function Invoke-Tool([string]$name, [scriptblock]$run) {
    # Tools write warnings to the error stream, so judge them by exit code only.
    $ErrorActionPreference = 'Continue'
    & $run
    if ($LASTEXITCODE -ne 0) { throw "$name failed with code $LASTEXITCODE" }
}

if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory -Force "$out\classes", "$out\dex", "$out\assets" | Out-Null

Push-Location $project
try {
    Invoke-Tool 'Page build' { npx vite build tv-test --config tv-test/vite.config.js --logLevel warn }
} finally { Pop-Location }

Invoke-Tool 'aapt2 compile' { & "$tools\aapt2.exe" compile --dir "$here\res" -o "$out\res.zip" }
Invoke-Tool 'aapt2 link' {
    & "$tools\aapt2.exe" link -o "$out\base.apk" -I $platform --manifest "$here\AndroidManifest.xml" `
        --min-sdk-version 28 --target-sdk-version 34 `
        --version-code 1 --version-name 1.0 --debug-mode "$out\res.zip"
}
Invoke-Tool 'javac' {
    & "$java\javac.exe" -encoding UTF-8 -source 11 -target 11 -Xlint:-options -classpath $platform `
        -d "$out\classes" "$here\MainActivity.java"
}
$classes = Get-ChildItem "$out\classes" -Recurse -Filter *.class | ForEach-Object FullName
Invoke-Tool 'd8' { & "$tools\d8.bat" --min-api 28 --lib $platform --output "$out\dex" $classes }
Invoke-Tool 'jar' { & "$java\jar.exe" uf "$out\base.apk" -C "$out\dex" classes.dex }
# aapt2 would store these with Windows backslashes, which Android can't open.
Invoke-Tool 'jar' { & "$java\jar.exe" uf "$out\base.apk" -C $out assets }
Invoke-Tool 'zipalign' { & "$tools\zipalign.exe" -f 4 "$out\base.apk" "$out\aligned.apk" }

$key = "$here\test.keystore"
if (-not (Test-Path $key)) {
    Invoke-Tool 'keytool' {
        & "$java\keytool.exe" -genkeypair -keystore $key -alias test -storepass android -keypass android `
            -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Duck TV test'
    }
}
Invoke-Tool 'apksigner' {
    & "$tools\apksigner.bat" sign --ks $key --ks-pass pass:android --out $apk "$out\aligned.apk"
}
Remove-Item -Recurse -Force $out
if (Test-Path "$apk.idsig") { Remove-Item "$apk.idsig" }
"Built $apk ($([math]::Round((Get-Item $apk).Length / 1MB, 1)) MB)"
