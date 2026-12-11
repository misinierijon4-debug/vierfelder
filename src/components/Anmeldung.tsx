import { useState } from 'react'
import type { FormEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { anmelden } from '../lib/supabase'
import { EASE, EINGANG } from '../lib/motion'
import { useNeustartBlocker } from '../lib/pwaBlocker'

export function Anmeldung() {
  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  useNeustartBlocker(email.length > 0 || passwort.length > 0 || laeuft)
  const reduced = useReducedMotion()

  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    if (laeuft) return
    setLaeuft(true)
    setFehler(await anmelden(email.trim(), passwort))
    setLaeuft(false)
  }

  const eingang = (i: number) => ({
    initial: reduced ? false : { opacity: 0, y: EINGANG.weg },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduced ? 0 : EINGANG.dauer,
      ease: EASE,
      delay: reduced ? 0 : i * EINGANG.versatz,
    },
  })

  return (
    <div className="app-shell flex min-h-[100dvh] items-center">
      <main className="mx-auto w-full max-w-[420px] px-5 pb-12">
        <motion.div {...eingang(0)} className="mb-6">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-0.5" aria-hidden="true">
              <span className="h-4 w-2 rounded-full bg-erijon" />
              <span className="h-4 w-2 rounded-full bg-koray" />
            </span>
            <h1 className="display text-[24px] font-bold lowercase leading-none text-kreide">zweikampf</h1>
          </div>
          <p className="mt-2 text-[13px] text-kreide-60">
            lernen, gym, boxen, lesen. zu zweit, eine woche.
          </p>
        </motion.div>

        <form onSubmit={absenden} className="karte p-5">
          <motion.div {...eingang(1)}>
            <Feld
              id="email"
              label="e-mail"
              type="email"
              autoComplete="username"
              value={email}
              onChange={setEmail}
            />
          </motion.div>

          <motion.div {...eingang(2)} className="mt-4">
            <Feld
              id="passwort"
              label="passwort"
              type="password"
              autoComplete="current-password"
              value={passwort}
              onChange={setPasswort}
            />
          </motion.div>

          <motion.div {...eingang(3)} className="mt-6">
            <motion.button
              type="submit"
              disabled={laeuft || !email || !passwort}
              whileTap={reduced || laeuft ? undefined : { scale: 0.985 }}
              transition={{ duration: 0.09, ease: EASE }}
              className="display h-12 w-full rounded-[10px] bg-kreide text-[15px] font-bold lowercase text-grund transition-opacity duration-150 hover:opacity-92 disabled:opacity-35"
            >
              {laeuft ? 'wird geprüft' : 'anmelden'}
            </motion.button>
          </motion.div>

          <div className="mt-3 flex min-h-5 items-start">
            <AnimatePresence mode="wait" initial={false}>
              {fehler && (
                <motion.p
                  key={fehler}
                  role="alert"
                  initial={reduced ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--erijon)' }}
                >
                  {fehler}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </form>

        <motion.p {...eingang(4)} className="mt-6 text-center text-[12px] text-kreide-52">
          zwei konten, keine registrierung. wenn du keins hast, gibt es keins.
        </motion.p>
      </main>
    </div>
  )
}

function Feld({
  id,
  label,
  type,
  autoComplete,
  value,
  onChange,
}: {
  id: string
  label: string
  type: string
  autoComplete: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="text-[12px] font-medium text-kreide-60">{label}</span>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 h-12 w-full rounded-[10px] border border-linie-hell bg-grund/80 px-3.5 text-[15px] text-kreide outline-none transition-colors duration-150 focus:border-erijon"
      />
    </label>
  )
}
