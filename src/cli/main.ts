#!/usr/bin/env node
import { createRequire } from 'node:module';
import { CLI_VERSION } from '../internal/accountClient.ts';
import { runTypesCli } from './types.ts';
import { runSiteCli } from './site.ts';
import { runAppCli } from './app.ts';
import { runGraphqlCli } from './graphql.ts';
import { runCredentialsCli } from './credentials.ts';
import { runImportCli } from './import.ts';
import { runApiCli } from './api.ts';
import { runLoginCli } from './login.ts';

/* tunasand（package.json の bin）: サブコマンド build と check（app.ts の runAppCli）、types（types.ts の runTypesCli）、site（site.ts の runSiteCli）、
   graphql（graphql.ts）、api-key と secret（credentials.ts）、import（import.ts）、api（api.ts）、
   login、logout、whoami、org、project、app、publish（login.ts）
   process.exit を呼ばない: Windows の Node では fetch の後の process.exit が libuv の検査で異常終了する（終了の状態127） */

// src/cli/main.ts と dist/cli/main.js のどちらからも2つ上が package.json
CLI_VERSION.value = (createRequire(import.meta.url)('../../package.json') as { version: string }).version;

const LOGIN_AREAS = ['login', 'logout', 'whoami', 'org', 'project', 'app', 'publish'];

const [command, ...rest] = process.argv.slice(2);
if (command === 'build' || command === 'check') process.exitCode = await runAppCli(command, rest, process.env);
else if (command === 'types') process.exitCode = await runTypesCli(rest, process.env);
else if (command === 'site') process.exitCode = await runSiteCli(rest, process.env);
else if (command === 'graphql') process.exitCode = await runGraphqlCli(rest, process.env);
else if (command === 'api-key' || command === 'secret') process.exitCode = await runCredentialsCli(command, rest, process.env);
else if (command === 'import') process.exitCode = await runImportCli(rest, process.env);
else if (command === 'api') process.exitCode = await runApiCli(rest, process.env);
else if (command && LOGIN_AREAS.includes(command)) process.exitCode = await runLoginCli(command, rest, process.env);
else {
  console.error('usage: tunasand <build|check|login|logout|whoami|org|project|app|publish|types|site|graphql|api-key|secret|import|api> ...');
  process.exitCode = 2;
}
