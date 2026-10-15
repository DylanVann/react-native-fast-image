#pragma once

#include <cstdint>
#include <string>

#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageLoadError.h>

namespace fastimage {

using apmf::iface::com::amazon::kepler::uitoolkit::view::ImageLoadError;

inline uint32_t convertToPriority(const std::string& priority) {
    if (priority == "low") {
        return 1;
    }
    if (priority == "high") {
        return 3;
    }
    return 2;
}

inline std::string imageLoadErrorMessage(ImageLoadError const& error) {
    if (error.value == ImageLoadError::UNSUPPORTED_FORMAT.value) {
        return "Unsupported image format";
    }
    if (error.value == ImageLoadError::INVALID_INPUT.value) {
        return "Invalid image source";
    }
    if (error.value == ImageLoadError::DECODING_ERROR.value) {
        return "Image decoding failed";
    }
    return "Image load failed";
}

}  // namespace fastimage
