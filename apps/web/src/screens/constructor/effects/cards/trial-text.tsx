const GROUP = /(\[\d+(?:,\s*\d+)*\])/u;

export function TrialText({ text }: { text: string }) {
  const parts = text.split(GROUP).filter(Boolean);
  return (
    <>
      {parts.map((part, at) => (GROUP.test(part)
        ? <span key={at}>{part.slice(1, -1).split(/,\s*/u).map((face, k) => <span key={k} className="trial-die">{face}</span>)}</span>
        : <span key={at}>{part}</span>))}
    </>
  );
}
