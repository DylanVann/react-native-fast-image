#include "FastImageComponentViewManager.h"

#include <apmf/fn.h>
#include <apmf/iface/com/amazon/apmf/InvalidArgumentError.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>

namespace fastimage {

FastImageComponentViewManager::FastImageComponentViewManager(
        View<IViewModule> viewModule)
        : viewModule_(viewModule) {}

Ptr<IView> FastImageComponentViewManager::createEntry(Ptr<IView> view) {
    if (!view) {
        throw apmf::InvalidArgumentError(
                "FastImage could not create its native image view");
    }

    const auto key = view.get();
    auto state =
            std::make_shared<FastImageViewState>(viewModule_, context_, view);
    views_[key] = state;
    auto subscription = view->addLifecycleListener(apmf::Fn(
            [](apmf::method::onMount, View<IView>) {},
            [this, key](apmf::method::onUnmount, View<IView>) {
                const auto iterator = views_.find(key);
                if (iterator == views_.end()) {
                    return;
                }
                auto state = std::move(iterator->second);
                views_.erase(iterator);
                state->unmount();
            }));
    state->setLifecycleSubscription(std::move(subscription));
    return view;
}

Ptr<IView> FastImageComponentViewManager::makeView() {
    if (!viewModule_) {
        throw apmf::InvalidArgumentError(
                "FastImage requires the Vega view module");
    }
    return createEntry(viewModule_->makeImageView());
}

FastImageViewState& FastImageComponentViewManager::ensureEntry(
        View<IView> view) {
    const auto key = view.get();
    auto iterator = views_.find(key);
    if (iterator == views_.end()) {
        createEntry(Ptr<IView>(view));
        iterator = views_.find(key);
    }
    return *iterator->second;
}

void FastImageComponentViewManager::updateContext(View<IContext> context) {
    context_ = context;
    for (auto& [key, state] : views_) {
        state->updateContext(context);
    }
}

Ptr<IPropsRegistry> FastImageComponentViewManager::registerProps(
        View<IPropsRegistryBuilder> propsRegistryBuilder) {
    if (!context_) {
        throw apmf::InvalidArgumentError(
                "FastImage requires the React Native context before "
                "registering props");
    }
    propsRegistryBuilder->objectPropWithDefault(
            "source", context_->makeJsObjectBuilder()->build());
    propsRegistryBuilder->stringPropWithDefault("objectFit", "cover");
    propsRegistryBuilder->doublePropWithDefault("objectPositionX", 0.5);
    propsRegistryBuilder->doublePropWithDefault("objectPositionXOffset", 0.0);
    propsRegistryBuilder->doublePropWithDefault("objectPositionY", 0.5);
    propsRegistryBuilder->doublePropWithDefault("objectPositionYOffset", 0.0);
    propsRegistryBuilder->intPropWithDefault("tintColor", 0);
    propsRegistryBuilder->stringPropWithDefault("recyclingKey", "");
    propsRegistryBuilder->intPropWithDefault("loopCount", -1);
    propsRegistryBuilder->stringPropWithDefault("imageRendering", "auto");
    propsRegistryBuilder->boolPropWithDefault("paused", false);
    propsRegistryBuilder->doublePropWithDefault("transitionDuration", 0.0);
    propsRegistryBuilder->boolPropWithDefault(
            "transitionBetweenImages", false);
    propsRegistryBuilder->stringPropWithDefault(
            "transitionSkipOnCacheHit", "memory");
    propsRegistryBuilder->boolPropWithDefault("downsample", true);
    propsRegistryBuilder->doublePropWithDefault("blurRadius", 0.0);
    propsRegistryBuilder->intPropWithDefault("handledEvents", 0);
    return propsRegistryBuilder->build();
}

void FastImageComponentViewManager::updateProps(
        View<IView> view,
        View<IJsObject> updates) {
    ensureEntry(view).updateProps(updates);
}

void FastImageComponentViewManager::updateLayout(
        View<IView> view,
        View<ILayout> layout) {
    ensureEntry(view).updateLayout(layout);
}

}  // namespace fastimage
