// Two functions of Windows that JavaScript cannot call. Windows PowerShell does it instead. Where that is not allowed,
// everything works all the same, only slower and with a guess in place of the answer.
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

/** What the script prints, or null. */
function powershell(script, timeout) {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const program = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve) => {
    execFile(program, ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'\n${script}`], { windowsHide: true, timeout }, (e, out) => resolve(e ? null : out.trim()));
  });
}

const faster = (pid) => `
Add-Type -Namespace LocalTongue -Name Speed -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct Throttling { public uint Version, Control, State; }
[DllImport("kernel32.dll")] public static extern bool SetProcessInformation(IntPtr process, int kind, ref Throttling value, int size);
'@
$t = New-Object LocalTongue.Speed+Throttling
$t.Version = 1; $t.Control = 1; $t.State = 0
[LocalTongue.Speed]::SetProcessInformation((Get-Process -Id ${pid}).Handle, 4, [ref]$t, 12)
`;

/**
 * Normal speed for one of our own processes, but behind the game when both want the same processor. While a game is in
 * front, Windows runs programs without a window of their own slowly and on the economical cores. The text reader is such a
 * program: beside a running game it took four times as long. The translation engine does this by itself.
 * https://learn.microsoft.com/windows/win32/api/processthreadsapi/nf-processthreadsapi-setprocessinformation
 */
export async function normalSpeed(pid) {
  if (!Number.isInteger(pid)) return false;
  try { os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not essential */ }
  return /True/.test(await powershell(faster(pid), 30_000));
}

/** A point as Windows wants it: both numbers in one, y in the upper half. */
export const packed = ({ x, y }) => BigInt.asIntN(64, (BigInt(y) << 32n) | BigInt.asUintN(32, BigInt(x)));

/**
 * The number of the window at a point of the screen (in real pixels), null if Windows does not say. Windows that let the
 * mouse through, like our subtitles, do not count. Takes about a second.
 * https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-windowfrompoint
 */
export async function windowAt(point) {
  const out = await powershell(`
Add-Type -Namespace LocalTongue -Name Place -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(long point);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint which);
'@
[void][LocalTongue.Place]::SetThreadDpiAwarenessContext([IntPtr](-4))
[LocalTongue.Place]::GetAncestor([LocalTongue.Place]::WindowFromPoint(${packed(point)}), 2).ToInt64()
`, 5000);
  return /^[1-9]\d*$/.test(out ?? '') ? out : null;
}
