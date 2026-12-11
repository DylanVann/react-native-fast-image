#pragma once

#include <cstdint>
#include <memory>
#include <string>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageLoadError.h>
#include <apmf/ptr.h>

namespace fastimage {

class FastImageViewState;

using apmf::ApmfBase;
using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;

struct FastImageLoader : ApmfBase<FastImageLoader, IImageLoadListener> {
    FastImageLoader(
            std::weak_ptr<FastImageViewState> state,
            uint64_t generation);

    void onStart(View<IImageLoadRequest> request);
    void onProgress(View<IImageLoadRequest> request, float progress);
    void onSuccess(View<IImageLoadRequest> request, View<IImage> image);
    void onFailure(View<IImageLoadRequest> request, ImageLoadError const& error);
    void onCanceled(View<IImageLoadRequest> request);
    void onPrefetchComplete(View<IImageLoadRequest> request);

private:
    std::shared_ptr<FastImageViewState> currentState() const;

    std::weak_ptr<FastImageViewState> state_;
    uint64_t generation_;
};

}  // namespace fastimage
