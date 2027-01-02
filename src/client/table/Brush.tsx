/** The winds and the sign for furiten as brush writing. The shapes are in calligraphy/, where SOURCES.md says what they come from. */
import { STARTING_WINDS } from '../../shared/seats';

// The small cut has firmer thin strokes. The other one is the master: too faint even for the largest wind in a result.
const DRAWN = import.meta.glob<string>(['./calligraphy/{east,south,west,north,furiten}-small.svg'], { eager: true, query: '?raw', import: 'default' });
const FILES: Record<string, string> = { ...Object.fromEntries(['east', 'south', 'west', 'north'].map((file, i) => [STARTING_WINDS[i]!, file])), 振聴: 'furiten' };

/** As wide as the font size, in the color of the text. The characters stay in the page for screen readers. */
export const Brush = ({ text }: { text: string }) => (
  <>
    <span className="brush" aria-hidden dangerouslySetInnerHTML={{ __html: DRAWN[`./calligraphy/${FILES[text]}-small.svg`]!.trim() }} />
    <span className="spoken">{text}</span>
  </>
);
