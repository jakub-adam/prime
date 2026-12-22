# Prepares GitHub's Windows machine for desktop.spec.ts. Not for your own PC: it changes machine settings.
if (-not $env:CI) { throw 'Only for CI' }
# WebView2 ignores the environment variable for these when it runs as administrator, but reads the policy.
# The first opens the app to Playwright. The second keeps api.github.com out of reach, so nothing gets to the
# real one before the test's stand-in is in place.
$key = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
New-Item -Force $key | Out-Null
Set-ItemProperty $key 'prime.exe' '--remote-debugging-port=9333 --host-resolver-rules="MAP api.github.com ~NOTFOUND"'
try { Set-DisplayResolution -Width 1920 -Height 1080 -Force -ErrorAction Stop } catch { "Screen size stays as it is: $_" }
