# Как собрать ISO Winly из частей GitHub Release

В релизе `Winly-13.8-amd64.iso.zst` лежит сжатый образ, разбитый на части
`Winly-13.8-amd64.iso.zst.part-01`, `part-02`, … каждая меньше 2 ГиБ — это
ограничение GitHub Releases на один файл. Целый ISO в релиз не влезает.

## Linux / WSL

```bash
gh release download v0.1.0 --repo dm1trai/winly --pattern 'Winly-13.8-amd64.iso.zst.part-*'
gh release download v0.1.0 --repo dm1trai/winly --pattern SHA256SUMS
sha256sum -c SHA256SUMS --ignore-missing
cat Winly-13.8-amd64.iso.zst.part-* > Winly-13.8-amd64.iso.zst
zstd -d Winly-13.8-amd64.iso.zst -o Winly-13.8-amd64.iso
```

Запись на USB (замените `/dev/sdX` на нужный диск, все данные на нём будут
уничтожены):

```bash
sudo dd if=Winly-13.8-amd64.iso of=/dev/sdX bs=16M status=progress oflag=sync
```

## Windows (PowerShell)

Скачайте все части релиза в одну папку и склейте их:

```powershell
$parts = Get-ChildItem 'Winly-13.8-amd64.iso.zst.part-*' | Sort-Object Name
$out = [IO.File]::Create((Join-Path $PWD 'Winly-13.8-amd64.iso.zst'))
foreach ($p in $parts) {
  $in = [IO.File]::OpenRead($p.FullName)
  $in.CopyTo($out); $in.Close()
}
$out.Close()
```

Распакуйте `.zst` с помощью `zstd` (например, из официального релиза
facebook/zstd) или 7-Zip с поддержкой Zstandard:

```powershell
zstd.exe -d .\Winly-13.8-amd64.iso.zst -o .\Winly-13.8-amd64.iso
```

Для запуска в локальной ВМ без перезаписи флешки:

```powershell
powershell -ExecutionPolicy Bypass -File .\vm\start-vm.ps1 -CreateDisk
```

Установщик поддерживает Legacy BIOS и UEFI, GPT + ESP 512 МиБ + ext4 +
swapfile, только чистый диск или ВМ (dual-boot и автоматическое сжатие NTFS
не выполняются). Secure Boot для v1 отключите в прошивке: загрузчик —
Debian-подписанный GRUB, но наши модули не подписаны.

## Проверка подписи

`SHA256SUMS.sigstore.json` — keyless-подпись Sigstore/cosign, привязанная к
workflow репозитория `dm1trai/winly`. Проверка:

```bash
cosign verify-blob --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github.com/dm1trai/winly/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  SHA256SUMS
```
