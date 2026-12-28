cmake_minimum_required(VERSION 3.16)
project(winly-decoration LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)

find_package(Qt6 REQUIRED COMPONENTS Core Gui)
find_package(KF6 REQUIRED COMPONENTS CoreAddons)
find_package(KDecoration3 REQUIRED)

add_library(winlydecoration MODULE
    src/winlydecoration.cpp
    src/winlybutton.cpp
    src/winlydecoration.h
    src/winlybutton.h
)
set_target_properties(winlydecoration PROPERTIES
    OUTPUT_NAME "org.winly.decoration"
    PREFIX ""
)
target_link_libraries(winlydecoration PRIVATE
    Qt6::Core
    Qt6::Gui
    KDecoration3::KDecoration
    KF6::CoreAddons
)

execute_process(
    COMMAND qmake6 -query QT_INSTALL_PLUGINS
    OUTPUT_VARIABLE QT_PLUGINS_DIR
    OUTPUT_STRIP_TRAILING_WHITESPACE
    ERROR_QUIET
)
if(NOT QT_PLUGINS_DIR)
    set(QT_PLUGINS_DIR "/usr/lib/${CMAKE_LIBRARY_ARCHITECTURE}/qt6/plugins")
endif()
message(STATUS "Installing Winly decoration into ${QT_PLUGINS_DIR}/org.kde.kdecoration3")
install(TARGETS winlydecoration DESTINATION "${QT_PLUGINS_DIR}/org.kde.kdecoration3")
