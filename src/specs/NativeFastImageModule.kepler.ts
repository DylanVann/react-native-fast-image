import type { TurboModule } from 'react-native'
import { TurboModuleRegistry } from 'react-native'

type Source = Record<string, unknown>
type NativeResult = Record<string, unknown>

interface NativeFastImageModule extends TurboModule {
    preload(sources: Source[]): Promise<NativeResult[]>
    clearMemoryCache(): Promise<NativeResult>
    clearDiskCache(): Promise<NativeResult>
}

const nativeModule =
    TurboModuleRegistry.get<NativeFastImageModule>('FastImageModule')

const unsupported = (name: string) =>
    Promise.resolve({
        ok: false,
        error: `${name} is not supported on Vega yet`,
    })

export default nativeModule
    ? {
          preload: (sources: Source[]) => nativeModule.preload(sources),
          getCachePath: () => unsupported('getCachePath'),
          writeToCache: () => unsupported('writeToCache'),
          // CacheState is currently empty, so an empty object is the complete
          // result for this no-op platform implementation.
          configureCache: () => Promise.resolve({}),
          clearMemoryCache: () => nativeModule.clearMemoryCache(),
          clearDiskCache: () => nativeModule.clearDiskCache(),
      }
    : null
