#include "winlybutton.h"
#include "winlydecoration.h"

#include <KDecoration3/DecoratedWindow>
#include <QFont>
#include <QPainter>
#include <QPainterPath>
#include <QVariant>

namespace Winly
{
Button::Button(QObject *parent, const QVariantList &args)
    : KDecoration3::DecorationButton(args.at(0).value<KDecoration3::DecorationButtonType>(),
                                      args.at(1).value<KDecoration3::Decoration*>(), parent)
{
}

Button::Button(KDecoration3::DecorationButtonType type, Decoration *decoration, QObject *parent)
    : KDecoration3::DecorationButton(type, decoration, parent)
{
    if (!decoration) {
        return;
    }
    auto *window = decoration->window();
    switch (type) {
    case KDecoration3::DecorationButtonType::Minimize:
        setCheckable(false);
        connect(window, &KDecoration3::DecoratedWindow::minimizeableChanged, this, &Button::setVisible);
        setVisible(window->isMinimizeable());
        break;
    case KDecoration3::DecorationButtonType::Maximize:
        setCheckable(true);
        setChecked(window->isMaximized());
        connect(window, &KDecoration3::DecoratedWindow::maximizeableChanged, this, &Button::setVisible);
        connect(window, &KDecoration3::DecoratedWindow::maximizedChanged, this, [this](bool maximized) { setChecked(maximized); });
        setVisible(window->isMaximizeable());
        break;
    case KDecoration3::DecorationButtonType::Close:
        setCheckable(false);
        connect(window, &KDecoration3::DecoratedWindow::closeableChanged, this, &Button::setVisible);
        setVisible(window->isCloseable());
        break;
    default:
        setVisible(false);
        break;
    }
}

Button *Button::create(KDecoration3::DecorationButtonType type, KDecoration3::Decoration *decoration, QObject *parent)
{
    auto *deco = qobject_cast<Decoration *>(decoration);
    if (!deco) {
        return nullptr;
    }
    return new Button(type, deco, parent);
}

void Button::paint(QPainter *painter, const QRectF &repaintArea)
{
    Q_UNUSED(repaintArea);
    auto *deco = qobject_cast<Decoration *>(decoration());
    if (!deco || !deco->window() || !painter) {
        return;
    }
    const QRectF r = geometry();
    if (r.width() <= 0 || r.height() <= 0) {
        return;
    }
    const Theme theme = deco->currentTheme();
    const bool active = deco->window()->isActive();
    const qreal s = deco->scaleFactor();
    const bool hover = isHovered();
    const bool press = isPressed();
    const auto type = this->type();

    painter->save();
    painter->setRenderHint(QPainter::Antialiasing, true);
    QColor bg;
    QColor fg = titleTextColor(theme, active);
    if (type == KDecoration3::DecorationButtonType::Close && (hover || press)) {
        bg = closeHoverColor(press);
        fg = QColor(Qt::white);
    } else if (hover || press) {
        bg = hoverColor(theme, press);
        if (isWin11(theme) && theme.colorMode == QStringLiteral("dark") && isChecked() && type == KDecoration3::DecorationButtonType::Maximize) {
            fg = QColor(QStringLiteral("#ffffff"));
        }
    }
    if (bg.isValid() && bg.alpha() > 0) {
        if (isWin11(theme) && type != KDecoration3::DecorationButtonType::Close) {
            painter->setPen(Qt::NoPen);
            painter->setBrush(bg);
            const qreal r2 = 4.0 * s;
            painter->drawRoundedRect(r.adjusted(2.0 * s, 2.0 * s, -2.0 * s, -2.0 * s), r2, r2);
        } else {
            painter->fillRect(r, bg);
        }
    }

    const QPointF c = r.center();
    const qreal size = 5.0 * s;
    QPen pen(fg);
    pen.setWidthF(qMax<qreal>(1.0, 1.15 * s));
    pen.setCapStyle(Qt::FlatCap);
    painter->setPen(pen);
    painter->setBrush(Qt::NoBrush);

    switch (type) {
    case KDecoration3::DecorationButtonType::Minimize:
        painter->drawLine(QPointF(c.x() - size, c.y() + 0.5 * s), QPointF(c.x() + size, c.y() + 0.5 * s));
        break;
    case KDecoration3::DecorationButtonType::Maximize:
        if (isChecked()) {
            const QRectF back(c.x() - size, c.y() - size + 2.0 * s, size * 1.65, size * 1.65);
            painter->drawRect(back);
            const QRectF front(c.x() - size + 2.3 * s, c.y() - size + 0.3 * s, size * 1.65, size * 1.65);
            painter->fillRect(front, frameColor(theme, active));
            painter->drawRect(front);
        } else {
            painter->drawRect(QRectF(c.x() - size, c.y() - size, size * 2.0, size * 2.0));
        }
        break;
    case KDecoration3::DecorationButtonType::Close:
        painter->drawLine(QPointF(c.x() - size, c.y() - size), QPointF(c.x() + size, c.y() + size));
        painter->drawLine(QPointF(c.x() + size, c.y() - size), QPointF(c.x() - size, c.y() + size));
        break;
    default:
        break;
    }
    painter->restore();
}
}
