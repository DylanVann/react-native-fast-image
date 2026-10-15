#pragma once

#include <memory>
#include <unordered_map>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>

#include "FastImageViewState.h"

namespace fastimage {

using apmf::ApmfBase;
using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;

struct FastImageComponentViewManager
        : ApmfBase<
                  FastImageComponentViewManager,
                  IViewManager,
                  IContextDelegate,
                  IPropsDelegate,
                  ILayoutDelegate> {
    explicit FastImageComponentViewManager(View<IViewModule> viewModule);

    Ptr<IView> makeView();
    Ptr<IPropsRegistry> registerProps(
            View<IPropsRegistryBuilder> propsRegistryBuilder);
    void updateContext(View<IContext> context);
    void updateProps(View<IView> view, View<IJsObject> updates);
    void updateLayout(View<IView> view, View<ILayout> layout);

private:
    FastImageViewState& ensureEntry(View<IView> view);
    Ptr<IView> createEntry(Ptr<IView> view);

    Ptr<IViewModule> viewModule_;
    Ptr<IContext> context_;
    std::unordered_map<void*, std::shared_ptr<FastImageViewState>> views_;
};

}  // namespace fastimage
