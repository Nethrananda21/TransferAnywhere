export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1000)),
    units.length - 1,
  );
  const value = bytes / 1000 ** index;
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatRate(bytesPerSecond: number): string {
  const megabitsPerSecond = (bytesPerSecond * 8) / 1_000_000;
  const networkRate = megabitsPerSecond.toFixed(
    megabitsPerSecond >= 10 ? 0 : 1,
  );
  return `${formatBytes(bytesPerSecond)}/s · ${networkRate} Mbps`;
}

export function defaultDeviceName(): string {
  const ua = navigator.userAgent;
  const device = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Android device"
        : /Macintosh/i.test(ua)
          ? "Mac"
          : /Windows/i.test(ua)
            ? "Windows PC"
            : "Browser device";
  return device;
}

export function validRoomCode(value: string): boolean {
  return /^\d{6}$/.test(value);
}
