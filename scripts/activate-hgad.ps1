# Local Windows UI. The owner chooses their own password. No CLI credential arguments.
param([Parameter(Mandatory=$true)][string]$PrivateDirectory)
$ErrorActionPreference='Stop'
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1" -ErrorAction Stop
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1" -ErrorAction Stop
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$endpoint='https://ec-company-store.yasserdyabhgad1.workers.dev'
$file=Join-Path $PrivateDirectory 'activation.dpapi'
if(!(Test-Path -LiteralPath $file)){throw 'Activation has not been requested or is already complete'}
# Exercise decryption and the pinned endpoint from this exact process before displaying any fields.
$credential=[Net.NetworkCredential]::new('', (Microsoft.PowerShell.Security\ConvertTo-SecureString ([IO.File]::ReadAllText($file).Trim())))
if($credential.Password -notmatch '^[a-f0-9]{64}$'){throw 'Invalid setup code'}
$window=New-Object Windows.Forms.Form
$window.Text='EasyCommercial | HGAD setup ready'
$window.ClientSize=New-Object Drawing.Size(510,350)
$window.StartPosition='CenterScreen'
$window.MaximizeBox=$false
$window.FormBorderStyle='FixedDialog'
$window.Font=New-Object Drawing.Font('Segoe UI',10)
function Add-ECField([string]$Kind,[int]$Y,[string]$Caption,[int]$Height=27){
 $control=New-Object ("Windows.Forms."+$Kind)
 $control.Location=New-Object Drawing.Point(22,$Y)
 $control.Size=New-Object Drawing.Size(466,$Height)
 $control.Text=$Caption
 $window.Controls.Add($control)
 return $control
}
$heading=Add-ECField Label 15 'Set your EasyCommercial cloud password' 32
$heading.Font=New-Object Drawing.Font('Segoe UI Semibold',14)
$description=Add-ECField Label 54 'HGAD   /   Yasser Diab   /   yasserdyabhgad@gmail.com'
$first=Add-ECField Label 95 'New password (at least 15 characters)'
$a=Add-ECField TextBox 122 ''
$last=Add-ECField Label 162 'Confirm password'
$b=Add-ECField TextBox 188 ''
$a.UseSystemPasswordChar=$true
$b.UseSystemPasswordChar=$true
$info=Add-ECField Label 225 'This links your existing HGAD manager account. Use this password for all your companies. Never share it in chat.' 49
$submit=Add-ECField Button 287 'Activate my account' 40
$window.AcceptButton=$submit
$window.Add_Shown({$window.WindowState='Normal';$window.Show();$window.Activate();[void]$a.Focus()})
$submit.Add_Click({
 if($a.Text -cne $b.Text -or $a.Text.Length -lt 15 -or $a.Text.Length -gt 256){$info.Text='Use two matching passwords of 15 to 256 characters.';return}
 $submit.Enabled=$false
 $info.Text='Activating with EasyCommercial over HTTPS...'
 $window.Refresh()
 $token=$null
 try{
  $key=$credential.Password
  $body=@{email='yasserdyabhgad@gmail.com';password=$a.Text;challenge=$key}|ConvertTo-Json -Compress
  $step='link'
  try{
   $reply=Invoke-RestMethod -Uri "$endpoint/platform/activate" -Method Post -MaximumRedirection 0 -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 35
  }catch{
    $status=[int]$_.Exception.Response.StatusCode
    if($status -eq 403 -or $status -eq 409 -or !$status -or $status -ge 500){
      $step='verify'
      $login=@{email='yasserdyabhgad@gmail.com';password=$a.Text}|ConvertTo-Json -Compress
      $reply=Invoke-RestMethod -Uri "$endpoint/platform/login" -Method Post -MaximumRedirection 0 -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($login)) -TimeoutSec 35
    }else{throw}
  }
  $token=$reply.token
  $step='workspace'
  if(!$token){throw 'Activation did not complete'}
  $a.Clear();$b.Clear()
  $headers=@{Authorization='Bearer '+$token}
  $me=Invoke-RestMethod -Uri "$endpoint/platform/me" -Headers $headers -MaximumRedirection 0
  if(!$me.owner -or $me.companies[0].name -ne 'HGAD'){throw 'Account link check failed'}
  $workspace=Invoke-RestMethod -Uri "$endpoint/platform/open" -Headers $headers -MaximumRedirection 0 -ContentType 'application/json' -Method Post -Body (@{id=$me.companies[0].id}|ConvertTo-Json -Compress)
  if($workspace.user.id -ne 11 -or !$workspace.user.company_admin){throw 'Workspace check failed'}
  Remove-Item -LiteralPath $file
  [IO.File]::WriteAllText((Join-Path $PrivateDirectory 'owner-linked.txt'),'HGAD manager 11 confirmed '+[DateTime]::UtcNow.ToString('o'))
  [void][Windows.Forms.MessageBox]::Show($window,'Your HGAD account is activated. Sign in with your email and password in EasyCommercial 3.0.2.','EasyCommercial')
  $window.Close()
 }catch{
  $errorTag=$step+' / '+[int]$_.Exception.Response.StatusCode+' / '+$_.Exception.GetType().Name+' / '+$_.InvocationInfo.ScriptLineNumber
  [IO.File]::WriteAllText((Join-Path $PrivateDirectory 'owner-check.txt'),$errorTag)
  $info.Text=if($token){'Password set. Please verify the HGAD workspace in the app.'}else{'Could not confirm activation. '+$errorTag}
  $submit.Enabled=$true
 }finally{
  if($token){try{[void](Invoke-RestMethod -Method Post -Uri "$endpoint/platform/logout" -ContentType 'application/json' -Body '{}' -Headers @{Authorization='Bearer '+$token} -MaximumRedirection 0)}catch{}}
  $a.Clear();$b.Clear();$login=$null;$body=$null;$token=$null;$key=$null;$headers=$null;$reply=$null;$workspace=$null
 }
})
try{[void]$window.ShowDialog()}finally{$window.Dispose()}
