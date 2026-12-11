// Writes the docs generated from the doc comments in src/: the README's props
// sections (between its api:props and api:background-props markers), and the
// website's pages: the README
// as the main page and each docs/*.md as a page of its own. Checks that links to
// the README's headings still exist. With --check, fails if the README is out of
// date instead of writing it. With --dev (the dev server), links to drafts go
// to their pages.
import {
    copyFileSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs'
import { posix } from 'node:path'
import GithubSlugger, { slug } from 'github-slugger'
import { Application, normalizePath, type JSONOutput as J } from 'typedoc'
import { withCharts } from './charts.mts'

const root = new URL('../../', import.meta.url).pathname
const app = await Application.bootstrap({
    entryPoints: [`${root}src/index.tsx`],
    tsconfig: `${root}tsconfig.build.json`,
    blockTags: ['@default', '@deprecated', '@example', '@platform', '@see'],
    logLevel: 'Error',
})
const project = await app.convert()
if (!project) process.exit(1)
const json = app.serializer.projectToObject(project, normalizePath(root))
const byName = new Map(json.children!.map((c) => [c.name, c]))

// The platforms a prop or method works on, from its @platform tags (e.g.
// `@platform ios 17+`). Every prop and method lists them, so a platform added
// here isn't claimed for one that wasn't checked on it.
const PLATFORMS: Record<string, string> = {
    android: 'Android',
    ios: 'iOS',
    tvos: 'tvOS',
    web: 'Web',
}
const platformsOf = (r: J.Reflection) =>
    tags(r, '@platform').map((t) => {
        const [platform, ...version] = partsToMarkdown(t.content).split(' ')
        return { platform, version: version.join(' ') }
    })
type Platforms = ReturnType<typeof platformsOf>
const platformName = ({ platform, version }: Platforms[number]) =>
    [PLATFORMS[platform] ?? platform, version].filter(Boolean).join(' ')

// The props and methods without platforms, or with unknown ones, reported
// once the docs are generated.
const platformErrors = new Set<string>()
const checkPlatforms = (name: string, platforms: Platforms) => {
    if (!platforms.length) platformErrors.add(`${name} has no @platform tags`)
    for (const { platform } of platforms)
        if (!PLATFORMS[platform])
            platformErrors.add(`${name}: unknown platform ${platform}`)
}

// A prop's or method's heading and platforms: on the website a badge for each
// platform, in a row with the heading (as expo-image's docs show them), and in
// the README a list under it (see platformList). The heading stays markdown, so
// it gets its anchor and is in the table of contents.
const platformBadges = (platforms: Platforms) =>
    `<div class="api-platforms">${platforms
        .map(
            (p) =>
                `<span class="api-badge" data-platform="${p.platform}">${platformName(p)}</span>`,
        )
        .join('')}</div>`
const withPlatforms = (heading: string, platforms: Platforms, site: boolean) =>
    site
        ? `<div class="api-heading">\n\n${heading}\n\n${platformBadges(platforms)}\n\n</div>`
        : heading
const platformList = (platforms: Platforms) =>
    `**Platforms:** ${platforms.map(platformName).join(', ')}`

// By where they're declared: line, then column (an object type's fields can
// share a line).
const bySource = (a: J.DeclarationReflection, b: J.DeclarationReflection) =>
    (a.sources?.[0]?.line ?? 0) - (b.sources?.[0]?.line ?? 0) ||
    (a.sources?.[0]?.character ?? 0) - (b.sources?.[0]?.character ?? 0)

// Types the docs show as another: a view's source is a Source (React Native's
// cache values, which it also takes, aren't documented).
const SHOWN_AS: Record<string, string> = { ViewSource: 'Source' }
const shownAs = (text: string) =>
    text.replace(/\w+/g, (name) => SHOWN_AS[name] ?? name)

function typeToString(t: J.SomeType | undefined): string {
    if (!t) return 'unknown'
    switch (t.type) {
        case 'intrinsic':
            return t.name
        case 'literal':
            return typeof t.value === 'string'
                ? `'${t.value}'`
                : String(t.value)
        case 'reference':
            return (
                shownAs(t.name) +
                (t.typeArguments
                    ? `<${t.typeArguments.map(typeToString).join(', ')}>`
                    : '')
            )
        case 'array':
            // TypeDoc gives some unions as an unknown type with their text.
            return t.elementType.type === 'union' ||
                (t.elementType.type === 'unknown' &&
                    t.elementType.name.includes(' | '))
                ? `(${typeToString(t.elementType)})[]`
                : `${typeToString(t.elementType)}[]`
        case 'union':
            return t.types.map(typeToString).join(' | ')
        case 'templateLiteral':
            return `\`${t.head}${t.tail.map(([u, text]) => `\${${typeToString(u)}}${text}`).join('')}\``
        case 'intersection':
            return t.types
                .map((u) =>
                    u.type === 'union'
                        ? `(${typeToString(u)})`
                        : typeToString(u),
                )
                .join(' & ')
        case 'reflection': {
            const sig = t.declaration.signatures?.[0]
            if (sig) return signatureToString(sig)
            // In source order (TypeDoc sorts them by name).
            const props = (t.declaration.children ?? [])
                .toSorted(bySource)
                .map(
                    (c) =>
                        `${c.name}${c.flags.isOptional ? '?' : ''}: ${typeToString(c.type)}`,
                )
            for (const i of t.declaration.indexSignatures ?? [])
                props.push(
                    `[${i.parameters![0].name}: ${typeToString(i.parameters![0].type)}]: ${typeToString(i.type)}`,
                )
            return `{ ${props.join('; ')} }`
        }
        case 'unknown':
            return shownAs(t.name)
        default:
            return 'unknown'
    }
}

function signatureToString(sig: J.SignatureReflection) {
    const params = (sig.parameters ?? []).map(
        (p) =>
            `${p.name}${p.flags.isOptional ? '?' : ''}: ${typeToString(p.type)}`,
    )
    return `(${params.join(', ')}) => ${typeToString(sig.type)}`
}

// A comment's text as markdown, without the comment's line breaks within
// paragraphs and list items.
function partsToMarkdown(parts: J.CommentDisplayPart[] | undefined) {
    return (parts ?? [])
        .map((p) => {
            if (p.kind === 'code') return p.text
            if (p.kind === 'inline-tag') return `\`${p.text}\``
            return p.text.replace(
                /(?<!\n)\n(?!\n|\s*(?:[-*] |\d+\. |\||#))\s*/g,
                ' ',
            )
        })
        .join('')
        .trim()
}

const tags = (r: J.Reflection, tag: string) =>
    r.comment?.blockTags?.filter((t) => t.tag === tag) ?? []

interface Member {
    name: string
    optional: boolean
    type: string
    platforms: Platforms
    default?: string
    body: string
}

// An interface's or type's own members, with their docs, in source order: only
// those with docs, unless all.
function members(name: string, prefix = '', all = false): Member[] {
    const node = byName.get(name)
    const children =
        node?.children ??
        (node?.type?.type === 'reflection'
            ? node.type.declaration.children
            : undefined) ??
        []
    return (
        children
            // FastImage's own, not those it takes from React Native's View.
            .filter(
                (c) =>
                    !c.inheritedFrom &&
                    (all || c.comment || c.signatures?.[0]?.comment),
            )
            .sort(bySource)
            .map((c) => {
                const sig = c.signatures?.[0]
                const r = sig?.comment ? sig : c
                const type = sig ? signatureToString(sig) : typeToString(c.type)
                const optional = c.flags.isOptional ?? false
                const def = tags(r, '@default')[0]
                return {
                    name: prefix + c.name,
                    optional,
                    type,
                    platforms: platformsOf(r),
                    // TypeDoc wraps a plain @default value in a code block.
                    default:
                        def &&
                        partsToMarkdown(def.content).replace(
                            /^```\w*\n([\s\S]*)\n```$/,
                            '$1',
                        ),
                    body: [
                        ...tags(r, '@deprecated').map(
                            (t) =>
                                `**Deprecated:** ${partsToMarkdown(t.content)}`,
                        ),
                        partsToMarkdown(r.comment?.summary),
                        ...tags(r, '@example').map((t) =>
                            partsToMarkdown(t.content),
                        ),
                    ]
                        .filter(Boolean)
                        .join('\n\n'),
                }
            })
    )
}

// FastImage's props, with the source's options (source.uri etc.) after source,
// a heading level below it. Both under Components → FastImage in the README.
const props = members('FastImageProps').flatMap((m) =>
    m.name === 'source' ? [m, ...members('Source', 'source.')] : [m],
)

// With double backticks around a type with backticks (a template literal).
const code = (s: string) => (s.includes('`') ? `\`\` ${s} \`\`` : `\`${s}\``)
const html = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

// On the website, a type as code, highlighted like the code blocks (see
// api.css): value types, literals, numbers, strings and type names.
const PRIMITIVES = new Set(['any', 'boolean', 'number', 'string', 'void'])
const LITERALS = new Set(['true', 'false', 'null', 'undefined'])
function typeCode(type: string) {
    const highlighted = type.replace(
        /'[^']*'|\b\d[\d.]*\b|\b[A-Za-z_]\w*\b|[^'\w]+/g,
        (token) => {
            const kind = token.startsWith("'")
                ? 's'
                : /^\d/.test(token)
                  ? 'n'
                  : PRIMITIVES.has(token)
                    ? 'k'
                    : LITERALS.has(token)
                      ? 'l'
                      : /^[A-Z]/.test(token)
                        ? 't'
                        : undefined
            return kind
                ? `<span class="tk-${kind}">${html(token)}</span>`
                : html(token)
        },
    )
    return `<code class="api-type">${highlighted}</code>`
}
// A heading per prop, the same in the README and on the website so links work
// on both (and don't change with the prop's type), with its platforms, and its
// type and default under it: in the README as markdown, on the website styled.
// A divider before each, the first too, after the component's description.
function propsSection(ms: Member[], site: boolean) {
    return ms
        .map((m) => {
            checkPlatforms(m.name, m.platforms)
            const meta = site
                ? [
                      m.optional ? 'Optional' : 'Required',
                      `Type: ${typeCode(m.type)}`,
                      m.default && `Default: ${typeCode(m.default)}`,
                  ]
                : [
                      platformList(m.platforms),
                      `**Type:** ${code(m.type)}`,
                      m.default && `**Default:** ${code(m.default)}`,
                  ]
            const line = meta.filter(Boolean).join(' · ')
            return [
                withPlatforms(
                    `${m.name.includes('.') ? '#####' : '####'} ${code(m.name)}`,
                    m.platforms,
                    site,
                ),
                site ? `<div class="api-meta">${line}</div>` : line,
                m.body,
            ].join('\n\n')
        })
        .map((section) => `---\n\n${section}`)
        .join('\n\n')
}

// Members as a list, each with its type, default and docs (indented to stay in
// its item when they're several paragraphs): in the README as markdown, on the
// website highlighted.
const fieldList = (ms: Member[], site: boolean) =>
    ms
        .map((m) => {
            const typed = site ? typeCode : code
            const type = [
                typed(m.type),
                m.default && `default ${typed(m.default)}`,
            ].filter(Boolean)
            const body = m.body.replace(/\n(?=.)/g, '\n    ')
            return `- ${code(m.name + (m.optional ? '?' : ''))} (${type.join(', ')})${body ? `: ${body}` : ''}`
        })
        .join('\n')

// FastImageBackground's own props: the rest are FastImage's.
const backgroundProps = members('FastImageBackgroundProps')

// FastImage's methods' signatures and platforms, by name.
const methods = new Map(
    (byName.get('FastImageStaticProperties')?.children ?? []).flatMap((c) => {
        const sig =
            c.type?.type === 'reflection'
                ? c.type.declaration.signatures?.[0]
                : undefined
        return sig
            ? [[c.name, { sig, platforms: platformsOf(c) }] as const]
            : []
    }),
)

// Each method's heading (its name and parameters' names) with its platforms,
// and under it its parameters' and result's types, like a prop's: in the README as
// markdown, on the website styled. The rest of a method's docs are written in
// the README.
function withMethods(markdown: string, site: boolean) {
    return markdown.replace(
        /^### `(\w+)\(.*\)`\n\n(?:(?:\*\*Platforms:\*\*|\*\*Parameters:\*\*|\*\*Returns:\*\*|<div class="api-meta">Returns:|<div class="api-meta">Parameters:).*\n\n)?/gm,
        (all, name: string) => {
            const method = methods.get(name)
            if (!method) return all
            const { sig, platforms } = method
            checkPlatforms(`${name}()`, platforms)
            const params = sig.parameters ?? []
            const typed = params.map(
                (p) =>
                    `${p.name}${p.flags.isOptional ? '?' : ''}: ${typeToString(p.type)}`,
            )
            const returns = typeToString(sig.type)
            const meta = site
                ? [
                      typed.length &&
                          `Parameters: ${typed.map(typeCode).join(', ')}`,
                      `Returns: ${typeCode(returns)}`,
                  ]
                : [
                      platformList(platforms),
                      typed.length &&
                          `**Parameters:** ${typed.map(code).join(', ')}`,
                      `**Returns:** ${code(returns)}`,
                  ]
            const line = meta.filter(Boolean).join(' · ')
            return [
                withPlatforms(
                    `### ${code(`${name}(${params.map((p) => p.name).join(', ')})`)}`,
                    platforms,
                    site,
                ),
                site ? `<div class="api-meta">${line}</div>` : line,
                '',
            ].join('\n\n')
        },
    )
}

// The exported types the props and methods use, and the types those use, for
// the Types section. Except those documented elsewhere: FastImageProps are
// the props, Source's options are the source prop's, ImageStyle is React
// Native's style props, and FastImageRef is under ref.reload() (written by
// hand).
const DOCUMENTED_ELSEWHERE = new Set([
    'FastImageProps',
    'Source',
    'ImageStyle',
    'FastImageRef',
])
const typeNames = new Set<string>()
function collectTypes(t: J.SomeType | undefined) {
    if (!t) return
    switch (t.type) {
        case 'reference': {
            t.typeArguments?.forEach(collectTypes)
            const node = byName.get(t.name)
            if (
                !node ||
                DOCUMENTED_ELSEWHERE.has(t.name) ||
                typeNames.has(t.name)
            )
                return
            typeNames.add(t.name)
            node.children?.forEach((c) => collectTypes(c.type))
            return collectTypes(node.type)
        }
        case 'union':
        case 'intersection':
            return t.types.forEach(collectTypes)
        case 'array':
            return collectTypes(t.elementType)
        case 'reflection':
            for (const sig of t.declaration.signatures ?? []) {
                sig.parameters?.forEach((p) => collectTypes(p.type))
                collectTypes(sig.type)
            }
            t.declaration.children?.forEach((c) => collectTypes(c.type))
    }
}
for (const name of ['FastImageProps', 'Source', 'FastImageBackgroundProps'])
    byName
        .get(name)
        ?.children?.filter((c) => !c.inheritedFrom)
        .forEach((c) => {
            collectTypes(c.type)
            // Props declared as methods, e.g. onLoad(event: OnLoadEvent).
            for (const sig of c.signatures ?? [])
                sig.parameters?.forEach((p) => collectTypes(p.type))
        })
for (const { sig } of methods.values()) {
    sig.parameters?.forEach((p) => collectTypes(p.type))
    collectTypes(sig.type)
}

// A heading per type, in alphabetical order, and under it its docs and either
// its fields (an object type) or its type (e.g. a union of values).
function typesSection(site: boolean) {
    return [...typeNames]
        .sort()
        .map((name) => {
            const node = byName.get(name)!
            const fields = members(name, '', true)
            const type = typeToString(node.type)
            const meta =
                !fields.length &&
                (site
                    ? `<div class="api-meta">Type: ${typeCode(type)}</div>`
                    : `**Type:** ${code(type)}`)
            return [
                `### ${code(name)}`,
                meta,
                partsToMarkdown(node.comment?.summary),
                fields.length && fieldList(fields, site),
            ]
                .filter(Boolean)
                .join('\n\n')
        })
        .join('\n\n---\n\n')
}

// On the website, the type names in the generated types (props', methods',
// types' and fields') link to their docs: in the Types section, or Source to
// the source prop. The anchors are as GitHub and Astro make them, numbered when
// headings repeat.
function withTypeLinks(markdown: string) {
    const slugger = new GithubSlugger()
    const anchors = new Map<string, string>()
    let inTypes = false
    for (const [, level, text] of markdown
        .replace(/```[\s\S]*?```/g, '')
        .matchAll(/^(#{1,6}) (.*)$/gm)) {
        const plain = text.replace(/`/g, '')
        const anchor = slugger.slug(plain)
        if (level === '##') inTypes = plain === 'Types'
        else if (inTypes && typeNames.has(plain)) anchors.set(plain, anchor)
        else if (plain === 'source' && !anchors.has('Source'))
            anchors.set('Source', anchor)
    }
    const names = new RegExp(`\\b(${[...anchors.keys()].join('|')})\\b`, 'g')
    return markdown.replace(/<code class="api-type">.*?<\/code>/g, (type) =>
        type.replace(names, (n) => `<a href="#${anchors.get(n)}">${n}</a>`),
    )
}

const readme = readFileSync(`${root}README.md`, 'utf8')
// The README with each marked section replaced.
const withGenerated = (sections: Record<string, string>) =>
    Object.entries(sections).reduce((markdown, [name, generated]) => {
        const start = `<!-- api:${name} start (generated from src/ by website/scripts/generate.mts) -->`
        const end = `<!-- api:${name} end -->`
        const [before, rest] = markdown.split(start)
        if (rest === undefined) throw new Error(`README.md has no ${start}`)
        return `${before}${start}\n\n${generated}\n\n${rest.slice(rest.indexOf(end))}`
    }, readme)
// The README with its generated API docs, as the README or the website shows
// them.
const withApi = (site: boolean) =>
    withMethods(
        withGenerated({
            props: propsSection(props, site),
            'background-props': propsSection(backgroundProps, site),
            types: typesSection(site),
        }),
        site,
    )
const updatedReadme = withApi(false)
if (platformErrors.size) {
    console.error([...platformErrors].join('\n'))
    process.exit(1)
}
// The icons in the README's formats table: Phosphor's filled CheckCircle and
// XCircle, green and red.
const icon = (name: string, color: string) =>
    `<!-- Generated by website/scripts/generate.mts from @phosphor-icons/core. -->\n` +
    readFileSync(
        `${root}website/node_modules/@phosphor-icons/core/assets/fill/${name}-fill.svg`,
        'utf8',
    ).replace('fill="currentColor"', `width="20" height="20" fill="${color}"`)
const generated = {
    'README.md': updatedReadme,
    'docs/assets/yes.svg': icon('check-circle', '#16a34a'),
    'docs/assets/no.svg': icon('x-circle', '#dc2626'),
}
for (const [file, content] of Object.entries(generated)) {
    if (!process.argv.includes('--check'))
        writeFileSync(`${root}${file}`, content)
    else if (readFileSync(`${root}${file}`, 'utf8') !== content) {
        console.error(
            `${file} is out of date: run \`bun run generate\` in website/`,
        )
        process.exit(1)
    }
}

// A doc's YAML frontmatter, which its page doesn't keep (pages get their own,
// below). A doc with `draft: true` in it is a draft, and so is its page:
// Starlight shows a draft with the dev server and leaves it out of the build
// (the sidebar and the search too).
const FRONTMATTER = /^---\n([\s\S]*?)\n---\n+/
const isDraft = (file: string) =>
    /^draft: *true *$/m.test(
        readFileSync(`${root}${file}`, 'utf8').match(FRONTMATTER)?.[1] ?? '',
    )

const docs = readdirSync(`${root}docs`)
    .filter((f) => f.endsWith('.md'))
    .map((f) => `docs/${f}`)
const drafts = new Set(docs.filter(isDraft))
const sources = new Map([
    ['README.md', updatedReadme],
    ...docs.map(
        (f) =>
            [
                f,
                readFileSync(`${root}${f}`, 'utf8').replace(FRONTMATTER, ''),
            ] as const,
    ),
])

// Each page's anchors, as GitHub (and the website) make them.
const anchors = new Map(
    [...sources].map(([file, markdown]) => [
        file,
        new Set(
            [
                ...markdown
                    .replace(/```[\s\S]*?```/g, '')
                    .matchAll(/^#{1,6} (.*)$/gm),
            ].map((h) => slug(h[1].replace(/`/g, ''))),
        ),
    ]),
)

// The website's pages: the README, the benchmarks, comparisons and development
// docs beside it, and the guides, each doc's page named after its title (the files keep
// their names, which links elsewhere point to).
const TOP_LEVEL = [
    'docs/benchmarks.md',
    'docs/comparisons.md',
    'docs/development.md',
]
const titleOf = (file: string) =>
    sources.get(file)!.match(/^# (.*)$/m)?.[1] ?? file
const pageOf = (file: string) =>
    file === 'README.md'
        ? ''
        : sources.has(file)
          ? `${TOP_LEVEL.includes(file) ? '' : 'guides/'}${slug(titleOf(file))}`
          : undefined

// Links between the README and docs/ go to their pages on the website (and are
// checked), links to other files in the repo to GitHub. `file` is the page's
// path in the repo.
function rewriteLinks(markdown: string, file: string) {
    // Relative, so they work under the website's base path.
    const toRoot =
        '../'.repeat(pageOf(file)!.split('/').filter(Boolean).length) || './'
    return markdown.replace(
        // Links, and link definitions (not footnotes, [^name]: ...).
        /(\]\(|^\[(?!\^)[^\]]+\]: )([^)\s#]*)(#[^)\s]*)?/gm,
        (all, start, target, anchor = '') => {
            if (/^[a-z]+:/.test(target)) return all
            const resolved = target
                ? posix.normalize(posix.join(posix.dirname(file), target))
                : file
            if (
                anchor &&
                anchors.has(resolved) &&
                !anchors.get(resolved)!.has(anchor.slice(1))
            )
                console.warn(`${file}: no heading in ${resolved} for ${anchor}`)
            if (!target) return all
            // Images and videos in the repo (e.g. the README's icons) are copied
            // to the website's public/.
            if (/\.(svg|png|gif|jpe?g|webp|mp4)$/.test(resolved)) {
                const copy = `${root}website/public/${resolved}`
                mkdirSync(posix.dirname(copy), { recursive: true })
                copyFileSync(`${root}${resolved}`, copy)
                return `${start}${toRoot}${resolved}${anchor}`
            }
            const page = pageOf(resolved)
            // Markdown files in docs/ that aren't pages (docs/issues/, the issues
            // found in other image libraries) are copied to the website's
            // public/ as plain Markdown, with their links to GitHub.
            if (page === undefined && /^docs\/.*\.md$/.test(resolved)) {
                const copy = `${root}website/public/${resolved}`
                mkdirSync(posix.dirname(copy), { recursive: true })
                writeFileSync(
                    copy,
                    withGitHubLinks(
                        readFileSync(`${root}${resolved}`, 'utf8'),
                        resolved,
                    ),
                )
                return `${start}${toRoot}${resolved}${anchor}`
            }
            // A draft has no page in the build, so links to it go to GitHub
            // too, except with the dev server.
            if (page === undefined || (drafts.has(resolved) && !dev))
                return `${start}${GITHUB}${resolved}${anchor}`
            return `${start}${toRoot}${page ? `${page}/` : ''}${anchor}`
        },
    )
}

const GITHUB = 'https://github.com/DylanVann/react-native-fast-image/blob/main/'
const dev = process.argv.includes('--dev')

// A Markdown file's relative links, made absolute links to GitHub. `file` is
// its path in the repo.
const withGitHubLinks = (markdown: string, file: string) =>
    markdown.replace(
        /(\]\(|^\[(?!\^)[^\]]+\]: )([^)\s#]*)(#[^)\s]*)?/gm,
        (all, start, target, anchor = '') =>
            !target || /^[a-z]+:/.test(target)
                ? all
                : `${start}${GITHUB}${posix.normalize(posix.join(posix.dirname(file), target))}${anchor}`,
    )

const out = `${root}website/src/content/docs`
rmSync(out, { recursive: true, force: true })
rmSync(`${root}website/public/docs`, { recursive: true, force: true })
const write = (page: string, content: string) => {
    const path = `${out}/${page || 'index'}.md`
    mkdirSync(posix.dirname(path), { recursive: true })
    writeFileSync(path, content)
}
const frontmatter = (fields: Record<string, unknown>) =>
    `---\n${Object.entries(fields)
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
        .join('\n')}\n---\n\n`

// The main page: the README, with the API docs as the website shows them,
// without its title (the page's title is shown instead) or its docs badge
// (a link to the website).
const { description } = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))
const readmePage = withTypeLinks(
    withApi(true)
        .replace(/^# .*\n+/m, '')
        .replace(/^\[!\[Docs\]\[docs-badge\]\]\[docs\]\n/m, ''),
)
write(
    '',
    frontmatter({
        title: 'React Native Fast Image',
        description,
        // The site's name alone, not "React Native Fast Image | React Native
        // Fast Image".
        head: [{ tag: 'title', content: 'React Native Fast Image' }],
    }) + rewriteLinks(readmePage, 'README.md'),
)

// A link to a video on a line of its own (on GitHub, it opens the video) is
// the video on the website: playing silently in a loop like a GIF, with the
// link's text as its caption, and its size from the file so the page doesn't
// move when it loads.
function withVideos(markdown: string) {
    return markdown.replace(
        /^\[([^\]]+)\]\(((?:\.\.?\/)*([^)]+\.mp4))\)$/gm,
        (_, caption: string, src: string, file: string) => {
            const { width, height } = videoSize(`${root}website/public/${file}`)
            return (
                `<figure class="video not-content">` +
                `<video src="${src}" width="${width}" height="${height}" autoplay muted loop playsinline preload="metadata" aria-label="${caption.replace(/"/g, '&quot;')}"></video>` +
                `<figcaption>${caption}</figcaption></figure>`
            )
        },
    )
}

// An MP4's display size, from its video track's header (tkhd: 16.16 fixed
// point width and height at its end).
function videoSize(path: string) {
    const data = readFileSync(path)
    for (
        let i = data.indexOf('tkhd');
        i >= 0;
        i = data.indexOf('tkhd', i + 4)
    ) {
        const end = i - 4 + data.readUInt32BE(i - 4)
        const width = data.readUInt32BE(end - 8) >>> 16
        const height = data.readUInt32BE(end - 4) >>> 16
        if (width && height) return { width, height }
    }
    throw new Error(`No video track in ${path}`)
}

// A page per doc, titled with its first heading.
for (const file of docs) {
    const markdown = sources.get(file)!
    write(
        pageOf(file)!,
        frontmatter({
            title: titleOf(file),
            ...(drafts.has(file) && { draft: true }),
        }) +
            withVideos(
                rewriteLinks(
                    withCharts(markdown.replace(/^# .*\n+/m, '')),
                    file,
                ),
            ),
    )
}
