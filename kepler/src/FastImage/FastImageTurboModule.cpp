#include "FastImageTurboModule.h"

#include <exception>
#include <memory>
#include <utility>

#include <apmf/iface/com/amazon/kepler/uitoolkit/view/CacheType.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageOptionsBuilder4.h>
#include <apmf/process.h>

#include "../Constants.h"
#include "../FastImageCacheControl.h"
#include "../FastImageUtils.h"
#include "FastImageModuleListener.h"

namespace fastimage {
namespace {

std::string stringValue(JSObject& object, const std::string& key) {
    const auto iterator = object.find(key);
    if (iterator == object.end() ||
        !std::holds_alternative<std::string>(iterator->second)) {
        return {};
    }
    return std::get<std::string>(iterator->second);
}

JSObject successResult() {
    JSObject result;
    result["ok"] = true;
    return result;
}

}  // namespace

FastImageTurboModule::FastImageTurboModule()
        : KeplerTurboModule("FastImageModule") {
    viewModule_ = apmf::GetProcessObject()
                          ->getComponent("/com.amazon.kepler.uitoolkit.view")
                          .TryQueryInterface<IViewModule>();
    if (viewModule_) {
        imageCacheManager_ = viewModule_->getImageCacheManager();
        imageLoader_ = viewModule_->makeImageLoader();
    }
}

void FastImageTurboModule::aggregateMethods(
        MethodAggregator<KeplerTurboModule>& methodAggregator) const noexcept {
    methodAggregator.addMethod(
            "clearMemoryCache", 0, &FastImageTurboModule::clearMemoryCache);
    methodAggregator.addMethod(
            "clearDiskCache", 0, &FastImageTurboModule::clearDiskCache);
    methodAggregator.addMethod("preload", 1, &FastImageTurboModule::preload);
}

Promise FastImageTurboModule::clearDiskCache() {
    return Promise([this](std::shared_ptr<Promise> promise) {
        if (!imageCacheManager_) {
            promise->resolve(
                    preloadFailure("Vega image cache manager is unavailable"));
            return;
        }
        try {
            imageCacheManager_->clear(CacheType::PERSISTENT);
            promise->resolve(successResult());
        } catch (const std::exception& error) {
            promise->resolve(preloadFailure(error.what()));
        }
    });
}

Promise FastImageTurboModule::clearMemoryCache() {
    return Promise([this](std::shared_ptr<Promise> promise) {
        if (!imageCacheManager_) {
            promise->resolve(
                    preloadFailure("Vega image cache manager is unavailable"));
            return;
        }
        try {
            imageCacheManager_->clear(CacheType::MEMORY);
            promise->resolve(successResult());
        } catch (const std::exception& error) {
            promise->resolve(preloadFailure(error.what()));
        }
    });
}

Promise FastImageTurboModule::preload(std::vector<JSObject> sources) {
    return Promise([this, sources = std::move(sources)](
                           std::shared_ptr<Promise> promise) mutable {
        if (sources.empty()) {
            promise->resolve(com::amazon::kepler::turbomodule::JSArray{});
            return;
        }

        auto state = std::make_shared<PreloadState>(promise, sources.size());
        if (!viewModule_ || !imageLoader_) {
            for (std::size_t index = 0; index < sources.size(); ++index) {
                state->complete(
                        index,
                        preloadFailure("Vega image loader is unavailable"));
            }
            return;
        }
        for (std::size_t index = 0; index < sources.size(); ++index) {
            auto& source = sources[index];
            const auto imageUri = stringValue(source, fastimage::uri);
            if (imageUri.empty()) {
                state->complete(index, preloadFailure("Invalid source: no uri"));
                continue;
            }

            try {
                auto options = viewModule_->makeImageOptionsBuilder()
                                       .QueryInterface<IImageOptionsBuilder4>();
                if (!options) {
                    state->complete(
                            index,
                            preloadFailure(
                                    "Vega image options are unavailable"));
                    continue;
                }
                options->priority(fastimage::convertToPriority(
                        stringValue(source, fastimage::priority)));
                options->cachePreference(convertToCacheControl(
                        stringValue(source, fastimage::cache)));

                const auto headersIterator = source.find(fastimage::headers);
                if (headersIterator != source.end() &&
                    std::holds_alternative<JSObject>(headersIterator->second)) {
                    auto& headers = std::get<JSObject>(headersIterator->second);
                    for (auto& [name, value] : headers) {
                        if (std::holds_alternative<std::string>(value)) {
                            options->header({name, std::get<std::string>(value)});
                        }
                    }
                }

                auto listener = Ptr<FastImageModuleListener>::Make(state, index);
                auto request =
                        imageLoader_->load(
                                imageUri, listener, options->build());
                if (!request) {
                    state->complete(
                            index,
                            preloadFailure(
                                    "Vega image load request is unavailable"));
                    continue;
                }
                state->retainRequest(index, std::move(request));
            } catch (const std::exception& error) {
                state->complete(index, preloadFailure(error.what()));
            }
        }
    });
}

}  // namespace fastimage
