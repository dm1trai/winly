#include "winlydecoration.h"
#include "winlybutton.h"

#include <KDecoration3/DecoratedWindow>
#include <KDecoration3/DecorationButtonGroup>
#include <KDecoration3/DecorationSettings>
#include <KPluginFactory>

#include <QDir>
#include <QFile>
#include <QFontMetrics>
#include <QPainter>
#include <QPainterPath>
#include <QTextStream>

K_PLUGIN_FACTORY_WITH_JSON(WinlyDecoFactory, "winlydecoration.json", registerPlugin<Winly::Decoration>(); registerPlugin<Winly::Button>();)

namespace Winly
{
QString defaultAccent(const QString &edition, const QString &colorMode)
{
    if (edition == QStringLiteral("10")) {
        return colorMode == QStringLiteral("dark") ? QStringLiteral("#4cc2ff") : QStringLiteral("#0078d7");
    }
    return colorMode == QStringLiteral("dark") ? QStringLiteral("#4cc2ff") : QStringLiteral("#0067c0");
}

static void parseInto(const QString &path, QString &edition, QString &colorMode, QString &accent, bool &hasAccent)
{
    QFile file(path);
    if (!file.exists() || !file.open(QIODevice::ReadOnly | QIODevice::Text)) {
        return;
    }
    QTextStream stream(&file);
    while (!stream.atEnd()) {
        const QString raw = stream.readLine().trimmed();
        if (raw.isEmpty() || raw.startsWith(QLatin1Char('#')) || raw.startsWith(QLatin1Char(';')) || raw.startsWith(QLatin1Char('['))) {
            continue;
        }
        const int eq = raw.indexOf(QLatin1Char('='));
        if (eq <= 0) {
            continue;
        }
        const QString key = raw.left(eq).trimmed();
        const QString value = raw.mid(eq + 1).trimmed();
        if (key == QStringLiteral("edition")) {
            edition = value == QStringLiteral("10") ? QStringLiteral("10") : QStringLiteral("11");
        } else if (key == QStringLiteral("color_mode")) {
            colorMode = value == QStringLiteral("dark") ? QStringLiteral("dark") : QStringLiteral("light");
        } else if (key == QStringLiteral("accent") && value.size() == 7 && value.startsWith(QLatin1Char('#'))) {
            accent = value.toLower();
            hasAccent = true;
        }
    }
}

Theme readTheme()
{
    QString edition = QStringLiteral("11");
    QString colorMode = QStringLiteral("light");
    QString accent;
    bool hasAccent = false;
    parseInto(QStringLiteral("/etc/winly/theme.conf"), edition, colorMode, accent, hasAccent);
    if (QDir::homePath() != QLatin1String("/")) {
        parseInto(QDir::homePath() + QStringLiteral("/.config/winly/theme.conf"), edition, colorMode, accent, hasAccent);
    }
    Q_UNUSED(accent);
    Q_UNUSED(hasAccent);
    Theme theme;
    theme.edition = edition;
    theme.colorMode = colorMode;
    return theme;
}

bool isWin11(const Theme &theme)
{
    return theme.edition != QStringLiteral("10");
}

QColor frameColor(const Theme &theme, bool active)
{
    const bool dark = theme.colorMode == QStringLiteral("dark");
    if (isWin11(theme)) {
        if (dark) {
            return active ? QColor(QStringLiteral("#202020")) : QColor(QStringLiteral("#2a2a2a"));
        }
        return active ? QColor(QStringLiteral("#f3f3f3")) : QColor(QStringLiteral("#f8f8f8"));
    }
    if (dark) {
        return active ? QColor(QStringLiteral("#202020")) : QColor(QStringLiteral("#2a2a2a"));
    }
    return active ? QColor(QStringLiteral("#ffffff")) : QColor(QStringLiteral("#f4f4f4"));
}

QColor borderColor(const Theme &theme)
{
    const bool dark = theme.colorMode == QStringLiteral("dark");
    if (isWin11(theme)) {
        return dark ? QColor(QStringLiteral("#3a3a3a")) : QColor(QStringLiteral("#d6d6d6"));
    }
    return dark ? QColor(QStringLiteral("#3a3a3a")) : QColor(QStringLiteral("#cfcfcf"));
}

QColor titleTextColor(const Theme &theme, bool active)
{
    const bool dark = theme.colorMode == QStringLiteral("dark");
    if (dark) {
        return active ? QColor(QStringLiteral("#f3f3f5")) : QColor(QStringLiteral("#b9b9c0"));
    }
    return active ? QColor(QStringLiteral("#1b1b1f")) : QColor(QStringLiteral("#77777f"));
}

QColor hoverColor(const Theme &theme, bool pressed)
{
    const bool dark = theme.colorMode == QStringLiteral("dark");
    if (isWin11(theme)) {
        if (dark) {
            return pressed ? QColor(255, 255, 255, 36) : QColor(255, 255, 255, 22);
        }
        return pressed ? QColor(0, 0, 0, 28) : QColor(0, 0, 0, 16);
    }
    if (dark) {
        return pressed ? QColor(QStringLiteral("#444444")) : QColor(QStringLiteral("#333333"));
    }
    return pressed ? QColor(QStringLiteral("#d0d0d0")) : QColor(QStringLiteral("#e5e5e5"));
}

QColor closeHoverColor(bool pressed)
{
    return pressed ? QColor(QStringLiteral("#b3261e")) : QColor(QStringLiteral("#c42b1c"));
}

QColor closeTextColor(const Theme &theme, bool active, bool hovered)
{
    if (hovered) {
        return QColor(Qt::white);
    }
    return titleTextColor(theme, active);
}

Decoration::Decoration(QObject *parent, const QVariantList &args)
    : KDecoration3::Decoration(parent, args)
{
}

Decoration::~Decoration() = default;

Theme Decoration::currentTheme() const
{
    return readTheme();
}

qreal Decoration::scaleFactor() const
{
    if (!window()) {
        return 1.0;
    }
    const qreal value = window()->scale();
    return value > 0.25 && value < 8.0 ? value : 1.0;
}

bool Decoration::isMaximizedState() const
{
    return window() && window()->isMaximized();
}

bool Decoration::init()
{
    if (!window() || !settings()) {
        return false;
    }
    m_rightButtons = new KDecoration3::DecorationButtonGroup(
        KDecoration3::DecorationButtonGroup::Position::Right, this, &Button::create);
    m_rightButtons->setSpacing(0);

    auto recalc = [this]() { recalculateBorders(); };
    connect(window(), &KDecoration3::DecoratedWindow::widthChanged, this, &Decoration::updateButtonsGeometry);
    connect(window(), &KDecoration3::DecoratedWindow::widthChanged, this, [this]() { this->update(); });
    connect(window(), &KDecoration3::DecoratedWindow::maximizedChanged, this, &Decoration::recalculateBorders);
    connect(window(), &KDecoration3::DecoratedWindow::maximizedHorizontallyChanged, this, &Decoration::recalculateBorders);
    connect(window(), &KDecoration3::DecoratedWindow::maximizedVerticallyChanged, this, &Decoration::recalculateBorders);
    connect(window(), &KDecoration3::DecoratedWindow::adjacentScreenEdgesChanged, this, &Decoration::recalculateBorders);
    connect(window(), &KDecoration3::DecoratedWindow::activeChanged, this, [this]() { this->update(); });
    connect(window(), &KDecoration3::DecoratedWindow::captionChanged, this, [this]() { this->update(); });
    connect(window(), &KDecoration3::DecoratedWindow::iconChanged, this, [this]() { this->update(); });
    connect(window(), &KDecoration3::DecoratedWindow::nextScaleChanged, this, &Decoration::reconfigure);
    connect(settings().get(), &KDecoration3::DecorationSettings::reconfigured, this, &Decoration::reconfigure);
    recalc();
    updateTitleBar();
    updateButtonsGeometry();
    return true;
}

void Decoration::updateDecoration()
{
    update();
}

void Decoration::reconfigure()
{
    recalculateBorders();
    updateButtonsGeometry();
    update();
}

void Decoration::updateTitleBar()
{
    if (!window()) {
        return;
    }
    const qreal s = scaleFactor();
    const qreal top = (isWin11(readTheme()) ? 32.0 : 32.0) * s;
    const qreal fullWidth = window()->width() + borders().left() + borders().right();
    setTitleBar(QRectF(0, 0, fullWidth, top));
}

void Decoration::recalculateBorders()
{
    if (!window()) {
        return;
    }
    const qreal s = scaleFactor();
    const qreal top = 32.0 * s;
    const bool maxH = window()->isMaximizedHorizontally() || window()->adjacentScreenEdges().testFlag(Qt::LeftEdge) || window()->adjacentScreenEdges().testFlag(Qt::RightEdge);
    const bool maxV = window()->isMaximizedVertically() || window()->adjacentScreenEdges().testFlag(Qt::BottomEdge) || window()->adjacentScreenEdges().testFlag(Qt::TopEdge);
    const qreal edge = qMax<qreal>(1.0, s);
    const qreal left = maxH ? 0.0 : edge;
    const qreal right = maxH ? 0.0 : edge;
    const qreal bottom = maxV ? 0.0 : edge;
    setBorders(QMarginsF(left, top, right, bottom));
    updateTitleBar();
    updateButtonsGeometry();
    update();
}

void Decoration::updateButtonsGeometry()
{
    if (!window() || !m_rightButtons) {
        return;
    }
    const qreal s = scaleFactor();
    const qreal buttonWidth = 46.0 * s;
    const qreal height = borderTop();
    if (height <= 0) {
        return;
    }
    for (KDecoration3::DecorationButton *button : m_rightButtons->buttons()) {
        button->setGeometry(QRectF(0, 0, buttonWidth, height));
    }
    m_rightButtons->setSpacing(0);
    const qreal fullWidth = window()->width() + borders().left() + borders().right();
    const qreal groupWidth = m_rightButtons->geometry().width();
    m_rightButtons->setPos(QPointF(qMax<qreal>(0.0, fullWidth - groupWidth), 0));
    setTitleBar(QRectF(0, 0, fullWidth, height));
}

void Decoration::paint(QPainter *painter, const QRectF &repaintArea)
{
    Q_UNUSED(repaintArea);
    if (!window() || !painter) {
        return;
    }
    const Theme theme = readTheme();
    const bool active = window()->isActive();
    const qreal s = scaleFactor();
    const bool win11 = isWin11(theme);
    const QRectF full = rect();
    if (full.width() <= 0 || full.height() <= 0) {
        return;
    }
    painter->save();
    painter->setRenderHint(QPainter::Antialiasing, true);
    painter->setRenderHint(QPainter::TextAntialiasing, true);

    const qreal radius = win11 && !window()->isMaximized() ? 8.0 * s : 0.0;
    const QRectF outline = full.adjusted(0.5, 0.5, -0.5, -0.5);
    QPainterPath shape;
    if (radius > 0.0) {
        shape.addRoundedRect(outline, radius, radius);
    } else {
        shape.addRect(outline);
    }
    painter->fillPath(shape, frameColor(theme, active));
    painter->setPen(QPen(borderColor(theme), qMax<qreal>(1.0, s)));
    painter->setBrush(Qt::NoBrush);
    painter->drawPath(shape);

    const QRectF bar(0, 0, full.width(), borderTop());
    if (win11 && window()->isMaximized() == false && borderBottom() > 0) {
        painter->setPen(QPen(borderColor(theme), 1.0 * s));
        painter->drawLine(QPointF(0, borderTop()), QPointF(full.width(), borderTop()));
    }

    // Caption icon + text.
    qreal x = 10.0 * s;
    const QIcon icon = window()->icon();
    if (!icon.isNull()) {
        const QRect iconRect(static_cast<int>(x), static_cast<int>((borderTop() - 16.0 * s) / 2.0), static_cast<int>(16.0 * s), static_cast<int>(16.0 * s));
        icon.paint(painter, iconRect, Qt::AlignCenter);
        x += 20.0 * s;
    }
    const qreal buttonsW = m_rightButtons ? m_rightButtons->geometry().width() : 0.0;
    const qreal captionRight = full.width() - buttonsW - 8.0 * s;
    if (captionRight > x + 8.0) {
        QFont font = settings()->font();
        font.setPixelSize(qMax(9, static_cast<int>(12.0 * s)));
        painter->setFont(font);
        painter->setPen(titleTextColor(theme, active));
        const QFontMetrics fm(font);
        const QString caption = fm.elidedText(window()->caption(), Qt::ElideRight, static_cast<int>(captionRight - x));
        painter->drawText(QRectF(x, 0, captionRight - x, borderTop()), Qt::AlignVCenter | Qt::AlignLeft, caption);
    }

    if (m_rightButtons) {
        m_rightButtons->paint(painter, repaintArea);
    }
    painter->restore();
}
}

#include "winlydecoration.moc"
