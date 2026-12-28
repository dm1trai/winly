#!/usr/bin/env python3
"""Build and validate the Winly app catalog and optional feature components.

Every application is a real third-party package from the Debian 13 archive.
No Winly-owned application is included in the store catalog.
"""
from __future__ import annotations

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import check_packages  # noqa: E402

CATEGORY_NAMES = {
    "internet": "Интернет",
    "development": "Разработка",
    "graphics": "Графика и фото",
    "multimedia": "Музыка и видео",
    "office": "Офис и документы",
    "games": "Игры",
    "education": "Наука и учёба",
    "utilities": "Утилиты и безопасность",
}

# package, display name, category, icon, short Russian summary
APPS = [
    # Internet and communications
    ("firefox-esr", "Firefox ESR", "internet", "browser", "Быстрый браузер Mozilla с длительной поддержкой"),
    ("chromium", "Chromium", "internet", "browser", "Открытый браузер на движке Chromium"),
    ("epiphany-browser", "GNOME Web", "internet", "browser", "Лёгкий браузер WebKit для GNOME"),
    ("falkon", "Falkon", "internet", "browser", "Лёгкий браузер Qt с блокировщиком рекламы"),
    ("qutebrowser", "qutebrowser", "internet", "browser", "Клавиатурный браузер на Python и Qt"),
    ("lynx", "Lynx", "internet", "browser", "Текстовый браузер для терминала"),
    ("w3m", "w3m", "internet", "browser", "Текстовый и табличный веб-браузер"),
    ("thunderbird", "Thunderbird", "internet", "mail", "Почтовый клиент и календарь Mozilla"),
    ("evolution", "Evolution", "internet", "mail", "Почта, календарь и адресная книга"),
    ("geary", "Geary", "internet", "mail", "Простой и аккуратный почтовый клиент"),
    ("claws-mail", "Claws Mail", "internet", "mail", "Быстрый настольный почтовик"),
    ("pidgin", "Pidgin", "internet", "chat", "Мультипротокольный мессенджер"),
    ("hexchat", "HexChat", "internet", "chat", "IRC-клиент с удобным интерфейсом"),
    ("weechat", "WeeChat", "internet", "chat", "Модульный текстовый IRC-клиент"),
    ("irssi", "Irssi", "internet", "chat", "Классический терминальный IRC-клиент"),
    ("nheko", "nheko", "internet", "chat", "Matrix-мессенджер на Qt"),
    ("dino-im", "Dino", "internet", "chat", "Дружелюбный XMPP-клиент"),
    ("gajim", "Gajim", "internet", "chat", "Полнофункциональный XMPP-клиент"),
    ("transmission-gtk", "Transmission", "internet", "download", "Лёгкий торрент-клиент"),
    ("qbittorrent", "qBittorrent", "internet", "download", "Торрент-клиент с поиском и очередями"),
    ("deluge-gtk", "Deluge", "internet", "download", "Модульный BitTorrent-клиент"),
    ("ktorrent", "KTorrent", "internet", "download", "Торрент-клиент для KDE"),
    ("filezilla", "FileZilla", "internet", "network", "FTP/SFTP-клиент"),
    ("remmina", "Remmina", "internet", "network", "RDP, VNC и SSH в одном клиенте"),
    ("putty", "PuTTY", "internet", "terminal", "Telnet/SSH-клиент"),
    ("nextcloud-desktop", "Nextcloud Desktop", "internet", "cloud", "Синхронизация файлов Nextcloud"),
    ("owncloud-client", "ownCloud Desktop", "internet", "cloud", "Синхронизация файлов ownCloud"),
    ("syncthing", "Syncthing", "internet", "cloud", "Децентрализованная синхронизация файлов"),
    ("syncthing-gtk", "Syncthing GTK", "internet", "cloud", "Графическая оболочка Syncthing"),
    ("rclone", "Rclone", "internet", "cloud", "Управление облачными хранилищами из CLI"),
    # Development
    ("gitg", "Gitg", "development", "terminal", "Визуальный просмотр истории Git"),
    ("git-cola", "Git Cola", "development", "terminal", "Графический клиент Git"),
    ("meld", "Meld", "development", "code", "Сравнение файлов и каталогов"),
    ("kdiff3", "KDiff3", "development", "code", "Трёхстороннее сравнение и слияние"),
    ("geany", "Geany", "development", "code", "Лёгкий редактор кода"),
    ("bluefish", "Bluefish", "development", "code", "Редактор для веб-разработки"),
    ("kate", "Kate", "development", "notepad", "Продвинутый текстовый редактор KDE"),
    ("gedit", "Gedit", "development", "notepad", "Простой редактор текста GNOME"),
    ("mousepad", "Mousepad", "development", "notepad", "Быстрый редактор Xfce"),
    ("pluma", "Pluma", "development", "notepad", "Лёгкий редактор MATE"),
    ("tilix", "Tilix", "development", "terminal", "Плиточный терминал GTK"),
    ("terminator", "Terminator", "development", "terminal", "Многопанельный терминал"),
    ("gnome-terminal", "GNOME Terminal", "development", "terminal", "Терминал GNOME"),
    ("konsole", "Konsole", "development", "terminal", "Терминал KDE"),
    ("alacritty", "Alacritty", "development", "terminal", "Быстрый GPU-терминал"),
    ("kitty", "kitty", "development", "terminal", "Производительный GPU-терминал"),
    ("xterm", "xterm", "development", "terminal", "Классический эмулятор терминала"),
    ("tmux", "tmux", "development", "terminal", "Мультиплексор терминалов"),
    ("neovim", "Neovim", "development", "code", "Современный Vim"),
    ("vim", "Vim", "development", "code", "Мощный текстовый редактор"),
    ("emacs", "GNU Emacs", "development", "code", "Расширяемый редактор и среда"),
    ("codeblocks", "Code::Blocks", "development", "code", "IDE для C и C++"),
    ("qtcreator", "Qt Creator", "development", "code", "IDE для Qt и C++"),
    ("kdevelop", "KDevelop", "development", "code", "IDE KDE для C и C++"),
    ("thonny", "Thonny", "development", "code", "IDE для начинающих Python"),
    ("spyder", "Spyder", "development", "code", "Научная IDE для Python"),
    ("jupyter-notebook", "Jupyter Notebook", "development", "code", "Интерактивные блокноты Python"),
    ("arduino", "Arduino IDE", "development", "code", "Среда разработки Arduino"),
    ("wireshark", "Wireshark", "development", "network", "Анализатор сетевого трафика"),
    ("nmap", "Nmap", "development", "network", "Сканер сети и портов"),
    ("virt-manager", "Virtual Machine Manager", "development", "code", "Управление QEMU/KVM"),
    ("qemu-system-x86", "QEMU", "development", "code", "Эмуляция и виртуализация x86"),
    ("docker.io", "Docker", "development", "code", "Контейнерная платформа"),
    ("podman", "Podman", "development", "code", "Rootless-контейнеры"),
    ("distrobox", "Distrobox", "development", "terminal", "Контейнеры с разными дистрибутивами"),
    ("gnome-boxes", "GNOME Boxes", "development", "code", "Простые виртуальные машины"),
    # Graphics
    ("gimp", "GIMP", "graphics", "paint", "Растровый редактор изображений"),
    ("inkscape", "Inkscape", "graphics", "paint", "Векторный редактор SVG"),
    ("krita", "Krita", "graphics", "paint", "Цифровая живопись"),
    ("blender", "Blender", "graphics", "video", "3D-моделирование, анимация и рендер"),
    ("darktable", "darktable", "graphics", "camera", "Обработка RAW-фотографий"),
    ("rawtherapee", "RawTherapee", "graphics", "camera", "RAW-конвертер с тонкой настройкой"),
    ("digikam", "digiKam", "graphics", "photos", "Менеджер фотографий"),
    ("shotwell", "Shotwell", "graphics", "photos", "Просмотр и организация фото"),
    ("gwenview", "Gwenview", "graphics", "photos", "Просмотр изображений KDE"),
    ("nomacs", "nomacs", "graphics", "photos", "Быстрый просмотр изображений"),
    ("ristretto", "Ristretto", "graphics", "photos", "Лёгкий просмотрщик Xfce"),
    ("imagemagick", "ImageMagick", "graphics", "photos", "Пакетная обработка изображений"),
    ("graphicsmagick", "GraphicsMagick", "graphics", "photos", "Быстрые операции с изображениями"),
    ("pencil2d", "Pencil2D", "graphics", "video", "Рисованная 2D-анимация"),
    ("mypaint", "MyPaint", "graphics", "paint", "Живопись кистью"),
    ("kolourpaint", "KolourPaint", "graphics", "paint", "Простой растровый редактор"),
    ("luminance-hdr", "Luminance HDR", "graphics", "camera", "Работа с HDR-фотографиями"),
    ("hugin", "Hugin", "graphics", "camera", "Панорамная фотосъёмка"),
    ("scribus", "Scribus", "graphics", "office", "Вёрстка и полиграфия"),
    ("dia", "Dia", "graphics", "office", "Редактор диаграмм"),
    ("gcolor3", "Gcolor3", "graphics", "paint", "Подбор цветовой палитры"),
    ("kcolorchooser", "KColorChooser", "graphics", "paint", "Выбор цветов KDE"),
    # Multimedia
    ("vlc", "VLC", "multimedia", "video", "Универсальный медиаплеер"),
    ("mpv", "mpv", "multimedia", "video", "Минималистичный мощный плеер"),
    ("smplayer", "SMPlayer", "multimedia", "video", "Удобная оболочка для mpv"),
    ("totem", "Videos", "multimedia", "video", "Видеоплеер GNOME"),
    ("parole", "Parole", "multimedia", "video", "Медиаплеер Xfce"),
    ("rhythmbox", "Rhythmbox", "multimedia", "music", "Музыкальный проигрыватель GNOME"),
    ("clementine", "Clementine", "multimedia", "music", "Музыкальный плеер и библиотека"),
    ("strawberry", "Strawberry", "multimedia", "music", "Аудиоплеер для коллекций"),
    ("elisa", "Elisa", "multimedia", "music", "Музыкальный плеер KDE"),
    ("audacity", "Audacity", "multimedia", "music", "Аудиоредактор"),
    ("ardour", "Ardour", "multimedia", "music", "Цифровая аудиостанция"),
    ("lmms", "LMMS", "multimedia", "music", "Музыкальная студия"),
    ("musescore3", "MuseScore 3", "multimedia", "music", "Нотный редактор"),
    ("rosegarden", "Rosegarden", "multimedia", "music", "MIDI и аудио-секвенсор"),
    ("hydrogen", "Hydrogen", "multimedia", "music", "Драм-машина"),
    ("sonic-visualiser", "Sonic Visualiser", "multimedia", "music", "Анализ звука"),
    ("mixxx", "Mixxx", "multimedia", "music", "DJ-пульт"),
    ("kdenlive", "Kdenlive", "multimedia", "video", "Видеоредактор KDE"),
    ("openshot-qt", "OpenShot", "multimedia", "video", "Простой видеоредактор"),
    ("shotcut", "Shotcut", "multimedia", "video", "Кроссплатформенный видеоредактор"),
    ("pitivi", "Pitivi", "multimedia", "video", "Видеоредактор GNOME"),
    ("flowblade", "Flowblade", "multimedia", "video", "Многодорожечный видеоредактор"),
    ("handbrake", "HandBrake", "multimedia", "video", "Конвертер видео"),
    ("obs-studio", "OBS Studio", "multimedia", "video", "Запись и стриминг"),
    ("simplescreenrecorder", "SimpleScreenRecorder", "multimedia", "video", "Запись экрана"),
    ("peek", "Peek", "multimedia", "video", "Запись коротких GIF"),
    # Office
    ("libreoffice", "LibreOffice", "office", "office", "Полный офисный пакет"),
    ("libreoffice-writer", "LibreOffice Writer", "office", "notepad", "Текстовый редактор"),
    ("libreoffice-calc", "LibreOffice Calc", "office", "office", "Электронные таблицы"),
    ("libreoffice-impress", "LibreOffice Impress", "office", "office", "Презентации"),
    ("libreoffice-draw", "LibreOffice Draw", "office", "office", "Схемы и рисунки"),
    ("libreoffice-base", "LibreOffice Base", "office", "office", "Базы данных"),
    ("calligra", "Calligra", "office", "office", "Офисный пакет KDE"),
    ("abiword", "AbiWord", "office", "notepad", "Лёгкий текстовый редактор"),
    ("gnumeric", "Gnumeric", "office", "office", "Электронные таблицы"),
    ("okular", "Okular", "office", "files", "Просмотр PDF и документов"),
    ("evince", "Document Viewer", "office", "files", "Просмотр PDF GNOME"),
    ("xournalpp", "Xournal++", "office", "notepad", "Рукописные заметки и PDF"),
    ("zathura", "Zathura", "office", "files", "Минималистичный просмотр PDF"),
    ("qpdfview", "qpdfview", "office", "files", "Лёгкий просмотр PDF"),
    ("planner", "Planner", "office", "calendar", "Диаграммы Ганта"),
    ("gramps", "Gramps", "office", "office", "Генеалогические исследования"),
    ("calibre", "Calibre", "office", "notepad", "Библиотека и конвертация электронных книг"),
    ("foliate", "Foliate", "office", "notepad", "Чтение EPUB"),
    # Games
    ("0ad", "0 A.D.", "games", "games", "Стратегия в реальном времени"),
    ("supertuxkart", "SuperTuxKart", "games", "games", "Аркадные гонки"),
    ("supertux", "SuperTux", "games", "games", "Классический платформер"),
    ("wesnoth", "The Battle for Wesnoth", "games", "games", "Пошаговая стратегия"),
    ("frozen-bubble", "Frozen Bubble", "games", "games", "Головоломка"),
    ("chromium-bsu", "Chromium B.S.U.", "games", "games", "Космический шутер"),
    ("extremetuxracer", "Extreme Tux Racer", "games", "games", "Горные лыжи"),
    ("pingus", "Pingus", "games", "games", "Головоломка с пингвинами"),
    ("lbreakout2", "LBreakout2", "games", "games", "Арканоид"),
    ("gnome-mines", "Mines", "games", "games", "Сапёр"),
    ("gnome-sudoku", "Sudoku", "games", "games", "Японская головоломка"),
    ("aisleriot", "AisleRiot", "games", "games", "Коллекция пасьянсов"),
    ("stockfish", "Stockfish", "games", "games", "Сильнейший шахматный движок"),
    ("steam-installer", "Steam Installer", "games", "games", "Steam и Proton для Linux"),
    ("lutris", "Lutris", "games", "games", "Игровая платформа Linux"),
    ("dosbox", "DOSBox", "games", "games", "Эмулятор DOS"),
    ("scummvm", "ScummVM", "games", "games", "Запуск классических квестов"),
    ("prboom-plus", "PrBoom+", "games", "games", "Движок Doom"),
    # Education and science
    ("stellarium", "Stellarium", "education", "education", "Реалистичный планетарий"),
    ("kstars", "KStars", "education", "education", "Астрономия KDE"),
    ("geogebra", "GeoGebra", "education", "education", "Геометрия и алгебра"),
    ("marble", "Marble", "education", "maps", "Виртуальный глобус"),
    ("kalzium", "Kalzium", "education", "education", "Периодическая таблица"),
    ("kig", "Kig", "education", "education", "Интерактивная геометрия"),
    ("kmplot", "KmPlot", "education", "education", "Построение графиков"),
    ("cantor", "Cantor", "education", "education", "Научные вычисления"),
    ("qalculate-gtk", "Qalculate!", "education", "calculator", "Мощный научный калькулятор"),
    ("gnome-calculator", "Calculator", "education", "calculator", "Калькулятор GNOME"),
    ("kcalc", "KCalc", "education", "calculator", "Калькулятор KDE"),
    ("kturtle", "KTurtle", "education", "education", "Обучение программированию"),
    ("gcompris-qt", "GCompris", "education", "education", "Развивающие задания детям"),
    ("tuxpaint", "Tux Paint", "education", "paint", "Рисование для детей"),
    ("tuxmath", "TuxMath", "education", "education", "Математическая аркада"),
    ("kicad", "KiCad", "education", "code", "Проектирование электроники"),
    ("freecad", "FreeCAD", "education", "code", "Параметрическое 3D-моделирование"),
    ("openscad", "OpenSCAD", "education", "code", "Программируемое 3D-моделирование"),
    ("librecad", "LibreCAD", "education", "code", "2D-САПР"),
    ("qgis", "QGIS", "education", "maps", "Геоинформационная система"),
    ("octave", "GNU Octave", "education", "education", "Вычисления в духе MATLAB"),
    ("r-base", "R", "education", "education", "Статистика и анализ данных"),
    # Utilities and security
    ("keepassxc", "KeePassXC", "utilities", "security", "Менеджер паролей"),
    ("seahorse", "Passwords and Keys", "utilities", "security", "Ключи и пароли GNOME"),
    ("gufw", "Gufw", "utilities", "security", "Графический брандмауэр"),
    ("firejail", "Firejail", "utilities", "security", "Песочница приложений"),
    ("clamtk", "ClamTk", "utilities", "security", "Графический антивирус ClamAV"),
    ("backintime-qt", "Back In Time", "utilities", "download", "Резервные копии"),
    ("deja-dup", "Déjà Dup", "utilities", "download", "Простое резервное копирование"),
    ("timeshift", "Timeshift", "utilities", "download", "Снапшоты системы"),
    ("borgbackup", "BorgBackup", "utilities", "download", "Дедупликация резервных копий"),
    ("restic", "Restic", "utilities", "download", "Быстрые зашифрованные бэкапы"),
    ("gparted", "GParted", "utilities", "settings", "Управление разделами"),
    ("gnome-disk-utility", "Disks", "utilities", "settings", "Диски и SMART"),
    ("partitionmanager", "KDE Partition Manager", "utilities", "settings", "Разделы дисков"),
    ("baobab", "Disk Usage Analyzer", "utilities", "settings", "Анализ дискового пространства"),
    ("file-roller", "Archive Manager", "utilities", "files", "Работа с архивами"),
    ("ark", "Ark", "utilities", "files", "Архиватор KDE"),
    ("p7zip-full", "7-Zip", "utilities", "files", "Архиватор 7z"),
    ("flameshot", "Flameshot", "utilities", "snipping", "Скриншоты с разметкой"),
    ("ksnip", "ksnip", "utilities", "snipping", "Скриншоты и аннотации"),
    ("blueman", "Blueman", "utilities", "network", "Управление Bluetooth"),
    ("network-manager-gnome", "NetworkManager Applet", "utilities", "network", "Настройки сети"),
    ("openvpn", "OpenVPN", "utilities", "network", "VPN-клиент OpenVPN"),
    ("wireguard", "WireGuard", "utilities", "network", "Современный быстрый VPN"),
    ("openconnect", "OpenConnect", "utilities", "network", "VPN AnyConnect"),
    ("x11vnc", "x11vnc", "utilities", "network", "VNC-сервер для X11"),
    ("krfb", "Krfb", "utilities", "network", "Демонстрация экрана KDE"),
    ("bleachbit", "BleachBit", "utilities", "settings", "Очистка системы"),
    ("gnome-tweaks", "Tweaks", "utilities", "settings", "Тонкая настройка GNOME"),
    ("dconf-editor", "dconf Editor", "utilities", "settings", "Редактор настроек GNOME"),
    ("plasma-discover", "Discover", "utilities", "store", "Магазин приложений KDE"),
    ("gnome-software", "Software", "utilities", "store", "Магазин приложений GNOME"),
    ("synaptic", "Synaptic", "utilities", "store", "Графический менеджер пакетов"),
    ("aptitude", "Aptitude", "utilities", "terminal", "Консольный менеджер пакетов"),
]

