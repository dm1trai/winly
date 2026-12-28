#pragma once

#include <KDecoration3/Decoration>
#include <QColor>
#include <QString>
#include <QVariant>
#include <QVariantList>

namespace KDecoration3
{
class DecorationButtonGroup;
}

namespace Winly
{
struct Theme {
    QString edition = QStringLiteral("11");
    QString colorMode = QStringLiteral("light");
};

Theme readTheme();
bool isWin11(const Theme &theme);
QColor frameColor(const Theme &theme, bool active);
QColor borderColor(const Theme &theme);
QColor titleTextColor(const Theme &theme, bool active);
QColor hoverColor(const Theme &theme, bool pressed);
QColor closeHoverColor(bool pressed);
QColor closeTextColor(const Theme &theme, bool active, bool hovered);
QString defaultAccent(const QString &edition, const QString &colorMode);

class Decoration : public KDecoration3::Decoration
{
    Q_OBJECT
public:
    explicit Decoration(QObject *parent = nullptr, const QVariantList &args = QVariantList());
    ~Decoration() override;

    void paint(QPainter *painter, const QRectF &repaintArea) override;
    bool init() override;

    Theme currentTheme() const;
    qreal scaleFactor() const;
    bool isMaximizedState() const;

public Q_SLOTS:
    void recalculateBorders();
    void updateButtonsGeometry();
    void updateDecoration();
    void reconfigure();

private:
    KDecoration3::DecorationButtonGroup *m_rightButtons = nullptr;
    void updateTitleBar();
};
}
