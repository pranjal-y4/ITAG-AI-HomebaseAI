"use client";

import { useMemo, useState } from "react";

const LISTING_FALLBACK_IMAGES = [
  "https://images.unsplash.com/photo-1513584684374-8bab748fbf90?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1568605114967-8130f3a36994?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1400&q=80",
  "https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1400&q=80",
];

export function getListingFallbackImage(seed: string | number | undefined): string {
  const text = String(seed ?? "homebase-listing");
  const hash = Array.from(text).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  return LISTING_FALLBACK_IMAGES[hash % LISTING_FALLBACK_IMAGES.length];
}

type ListingImageProps = {
  src?: string | null;
  alt: string;
  seed?: string | number;
  className?: string;
  imgClassName?: string;
};

export default function ListingImage({
  src,
  alt,
  seed,
  className = "",
  imgClassName = "",
}: ListingImageProps) {
  const [failed, setFailed] = useState(false);

  const fallback = useMemo(() => getListingFallbackImage(seed ?? alt), [seed, alt]);
  const preferred = typeof src === "string" ? src.trim() : "";
  const resolvedSrc = !failed && preferred ? preferred : fallback;

  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-blue-900/30 via-zinc-900/60 to-emerald-900/20 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolvedSrc}
        alt={alt}
        loading="lazy"
        className={`h-full w-full object-cover ${imgClassName}`}
        onError={() => setFailed(true)}
      />
    </div>
  );
}
