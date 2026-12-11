import React, { useEffect, useState } from 'react';
import { Award, Shield, ShoppingBag, Sparkles } from 'lucide-react';
import { GearCategory } from '../types';

interface ProductThumbnailProps {
  imageUrl?: string;
  name: string;
  category?: GearCategory | 'Membership' | string;
  accentColor?: string;
  className?: string;
}

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  imageUrl,
  name,
  category = 'Accessories',
  accentColor = '#dc2626',
  className = 'w-full aspect-square',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const cleanUrl = (imageUrl || '').trim();

  useEffect(() => {
    setImgFailed(false);
  }, [cleanUrl]);

  const lowerCat = String(category || '').toLowerCase();
  const isMembership = lowerCat.includes('membership') || lowerCat.includes('plan');
  const hasValidImg = Boolean(cleanUrl) && !imgFailed;

  if (hasValidImg) {
    return (
      <div
        className={`relative overflow-hidden border border-zinc-800/80 ${
          isMembership ? 'bg-zinc-950' : 'bg-white'
        } ${className}`}
      >
        <img
          src={cleanUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-center transition-transform duration-300 group-hover:scale-105 ${
            isMembership ? 'object-cover' : 'object-contain p-1.5'
          }`}
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-zinc-900 via-zinc-950 to-black border border-zinc-800 flex flex-col items-center justify-center p-4 text-center select-none ${className}`}
    >
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          background: `radial-gradient(circle at 50% 35%, ${accentColor}, transparent 70%)`,
        }}
      />
      <div className="relative z-10 flex flex-col items-center gap-2">
        <div
          className="w-11 h-11 rounded-xl border border-zinc-700/80 bg-zinc-900/90 flex items-center justify-center shadow-inner"
          style={{ color: accentColor }}
        >
          {isMembership ? (
            <Shield className="w-5 h-5" />
          ) : lowerCat.includes('gi') ? (
            <Award className="w-5 h-5" />
          ) : lowerCat.includes('rash') || lowerCat.includes('spat') ? (
            <Sparkles className="w-5 h-5" />
          ) : (
            <ShoppingBag className="w-5 h-5" />
          )}
        </div>
        <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 line-clamp-1">
          {category}
        </span>
      </div>
    </div>
  );
};
