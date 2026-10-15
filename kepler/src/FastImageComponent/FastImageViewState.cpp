#include "FastImageViewState.h"

#include <algorithm>
#include <cmath>
#include <utility>

#include <apmf/array.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Color.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/JsType.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/AspectRatioMode.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageOptionsBuilder4.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageViewStyle.h>
#include <apmf/string.h>

#include "../Constants.h"
#include "../FastImageCacheControl.h"
#include "../FastImageUtils.h"
#include "FastImageLoader.h"

namespace fastimage {
namespace {

using apmf::iface::com::amazon::kepler::uitoolkit::graphics::Color;

bool hasKey(apmf::Array<apmf::String> keys, const std::string& target) {
    return std::any_of(keys.begin(), keys.end(), [&](const auto& key) {
        return key == target;
    });
}

bool isNumber(JsType const& type) {
    return type.value == JsType::DOUBLE.value ||
            type.value == JsType::INT.value;
}

bool sizeChanged(Size const& left, Size const& right) {
    constexpr float epsilon = 0.01f;
    return std::fabs(left.width - right.width) > epsilon ||
            std::fabs(left.height - right.height) > epsilon;
}

Color colorFromProcessColor(int32_t processColor) {
    const auto color = static_cast<uint32_t>(processColor);
    return Color{
            static_cast<float>((color >> 16) & 0xff) / 255.0f,
            static_cast<float>((color >> 8) & 0xff) / 255.0f,
            static_cast<float>(color & 0xff) / 255.0f,
            static_cast<float>((color >> 24) & 0xff) / 255.0f};
}

}  // namespace

FastImageViewState::FastImageViewState(
        View<IViewModule> viewModule,
        View<IContext> context,
        Ptr<IView> view)
        : viewModule_(viewModule),
          context_(context),
          view_(std::move(view)),
          imageView_(view_.TryQueryInterface<IImageView>()) {}

FastImageViewState::~FastImageViewState() {
    cancelActiveRequest();
}

void FastImageViewState::setLifecycleSubscription(
        Ptr<ISubscription> subscription) {
    Ptr<ISubscription> previous;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        previous = std::move(lifecycleSubscription_);
        lifecycleSubscription_ = std::move(subscription);
    }
}

void FastImageViewState::updateContext(View<IContext> context) {
    Ptr<IContext> previous;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        previous = std::move(context_);
        context_ = context;
    }
}

void FastImageViewState::updateProps(View<IJsObject> updates) {
    for (const auto& key : updates->getAllKeys()) {
        const auto type = updates->getElementValueType(key);
        if (key == "objectFit" && type.value == JsType::STRING.value) {
            setObjectFit(updates->getString(key));
        } else if (key == "source") {
            if (type.value == JsType::OBJECT.value) {
                setSource(updates->getObject(key));
            } else if (type.value == JsType::NULLT.value ||
                       type.value == JsType::UNDEFINED.value) {
                {
                    std::lock_guard<std::mutex> lock(mutex_);
                    source_ = nullptr;
                    needsReload_ = false;
                }
                cancelActiveRequest();
                clearImage();
            }
        } else if (key == "tintColor") {
            if (isNumber(type)) {
                setTintColor(
                        static_cast<int32_t>(updates->getDouble(key)));
            } else if (type.value == JsType::NULLT.value ||
                       type.value == JsType::UNDEFINED.value) {
                setTintColor(0);
            }
        } else if (key == "blurRadius" && isNumber(type)) {
            setBlurRadius(
                    static_cast<float>(
                            std::max(0.0, updates->getDouble(key))));
        } else if (key == "handledEvents" && isNumber(type)) {
            std::lock_guard<std::mutex> lock(mutex_);
            handledEvents_ = static_cast<int32_t>(
                    updates->getDouble(key));
        } else if (key == "downsample" &&
                   type.value == JsType::BOOL.value) {
            const auto downsample = updates->getBool(key);
            {
                std::lock_guard<std::mutex> lock(mutex_);
                if (downsample_ != downsample) {
                    downsample_ = downsample;
                    needsReload_ = source_ != nullptr;
                }
            }
        } else if (key == "recyclingKey") {
            std::string nextKey;
            if (type.value == JsType::STRING.value) {
                nextKey = updates->getString(key);
            }
            bool keyChanged = false;
            {
                std::lock_guard<std::mutex> lock(mutex_);
                if (!hasRecyclingKey_) {
                    recyclingKey_ = std::move(nextKey);
                    hasRecyclingKey_ = true;
                } else if (recyclingKey_ != nextKey) {
                    recyclingKey_ = std::move(nextKey);
                    needsReload_ = source_ != nullptr;
                    keyChanged = true;
                }
            }
            if (keyChanged) {
                cancelActiveRequest();
                clearImage();
            }
        }
    }

    bool needsReload = false;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        needsReload = needsReload_;
    }
    if (needsReload) {
        reloadImage();
    }
}

