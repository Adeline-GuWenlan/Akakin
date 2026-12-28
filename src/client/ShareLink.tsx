import { useState } from 'react';

/** `origin` is the public address of the server, null while there is none, or undefined if this window's own will do. */
export function ShareLink({ origin = location.origin }: { origin?: string | null | undefined }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (origin === null) return <p role="status">Opening the public link…</p>;
  const link = `${origin}${location.pathname}`;
  return (
    <div className="share">
      <label>
        Join link
        <input readOnly value={link} onFocus={(e) => e.target.select()} />
      </label>
      <button className="quiet" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(link))}>
        {copied === link ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}