COMPONENTS = [
    {
        "id": "wine",
        "name": "Wine и Windows-приложения",
        "summary": "Wine 10 x64, winetricks, интеграция .exe и наши скрипты DXVK/VKD3D-Proton",
        "icon": "games",
        "packages": ["wine", "wine64", "winetricks", "winly-wine"],
    },
    {
        "id": "office",
        "name": "Офисный пакет",
        "summary": "LibreOffice: документы, таблицы, презентации, проверка орфографии",
        "icon": "office",
        "packages": ["libreoffice", "libreoffice-l10n-ru", "hunspell-ru"],
    },
    {
        "id": "graphics",
        "name": "Графика и дизайн",
        "summary": "GIMP, Inkscape и Krita для растровой и векторной графики",
        "icon": "paint",
        "packages": ["gimp", "inkscape", "krita"],
    },
    {
        "id": "video",
        "name": "Видеомонтаж и стриминг",
        "summary": "Kdenlive, OBS Studio и HandBrake",
        "icon": "video",
        "packages": ["kdenlive", "obs-studio", "handbrake"],
    },
    {
        "id": "audio",
        "name": "Музыка и звук",
        "summary": "Audacity, LMMS и Ardour для записи, монтажа и музыки",
        "icon": "music",
        "packages": ["audacity", "lmms", "ardour"],
    },
    {
        "id": "development",
        "name": "Инструменты разработчика",
        "summary": "Компиляторы, CMake, Git, Python venv, Rust из Debian, Qt Creator и Code::Blocks",
        "icon": "code",
        "packages": ["build-essential", "git", "cmake", "python3-venv", "rustc", "cargo", "codeblocks", "qtcreator"],
    },
    {
        "id": "containers",
        "name": "Контейнеры и виртуальные машины",
        "summary": "Docker, Podman, Distrobox и Virtual Machine Manager",
        "icon": "code",
        "packages": ["docker.io", "podman", "distrobox", "virt-manager"],
    },
    {
        "id": "games",
        "name": "Игры и Proton",
        "summary": "Steam Installer, Lutris и игровая библиотека",
        "icon": "games",
        "packages": ["steam-installer", "lutris", "wine64"],
    },
    {
        "id": "communication",
        "name": "Почта и общение",
        "summary": "Thunderbird, Pidgin, HexChat и Remmina",
        "icon": "chat",
        "packages": ["thunderbird", "pidgin", "hexchat", "remmina"],
    },
    {
        "id": "education",
        "name": "Наука и образование",
        "summary": "Stellarium, GeoGebra, KiCad и FreeCAD",
        "icon": "education",
        "packages": ["stellarium", "geogebra", "kicad", "freecad"],
    },
    {
        "id": "security",
        "name": "Безопасность и приватность",
        "summary": "KeePassXC, Gufw, Firejail и ClamTk",
        "icon": "security",
        "packages": ["keepassxc", "gufw", "firejail", "clamtk"],
    },
    {
        "id": "backup",
        "name": "Резервное копирование",
        "summary": "Back In Time, Déjà Dup, BorgBackup и Restic",
        "icon": "download",
        "packages": ["backintime-qt", "deja-dup", "borgbackup", "restic"],
    },
    {
        "id": "browsers",
        "name": "Дополнительные браузеры",
        "summary": "Chromium, GNOME Web и qutebrowser в дополнение к Firefox ESR",
        "icon": "browser",
        "packages": ["chromium", "epiphany-browser", "qutebrowser"],
    },
]