void FastImageViewState::updateLayout(View<ILayout> layout) {
    const auto nextSize = layout->getContentFrame()->getSize();
    Ptr<IView> view;
    bool shouldReload = false;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        view = view_;
        const auto changed =
                !hasLayout_ || sizeChanged(layoutSize_, nextSize);
        layoutSize_ = nextSize;
        hasLayout_ = true;
        shouldReload = changed && downsample_ && source_;
        if (shouldReload) {
            needsReload_ = true;
        }
    }
    if (view) {
        view->setSize(nextSize);
    }
    if (shouldReload) {
        reloadImage();
    }
}

void FastImageViewState::unmount() {
    Ptr<IImageLoadRequest> activeRequest;
    Ptr<ISubscription> lifecycleSubscription;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (unmounted_) {
            return;
        }
        unmounted_ = true;
        ++generation_;
        completedGeneration_ = 0;
        activeRequest = std::move(activeRequest_);
        lifecycleSubscription = std::move(lifecycleSubscription_);
        source_ = nullptr;
        context_ = nullptr;
        imageView_ = nullptr;
        view_ = nullptr;
    }
    if (activeRequest) {
        activeRequest->tryCancel();
    }
}

std::optional<FastImageViewState::RequestContext>
FastImageViewState::requestContext(uint64_t generation) const {
    Ptr<IContext> context;
    Ptr<IImageView> imageView;
    int32_t handledEvents;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (unmounted_ || generation != generation_ || !imageView_) {
            return std::nullopt;
        }
        context = context_;
        imageView = imageView_;
        handledEvents = handledEvents_;
    }
    return RequestContext{
            context ? context->getEventEmitter() : nullptr,
            std::move(imageView),
            handledEvents};
}

void FastImageViewState::completeRequest(uint64_t generation) {
    Ptr<IImageLoadRequest> completedRequest;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!unmounted_ && generation == generation_) {
            completedGeneration_ = generation;
            completedRequest = std::move(activeRequest_);
        }
    }
}

void FastImageViewState::setSource(View<IJsObject> source) {
    std::lock_guard<std::mutex> lock(mutex_);
    source_ = source;
    needsReload_ = true;
}

void FastImageViewState::setObjectFit(const std::string& objectFit) {
    const auto fit = convertToFit(objectFit);
    Ptr<IImageView> imageView;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        fit_ = fit;
        imageView = imageView_;
        if (downsample_ && source_) {
            needsReload_ = true;
        }
    }
    if (imageView) {
        imageView->setFit(fit);
    }
}

void FastImageViewState::setTintColor(int32_t processColor) {
    Ptr<IView> view;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        view = view_;
    }
    if (view) {
        if (auto style = view.TryQueryInterface<IImageViewStyle>()) {
            style->setTintColor(colorFromProcessColor(processColor));
        }
    }
}

void FastImageViewState::setBlurRadius(float radius) {
    Ptr<IView> view;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        view = view_;
    }
    if (view) {
        if (auto style = view.TryQueryInterface<IImageViewStyle>()) {
            style->setBlurRadius(radius);
        }
    }
}

void FastImageViewState::clearImage() {
    Ptr<IView> view;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        view = view_;
    }
    if (view) {
        if (auto imageView = view.TryQueryInterface<IImageView3>()) {
            imageView->clearImage();
        }
    }
}

void FastImageViewState::cancelActiveRequest() {
    Ptr<IImageLoadRequest> activeRequest;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        ++generation_;
        completedGeneration_ = 0;
        activeRequest = std::move(activeRequest_);
    }
    if (activeRequest) {
        activeRequest->tryCancel();
    }
}

uint64_t FastImageViewState::beginRequest() {
    Ptr<IImageLoadRequest> activeRequest;
    uint64_t generation;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        ++generation_;
        completedGeneration_ = 0;
        activeRequest = std::move(activeRequest_);
        generation = generation_;
    }
    if (activeRequest) {
        activeRequest->tryCancel();
    }
    return generation;
}

