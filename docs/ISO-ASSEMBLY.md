# Как собрать ISO Winly из частей GitHub Release

В релизе `Winly-13.8-amd64.iso.tar.gz` лежит сжатый образ (tgz: tar + gzip -9),
разбитый на части `Winly-13.8-amd64.iso.tar.gz.part-01`, `part-02`, … каждая
меньше 2 ГиБ — это ограничение GitHub Releases на один файл. Целый ISO в
релиз не влезает.

## Linux / WSL

```bash
gh release download v1.0.0 --repo dm1trai/winly --pattern 'Winly-13.8-amd64.iso.tar.gz.part-*'
gh release download v1.0.0 --repo dm1trai/winly --pattern SHA256SUMS
sha256sum -c SHA256SUMS --ignore-missing
cat Winly-13.8-amd64.iso.tar.gz.part-* | tar -xzf - -C .
```

После распаковки появится `Winly-13.8-amd64.iso`.

Запись на USB (замените `/dev/sdX` на нужный диск, все данные на нём будут
уничтожены):

```bash
sudo dd if=Winly-13.8-amd64.iso of=/dev/sdX bs=16M status=progress oflag=sync
```

## Windows (PowerShell)

Скачайте все части релиза в одну папку и склейте их:

```powershell
$parts = Get-ChildItem 'Winly-13.8-amd64.iso.tar.gz.part-*' | Sort-Object Name
$out = [IO.File]::Create((Join-Path $PWD 'Winly-13.8-amd64.iso.tar.gz'))
foreach ($p in $parts) {
  $in = [IO.File]::OpenRead($p.FullName)
  $in.CopyTo($out); $in.Close()
}
$out.Close()
tar -xzf .\Winly-13.8-amd64.iso.tar.gz
```

`tar` и `gzip` входят в Windows 10 1803+ и Windows 11; также подойдёт 7-Zip
(два раза «Распаковать»: `.tar.gz` → `.tar` → ISO).

Для запуска в локальной ВМ без перезаписи флешки:

```powershell
powershell -ExecutionPolicy Bypass -File .\vm\start-vm.ps1 -CreateDisk
```

Установщик поддерживает Legacy BIOS и UEFI, GPT + ESP 512 МиБ + ext4 +
swapfile, только чистый диск или ВМ (dual-boot и автоматическое сжатие NTFS
не выполняются). Установщик спрашивает только диск и подтверждение стирания;
пользователь, пароль и имя компьютера задаются в OOBE при первом запуске.
Secure Boot для v1 отключите в прошивке: загрузчик — Debian-подписанный GRUB,
но наши модули не подписаны.

## Проверка подписи

`SHA256SUMS.sigstore.json` — keyless-подпись Sigstore/cosign, привязанная к
workflow репозитория `dm1trai/winly`. Проверка:

```bash
cosign verify-blob --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github.com/dm1trai/winly/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  SHA256SUMS
```
