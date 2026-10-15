#pragma once

#include <cstddef>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include <Kepler/turbomodule/JSValue.h>
#include <Kepler/turbomodule/Promise.h>
#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImage.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageLoadError.h>
#include <apmf/ptr.h>

namespace fastimage {

using apmf::ApmfBase;
using apmf::Ptr;
using apmf::View;
using com::amazon::kepler::turbomodule::JSArray;
using com::amazon::kepler::turbomodule::JSObject;
using com::amazon::kepler::turbomodule::Promise;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;

struct PreloadState {
    PreloadState(std::shared_ptr<Promise> promise, std::size_t count);
    void retainRequest(
            std::size_t index,
            Ptr<IImageLoadRequest> request);
    void complete(std::size_t index, JSObject result);

    std::shared_ptr<Promise> promise;
    JSArray results;
    // Retain every asynchronous load until its terminal callback.
    std::vector<Ptr<IImageLoadRequest>> requests;
    std::vector<bool> completed;
    std::size_t remaining;
    bool resolved{false};
    std::mutex mutex;
};

struct FastImageModuleListener
        : ApmfBase<FastImageModuleListener, IImageLoadListener> {
    FastImageModuleListener(
            std::shared_ptr<PreloadState> state,
            std::size_t index);

    void onStart(View<IImageLoadRequest> request);
    void onProgress(View<IImageLoadRequest> request, float progress);
    void onSuccess(View<IImageLoadRequest> request, View<IImage> image);
    void onFailure(View<IImageLoadRequest> request, ImageLoadError const& error);
    void onCanceled(View<IImageLoadRequest> request);
    void onPrefetchComplete(View<IImageLoadRequest> request);

private:
    std::shared_ptr<PreloadState> state_;
    std::size_t index_;
};

JSObject preloadFailure(const std::string& message);

}  // namespace fastimage
