/* 公開の SDK のエントリポイント site/delivery: 配信 API の取得（名前つきのエントリポイント Delivery のバインディングと公開の URL の両方）
   Tunasand のホスティング: 接続を省くと配信の操作 hostedDelivery（実行の主体のインストールで呼ぶ）
   画像・動画・ファイル: 実体の url（配信 URL）、画像の変換は withImageParams でクエリを追加
   本文: isBody で値の形を確かめ、richTextToHtml で HTML に、plainOf、excerptOf、linksOf、citesOf で文字、抜き出し、サイト内へのリンク先、注の出典に（型は本文の値の JSON Schema から生成）
   非公開の実体（visibility: private）: サイトのサーバーが、変換を足してから signMediaUrl で署名して渡す
   GraphQL: クライアントの graphql（GraphQL Code Generator の client preset の型付きのドキュメント）、一式の path は graphqlPath */
export { citesOf, createDeliveryClient, createDeliveryClock, excerptOf, hostedDelivery, DeliveryError, fieldOf, isBody, linksOf, plainOf, graphqlPath, limitOf, mediaOf, optionLabels, parseMediaPath, recordsPath, rectParam, richTextToHtml, SIGNATURE_MAX_TTL_SEC, signMediaUrl, subPath, valuesPath, withImageParams } from '../delivery/index.ts';
export type { Issue } from '../app/server/types.ts';
export type { Block, Body, BodyFile, Change, ComponentBlock, CropRect, DeliveredFile, Delivery, GraphqlDocument, GraphqlResponse, GraphqlResultOf, GraphqlVariablesOf, ImageParams, Item, ItemSystemValues, ListFilter, Media, MediaOf, Page, RecordRef, RenderedImage, RenderOptions, RichText } from '../delivery/index.ts';
