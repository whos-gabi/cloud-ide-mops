import type { ReactNode } from 'react'

// Iconițe mici, desenate inline, care moștenesc culoarea textului (currentColor).

interface IconProps {
  className?: string
}

function Icon({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export function ChevronIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M6 4l4 4-4 4" />
    </Icon>
  )
}

export function FolderIcon({ className, open = false }: IconProps & { open?: boolean }) {
  return (
    <Icon className={className}>
      {open ? (
        <path d="M1.75 12.5V4.25c0-.55.45-1 1-1h3.1l1.5 1.5h4.9c.55 0 1 .45 1 1v1.1M1.75 12.5l1.6-4.6c.14-.4.52-.65.94-.65h9.46c.69 0 1.17.68.94 1.33l-1.38 3.92H1.75z" />
      ) : (
        <path d="M1.75 4.25c0-.55.45-1 1-1h3.1l1.5 1.5h5.9c.55 0 1 .45 1 1v6.5c0 .55-.45 1-1 1H2.75c-.55 0-1-.45-1-1v-8z" />
      )}
    </Icon>
  )
}

export function FileIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M9.25 1.75H4.5c-.55 0-1 .45-1 1v10.5c0 .55.45 1 1 1h7c.55 0 1-.45 1-1V5l-3.25-3.25z" />
      <path d="M9.25 1.75V5h3.25" />
    </Icon>
  )
}

export function FilePlusIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M8.5 14.25h-4c-.55 0-1-.45-1-1V2.75c0-.55.45-1 1-1h4.75L12.5 5v3" />
      <path d="M9.25 1.75V5h3.25" />
      <path d="M12.25 10.25v4M10.25 12.25h4" />
    </Icon>
  )
}

export function FolderPlusIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M8 12.75H2.75c-.55 0-1-.45-1-1v-7.5c0-.55.45-1 1-1h3.1l1.5 1.5h5.9c.55 0 1 .45 1 1V8" />
      <path d="M12.25 9.75v4M10.25 11.75h4" />
    </Icon>
  )
}

export function TrashIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M2.5 4.25h11M6.25 4.25V2.75c0-.55.45-1 1-1h1.5c.55 0 1 .45 1 1v1.5" />
      <path d="M3.75 4.25l.6 8.6c.04.53.48.9 1 .9h5.3c.52 0 .96-.37 1-.9l.6-8.6M6.75 7v4.25M9.25 7v4.25" />
    </Icon>
  )
}

export function LinkIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M6.75 9.25a2.5 2.5 0 0 0 3.54 0l2-2a2.5 2.5 0 0 0-3.54-3.54l-.75.75" />
      <path d="M9.25 6.75a2.5 2.5 0 0 0-3.54 0l-2 2a2.5 2.5 0 0 0 3.54 3.54l.75-.75" />
    </Icon>
  )
}

export function PencilIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M10.75 2.75l2.5 2.5-7.5 7.5-3.25.75.75-3.25 7.5-7.5zM9.5 4l2.5 2.5" />
    </Icon>
  )
}

export function RefreshIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M13.25 8a5.25 5.25 0 1 1-1.54-3.71M13.25 2.75v2.5h-2.5" />
    </Icon>
  )
}

export function CollapseAllIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M5 2.75h8.25v8.25M2.75 5h8.25v8.25H2.75zM5 9.125h3.75" />
    </Icon>
  )
}

export function FilesIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M9.75 1.75H5.5c-.55 0-1 .45-1 1v8.5c0 .55.45 1 1 1h6.25c.55 0 1-.45 1-1V4.75l-3-3z" />
      <path d="M9.75 1.75v3h3M2.75 4.75v8.5c0 .55.45 1 1 1h6" />
    </Icon>
  )
}

export function TerminalIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="m3 4 4 4-4 4M9 12h4" />
    </Icon>
  )
}

export function PlayIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="m5 3.5 7 4.5-7 4.5v-9z" />
    </Icon>
  )
}

export function ArrowLeftIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M13 8H3M7 4L3 8l4 4" />
    </Icon>
  )
}

export function UserIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <circle cx="8" cy="5.5" r="2.75" />
      <path d="M2.75 14c.5-2.6 2.6-4.25 5.25-4.25s4.75 1.65 5.25 4.25" />
    </Icon>
  )
}

export function ServerIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <rect x="2.25" y="2.5" width="11.5" height="4.5" rx="1" />
      <rect x="2.25" y="9" width="11.5" height="4.5" rx="1" />
      <path d="M4.75 4.75h.01M4.75 11.25h.01" />
    </Icon>
  )
}

export function CloseIcon({ className }: IconProps) {
  return (
    <Icon className={className}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </Icon>
  )
}
