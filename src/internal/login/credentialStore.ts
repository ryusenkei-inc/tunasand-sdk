import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/* tunasand login の資格の保存
   - 先に OS の資格の保存を使う: Windows は DPAPI で暗号化したファイル、macOS はキーチェーン、Linux は Secret Service（secret-tool）
   - OS の保存がない環境（secret-tool のない Linux など）だけ、ホームのファイル（権限600）に置く
   - 値は子プロセスの引数に載せず、標準入力で渡す（プロセスの一覧から読めないように） */

/** 保存する資格（コンソールの origin、リフレッシュトークン、使い回すアクセストークン） */
export type StoredCredential = Readonly<{
  console: string;
  refreshToken: string;
  access?: Readonly<{ token: string; expiresAt: number }>;
  project?: Readonly<{ id: string; token: string; apiBase: string; expiresAt: number }>;
}>;

/** 資格の保存先 */
export type CredentialStore = Readonly<{
  /** 保存先の種類（whoami の表示） */
  kind: 'dpapi' | 'keychain' | 'secret-service' | 'file';
  read(): StoredCredential | null;
  write(credential: StoredCredential): void;
  clear(): void;
}>;

const SERVICE = 'tunasand-cli';
const ACCOUNT = 'default';

/** 設定と資格のファイルを置くディレクトリ（Windows は %APPDATA%\tunasand、ほかは ~/.config/tunasand） */
export function configDirOf(env: Readonly<Record<string, string | undefined>>, platform: NodeJS.Platform = process.platform): string {
  if (env.TUNASAND_CONFIG_DIR) return env.TUNASAND_CONFIG_DIR;
  if (platform === 'win32') return join(env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'tunasand');
  return join(env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'tunasand');
}

const run = (command: string, args: readonly string[], input?: string) => spawnSync(command, args, { input, encoding: 'utf8', windowsHide: true });

const parsed = (text: string | null): StoredCredential | null => {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<StoredCredential>;
    return typeof value.console === 'string' && typeof value.refreshToken === 'string' ? (value as StoredCredential) : null;
  } catch {
    return null;
  }
};

const writePrivate = (file: string, text: string) => {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, text, { mode: 0o600 });
  // すでにあったファイルには mode が効かない
  chmodSync(file, 0o600);
};

const POWERSHELL = ['-NoProfile', '-NonInteractive', '-Command'];
const DPAPI_PREFIX = "Add-Type -AssemblyName System.Security; $s=[Console]::In.ReadToEnd(); $scope=[Security.Cryptography.DataProtectionScope]::CurrentUser;";

/** Windows の DPAPI（現在のユーザーの鍵）で暗号化したファイル */
function dpapiStore(file: string): CredentialStore {
  return {
    kind: 'dpapi',
    read: () => {
      if (!existsSync(file)) return null;
      const r = run('powershell.exe', [...POWERSHELL, `${DPAPI_PREFIX} [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($s.Trim()),$null,$scope))`], readFileSync(file, 'utf8'));
      return r.status === 0 ? parsed(r.stdout) : null;
    },
    write: (credential) => {
      const r = run('powershell.exe', [...POWERSHELL, `${DPAPI_PREFIX} [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($s),$null,$scope))`], JSON.stringify(credential));
      if (r.status !== 0) throw new Error('credential_store_failed');
      writePrivate(file, r.stdout.trim());
    },
    clear: () => rmSync(file, { force: true }),
  };
}

/** macOS のキーチェーン（security。書き込みは対話のモードの標準入力で渡す） */
function keychainStore(): CredentialStore {
  return {
    kind: 'keychain',
    read: () => {
      const r = run('security', ['find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w']);
      return r.status === 0 ? parsed(r.stdout.trim()) : null;
    },
    write: (credential) => {
      // 値は JSON で単一引用符を含まない
      const r = run('security', ['-i'], `add-generic-password -U -s ${SERVICE} -a ${ACCOUNT} -w '${JSON.stringify(credential)}'\n`);
      if (r.status !== 0) throw new Error('credential_store_failed');
    },
    clear: () => void run('security', ['delete-generic-password', '-s', SERVICE, '-a', ACCOUNT]),
  };
}

/** Linux の Secret Service（secret-tool。値は標準入力で渡す） */
function secretServiceStore(): CredentialStore {
  const attrs = ['service', SERVICE, 'account', ACCOUNT];
  return {
    kind: 'secret-service',
    read: () => {
      const r = run('secret-tool', ['lookup', ...attrs]);
      return r.status === 0 ? parsed(r.stdout) : null;
    },
    write: (credential) => {
      const r = run('secret-tool', ['store', '--label', 'Tunasand CLI', ...attrs], JSON.stringify(credential));
      if (r.status !== 0) throw new Error('credential_store_failed');
    },
    clear: () => void run('secret-tool', ['clear', ...attrs]),
  };
}

/** ホームのファイル（権限600。OS の保存がない環境だけ） */
function fileStore(file: string): CredentialStore {
  return {
    kind: 'file',
    read: () => (existsSync(file) ? parsed(readFileSync(file, 'utf8')) : null),
    write: (credential) => writePrivate(file, JSON.stringify(credential)),
    clear: () => rmSync(file, { force: true }),
  };
}

const available = (command: string, args: readonly string[]) => {
  const r = run(command, args);
  return !r.error;
};

/** 実行環境の資格の保存先（TUNASAND_CREDENTIAL_STORE=file はファイルに固定する。試験と、OS の保存の使えない環境） */
export function credentialStoreOf(env: Readonly<Record<string, string | undefined>>, platform: NodeJS.Platform = process.platform): CredentialStore {
  const dir = configDirOf(env, platform);
  if (env.TUNASAND_CREDENTIAL_STORE === 'file') return fileStore(join(dir, 'credentials.json'));
  if (platform === 'win32') return dpapiStore(join(dir, 'credentials'));
  if (platform === 'darwin') return keychainStore();
  if (available('secret-tool', ['--version'])) return secretServiceStore();
  return fileStore(join(dir, 'credentials.json'));
}
