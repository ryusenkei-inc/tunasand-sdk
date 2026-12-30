/** サイトの資源の操作の名前 */
export const SITE_OPERATIONS = {
  databaseBatch: 'site.database.batch',
  storageGet: 'site.storage.get',
  storagePut: 'site.storage.put',
  storageDelete: 'site.storage.delete',
  storageList: 'site.storage.list',
  valuesGet: 'site.values.get',
  valuesGetMany: 'site.values.get_many',
  valuesPut: 'site.values.put',
  valuesErase: 'site.values.erase',
  bucketsTake: 'site.buckets.take',
  bucketsPause: 'site.buckets.pause',
  filesStatic: 'files.static',
  screenTokenVerify: 'screen_token.verify',
  filesSign: 'files.sign',
  previewEndUser: 'site.preview.end_user',
} as const;
