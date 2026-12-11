#pragma once

#include <string>

#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageCachePreference.h>

namespace fastimage {

inline ::apmf::iface::com::amazon::kepler::uitoolkit::view::ImageCachePreference
convertToCacheControl(const std::string& cacheControl) {
    using ::apmf::iface::com::amazon::kepler::uitoolkit::view::ImageCachePreference;
    if (cacheControl == "web") {
        return ImageCachePreference::WEB;
    }
    if (cacheControl == "cacheOnly") {
        return ImageCachePreference::ONLY_CACHE;
    }
    return ImageCachePreference::DEFAULT;
}

}  // namespace fastimage
