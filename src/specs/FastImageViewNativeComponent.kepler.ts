import type * as React from 'react'
import type {
    CodegenTypes,
    ColorValue,
    HostComponent,
    ViewProps,
} from 'react-native'
import { codegenNativeCommands, processColor } from 'react-native'
// React Native for Vega currently uses this registration adapter in place of
// generated component registration. It can move to Codegen when the SDK
// exposes generated native component registration to packages.
import registerGeneratedViewConfig from 'react-native/Libraries/Utilities/registerGeneratedViewConfig'

type LoadStartEvent = Readonly<{}>
type ProgressEvent = Readonly<{
    loaded: CodegenTypes.Double
    total: CodegenTypes.Double
    progress: CodegenTypes.Double
}>
type LoadEvent = Readonly<{
    width: CodegenTypes.Double
    height: CodegenTypes.Double
}>
type ErrorEvent = Readonly<{ error: string }>
type LoadEndEvent = Readonly<{
    ok: boolean
    width?: CodegenTypes.Double
    height?: CodegenTypes.Double
    error?: string
}>

export interface NativeProps extends ViewProps {
    source?: CodegenTypes.UnsafeMixed
    placeholder?: CodegenTypes.UnsafeMixed
    objectFit?: CodegenTypes.WithDefault<string, 'cover'>
    objectPositionX?: CodegenTypes.WithDefault<CodegenTypes.Float, 0.5>
    objectPositionXOffset?: CodegenTypes.Float
    objectPositionY?: CodegenTypes.WithDefault<CodegenTypes.Float, 0.5>
    objectPositionYOffset?: CodegenTypes.Float
    tintColor?: ColorValue
    recyclingKey?: string
    loopCount?: CodegenTypes.WithDefault<CodegenTypes.Int32, -1>
    imageRendering?: string
    paused?: boolean
    transitionDuration?: CodegenTypes.Double
    transitionBetweenImages?: boolean
    transitionSkipOnCacheHit?: string
    downsample?: CodegenTypes.WithDefault<boolean, true>
    dynamicRangeLimit?: string
    blurRadius?: CodegenTypes.Float
    autoSize?: CodegenTypes.Int32
    ownWidth?: CodegenTypes.Float
    ownHeight?: CodegenTypes.Float
    handledEvents?: CodegenTypes.Int32
    onFastImageLoadStart?: CodegenTypes.DirectEventHandler<LoadStartEvent>
    onFastImageProgress?: CodegenTypes.DirectEventHandler<ProgressEvent>
    onFastImageLoad?: CodegenTypes.DirectEventHandler<LoadEvent>
    onFastImageError?: CodegenTypes.DirectEventHandler<ErrorEvent>
    onFastImageLoadEnd?: CodegenTypes.DirectEventHandler<LoadEndEvent>
}

const componentName = 'FastImageView'

registerGeneratedViewConfig(componentName, {
    uiViewClassName: componentName,
    validAttributes: {
        source: true,
        placeholder: true,
        objectFit: true,
        objectPositionX: true,
        objectPositionXOffset: true,
        objectPositionY: true,
        objectPositionYOffset: true,
        tintColor: { process: processColor },
        recyclingKey: true,
        loopCount: true,
        imageRendering: true,
        paused: true,
        transitionDuration: true,
        transitionBetweenImages: true,
        transitionSkipOnCacheHit: true,
        downsample: true,
        dynamicRangeLimit: true,
        blurRadius: true,
        autoSize: true,
        ownWidth: true,
        ownHeight: true,
        handledEvents: true,
        onFastImageLoadStart: true,
        onFastImageProgress: true,
        onFastImageLoad: true,
        onFastImageError: true,
        onFastImageLoadEnd: true,
    },
    directEventTypes: {
        topOnFastImageLoadStart: {
            registrationName: 'onFastImageLoadStart',
        },
        topOnFastImageProgress: {
            registrationName: 'onFastImageProgress',
        },
        topOnFastImageLoad: {
            registrationName: 'onFastImageLoad',
        },
        topOnFastImageError: {
            registrationName: 'onFastImageError',
        },
        topOnFastImageLoadEnd: {
            registrationName: 'onFastImageLoadEnd',
        },
    },
})

interface NativeCommands {
    reload: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void
}

export const Commands: NativeCommands = codegenNativeCommands<NativeCommands>({
    supportedCommands: ['reload'],
})

export default componentName as unknown as HostComponent<NativeProps>
