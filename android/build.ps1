param(
    [Parameter(Mandatory)][uri]$SiteUrl,
    [Parameter(Mandatory)][string]$OutputApk
)
$ErrorActionPreference = 'Stop'
if ($SiteUrl.Scheme -ne 'https' -or !$SiteUrl.Host -or !$SiteUrl.IsDefaultPort -or $SiteUrl.UserInfo -or $SiteUrl.Query -or $SiteUrl.Fragment) {
    throw 'Use the final HTTPS page URL without a fragment, query, or credentials.'
}

$toolRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../dami-android-tools')).Path
$jdk = (Get-ChildItem -Directory -LiteralPath $toolRoot | Where-Object Name -Like 'jdk-*' | Select-Object -First 1).FullName
$sdk = Join-Path $toolRoot 'android-15'
$platform = Join-Path $toolRoot 'android-35/android.jar'
$build = Join-Path $PSScriptRoot ('build/' + [guid]::NewGuid().ToString('N'))
$signing = Join-Path $PSScriptRoot 'signing'
New-Item -ItemType Directory -Path $build,$signing,"$build/classes","$build/dex","$build/generated" -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'res') -Destination $build -Recurse
$uri = [System.Security.SecurityElement]::Escape($SiteUrl.AbsoluteUri)
"<resources><string name=`"diary_url`" translatable=`"false`">$uri</string></resources>" |
    Set-Content -Encoding utf8 -LiteralPath "$build/res/values/build_url.xml"

function Invoke-BuildTool {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$([IO.Path]::GetFileName($Executable)) failed (exit $LASTEXITCODE)" }
}

$aapt2 = Join-Path $sdk 'aapt2.exe'
$java = Join-Path $jdk 'bin/java.exe'
Invoke-BuildTool $aapt2 @('compile','--dir',"$build/res",'-o',"$build/resources.zip")
Invoke-BuildTool $aapt2 @('link','-I',$platform,'--manifest',(Join-Path $PSScriptRoot 'AndroidManifest.xml'),
    '--java',"$build/generated",'-o',"$build/unsigned.apk","$build/resources.zip")
$sourceFiles = @(Get-ChildItem -Recurse -File -LiteralPath (Join-Path $PSScriptRoot 'java'),"$build/generated" -Filter '*.java' | ForEach-Object FullName)
Invoke-BuildTool (Join-Path $jdk 'bin/javac.exe') (@('-encoding','UTF-8','-source','8','-target','8','-bootclasspath',$platform,'-d',"$build/classes") + $sourceFiles)
$classFiles = @(Get-ChildItem -Recurse -File -LiteralPath "$build/classes" -Filter '*.class' | ForEach-Object FullName)
Invoke-BuildTool $java (@('-cp',(Join-Path $sdk 'lib/d8.jar'),'com.android.tools.r8.D8','--lib',$platform,'--min-api','24','--output',"$build/dex") + $classFiles)
Invoke-BuildTool (Join-Path $jdk 'bin/jar.exe') @('--update','--file',"$build/unsigned.apk",'-C',"$build/dex",'classes.dex')
Invoke-BuildTool (Join-Path $sdk 'zipalign.exe') @('-f','4',"$build/unsigned.apk","$build/aligned.apk")

$key = Join-Path $signing 'dami-signing.p12'
$password = Join-Path $signing 'key-password.dpapi'
try {
    if (!(Test-Path -LiteralPath $key)) {
        $env:DAMI_APK_SIGN_PASS = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
        Invoke-BuildTool (Join-Path $jdk 'bin/keytool.exe') @('-genkeypair','-storetype','PKCS12','-keystore',$key,
            '-storepass:env','DAMI_APK_SIGN_PASS','-alias','dami','-keyalg','RSA','-keysize','2048','-validity','10000',
            '-dname','CN=Da Mi Weight Diary')
        ConvertTo-SecureString -String $env:DAMI_APK_SIGN_PASS -AsPlainText -Force | ConvertFrom-SecureString |
            Set-Content -Encoding ascii -LiteralPath $password
    } else {
        $secret = Get-Content -Raw -LiteralPath $password
        $env:DAMI_APK_SIGN_PASS = [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $secret.Trim())).Password
    }
    $apkSigner = Join-Path $sdk 'lib/apksigner.jar'
    Invoke-BuildTool $java @('-jar',$apkSigner,'sign','--ks',$key,'--ks-key-alias','dami',
        '--ks-pass','env:DAMI_APK_SIGN_PASS','--out',"$build/signed.apk","$build/aligned.apk")
    Invoke-BuildTool $java @('-jar',$apkSigner,'verify','--verbose',"$build/signed.apk")
    Invoke-BuildTool (Join-Path $sdk 'aapt.exe') @('dump','badging',"$build/signed.apk")
    $target = [IO.Path]::GetFullPath($OutputApk)
    Copy-Item -LiteralPath "$build/signed.apk" -Destination $target
    Write-Output $target
} finally {
    Remove-Item Env:DAMI_APK_SIGN_PASS -ErrorAction SilentlyContinue
}
