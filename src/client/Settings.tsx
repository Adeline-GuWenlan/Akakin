/** A faint gear in the corner of the window, on every screen. Nobody has to open it. */
import { BLUES, CENTRES, PATTERNS, SHINES, chooseLook, pictureOf, useLook, type Look } from './look';
import { ShinyKinds, Tile, tileSize } from './table/Tile';
import './settings.css';

/** The 6 man, with a lot of ink for the light to pass over */
const SAMPLE = 5;

const keys = <K extends string>(names: Record<K, string>) => Object.keys(names) as K[];

export function Settings() {
  const look = useLook();
  return (
    <>
      <button className="gear" popoverTarget="settings" aria-label="Table settings" title="Table settings">
        <svg viewBox="0 0 24 24" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <rect key={i} x="10" y="1.5" width="4" height="5" rx="1.2" transform={`rotate(${i * 45} 12 12)`} />
          ))}
          <circle cx="12" cy="12" r="5.4" />
        </svg>
      </button>
      <section id="settings" className="settings" popover="auto" aria-label="Table settings">
        <h2>Your table</h2>
        <p>Only you see this.</p>
        <fieldset className="patterns">
          <legend>Pattern</legend>
          {keys(PATTERNS).map((pattern) => (
            <Choice key={pattern} kind="pattern" value={pattern} look={look} label={PATTERNS[pattern]}>
              <img src={pictureOf({ ...look, pattern })} alt="" draggable={false} />
            </Choice>
          ))}
        </fieldset>
        <fieldset className="centres">
          <legend>Centre</legend>
          {keys(CENTRES).map((centre) => (
            <Choice key={centre} kind="centre" value={centre} look={look} label={CENTRES[centre]}>
              <span className="preview">
                <img src={pictureOf(look)} alt="" draggable={false} />
                <span className={`middle-ground ${centre}`} />
              </span>
            </Choice>
          ))}
        </fieldset>
        <fieldset className="blues">
          <legend>Blue</legend>
          {keys(BLUES).map((blue) => (
            <Choice key={blue} kind="blue" value={blue} look={look} label={BLUES[blue]}>
              <i className={blue} />
            </Choice>
          ))}
        </fieldset>
        <fieldset className="shines">
          <legend>Shiny dora</legend>
          {keys(SHINES).map((shiny) => (
            <Choice key={shiny} kind="shiny" value={shiny} look={look} label={SHINES[shiny]}>
              <span className="sample" style={tileSize(42)} aria-hidden>
                <ShinyKinds value={shiny === 'on' ? [SAMPLE] : []}>
                  <Tile kind={SAMPLE} />
                </ShinyKinds>
              </span>
            </Choice>
          ))}
        </fieldset>
      </section>
    </>
  );
}

function Choice<K extends keyof Look>({ kind, value, look, label, children }: { kind: K; value: Look[K]; look: Look; label: string; children: React.ReactNode }) {
  return (
    <label>
      <input type="radio" name={kind} checked={look[kind] === value} onChange={() => chooseLook({ [kind]: value })} />
      {children}
      {label}
    </label>
  );
}
