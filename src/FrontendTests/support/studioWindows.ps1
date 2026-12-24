# Uses the windows of one Studio Pro process through Windows UI Automation; no mouse, keyboard or focus needed.
# Answer:   waits for the dialog that holds Text and presses Button in it.
# OpenPane: chooses Extensions > BGS-UtilityTools > Pane.
# Close:    closes Studio Pro, and saves when it asks.
# Prints one JSON object: done, and what it saw.
param(
  [Parameter(Mandatory)][ValidateSet('MainWindow', 'Answer', 'OpenPane', 'Close')][string]$Action,
  [Parameter(Mandatory)][int]$StudioPid,
  [long]$MainWindow = 0,
  [string]$Text = '',
  [string]$Button = '',
  [string]$Pane = '',
  [int]$Seconds = 20
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class StudioWindows {
  delegate bool Callback(IntPtr window, IntPtr state);
  [DllImport("user32.dll")] static extern bool EnumWindows(Callback callback, IntPtr state);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr command, IntPtr control);
  // WM_COMMAND: what a classic message box gets when one of its buttons is clicked.
  public static bool Click(IntPtr dialog, int id, IntPtr button) { return PostMessage(dialog, 0x0111, new IntPtr(id), button); }
  // WM_CLOSE: what a window gets when its X is clicked.
  public static bool Close(IntPtr window) { return PostMessage(window, 0x0010, IntPtr.Zero, IntPtr.Zero); }
  public static List<IntPtr> Of(int process) {
    var found = new List<IntPtr>();
    EnumWindows((window, state) => { uint owner; GetWindowThreadProcessId(window, out owner); if (owner == process && IsWindowVisible(window)) found.Add(window); return true; }, IntPtr.Zero);
    return found;
  }
}
'@
$scope = [System.Windows.Automation.TreeScope]
$types = [System.Windows.Automation.ControlType]
$all = [System.Windows.Automation.Condition]::TrueCondition
$gone = [System.Windows.Automation.ElementNotAvailableException]
$deadline = (Get-Date).AddSeconds($Seconds)

function Write-Result($result) { [pscustomobject]$result | ConvertTo-Json -Depth 4 -Compress }

# Studio Pro's buttons have no name of their own; the label is a text inside.
function Get-Label($element) {
  $names = @($element.Current.Name) + @($element.FindAll($scope::Descendants, $all) | ForEach-Object { $_.Current.Name })
  return ("$(@($names | Where-Object { $_ -ne '' }) | Select-Object -First 1)" -replace '[&_]', '').Trim()
}

# Every window but the main one, whose tree is huge: title, texts and buttons.
function Get-Dialogs {
  foreach ($handle in [StudioWindows]::Of($StudioPid)) {
    if ($handle.ToInt64() -eq $MainWindow) { continue }
    try {
      $window = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
      $parts = @($window.FindAll($scope::Descendants, $all))
      [pscustomobject]@{
        handle = $handle
        title = $window.Current.Name
        text = (@($parts | ForEach-Object { $_.Current.Name } | Where-Object { $_ -ne '' } | Select-Object -Unique) -join ' | ')
        buttons = @($parts | Where-Object { $_.Current.ControlType -eq $types::Button -or $_.Current.ClassName -eq 'Button' })
      }
    } catch [System.Windows.Automation.ElementNotAvailableException] { }
  }
}

function Format-Dialogs($dialogs) { return , @($dialogs | ForEach-Object { "$($_.title): $($_.text)" }) }

# Presses the one button with one of these labels; false when there is none, or more than one.
function Invoke-Button($dialog, [string[]]$labels) {
  $matching = @($dialog.buttons | Where-Object { (Get-Label $_) -in $labels })
  if ($matching.Count -ne 1) { return $false }
  $invoke = $null
  if ($matching[0].TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) {
    $invoke.Invoke()
    return $true
  }
  # A classic Windows message box: its buttons have no invoke pattern here.
  $id = $matching[0].Current.AutomationId
  if ($matching[0].Current.NativeWindowHandle -eq 0 -or $id -notmatch '^\d+$') { return $false }
  return [StudioWindows]::Click($dialog.handle, [int]$id, [IntPtr]$matching[0].Current.NativeWindowHandle)
}

