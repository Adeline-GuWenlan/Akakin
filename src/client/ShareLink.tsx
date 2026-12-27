import { useState } from 'react';

export function ShareLink() {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}`;
  return (
    <div className="share">
      <label>
        Join link
        <input readOnly value={link} onFocus={(e) => e.target.select()} />
      </label>
      <button className="quiet" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}
