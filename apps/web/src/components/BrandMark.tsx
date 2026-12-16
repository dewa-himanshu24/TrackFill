/** TrackFill's mark: an ID pass with its clip slot and a lanyard band. Decorative; the name sits beside it. */
export function BrandMark({ className = 'h-7 w-[22px]' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 22 28" className={className}>
      <rect width="22" height="28" rx="4" fill="#fbfbf9" />
      <rect x="7" y="3.5" width="8" height="3" rx="1.5" fill="#172036" />
      <rect x="4" y="11" width="6" height="7" rx="1.5" fill="#b9c0d0" />
      <rect x="12" y="12" width="6" height="2" rx="1" fill="#b9c0d0" />
      <rect x="12" y="16" width="4" height="2" rx="1" fill="#b9c0d0" />
      <rect x="4" y="22" width="14" height="3" rx="1.5" fill="#2f6fde" />
    </svg>
  );
}