void FastImageViewState::retainActiveRequest(
        uint64_t generation,
        Ptr<IImageLoadRequest> request) {
    bool shouldCancel = false;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!unmounted_ && generation == generation_) {
            if (completedGeneration_ != generation) {
                activeRequest_ = std::move(request);
            }
        } else {
            shouldCancel = true;
        }
    }
    if (shouldCancel && request) {
        request->tryCancel();
    }
}

void FastImageViewState::reloadImage() {
    Ptr<IJsObject> source;
    Ptr<IViewModule> viewModule;
    Size layoutSize;
    Fit fit;
    bool downsample = true;
    bool deferredForLayout = false;
    {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!source_ || !imageView_ || !context_ || !viewModule_ ||
            unmounted_) {
            return;
        }
        deferredForLayout =
                downsample_ && fit_.value != Fit::CENTER.value &&
                fit_.value != Fit::NONE.value &&
                (!hasLayout_ || layoutSize_.width <= 0.0f ||
                 layoutSize_.height <= 0.0f);
        if (deferredForLayout) {
            needsReload_ = true;
        } else {
            needsReload_ = false;
            source = source_;
            viewModule = viewModule_;
            layoutSize = layoutSize_;
            fit = fit_;
            downsample = downsample_;
        }
    }
    if (deferredForLayout) {
        cancelActiveRequest();
        return;
    }

    const auto generation = beginRequest();
    const auto keys = source->getAllKeys();
    const auto imageUri =
            hasKey(keys, fastimage::uri) &&
                    source->getElementValueType(fastimage::uri).value ==
                            JsType::STRING.value
            ? source->getString(fastimage::uri)
            : "";
    auto listener =
            Ptr<FastImageLoader>::Make(weak_from_this(), generation);
    if (imageUri.empty()) {
        listener->onFailure(nullptr, ImageLoadError::INVALID_INPUT);
        return;
    }

    auto options = viewModule->makeImageOptionsBuilder()
                           .QueryInterface<IImageOptionsBuilder4>();
    if (!options) {
        listener->onFailure(nullptr, ImageLoadError::INTERNAL_ERROR);
        return;
    }

    const auto priorityType =
            hasKey(keys, fastimage::priority)
            ? source->getElementValueType(fastimage::priority)
            : JsType::UNDEFINED;
    const auto cacheType =
            hasKey(keys, fastimage::cache)
            ? source->getElementValueType(fastimage::cache)
            : JsType::UNDEFINED;
    const auto imagePriority =
            priorityType.value == JsType::STRING.value
            ? source->getString(fastimage::priority)
            : "";
    const auto imageCacheControl =
            cacheType.value == JsType::STRING.value
            ? source->getString(fastimage::cache)
            : "";
    options->priority(convertToPriority(imagePriority));
    options->cachePreference(convertToCacheControl(imageCacheControl));

    if (downsample && fit.value != Fit::CENTER.value &&
        fit.value != Fit::NONE.value) {
        options->preferredSize(layoutSize);
        options->aspectRatioMode(
                fit.value == Fit::COVER.value
                ? AspectRatioMode::KEEP_ASPECT_RATIO_BY_EXPANDING
                : AspectRatioMode::KEEP_ASPECT_RATIO);
    }

    if (hasKey(keys, fastimage::headers) &&
        source->getElementValueType(fastimage::headers).value ==
                JsType::OBJECT.value) {
        auto headers = source->getObject(fastimage::headers);
        for (const auto& name : headers->getAllKeys()) {
            if (headers->getElementValueType(name).value ==
                JsType::STRING.value) {
                options->header({name, headers->getString(name)});
            }
        }
    }

    auto imageLoader = viewModule->makeImageLoader();
    if (!imageLoader) {
        listener->onFailure(nullptr, ImageLoadError::INTERNAL_ERROR);
        return;
    }
    auto request =
            imageLoader->load(imageUri, listener, options->build());
    if (!request) {
        listener->onFailure(nullptr, ImageLoadError::INTERNAL_ERROR);
        return;
    }
    retainActiveRequest(generation, std::move(request));
}

Fit FastImageViewState::convertToFit(const std::string& fit) {
    if (fit == "fill") {
        return Fit::STRETCH;
    }
    if (fit == "contain") {
        return Fit::CONTAIN;
    }
    if (fit == "scale-down") {
        return Fit::SCALE_DOWN;
    }
    if (fit == "none") {
        return Fit::CENTER;
    }
    return Fit::COVER;
}

}  // namespace fastimage
