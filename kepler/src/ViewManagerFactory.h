#pragma once

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManagerFactory.h>
#include <apmf/ptr.h>
#include <apmf/string_view.h>

namespace fastimage {

using apmf::ApmfBase;
using apmf::Ptr;
using apmf::StringView;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;

struct ViewManagerFactory : ApmfBase<ViewManagerFactory, IViewManagerFactory> {
    Ptr<IViewManager> makeViewManager(StringView name);
};

}  // namespace fastimage
