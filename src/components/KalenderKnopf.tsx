type Props = {
  /** was der knopf oeffnet — steht so auch in der vorlesehilfe */
  label: string
  onOeffnen: () => void
}

/**
 * der weg in die historie, in derselben sprache wie der rest der oberflaeche:
 * ein feld mit dem radius der knoepfe, linie und flaeche — wie die schritte
 * und die marke daneben.
 *
 * sichtbar bleibt er klein (32px), damit er die kopfzeile nicht streckt; die
 * trefferflaeche waechst ueber ein unsichtbares polster auf die vollen 44px.
 */
export function KalenderKnopf({ label, onOeffnen }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onOeffnen}
      className="relative flex size-8 shrink-0 items-center justify-center rounded-[10px] border border-linie-hell/70 bg-flaeche-hoch text-kreide-60 transition-colors duration-150 hover:border-kontroll-rand hover:bg-flaeche-hell hover:text-kreide"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
        <path d="M8 3.5V6.5M16 3.5V6.5M3.5 10h17" />
      </svg>
      <span aria-hidden="true" className="absolute -inset-1.5" />
    </button>
  )
}
