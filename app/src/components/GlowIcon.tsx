// Line icons in the brand blue with a soft glow (same light as the helmet logo).
// Original paths, drawn on a 24×24 grid.

const ICONS = {
  camera: 'M4 8h3l2-3h6l2 3h3v11H4z M12 10.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',
  image: 'M4 5h16v14H4z M4 16l5-5l4 4l3-3l4 4 M15.5 8.5h.01',
  chevron: 'M7 10l5 5l5-5',
  back: 'M19 12H5 M11 6l-6 6l6 6',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 17h2',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20a2 2 0 0 0 4 0',
  window: 'M3 5h18v14H3z M3 9h18 M6 7h.01 M8.5 7h.01',
  screen: 'M3 4h18v12H3z M9 20h6 M12 16v4',
  share: 'M12 15V3 M8 7l4-4l4 4 M5 11v9h14v-9',
  // AI pane: the right-hand panel shown filled when open; the arrow says what a click does.
  paneOpen: 'M3 4h18v16H3z M15 4v16 M7.5 10l2 2l-2 2',
  paneClosed: 'M3 4h18v16H3z M15 4v16 M10 10l-2 2l2 2',
  paperclip: 'M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8',
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z M5.5 11a6.5 6.5 0 0 0 13 0 M12 17.5V21 M9 21h6',
  stop: 'M7 7h10v10H7z',
  flag: 'M5 21V4 M5 4h12l-2.5 4l2.5 4H5',
  scissors: 'M6 6m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M6 18m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M8.1 7.5L20 18 M8.1 16.5L20 6',
} as const

export type IconName = keyof typeof ICONS

export function GlowIcon({
  name,
  size = 16,
  glow = true,
  tone = 'brand',
  className = '',
}: {
  name: IconName
  size?: number
  glow?: boolean
  /** brand blue (default), or red for a live state such as recording. */
  tone?: 'brand' | 'danger'
  className?: string
}) {
  const color = tone === 'danger' ? 'text-danger' : 'text-brand'
  const light = tone === 'danger' ? 'drop-shadow-[0_0_6px_rgba(226,86,79,0.8)]' : 'drop-shadow-[0_0_6px_rgba(91,140,240,0.75)]'
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${color} ${glow ? light : ''} ${className}`}
    >
      <path d={ICONS[name]} />
    </svg>
  )
}
