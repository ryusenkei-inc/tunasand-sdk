/** ブラウザーの window（Worker などの window のない文脈は undefined） */
export const browserWindow = (): Window | undefined => ('window' in globalThis ? globalThis.window : undefined);
