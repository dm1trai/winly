# Winly Decoration

Плагин KDecoration3 для KWin 6 (Debian 13), рисующий рамки и кнопки окон в
стилях Windows 11 и Windows 10. Тема читается из `/etc/winly/theme.conf` и
`~/.config/winly/theme.conf` (`edition=11|10`, `color_mode=light|dark`).

## Сборка

```bash
sudo apt install build-essential cmake qmake6 qt6-base-dev libkdecorations3-dev libkf6coreaddons-dev extra-cmake-modules
cmake -S native/winly-decoration -B build/decoration -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr
cmake --build build/decoration -j"$(nproc)"
sudo cmake --install build/decoration
```

Плагин устанавливается как `/usr/lib/<arch>/qt6/plugins/org.kde.kdecoration3/org.winly.decoration.so`.
`packaging/build-packages.sh` собирает его в пакет `winly-decoration`.

## Включение

Для KWin 6 группа настроек называется `org.kde.kdecoration2` (историческое
имя ключа в KWin 6.3):

```bash
kwriteconfig6 --file kwinrc --group org.kde.kdecoration2 --key theme org.winly.decoration
qdbus6 org.kde.KWin /KWin reconfigure
```

В Winly это уже прописано в `/etc/xdg/kwinrc`. При смене редакции в Winly
Settings плагин перечитывает `theme.conf` при следующей перерисовке.
