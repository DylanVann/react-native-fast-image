#include <Kepler/turbomodule/KeplerTurboModuleRegistration.h>

#include "FastImage/FastImageTurboModule.h"

extern "C" {
__attribute__((visibility("default"))) void autoLinkKeplerTurboModulesV1() noexcept {
    KEPLER_REGISTER_TURBO_MODULE_WITH_NAME(
            "FastImageModule", fastimage, FastImageTurboModule);
}
}
