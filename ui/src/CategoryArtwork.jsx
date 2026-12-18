import React from 'react';

export default function CategoryArtwork({ category = 'Winter Essentials', size = 38, className = '' }) {
  const renderIcon = () => {
    switch (category) {
      case 'Food Kits':
        return (
          <>
            <rect x="10" y="20" width="44" height="32" rx="5" fill="#D7B284" stroke="#9C7346" strokeWidth="2" />
            <path d="M10 27 L54 27" stroke="#9C7346" strokeWidth="2" />
            <rect x="24" y="13" width="16" height="10" rx="3" fill="#1D5C3E" />
            <rect x="22" y="34" width="20" height="12" rx="3" fill="#FFFDF8" stroke="#8BB89E" strokeWidth="1.5" />
            <path d="M27 40 L37 40 M32 36 L32 44" stroke="#1D5C3E" strokeWidth="1.8" strokeLinecap="round" />
          </>
        );
      case 'Hygiene Kits':
        return (
          <>
            <rect x="12" y="22" width="40" height="28" rx="7" fill="#E8F1EB" stroke="#1D5C3E" strokeWidth="2" />
            <rect x="20" y="12" width="10" height="14" rx="3" fill="#BA8F5D" stroke="#8A6338" strokeWidth="1.5" />
            <rect x="35" y="10" width="6" height="16" rx="3" fill="#B85D43" />
            <rect x="20" y="31" width="24" height="12" rx="4" fill="#FFFDF8" stroke="#8BB89E" strokeWidth="1.5" />
            <circle cx="32" cy="37" r="3" fill="#1D5C3E" />
          </>
        );
      case 'School Supplies':
        return (
          <>
            <rect x="16" y="16" width="26" height="36" rx="7" fill="#1D5C3E" stroke="#14442D" strokeWidth="2" />
            <rect x="22" y="29" width="14" height="14" rx="3" fill="#FAF6EE" />
            <path d="M24 16 C24 10 34 10 34 16" stroke="#14442D" strokeWidth="2.5" fill="none" />
            <path d="M46 14 L52 14 L52 46 L49 52 L46 46 Z" fill="#D97706" stroke="#92400E" strokeWidth="1.5" />
          </>
        );
      case 'Clothing Kits':
        return (
          <>
            <path d="M18 18 L26 14 L38 14 L46 18 L52 30 L44 33 L42 26 L42 50 L22 50 L22 26 L20 33 L12 30 Z" fill="#B85D43" stroke="#8B3D28" strokeWidth="2" strokeLinejoin="round" />
            <path d="M27 14 C29 20 35 20 37 14" stroke="#FFFDF8" strokeWidth="2" fill="none" />
            <rect x="24" y="36" width="16" height="8" rx="3" fill="#FAF6EE" />
          </>
        );
      case 'Household Essentials':
        return (
          <>
            <rect x="12" y="28" width="40" height="22" rx="4" fill="#BA8F5D" stroke="#8A6338" strokeWidth="2" />
            <path d="M22 28 L22 18 L40 18 L40 28" fill="#EFE7D6" stroke="#9C7346" strokeWidth="2" />
            <path d="M26 18 C26 12 36 12 36 18" stroke="#1D5C3E" strokeWidth="2.5" fill="none" />
            <rect x="18" y="34" width="28" height="10" rx="2" fill="#FFFDF8" stroke="#D1C2A6" strokeWidth="1.5" />
          </>
        );
      case 'Baby Essentials':
        return (
          <>
            <rect x="14" y="22" width="28" height="28" rx="7" fill="#FAF6EE" stroke="#1D5C3E" strokeWidth="2" />
            <path d="M14 34 Q28 39 42 34" stroke="#8BB89E" strokeWidth="2" fill="none" />
            <rect x="44" y="20" width="9" height="26" rx="4" fill="#E8F1EB" stroke="#1D5C3E" strokeWidth="1.8" />
            <rect x="46" y="14" width="5" height="6" rx="2" fill="#D97706" />
          </>
        );
      case 'Disaster Relief Kits':
        return (
          <>
            <rect x="10" y="20" width="44" height="32" rx="6" fill="#FEF3C7" stroke="#B45309" strokeWidth="2" />
            <path d="M24 20 L24 14 L40 14 L40 20" stroke="#B45309" strokeWidth="2" fill="none" />
            <rect x="28" y="28" width="8" height="16" rx="2" fill="#B42318" />
            <rect x="24" y="32" width="16" height="8" rx="2" fill="#B42318" />
          </>
        );
      case 'Winter Essentials':
      default:
        return (
          <>
            <rect x="12" y="36" width="40" height="12" rx="5" fill="#B85D43" stroke="#8B3D28" strokeWidth="1.8" />
            <rect x="14" y="25" width="36" height="12" rx="5" fill="#EFE7D6" stroke="#BA8F5D" strokeWidth="1.8" />
            <rect x="16" y="14" width="32" height="12" rx="5" fill="#1D5C3E" stroke="#14442D" strokeWidth="1.8" />
            <path d="M31 14 L31 48 M35 14 L35 48" stroke="#E8D8B8" strokeWidth="2" />
          </>
        );
    }
  };

  return (
    <span className={`category-art ${className}`} title={category} aria-hidden="true">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="64" height="64" rx="14" fill="#F4EEE1" />
        {renderIcon()}
      </svg>
    </span>
  );
}
