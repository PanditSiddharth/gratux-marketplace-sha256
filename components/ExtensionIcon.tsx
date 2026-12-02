/* eslint-disable @next/next/no-img-element */
export function ExtensionIcon({ name, icon, big = false }: { name: string; icon: string; big?: boolean }) {
  const isImage = /^(https?:\/\/|data:image\/)/.test(icon);
  return (
    <div className={big ? "icon big" : "icon"} aria-hidden>
      {isImage ? <img src={icon} alt="" /> : (name.trim()[0] || "?").toUpperCase()}
    </div>
  );
}
