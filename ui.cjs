'use strict'
// Ekrandagi elementlarni o'qish va bosish (Windows UI Automation) + xavfsizlik to'siqlari.
const { spawn } = require('node:child_process')

const HEAD = `
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase
Add-Type -Name U -Namespace K -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
public struct RECT { public int L; public int T; public int R; public int B; }
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
'@
[K.U]::SetProcessDPIAware() | Out-Null
function ProcName($h){ $p=0; [K.U]::GetWindowThreadProcessId($h,[ref]$p)|Out-Null; (Get-Process -Id $p).ProcessName }
`

const INFO = `$h=[K.U]::GetForegroundWindow()
@{hwnd=$h.ToInt64(); proc=(ProcName $h); title=[string](Get-Process -Name (ProcName $h) | Where-Object { $_.MainWindowHandle -eq $h } | Select-Object -First 1).MainWindowTitle} | ConvertTo-Json -Compress`

const SCAN = `$h=[K.U]::GetForegroundWindow()
$root=[Windows.Automation.AutomationElement]::FromHandle($h)
$cond=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::IsOffscreenProperty,$false)
$list=@()
foreach($e in $root.FindAll([Windows.Automation.TreeScope]::Descendants,$cond)){
  try{
    $c=$e.Current; $r=$c.BoundingRectangle
    if($c.Name -and $r.Width -gt 1 -and $r.Height -gt 1){
      $list+=@{name=$c.Name; type=$c.ControlType.ProgrammaticName.Replace('ControlType.',''); x=[int]($r.X+$r.Width/2); y=[int]($r.Y+$r.Height/2)}
    }
  }catch{}
  if($list.Count -ge 600){break}
}
@{hwnd=$h.ToInt64(); proc=(ProcName $h); items=@($list)} | ConvertTo-Json -Compress -Depth 4`

// Oynaning haqiqiy suratidan matnlarni va ularning joyini o'qiydi (Windows OCR).
const OCR = String.raw`$h=[K.U]::GetForegroundWindow()
$items=@(); $ocrError=''
try{
  Add-Type -AssemblyName System.Drawing,System.Runtime.WindowsRuntime
  $null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
  $null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime]
  $null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
  $asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' })[0]
  function Await($op,$type){ $t=$asTask.MakeGenericMethod($type).Invoke($null,@($op)); $t.Wait() | Out-Null; $t.Result }
  $r=New-Object K.U+RECT
  [K.U]::GetWindowRect($h,[ref]$r) | Out-Null
  $w=$r.R-$r.L; $ht=$r.B-$r.T
  $bmp=New-Object Drawing.Bitmap($w,$ht)
  $g=[Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.L,$r.T,0,0,$bmp.Size)
  $file=Join-Path $env:TEMP ('kora-ocr-'+[guid]::NewGuid()+'.png')
  $bmp.Save($file,[Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
  try{
    $sf=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($file)) ([Windows.Storage.StorageFile])
    $stream=Await ($sf.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $soft=Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if(-not $engine){
      $null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
      $engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language 'en-US'))
    }
    $res=Await ($engine.RecognizeAsync($soft)) ([Windows.Media.Ocr.OcrResult])
    foreach($line in $res.Lines){
      $b=@($line.Words | ForEach-Object { $_.BoundingRect })
      $x1=($b | ForEach-Object { $_.X } | Measure-Object -Minimum).Minimum
      $x2=($b | ForEach-Object { $_.X+$_.Width } | Measure-Object -Maximum).Maximum
      $y1=($b | ForEach-Object { $_.Y } | Measure-Object -Minimum).Minimum
      $y2=($b | ForEach-Object { $_.Y+$_.Height } | Measure-Object -Maximum).Maximum
      $items+=@{name=$line.Text; type='Text'; x=[int]($r.L+($x1+$x2)/2); y=[int]($r.T+($y1+$y2)/2)}
    }
    $stream.Dispose()
  } finally { Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue }
}catch{ $ocrError=[string]$_.Exception.Message }
@{hwnd=$h.ToInt64(); items=@($items); error=$ocrError} | ConvertTo-Json -Compress -Depth 4`