def main() -> int:
    index = check_packages.load_indexes(ROOT / ".cache")
    seen: set[str] = set()
    errors: list[str] = []
    apps = []
    for package, name, category, icon, summary in APPS:
        if package in seen:
            errors.append(f"duplicate app: {package}")
            continue
        seen.add(package)
        entry = index.get(package)
        if not entry:
            errors.append(f"missing package in trixie: {package}")
            continue
        apps.append(
            {
                "id": package,
                "package": package,
                "name": name,
                "category": category,
                "icon": icon,
                "summary": summary,
                "source": f"Debian 13 ({entry.get('Area', 'main')})",
            }
        )
    components = []
    for component in COMPONENTS:
        for package in component["packages"]:
            if package == "winly-wine":
                continue
            if package not in index:
                errors.append(f"component {component['id']}: missing package {package}")
        components.append(component)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    apps.sort(key=lambda item: (item["category"], item["name"].lower()))
    catalog = {
        "schema": 1,
        "distribution": "Debian 13 trixie",
        "categories": CATEGORY_NAMES,
        "count": len(apps),
        "apps": apps,
    }
    (ROOT / "catalog").mkdir(exist_ok=True)
    (ROOT / "catalog" / "apps.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (ROOT / "catalog" / "components.json").write_text(
        json.dumps(components, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    generated = ROOT / "apps" / "hub" / "src" / "generated"
    generated.mkdir(parents=True, exist_ok=True)
    (generated / "apps.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (generated / "components.json").write_text(
        json.dumps(components, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Catalog: {len(apps)} third-party Debian packages in {len(CATEGORY_NAMES)} categories")
    print(f"Components: {len(components)} optional feature bundles")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
