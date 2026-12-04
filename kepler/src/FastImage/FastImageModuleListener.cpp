#include "FastImageModuleListener.h"

#include <utility>

#include "../FastImageUtils.h"

namespace fastimage {
JSObject preloadFailure(const std::string& message) {
    JSObject result;
    result["ok"] = false;
    result["error"] = message;
    return result;
}

PreloadState::PreloadState(
        std::shared_ptr<Promise> promiseValue,
        std::size_t count)
        : promise(std::move(promiseValue)),
          results(count),
          requests(count),
          completed(count, false),
          remaining(count) {}

void PreloadState::retainRequest(
        std::size_t index,
        Ptr<IImageLoadRequest> request) {
    std::lock_guard<std::mutex> lock(mutex);
    if (resolved || index >= requests.size() || completed[index]) {
        return;
    }
    requests[index] = std::move(request);
}

void PreloadState::complete(std::size_t index, JSObject result) {
    std::shared_ptr<Promise> promiseToResolve;
    Ptr<IImageLoadRequest> completedRequest;
    JSArray resultsToResolve;
    {
        std::lock_guard<std::mutex> lock(mutex);
        if (resolved || index >= results.size() || completed[index]) {
            return;
        }

        completed[index] = true;
        completedRequest = std::move(requests[index]);
        results[index] = std::move(result);
        if (remaining > 0) {
            --remaining;
        }
        if (remaining == 0) {
            resolved = true;
            requests.clear();
            promiseToResolve = promise;
            resultsToResolve = results;
        }
    }
    if (promiseToResolve) {
        promiseToResolve->resolve(resultsToResolve);
    }
}

FastImageModuleListener::FastImageModuleListener(
        std::shared_ptr<PreloadState> state,
        std::size_t index)
        : state_(std::move(state)), index_(index) {}

void FastImageModuleListener::onStart(View<IImageLoadRequest> request) {}

void FastImageModuleListener::onProgress(
        View<IImageLoadRequest> request,
        float progress) {}

void FastImageModuleListener::onSuccess(
        View<IImageLoadRequest> request,
        View<IImage> image) {
    // The shared JavaScript wrapper restores each source URI by result index.
    JSObject result;
    result["ok"] = true;
    result["width"] = image ? image->getWidth() : 0;
    result["height"] = image ? image->getHeight() : 0;
    state_->complete(index_, std::move(result));
}

void FastImageModuleListener::onFailure(
        View<IImageLoadRequest> request,
        ImageLoadError const& error) {
    state_->complete(index_, preloadFailure(imageLoadErrorMessage(error)));
}

void FastImageModuleListener::onCanceled(View<IImageLoadRequest> request) {
    state_->complete(index_, preloadFailure("Image preload was canceled"));
}

void FastImageModuleListener::onPrefetchComplete(
        View<IImageLoadRequest> request) {}

}  // namespace fastimage