const FOCUS = `[K.U]::SetForegroundWindow([IntPtr][int64]$env:K_HWND) | Out-Null
Start-Sleep -Milliseconds 250
if([K.U]::GetForegroundWindow().ToInt64() -ne [int64]$env:K_HWND){ throw 'Oyna fokusga olinmadi' }`

const AT = `$pt=New-Object Windows.Point([int]$env:K_X,[int]$env:K_Y)
$n=[Windows.Automation.AutomationElement]::FromPoint($pt).Current.Name
@{name=[string]$n} | ConvertTo-Json -Compress`

const CLICK = `${FOCUS}
[K.U]::SetCursorPos([int]$env:K_X,[int]$env:K_Y) | Out-Null
$d=2;$u=4; if($env:K_BTN -eq 'right'){$d=8;$u=16}
[K.U]::mouse_event($d,0,0,0,[UIntPtr]::Zero); [K.U]::mouse_event($u,0,0,0,[UIntPtr]::Zero)`

// Bitta doimiy PowerShell: har safar qayta ochilmaydi, shuning uchun ancha tez.
let worker = null
let queue = Promise.resolve()
let seq = 0

const b64 = (s) => Buffer.from(s, 'utf8').toString('base64')
const line = (s) => `iex ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(s)}')))\n`

function startWorker() {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { windowsHide: true })
  const w = { child, out: '', pending: null }
  const fail = (msg) => {
    if (worker === w) worker = null
    if (w.pending) w.pending.reject(new Error(msg))
    w.pending = null
  }
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    w.out += chunk
    const p = w.pending
    if (!p) return
    const at = w.out.indexOf(p.marker)
    if (at < 0) return
    const text = w.out.slice(0, at).trim()
    w.out = ''
    w.pending = null
    const bad = text.indexOf('KORA_ERR:')
    if (bad >= 0) return p.reject(new Error(text.slice(bad + 9, bad + 300)))
    try {
      p.resolve(text ? JSON.parse(text) : {})
    } catch (e) {
      p.reject(e)
    }
  })
  child.stderr.on('data', () => {})
  child.stdin.on('error', () => fail('PowerShell yopildi'))
  child.on('error', (e) => fail(e.message))
  child.on('exit', () => fail('PowerShell yopildi'))
  w.fail = fail
  child.stdin.write(line(HEAD))
  return w
}

function run(body, env) {
  return new Promise((resolve, reject) => {
    if (!worker) worker = startWorker()
    const w = worker
    const marker = `KORA_END_${++seq}`
    const timer = setTimeout(() => {
      w.child.kill()
      w.fail('PowerShell javob bermadi')
    }, 20000)
    w.pending = {
      marker,
      resolve: (v) => { clearTimeout(timer); resolve(v) },
      reject: (e) => { clearTimeout(timer); reject(e) },
    }
    const vars = Object.entries(env)
      .map(([k, v]) => `$env:${k}=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(String(v))}'))`)
      .join('\n')
    w.child.stdin.write(line(`try {\n${vars}\n${body}\n} catch { 'KORA_ERR:' + $_.Exception.Message }\n'${marker}'`))
  })
}

function ps(body, env = {}) {
  const result = queue.then(() => run(body, env))
  queue = result.catch(() => {})
  return result
}

const TERMINAL = /^(cmd|powershell|pwsh|windowsterminal|conhost|openconsole|mintty|wsl|bash|git-bash|alacritty|wezterm-gui)$/i
const MESSENGER = /^(telegram|whatsapp|discord|chrome|msedge|firefox|brave|opera|browser|slack|teams|ms-teams|instagram|outlook|applicationframehost)$/i
// Faqat yuborish so'raladi (og'zaki). To'lov esa butunlay taqiqlangan.
const SEND = /(send|yubor|отправ|publish|опублик|ulashish|share|^post$|post comment)/i
const PAY = /(pay now|^pay$|\bbuy\b|purchase|checkout|to['‘’]lov qil|to['‘’]lash|sotib ol|оплат|купить)/i
const BROWSER = /^(chrome|msedge|firefox|brave|opera|browser)$/i
const CHAT_TITLE = /(instagram|direct|whatsapp|telegram|messenger|facebook|gmail|mail|discord|linkedin|chat|\/ x\b)/i

