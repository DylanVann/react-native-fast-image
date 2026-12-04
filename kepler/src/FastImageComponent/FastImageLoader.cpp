#include "FastImageLoader.h"

#include <algorithm>
#include <utility>

#include <apmf/fn.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPayloadDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImage.h>

#include "../FastImageUtils.h"
#include "FastImageViewState.h"

namespace fastimage {
namespace {

constexpr int32_t LOAD_START = 1;
constexpr int32_t PROGRESS = 2;
constexpr int32_t LOAD = 4;
constexpr int32_t ERROR = 8;
constexpr int32_t LOAD_END = 16;

}  // namespace

FastImageLoader::FastImageLoader(
        std::weak_ptr<FastImageViewState> state,
        uint64_t generation)
        : state_(std::move(state)), generation_(generation) {}

std::shared_ptr<FastImageViewState> FastImageLoader::currentState() const {
    return state_.lock();
}

void FastImageLoader::onStart(View<IImageLoadRequest> request) {
    const auto state = currentState();
    const auto context =
            state ? state->requestContext(generation_) : std::nullopt;
    if (context && context->eventEmitter &&
        (context->handledEvents & LOAD_START) != 0) {
        context->eventEmitter->emit(
                context->imageView, "OnFastImageLoadStart");
    }
}

void FastImageLoader::onProgress(
        View<IImageLoadRequest> request,
        float progressValue) {
    const auto state = currentState();
    const auto context =
            state ? state->requestContext(generation_) : std::nullopt;
    if (!context || !context->eventEmitter ||
        (context->handledEvents & PROGRESS) == 0) {
        return;
    }

    // Vega's public image loader reports progress in the [0, 1] range.
    const auto normalized = std::clamp(progressValue, 0.0f, 1.0f);
    context->eventEmitter->emitWithPayload(
            context->imageView,
            "OnFastImageProgress",
            apmf::Fn([normalized](
                             apmf::method::getPayload,
                             View<IJsObjectBuilder> payload) {
                payload->setDouble("loaded", normalized * 100.0)
                        ->setDouble("total", 100.0)
                        ->setDouble("progress", normalized);
                return payload->build();
            }));
}

void FastImageLoader::onSuccess(
        View<IImageLoadRequest> request,
        View<IImage> image) {
    const auto state = currentState();
    if (!state) {
        return;
    }

    const auto context = state->requestContext(generation_);
    if (!context) {
        return;
    }

    if (context->imageView) {
        context->imageView->setImage(image);
    }
    const auto width = image ? image->getWidth() : 0;
    const auto height = image ? image->getHeight() : 0;

    if (context->eventEmitter &&
        (context->handledEvents & LOAD) != 0) {
        context->eventEmitter->emitWithPayload(
                context->imageView,
                "OnFastImageLoad",
                apmf::Fn([width, height](
                                 apmf::method::getPayload,
                                 View<IJsObjectBuilder> payload) {
                    payload->setDouble("width", width)
                            ->setDouble("height", height);
                    return payload->build();
                }));
    }
    if (context->eventEmitter &&
        (context->handledEvents & LOAD_END) != 0) {
        context->eventEmitter->emitWithPayload(
                context->imageView,
                "OnFastImageLoadEnd",
                apmf::Fn([width, height](
                                 apmf::method::getPayload,
                                 View<IJsObjectBuilder> payload) {
                    payload->setBool("ok", true)
                            ->setDouble("width", width)
                            ->setDouble("height", height);
                    return payload->build();
                }));
    }
    state->completeRequest(generation_);
}

void FastImageLoader::onFailure(
        View<IImageLoadRequest> request,
        ImageLoadError const& error) {
    const auto state = currentState();
    if (!state) {
        return;
    }

    const auto context = state->requestContext(generation_);
    if (!context) {
        return;
    }

    const auto message = imageLoadErrorMessage(error);
    if (context->eventEmitter &&
        (context->handledEvents & ERROR) != 0) {
        context->eventEmitter->emitWithPayload(
                context->imageView,
                "OnFastImageError",
                apmf::Fn([message](
                                 apmf::method::getPayload,
                                 View<IJsObjectBuilder> payload) {
                    payload->setString("error", message);
                    return payload->build();
                }));
    }
    if (context->eventEmitter &&
        (context->handledEvents & LOAD_END) != 0) {
        context->eventEmitter->emitWithPayload(
                context->imageView,
                "OnFastImageLoadEnd",
                apmf::Fn([message](
                                 apmf::method::getPayload,
                                 View<IJsObjectBuilder> payload) {
                    payload->setBool("ok", false)
                            ->setString("error", message);
                    return payload->build();
                }));
    }
    state->completeRequest(generation_);
}

void FastImageLoader::onCanceled(View<IImageLoadRequest> request) {
    // Source replacement and recycling deliberately cancel the old request.
    // Its generation is invalidated first, so cancellation stays silent.
    if (const auto state = currentState();
        state && state->requestContext(generation_)) {
        state->completeRequest(generation_);
    }
}

void FastImageLoader::onPrefetchComplete(View<IImageLoadRequest> request) {}

}  // namespace fastimage
