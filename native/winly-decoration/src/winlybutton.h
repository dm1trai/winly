#pragma once

#include <KDecoration3/DecorationButton>
#include <QVariant>
#include <QVariantList>

namespace Winly
{
class Decoration;

class Button : public KDecoration3::DecorationButton
{
    Q_OBJECT
public:
    explicit Button(QObject *parent, const QVariantList &args);
    ~Button() override = default;

    static Button *create(KDecoration3::DecorationButtonType type, KDecoration3::Decoration *decoration, QObject *parent);
    void paint(QPainter *painter, const QRectF &repaintArea) override;

private:
    explicit Button(KDecoration3::DecorationButtonType type, Decoration *decoration, QObject *parent = nullptr);
};
}
