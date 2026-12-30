// Two functions of Windows that JavaScript cannot call. Windows PowerShell does it instead. Where that is not allowed,
// everything works all the same, only slower and with a guess in place of the answer.
import { execFile, spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

const POWERSHELL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const command = (script) => ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'\n${script}`];

/** What the script prints, or null. */
function powershell(script, timeout) {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => { execFile(POWERSHELL, command(script), { windowsHide: true, timeout }, (e, out) => resolve(e ? null : out.trim())); });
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

// The title is handed over in letters that every console leaves alone. It is known to Windows itself, so a game that is busy loading does not have to answer.
const FINDER = `
Add-Type -Namespace LocalTongue -Name Place -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(long point);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint which);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, System.Text.StringBuilder title, int size);
'@
[void][LocalTongue.Place]::SetThreadDpiAwarenessContext([IntPtr](-4))
function Find([long]$point) {
  $window = [LocalTongue.Place]::GetAncestor([LocalTongue.Place]::WindowFromPoint($point), 2)
  $title = New-Object System.Text.StringBuilder 512
  [void][LocalTongue.Place]::GetWindowText($window, $title, 512)
  "$($window.ToInt64()) " + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($title.ToString()))
}
[void](Find 0)
while ($point = [Console]::In.ReadLine()) { [Console]::Out.WriteLine((Find $point)) }
`;

/**
 * Tells which window lies at a point of the screen. Windows that let the mouse through, like our subtitles, do not count. An answer takes
 * a few milliseconds, but getting ready for it a second or two: whoever knows that a question will come starts this beforehand.
 * https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-windowfrompoint
 */
export function windowFinder() {
  if (process.platform !== 'win32') return { at: async () => null, stop() {} };
  const child = spawn(POWERSHELL, command(FINDER), { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }), answers = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  for (const part of [child, child.stdin]) part.on('error', () => {}); // then there is no answer
  return {
    /** @param {{ x: number, y: number }} point  in real pixels @returns {Promise<{ id: string, name: string } | null>} number and title as in the list of windows, null if Windows does not say */
    async at(point) {
      child.stdin.write(`${packed(point)}\n`);
      const line = await Promise.race([answers.next(), new Promise((resolve) => { setTimeout(resolve, 5000).unref(); })]);
      const [, number, title] = line?.value?.match(/^([1-9]\d*) (\S*)$/) ?? [];
      return number ? { id: `window:${number}:0`, name: Buffer.from(title, 'base64').toString() } : null;
    },
    stop() { child.kill(); },
  };
}

/** The same for a single question that nobody has seen coming. */
export async function windowAt(point) {
  const finder = windowFinder();
  try { return await finder.at(point); } finally { finder.stop(); }
}
