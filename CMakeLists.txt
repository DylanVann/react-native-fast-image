cmake_minimum_required(VERSION 3.22)

project(react_native_fast_image LANGUAGES C CXX)

# The Vega SDK discovers CMakeLists.txt at the package root. Keep this entry
# point small and place the platform implementation with the rest of its code.
add_subdirectory(kepler)
