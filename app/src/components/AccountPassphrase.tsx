// Account settings: the one passphrase for all workspaces. It's the recovery
// key — it opens any workspace on a new computer. Workspaces never ask for it.

import { useState } from 'react'
import { accountHasPassphrase, setAccountPassphrase } from '../lib/vaultKeys.ts'

const MIN = 10 // meaningful characters (spaces don't count): it can be attacked offline

export function AccountPassphrase() {
  const [hasPass, setHasPass] = useState(accountHasPassphrase)
  const [open, setOpen] = useState(false)
  const [pass, setPass] = useState('')
  const [again, setAgain] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (pass.replace(/\s/g, '').length < MIN) return setMsg({ ok: false, text: `Use at least ${MIN} characters, not counting spaces.` })
    if (pass !== again) return setMsg({ ok: false, text: 'The two passphrases don’t match.' })
    setBusy(true)
    try {
      await setAccountPassphrase(pass)
      setHasPass(true)
      setOpen(false)
      setPass('')
      setAgain('')
      setMsg({ ok: true, text: 'Saved. Write it down — we never see it and it can’t be reset.' })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  const field =
    'w-full rounded-md border border-edge bg-void px-3 py-2 text-sm text-suit placeholder:text-faint focus:border-brand-edge focus:outline-none'
  return (
    <section className="rounded-lg border border-edge p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">Account</h3>
      <p className="mt-1 text-xs text-suit">
        Passphrase: <span className={hasPass ? 'text-brand' : 'text-danger'}>{hasPass ? 'set' : 'not set'}</span>
      </p>
      <p className="mt-1 text-xs text-faint">
        One passphrase for all your workspaces. You only need it to open them on another computer.
      </p>
      {!open ? (
        <button onClick={() => (setOpen(true), setMsg(null))} className="mt-2 rounded-md border border-edge px-3 py-1.5 text-xs text-suit hover:bg-white/5">
          {hasPass ? 'Change passphrase' : 'Set passphrase'}
        </button>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          <input type="password" autoComplete="new-password" placeholder="New passphrase" value={pass} onChange={(e) => setPass(e.target.value)} className={field} />
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Repeat it"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !busy && void save()}
            className={field}
          />
          <div className="flex gap-2">
            <button onClick={() => void save()} disabled={busy || !pass} className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-void disabled:opacity-50">
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button onClick={() => (setOpen(false), setPass(''), setAgain(''), setMsg(null))} className="px-2 text-xs text-faint hover:text-suit">
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && <p className={`mt-2 text-xs ${msg.ok ? 'text-brand' : 'text-danger'}`}>{msg.text}</p>}
    </section>
  )
}
