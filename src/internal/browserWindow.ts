/** ブラウザーの window（Worker などの window のない文脈は undefined。W は使う側の window の部分で、DOM の型のない環境でも読める） */
export const browserWindow = <W>(): W | undefined => (globalThis as unknown as { window?: W }).window;
