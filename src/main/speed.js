// While a game is in front, Windows runs programs without a window of their own slowly and on the economical cores.
// The text reader is such a program: beside a running game it took four times as long. Windows has a function to ask
// for normal speed:
// https://learn.microsoft.com/windows/win32/api/processthreadsapi/nf-processthreadsapi-setprocessinformation
// JavaScript cannot call it, so Windows PowerShell does, once per start. Where that is not allowed, everything
// works all the same, only slower. The translation engine does this by itself.
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const script = (pid) => `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace LocalTongue -Name Speed -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct Throttling { public uint Version, Control, State; }
[DllImport("kernel32.dll")] public static extern bool SetProcessInformation(IntPtr process, int kind, ref Throttling value, int size);
'@
$t = New-Object LocalTongue.Speed+Throttling
$t.Version = 1; $t.Control = 1; $t.State = 0
[LocalTongue.Speed]::SetProcessInformation((Get-Process -Id ${pid}).Handle, 4, [ref]$t, 12)
`;

/** Normal speed for one of our own processes, but behind the game when both want the same processor. */
export function normalSpeed(pid) {
  if (process.platform !== 'win32' || !Number.isInteger(pid)) return Promise.resolve(false);
  try { os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not essential */ }
  const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve) => {
    execFile(powershell, ['-NoProfile', '-NonInteractive', '-Command', script(pid)], { windowsHide: true, timeout: 30_000 }, (e, out) => resolve(!e && /True/.test(out)));
  });
}
