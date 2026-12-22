$exe = "$env:LOCALAPPDATA\Prime\prime.exe"
"exists: $(Test-Path $exe)"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9333'
$env:RUST_BACKTRACE = '1'
New-Item -ItemType Directory -Force test-results | Out-Null
$p = Start-Process $exe -PassThru -RedirectStandardError test-results\err.txt -RedirectStandardOutput test-results\out.txt
Start-Sleep 12
"exited: $($p.HasExited) code: $($p.ExitCode) window: $((Get-Process prime -ErrorAction SilentlyContinue).MainWindowHandle)"
Get-Content test-results\err.txt
Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Select-Object -First 1 | ForEach-Object { $_.CommandLine }
Get-NetTCPConnection -LocalPort 9333 -ErrorAction SilentlyContinue | Format-Table | Out-String
Get-WinEvent -FilterHashtable @{LogName='Application'; Level=2} -MaxEvents 3 -ErrorAction SilentlyContinue | ForEach-Object { $_.Message.Substring(0, [Math]::Min(400, $_.Message.Length)) }
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; "screen $b"; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save("$pwd\test-results\diag.png")
Get-ChildItem -Recurse "$env:LOCALAPPDATA\com.jakubadam.prime" -Depth 1 | ForEach-Object FullName
Stop-Process -Name prime -Force -ErrorAction SilentlyContinue
