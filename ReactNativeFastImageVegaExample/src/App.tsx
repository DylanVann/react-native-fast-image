import React, { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import FastImage, {
    type LoadResult,
    type OnLoadEvent,
    type Source,
} from 'react-native-fast-image'

const imageServer = 'http://10.0.2.2:8090'

const primaryImage: Source = {
    uri: `${imageServer}/picsum/1018-600x300.jpg`,
    headers: { Accept: 'image/*' },
    priority: 'high',
    cache: 'immutable',
}

const secondaryImage: Source = {
    uri: `${imageServer}/picsum/1025-200x200.jpg`,
    priority: 'low',
    cache: 'web',
}

const invalidImage: Source = {
    uri: `${imageServer}/picsum/missing.jpg`,
    priority: 'normal',
    cache: 'immutable',
}

const emptyImage: Source = {}

const cacheOnlyImage: Source = {
    ...primaryImage,
    cache: 'cacheOnly',
}

const slowImage: Source = {
    uri: `http://10.0.2.2:8091/picsum/1018-600x300.jpg?delay=500&run=${Date.now()}`,
    headers: { 'x-token': 'fast-image' },
    cache: 'web',
}

const caseNames = [
    'load-events',
    'invalid-source',
    'empty-source',
    'preload-mixed',
    'cache-clear',
    'cache-only',
    'source-change',
    'stale-request',
    'downsample-layout',
    'style-props',
    'source-options',
] as const

type CaseName = (typeof caseNames)[number]
type CaseStatus = 'PENDING' | 'PASS' | 'FAIL'

const initialCases: Record<CaseName, CaseStatus> = {
    'load-events': 'PENDING',
    'invalid-source': 'PENDING',
    'empty-source': 'PENDING',
    'preload-mixed': 'PENDING',
    'cache-clear': 'PENDING',
    'cache-only': 'PENDING',
    'source-change': 'PENDING',
    'stale-request': 'PENDING',
    'downsample-layout': 'PENDING',
    'style-props': 'PENDING',
    'source-options': 'PENDING',
}

function CaseResult({ name, status }: { name: CaseName; status: CaseStatus }) {
    return (
        <Text
            testID={`case-${name}`}
            style={[
                styles.caseText,
                status === 'PASS'
                    ? styles.pass
                    : status === 'FAIL'
                      ? styles.fail
                      : styles.pending,
            ]}
        >
            {name}: {status}
        </Text>
    )
}

export function App() {
    const [cases, setCases] = useState(initialCases)
    const [imagesReady, setImagesReady] = useState(false)
    const [changingSource, setChangingSource] = useState(primaryImage)
    const [replacementSource, setReplacementSource] = useState(slowImage)
    const validEvents = useRef({ start: false, load: false })
    const invalidEvents = useRef({ error: false })
    const emptySourceLoaded = useRef(false)
    const sourceChangeStep = useRef(0)
    const styleLoads = useRef(0)

    const setCase = (name: CaseName, status: CaseStatus) => {
        setCases((current) =>
            current[name] === status ? current : { ...current, [name]: status },
        )
    }

    useEffect(() => {
        let active = true

        const prepare = async () => {
            try {
                let cleared = true
                for (let cycle = 0; cycle < 5; cycle += 1) {
                    const [memory, disk] = await Promise.all([
                        FastImage.clearMemoryCache(),
                        FastImage.clearDiskCache(),
                    ])
                    cleared = cleared && memory.ok && disk.ok
                }
                const cacheState = await FastImage.configureCache()
                cleared = cleared && typeof cacheState === 'object'
                if (!active) return
                setCase('cache-clear', cleared ? 'PASS' : 'FAIL')

                const results = await FastImage.preload([
                    primaryImage,
                    secondaryImage,
                    invalidImage,
                    emptyImage,
                ])
                if (!active) return
                const primary = results[0]
                const secondary = results[1]
                const invalid = results[2]
                const empty = results[3]
                const passed =
                    results.length === 4 &&
                    primary?.ok === true &&
                    primary.uri === primaryImage.uri &&
                    primary.width === 600 &&
                    primary.height === 300 &&
                    secondary?.ok === true &&
                    secondary.uri === secondaryImage.uri &&
                    secondary.width === 200 &&
                    secondary.height === 200 &&
                    invalid?.ok === false &&
                    invalid.uri === invalidImage.uri &&
                    empty?.ok === false &&
                    empty.uri === undefined
                setCase('preload-mixed', passed ? 'PASS' : 'FAIL')
                setImagesReady(true)
            } catch {
                if (!active) return
                setCase('cache-clear', 'FAIL')
                setCase('preload-mixed', 'FAIL')
            }
        }

        void prepare()
        return () => {
            active = false
        }
    }, [])

    useEffect(() => {
        if (!imagesReady) {
            return
        }
        const timer = setTimeout(() => {
            setCase('empty-source', emptySourceLoaded.current ? 'FAIL' : 'PASS')
        }, 1500)
        return () => clearTimeout(timer)
    }, [imagesReady])

    useEffect(() => {
        if (!imagesReady) {
            return
        }
        const timer = setTimeout(() => {
            setReplacementSource(secondaryImage)
        }, 100)
        return () => clearTimeout(timer)
    }, [imagesReady])

    const suiteStatus = useMemo(() => {
        if (caseNames.some((name) => cases[name] === 'FAIL')) {
            return 'FAIL'
        }
        if (caseNames.every((name) => cases[name] === 'PASS')) {
            return 'PASS'
        }
        return 'RUNNING'
    }, [cases])

    const handlePrimaryLoad = (event: OnLoadEvent) => {
        validEvents.current.load =
            event.nativeEvent.width === 600 && event.nativeEvent.height === 300
    }

    const handlePrimaryLoadEnd = (result: LoadResult) => {
        const passed =
            result.ok &&
            result.width === 600 &&
            result.height === 300 &&
            validEvents.current.start &&
            validEvents.current.load
        setCase('load-events', passed ? 'PASS' : 'FAIL')
        setCase('source-options', passed ? 'PASS' : 'FAIL')
    }

    const handleInvalidLoadEnd = (result: LoadResult) => {
        setCase(
            'invalid-source',
            !result.ok && invalidEvents.current.error ? 'PASS' : 'FAIL',
        )
    }

    const handleCacheOnlyLoadEnd = (result: LoadResult) => {
        setCase(
            'cache-only',
            result.ok && result.width === 600 && result.height === 300
                ? 'PASS'
                : 'FAIL',
        )
    }

    const handleSourceChangeLoadEnd = (result: LoadResult) => {
        if (!result.ok) {
            setCase('source-change', 'FAIL')
            return
        }
        if (sourceChangeStep.current === 0) {
            sourceChangeStep.current = 1
            setChangingSource(secondaryImage)
            return
        }
        setCase(
            'source-change',
            result.width === 200 && result.height === 200 ? 'PASS' : 'FAIL',
        )
    }

    const handleReplacementLoadEnd = (result: LoadResult) => {
        setCase(
            'stale-request',
            result.ok && result.width === 200 && result.height === 200
                ? 'PASS'
                : 'FAIL',
        )
    }

    const handleDownsampleLoadEnd = (result: LoadResult) => {
        const preservesAspectRatio =
            result.width !== undefined &&
            result.height !== undefined &&
            Math.abs(result.width / result.height - 2) < 0.1
        const reducedFromSource =
            result.width !== undefined &&
            result.height !== undefined &&
            result.width <= 600 &&
            result.height <= 300 &&
            (result.width < 600 || result.height < 300)
        setCase(
            'downsample-layout',
            result.ok &&
                result.width !== undefined &&
                result.height !== undefined &&
                result.width > 0 &&
                result.height > 0 &&
                preservesAspectRatio &&
                reducedFromSource
                ? 'PASS'
                : 'FAIL',
        )
    }

    const handleStyleLoadEnd = (result: LoadResult) => {
        if (!result.ok) {
            setCase('style-props', 'FAIL')
            return
        }
        styleLoads.current += 1
        if (styleLoads.current === 2) {
            setCase('style-props', 'PASS')
        }
    }

    return (
        <View style={styles.screen} testID="fast-image-regression-screen">
            <View style={styles.header}>
                <Text style={styles.title}>FastImage Vega regression</Text>
                <Text
                    testID="suite-status"
                    style={[
                        styles.suiteStatus,
                        suiteStatus === 'PASS'
                            ? styles.pass
                            : suiteStatus === 'FAIL'
                              ? styles.fail
                              : styles.pending,
                    ]}
                >
                    Suite: {suiteStatus}
                </Text>
            </View>

            <View style={styles.content}>
                <View style={styles.gallery}>
                    <View style={styles.imageRow}>
                        <View style={styles.imageCase}>
                            <Text style={styles.imageLabel}>
                                cover + options
                            </Text>
                            {imagesReady && (
                                <FastImage
                                    testID="fast-image-primary"
                                    style={styles.image}
                                    source={primaryImage}
                                    objectFit="cover"
                                    downsample={false}
                                    onLoadStart={() => {
                                        validEvents.current.start = true
                                    }}
                                    onLoad={handlePrimaryLoad}
                                    onLoadEnd={handlePrimaryLoadEnd}
                                />
                            )}
                        </View>

                        <View style={styles.imageCase}>
                            <Text style={styles.imageLabel}>
                                contain + cacheOnly
                            </Text>
                            {imagesReady && (
                                <FastImage
                                    testID="fast-image-cache-only"
                                    style={[
                                        styles.image,
                                        styles.containBackground,
                                    ]}
                                    source={cacheOnlyImage}
                                    objectFit="contain"
                                    downsample={false}
                                    onLoadEnd={handleCacheOnlyLoadEnd}
                                />
                            )}
                        </View>
                    </View>

                    <View style={styles.imageRow}>
                        <View style={styles.imageCase}>
                            <Text style={styles.imageLabel}>tint</Text>
                            {imagesReady && (
                                <FastImage
                                    testID="fast-image-tint"
                                    style={styles.image}
                                    source={secondaryImage}
                                    objectFit="cover"
                                    tintColor="#0ea5e9"
                                    onLoadEnd={handleStyleLoadEnd}
                                />
                            )}
                        </View>

                        <View style={styles.imageCase}>
                            <Text style={styles.imageLabel}>blur</Text>
                            {imagesReady && (
                                <FastImage
                                    testID="fast-image-blur"
                                    style={styles.image}
                                    source={secondaryImage}
                                    objectFit="cover"
                                    blurRadius={6}
                                    onLoadEnd={handleStyleLoadEnd}
                                />
                            )}
                        </View>
                    </View>
                </View>

                <View style={styles.results}>
                    {caseNames.map((name) => (
                        <CaseResult
                            key={name}
                            name={name}
                            status={cases[name]}
                        />
                    ))}
                </View>
            </View>

            {imagesReady && (
                <>
                    <FastImage
                        testID="fast-image-invalid"
                        style={styles.hiddenImage}
                        source={invalidImage}
                        onError={() => {
                            invalidEvents.current.error = true
                        }}
                        onLoadEnd={handleInvalidLoadEnd}
                    />
                    <FastImage
                        testID="fast-image-empty"
                        style={styles.hiddenImage}
                        source={emptyImage}
                        onLoad={() => {
                            emptySourceLoaded.current = true
                            setCase('empty-source', 'FAIL')
                        }}
                        onError={() => {
                            // An empty source may be rejected or ignored. Both
                            // are safe outcomes; it must never load an image.
                            setCase('empty-source', 'PASS')
                        }}
                        onLoadEnd={(result) => {
                            emptySourceLoaded.current = result.ok
                            setCase('empty-source', result.ok ? 'FAIL' : 'PASS')
                        }}
                    />
                    <FastImage
                        testID="fast-image-source-change"
                        style={styles.hiddenImage}
                        source={changingSource}
                        downsample={false}
                        recyclingKey={
                            changingSource.uri === primaryImage.uri
                                ? 'primary'
                                : 'secondary'
                        }
                        onLoadEnd={handleSourceChangeLoadEnd}
                    />
                    <FastImage
                        testID="fast-image-stale-request"
                        style={styles.hiddenImage}
                        source={replacementSource}
                        downsample={false}
                        onError={() => setCase('stale-request', 'FAIL')}
                        onLoadEnd={handleReplacementLoadEnd}
                    />
                    <FastImage
                        testID="fast-image-downsample"
                        style={styles.downsampleImage}
                        source={primaryImage}
                        objectFit="scale-down"
                        downsample
                        onLoadEnd={handleDownsampleLoadEnd}
                    />
                </>
            )}
        </View>
    )
}

const styles = StyleSheet.create({
    screen: {
        backgroundColor: '#f8fafc',
        flex: 1,
        paddingHorizontal: 72,
        paddingVertical: 48,
    },
    header: {
        alignItems: 'center',
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 32,
    },
    title: {
        color: '#0f172a',
        fontSize: 34,
        fontWeight: '700',
    },
    suiteStatus: {
        fontSize: 26,
        fontWeight: '700',
    },
    content: {
        flex: 1,
        flexDirection: 'row',
        gap: 48,
    },
    gallery: {
        flex: 3,
        gap: 24,
    },
    imageRow: {
        flexDirection: 'row',
        gap: 24,
    },
    imageCase: {
        width: 200,
    },
    imageLabel: {
        color: '#475569',
        fontSize: 18,
        marginBottom: 8,
    },
    image: {
        borderRadius: 14,
        height: 140,
        width: 200,
    },
    containBackground: {
        backgroundColor: '#dbeafe',
    },
    results: {
        backgroundColor: '#ffffff',
        borderColor: '#cbd5e1',
        borderRadius: 18,
        borderWidth: 2,
        flex: 2,
        gap: 15,
        justifyContent: 'center',
        padding: 30,
    },
    caseText: {
        fontSize: 22,
        fontWeight: '600',
    },
    pass: {
        color: '#15803d',
    },
    fail: {
        color: '#b91c1c',
    },
    pending: {
        color: '#a16207',
    },
    hiddenImage: {
        height: 1,
        opacity: 0,
        position: 'absolute',
        width: 1,
    },
    downsampleImage: {
        height: 48,
        opacity: 0,
        position: 'absolute',
        width: 48,
    },
})
