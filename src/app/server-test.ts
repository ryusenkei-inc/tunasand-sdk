/* 公開の SDK のエントリポイント app/server-test: アプリのサーバーの処理の試験の部品（アプリの試験が使う。Node とブラウザーのどちらでも読める）
   サーバーの部品の create の引数の口を、本物の口と同じ型のままメモリで作る（型の自前の写しを持たない。AppCollections の型のまま as なしで渡せる）
   - memoryRecords<C>(seed?, options?): AppRecordsPort<C>（本物の口と同じ既定の並びと上限で、保存、取得、一覧、where と q の絞り込み、作成、更新、削除、書き込みの条件、intake ほか）
   - memoryState、memoryNotify、memoryEvents、memoryFiles: state、notify、events、files の口
   - testScope(): 口の呼び出しの scope
   - serverTestRoutes(app.routes, handlers, context?)、serverTestDeliveryRoutes(app.deliveryRoutes, handlers, context?): 経路の処理を宣言の名前と型の付いた入力で呼び、宣言の zod で検査した応答を受ける
   - serverTestContext(app, ports?): AppServerContext<typeof app>（渡さない口はメモリの口、口はメソッドの一部を渡せ、渡さない口とメソッドを読むと例外）
   - serverTestCode(server, operations?): サーバーを配る入口と同じ appServerCode の変換で、偽の公開の API と操作の上で呼ぶ（request、deliver、provide、screen、check と code）
   口の ID と型は入口 app/server */

export { type ServerTestApiRequest, type ServerTestCode, serverTestCode, type ServerTestDeliveryInit, type ServerTestOperations, type ServerTestRequestInit } from './server-test/code.ts';
export { serverTestContext, type ServerTestPorts, testScope } from './server-test/context.ts';
export { memoryEvents, memoryFiles, memoryNotify, memoryState } from './server-test/ports.ts';
export { serverTestDeliveryRoutes, serverTestRoutes, type ServerTestRouteCall, type ServerTestRouteInput, type ServerTestRouteResponse } from './server-test/routes.ts';
export { memoryRecords, type MemoryRebuild, type MemoryRecords, type MemoryRecordsOptions, type MemoryRecordsSeed } from './server-test/records.ts';
