param(
    [string]$IsoPath = "",
    [string]$DiskPath = "",
    [int]$MemoryGB = 4,
    [int]$Cpus = 2,
    [switch]$CreateDisk,
    [switch]$BootFromDisk,
    [switch]$Vnc,
    [switch]$UseWhpx,
    [switch]$SkipSound
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not $DiskPath) { $DiskPath = Join-Path $PSScriptRoot "disks\winly.qcow2" }
if (-not $IsoPath) {
    foreach ($candidate in @(
        (Join-Path $RepoRoot "dist\Winly-13.8-amd64.iso"),
        (Join-Path $PSScriptRoot "downloads\winly.iso")
    )) {
        if (Test-Path -LiteralPath $candidate) { $IsoPath = $candidate; break }
    }
}

$qemu = $null
foreach ($candidate in @(
    $env:QEMU_PATH,
    (Get-Command "qemu-system-x86_64.exe" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
    "C:\Program Files\qemu\qemu-system-x86_64.exe",
    "C:\Program Files\QEMU\qemu-system-x86_64.exe"
)) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { $qemu = $candidate; break }
}
if (-not $qemu) {
    throw "QEMU не найден. Установите его: winget install SoftwareFreedomConservancy.QEMU, либо задайте QEMU_PATH."
}
$qemuDir = Split-Path -Parent $qemu
$qemuImg = Join-Path $qemuDir "qemu-img.exe"

New-Item -ItemType Directory -Force (Split-Path -Parent $DiskPath) | Out-Null
if (-not (Test-Path -LiteralPath $DiskPath)) {
    if (-not $CreateDisk) {
        throw "Диск ВМ не найден: $DiskPath. Запустите с -CreateDisk, чтобы создать новый qcow2 на 32 ГиБ."
    }
    if (-not (Test-Path -LiteralPath $qemuImg)) { throw "qemu-img.exe не найден рядом с QEMU: $qemuImg" }
    & $qemuImg create -f qcow2 $DiskPath 32G | Out-Host
}
if (-not $BootFromDisk -and (-not $IsoPath -or -not (Test-Path -LiteralPath $IsoPath))) {
    throw "ISO не найден. Укажите -IsoPath, скачайте и склейте ISO по docs/ISO-ASSEMBLY.md или положите его в vm\downloads\winly.iso."
}

$argsList = @(
    "-m", "${MemoryGB}G",
    "-smp", "$Cpus",
    "-machine", "q35",
    "-drive", "file=$DiskPath,if=virtio,format=qcow2",
    "-nic", "user,model=e1000",
    "-device", "qemu-xhci",
    "-device", "usb-tablet",
    "-vga", "qxl",
    "-rtc", "base=localtime"
)
if ($UseWhpx) {
    $argsList += @("-accel", "whpx", "-cpu", "host")
} else {
    $argsList += @("-accel", "tcg,thread=multi", "-cpu", "max")
}
if ($SkipSound) { $argsList += @("-audiodev", "none") }
if ($Vnc) {
    $argsList += @("-display", "none", "-vnc", "127.0.0.1:1")
    Write-Host "VNC: 127.0.0.1:5901 (подключитесь VNC-клиентом; пароль не задан, слушается только localhost)"
} else {
    $argsList += @("-display", "gtk")
}
if (-not $BootFromDisk) {
    $argsList += @("-cdrom", $IsoPath, "-boot", "order=d,menu=on")
} else {
    $argsList += @("-boot", "order=c,menu=on")
}

Write-Host "QEMU: $qemu"
Write-Host "Диск: $DiskPath"
if (-not $BootFromDisk) { Write-Host "ISO: $IsoPath" }
Write-Host "Акселерация: $(if ($UseWhpx) { 'WHPX' } else { 'TCG (программная; на этом ПК аппаратная виртуализация в прошивке выключена)' })"
& $qemu @argsList
