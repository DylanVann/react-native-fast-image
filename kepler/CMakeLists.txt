file(READ "${CMAKE_CURRENT_SOURCE_DIR}/../package.json" FASTIMAGE_PACKAGE_JSON)
string(JSON FASTIMAGE_VERSION GET "${FASTIMAGE_PACKAGE_JSON}" version)
string(REGEX MATCH "^[0-9]+" FASTIMAGE_MAJOR_VERSION "${FASTIMAGE_VERSION}")

set(PACKAGE_NAME keplerscript-fast-image-${FASTIMAGE_MAJOR_VERSION})
set(COMPONENT_BASENAME
    com.amazon.kepler.uitoolkit.react.fastimage.v${FASTIMAGE_MAJOR_VERSION})
set(COMPONENT_ID "/${COMPONENT_BASENAME}")
configure_file(
    exports.map.in
    "${CMAKE_CURRENT_BINARY_DIR}/exports.map"
    @ONLY
)

set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Apmf REQUIRED)
find_package(Kepler REQUIRED)
find_package(turbomoduleAPI CONFIG REQUIRED)
include(GNUInstallDirs)

kepler_add_idl_import_library(
  fast-image-idl
  PACKAGES
  com.amazon.kepler.uitoolkit.view
  com.amazon.kepler.uitoolkit.react
)

set(HEADERS
    src/Constants.h
    src/FastImageCacheControl.h
    src/FastImageUtils.h
    src/FastImage/FastImageModuleListener.h
    src/FastImage/FastImageTurboModule.h
    src/FastImageComponent/FastImageComponentViewManager.h
    src/FastImageComponent/FastImageLoader.h
    src/FastImageComponent/FastImageViewState.h
    src/ViewManagerFactory.h
)

set(SOURCES
    src/AutoLinkInit.cpp
    src/FastImage/FastImageModuleListener.cpp
    src/FastImage/FastImageTurboModule.cpp
    src/FastImageComponent/FastImageComponentViewManager.cpp
    src/FastImageComponent/FastImageLoader.cpp
    src/FastImageComponent/FastImageViewState.cpp
    src/ViewManagerFactory.cpp
)

kepler_add_library(${PACKAGE_NAME} SHARED ${HEADERS} ${SOURCES})
target_link_libraries(
    ${PACKAGE_NAME}
    PRIVATE
    fast-image-idl
    turbomoduleAPI::turbomoduleAPI
)
target_compile_definitions(
    ${PACKAGE_NAME}
    PRIVATE
    FASTIMAGE_COMPONENT_ID="${COMPONENT_ID}"
)

# The component provider and TurboModule live in the same DSO. Naming the
# physical file after the component removes the need for install-time links.
set_target_properties(
    ${PACKAGE_NAME}
    PROPERTIES
    PREFIX ""
    OUTPUT_NAME "${COMPONENT_BASENAME}"
    CXX_VISIBILITY_PRESET hidden
    VISIBILITY_INLINES_HIDDEN YES
)
target_link_options(
    ${PACKAGE_NAME}
    PRIVATE
    "LINKER:--version-script=${CMAKE_CURRENT_BINARY_DIR}/exports.map"
)

kepler_install_components(
    ${PACKAGE_NAME}
    IN_PROCESS
    "${COMPONENT_ID}"
)

install(TARGETS ${PACKAGE_NAME} LIBRARY DESTINATION ${CMAKE_INSTALL_LIBDIR})
