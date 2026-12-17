export function Island({ i }: { i: number }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true">
      <image href={"/landmark-" + i + ".webp"} width="512" height="512" />
    </svg>
  );
}
