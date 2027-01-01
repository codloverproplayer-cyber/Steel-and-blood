interface IconProps {
  className?: string;
}

export function CrouchIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <circle cx="13.5" cy="5.5" r="2.3" />
      <path d="M11.6 8.8c-1 .2-1.8.8-2.3 1.7l-1.9 3.6a1.2 1.2 0 1 0 2.1 1.1l1.1-2.1 1.8 1.6-2.8 4.4a1.3 1.3 0 1 0 2.2 1.4l3.7-5.8a1.4 1.4 0 0 0-.3-1.8l-1.8-1.6.9-1.4 2.1 1.4a1.1 1.1 0 1 0 1.2-1.8l-3.1-2.1c-.8-.6-1.9-.8-2.9-.6Z" />
      <path d="M14.7 15.2l2.1 3.7a1.2 1.2 0 1 0 2.1-1.2l-2.3-4.1z" />
    </svg>
  );
}

export function StandIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <circle cx="12" cy="4.2" r="2.2" />
      <path d="M9.6 7.5h4.8a1.5 1.5 0 0 1 1.5 1.5v5.2a1.1 1.1 0 1 1-2.2 0V10h-.7v10.8a1.1 1.1 0 1 1-2.2 0v-5.6h-.6v5.6a1.1 1.1 0 1 1-2.2 0V10h-.7v4.2a1.1 1.1 0 1 1-2.2 0V9a1.5 1.5 0 0 1 1.5-1.5Z" />
    </svg>
  );
}
