import Image from "next/image";

export function GoogleLogo({ className = "size-5" }: { className?: string }) {
  return (
    <Image
      src="/google-g-logo.png"
      width={20}
      height={20}
      alt=""
      aria-hidden="true"
      className={className}
    />
  );
}
