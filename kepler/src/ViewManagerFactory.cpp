#include "ViewManagerFactory.h"

#include <apmf/component.h>
#include <apmf/iface/com/amazon/apmf/InvalidArgumentError.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/log.h>
#include <apmf/process.h>

#include "FastImageComponent/FastImageComponentViewManager.h"

APMF_DEFINE_LOGGER(FastImageLogger, "com.amazon.kepler.uitoolkit.react.fastimage");

namespace fastimage {

Ptr<IViewManager> ViewManagerFactory::makeViewManager(StringView name) {
    Ptr<IViewModule> viewModule = apmf::GetProcessObject()
                                      ->getComponent("/com.amazon.kepler.uitoolkit.view")
                                      .TryQueryInterface<IViewModule>();
    if (name == "FastImageView") {
        return Ptr<FastImageComponentViewManager>::Make(viewModule);
    }

    APMF_LOG(FastImageLogger, apmf::log_levels::DEBUG)
            << "ViewManagerFactory cannot create component " << name;
    throw apmf::InvalidArgumentError("Unknown FastImage UI component");
}

}  // namespace fastimage

APMF_COMPONENT(
        FASTIMAGE_COMPONENT_ID,
        fastimage::ViewManagerFactory);
