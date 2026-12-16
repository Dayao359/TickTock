// Operators supply a public, version-specific URL at build time.
export default function SourceLink() {
  const url = import.meta.env.VITE_SOURCE_URL?.trim();
  if (!url || !/^https:\/\//i.test(url)) return null;
  return (
    <a
      style={{ display: 'block', textAlign: 'center', padding: '8px', fontSize: 13, textDecoration: 'underline' }}
      href={url}
      rel="noopener noreferrer"
      target="_blank"
    >
      查看本版本源码与许可
    </a>
  );
}
