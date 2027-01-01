/* 公開の SDK のエントリポイント site/delivery: 配信 API の取得（名前つきのエントリポイント Delivery のバインディングと公開の URL の両方）
   Tunasand のホスティング: 接続を省くと配信の操作 hostedDelivery（実行の主体のインストールで呼ぶ）
   画像・動画・ファイル: 実体の url（配信 URL）、画像の変換は withImageParams でクエリを追加
   本文: isBody で値の形を確かめ、richTextToHtml で HTML に、plainOf、excerptOf、linksOf、citesOf で文字、抜き出し、サイト内へのリンク先、注の出典に（型は本文の値の JSON Schema から生成）
   自前の描画: 断片と表のセルの型、cellParagraphs、isTableCell、リンク先の検査 isSafeHref
   ページのパス: pagePath、publicRecordPathOf（コレクションのページの宣言から。配信のレコードの _path、_public_path を持たない値のため）
   非公開の実体（visibility: private）: サイトのサーバーが、変換を足してから signMediaUrl で署名して渡す
   GraphQL: クライアントの graphql（GraphQL Code Generator の client preset の型付きのドキュメント）、一式の path は graphqlPath */
export { cellParagraphs, citesOf, createDeliveryClient, createDeliveryClock, excerptOf, hostedDelivery, DeliveryError, fieldOf, isBody, isSafeHref, isTableCell, linksOf, pagePath, plainOf, graphqlPath, limitOf, mediaOf, optionLabels, parseMediaPath, publicRecordPathOf, recordsPath, rectParam, richTextToHtml, SIGNATURE_MAX_TTL_SEC, signMediaUrl, subPath, valuesPath, withImageParams } from '../delivery/index.ts';
export type { Issue } from '../app/server/types.ts';
export type { Block, Body, BodyFile, Cell, Change, CollectionSchema, ComponentBlock, CropRect, DeliveredFile, Delivery, GraphqlDocument, GraphqlResponse, GraphqlResultOf, GraphqlVariablesOf, Hotspot, ImageParams, Inline, InlineComponent, Item, ItemSystemValues, Link, List, ListFilter, ListItem, Mark, Media, MediaOf, Page, PageRecord, RecordRef, RenderedImage, RenderOptions, RichText, TableCell } from '../delivery/index.ts';
