import Link from 'next/link';

export default function CommunityWordmark({ href }: { href: string }) {
  return (
    <Link href={href} className="loop-wordmark" aria-label="위버비아 홈">
      <span className="loop-wordmark-first">ÜBER</span><span className="loop-wordmark-second">VIA</span>
    </Link>
  );
}
