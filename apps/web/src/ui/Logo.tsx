export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" role="img" aria-label="MetaForge logo">
      <rect width="128" height="128" rx="28" fill="#14213d" />
      <path d="M36 20h38l22 22v54a8 8 0 0 1-8 8H36a8 8 0 0 1-8-8V28a8 8 0 0 1 8-8z" fill="#e8eefc" />
      <path d="M74 20l22 22H82a8 8 0 0 1-8-8z" fill="#9db4e8" />
      <rect x="40" y="56" width="40" height="7" rx="3.5" fill="#14213d" />
      <rect x="40" y="70" width="30" height="7" rx="3.5" fill="#3d5a99" />
      <rect x="40" y="84" width="20" height="7" rx="3.5" fill="#3d5a99" opacity=".6" />
      <path d="M96 62l5 11 11 5-11 5-5 11-5-11-11-5 11-5z" fill="#ff9f1c" />
      <circle cx="108" cy="54" r="3" fill="#ffd166" />
    </svg>
  );
}
