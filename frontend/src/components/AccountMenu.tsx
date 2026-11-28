import { useState } from 'react'
import { ContextMenu } from './ContextMenu'

interface AccountMenuProps {
  email: string
  busy: boolean
  onLogout: () => void
}

/** The account button in the title bar; logging out lives in its menu. */
export function AccountMenu({ email, busy, onLogout }: AccountMenuProps) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  return (
    <>
      <button
        type="button"
        className="account-button"
        title={email}
        aria-label={`Account: ${email}`}
        aria-haspopup="menu"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          setMenu({ x: rect.right - 200, y: rect.bottom + 4 })
        }}
      >
        <span className="account-avatar" aria-hidden="true">
          {email.slice(0, 1).toUpperCase()}
        </span>
      </button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: email, disabled: true, onSelect: () => {} },
            { separator: true },
            { label: busy ? 'Logging out…' : 'Log Out', disabled: busy, onSelect: onLogout },
          ]}
        />
      )}
    </>
  )
}
