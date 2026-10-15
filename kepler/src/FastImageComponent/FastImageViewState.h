#pragma once

#include <cstdint>
#include <memory>
#include <mutex>
#include <optional>
#include <string>

#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Size.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImage.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>

namespace fastimage {

using apmf::Ptr;
using apmf::View;
using apmf::iface::com::amazon::apmf::ISubscription;
using apmf::iface::com::amazon::kepler::uitoolkit::graphics::Size;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;

class FastImageViewState
        : public std::enable_shared_from_this<FastImageViewState> {
public:
    struct RequestContext {
        Ptr<IEventEmitter> eventEmitter;
        Ptr<IImageView> imageView;
        int32_t handledEvents;
    };

    FastImageViewState(
            View<IViewModule> viewModule,
            View<IContext> context,
            Ptr<IView> view);
    ~FastImageViewState();

    void setLifecycleSubscription(Ptr<ISubscription> subscription);
    void updateContext(View<IContext> context);
    void updateProps(View<IJsObject> updates);
    void updateLayout(View<ILayout> layout);
    void unmount();

    std::optional<RequestContext> requestContext(
            uint64_t generation) const;
    void completeRequest(uint64_t generation);

private:
    void setSource(View<IJsObject> source);
    void setObjectFit(const std::string& objectFit);
    void setTintColor(int32_t color);
    void setBlurRadius(float radius);
    void clearImage();
    void cancelActiveRequest();
    void reloadImage();
    uint64_t beginRequest();
    void retainActiveRequest(
            uint64_t generation,
            Ptr<IImageLoadRequest> request);
    static Fit convertToFit(const std::string& fit);

    // Image-loader callback thread affinity is not part of the public
    // contract, so lifecycle and request state share one synchronization point.
    mutable std::mutex mutex_;
    Ptr<IViewModule> viewModule_;
    Ptr<IContext> context_;
    Ptr<IView> view_;
    Ptr<IImageView> imageView_;
    Ptr<IJsObject> source_;
    Ptr<IImageLoadRequest> activeRequest_;
    Ptr<ISubscription> lifecycleSubscription_;
    Size layoutSize_{0.0f, 0.0f};
    Fit fit_{Fit::COVER};
    std::string recyclingKey_;
    uint64_t generation_{0};
    // Prevents a synchronously completed request from being retained when
    // IImageLoader::load returns its handle.
    uint64_t completedGeneration_{0};
    int32_t handledEvents_{0};
    bool hasLayout_{false};
    bool hasRecyclingKey_{false};
    bool downsample_{true};
    bool needsReload_{false};
    bool unmounted_{false};
};

}  // namespace fastimage
