#pragma once

#include <string>
#include <vector>

#include <Kepler/turbomodule/JSValue.h>
#include <Kepler/turbomodule/KeplerTurboModule.h>
#include <Kepler/turbomodule/Promise.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageCacheManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>

namespace fastimage {

using apmf::Ptr;
using com::amazon::kepler::turbomodule::JSObject;
using com::amazon::kepler::turbomodule::KeplerTurboModule;
using com::amazon::kepler::turbomodule::MethodAggregator;
using com::amazon::kepler::turbomodule::Promise;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;

class FastImageTurboModule : public KeplerTurboModule {
public:
    FastImageTurboModule();

    void aggregateMethods(
            MethodAggregator<KeplerTurboModule>& methodAggregator) const noexcept;
    Promise clearMemoryCache();
    Promise clearDiskCache();
    Promise preload(std::vector<JSObject> sources);

private:
    Ptr<IViewModule> viewModule_;
    Ptr<IImageCacheManager> imageCacheManager_;
    Ptr<IImageLoader> imageLoader_;
};

}  // namespace fastimage