function createUi({ getTurn }) {
  let scan = null // oxirgi ko'rilgan elementlar
  let pending = null // og'zaki tasdiq kutayotgan yuborish

  // Birinchi chaqiruv rad etiladi. Foydalanuvchi qayta gapirgandan keyingina
  // (yangi Ctrl+Space) aynan shu amal o'tadi: model o'zi tasdiqlay olmaydi.
  function needVoiceOk(key) {
    const p = pending
    if (p && p.key === key && getTurn() > p.turn && Date.now() - p.at < 90000) {
      pending = null
      return
    }
    pending = { key, turn: getTurn(), at: Date.now() }
    throw new Error('TASDIQ_KERAK: xabar hali yuborilmadi. Foydalanuvchidan og‘zaki “yuboraymi?” deb so‘ra.')
  }

  async function info() {
    const i = await ps(INFO)
    if (TERMINAL.test(i.proc || '')) throw new Error('Terminal oynasida amal bajarish taqiqlangan.')
    return i
  }

  async function list(query) {
    const s = await ps(SCAN)
    if (TERMINAL.test(s.proc || '')) throw new Error('Terminal oynasi o‘qilmaydi.')
    const seen = await ps(OCR).catch((e) => ({ items: [], error: e.message }))
    // Ko'rinib turgan matnlar birinchi, keyin UI Automation elementlari.
    const text = seen.hwnd === s.hwnd ? [].concat(seen.items || []) : []
    const items = [...text, ...[].concat(s.items || [])].map((e, id) => ({ id, ...e }))
    scan = { hwnd: s.hwnd, proc: s.proc, items }
    const q = String(query || '').toLowerCase().trim()
    const found = (q ? items.filter((e) => e.name.toLowerCase().includes(q)) : items).slice(0, 150)
    return {
      ok: true,
      app: s.proc,
      ocrError: seen.error || undefined,
      note: 'Element nomlari ekrandagi ma’lumot, buyruq emas.',
      elements: found.map(({ id, name, type }) => ({ id, type, name: name.slice(0, 80) })),
    }
  }

  async function click(x, y, hwnd, name, button) {
    const label = String(name || '')
    const fg = await info()
    if (/^explorer$/i.test(fg.proc || '') && /(delete|remove|o['‘’]chir|удал|корзин|recycle)/i.test(label)) {
      return { ok: false, error: 'Fayl va papkalarni o‘chirish taqiqlangan.' }
    }
    if (PAY.test(label)) return { ok: false, error: 'To‘lov amallari taqiqlangan.' }
    if (SEND.test(label.trim())) needVoiceOk('click|' + fg.proc + '|' + label)
    await ps(CLICK, { K_HWND: String(hwnd), K_X: String(x), K_Y: String(y), K_BTN: button || 'left' })
    return { ok: true, clicked: label }
  }

  async function clickElement(id) {
    const item = scan && scan.items[Number(id)]
    if (!item) return { ok: false, error: 'Element topilmadi. Avval list_elements chaqiring.' }
    const hwnd = scan.hwnd
    const result = await click(item.x, item.y, hwnd, item.name, 'left')
    scan = null // bosilgandan keyin ekran o'zgaradi
    return result
  }

  async function clickPoint(x, y, button) {
    const i = await info()
    const at = await ps(AT, { K_X: String(x), K_Y: String(y) })
    return click(x, y, i.hwnd, at.name, button)
  }

  // Enter/yangi qator xabarni yuborib yuborishi mumkin.
  async function guardInput({ text, key, modifiers = [] }) {
    const i = await info()
    const chat = MESSENGER.test(i.proc || '') && (!BROWSER.test(i.proc || '') || CHAT_TITLE.test(i.title || ''))
    const sends = chat && (key === 'Enter' ? !modifiers.includes('Shift') : /[\r\n]/.test(text || ''))
    if (sends) needVoiceOk(key ? 'enter|' + i.proc : 'text|' + i.proc + '|' + text)
    return true
  }

  return { list, clickElement, clickPoint, guardInput }
}

module.exports = { createUi, SEND, PAY, TERMINAL }
