export function createUuid(): string {
  const nativeRandomUuid = globalThis.crypto?.randomUUID?.bind(globalThis.crypto);
  if (nativeRandomUuid) return nativeRandomUuid();

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const val = char === "x" ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}