# The menu item with this label below an element, or null.
function Find-MenuItem($root, [string]$label) {
  $isMenuItem = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ControlTypeProperty), $types::MenuItem
  foreach ($item in $root.FindAll($scope::Descendants, $isMenuItem)) {
    if ((Get-Label $item) -eq $label) { return $item }
  }
  return $null
}

# An open menu can be a window of its own, so those are searched too.
function Find-OpenMenuItem($parent, [string]$label) {
  $item = Find-MenuItem $parent $label
  if ($null -ne $item) { return $item }
  foreach ($handle in [StudioWindows]::Of($StudioPid)) {
    if ($handle.ToInt64() -eq $MainWindow) { continue }
    $item = Find-MenuItem ([System.Windows.Automation.AutomationElement]::FromHandle($handle)) $label
    if ($null -ne $item) { return $item }
  }
  return $null
}

switch ($Action) {
  # 0 while Studio Pro has none yet. Read before a dialog opens, so that can't be taken for the main window.
  'MainWindow' {
    Write-Result @{ done = $true; handle = (Get-Process -Id $StudioPid).MainWindowHandle.ToInt64() }
  }
  'Answer' {
    do {
      $dialogs = @(Get-Dialogs)
      $asked = @($dialogs | Where-Object { $_.text.Contains($Text) })
      if ($asked.Count -gt 0) {
        $pressed = Invoke-Button $asked[0] @($Button)
        Write-Result @{ done = $pressed; windows = (Format-Dialogs $asked) }
        exit 0
      }
      Start-Sleep -Milliseconds 250
    } while ((Get-Date) -lt $deadline)
    Write-Result @{ done = $false; windows = (Format-Dialogs $dialogs) }
  }
  'OpenPane' {
    $problem = ''
    do {
      $opened = @()
      try {
        $MainWindow = (Get-Process -Id $StudioPid).MainWindowHandle.ToInt64()
        if ($MainWindow -eq 0) { throw 'Studio Pro has no window yet' }
        $item = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]$MainWindow)
        foreach ($label in 'Extensions', 'BGS-UtilityTools') {
          $parent = $item
          $item = if ($opened.Count -eq 0) { Find-MenuItem $parent $label } else { Find-OpenMenuItem $parent $label }
          if ($null -eq $item) { throw "there is no menu item $label" }
          $expand = $item.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
          $expand.Expand()
          $opened += $expand
          Start-Sleep -Milliseconds 300
        }
        $item = Find-OpenMenuItem $item $Pane
        if ($null -eq $item) { throw "there is no menu item $Pane" }
        $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        Write-Result @{ done = $true; windows = @() }
        exit 0
      } catch {
        $problem = $_.Exception.Message
        if ($opened.Count -gt 0) { try { $opened[0].Collapse() } catch { } }
      }
      Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)
    Write-Result @{ done = $false; problem = $problem; windows = (Format-Dialogs @(Get-Dialogs)) }
  }
  'Close' {
    $answered = @()
    $dialogs = @()
    [void][StudioWindows]::Close([IntPtr]$MainWindow)
    while ($null -ne (Get-Process -Id $StudioPid -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
      $dialogs = @(Get-Dialogs)
      # Only a question about saving is answered, each once.
      foreach ($dialog in $dialogs | Where-Object { $_.text -match 'save|opslaan' -and $answered -notcontains "$($_.title): $($_.text)" }) {
        if (Invoke-Button $dialog @('Save', 'Save all', 'Yes', 'Opslaan', 'Alles opslaan', 'Ja')) { $answered += "$($dialog.title): $($dialog.text)" }
      }
      Start-Sleep -Milliseconds 500
    }
    $closed = $null -eq (Get-Process -Id $StudioPid -ErrorAction SilentlyContinue)
    Write-Result @{ done = $closed; answered = @($answered); windows = $(if ($closed) { , @() } else { Format-Dialogs $dialogs }) }
  }
}
